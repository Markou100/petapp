import { Response } from 'express';

// Every error answer has the same shape: a message for people reading logs,
// and a stable code the apps translate for the owner.
export function sendError(res: Response, status: number, code: string, message: string): Response {
  return res.status(status).json({ error: message, code });
}
