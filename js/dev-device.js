// Hardware simulator: calls the same device RPCs the ESP32 will call.
import { supabase, configured } from './supabase.js';

const LID = 'WD-01';
const $ = (id) => document.getElementById(id);
const log = (name, res) => { $('log').textContent = `${new Date().toLocaleTimeString('en-GB')}  ${name}  ${JSON.stringify(res)}\n` + $('log').textContent; };
const dev = async (fn, extra = {}) => {
  if (!configured) return log(fn, 'js/supabase.js غير مضبوط');
  const { data, error } = await supabase.rpc(fn, { p_locker: LID, p_secret: $('secret').value, ...extra });
  const res = error ? { error: error.message } : data;
  log(fn, res); return res;
};
const needItem = () => { if (!$('itemid').value) { log('item', 'ما في رقم غرض. اضغط Door open أو Door closed أول.'); return false; } return true; };

async function photo() {
  const c = document.createElement('canvas'); c.width = 320; c.height = 240;
  const g = c.getContext('2d'); g.fillStyle = '#9483CD'; g.fillRect(0, 0, 320, 240); g.fillStyle = '#fff'; g.font = '24px sans-serif'; g.fillText('deposit ' + new Date().toLocaleTimeString('en-GB'), 20, 125);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
  const path = `${$('itemid').value}-${Date.now()}.jpg`;
  const up = await supabase.storage.from('deposit-photos').upload(path, blob, { contentType: 'image/jpeg' });
  if (up.error) { log('upload', { error: up.error.message }); return null; }
  return path;
}

let autoTimer = null;
const actions = {
  hb: () => dev('device_heartbeat'),
  code: () => dev('device_verify_code', { p_code: $('code').value }),
  open: async () => { const r = await dev('device_door', { p_state: 'open' }); if (r?.item_id) $('itemid').value = r.item_id; },
  closed: async () => { const r = await dev('device_door', { p_state: 'closed' }); if (r?.item_id) $('itemid').value = r.item_id; },
  saved: async () => { if (!needItem()) return; const p = await photo(); if (p) await dev('device_photo_saved', { p_item_id: $('itemid').value, p_path: p }); },
  failed: async () => { if (needItem()) await dev('device_photo_failed', { p_item_id: $('itemid').value }); },
  auto: () => { if (autoTimer) return; autoTimer = setInterval(actions.hb, 20000); actions.hb(); $('log').textContent = 'Heartbeat كل 20 ثانية شغّال.\n' + $('log').textContent; }
};
document.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', async () => { b.disabled = true; try { await actions[b.dataset.a](); } finally { b.disabled = false; } }));

async function refresh() {
  if (!configured) return;
  const { data } = await supabase.from('locker_status').select('*').eq('id', LID).maybeSingle();
  if (!data) return;
  $('lk-st').textContent = data.online ? 'متصل' : 'غير متصل'; $('lk-pill').className = 'pill ' + (data.online ? 'pill-ok live' : '');
  $('lk-info').textContent = `الباب: ${data.door_state} · ${data.busy ? 'مشغول' : 'فاضي'} · ${data.location}`;
  $('locker').classList.toggle('offline', !data.online);
}
refresh(); setInterval(refresh, 2000);
