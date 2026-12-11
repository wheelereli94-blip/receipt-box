// Shrink photos to ~1280px JPEG before saving or sending.

import { photoOpenErrorMessage } from './logic.js';

const MAX_SIDE = 1280;
const QUALITY = 0.82;

async function decode(file) {
  if ('createImageBitmap' in globalThis) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // fall through to <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Returns a JPEG Blob no larger than 1280px on the long side. */
export async function shrinkImage(file) {
  let src;
  try {
    src = await decode(file);
  } catch {
    // HEIC photos from iPhones only decode in Safari; say so plainly elsewhere.
    throw new Error(photoOpenErrorMessage(file && file.name, file && file.type));
  }
  const w = src.width || src.naturalWidth;
  const h = src.height || src.naturalHeight;
  if (!w || !h) throw new Error(photoOpenErrorMessage(file && file.name, file && file.type));
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const cw = Math.max(1, Math.round(w * scale));
  const ch = Math.max(1, Math.round(h * scale));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(src, 0, 0, cw, ch);
  if (typeof src.close === 'function') src.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
  if (!blob) throw new Error('Could not shrink that photo. Try another one.');
  return blob;
}

/** Blob -> base64 string (no data: prefix). */
export function blobToBase64(blob) {
  return blobToDataUrl(blob).then((url) => url.slice(url.indexOf(',') + 1));
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error || new Error('Could not read the photo.'));
    r.readAsDataURL(blob);
  });
}

/** data:image/...;base64,... -> Blob */
export function dataUrlToBlob(dataUrl) {
  const comma = dataUrl.indexOf(',');
  const mime = dataUrl.slice(5, dataUrl.indexOf(';'));
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
