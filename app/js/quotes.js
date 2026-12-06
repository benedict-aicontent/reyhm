// Screens: quotation list, editor and preview/PDF.
import { h, field, select, toast, ask, confirmAsk, put } from './ui.js';
import * as store from './store.js';
import { totals, peso, todayISO, longDate, validate, nextNumber } from './model.js';
import { prepare, drawPreview, buildPdf } from './render.js';
import { unlock } from './crypto.js';
import { syncInBackground, go, setDraft, getDraft } from './main.js';

const slug = (s) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const clone = (o) => JSON.parse(JSON.stringify(o));

export async function listScreen(root) {
  const quotes = (await store.list('quote')).map((d) => d).sort((a, b) =>
    (b.data.date + b.data.savedAt).localeCompare(a.data.date + a.data.savedAt));
  const results = h('div');
  const draw = (term = '') => {
    const found = quotes.filter(({ data }) => `${data.to} ${data.number} ${data.subject}`.toLowerCase().includes(term.toLowerCase()));
    results.replaceChildren(...found.map((doc) => {
      const q = doc.data;
      return h('article', { class: 'card' },
        h('button', { class: 'plain', onclick: () => { setDraft(clone(q)); go('edit'); } },
          h('strong', {}, q.to), h('span', {}, `${longDate(q.date)} · ${q.subject}`),
          h('span', {}, `${q.number ? q.number + ' · ' : ''}${peso(totals(q).total)}${doc.dirty ? ' · not yet synced' : ''}`)),
        h('div', { class: 'row' },
          h('button', { onclick: async () => { setDraft(await duplicate(q)); go('edit'); } }, 'Duplicate'),
          h('button', { class: 'danger', onclick: async () => {
            if (!(await confirmAsk('Delete quotation?', `${q.to} will be removed from all phones.`, 'Delete'))) return;
            await store.remove(doc); syncInBackground(); go('list');
          } }, 'Delete')));
    }));
    if (!found.length) results.append(h('p', { class: 'muted' }, quotes.length ? 'No match.' : 'No saved quotations yet.'));
  };
  draw();
  put(root, 
    h('button', { class: 'primary wide', onclick: async () => { setDraft(await blank()); go('edit'); } }, '+ New quotation'),
    h('input', { type: 'search', placeholder: 'Search client, number or subject', 'aria-label': 'Search quotations', oninput: (e) => draw(e.target.value) }),
    results);
}

async function templates() {
  return (await store.list('template')).map((d) => d.data).sort((a, b) => a.name.localeCompare(b.name));
}

async function blank() {
  const company = await store.company();
  const all = await templates();
  const template = all.find((t) => t.id === company.defaultTemplate) || all.find((t) => t.id === 'installation') || all[0];
  return {
    id: crypto.randomUUID(), date: todayISO(), number: '', to: '', contact: '', address: '', email: '', phone: '',
    subject: template.subject, scope: template.scope, items: [{ qty: 1, desc: '', price: '' }],
    vatMode: 'none', vatRate: company.vatRate, warranty: company.warranty, template: clone(template),
  };
}

// A copy gets today's date and the latest template and warranty wording.
async function duplicate(source) {
  const company = await store.company();
  const latest = (await templates()).find((t) => t.id === source.template.id);
  return { ...clone(source), id: crypto.randomUUID(), date: todayISO(), number: '', warranty: company.warranty,
    template: clone(latest || source.template) };
}

