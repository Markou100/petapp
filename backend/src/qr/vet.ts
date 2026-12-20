import crypto from 'crypto';
import fs from 'fs';
import { Request, Response } from 'express';
import { pool } from '../config/db';
import { env } from '../config/env';
import { sendError } from '../http/errors';
import { AuthRequest } from '../middleware/auth';
import { AccessError, PetRequest, petRole, sendAccessError, withPetLocked } from '../pets/access';
import { storedPath } from '../files/storage';
import { timelineOfPets } from '../timeline/controller';
import { escapeHtml, Lang, pickLanguage, sendPage, sendUnavailable } from './pages';

const LIFETIME_HOURS = 24;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

const urlOf = (token: string) => `${env.publicUrl}/v/${token}`;

function statusOf(row: { cancelled_at: Date | null; expires_at: Date }, now: Date = new Date()): 'active' | 'cancelled' | 'expired' {
  if (row.cancelled_at) return 'cancelled';
  return row.expires_at.getTime() <= now.getTime() ? 'expired' : 'active';
}

// A new code. Any earlier one that still worked stops working: one link at a time.
export const createVetCode = async (req: PetRequest, res: Response) => {
  try {
    const created = await withPetLocked(pool, req.petId!, req.userId!, 'manage', async (client) => {
      await client.query('UPDATE vet_codes SET cancelled_at = NOW() WHERE pet_id = $1 AND cancelled_at IS NULL AND expires_at > NOW()', [req.petId]);
      const token = crypto.randomBytes(32).toString('base64url');
      const row = await client.query(
        `INSERT INTO vet_codes (pet_id, token, created_by, expires_at)
         VALUES ($1, $2, $3, NOW() + interval '${LIFETIME_HOURS} hours') RETURNING id, token, expires_at`,
        [req.petId, token, req.userId]
      );
      return row.rows[0];
    });
    res.status(201).json({ id: created.id, url: urlOf(created.token), expires_at: created.expires_at });
  } catch (error) {
    if (error instanceof AccessError) return sendAccessError(res, error);
    throw error;
  }
};

// The latest codes. Only one that still works carries its link.
export const listVetCodes = async (req: PetRequest, res: Response) => {
  const rows = await pool.query(
    `SELECT id, token, created_at, expires_at, cancelled_at, first_opened_at, last_opened_at, open_count
     FROM vet_codes WHERE pet_id = $1 ORDER BY created_at DESC LIMIT 10`,
    [req.petId]
  );
  res.json(
    rows.rows.map(({ token, ...row }) => {
      const status = statusOf(row);
      return { ...row, status, ...(status === 'active' ? { url: urlOf(token) } : {}) };
    })
  );
};

export const cancelVetCode = async (req: AuthRequest, res: Response) => {
  const found = await pool.query('SELECT pet_id FROM vet_codes WHERE id = $1', [req.params.id]);
  const role = found.rows[0] ? await petRole(pool, req.userId!, found.rows[0].pet_id) : null;
  if (!role) return sendError(res, 404, 'not_found', 'Not found');
  if (role !== 'owner') return sendError(res, 403, 'forbidden', 'Only an owner can do this');
  await pool.query('UPDATE vet_codes SET cancelled_at = COALESCE(cancelled_at, NOW()) WHERE id = $1', [req.params.id]);
  res.status(204).send();
};

// The pet a link opens, if the link still works: not expired, not cancelled, and made
// by someone who is still an owner of that pet.
async function petOfToken(token: string): Promise<{ codeId: string; petId: string; expiresAt: Date } | null> {
  if (!TOKEN.test(token)) return null;
  const found = await pool.query(
    `SELECT c.id, c.pet_id, c.expires_at FROM vet_codes c
     JOIN pet_members m ON m.pet_id = c.pet_id AND m.user_id = c.created_by AND m.role = 'owner'
     WHERE c.token = $1 AND c.cancelled_at IS NULL AND c.expires_at > NOW()`,
    [token]
  );
  const row = found.rows[0];
  return row ? { codeId: row.id, petId: row.pet_id, expiresAt: row.expires_at } : null;
}

const TEXT: Record<Lang, Record<string, string>> = {
  el: {
    record: 'Ιστορικό',
    readOnly: 'Μόνο για ανάγνωση. Ο σύνδεσμος λήγει:',
    disclaimer: 'Οι πληροφορίες έχουν καταχωριστεί από τον ιδιοκτήτη και δεν είναι επίσημο κτηνιατρικό αρχείο ούτε ιατρική συμβουλή.',
    species: 'Είδος', breed: 'Φυλή', born: 'Γέννηση', weight: 'Βάρος', nextDue: 'Επόμενη δόση', files: 'Αρχεία', file: 'Αρχείο',
    empty: 'Δεν υπάρχουν καταχωρίσεις.',
    vaccination: 'Εμβόλιο', vet_visit: 'Επίσκεψη', medication: 'Φάρμακο', weight_type: 'Βάρος', document: 'Έγγραφο', note: 'Σημείωση',
    dog: 'Σκύλος', cat: 'Γάτα',
  },
  en: {
    record: 'Record',
    readOnly: 'Read only. This link expires:',
    disclaimer: 'This information was entered by the owner. It is not an official veterinary record and not medical advice.',
    species: 'Species', breed: 'Breed', born: 'Born', weight: 'Weight', nextDue: 'Next due', files: 'Files', file: 'File',
    empty: 'There are no entries.',
    vaccination: 'Vaccination', vet_visit: 'Vet visit', medication: 'Medication', weight_type: 'Weight', document: 'Document', note: 'Note',
    dog: 'Dog', cat: 'Cat',
  },
};

