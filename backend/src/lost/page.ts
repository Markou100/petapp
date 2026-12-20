import fs from 'fs';
import { Request, Response } from 'express';
import QRCode from 'qrcode';
import { pool } from '../config/db';
import { storedPath } from '../files/storage';
import { notify } from '../push/notify';
import { stripImageMetadata } from '../qr/metadata';
import { escapeHtml, Lang, pickLanguage, sendPage, sendUnavailable } from '../qr/pages';
import { lostUrl } from './reports';

const TOKEN = /^[A-Za-z0-9_-]{22}$/;
const MAX_MESSAGE = 1000;
const MAX_CONTACT = 200;
const SIGHTINGS_PER_REPORT_PER_DAY = 50;

const TEXT: Record<Lang, Record<string, string>> = {
  el: {
    missing: 'Χάθηκε', found: 'Βρέθηκε!', foundBody: 'Το κατοικίδιο είναι πίσω στο σπίτι του. Ευχαριστούμε όλους όσοι βοήθησαν.',
    lastSeen: 'Τελευταία φορά το είδαν', where: 'Δείτε το σημείο στον χάρτη', call: 'Κλήση στον ιδιοκτήτη',
    saw: 'Το είδα', message: 'Πού και πότε το είδατε (ή στείλτε την τοποθεσία σας παρακάτω)', contact: 'Πώς να επικοινωνήσουν μαζί σας (προαιρετικό)',
    location: 'Να σταλεί και η τοποθεσία μου', thanksTitle: 'Ευχαριστούμε!', thanks: 'Οι ιδιοκτήτες ειδοποιήθηκαν.',
    busy: 'Έχουν ήδη σταλεί πολλές αναφορές σήμερα. Οι ιδιοκτήτες έχουν ειδοποιηθεί.',
    empty: 'Γράψτε πού ή πότε το είδατε, ή στείλτε την τοποθεσία σας.', back: 'Πίσω',
    scan: 'Αν το δείτε, σαρώστε τον κωδικό ή ανοίξτε τον σύνδεσμο και πείτε το στους ιδιοκτήτες.',
  },
  en: {
    missing: 'Missing', found: 'Found!', foundBody: 'This pet is back home. Thank you to everyone who helped.',
    lastSeen: 'Last seen', where: 'See the spot on a map', call: 'Call the owner',
    saw: 'I saw this pet', message: 'Where and when you saw it (or send your location below)', contact: 'How they can reach you (optional)',
    location: 'Send my location too', thanksTitle: 'Thank you!', thanks: 'The owners have been told.',
    busy: 'Many reports have already been sent today. The owners have been told.',
    empty: 'Please say where or when you saw the pet, or send your location.', back: 'Back',
    scan: 'If you see this pet, scan the code or open the link and tell the owners.',
  },
};

// The report behind a link, open or closed, with only what the public page may show.
async function reportOfToken(token: string): Promise<any | null> {
  if (!TOKEN.test(token)) return null;
  return (
    (
      await pool.query(
        `SELECT r.id, r.pet_id, r.last_seen_at, r.lat, r.lng, r.description, r.found_at, p.name, p.photo_file_id, p.collar_phone
         FROM lost_reports r JOIN pets p ON p.id = r.pet_id WHERE r.token = $1`,
        [token]
      )
    ).rows[0] ?? null
  );
}

const athens = (at: Date, lang: Lang) =>
  new Intl.DateTimeFormat(lang === 'el' ? 'el-GR' : 'en-GB', { timeZone: 'Europe/Athens', dateStyle: 'long', timeStyle: 'short' }).format(at);

// The area, rounded to about a kilometre: enough to know where to look, never a doorstep.
// An owner often marks the pet missing from home.
const spot = (report: any) =>
  report.lat === null ? null : `https://www.google.com/maps/search/?api=1&query=${Number(report.lat).toFixed(2)},${Number(report.lng).toFixed(2)}`;

