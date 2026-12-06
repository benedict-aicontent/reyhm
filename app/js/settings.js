// Screens: company, templates, saved lists, signature and team sharing.
import { h, field, select, toast, ask, confirmAsk, put } from './ui.js';
import * as store from './store.js';
import { lock, cleanSignature } from './crypto.js';
import { syncConfig, saveSyncConfig } from './sync.js';
import { syncNow, syncInBackground, go } from './main.js';

const readDataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(blob);
});

async function shrinkImage(file, max) {
  const bitmap = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = h('canvas', { width: Math.round(bitmap.width * k), height: Math.round(bitmap.height * k) });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return readDataUrl(await new Promise((r) => canvas.toBlob(r, 'image/png')));
}

const filePicker = (label, onfile) => h('label', {}, h('span', {}, label),
  h('input', { type: 'file', accept: 'image/png,image/jpeg', onchange: async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try { await onfile(file); } catch (err) { toast(err.message || 'Could not read that image.', true); }
  } }));

const back = () => h('button', { class: 'link', onclick: () => go('settings') }, '← Settings');

export async function settingsScreen(root) {
  const item = (label, note, route) => h('button', { class: 'card plain', onclick: () => go(route) }, h('strong', {}, label), h('span', {}, note));
  put(root, 
    item('Company', 'Name, contacts, logo, colors, warranty, VAT', 'company'),
    item('Templates', 'Sections, terms and conditions', 'templates'),
    item('Saved clients and items', 'Remove old suggestions', 'lists'),
    item('Signature', 'Saved on this phone only, protected by PIN', 'signature'),
    item('Team sharing', 'Share quotations between phones', 'sharing'));
}

export async function companyScreen(root) {
  const data = await store.company();
  const phone = { prefix: (await store.getMeta('numberPrefix')) || '' };
  const all = await store.list('template');
  const save = async () => {
    data.vatRate = Number(data.vatRate);
    if (!data.name.trim()) return toast('Company name is required.', true);
    if (!(data.vatRate >= 0 && data.vatRate <= 100)) return toast('VAT rate must be from 0 to 100.', true);
    await store.setMeta('numberPrefix', phone.prefix.trim().toUpperCase());
    await store.save('company', 'company', data);
    syncInBackground();
    toast('Company settings saved.');
  };
  const numbering = h('input', { type: 'checkbox', checked: data.showNumber, onchange: (e) => { data.showNumber = e.target.checked; } });
  put(root, back(),
    h('h2', {}, 'Warranty'), field('One line each (used by all templates)', data, 'warranty', { area: true }),
    h('h2', {}, 'Company'),
    field('Name (used for "payable to")', data, 'name'),
    field('Header line', data, 'tagline'),
    field('Address', data, 'address', { area: true, rows: 2 }),
    field('Hotline line', data, 'hotlines', { area: true, rows: 2 }),
    field('Email', data, 'email', { type: 'email' }),
    field('Phones for queries', data, 'queryPhones'),
    field('Manager name', data, 'signatory'),
    field('Manager title', data, 'signatoryTitle'),
    h('h2', {}, 'Look'),
    filePicker('Replace logo', async (f) => { data.logo = await shrinkImage(f, 420); toast('Logo loaded. Tap Save.'); }),
    h('button', { type: 'button', onclick: () => { data.logo = null; toast('Original logo restored. Tap Save.'); } }, 'Use original logo'),
    select('Big lettering', data.wordmark === 'default' ? 'default' : data.wordmark ? 'custom' : 'text',
      [['default', 'Original REYHM lettering'], ['text', 'Typed text'], ['custom', 'My own image']],
      (v) => { data.wordmark = v === 'default' ? 'default' : ''; }),
    field('Typed lettering text', data, 'wordmarkText'),
    filePicker('Own lettering image', async (f) => { data.wordmark = await shrinkImage(f, 900); toast('Image loaded. Tap Save.'); }),
    field('Table header color', data, 'accent', { type: 'color' }),
    field('Total row color', data, 'totalColor', { type: 'color' }),
    h('h2', {}, 'Numbers and tax'),
    h('label', { class: 'check' }, numbering, h('span', {}, 'Show a quotation number')),
    field("This phone's prefix, e.g. your initials (stops two phones using the same number)", phone, 'prefix', { maxLength: 6 }),
    field('VAT rate (%)', data, 'vatRate', { type: 'number', min: 0, max: 100 }),
    select('Default template', data.defaultTemplate || 'installation', all.map((d) => [d.data.id, d.data.name]), (v) => { data.defaultTemplate = v; }),
    h('button', { class: 'primary wide', onclick: save }, 'Save'));
}

export async function templatesScreen(root) {
  const docs = (await store.list('template')).sort((a, b) => a.data.name.localeCompare(b.data.name));
  put(root, back(), ...docs.map((doc) => h('article', { class: 'card' }, h('strong', {}, doc.data.name),
    h('div', { class: 'row' },
      h('button', { onclick: () => go('template', doc.id) }, 'Edit'),
      h('button', { onclick: async () => {
        const id = crypto.randomUUID();
        await store.save(`template:${id}`, 'template', { ...doc.data, id, name: `${doc.data.name} copy` });
        syncInBackground(); go('templates');
      } }, 'Copy'),
      docs.length > 1 && h('button', { class: 'danger', onclick: async () => {
        if (!(await confirmAsk('Delete template?', doc.data.name, 'Delete'))) return;
        await store.remove(doc); syncInBackground(); go('templates');
      } }, 'Delete')))));
}

