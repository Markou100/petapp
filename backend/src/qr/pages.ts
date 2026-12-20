import { Request, Response } from 'express';

export type Lang = 'el' | 'en';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Greek unless the browser's first choice is English.
export function pickLanguage(req: Request): Lang {
  const first = String(req.headers['accept-language'] || '').split(',')[0].trim().toLowerCase();
  return first.startsWith('en') ? 'en' : 'el';
}

const STYLE = `
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;margin:0;background:#f4f7f5;color:#1b2b24;line-height:1.45}
main{max-width:640px;margin:0 auto;padding:16px}
h1{color:#2D6A4F;font-size:1.6rem;margin:.4em 0}
h2{font-size:1.1rem;margin:1.4em 0 .4em}
.card{background:#fff;border-radius:12px;padding:14px 16px;margin:10px 0;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.meta{color:#5b6b63;font-size:.9rem}
.tag{display:inline-block;background:#e3efe8;color:#2D6A4F;border-radius:999px;padding:2px 10px;font-size:.8rem;margin-right:6px}
.note{white-space:pre-wrap;margin:.4em 0 0}
.warn{background:#fff7e0;border-left:4px solid #e0a800;padding:10px 12px;border-radius:6px;font-size:.9rem}
img.pet{width:100%;max-height:340px;object-fit:cover;border-radius:12px}
a.btn,button{display:block;width:100%;box-sizing:border-box;text-align:center;background:#2D6A4F;color:#fff;border:0;border-radius:10px;padding:14px;font-size:1rem;text-decoration:none;margin:10px 0}
textarea,input[type=text]{width:100%;box-sizing:border-box;padding:10px;border:1px solid #c5d2cb;border-radius:8px;font:inherit;margin:4px 0 10px}
label{font-size:.9rem;color:#33443c}
`;

// Sends a whole page with the headers every public page carries: never stored, never
// indexed, never framed, no address passed on, and nothing loaded from anywhere else.
export function sendPage(res: Response, status: number, lang: Lang, title: string, body: string, options: { script?: boolean; form?: boolean } = {}): void {
  res.status(status);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'none'",
      "style-src 'unsafe-inline'",
      "img-src 'self'",
      options.script ? "script-src 'self'" : null,
      options.form ? "form-action 'self'" : "form-action 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
    ]
      .filter(Boolean)
      .join('; ')
  );
  res.send(
    `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">` +
      `<title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`
  );
}

// The one answer for every code that does not work, whatever the reason.
export function sendUnavailable(req: Request, res: Response): void {
  const lang = pickLanguage(req);
  const text =
    lang === 'el'
      ? { title: 'Μη διαθέσιμο', body: 'Αυτός ο σύνδεσμος δεν είναι διαθέσιμος. Μπορεί να έχει λήξει ή να έχει ακυρωθεί.' }
      : { title: 'Not available', body: 'This link is not available. It may have expired or been cancelled.' };
  sendPage(res, 404, lang, text.title, `<h1>${text.title}</h1><p>${text.body}</p>`);
}
