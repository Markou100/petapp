// Distance between a missing pet's report `r` and the place a helper `u` saved.
//
// The report's spot is rounded to three decimals (about a hundred metres) before
// anything is measured from it, so no distance shown to a helper can be used to work
// the exact place back out.
export const SPOT_LAT = 'round(r.lat::numeric, 3)::float8';
export const SPOT_LNG = 'round(r.lng::numeric, 3)::float8';

export const KM = `6371 * 2 * asin(LEAST(1, sqrt(
  power(sin(radians(u.help_lat - ${SPOT_LAT}) / 2), 2) +
  cos(radians(${SPOT_LAT})) * cos(radians(u.help_lat)) * power(sin(radians(u.help_lng - ${SPOT_LNG}) / 2), 2))))`;

// The widest ring helpers are ever alerted in, in kilometres.
export const MAX_KM = 25;
