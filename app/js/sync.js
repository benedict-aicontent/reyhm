// Shares quotations and settings between phones through one database function (see supabase/setup.sql).
import { allDocs, getDoc, putRaw, getMeta, setMeta } from './store.js';

export async function syncConfig() {
  return (await getMeta('sync')) || { ...(window.APP_CONFIG || {}), code: '' };
}

export async function saveSyncConfig(next) {
  const old = await syncConfig();
  await setMeta('sync', next);
  if (old.url !== next.url) {
    // different database: upload this phone's work and download everything again
    await setMeta('cursor', 0);
    for (const d of await allDocs()) await putRaw({ ...d, rev: 0, dirty: d.dirty || d.rev > 0 });
  }
}

async function call({ url, key, code }, since, changes) {
  const headers = { 'Content-Type': 'application/json', apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`;
  const res = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/rpc/sync_docs`, {
    method: 'POST', headers, signal: AbortSignal.timeout(30000),
    body: JSON.stringify({ p_code: code, p_since: since, p_changes: changes }),
  });
  if (!res.ok) {
    const info = await res.json().catch(() => ({}));
    throw new Error(info.message || `Server error ${res.status}`);
  }
  return res.json();
}

let queue = Promise.resolve();
// Runs one at a time; a request made during a sync runs again afterwards so nothing is left behind.
export function sync() {
  const next = queue.then(run);
  queue = next.catch(() => {});
  return next;
}

async function run() {
  const config = await syncConfig();
  if (!config.url || !config.key || !config.code) return { off: true };
  const dirty = (await allDocs()).filter((d) => d.dirty);
  let conflicts = 0, received = 0;
  // send in small batches to stay within request limits
  for (let i = 0; i === 0 || i < dirty.length; i += 20) {
    const batch = dirty.slice(i, i + 20);
    const since = (await getMeta('cursor')) || 0;
    const reply = await call(config, since, batch.map(({ id, kind, data, deleted, rev }) => ({ id, kind, data, deleted, rev })));
    const sent = new Map(batch.map((d) => [d.id, d.v]));
    const accepted = new Map(reply.accepted.map((a) => [a.id, a.rev]));
    const rejected = new Set(reply.conflicts);
    for (const [id, rev] of accepted) {
      const local = await getDoc(id);
      await putRaw({ ...local, rev, dirty: local.v !== sent.get(id) });
    }
    for (const remote of reply.docs) {
      const local = await getDoc(remote.id);
      if (accepted.has(remote.id)) continue;
      if (local?.dirty && !rejected.has(remote.id)) continue; // will be compared on the next push
      if (rejected.has(remote.id)) {
        conflicts++;
        // Someone else changed it first. Keep our quotation as a separate copy so nothing is lost.
        if (local.kind === 'quote' && !local.deleted) {
          const id = crypto.randomUUID();
          const data = { ...local.data, id, to: `${local.data.to} (my copy)` };
          await putRaw({ id: `quote:${id}`, kind: 'quote', data, deleted: false, rev: 0, v: 1, dirty: true });
        }
      }
      if (!local || local.rev !== remote.rev) received++;
      await putRaw({ ...remote, v: local?.v || 0, dirty: false });
    }
    await setMeta('cursor', reply.cursor);
  }
  await setMeta('lastSync', Date.now());
  return { conflicts, received, sent: dirty.length };
}
