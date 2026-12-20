import crypto from 'crypto';
import { Request, Response } from 'express';
import QRCode from 'qrcode';
import { pool } from '../config/db';
import { env } from '../config/env';
import { sendError } from '../http/errors';
import { AuthRequest } from '../middleware/auth';
import { escapeHtml, Lang, pickLanguage, sendPage, sendUnavailable } from '../qr/pages';
import { findListing, isListingType, ListingType, photoUrl } from './listings';

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const STICKER_CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{10}$/;

const urlOf = (code: string) => `${env.publicUrl}/p/${code}`;

function newCode(): string {
  let code = '';
  for (let i = 0; i < 10; i++) code += ALPHABET[crypto.randomInt(ALPHABET.length)];
  return code;
}

// The listing's sticker code, made the first time it is asked for.
async function codeOf(type: ListingType, id: string): Promise<string> {
  await pool.query(
    'INSERT INTO stickers (code, listing_type, listing_id) VALUES ($1, $2, $3) ON CONFLICT (listing_type, listing_id) WHERE replaced_at IS NULL DO NOTHING',
    [newCode(), type, id]
  );
  return (await pool.query('SELECT code FROM stickers WHERE listing_type = $1 AND listing_id = $2 AND replaced_at IS NULL', [type, id])).rows[0].code;
}

// The listing in the address, if this person may handle its sticker: an admin for any
// listing, a keeper for their own approved shop. Anyone else learns nothing.
async function stickerListing(req: AuthRequest): Promise<any | null> {
  const { type, id } = req.params;
  if (!isListingType(type)) return null;
  const listing = await findListing(pool, type, id);
  if (!listing) return null;
  if (req.userRole === 'admin') return listing;
  return type === 'shop' && listing.visible && listing.owner_id === req.userId ? listing : null;
}

export const getSticker = async (req: AuthRequest, res: Response) => {
  const listing = await stickerListing(req);
  if (!listing) return sendError(res, 404, 'not_found', 'Not found');
  const code = await codeOf(listing.type, listing.id);
  res.json({ code, url: urlOf(code) });
};

// The sticker as a picture to print.
export const getStickerImage = async (req: AuthRequest, res: Response) => {
  const listing = await stickerListing(req);
  if (!listing) return sendError(res, 404, 'not_found', 'Not found');
  const svg = await QRCode.toString(urlOf(await codeOf(listing.type, listing.id)), { type: 'svg', errorCorrectionLevel: 'M', margin: 2, width: 600 });
  res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  res.send(svg);
};

// For a sticker that was copied or torn off: the old code stops working.
export const replaceSticker = async (req: AuthRequest, res: Response) => {
  const { type, id } = req.params;
  if (!isListingType(type) || !(await findListing(pool, type, id))) return sendError(res, 404, 'not_found', 'Not found');
  await pool.query('UPDATE stickers SET replaced_at = NOW() WHERE listing_type = $1 AND listing_id = $2 AND replaced_at IS NULL', [type, id]);
  const code = await codeOf(type, id);
  res.json({ code, url: urlOf(code) });
};

// The visible listing a sticker in use points at.
export async function listingOfCode(code: string): Promise<any | null> {
  if (!STICKER_CODE.test(code)) return null;
  const sticker = (await pool.query('SELECT listing_type, listing_id FROM stickers WHERE code = $1 AND replaced_at IS NULL', [code])).rows[0];
  if (!sticker) return null;
  const listing = await findListing(pool, sticker.listing_type, sticker.listing_id);
  return listing?.visible ? listing : null;
}

const TEXT: Record<Lang, Record<string, string>> = {
  el: {
    cafe: 'Καφέ', bar: 'Μπαρ', restaurant: 'Εστιατόριο', other: 'Χώρος', shop: 'Κατάστημα για κατοικίδια',
    friendly: 'Φιλικό προς τα κατοικίδια',
    inside: 'Τα κατοικίδια είναι ευπρόσδεκτα και μέσα', outside: 'Τα κατοικίδια είναι ευπρόσδεκτα στον εξωτερικό χώρο',
    water: 'Διαθέτει μπολ με νερό', size: 'Όριο μεγέθους', hours: 'Ώρες', phone: 'Τηλέφωνο', brands: 'Μάρκες',
    app: 'Με την εφαρμογή PetApp, σαρώστε αυτό το αυτοκόλλητο στην πρώτη σας επίσκεψη και κερδίστε πόντους.',
    get: 'Κατεβάστε την εφαρμογή',
  },
  en: {
    cafe: 'Café', bar: 'Bar', restaurant: 'Restaurant', other: 'Place', shop: 'Pet shop',
    friendly: 'Pet friendly',
    inside: 'Pets are welcome inside too', outside: 'Pets are welcome in the outdoor area',
    water: 'A water bowl is provided', size: 'Size limit', hours: 'Hours', phone: 'Phone', brands: 'Brands',
    app: 'With the PetApp app, scan this sticker on your first visit and earn points.',
    get: 'Get the app',
  },
};

// What anyone sees after scanning a door sticker with their phone's camera.
export const stickerPage = async (req: Request, res: Response) => {
  const listing = await listingOfCode(String(req.params.code));
  if (!listing) return sendUnavailable(req, res);
  const lang = pickLanguage(req);
  const t = TEXT[lang];
  const e = escapeHtml;
  const photo = photoUrl(listing.photo_name);
  const where = [listing.address, listing.city].filter(Boolean).join(', ');

  const lines = [
    listing.type === 'place' ? t[listing.pets_allowed] : null,
    listing.type === 'place' && listing.water_bowl ? t.water : null,
    listing.size_limit ? `${t.size}: ${listing.size_limit}` : null,
    listing.hours ? `${t.hours}: ${listing.hours}` : null,
    listing.type === 'shop' && listing.brands?.length ? `${t.brands}: ${listing.brands.join(', ')}` : null,
  ].filter(Boolean) as string[];

  sendPage(
    res,
    200,
    lang,
    listing.name,
    (photo ? `<img class="pet" src="${e(photo)}" alt="">` : '') +
      `<h1>${e(listing.name)}</h1>` +
      `<p><span class="tag">${e(listing.type === 'shop' ? t.shop : t[listing.kind])}</span>${listing.type === 'place' ? `<span class="tag">${e(t.friendly)}</span>` : ''}</p>` +
      (where ? `<p>${e(where)}</p>` : '') +
      (listing.description ? `<p class="note">${e(listing.description)}</p>` : '') +
      `<div class="card">${lines.map((line) => `<div>${e(line)}</div>`).join('')}` +
      (listing.phone ? `<div>${e(t.phone)}: <a href="tel:${e(listing.phone)}">${e(listing.phone)}</a></div>` : '') +
      `</div>` +
      `<p>${e(t.app)}</p>` +
      (env.appInstallUrl ? `<a class="btn" href="${e(env.appInstallUrl)}">${e(t.get)}</a>` : '')
  );
};
