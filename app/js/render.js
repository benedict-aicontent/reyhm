// Loads fonts and images, draws the preview and builds the PDF.
import { PAGE, layout } from './layout.js';
import { makePdf } from './pdf.js';
import { fileName } from './model.js';

const STYLES = ['regular', 'bold', 'italic', 'bolditalic'];
let assets;

async function load(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return res;
}

export async function loadAssets() {
  assets ??= (async () => {
    const metrics = await (await load('fonts/metrics.json')).json();
    const fonts = {};
    await Promise.all(STYLES.map(async (s) => {
      fonts[s] = new Uint8Array(await (await load(`fonts/${s}.ttf`)).arrayBuffer());
      const face = new FontFace(`rq-${s}`, fonts[s].slice().buffer);
      document.fonts.add(await face.load());
    }));
    return { metrics, fonts };
  })().catch((e) => { assets = undefined; throw e; });
  return assets;
}

export async function decodeImage(src, maxSide = 900) {
  const bitmap = await createImageBitmap(await (await load(src)).blob());
  const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * k));
  canvas.height = Math.max(1, Math.round(bitmap.height * k));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, canvas, rgba: ctx.getImageData(0, 0, canvas.width, canvas.height).data };
}

export async function prepare(quote, company, signature) {
  const { metrics, fonts } = await loadAssets();
  const images = { logo: await decodeImage(company.logo || 'assets/logo.png', 420) };
  if (company.wordmark) images.wordmark = await decodeImage(company.wordmark === 'default' ? 'assets/wordmark.png' : company.wordmark);
  if (signature) images.signature = await decodeImage(signature);
  const page = layout({ quote, company, template: quote.template, metrics, images });
  return { page, metrics, fonts, images };
}

export function drawPreview(canvas, { page, images }, cssWidth) {
  const ratio = Math.min(3, window.devicePixelRatio || 1);
  const k = (cssWidth / PAGE.w) * ratio;
  canvas.width = Math.round(PAGE.w * k);
  canvas.height = Math.round(PAGE.h * k);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(k * page.scale, 0, 0, k * page.scale, k * page.offsetX, 0);
  for (const o of page.ops) {
    if (o.t === 'text') { ctx.font = `${o.size}px rq-${o.font}`; ctx.fillStyle = o.color; ctx.fillText(o.str, o.x, o.y); }
    else if (o.t === 'rect') { ctx.fillStyle = o.fill; ctx.fillRect(o.x, o.y, o.w, o.h); }
    else if (o.t === 'line') { ctx.strokeStyle = o.color; ctx.lineWidth = o.lw; ctx.beginPath(); ctx.moveTo(o.x1, o.y1); ctx.lineTo(o.x2, o.y2); ctx.stroke(); }
    else ctx.drawImage(images[o.name].canvas, o.x, o.y, o.w, o.h);
  }
}

export async function buildPdf(quote, prepared) {
  const name = fileName(quote);
  const blob = await makePdf(prepared.page, { ...prepared, title: name.replace(/\.pdf$/, '') });
  return new File([blob], name, { type: 'application/pdf' });
}
