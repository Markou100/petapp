import { Request, Response, NextFunction } from 'express';

type ValidationRule = {
  field: string;
  required?: boolean;
  type?: 'string' | 'number' | 'email' | 'date' | 'uuid' | 'enum';
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  enum?: string[];
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

// True for a calendar date that exists: 2026-02-31 does not.
export function isRealDate(value: string): boolean {
  if (!DATE_REGEX.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export const validate = (rules: ValidationRule[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    const errors: string[] = [];

    for (const rule of rules) {
      const value = req.body[rule.field];

      if (rule.required && (value === undefined || value === null || value === '')) {
        errors.push(`${rule.field} is required`);
        continue;
      }

      if (value === undefined || value === null || value === '') continue;

      // Anything that is meant to be text must arrive as text, not as a list or an object.
      const textTypes = ['string', 'email', 'date', 'uuid', 'enum'];
      if (rule.type && textTypes.includes(rule.type) && typeof value !== 'string') {
        errors.push(`${rule.field} must be text`);
        continue;
      }

      if (rule.type === 'email' && !EMAIL_REGEX.test(value)) {
        errors.push(`${rule.field} must be a valid email`);
      }

      if (rule.type === 'uuid' && !UUID_REGEX.test(value)) {
        errors.push(`${rule.field} must be a valid UUID`);
      }

      if (rule.type === 'date' && !isRealDate(value)) {
        errors.push(`${rule.field} must be a valid date (YYYY-MM-DD)`);
      }

      if (rule.type === 'number' && typeof value !== 'number' && isNaN(Number(value))) {
        errors.push(`${rule.field} must be a number`);
      }

      if (rule.type === 'string' && typeof value !== 'string') {
        errors.push(`${rule.field} must be a string`);
      }

      if (rule.minLength && typeof value === 'string' && value.length < rule.minLength) {
        errors.push(`${rule.field} must be at least ${rule.minLength} characters`);
      }

      if (rule.maxLength && typeof value === 'string' && value.length > rule.maxLength) {
        errors.push(`${rule.field} must be at most ${rule.maxLength} characters`);
      }

      if (rule.min !== undefined && Number(value) < rule.min) {
        errors.push(`${rule.field} must be at least ${rule.min}`);
      }

      if (rule.max !== undefined && Number(value) > rule.max) {
        errors.push(`${rule.field} must be at most ${rule.max}`);
      }

      if (rule.enum && !rule.enum.includes(value)) {
        errors.push(`${rule.field} must be one of: ${rule.enum.join(', ')}`);
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({ error: errors[0], code: 'validation_failed', errors });
    }

    next();
  };
};

export const validateParam = (param: string, type: 'uuid') => {
  return (req: Request, res: Response, next: NextFunction) => {
    const value = req.params[param];

    if (type === 'uuid' && !UUID_REGEX.test(value)) {
      return res.status(400).json({ error: `${param} must be a valid UUID`, code: 'validation_failed' });
    }

    next();
  };
};
