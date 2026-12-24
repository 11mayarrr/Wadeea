// Admin: verify claims (hidden details vs claimant answer), review items, view locker events.
import { supabase, configured, photoUrl, isRealPhoto } from './supabase.js';
import { toast, busy, shake } from './ui.js';

const KEY = 'wadeea_admin';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ST = { pending: 'بانتظار القرار', approved: 'معتمد', rejected: 'مرفوض', picked_up: 'تم الاستلام', available: 'متاح', depositing: 'قيد الإيداع', returned: 'رجع لصاحبه', expired: 'منتهي', claimed: 'محجوز', pending_item: 'بانتظار الإيداع' };
let secret = '', tab = 'claims', timer = null;
try { secret = sessionStorage.getItem(KEY) || ''; } catch {}

async function call(fn, extra = {}) {
  const { data, error } = await supabase.rpc(fn, { p_secret: secret, ...extra });
  if (error) { if (/unauthorized/i.test(error.message)) logout(); throw error; }
  return data;
}
function logout() { secret = ''; try { sessionStorage.removeItem(KEY); } catch {} clearInterval(timer); $('panel').hidden = true; $('login').hidden = false; }
const pill = (s) => `<span class="pill ${s === 'approved' || s === 'available' || s === 'picked_up' ? 'pill-ok' : s === 'pending' ? 'pill-pending' : ''}">${ST[s] || s}</span>`;
const img = (p) => (isRealPhoto(p) ? `<img src="${photoUrl(p)}" alt="صورة الغرض" style="max-height:140px;border-radius:12px;object-fit:cover">` : '');

function claimCard(c) {
  const acts = c.status === 'pending' ? `<div class="field"><label class="label" for="n-${c.id}">ملاحظة (اختيارية، تظهر لصاحب الطلب إذا رفضت)</label><input id="n-${c.id}" class="input" maxlength="200"></div>
    <div class="row"><button class="btn btn-primary" data-d="1" data-id="${c.id}" type="button">اعتمد</button><button class="btn btn-ghost" data-d="0" data-id="${c.id}" type="button">ارفض</button></div>` : '';
  return `<article class="claim-card"><div class="row" style="justify-content:space-between;align-items:center"><b>${esc(c.name)} · ${esc(c.ref)}</b>${pill(c.status)}</div>
    <div class="cmp"><div><b>التفاصيل المخفية (من اللي سلّم الغرض)</b>${esc(c.description)}</div><div><b>جواب صاحب الطلب</b>${esc(c.details)}</div></div>
    <span class="hint">${esc(c.claimant_name)} · الرقم الجامعي ${esc(c.student_id)} · ${new Date(c.created_at).toLocaleString('ar-SA')}</span>
    ${img(c.photo_path)}${c.deposit_photo_path ? `<span class="mono">صورة الإيداع: deposit-photos/${esc(c.deposit_photo_path)}</span>` : ''}${acts}</article>`;
}
function itemCard(i) {
  return `<article class="claim-card"><div class="row" style="justify-content:space-between;align-items:center"><b>${esc(i.name)} · ${esc(i.ref)}</b>${pill(i.status)}</div>
    <span class="hint">${esc(i.category)} · ${esc(i.found_location)}${i.needs_review ? ' · <b style="color:var(--coral)">يحتاج مراجعة (ما انحفظت صورة الإيداع)</b>' : ''}</span>
    ${img(i.photo_path)}${i.deposit_photo_path ? `<span class="mono">صورة الإيداع: deposit-photos/${esc(i.deposit_photo_path)}</span>` : ''}</article>`;
}
const evRow = (e) => `<div class="mono">${new Date(e.created_at).toLocaleTimeString('en-GB')} · ${esc(e.type)} · ${esc(e.locker_id || '')} ${e.data && Object.keys(e.data).length ? esc(JSON.stringify(e.data)) : ''}</div>`;

let seq = 0;
async function load(keep, auto) {
  if (auto && $('list').contains(document.activeElement)) return; // don't wipe a note being typed
  const my = ++seq;
  if (!keep) $('note').textContent = '';
  try {
    if (tab === 'claims') { const d = await call('admin_list_claims'); if (my !== seq) return; $('list').innerHTML = d.length ? d.map(claimCard).join('') : '<p class="hint">ما فيه طلبات الحين. استرح شوي.</p>'; }
    else if (tab === 'items') { const d = await call('admin_list_items'); if (my !== seq) return; $('list').innerHTML = d.length ? [...d].sort((a, b) => b.needs_review - a.needs_review).map(itemCard).join('') : '<p class="hint">ما فيه أغراض.</p>'; }
    else { const d = await call('admin_events'); if (my !== seq) return; $('list').innerHTML = d.map(evRow).join('') || '<p class="hint">ما فيه أحداث.</p>'; }
  } catch { $('note').textContent = 'تعذّر التحميل. حاول مرة ثانية.'; }
}
function enter() { $('login').hidden = true; $('panel').hidden = false; load(); clearInterval(timer); timer = setInterval(() => load(true, true), 10000); }

document.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
  tab = b.dataset.t; document.querySelectorAll('[data-t]').forEach((x) => { x.setAttribute('aria-pressed', String(x === b)); x.setAttribute('aria-selected', String(x === b)); }); load();
}));
$('logout').addEventListener('click', logout);
$('list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-d]'); if (!b) return;
  busy(b, true);
  try {
    const r = await call('admin_decide_claim', { p_claim_id: b.dataset.id, p_approve: b.dataset.d === '1', p_note: document.getElementById('n-' + b.dataset.id)?.value || null });
    const m = r.error ? ({ already_decided: 'تم اتخاذ قرار قبل.', not_available: 'الغرض ما عاد متاح.', already_approved: 'فيه طلب ثاني معتمد لنفس الغرض.' }[r.error] || 'صار خطأ.') : (b.dataset.d === '1' ? 'تم اعتماد الطلب. صاحبه يقدر يستلم.' : 'تم رفض الطلب.');
    $('note').textContent = m; toast(m, { type: r.error ? 'err' : 'ok' });
  } catch { $('note').textContent = 'تعذّر الحفظ.'; toast('تعذّر الحفظ.', { type: 'err' }); }
  load(true);
});
$('login').addEventListener('submit', async (e) => {
  e.preventDefault(); if (!configured) return;
  secret = $('pw').value; $('login-e').hidden = true;
  try { await call('admin_list_items'); try { sessionStorage.setItem(KEY, secret); } catch {} enter(); }
  catch { $('login-e').hidden = false; $('login-e').textContent = 'كلمة السر غلط.'; shake($('pw')); }
});
if (configured && secret) enter();
