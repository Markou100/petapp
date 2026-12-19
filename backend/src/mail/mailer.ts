import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../config/env';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

// Filled instead of sending while tests run.
export const testOutbox: Mail[] = [];

let transport: Transporter | null = null;

export async function sendMail(mail: Mail): Promise<void> {
  if (env.nodeEnv === 'test') {
    testOutbox.push(mail);
    return;
  }

  if (!env.smtpUrl) {
    // Development only: production refuses to start without SMTP settings.
    console.log(`[mail not sent, no SMTP_URL] to=${mail.to} subject=${mail.subject}\n${mail.text}`);
    return;
  }

  if (!transport) transport = nodemailer.createTransport(env.smtpUrl);
  await transport.sendMail({ from: env.mailFrom, to: mail.to, subject: mail.subject, text: mail.text });
}
