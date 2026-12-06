// Turns a quotation into drawing instructions on one A4 page (units: points, origin top-left).
// The same instructions feed the on-screen preview and the PDF, so they always match.
import { totals, peso, longDate } from './model.js';

export const PAGE = { w: 595.2, h: 841.68 };
const BOTTOM = PAGE.h - 18;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV'];
const COLS = [26.2, 51.7, 141.4, 392.7, 483, 573.3];

export function textWidth(metrics, font, size, str) {
  const g = metrics[font].glyphs;
  let w = 0;
  for (const ch of str) w += (g[ch.codePointAt(0)] || g[63])[1];
  return (w * size) / 1000;
}

function wrap(metrics, font, size, str, width, firstWidth = width) {
  const out = [];
  for (const para of String(str).split('\n')) {
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      const max = () => (out.length ? width : firstWidth);
      const trial = line ? `${line} ${word}` : word;
      if (textWidth(metrics, font, size, trial) <= max()) { line = trial; continue; }
      if (line) out.push(line);
      // break words that are wider than the whole column
      while (textWidth(metrics, font, size, word) > max() && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && textWidth(metrics, font, size, word.slice(0, n)) > max()) n--;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

export function fill(text, quote, company) {
  const values = { warranty: quote.warranty ?? company.warranty, subject: quote.subject, company: company.name, phones: company.queryPhones };
  return String(text).replace(/\{(warranty|subject|company|phones)\}/g, (_, k) => values[k] ?? '');
}

export function layout({ quote, company, template, metrics, images }) {
  const ops = [];
  const width = (f, s, t) => textWidth(metrics, f, s, t);
  const text = (str, x, y, size, font = 'regular', color = '#000000', align = 'left', underline = false) => {
    if (!str) return;
    const w = width(font, size, str);
    const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    ops.push({ t: 'text', str, x: left, y, size, font, color });
    if (underline) ops.push({ t: 'line', x1: left, y1: y + size * 0.16, x2: left + w, y2: y + size * 0.16, color, lw: size * 0.065 });
  };
  const rect = (x, y, w, h, color) => ops.push({ t: 'rect', x, y, w, h, fill: color });
  const line = (x1, y1, x2, y2, lw = 0.7) => ops.push({ t: 'line', x1, y1, x2, y2, color: '#000000', lw });
  const image = (name, x, y, boxW, boxH, valign = 'middle') => {
    const img = images[name];
    if (!img) return;
    const k = Math.min(boxW / img.width, boxH / img.height);
    const w = img.width * k, h = img.height * k;
    ops.push({ t: 'img', name, x: x + (boxW - w) / 2, y: valign === 'bottom' ? y + boxH - h : y + (boxH - h) / 2, w, h });
  };
  const shrink = (str, font, size, max) => Math.min(size, (size * max) / Math.max(1, width(font, size, str)));

  // Header
  image('logo', 80, 20, 62, 62);
  let tagX = 187;
  if (images.wordmark) { image('wordmark', 187, 34, 128, 31, 'bottom'); tagX = 318; }
  else if (company.wordmarkText) {
    const size = shrink(company.wordmarkText, 'bold', 30, 150);
    text(company.wordmarkText, tagX, 64, size, 'bold');
    tagX += width('bold', size, company.wordmarkText) + 4;
  }
  text(company.tagline, tagX, 64, shrink(company.tagline, 'bolditalic', 11.2, 574 - tagX), 'bolditalic');
  [company.address, company.hotlines, company.email && `E-mail: ${company.email}`].filter(Boolean).forEach((s, i) => {
    text(s, 357, 81 + i * 10.9, shrink(s, 'regular', 8.4, 400), 'regular', '#222222', 'center');
  });

  // Client block
  let y = 119;
  const fields = [['Date', longDate(quote.date)], ['To', quote.to], ['Contact Person', quote.contact], ['Address', quote.address],
    ['Email', quote.email], ['Contact Number', quote.phone], ['Subject', quote.subject]];
  if (company.showNumber && quote.number) fields.unshift(['Quotation No.', quote.number]);
  for (const [label, value] of fields) {
    text(label, 28.2, y, 9.8, 'bold');
    text(':', 151.3, y, 9.8, 'bold');
    const lines = wrap(metrics, 'bold', 9, value.trim(), 380);
    lines.forEach((s, i) => text(s, 192.5, y + i * 11.5, 9, 'bold'));
    y += 13.1 + (lines.length - 1) * 11.5;
  }
  y += 14;
  text('Sir/Madam', 28, y, 8.5);
  y += 17;
  for (const s of wrap(metrics, 'regular', 8.5, fill(template.intro, quote, company), 540)) { text(s, 28, y, 8.5); y += 11; }

  // Items table
  const top = y - 7;
  const heads = ['No.', 'Quantity', 'Description', 'Unit Price (Php)', 'Amount (Php)'];
  rect(COLS[0], top, COLS[5] - COLS[0], 13.8, company.accent);
  heads.forEach((h, i) => text(h, (COLS[i] + COLS[i + 1]) / 2, top + 10, 8.8, 'bold', '#ffffff', 'center'));
  y = top + 13.8;
  const sum = totals(quote);
  const rows = [top, y];
  quote.items.forEach((item, i) => {
    const desc = wrap(metrics, 'regular', 8.4, item.desc.trim(), COLS[3] - COLS[2] - 8);
    const h = 13.8 + (desc.length - 1) * 10.5;
    rect(COLS[0], y, COLS[5] - COLS[0], h, '#f2f2f2');
    const base = y + 9.8;
    text(String(i + 1), (COLS[0] + COLS[1]) / 2, base, 8.4, 'regular', '#000000', 'center');
    text(String(Number(item.qty)), (COLS[1] + COLS[2]) / 2, base, 8.4, 'regular', '#000000', 'center');
    desc.forEach((s, j) => text(s, (COLS[2] + COLS[3]) / 2, base + j * 10.5, 8.4, 'regular', '#000000', 'center'));
    for (const [value, right, col] of [[peso(item.price), COLS[4], 3], [peso(sum.lines[i]), COLS[5], 4]]) {
      text(value, right - 2, base, shrink(value, 'regular', 8.4, right - COLS[col] - 4), 'regular', '#000000', 'right');
    }
    y += h;
    rows.push(y);
  });
  const bodyEnd = y;
  const totalRows = [];
  const rate = `${Number(quote.vatRate)}%`;
  if (quote.vatMode === 'add') totalRows.push(['Subtotal', sum.net], [`VAT (${rate})`, sum.vat], ['Total', sum.total]);
  else if (quote.vatMode === 'incl') totalRows.push(['VATable Sales', sum.net], [`VAT (${rate}, included)`, sum.vat], ['Total', sum.total]);
  else totalRows.push(['Total', sum.total]);
  for (const [label, value] of totalRows) {
    rect(COLS[0], y, COLS[5] - COLS[0], 14, company.totalColor);
    text(label, COLS[4] - 3, y + 10.3, 9, 'bold', '#000000', 'right');
    const money = peso(value);
    text(money, COLS[5] - 2, y + 10.3, shrink(money, 'regular', 9, COLS[5] - COLS[4] - 4), 'regular', '#000000', 'right');
    y += 14;
    rows.push(y);
  }
  rows.forEach((r) => line(COLS[0], r, COLS[5], r));
  COLS.forEach((x, i) => line(x, top, x, i === 0 || i >= 4 ? y : bodyEnd));

  // Numbered sections
  y += 16;
  let number = 0;
  for (const section of template.sections) {
    const body = fill(section.type === 'scope' ? quote.scope : section.text, quote, company).trim();
    if (!body) continue;
    text(`${ROMAN[number] || number + 1}.`, 27.8, y, 7, 'bolditalic');
    const title = wrap(metrics, 'bolditalic', 7, section.title, 94);
    title.forEach((s, i) => text(s, 52.8, y + i * 9, 7, 'bolditalic'));
    text(':', 152, y, 8.5);
    const lines = body.split('\n').filter((s) => s.trim()).flatMap((s) => wrap(metrics, 'regular', 8.5, s, 380));
    lines.forEach((s, i) => text(s, 192.4, y + i * 12.6, 8.5));
    y += Math.max(lines.length * 12.6, title.length * 9) + 0.5;
    number++;
  }

  // Conditions
  const conditions = fill(template.conditions, quote, company).split('\n').filter((s) => s.trim());
  if (conditions.length) {
    y += 10;
    text('CONDITIONS', 28, y, 11, 'bolditalic');
    y += 13;
    for (const para of conditions) {
      wrap(metrics, 'italic', 7.9, para, 545, 520).forEach((s, i) => { text(s, i ? 28 : 53, y, 7.9, 'italic', '#222222'); y += 12.4; });
    }
  }
  const notice = fill(template.notice, quote, company).trim();
  if (notice) {
    y += 1;
    for (const s of wrap(metrics, 'bolditalic', 10.2, notice, 530)) { text(s, 307, y, 10.2, 'bolditalic', company.accent, 'center', true); y += 12.5; }
  }
  const lead = 'Please make necessary payment payable to ';
  const payee = `${company.name}.`;
  const paySize = shrink(lead + payee, 'bolditalic', 7.8, 540);
  const start = 327 - width('bolditalic', paySize, lead + payee) / 2;
  text(lead, start, y, paySize, 'bolditalic');
  text(payee, start + width('bolditalic', paySize, lead), y, paySize, 'bolditalic', '#000000', 'left', true);
  y += 15;
  for (const s of wrap(metrics, 'italic', 7.7, fill(template.closing, quote, company), 522)) { text(s, 53, y, 7.7, 'italic', '#222222'); y += 11; }

  // Signatures
  y += 17;
  text('Thank you very much.', 53, y, 9.5);
  y += 28;
  const nameCenter = 28 + Math.max(150, width('regular', 9.5, company.signatory) + 24) / 2 + 3;
  text(company.signatory, nameCenter, y, 9.5, 'regular', '#000000', 'center', true);
  if (images.signature) image('signature', nameCenter - 55, y - 30, 110, 46);
  text(company.signatoryTitle, nameCenter, y + 13, 9.5, 'bold', '#000000', 'center');
  line(344, y + 3, 480, y + 3);
  text("Client's Signature/Date", 412, y + 13, 9.5, 'bold', '#000000', 'center');
  y += 52;
  for (const s of wrap(metrics, 'italic', 8.5, fill(template.accept, quote, company), 540)) { text(s, 28, y, 8.5, 'italic'); y += 11; }

  // Everything stays on one page: shrink uniformly if the content is too tall.
  const height = y - 8;
  const scale = Math.min(1, BOTTOM / height);
  return { ops, scale, offsetX: (PAGE.w * (1 - scale)) / 2 };
}
