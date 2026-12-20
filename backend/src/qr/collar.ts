import crypto from 'crypto';
import fs from 'fs';
import { Request, Response } from 'express';
import { Pool } from 'pg';
import { pool } from '../config/db';
import { env } from '../config/env';
import { sendError } from '../http/errors';
import { AccessError, PetRequest, sendAccessError, withPetLocked } from '../pets/access';
import { storedPath } from '../files/storage';
import { notify } from '../push/notify';
import { stripImageMetadata } from './metadata';
import { escapeHtml, Lang, pickLanguage, sendPage, sendUnavailable } from './pages';

// No 0/O, 1/I/L: a code may be read off a tag and typed.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/;
const MAX_MESSAGE = 1000;
const MAX_CONTACT = 200;
const REPORTS_PER_PET_PER_DAY = 20;
const LOCATION_DAYS = 30;

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

function newCode(): string {
  let code = '';
  for (let i = 0; i < 10; i++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return code;
}

const present = (code: string, phone: string | null) => ({ code, url: `${env.publicUrl}/c/${code}`, phone });

// The pet's code, made the first time it is asked for.
async function codeOfPet(db: Queryable, petId: string): Promise<string> {
  await db.query('INSERT INTO collar_codes (pet_id, code) VALUES ($1, $2) ON CONFLICT (pet_id) WHERE replaced_at IS NULL DO NOTHING', [petId, newCode()]);
  return (await db.query('SELECT code FROM collar_codes WHERE pet_id = $1 AND replaced_at IS NULL', [petId])).rows[0].code;
}

const phoneOfPet = async (db: Queryable, petId: string): Promise<string | null> =>
  (await db.query('SELECT collar_phone FROM pets WHERE id = $1', [petId])).rows[0]?.collar_phone ?? null;

export const getCollarCode = async (req: PetRequest, res: Response) => {
  res.json(present(await codeOfPet(pool, req.petId!), await phoneOfPet(pool, req.petId!)));
};

// For a lost tag: the old code stops showing the pet and a new one takes its place.
export const replaceCollarCode = async (req: PetRequest, res: Response) => {
  try {
    const code = await withPetLocked(pool, req.petId!, req.userId!, 'manage', async (client) => {
      await client.query('UPDATE collar_codes SET replaced_at = NOW() WHERE pet_id = $1 AND replaced_at IS NULL', [req.petId]);
      return codeOfPet(client, req.petId!);
    });
    res.json(present(code, await phoneOfPet(pool, req.petId!)));
  } catch (error) {
    if (error instanceof AccessError) return sendAccessError(res, error);
    throw error;
  }
};

// The phone number shown on the collar page, or none.
export const setCollarPhone = async (req: PetRequest, res: Response) => {
  const raw = req.body?.phone;
  let phone: string | null = null;
  if (raw !== null && raw !== undefined && raw !== '') {
    if (typeof raw !== 'string') return sendError(res, 400, 'validation_failed', 'phone must be a phone number');
    phone = raw.replace(/[\s().-]/g, '');
    if (!/^\+?[0-9]{8,15}$/.test(phone)) return sendError(res, 400, 'validation_failed', 'phone must be a phone number');
  }
  try {
    await withPetLocked(pool, req.petId!, req.userId!, 'manage', (client) =>
      client.query('UPDATE pets SET collar_phone = $1, collar_phone_by = $2, updated_at = NOW() WHERE id = $3', [phone, phone ? req.userId : null, req.petId])
    );
    res.json(present(await codeOfPet(pool, req.petId!), phone));
  } catch (error) {
    if (error instanceof AccessError) return sendAccessError(res, error);
    throw error;
  }
};

export const listFoundReports = async (req: PetRequest, res: Response) => {
  const rows = await pool.query(
    'SELECT id, message, contact, lat, lng, created_at FROM found_reports WHERE pet_id = $1 ORDER BY created_at DESC LIMIT 50',
    [req.petId]
  );
  res.json(rows.rows);
};

const TEXT: Record<Lang, Record<string, string>> = {
  el: {
    hello: 'Γεια, είμαι',
    intro: 'Αν με βρήκατε μόνο μου, πείτε το στους δικούς μου. Θα ειδοποιηθούν αμέσως.',
    call: 'Κλήση στον ιδιοκτήτη',
    found: 'Βρήκα αυτό το κατοικίδιο',
    message: 'Μήνυμα (προαιρετικό): πού βρίσκεστε, πώς είναι',
    contact: 'Πώς να επικοινωνήσουν μαζί σας (προαιρετικό)',
    location: 'Να σταλεί και η τοποθεσία μου',
    thanksTitle: 'Ευχαριστούμε!',
    thanks: 'Οι ιδιοκτήτες ειδοποιήθηκαν. Αν μπορείτε, μείνετε κοντά στο κατοικίδιο.',
    retired: 'Αυτή η ετικέτα δεν χρησιμοποιείται πια.',
    busy: 'Έχουν ήδη σταλεί πολλές αναφορές. Οι ιδιοκτήτες έχουν ειδοποιηθεί.',
  },
  en: {
    hello: 'Hi, I am',
    intro: 'If you found me on my own, please tell my family. They are notified at once.',
    call: 'Call the owner',
    found: 'I found this pet',
    message: 'Message (optional): where you are, how the pet is',
    contact: 'How they can reach you (optional)',
    location: 'Send my location too',
    thanksTitle: 'Thank you!',
    thanks: 'The owners have been told. If you can, stay near the pet.',
    retired: 'This tag is no longer in use.',
    busy: 'Many reports have already been sent. The owners have been told.',
  },
};

// The pet behind a code. 'retired' for a code that was replaced.
async function petOfCode(code: string): Promise<{ petId: string } | 'retired' | null> {
  if (!CODE.test(code)) return null;
  const row = (await pool.query('SELECT pet_id, replaced_at FROM collar_codes WHERE code = $1', [code])).rows[0];
  if (!row) return null;
  return row.replaced_at ? 'retired' : { petId: row.pet_id };
}

function sendRetired(req: Request, res: Response): void {
  const lang = pickLanguage(req);
  sendPage(res, 410, lang, TEXT[lang].retired, `<h1>${escapeHtml(TEXT[lang].retired)}</h1>`);
}

// What anyone sees after scanning a collar: the name, the photo, and a way to tell the
// owners. Nothing about the record, and nothing about who the owners are.
export const collarPage = async (req: Request, res: Response) => {
  const code = String(req.params.code);
  const link = await petOfCode(code);
  if (link === 'retired') return sendRetired(req, res);
  if (!link) return sendUnavailable(req, res);

  const pet = (await pool.query('SELECT name, photo_file_id, collar_phone FROM pets WHERE id = $1', [link.petId])).rows[0];
  if (!pet) return sendUnavailable(req, res);

  const lang = pickLanguage(req);
  const t = TEXT[lang];
  const e = escapeHtml;
  sendPage(
    res,
    200,
    lang,
    pet.name,
    (pet.photo_file_id ? `<img class="pet" src="/c/${e(code)}/photo" alt="">` : '') +
      `<h1>${e(t.hello)} ${e(pet.name)}</h1><p>${e(t.intro)}</p>` +
      (pet.collar_phone ? `<a class="btn" href="tel:${e(pet.collar_phone)}">${e(t.call)}</a>` : '') +
      `<form class="card" method="post" action="/c/${e(code)}/found">` +
      `<label>${e(t.message)}<textarea name="message" rows="3" maxlength="${MAX_MESSAGE}"></textarea></label>` +
      `<label>${e(t.contact)}<input type="text" name="contact" maxlength="${MAX_CONTACT}"></label>` +
      `<label><input type="checkbox" id="share-location"> ${e(t.location)}</label>` +
      `<input type="hidden" name="lat" id="lat"><input type="hidden" name="lng" id="lng">` +
      `<button type="submit">${e(t.found)}</button></form>` +
      `<script src="/c/found.js"></script>`,
    { script: true, form: true }
  );
};

// The small script behind "send my location": it asks the browser only when the box is ticked.
export const foundScript = (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // The place is read only while the box is ticked, and looked at again when the phone
  // answers (which can be seconds later). The button waits meanwhile, so a ticked box
  // never sends the report without the place by accident.
  res.send(
    `(function(){var box=document.getElementById('share-location');if(!box||!navigator.geolocation)return;` +
      `var lat=document.getElementById('lat'),lng=document.getElementById('lng'),btn=document.querySelector('button[type=submit]');` +
      `box.addEventListener('change',function(){lat.value='';lng.value='';if(!box.checked){btn.disabled=false;return;}` +
      `btn.disabled=true;` +
      `navigator.geolocation.getCurrentPosition(function(p){if(!box.checked)return;lat.value=p.coords.latitude;lng.value=p.coords.longitude;btn.disabled=false;},` +
      `function(){box.checked=false;btn.disabled=false;},{enableHighAccuracy:true,timeout:15000});});})();`
  );
};

export const collarPhoto = async (req: Request, res: Response) => {
  const link = await petOfCode(String(req.params.code));
  if (!link || link === 'retired') return res.status(404).end();
  const file = (
    await pool.query('SELECT f.stored_name, f.mime FROM pets p JOIN files f ON f.id = p.photo_file_id AND f.pet_id = p.id WHERE p.id = $1', [link.petId])
  ).rows[0];
  if (!file) return res.status(404).end();
  const location = storedPath(file.stored_name);
  if (!fs.existsSync(location)) return res.status(410).end();
  // A photo can carry where it was taken. That is removed before a stranger gets it;
  // a kind of image that cannot be cleaned is not shown.
  const cleaned = stripImageMetadata(await fs.promises.readFile(location), file.mime);
  if (!cleaned) return res.status(404).end();
  res.setHeader('Content-Type', file.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.send(cleaned);
};

function text(value: unknown, max: number): string | null {
  const cleaned = typeof value === 'string' ? value.trim().slice(0, max) : '';
  return cleaned || null;
}

function coordinate(value: unknown, limit: number): number | null {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) <= limit ? n : null;
}

// A finder says they found the pet. Every owner is told at once.
export const reportFound = async (req: Request, res: Response) => {
  const link = await petOfCode(String(req.params.code));
  if (link === 'retired') return sendRetired(req, res);
  if (!link) return sendUnavailable(req, res);
  const lang = pickLanguage(req);
  const t = TEXT[lang];

  let lat = coordinate(req.body?.lat, 90);
  let lng = coordinate(req.body?.lng, 180);
  if (lat === null || lng === null) lat = lng = null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const pet = (await client.query('SELECT name FROM pets WHERE id = $1 FOR UPDATE', [link.petId])).rows[0];
    if (!pet) {
      await client.query('ROLLBACK');
      return sendUnavailable(req, res);
    }
    // The tag may have been replaced a moment ago, while this report waited its turn.
    const stillInUse = await client.query('SELECT 1 FROM collar_codes WHERE code = $1 AND pet_id = $2 AND replaced_at IS NULL', [String(req.params.code), link.petId]);
    if (stillInUse.rows.length === 0) {
      await client.query('ROLLBACK');
      return sendRetired(req, res);
    }
    const recent = await client.query("SELECT count(*)::int AS n FROM found_reports WHERE pet_id = $1 AND created_at > NOW() - interval '1 day'", [link.petId]);
    if (recent.rows[0].n >= REPORTS_PER_PET_PER_DAY) {
      await client.query('ROLLBACK');
      return sendPage(res, 429, lang, t.busy, `<h1>${escapeHtml(t.busy)}</h1>`);
    }
    const report = await client.query(
      'INSERT INTO found_reports (pet_id, message, contact, lat, lng) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [link.petId, text(req.body?.message, MAX_MESSAGE), text(req.body?.contact, MAX_CONTACT), lat, lng]
    );
    const owners = await client.query("SELECT user_id FROM pet_members WHERE pet_id = $1 AND role = 'owner'", [link.petId]);
    // What the finder wrote is read inside the app, not on a lock screen.
    await notify(client, owners.rows.map((o) => o.user_id), {
      kind: 'own_pet_alert',
      title: { el: 'Βρέθηκε το κατοικίδιό σας;', en: 'Was your pet found?' },
      body: {
        el: `Κάποιος σάρωσε το κολάρο και λέει ότι βρήκε το κατοικίδιο ${pet.name}`,
        en: `Someone scanned the collar and says they found ${pet.name}`,
      },
      data: { pet_id: link.petId, report_id: report.rows[0].id },
    });
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  sendPage(res, 200, lang, t.thanksTitle, `<h1>${escapeHtml(t.thanksTitle)}</h1><p>${escapeHtml(t.thanks)}</p>`);
};

// Where a finder was is kept only as long as it is useful.
export async function purgeReportLocations(db: Pool): Promise<void> {
  await db.query(`UPDATE found_reports SET lat = NULL, lng = NULL WHERE lat IS NOT NULL AND created_at < NOW() - interval '${LOCATION_DAYS} days'`);
}
