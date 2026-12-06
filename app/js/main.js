// App start-up, navigation and background sync.
import { h, toast } from './ui.js';
import { seed } from './store.js';
import { sync } from './sync.js';
import { listScreen, editScreen, previewScreen } from './quotes.js';
import * as settings from './settings.js';

const screens = {
  list: ['Quotations', listScreen], edit: ['Quotation', editScreen], preview: ['Preview', previewScreen],
  settings: ['Settings', settings.settingsScreen], company: ['Company', settings.companyScreen],
  templates: ['Templates', settings.templatesScreen], template: ['Edit template', settings.templateScreen],
  lists: ['Saved lists', settings.listsScreen], signature: ['Signature', settings.signatureScreen],
  sharing: ['Team sharing', settings.sharingScreen],
};

let draft = null;
export const setDraft = (q) => { draft = q; };
export const getDraft = () => draft;

let route = ['list'];
let turn = 0;
export async function go(name, arg, push = true) {
  const same = route[0] === name;
  route = [name, arg];
  if (push && !same) history.pushState(route, '');
  const [title, screen] = screens[name];
  const mine = ++turn;
  const root = h('main');
  document.querySelector('h1').textContent = title;
  document.querySelector('main').replaceWith(root);
  document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', ['list', 'edit', 'preview'].includes(name) === (b.dataset.go === 'list')));
  if (!same) window.scrollTo(0, 0);
  try { await screen(root, arg); }
  catch (e) {
    console.error(e);
    if (mine === turn) root.append(h('p', { class: 'errors' }, `Something went wrong: ${e.message}`));
  }
}

const status = (text) => { document.querySelector('#status').textContent = text; };

export async function syncNow(quiet = false) {
  try {
    const result = await sync();
    if (result.off) { status('This phone only'); return true; }
    status('Synced');
    if (result.conflicts) toast('Another phone changed the same record first. Its version was kept; an edited quotation of yours is saved as "(my copy)".', true);
    else if (!quiet) toast('Synced.');
    if ((result.received || result.conflicts) && route[0] === 'list') go('list', undefined, false);
    return true;
  } catch (e) {
    console.warn('Sync failed:', e.message);
    status('Not synced');
    if (!quiet) toast(`Sync failed: ${e.message}`, true);
    return false;
  }
}
export const syncInBackground = () => { syncNow(true); };

async function start() {
  await seed();
  document.querySelectorAll('nav button').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
  window.addEventListener('popstate', (e) => { const [name, arg] = e.state || ['list']; route = []; go(name, arg, false); });
  window.addEventListener('online', syncInBackground);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncInBackground(); });
  history.replaceState(route, '');
  await go('list');
  syncInBackground();
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((e) => console.warn(e));
}

start().catch((e) => { console.error(e); toast(`The app could not start: ${e.message}`, true); });
