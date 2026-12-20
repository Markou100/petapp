import 'dotenv/config';
import path from 'path';

export interface Env {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  corsOrigins: string[];
  trustProxy: number;
  termsVersion: string;
  nodeEnv: string;
  smtpUrl?: string;
  mailFrom?: string;
  googleClientIds: string[];
  appleClientIds: string[];
  uploadsDir: string;
  // The address people reach this server at; it goes into the links inside QR codes.
  publicUrl: string;
  // Where the page behind a door sticker sends people to get the app, once there is one.
  appInstallUrl?: string;
  // Present only when notifications through Firebase are set up.
  firebase?: { projectId: string; clientEmail: string; privateKey: string };
  redisUrl?: string;
}

// Reads the server's settings and checks them. Throws one error listing every problem.
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const problems: string[] = [];

  const databaseUrl = source.DATABASE_URL || '';
  if (!databaseUrl) problems.push('DATABASE_URL is not set');

  const jwtSecret = source.JWT_SECRET || '';
  if (!jwtSecret) {
    problems.push('JWT_SECRET is not set');
  } else if (jwtSecret.length < 32) {
    problems.push('JWT_SECRET must be at least 32 characters');
  } else if (jwtSecret.includes('change-in-production')) {
    problems.push('JWT_SECRET is still the example value');
  }

  const port = source.PORT ? Number(source.PORT) : 3000;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    problems.push('PORT must be a number between 1 and 65535');
  }

  const nodeEnv = source.NODE_ENV || 'development';
  const smtpUrl = source.SMTP_URL || undefined;
  const mailFrom = source.MAIL_FROM || undefined;
  if (nodeEnv === 'production') {
    if (!smtpUrl) problems.push('SMTP_URL is not set (required in production to send email)');
    if (!mailFrom) problems.push('MAIL_FROM is not set (required in production to send email)');
  }

  const trustProxy = source.TRUST_PROXY ? Number(source.TRUST_PROXY) : 0;
  if (!Number.isInteger(trustProxy) || trustProxy < 0) {
    problems.push('TRUST_PROXY must be the number of proxies in front of the server (0 or more)');
  }

  const publicUrl = (source.PUBLIC_URL || '').replace(/\/+$/, '') || `http://localhost:${port}`;
  if (source.PUBLIC_URL && !/^https?:\/\/[^\s/]+/.test(source.PUBLIC_URL)) problems.push('PUBLIC_URL must be a web address, such as https://petapp.example');
  // The links carry the key to a pet's record, and browsers share a location only over https.
  if (nodeEnv === 'production' && source.PUBLIC_URL && !source.PUBLIC_URL.startsWith('https://')) problems.push('PUBLIC_URL must start with https:// in production');
  if (nodeEnv === 'production' && !source.PUBLIC_URL) problems.push('PUBLIC_URL is required in production: QR codes carry it');

  // The Firebase service account, as base64 of its JSON file. Missing means notifications
  // are queued but not sent. A value that cannot be read is a mistake worth stopping for.
  let firebase: Env['firebase'];
  if (source.FIREBASE_SERVICE_ACCOUNT) {
    try {
      const parsed = JSON.parse(Buffer.from(source.FIREBASE_SERVICE_ACCOUNT, 'base64').toString('utf8'));
      if (
        typeof parsed?.project_id !== 'string' ||
        typeof parsed?.client_email !== 'string' ||
        typeof parsed?.private_key !== 'string' ||
        !parsed.private_key.includes('PRIVATE KEY')
      ) {
        throw new Error('incomplete');
      }
      firebase = { projectId: parsed.project_id, clientEmail: parsed.client_email, privateKey: parsed.private_key };
    } catch {
      problems.push('FIREBASE_SERVICE_ACCOUNT is not the base64 of a Firebase service-account JSON file');
    }
  }

  if (problems.length > 0) {
    throw new Error(`Invalid configuration:\n- ${problems.join('\n- ')}`);
  }

  const corsOrigins = (source.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const list = (value: string | undefined) =>
    (value || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  const googleClientIds = list(source.GOOGLE_CLIENT_IDS);
  const appleClientIds = list(source.APPLE_CLIENT_IDS);

  const termsVersion = source.TERMS_VERSION || '2026-12';

  return { port, databaseUrl, jwtSecret, corsOrigins, trustProxy, termsVersion, nodeEnv, smtpUrl, mailFrom, googleClientIds, appleClientIds, uploadsDir: path.resolve(source.UPLOADS_DIR || 'uploads'), firebase, publicUrl, appInstallUrl: source.APP_INSTALL_URL && /^https:\/\/\S+$/.test(source.APP_INSTALL_URL) ? source.APP_INSTALL_URL : undefined, redisUrl: source.REDIS_URL || undefined };
}

export const env = loadEnv();
