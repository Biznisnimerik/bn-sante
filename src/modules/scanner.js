// Eskane yon kòd ba ak kamera. BarcodeDetector si navigatè a genyen l; sinon ZXing (chaje sèlman lè gen bezwen).
// Antre kòd la alamen toujou posib.
import { html } from '../core/html.js';
import { t } from '../core/i18n.js';

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code', 'data_matrix', 'itf'];
let zxing = null;
function loadZxing() {
  zxing ||= new Promise((resolve, reject) => {
    if (globalThis.ZXing) return resolve(globalThis.ZXing);
    const script = document.createElement('script');
    script.src = 'public/vendor/zxing-library-0.21.3.js';
    script.onload = () => (globalThis.ZXing ? resolve(globalThis.ZXing) : reject(new Error('ZXing')));
    script.onerror = () => { zxing = null; script.remove(); reject(new Error('ZXing')); };
    document.head.append(script);
  });
  return zxing;
}
/** Retounen yon fonksyon (canvas) => kòd | null */
export async function createDecoder({ forceFallback = false } = {}) {
  if (!forceFallback && 'BarcodeDetector' in globalThis) {
    const supported = await globalThis.BarcodeDetector.getSupportedFormats();
    const formats = FORMATS.filter((f) => supported.includes(f));
    if (formats.length) {
      const detector = new globalThis.BarcodeDetector({ formats });
      return async (canvas) => (await detector.detect(canvas))[0]?.rawValue || null;
    }
  }
  const Z = await loadZxing();
  const reader = new Z.MultiFormatReader();
  const hints = new Map([[Z.DecodeHintType.TRY_HARDER, true]]);
  return async (canvas) => {
    try { return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas))), hints).getText(); }
    catch { return null; }
  };
}

let close = null;
export const closeScanner = () => close?.();

export function openScanner(onCode) {
  closeScanner();
  const dialog = document.createElement('dialog');
  dialog.className = 'scanner';
  dialog.innerHTML = String(html`<h2 class="h2">${t('scan.title')}</h2>
    <div class="scan-view"><video playsinline muted></video><span class="scan-line"></span></div>
    <p class="meta" data-status role="status">${t('scan.starting')}</p>
    <form class="scan-manual"><label class="field">${t('scan.manual')}<input name="code" autocomplete="off" maxlength="64" enterkeyhint="done"></label><button class="btn">${t('scan.use')}</button></form>
    <button type="button" class="btn ghost" data-close>${t('scan.close')}</button>`);
  document.body.append(dialog);
  let stream = null, closed = false, timer = null;
  close = () => {
    if (closed) return;
    closed = true; clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    dialog.close(); dialog.remove(); close = null;
  };
  const done = (code) => { close(); onCode(code); };
  const say = (key) => { dialog.querySelector('[data-status]').textContent = t(key); };
  dialog.querySelector('[data-close]').onclick = () => close();
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dialog.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault(); e.stopPropagation();
    const code = e.target.elements.code.value.trim();
    if (code) done(code);
  });
  dialog.showModal();

  (async () => {
    const video = dialog.querySelector('video');
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      if (closed) return stream.getTracks().forEach((track) => track.stop());
      video.srcObject = stream;
      await video.play();
    } catch { dialog.querySelector('.scan-view').hidden = true; return say('scan.noCamera'); }
    let decode;
    try { decode = await createDecoder(); }
    catch { return say('scan.noDecoder'); }
    say('scan.aim');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    const tick = async () => {
      if (closed) return;
      if (video.videoWidth) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        context.drawImage(video, 0, 0);
        const code = await decode(canvas).catch(() => null);
        if (code && !closed) { navigator.vibrate?.(60); return done(code.trim()); }
      }
      timer = setTimeout(tick, 220);
    };
    tick();
  })();
}
