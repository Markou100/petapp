// The form of a piece of text that matching compares: lower case, no accents, single
// spaces. "Ξηρά  Τροφή" and "ξηρα τροφη" are the same wish. Nothing cleverer is tried:
// spelling a brand in Greek or Latin letters stays the owner's and the shop's choice.
export function normalise(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/ς/g, 'σ')
    .replace(/\s+/g, ' ')
    .trim();
}