export async function editScreen(root) {
  const quote = getDraft();
  if (!quote) return go('list');
  const company = await store.company();
  const all = await templates();
  const clients = (await store.list('client')).map((d) => d.data);
  const products = (await store.list('product')).map((d) => d.data);
  const total = h('p', { class: 'total' });
  const items = h('div');
  const refresh = () => {
    const t = totals(quote);
    total.textContent = quote.vatMode === 'none' ? `Total ${peso(t.total)}` : `Total ${peso(t.total)} (VAT ${peso(t.vat)})`;
  };
  const drawItems = () => {
    items.replaceChildren(...quote.items.map((item, i) => {
      const price = field('Unit price (₱)', item, 'price', { type: 'number', min: 0, step: '0.01', inputMode: 'decimal', oninput: refresh });
      return h('fieldset', {}, h('legend', {}, `Item ${i + 1}`),
        field('Description', item, 'desc', { list: 'products', oninput: (e) => {
          const p = products.find((x) => slug(x.desc) === slug(e.target.value));
          if (p && item.price === '') { item.price = p.price; price.querySelector('input').value = p.price; refresh(); }
        } }),
        h('div', { class: 'row' }, field('Quantity', item, 'qty', { type: 'number', min: 0, step: 'any', inputMode: 'decimal', oninput: refresh }), price),
        quote.items.length > 1 && h('button', { type: 'button', class: 'link', onclick: () => { quote.items.splice(i, 1); drawItems(); refresh(); } }, 'Remove item'));
    }));
  };
  const pickClient = (e) => {
    const c = clients.find((x) => slug(x.to) === slug(e.target.value));
    if (!c) return;
    for (const k of ['contact', 'address', 'email', 'phone']) {
      if (!quote[k]) { quote[k] = c[k] || ''; root.querySelector(`[name=${k}]`).value = quote[k]; }
    }
  };
  const errors = h('div', { class: 'errors', role: 'alert' });
  const known = all.some((t) => t.id === quote.template.id) ? all : [...all, quote.template];

  put(root, 
    h('datalist', { id: 'clients' }, clients.map((c) => h('option', { value: c.to }))),
    h('datalist', { id: 'products' }, products.map((p) => h('option', { value: p.desc }))),
    select('Template', quote.template.id, known.map((t) => [t.id, t.name]), (id) => {
      const next = known.find((t) => t.id === id);
      // keep what the user already typed; replace only untouched defaults
      if (quote.scope === quote.template.scope) quote.scope = next.scope;
      if (quote.subject === quote.template.subject) quote.subject = next.subject;
      quote.template = clone(next);
      go('edit');
    }),
    h('h2', {}, 'Client'),
    field('Date', quote, 'date', { type: 'date' }),
    company.showNumber && field('Quotation number (blank = automatic)', quote, 'number'),
    field('To', quote, 'to', { list: 'clients', oninput: pickClient }),
    field('Contact person', quote, 'contact', { name: 'contact' }),
    field('Address', quote, 'address', { name: 'address', area: true, rows: 2 }),
    field('Email', quote, 'email', { name: 'email', type: 'email' }),
    field('Contact number', quote, 'phone', { name: 'phone', type: 'tel' }),
    field('Subject', quote, 'subject'),
    h('h2', {}, 'Items'), items,
    h('button', { type: 'button', onclick: () => { quote.items.push({ qty: 1, desc: '', price: '' }); drawItems(); refresh(); } }, '+ Add item'),
    select('VAT', quote.vatMode, [['none', 'No VAT'], ['add', `Add ${quote.vatRate}% VAT on top`], ['incl', `Prices include ${quote.vatRate}% VAT`]],
      (v) => { quote.vatMode = v; refresh(); }),
    total,
    h('h2', {}, 'Scope of works'),
    field('One line per task', quote, 'scope', { area: true, rows: 6 }),
    errors,
    h('button', { class: 'primary wide', onclick: () => {
      const found = validate(quote);
      errors.replaceChildren(...found.map((m) => h('p', {}, m)));
      if (found.length) errors.scrollIntoView({ block: 'center' });
      else go('preview');
    } }, 'Check and preview'));
  drawItems();
  refresh();
}

