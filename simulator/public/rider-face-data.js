export const FACE_SIZE = 192;
const legacySize = 96;
export const compatibleFaceSize = (width, height) => width === height && (width === FACE_SIZE || width === legacySize);
export const FACE_MAX_LENGTH = 24576;
export const FACE_JPEG_PREFIX = 'data:image/jpeg;base64,';
export const isFaceRevision = value => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);

export function isFaceTexture(value) {
  if (typeof value !== 'string' || value.length > FACE_MAX_LENGTH ||
    !value.startsWith(FACE_JPEG_PREFIX + '/9j/')) return false;
  const encoded = value.slice(FACE_JPEG_PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) return false;
  let jpeg;
  try { jpeg = atob(encoded); } catch { return false; }
  if (!jpeg.endsWith('\xff\xd9')) return false;
  // Read dimensions before decoding remote image data. Capture emits normal
  // baseline JPEGs, with progressive JPEG accepted for browser compatibility.
  for (let offset = 2; offset + 8 < jpeg.length;) {
    if (jpeg.charCodeAt(offset++) !== 0xff) return false;
    while (jpeg.charCodeAt(offset) === 0xff) offset++;
    const marker = jpeg.charCodeAt(offset++);
    const length = jpeg.charCodeAt(offset) * 256 + jpeg.charCodeAt(offset + 1);
    if (!(length >= 2) || offset + length > jpeg.length || marker === 0xda) return false;
    if (marker === 0xc0 || marker === 0xc2) {
      const height = jpeg.charCodeAt(offset + 3) * 256 + jpeg.charCodeAt(offset + 4);
      const width = jpeg.charCodeAt(offset + 5) * 256 + jpeg.charCodeAt(offset + 6);
      return length >= 8 && compatibleFaceSize(width, height);
    }
    offset += length;
  }
  return false;
}

export function validFace(face) {
  return isFaceRevision(face?.revision) && isFaceTexture(face.texture);
}
