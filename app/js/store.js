// Local storage on the phone (IndexedDB). "docs" are shared with the team; "meta" never leaves the phone.
import { COMPANY, TEMPLATES } from './defaults.js';

let dbPromise;
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('reyhm-quotation', 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('docs', { keyPath: 'id' });
      req.result.createObjectStore('meta');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx(name, mode, work) {
  const conn = await db();
  return new Promise((resolve, reject) => {
    const t = conn.transaction(name, mode);
    const req = work(t.objectStore(name));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = t.onabort = () => reject(t.error);
  });
}

export const getDoc = (id) => tx('docs', 'readonly', (s) => s.get(id));
export const allDocs = () => tx('docs', 'readonly', (s) => s.getAll());
export const putRaw = (doc) => tx('docs', 'readwrite', (s) => s.put(doc));
export const getMeta = (key) => tx('meta', 'readonly', (s) => s.get(key));
export const setMeta = (key, value) => tx('meta', 'readwrite', (s) => s.put(value, key));
export const delMeta = (key) => tx('meta', 'readwrite', (s) => s.delete(key));

export async function save(id, kind, data, deleted = false) {
  const old = await getDoc(id);
  await putRaw({ id, kind, data, deleted, rev: old?.rev || 0, v: (old?.v || 0) + 1, dirty: true });
}
export const remove = async (doc) => save(doc.id, doc.kind, doc.data, true);
export const list = async (kind) => (await allDocs()).filter((d) => d.kind === kind && !d.deleted);

export async function company() {
  return { ...COMPANY, ...(await getDoc('company'))?.data };
}

export async function seed() {
  const put = async (id, kind, data) => {
    if (!(await getDoc(id))) await putRaw({ id, kind, data, deleted: false, rev: 0, v: 0, dirty: false });
  };
  await put('company', 'company', COMPANY);
  for (const t of TEMPLATES) await put(`template:${t.id}`, 'template', t);
}