export async function templateScreen(root, id) {
  const doc = await store.getDoc(id);
  if (!doc) return go('templates');
  const data = structuredClone(doc.data);
  const sections = h('div');
  const draw = () => sections.replaceChildren(...data.sections.map((s, i) => {
    const move = (d) => { data.sections.splice(i + d, 0, ...data.sections.splice(i, 1)); draw(); };
    return h('fieldset', {}, h('legend', {}, `Section ${i + 1}`),
      field('Title', s, 'title'),
      s.type === 'scope' ? h('p', { class: 'muted' }, 'Text comes from each quotation.') : field('Text, one line each', s, 'text', { area: true }),
      h('div', { class: 'row' },
        h('button', { type: 'button', disabled: i === 0, onclick: () => move(-1) }, 'Up'),
        h('button', { type: 'button', disabled: i === data.sections.length - 1, onclick: () => move(1) }, 'Down'),
        s.type !== 'scope' && h('button', { type: 'button', class: 'danger', onclick: async () => {
          if (await confirmAsk('Remove section?', s.title || 'Untitled', 'Remove')) { data.sections.splice(i, 1); draw(); }
        } }, 'Remove')));
  }));
  put(root, h('button', { class: 'link', onclick: () => go('templates') }, '← Templates'),
    field('Template name', data, 'name'),
    field('Default subject', data, 'subject'),
    field('Default scope of works', data, 'scope', { area: true, rows: 5 }),
    field('Opening sentence', data, 'intro', { area: true, rows: 2 }),
    h('p', { class: 'muted' }, 'You can type {subject}, {warranty}, {company} or {phones} to insert those values.'),
    sections,
    h('button', { type: 'button', onclick: () => { data.sections.push({ type: 'text', title: 'NEW SECTION', text: '' }); draw(); } }, '+ Add section'),
    field('Conditions (one paragraph per line)', data, 'conditions', { area: true, rows: 10 }),
    field('Highlighted notice (red)', data, 'notice', { area: true, rows: 2 }),
    field('Closing sentence', data, 'closing', { area: true, rows: 3 }),
    field('Acceptance line', data, 'accept'),
    h('button', { class: 'primary wide', onclick: async () => {
      if (!data.name.trim()) return toast('Template name is required.', true);
      await store.save(id, 'template', data); syncInBackground(); toast('Template saved.');
    } }, 'Save template'));
  draw();
}

export async function listsScreen(root) {
  put(root, back());
  for (const [kind, title, key] of [['client', 'Clients', 'to'], ['product', 'Items', 'desc']]) {
    const docs = (await store.list(kind)).sort((a, b) => a.data[key].localeCompare(b.data[key]));
    put(root, h('h2', {}, title), ...(docs.length ? docs.map((doc) => h('div', { class: 'card row' }, h('span', {}, doc.data[key]),
      h('button', { class: 'danger', onclick: async () => {
        if (!(await confirmAsk('Remove suggestion?', doc.data[key], 'Remove'))) return;
        await store.remove(doc); syncInBackground(); go('lists');
      } }, 'Remove'))) : [h('p', { class: 'muted' }, 'Nothing saved yet.')]));
  }
}

export async function signatureScreen(root) {
  const stored = await store.getMeta('signature');
  const form = { pin: '', again: '', image: null };
  const preview = h('img', { class: 'signature', alt: 'Signature preview', hidden: true });
  put(root, back(),
    h('p', {}, stored ? 'A signature is saved on this phone.' : 'No signature on this phone yet.'),
    h('p', { class: 'muted' }, 'It is never uploaded to team sharing. Add it separately on each phone that may sign. If you forget the PIN, remove it and add it again.'),
    filePicker('Signature image (JPG or PNG)', async (f) => { form.image = await cleanSignature(f); preview.src = form.image; preview.hidden = false; }),
    preview,
    field('New PIN (4 or more digits)', form, 'pin', { type: 'password', inputMode: 'numeric', autocomplete: 'new-password' }),
    field('Repeat PIN', form, 'again', { type: 'password', inputMode: 'numeric', autocomplete: 'new-password' }),
    h('button', { class: 'primary wide', onclick: async () => {
      if (!form.image) return toast('Choose the signature image first.', true);
      if (!/^\d{4,12}$/.test(form.pin)) return toast('PIN must be 4 to 12 digits.', true);
      if (form.pin !== form.again) return toast('The PINs do not match.', true);
      await store.setMeta('signature', await lock(form.image, form.pin));
      toast('Signature saved.'); go('signature');
    } }, 'Save signature'),
    stored && h('button', { class: 'danger', onclick: async () => {
      if (!(await confirmAsk('Remove signature?', 'It will be deleted from this phone.', 'Remove'))) return;
      await store.delMeta('signature'); go('signature');
    } }, 'Remove signature'));
}

export async function sharingScreen(root) {
  const config = { url: '', key: '', code: '', ...(await syncConfig()) };
  const last = await store.getMeta('lastSync');
  put(root, back(),
    h('p', { class: 'muted' }, 'Enter the same three values on every phone. Anyone who has the team code can read and change all quotations, so share it only with your team.'),
    field('Database URL (https://xxxx.supabase.co)', config, 'url', { type: 'url' }),
    field('Public API key (anon or publishable)', config, 'key'),
    field('Team code', config, 'code', { type: 'password', autocomplete: 'off' }),
    h('p', {}, last ? `Last synced: ${new Date(last).toLocaleString()}` : 'Not synced yet.'),
    h('button', { class: 'primary wide', onclick: async () => {
      const next = { url: config.url.trim().replace(/\/+$/, ''), key: config.key.trim(), code: config.code };
      if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(next.url)) return toast('The URL must start with https://', true);
      if (!next.key || !next.code) return toast('Enter the API key and team code.', true);
      if (/service_role|^sb_secret_/.test(next.key)) return toast('That is a secret key. Use the public (anon) key.', true);
      await saveSyncConfig(next);
      if (await syncNow()) go('sharing');
    } }, 'Save and sync now'));
}
