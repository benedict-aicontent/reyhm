// Pure business rules: money, dates, totals, validation, file names.
const cents = (n) => Math.round((Number(n) || 0) * 100);

export function totals(quote) {
  const lines = quote.items.map((i) => Math.round(cents(i.price) * (Number(i.qty) || 0)));
  const sum = lines.reduce((a, b) => a + b, 0);
  const rate = (Number(quote.vatRate) || 0) / 100;
  let net = sum, vat = 0, total = sum;
  if (quote.vatMode === 'add') { vat = Math.round(sum * rate); total = sum + vat; }
  if (quote.vatMode === 'incl') { net = Math.round(sum / (1 + rate)); vat = sum - net; }
  return { lines: lines.map((c) => c / 100), net: net / 100, vat: vat / 100, total: total / 100 };
}

export const peso = (n) => '₱' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function todayISO(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

export function longDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
}

export function validate(quote) {
  const errors = [];
  if (!longDate(quote.date)) errors.push('Date is required.');
  if (!quote.to.trim()) errors.push('"To" (client name) is required.');
  if (!quote.subject.trim()) errors.push('Subject is required.');
  if (!quote.scope.trim()) errors.push('Scope of works is required.');
  if (!quote.items.length) errors.push('Add at least one item.');
  quote.items.forEach((item, i) => {
    const n = `Item ${i + 1}:`;
    if (!item.desc.trim()) errors.push(`${n} description is required.`);
    if (!(Number(item.qty) > 0)) errors.push(`${n} quantity must be more than 0.`);
    if (String(item.price).trim() === '' || !(Number(item.price) >= 0)) errors.push(`${n} enter a unit price (0 or more).`);
  });
  if (quote.email.trim() && !/^\S+@\S+\.\S+$/.test(quote.email.trim())) errors.push('Client email does not look right.');
  return errors;
}

export function fileName(quote) {
  const client = quote.to.normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'Quotation';
  return `${client}_${quote.date}.pdf`;
}

export function nextNumber(existing, prefix, year) {
  const head = `Q-${year}-${prefix ? prefix + '-' : ''}`;
  const used = existing.filter((n) => n && n.startsWith(head) && /^\d+$/.test(n.slice(head.length)))
    .map((n) => Number(n.slice(head.length)));
  return head + String(Math.max(0, ...used) + 1).padStart(3, '0');
}
