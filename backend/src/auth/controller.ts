import { Request, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db';
import { env } from '../config/env';
import { sendError } from '../http/errors';
import { sendMail } from '../mail/mailer';
import { createResetCode, consumeResetCode, resetEmail } from './password-reset';
import { IdentityError, Provider, verifyIdentityToken } from './identity';
import { signInWithIdentity, SocialError } from './social';

export function signToken(user: { id: string; role: string }): string {
  return jwt.sign({ userId: user.id, role: user.role }, env.jwtSecret, { expiresIn: '7d' });
}

export const MIN_PASSWORD_LENGTH = 8;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const register = async (req: Request, res: Response) => {
  const email = normaliseEmail(req.body.email);
  const { password, locale } = req.body;

  if (req.body.accepted_terms !== true) {
    return sendError(res, 400, 'terms_required', 'The privacy terms must be accepted');
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return sendError(res, 400, 'weak_password', `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }

  try {
    const existing = await pool.query('SELECT id FROM users WHERE lower(email) = $1', [email]);
    if (existing.rows.length > 0) {
      return sendError(res, 400, 'email_taken', 'Email already registered');
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (email, password, role, terms_accepted_at, terms_version, locale)
       VALUES ($1, $2, 'owner', NOW(), $3, $4) RETURNING id, email, role`,
      [email, hashedPassword, env.termsVersion, locale || null]
    );

    const user = result.rows[0];
    res.status(201).json({ user: { id: user.id, email: user.email, role: user.role }, token: signToken(user) });
  } catch (error) {
    console.error('Registration failed:', error);
    sendError(res, 500, 'server_error', 'Registration failed');
  }
};

export const login = async (req: Request, res: Response) => {
  const email = normaliseEmail(req.body.email);
  const { password } = req.body;

  try {
    const result = await pool.query('SELECT id, email, password, role FROM users WHERE lower(email) = $1', [email]);
    const user = result.rows[0];

    const valid = user && user.password ? await bcrypt.compare(password, user.password) : false;
    if (!valid) {
      return sendError(res, 401, 'invalid_credentials', 'Invalid credentials');
    }

    res.json({ user: { id: user.id, email: user.email, role: user.role }, token: signToken(user) });
  } catch (error) {
    console.error('Login failed:', error);
    sendError(res, 500, 'server_error', 'Login failed');
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  const email = normaliseEmail(req.body.email);

  // An unknown address gets an id too, so the answer never shows whether an account exists.
  let resetId: string = crypto.randomUUID();

  try {
    const found = await pool.query('SELECT id, email FROM users WHERE lower(email) = $1', [email]);
    const user = found.rows[0];
    if (user) {
      const created = await createResetCode(pool, user.id);
      resetId = created.resetId;
      await sendMail(resetEmail(user.email, created.code));
    }
  } catch (error) {
    // The answer must not depend on whether the account exists or the email could be sent.
    console.error('Password reset request failed:', (error as Error).message);
  }

  res.json({ message: 'If the email has an account, a reset code has been sent', reset_id: resetId });
};

export const resetPassword = async (req: Request, res: Response) => {
  const { reset_id: resetId, code, password } = req.body;

  if (password.length < MIN_PASSWORD_LENGTH) {
    return sendError(res, 400, 'weak_password', `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const result = await consumeResetCode(client, resetId, code);

    if (result.outcome !== 'ok') {
      // Keep the attempt count that consumeResetCode recorded.
      await client.query('COMMIT');
      return result.outcome === 'expired'
        ? sendError(res, 400, 'code_expired', 'The code has expired')
        : sendError(res, 400, 'invalid_code', 'The code is not valid');
    }

    // Receiving the code proves the owner controls the address.
    const hashedPassword = await bcrypt.hash(password, 10);
    const updated = await client.query(
      `UPDATE users SET password = $1, tokens_valid_after = date_trunc('second', NOW()),
              email_verified_at = COALESCE(email_verified_at, NOW()), updated_at = NOW()
       WHERE id = $2 RETURNING id, email, role`,
      [hashedPassword, result.userId]
    );
    // Every old session just ended, so no phone is signed in: stop notifying them all.
    // The phone in use registers again when it signs in.
    await client.query('DELETE FROM devices WHERE user_id = $1', [result.userId]);
    await client.query('COMMIT');

    const user = updated.rows[0];
    res.json({ user: { id: user.id, email: user.email, role: user.role }, token: signToken(user) });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('Password reset failed:', (error as Error).message);
    sendError(res, 500, 'server_error', 'Password reset failed');
  } finally {
    client.release();
  }
};

// Sign-in with a token from Google or Apple.
const socialSignIn = (provider: Provider, tokenField: string) => async (req: Request, res: Response) => {
  try {
    const identity = await verifyIdentityToken(provider, req.body[tokenField]);
    const { user } = await signInWithIdentity(pool, identity, {
      acceptedTerms: req.body.accepted_terms === true,
      locale: req.body.locale,
    });
    res.json({ user: { id: user.id, email: user.email, role: user.role }, token: signToken(user) });
  } catch (error) {
    if (error instanceof IdentityError) {
      return error.code === 'provider_not_configured'
        ? sendError(res, 503, 'provider_not_configured', error.message)
        : sendError(res, 401, 'invalid_token', error.message);
    }
    if (error instanceof SocialError) {
      return sendError(res, 409, error.code, error.message);
    }
    console.error(`${provider} sign-in failed:`, (error as Error).message);
    sendError(res, 500, 'server_error', 'Sign-in failed');
  }
};

export const googleSignIn = socialSignIn('google', 'id_token');
export const appleSignIn = socialSignIn('apple', 'identity_token');
