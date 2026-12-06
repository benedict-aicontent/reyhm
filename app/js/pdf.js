// Minimal PDF writer: one page with embedded TrueType fonts, vector shapes and images.
import { PAGE } from './layout.js';

const enc = new TextEncoder();
const num = (n) => (Math.round(n * 1000) / 1000).toString();
const rgb = (hex) => [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ');
const hex4 = (n) => n.toString(16).padStart(4, '0');

async function deflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// fonts: {name: Uint8Array (TTF)}; images: {name: {width, height, rgba}}
export async function makePdf({ ops, scale, offsetX }, { metrics, fonts, images, title }) {
  const objects = [];
  const reserve = () => objects.push(null);
  const set = (id, dict, stream) => {
    const head = stream ? `<<${dict}/Length ${stream.length}>>\nstream\n` : `<<${dict}>>`;
    objects[id - 1] = stream ? [enc.encode(head), stream, enc.encode('\nendstream')] : [enc.encode(head)];
    return id;
  };
  const add = (dict, stream) => set(reserve(), dict, stream);
  const flate = async (dict, data) => add(`${dict}/Filter/FlateDecode`, await deflate(data));

  const catalog = reserve(), pages = reserve(), page = reserve();
  const fontRefs = {}, imageRefs = {};

  for (const name of [...new Set(ops.filter((o) => o.t === 'text').map((o) => o.font))]) {
    const m = metrics[name];
    const file = await flate(`/Length1 ${fonts[name].length}`, fonts[name]);
    const base = `RQGothic-${name}`;
    const descriptor = add(`/Type/FontDescriptor/FontName/${base}/Flags 4/FontBBox[${m.bbox.join(' ')}]/ItalicAngle ${name.includes('italic') ? -11 : 0}/Ascent ${m.ascent}/Descent ${m.descent}/CapHeight ${m.capHeight}/StemV ${name.includes('bold') ? 140 : 80}/FontFile2 ${file} 0 R`);
    const used = new Map();
    for (const op of ops) if (op.t === 'text' && op.font === name) {
      for (const ch of op.str) {
        const cp = m.glyphs[ch.codePointAt(0)] ? ch.codePointAt(0) : 63;
        used.set(m.glyphs[cp][0], [m.glyphs[cp][1], cp]);
      }
    }
    const entries = [...used].sort((a, b) => a[0] - b[0]);
    const cid = add(`/Type/Font/Subtype/CIDFontType2/BaseFont/${base}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${descriptor} 0 R/CIDToGIDMap/Identity/W[${entries.map(([g, [w]]) => `${g}[${w}]`).join('')}]`);
    const chunks = [];
    for (let i = 0; i < entries.length; i += 100) {
      const part = entries.slice(i, i + 100);
      chunks.push(`${part.length} beginbfchar\n${part.map(([g, [, cp]]) => `<${hex4(g)}><${hex4(cp)}>`).join('\n')}\nendbfchar`);
    }
    const cmap = await flate('', enc.encode(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo<</Registry(Adobe)/Ordering(UCS)/Supplement 0>>def /CMapName/Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange<0000><ffff>endcodespacerange\n${chunks.join('\n')}\nendcmap CMapName currentdict /CMap defineresource pop end end`));
    fontRefs[name] = add(`/Type/Font/Subtype/Type0/BaseFont/${base}/Encoding/Identity-H/DescendantFonts[${cid} 0 R]/ToUnicode ${cmap} 0 R`);
  }

  for (const name of [...new Set(ops.filter((o) => o.t === 'img').map((o) => o.name))]) {
    const { width, height, rgba } = images[name];
    const color = new Uint8Array(width * height * 3), alpha = new Uint8Array(width * height);
    for (let i = 0; i < width * height; i++) {
      color.set(rgba.subarray(i * 4, i * 4 + 3), i * 3);
      alpha[i] = rgba[i * 4 + 3];
    }
    const dims = `/Type/XObject/Subtype/Image/Width ${width}/Height ${height}/BitsPerComponent 8`;
    const mask = await flate(`${dims}/ColorSpace/DeviceGray`, alpha);
    imageRefs[name] = await flate(`${dims}/ColorSpace/DeviceRGB/SMask ${mask} 0 R`, color);
  }

  const fontKeys = Object.keys(fontRefs), imageKeys = Object.keys(imageRefs);
  const flip = (y) => num(PAGE.h - y);
  const body = [`q ${num(scale)} 0 0 ${num(scale)} ${num(offsetX)} ${num(PAGE.h * (1 - scale))} cm`];
  for (const o of ops) {
    if (o.t === 'text') {
      const glyphs = metrics[o.font].glyphs;
      const codes = [...o.str].map((ch) => hex4((glyphs[ch.codePointAt(0)] || glyphs[63])[0])).join('');
      body.push(`BT /F${fontKeys.indexOf(o.font)} ${num(o.size)} Tf ${rgb(o.color)} rg ${num(o.x)} ${flip(o.y)} Td <${codes}> Tj ET`);
    } else if (o.t === 'rect') body.push(`${rgb(o.fill)} rg ${num(o.x)} ${flip(o.y + o.h)} ${num(o.w)} ${num(o.h)} re f`);
    else if (o.t === 'line') body.push(`${rgb(o.color)} RG ${num(o.lw)} w ${num(o.x1)} ${flip(o.y1)} m ${num(o.x2)} ${flip(o.y2)} l S`);
    else body.push(`q ${num(o.w)} 0 0 ${num(o.h)} ${num(o.x)} ${flip(o.y + o.h)} cm /I${imageKeys.indexOf(o.name)} Do Q`);
  }
  body.push('Q');
  const content = await flate('', enc.encode(body.join('\n')));

  const resources = `/Font<<${fontKeys.map((k, i) => `/F${i} ${fontRefs[k]} 0 R`).join('')}>>/XObject<<${imageKeys.map((k, i) => `/I${i} ${imageRefs[k]} 0 R`).join('')}>>`;
  set(catalog, `/Type/Catalog/Pages ${pages} 0 R`);
  set(pages, `/Type/Pages/Kids[${page} 0 R]/Count 1`);
  set(page, `/Type/Page/Parent ${pages} 0 R/MediaBox[0 0 ${PAGE.w} ${PAGE.h}]/Resources<<${resources}>>/Contents ${content} 0 R`);
  const titleHex = 'feff' + [...String(title || 'Quotation')].map((c) => [...Array(c.length)].map((_, i) => hex4(c.charCodeAt(i))).join('')).join('');
  const info = add(`/Title<${titleHex}>`);

  const parts = [enc.encode('%PDF-1.7\n%âãÏÓ\n')];
  let offset = parts[0].length;
  const offsets = objects.map((chunks, i) => {
    const start = offset;
    for (const c of [enc.encode(`${i + 1} 0 obj\n`), ...chunks, enc.encode('\nendobj\n')]) { parts.push(c); offset += c.length; }
    return start;
  });
  parts.push(enc.encode(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${objects.length + 1}/Root ${catalog} 0 R/Info ${info} 0 R>>\nstartxref\n${offset}\n%%EOF\n`));
  return new Blob(parts, { type: 'application/pdf' });
}
