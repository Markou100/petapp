// The rules that decide which offers an owner hears about, written once as SQL pieces
// over these names: offers `o`, its shop `s`, a wish `w`, its pet `p`, a member `m`
// and that member's account `u`.

// Whether text `a` contains text `b` as whole words: "royal canin maxi" contains "royal canin"
// but "cattle treats" does not contain "cat". A missing value contains, and is contained in, nothing.
const hasWords = (a: string, b: string) => `(position(' ' || ${b} || ' ' in ' ' || ${a} || ' ') > 0)`;

// An offer answers a wish when the brand is the same, the type of item is the same, or,
// for a product wish, one product name contains the other as whole words, or the wish names
// the offer's brand (a food reminder's "Royal Canin Maxi Adult" answers a Royal Canin offer).
export const MATCHES = `(
  (w.kind = 'brand' AND w.norm = o.brand_norm)
  OR (w.kind = 'type' AND w.norm = o.item_type_norm)
  OR (w.kind = 'product' AND COALESCE(
        ${hasWords('o.product_norm', 'w.norm')} OR ${hasWords('w.norm', 'o.product_norm')} OR ${hasWords('w.norm', 'o.brand_norm')}, FALSE))
)`;

// Running today, from a shop that is approved. `$today` is the parameter holding the date in Athens.
export const running = (today: string) =>
  `(o.withdrawn_at IS NULL AND o.starts_on <= ${today}::date AND o.ends_on >= ${today}::date AND s.status = 'approved')`;

// LEAST keeps rounding from pushing the value a hair past 1, which asin refuses.
const KM = `6371 * 2 * asin(LEAST(1, sqrt(
  power(sin(radians(s.lat - u.home_lat) / 2), 2) +
  cos(radians(u.home_lat)) * cos(radians(s.lat)) * power(sin(radians(s.lng - u.home_lng) / 2), 2))))`;

export const NEARBY_KM = 20;

// Anywhere in Greece, or only shops near the place the owner saved. A shop with no
// position on the map is never "nearby".
export const IN_REACH = `(u.offers_reach = 'anywhere' OR (s.lat IS NOT NULL AND u.home_lat IS NOT NULL AND ${KM} <= ${NEARBY_KM}))`;

// From an offer to the owners it is for: owners (not carers) of a living pet with a matching wish.
export const AUDIENCE_JOINS = `
  JOIN wish_items w ON ${MATCHES}
  JOIN pets p ON p.id = w.pet_id AND p.deceased_at IS NULL
  JOIN pet_members m ON m.pet_id = p.id AND m.role = 'owner'
  JOIN users u ON u.id = m.user_id AND ${IN_REACH}`;
