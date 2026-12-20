// Local-only storage: IndexedDB inside the app. Nothing leaves the phone
// unless the user shares a PDF or a backup file.
import { useEffect, useState } from 'preact/hooks';
import { uid, today, debounce } from './util.js';

const DB_NAME = 'star-billing';
const STORES = ['items', 'parties', 'bills', 'payments', 'meta'];
let idb;

function open() {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
const tx = (store, mode, fn) => new Promise((res, rej) => {
  const t = idb.transaction(store, mode);
  const out = fn(t.objectStore(store));
  t.oncomplete = () => res(out && out.result !== undefined ? out.result : undefined);
  t.onerror = () => rej(t.error);
});
const getAll = (s) => tx(s, 'readonly', (os) => os.getAll());

const firmModules = import.meta.glob('./firm-defaults*.js', { eager: true });
const firmDefaults = (firmModules['./firm-defaults.js'] || firmModules['./firm-defaults.example.js']).default;

export const DEFAULT_SETTINGS = {
  id: 'settings',
  firm: firmDefaults,
  gstRate: 18,
  nextK: 4535,
  nextP: 91,
  kachchaYellow: true,
  kachchaShowFirm: false,
  roundKachcha: true,
  roundPakka: false,
  ledgerShowFirm: true,
  unit: 'Kg',
};

const SEED_ITEMS = [
  { name: 'Bottom', nameHi: 'बॉटम', hsn: '72104900', rate: 94, unit: 'Kg' },
  { name: 'Patti', nameHi: 'पट्टी', hsn: '72104900', rate: 94, unit: 'Kg' },
  { name: 'Angle', nameHi: 'एंगल', hsn: '72162100', rate: 103, unit: 'Kg' },
];

// ---------- in-memory state ----------
export const state = { ready: false, items: [], parties: [], bills: [], payments: [], settings: DEFAULT_SETTINGS };
const subs = new Set();
const emit = () => { for (const f of subs) f(); onChange(); };
let onChange = () => {};
export const setOnChange = (f) => { onChange = debounce(f, 4000); };

export function useStore() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => subs.delete(f); }, []);
  return state;
}

export async function init() {
  idb = await open();
  try { await navigator.storage?.persist?.(); } catch {}
  const [items, parties, bills, payments, meta] = await Promise.all(STORES.map(getAll));
  const settings = meta.find((m) => m.id === 'settings');
  state.settings = settings ? { ...DEFAULT_SETTINGS, ...settings, firm: { ...DEFAULT_SETTINGS.firm, ...settings.firm } } : DEFAULT_SETTINGS;
  if (!settings) await tx('meta', 'readwrite', (os) => os.put(DEFAULT_SETTINGS));
  if (!items.length && !settings) {
    for (const it of SEED_ITEMS) { const rec = { id: uid(), active: true, ...it }; items.push(rec); await tx('items', 'readwrite', (os) => os.put(rec)); }
  }
  // v1.0 seeded the first item as "Battan"; the correct name is "Bottom".
  for (const it of items) {
    if (it.name === 'Battan' && (it.nameHi === 'बत्तन' || !it.nameHi)) {
      it.name = 'Bottom'; it.nameHi = 'बॉटम';
      await tx('items', 'readwrite', (os) => os.put(it));
    }
  }
  Object.assign(state, { items, parties, bills, payments, ready: true });
  emit();
}

// ---------- generic CRUD ----------
export async function put(store, rec) {
  if (!rec.id) rec.id = uid();
  rec.updatedAt = Date.now();
  if (!rec.createdAt) rec.createdAt = rec.updatedAt;
  await tx(store, 'readwrite', (os) => os.put(rec));
  const arr = state[store];
  const i = arr.findIndex((x) => x.id === rec.id);
  if (i >= 0) arr[i] = rec; else arr.push(rec);
  state[store] = [...arr];
  emit();
  return rec;
}
export async function del(store, id) {
  await tx(store, 'readwrite', (os) => os.delete(id));
  state[store] = state[store].filter((x) => x.id !== id);
  emit();
}
export async function saveSettings(patch) {
  const s = { ...state.settings, ...patch, id: 'settings' };
  await tx('meta', 'readwrite', (os) => os.put(s));
  state.settings = s;
  emit();
}

// ---------- backup / restore ----------
export function exportData() {
  const { items, parties, bills, payments, settings } = state;
  return { app: 'star-billing', version: 1, exportedAt: new Date().toISOString(), settings, items, parties, bills, payments };
}
export async function importData(data) {
  if (!data || data.app !== 'star-billing') throw new Error('This file is not a Star Billing backup.');
  for (const s of ['items', 'parties', 'bills', 'payments']) {
    await tx(s, 'readwrite', (os) => { os.clear(); for (const r of data[s] || []) os.put(r); });
  }
  await tx('meta', 'readwrite', (os) => os.put({ ...DEFAULT_SETTINGS, ...data.settings, id: 'settings' }));
  await init();
}

// ---------- derived ----------
export const partyById = (id) => state.parties.find((p) => p.id === id);
export const itemById = (id) => state.items.find((p) => p.id === id);
export const billById = (id) => state.bills.find((p) => p.id === id);

export function nextNo(type) {
  const s = state.settings;
  const key = type === 'K' ? 'nextK' : 'nextP';
  const used = new Set(state.bills.filter((b) => b.type === type).map((b) => String(b.no)));
  let n = s[key];
  while (used.has(String(n))) n++;
  return n;
}
export { today };
