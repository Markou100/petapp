import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../config/env';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

interface MailSettings {
  nodeEnv: string;
  smtpUrl?: string;
  mailFrom?: string;
}

// Filled instead of sending while tests run.
export const testOutbox: Mail[] = [];

let transport: Transporter | null = null;

// Sends through SMTP. Only a development server may print the message instead;
// anywhere else a missing SMTP setting is an error, so codes never reach a log.
export async function deliver(mail: Mail, settings: MailSettings): Promise<void> {
  if (!settings.smtpUrl) {
    if (settings.nodeEnv !== 'development') {
      throw new Error('SMTP_URL is not set; email cannot be sent');
    }
    console.log(`[mail not sent, no SMTP_URL] to=${mail.to} subject=${mail.subject}\n${mail.text}`);
    return;
  }

  if (!transport) transport = nodemailer.createTransport(settings.smtpUrl);
  await transport.sendMail({ from: settings.mailFrom, to: mail.to, subject: mail.subject, text: mail.text });
}

export async function sendMail(mail: Mail): Promise<void> {
  if (env.nodeEnv === 'test') {
    testOutbox.push(mail);
    return;
  }
  await deliver(mail, env);
}
