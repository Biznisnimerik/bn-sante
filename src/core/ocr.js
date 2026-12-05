// OCR lokal (Tesseract, fichye yo sèvi nan menm domèn lan). Foto a pa janm kite telefòn nan.
const BASE = 'public/vendor/ocr/';
let lib = null, workerPromise = null, progress = null;

export function loadTesseract() {
  lib ||= new Promise((resolve, reject) => {
    if (globalThis.Tesseract) { resolve(globalThis.Tesseract); return; }
    const script = document.createElement('script');
    script.src = `${BASE}tesseract.min.js`;
    script.onload = () => resolve(globalThis.Tesseract);
    script.onerror = () => { lib = null; script.remove(); reject(new Error('OCR_LOAD')); };
    document.head.append(script);
  });
  return lib;
}

/** Redui foto a (max 2200 px), nwa-ak-blan ak kontras ogmante: li ede OCR la sou foto telefòn. */
export async function prepareImage(file, maxSide = 2200) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale)), h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, w, h); bitmap.close?.();
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  let lo = 255, hi = 0;
  for (let i = 0; i < d.length; i += 4) { const g = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0; d[i] = g; if (g < lo) lo = g; if (g > hi) hi = g; }
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / range)) | 0; d[i] = d[i + 1] = d[i + 2] = v; }
  ctx.putImageData(img, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('IMAGE'))), 'image/png'));
}

async function worker() {
  const T = await loadTesseract();
  workerPromise ||= T.createWorker('fra', 1, {
    workerPath: new URL(`${BASE}worker.min.js`, document.baseURI).href,
    corePath: new URL(`${BASE}core`, document.baseURI).href,
    langPath: new URL(`${BASE}lang`, document.baseURI).href,
    workerBlobURL: false, cacheMethod: 'none', gzip: true,
    logger: (m) => progress?.(m),
  }).catch((err) => { workerPromise = null; throw err; });
  return workerPromise;
}

/** → { text, confidence }. onProgress({status, progress 0..1}). */
export async function recognize(file, onProgress) {
  progress = onProgress || null;
  const w = await worker();
  const blob = await prepareImage(file);
  const { data } = await w.recognize(blob);
  progress = null;
  return { text: data.text || '', confidence: data.confidence ?? null };
}
export async function stopOcr() { const w = await workerPromise?.catch(() => null); workerPromise = null; await w?.terminate?.(); }