function facts(report: any, lang: Lang): string {
  const t = TEXT[lang];
  const e = escapeHtml;
  const map = spot(report);
  return (
    `<p>${e(t.lastSeen)}: <strong>${e(athens(report.last_seen_at, lang))}</strong>` +
    (map ? ` · <a href="${e(map)}" rel="noreferrer noopener">${e(t.where)}</a>` : '') +
    `</p>` +
    (report.description ? `<p class="note">${e(report.description)}</p>` : '')
  );
}

// Capital letters as Greek writes them: without the accent.
const capitals = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();

// What anyone sees after opening the link from a poster or a post.
export const lostPage = async (req: Request, res: Response) => {
  const token = String(req.params.token);
  const report = await reportOfToken(token);
  if (!report) return sendUnavailable(req, res);
  const lang = pickLanguage(req);
  const t = TEXT[lang];
  const e = escapeHtml;
  // Once the pet is home the link shows no picture: the photo may change, and the search is over.
  if (report.found_at) {
    return sendPage(res, 200, lang, `${report.name} — ${t.found}`, `<h1>${e(report.name)}: ${e(t.found)}</h1><p>${e(t.foundBody)}</p>`);
  }

  const photo = report.photo_file_id ? `<img class="pet" src="/l/${e(token)}/photo" alt="">` : '';
  sendPage(
    res,
    200,
    lang,
    `${t.missing}: ${report.name}`,
    `<p class="warn"><strong>${e(t.missing)}</strong></p>${photo}<h1>${e(report.name)}</h1>` +
      facts(report, lang) +
      (report.collar_phone ? `<a class="btn" href="tel:${e(report.collar_phone)}">${e(t.call)}</a>` : '') +
      `<form class="card" method="post" action="/l/${e(token)}/sighting">` +
      `<label>${e(t.message)}<textarea name="message" rows="3" maxlength="${MAX_MESSAGE}"></textarea></label>` +
      `<label>${e(t.contact)}<input type="text" name="contact" maxlength="${MAX_CONTACT}"></label>` +
      `<label><input type="checkbox" id="share-location"> ${e(t.location)}</label>` +
      `<input type="hidden" name="lat" id="lat"><input type="hidden" name="lng" id="lng">` +
      `<button type="submit">${e(t.saw)}</button></form>` +
      `<script src="/c/found.js"></script>`,
    { script: true, form: true }
  );
};

// A page to print and put up: the pet, when it went missing, and the link as a code to scan.
export const lostPoster = async (req: Request, res: Response) => {
  const token = String(req.params.token);
  const report = await reportOfToken(token);
  if (!report || report.found_at) return sendUnavailable(req, res);
  const lang = pickLanguage(req);
  const t = TEXT[lang];
  const e = escapeHtml;
  const qr = await QRCode.toString(lostUrl(token), { type: 'svg', errorCorrectionLevel: 'M', margin: 1, width: 260 });
  sendPage(
    res,
    200,
    lang,
    `${t.missing}: ${report.name}`,
    `<div style="text-align:center">` +
      `<h1 style="font-size:3.2rem;color:#b91c1c;margin:.2em 0">${e(capitals(t.missing))}</h1>` +
      (report.photo_file_id ? `<img class="pet" src="/l/${e(token)}/photo" alt="">` : '') +
      `<h1 style="font-size:2.4rem">${e(report.name)}</h1>` +
      facts({ ...report, lat: null }, lang) +
      (report.collar_phone ? `<p style="font-size:1.6rem"><strong>${e(report.collar_phone)}</strong></p>` : '') +
      `<p>${e(t.scan)}</p>${qr}<p class="meta">${e(lostUrl(token))}</p></div>`
  );
};

export const lostPhoto = async (req: Request, res: Response) => {
  const report = await reportOfToken(String(req.params.token));
  if (!report || report.found_at) return res.status(404).end();
  await sendPetPhoto(res, report.pet_id);
};

