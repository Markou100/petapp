import { NextFunction, Request, RequestHandler, Response } from 'express';

// Every error answer has the same shape: a message for people reading logs,
// and a stable code the apps translate for the owner.
export function sendError(res: Response, status: number, code: string, message: string): Response {
  return res.status(status).json({ error: message, code });
}

// Express does not catch a rejected async handler by itself; without this an
// unexpected error would take the whole server down instead of answering 500.
export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => handler(req, res, next).catch(next);
}