function athensTime(at: Date): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', dateStyle: 'short', timeStyle: 'short' }).format(at);
}

// The read-only page a vet sees.
export const vetPage = async (req: Request, res: Response) => {
  const token = String(req.params.token);
  const link = await petOfToken(token);
  if (!link) return sendUnavailable(req, res);

  const pet = (await pool.query('SELECT name, species, breed, date_of_birth, weight_kg FROM pets WHERE id = $1', [link.petId])).rows[0];
  if (!pet) return sendUnavailable(req, res);
  // A link preview asks only for the headers; that is not a vet reading the record.
  if (req.method === 'GET') await pool.query(
    'UPDATE vet_codes SET open_count = open_count + 1, first_opened_at = COALESCE(first_opened_at, NOW()), last_opened_at = NOW() WHERE id = $1',
    [link.codeId]
  );

  const lang = pickLanguage(req);
  const t = TEXT[lang];
  const e = escapeHtml;
  const entries = await timelineOfPets(pool, [link.petId]);

  const facts = [
    [t.species, t[pet.species] ?? pet.species],
    [t.breed, pet.breed],
    [t.born, pet.date_of_birth],
    [t.weight, pet.weight_kg === null ? null : `${Number(pet.weight_kg)} kg`],
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => `<div><span class="meta">${e(label)}:</span> ${e(value)}</div>`)
    .join('');

  const cards = entries
    .map((entry: any) => {
      const type = entry.type === 'weight' ? t.weight_type : t[entry.type] ?? entry.type;
      const files = (entry.files as Array<{ id: string; name: string | null }>)
        .map((file, i) => `<a href="/v/${e(token)}/files/${e(file.id)}">${e(file.name || `${t.file} ${i + 1}`)}</a>`)
        .join(' · ');
      return (
        `<div class="card"><span class="tag">${e(type)}</span><span class="meta">${e(entry.entry_date)}</span>` +
        (entry.title ? `<div><strong>${e(entry.title)}</strong></div>` : '') +
        (entry.weight_kg !== null && entry.weight_kg !== undefined ? `<div>${e(entry.weight_kg)} kg</div>` : '') +
        (entry.next_due_date ? `<div class="meta">${e(t.nextDue)}: ${e(entry.next_due_date)}</div>` : '') +
        (entry.notes ? `<p class="note">${e(entry.notes)}</p>` : '') +
        (files ? `<div class="meta">${e(t.files)}: ${files}</div>` : '') +
        `</div>`
      );
    })
    .join('');

  sendPage(
    res,
    200,
    lang,
    `${pet.name} — ${t.record}`,
    `<h1>${e(pet.name)}</h1><div class="card">${facts}</div>` +
      `<p class="warn">${e(t.disclaimer)}</p>` +
      `<p class="meta">${e(t.readOnly)} ${e(athensTime(link.expiresAt))}</p>` +
      `<h2>${e(t.record)}</h2>${cards || `<p class="meta">${e(t.empty)}</p>`}`
  );
};

// A file from the pet's timeline, through a link that still works. Nothing else.
export const vetFile = async (req: Request, res: Response) => {
  const link = await petOfToken(String(req.params.token));
  const fileId = String(req.params.fileId);
  if (!link || !UUID.test(fileId)) return sendUnavailable(req, res);

  const found = await pool.query(
    `SELECT f.stored_name, f.mime, f.original_name FROM files f
     WHERE f.id = $1 AND f.pet_id = $2
       AND EXISTS (SELECT 1 FROM timeline_entry_files ef JOIN timeline_entries en ON en.id = ef.entry_id
                   WHERE ef.file_id = f.id AND en.pet_id = $2)`,
    [fileId, link.petId]
  );
  const file = found.rows[0];
  if (!file) return sendUnavailable(req, res);

  const location = storedPath(file.stored_name);
  if (!fs.existsSync(location)) return res.status(410).end();

  res.setHeader('Content-Type', file.mime);
  if (file.mime === 'application/pdf') {
    // Browsers do not show a PDF inside a locked-down frame, so it is handed over as a download.
    const name = String(file.original_name || '').replace(/[^A-Za-z0-9._ -]/g, '_').slice(0, 100).trim() || 'document.pdf';
    res.setHeader('Content-Disposition', `attachment; filename="${name.toLowerCase().endsWith('.pdf') ? name : `${name}.pdf`}"`);
  } else {
    res.setHeader('Content-Disposition', 'inline');
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.setHeader('Referrer-Policy', 'no-referrer');
  // A stored file is only ever shown, never run as a page.
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  fs.createReadStream(location).on('error', () => res.destroy()).pipe(res);
};
