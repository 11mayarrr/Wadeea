// Pretend box: sends the same requests as the ESP32, from buttons.
import { supabase, configured, readBox, BOX_ID, NOT_LINKED } from './supabase.js';
import { mountBox, setBox, boxState, fromStatus } from './box.js';

const $ = (id) => document.getElementById(id);
const bx = mountBox($('bx'));
let itemId = '', beat = null;
const log = (name, res) => { $('log').textContent = `${new Date().toLocaleTimeString('en-GB')}  ${name}  ${typeof res === 'string' ? res : JSON.stringify(res)}\n` + $('log').textContent; };

async function dev(fn, extra = {}) {
  if (!configured) return log(fn, NOT_LINKED);
  const { data, error } = await supabase.rpc(fn, { p_locker: BOX_ID, p_secret: $('secret').value, ...extra });
  const res = error ? { error: error.message } : data;
  log(fn, res); if (res?.item_id) itemId = res.item_id;
  refresh(); return res;
}
async function photo() {
  const c = document.createElement('canvas'); c.width = 320; c.height = 240;
  const g = c.getContext('2d'); g.fillStyle = '#20115E'; g.fillRect(0, 0, 320, 240); g.fillStyle = '#fff'; g.font = '24px sans-serif'; g.fillText('test photo ' + new Date().toLocaleTimeString('en-GB'), 20, 125);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8)), path = `${itemId}-${Date.now()}.jpg`;
  const up = await supabase.storage.from('deposit-photos').upload(path, blob, { contentType: 'image/jpeg' });
  if (up.error) { log('upload', { error: up.error.message }); return null; }
  return path;
}
const actions = {
  auto: async () => { const r = await dev('device_heartbeat'); if (r && !r.error && !beat) beat = setInterval(() => dev('device_heartbeat'), 20000); },
  code: () => dev('device_verify_code', { p_code: $('code').value }),
  open: () => dev('device_door', { p_state: 'open' }),
  closed: () => dev('device_door', { p_state: 'closed', p_item: $('inside').checked }),
  saved: async () => { if (!itemId) return log('photo', 'no item yet: open and close the door first'); const p = await photo(); if (p) dev('device_photo_saved', { p_item_id: itemId, p_path: p }); },
  failed: () => (itemId ? dev('device_photo_failed', { p_item_id: itemId }) : log('photo', 'no item yet'))
};
document.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', async () => { b.disabled = true; try { await actions[b.dataset.a](); } finally { b.disabled = false; } }));

async function refresh() { const d = await readBox().catch(() => null), s = boxState(d); setBox(bx, fromStatus(d)); $('lk-pill').className = 'pill ' + s.c; $('lk-t').textContent = configured ? s.t : 'ما انربط للحين'; }
refresh(); if (configured) setInterval(refresh, 3000);
