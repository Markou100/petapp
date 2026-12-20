import { pool } from '../config/db';

// Shops and places share the map, stickers, check-ins, reports and photos. This is the
// one place that knows how to read either as a "listing".

export type ListingType = 'shop' | 'place';
export const isListingType = (value: unknown): value is ListingType => value === 'shop' || value === 'place';

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

export const photoUrl = (name: string | null): string | null => (name ? `/media/${name}` : null);

const SHOP = `SELECT 'shop' AS type, s.id, s.name, NULL::text AS kind, s.description, s.address, s.city, s.postal_code, s.phone, s.website, s.hours,
                     s.lat, s.lng, s.photo_name, s.brands, NULL::text AS pets_allowed, NULL::boolean AS water_bowl, NULL::text AS size_limit,
                     s.owner_id, (s.status = 'approved') AS visible
              FROM shops s`;
const PLACE = `SELECT 'place' AS type, p.id, p.name, p.kind, p.description, p.address, p.city, p.postal_code, p.phone, p.website, p.hours,
                      p.lat, p.lng, p.photo_name, NULL::text[] AS brands, p.pets_allowed, p.water_bowl, p.size_limit,
                      NULL::uuid AS owner_id, (p.hidden_at IS NULL) AS visible
               FROM places p`;

export const ALL_LISTINGS = `(${SHOP} UNION ALL ${PLACE})`;

// A listing as people see it: never who keeps a shop.
export function present(row: any) {
  const { owner_id, visible, photo_name, ...listing } = row;
  return { ...listing, photo_url: photoUrl(photo_name) };
}

// The listing, whatever its state. Includes `owner_id` and `visible` for the caller to judge.
export async function findListing(db: Queryable, type: ListingType, id: string): Promise<any | null> {
  const rows = await db.query(`SELECT * FROM ${ALL_LISTINGS} l WHERE l.type = $1 AND l.id = $2`, [type, id]);
  return rows.rows[0] ?? null;
}

export const listVisible = async (userId: string) =>
  (
    await pool.query(
      `SELECT l.*, EXISTS (SELECT 1 FROM checkins c WHERE c.user_id = $1 AND c.listing_type = l.type AND c.listing_id = l.id) AS visited
       FROM ${ALL_LISTINGS} l WHERE l.visible ORDER BY l.name LIMIT 1000`,
      [userId]
    )
  ).rows.map(present);