// A pet's photo for a public page: cleaned of where it was taken, or not shown at all.
export async function sendPetPhoto(res: Response, petId: string): Promise<void> {
  const file = (
    await pool.query('SELECT f.stored_name, f.mime FROM pets p JOIN files f ON f.id = p.photo_file_id AND f.pet_id = p.id WHERE p.id = $1', [petId])
  ).rows[0];
  if (!file) return void res.status(404).end();
  const location = storedPath(file.stored_name);
  if (!fs.existsSync(location)) return void res.status(410).end();
  const cleaned = stripImageMetadata(await fs.promises.readFile(location), file.mime);
  if (!cleaned) return void res.status(404).end();
  res.setHeader('Content-Type', file.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.send(cleaned);
}

const clean = (value: unknown, max: number): string | null => (typeof value === 'string' ? value.trim().slice(0, max) || null : null);

function coordinates(lat: unknown, lng: unknown): { lat: number | null; lng: number | null } {
  const read = (value: unknown, limit: number) => {
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
    return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
  };
  const a = read(lat, 90);
  const b = read(lng, 180);
  return a === null || b === null ? { lat: null, lng: null } : { lat: a, lng: b };
}

// Records a sighting of a missing pet and tells its owners at once. Returns 'closed' when
// the pet is no longer missing and 'busy' when the report has had its fill for the day.
export async function addSighting(
  reportId: string,
  source: 'link' | 'app',
  userId: string | null,
  fields: { message?: unknown; contact?: unknown; lat?: unknown; lng?: unknown }
): Promise<'ok' | 'closed' | 'busy' | 'empty'> {
  // A sighting has to say something or show somewhere: an empty one only alarms the owners.
  const place = coordinates(fields.lat, fields.lng);
  const message = clean(fields.message, MAX_MESSAGE);
  if (!message && place.lat === null) return 'empty';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const report = (
      await client.query(
        'SELECT r.id, r.pet_id, r.found_at, p.name FROM lost_reports r JOIN pets p ON p.id = r.pet_id WHERE r.id = $1 FOR UPDATE OF r',
        [reportId]
      )
    ).rows[0];
    if (!report || report.found_at) {
      await client.query('ROLLBACK');
      return 'closed';
    }
    const recent = await client.query("SELECT count(*)::int AS n FROM sightings WHERE lost_report_id = $1 AND created_at > NOW() - interval '1 day'", [reportId]);
    if (recent.rows[0].n >= SIGHTINGS_PER_REPORT_PER_DAY) {
      await client.query('ROLLBACK');
      return 'busy';
    }
    const made = await client.query(
      'INSERT INTO sightings (lost_report_id, source, user_id, message, contact, lat, lng) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id',
      [reportId, source, userId, message, clean(fields.contact, MAX_CONTACT), place.lat, place.lng]
    );
    const owners = await client.query("SELECT user_id FROM pet_members WHERE pet_id = $1 AND role = 'owner'", [report.pet_id]);
    // What was written is read inside the app, not on a lock screen.
    await notify(client, owners.rows.map((o) => o.user_id), {
      kind: 'own_pet_alert',
      title: { el: 'Το είδαν;', en: 'A sighting' },
      body: { el: `Κάποιος λέει ότι είδε το κατοικίδιο ${report.name}`, en: `Someone says they saw ${report.name}` },
      data: { pet_id: report.pet_id, sighting_id: made.rows[0].id },
    });
    await client.query('COMMIT');
    return 'ok';
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

// The form on the public page.
export const reportSighting = async (req: Request, res: Response) => {
  const report = await reportOfToken(String(req.params.token));
  if (!report) return sendUnavailable(req, res);
  const lang = pickLanguage(req);
  const t = TEXT[lang];
  const outcome = report.found_at ? 'closed' : await addSighting(report.id, 'link', null, req.body ?? {});
  if (outcome === 'empty') return sendPage(res, 400, lang, t.empty, `<h1>${escapeHtml(t.empty)}</h1><p><a href="/l/${escapeHtml(String(req.params.token))}">${escapeHtml(t.back)}</a></p>`);
  if (outcome === 'closed') return sendPage(res, 410, lang, t.found, `<h1>${escapeHtml(t.found)}</h1><p>${escapeHtml(t.foundBody)}</p>`);
  if (outcome === 'busy') return sendPage(res, 429, lang, t.busy, `<h1>${escapeHtml(t.busy)}</h1>`);
  sendPage(res, 200, lang, t.thanksTitle, `<h1>${escapeHtml(t.thanksTitle)}</h1><p>${escapeHtml(t.thanks)}</p>`);
};
