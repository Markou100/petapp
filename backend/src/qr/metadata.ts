// Removes what a photo says about where, when and by whom it was taken, and anything
// that is not part of the picture, without touching the picture itself. A public page
// must not hand out an owner's home coordinates, and a "photo" must not carry a second
// file hidden after its end.
//
// Returns null for a kind of image that cannot be cleaned here, or a file that is not
// built the way its kind requires: the caller then shows no photo rather than an
// uncleaned one. The picture is not decoded, so this is not a check that it displays.
export function stripImageMetadata(bytes: Buffer, mime: string): Buffer | null {
  if (mime === 'image/jpeg') return stripJpeg(bytes);
  if (mime === 'image/png') return stripPng(bytes);
  return null;
}

// JPEG: marked segments, with stretches of picture data after each "start of scan".
// The whole file is walked to its end marker. Application segments other than the basic
// header (APP0) and the colour ones (APP2 profile, APP14 Adobe) are dropped wherever
// they appear, as are comments: Exif and GPS live in APP1, XMP in APP1, IPTC in APP13.
// Nothing after the end marker is kept.
function stripJpeg(bytes: Buffer): Buffer | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const kept: Buffer[] = [bytes.subarray(0, 2)];
  let at = 2;
  while (at + 2 <= bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    // The end of the picture: done, whatever follows.
    if (marker === 0xd9) {
      kept.push(bytes.subarray(at, at + 2));
      return Buffer.concat(kept);
    }
    if (at + 4 > bytes.length) return null;
    const length = bytes.readUInt16BE(at + 2);
    if (length < 2 || at + 2 + length > bytes.length) return null;
    const isApp = marker >= 0xe0 && marker <= 0xef;
    // APP2 holds colour profiles, and also the index to extra pictures a phone appends: only the profile stays.
    const isProfile = marker === 0xe2 && bytes.toString('latin1', at + 4, at + 16) === 'ICC_PROFILE\0';
    const keep = marker === 0xfe ? false : !isApp || marker === 0xe0 || isProfile || marker === 0xee;
    if (keep) kept.push(bytes.subarray(at, at + 2 + length));
    at += 2 + length;

    if (marker === 0xda) {
      // Picture data runs until the next real marker: FF followed by anything but a
      // stuffed zero or a restart marker.
      const start = at;
      while (at + 1 < bytes.length && !(bytes[at] === 0xff && bytes[at + 1] !== 0x00 && !(bytes[at + 1] >= 0xd0 && bytes[at + 1] <= 0xd7))) at += 1;
      if (at + 1 >= bytes.length) return null;
      kept.push(bytes.subarray(start, at));
    }
  }
  return null;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// What a picture needs to be drawn correctly. Text, Exif, time, colour profiles (which
// carry a name) and any chunk this list does not know are dropped.
const PNG_KEPT = ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'sBIT', 'bKGD', 'pHYs'];

// PNG: a run of named chunks, starting with the header and ending at IEND.
function stripPng(bytes: Buffer): Buffer | null {
  if (bytes.length < 8 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  const kept: Buffer[] = [PNG_SIGNATURE];
  let at = 8;
  let first = true;
  let hasPicture = false;
  while (at + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    const end = at + 12 + length;
    if (end > bytes.length) return null;
    if (first && type !== 'IHDR') return null;
    first = false;
    if (type === 'IDAT') hasPicture = true;
    if (PNG_KEPT.includes(type)) kept.push(bytes.subarray(at, end));
    at = end;
    if (type === 'IEND') return hasPicture ? Buffer.concat(kept) : null;
  }
  return null;
}