async function saveQuote(quote) {
  const company = await store.company();
  if (company.showNumber && !quote.number.trim()) {
    const numbers = (await store.allDocs()).filter((d) => d.kind === 'quote').map((d) => d.data.number);
    quote.number = nextNumber(numbers, (await store.getMeta('numberPrefix')) || '', quote.date.slice(0, 4));
  }
  quote.savedAt = new Date().toISOString();
  await store.save(`quote:${quote.id}`, 'quote', clone(quote));
  const { to, contact, address, email, phone } = quote;
  await store.save(`client:${slug(to).slice(0, 150)}`, 'client', { to: to.trim(), contact, address, email, phone });
  for (const item of quote.items) {
    await store.save(`product:${slug(item.desc).slice(0, 150)}`, 'product', { desc: item.desc.trim(), price: item.price });
  }
}

async function askSignature() {
  const stored = await store.getMeta('signature');
  const message = h('p', {}, stored ? 'Please confirm the details are correct before generating.'
    : 'No signature is saved on this phone. Add one in Settings → Signature.');
  const choices = [...(stored ? [['Yes, add signature', 'yes', 'primary']] : []), ['No, generate without signature', 'no'], ['Go back', null]];
  const answer = await ask("Add the manager's signature?", message, choices);
  if (answer !== 'yes') return answer === 'no' ? { signature: null } : null;
  for (let problem = ''; ;) {
    const entry = { pin: '' };
    const input = field('Signature PIN', entry, 'pin', { type: 'password', inputMode: 'numeric', autocomplete: 'off' });
    const ok = await ask('Enter PIN', h('div', {}, problem && h('p', { class: 'errors' }, problem), input),
      [['Unlock and sign', true, 'primary'], ['Cancel', null]]);
    if (!ok) return null;
    try { return { signature: await unlock(stored, entry.pin) }; }
    catch (e) { problem = e.message; await new Promise((r) => setTimeout(r, 800)); }
  }
}

export async function previewScreen(root) {
  const quote = getDraft();
  if (!quote || validate(quote).length) return go(quote ? 'edit' : 'list');
  const company = await store.company();
  const prepared = await prepare(quote, company, null);
  const canvas = h('canvas', { class: 'sheet', 'aria-label': 'Preview of the quotation' });
  const result = h('div', { class: 'stack' });
  put(root, 
    prepared.page.scale < 0.75 && h('p', { class: 'errors' }, 'There is a lot of content, so the text is small to fit one page. Check that it is still readable.'),
    canvas,
    h('div', { class: 'row' }, h('button', { onclick: () => go('edit') }, 'Edit'),
      h('button', { onclick: async () => { await saveQuote(quote); syncInBackground(); toast('Saved.'); } }, 'Save only'),
      h('button', { class: 'primary', onclick: async (e) => {
        const choice = await askSignature();
        if (!choice) return;
        const button = e.target;
        button.disabled = true;
        try {
          await saveQuote(quote);
          const final = await prepare(quote, await store.company(), choice.signature);
          drawPreview(canvas, final, canvas.clientWidth);
          showResult(result, await buildPdf(quote, final), Boolean(choice.signature));
          syncInBackground();
        } catch (err) { console.error(err); toast(`Could not create the PDF: ${err.message}`, true); }
        button.disabled = false;
      } }, 'Generate PDF')),
    result);
  drawPreview(canvas, prepared, canvas.clientWidth);
}

function showResult(box, file, signed) {
  const url = URL.createObjectURL(file);
  box.replaceChildren();
  put(box,
    h('p', {}, `Ready: ${file.name} (${signed ? 'with' : 'without'} signature)`),
    navigator.canShare?.({ files: [file] }) && h('button', { class: 'primary', onclick: () =>
      navigator.share({ files: [file] }).catch((e) => { if (e.name !== 'AbortError') toast('Sharing failed. Use Download.', true); }) }, 'Share'),
    h('a', { class: 'button', href: url, download: file.name }, 'Download'));
  box.scrollIntoView({ block: 'end' });
}
