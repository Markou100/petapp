import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db';

export const register = async (req: Request, res: Response) => {
  const { email, password, role } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' });
  }

  try {
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const userRole = role === 'vet' ? 'vet' : 'owner';

    const result = await pool.query(
      'INSERT INTO users (email, password, role) VALUES ($1, $2, $3) RETURNING id, email, role',
      [email, hashedPassword, userRole]
    );

    const user = result.rows[0];
    const token = jwt.sign({ userId: user.id, role: user.role }, process.env.JWT_SECRET!, { expiresIn: '7d' });

    res.status(201).json({ user: { id: user.id, email: user.email, role: user.role }, token });
  } catch (error) {
    res.status(500).json({ error: 'Registration failed' });
  }
};

export const login = async (req: Request, res: Response) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' });
  }

  try {
    const result = await pool.query('SELECT id, email, password, role FROM users WHERE email = $1', [email]);
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const user = result.rows[0];
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign({ userId: user.id, role: user.role }, process.env.JWT_SECRET!, { expiresIn: '7d' });

    res.json({ user: { id: user.id, email: user.email, role: user.role }, token });
  } catch (error) {
    res.status(500).json({ error: 'Login failed' });
  }
};

export const forgotPassword = async (req: Request, res: Response) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email required' });
  }

  res.json({ message: 'If the email exists, a reset link will be sent' });
};

// Vet registration with license and office info
export const registerVet = async (req: Request, res: Response) => {
  const {
    email, password, name, license_number,
    clinic_name, specialization, office_address,
    office_city, office_postal_code, phone, contact_info
  } = req.body;

  // Validate required fields
  if (!email || !password || !name || !license_number) {
    return res.status(400).json({
      error: 'Email, password, name, and license number are required'
    });
  }

  if (!office_city || !office_postal_code) {
    return res.status(400).json({
      error: 'Office city and postal code are required'
    });
  }

  try {
    // Check if email already exists
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(400).json({ error: 'Email already registered' });
    }

    // Check if license number already exists
    const licenseCheck = await pool.query(
      'SELECT id FROM users WHERE license_number = $1',
      [license_number]
    );
    if (licenseCheck.rows.length > 0) {
      return res.status(400).json({ error: 'License number already registered' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const result = await pool.query(
      `INSERT INTO users (
        email, password, role, name, license_number,
        clinic_name, specialization, office_address,
        office_city, office_postal_code, phone, contact_info
      ) VALUES ($1, $2, 'vet', $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING id, email, role, name, license_number, license_verified,
                clinic_name, specialization, office_city`,
      [email, hashedPassword, name, license_number,
       clinic_name, specialization, office_address,
       office_city, office_postal_code, phone, contact_info]
    );

    const user = result.rows[0];
    const token = jwt.sign(
      { userId: user.id, role: user.role },
      process.env.JWT_SECRET!,
      { expiresIn: '7d' }
    );

    res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        name: user.name,
        license_number: user.license_number,
        license_verified: user.license_verified,
        clinic_name: user.clinic_name,
        specialization: user.specialization,
        office_city: user.office_city
      },
      token
    });
  } catch (error) {
    console.error('Error registering vet:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
};
