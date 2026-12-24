// Admin: what is in the box now, decide claims, move items to the lost property office, open the box.
import { supabase, configured, readBox, photoUrl, isRealPhoto, NOT_LINKED } from './supabase.js';
import { toast, busy, shake } from './ui.js';
import { boxState } from './box.js';
import { codeBox } from './code.js';
import { esc, ago } from './cards.js';

const KEY = 'wadeea_admin', LATE_HOURS = 48;
const $ = (id) => document.getElementById(id);
const ST = { pending: ['ينتظر قرارك', 'pill-pending'], approved: ['وافقت عليه', 'pill-ok'], rejected: ['مرفوض', ''], picked_up: ['استلمه صاحبه', 'pill-ok'] };
const IT = { pending: ['ما وصل الصندوق', ''], depositing: ['ينحط الحين', 'pill-pending'], available: ['في الصندوق', 'pill-brand'], claimed: ['في الصندوق', 'pill-brand'], returned: ['رجع لصاحبه', 'pill-ok'], moved: ['في مكتب المفقودات', ''], expired: ['ما وصل الصندوق', ''] };
const EV = {
  item_created: 'انكتب وصف غرض', code_issued: 'طلع رمز إيداع', code_denied: 'ما طلع رمز', code_ok: 'انكتب رمز صحيح', code_wrong: 'انكتب رمز غلط', code_expired: 'انكتب رمز منتهي', keypad_locked: 'تقفلت الأزرار دقيقتين',
  door_open: 'انفتح الباب للإيداع', pickup_door_open: 'انفتح الباب للاستلام', admin_door_open: 'المشرف فتح الباب', door_open_unexpected: 'انفتح الباب بدون رمز', door_closed: 'تسكّر الباب', door_left_open: 'الباب مفتوح من دقيقة',
  deposit_empty: 'تسكّر الباب والصندوق فاضي', pickup_not_taken: 'تسكّر الباب والغرض للحين داخله', photo_saved: 'انحفظت صورة الإيداع', photo_failed: 'فشلت الصورة', needs_review: 'الغرض يحتاج مراجعة', item_detected: 'حساس الغرض',
  claim_created: 'وصل طلب استلام', claim_approved: 'وافقنا على طلب', claim_rejected: 'رفضنا طلب', pickup_code_issued: 'طلع رمز استلام', admin_code_issued: 'طلع رمز للمشرف', admin_item_moved: 'انتقل الغرض للمكتب', admin_item_returned: 'تسلّم الغرض باليد', admin_item_reviewed: 'المشرف راجع الغرض'
};
let secret = '', tab = 'claims', timer = null, seq = 0;
try { secret = sessionStorage.getItem(KEY) || ''; } catch {}

let codeAt = 0;
const code = codeBox(() => { $('open-box').hidden = false; });

async function call(fn, extra = {}) {
  const { data, error } = await supabase.rpc(fn, { p_secret: secret, ...extra });
  if (error) { if (/unauthorized/i.test(error.message)) logout(); throw error; }
  return data;
}
function logout() { secret = ''; try { sessionStorage.removeItem(KEY); } catch {} clearInterval(timer); $('panel').hidden = true; $('logout').hidden = true; $('login').hidden = false; }
const pill = ([t, c]) => `<span class="pill ${c}">${t}</span>`;
const img = (p) => (isRealPhoto(p) ? `<img src="${photoUrl(p)}" alt="صورة الغرض مموّهة" loading="lazy">` : '');
const clear = (p) => (p ? `<p class="hint">الصورة الواضحة في Supabase: Storage ثم <span dir="ltr">deposit-photos</span> ثم <span dir="ltr">${esc(p)}</span></p>` : '');
const late = (i) => ['available', 'claimed'].includes(i.status) && Date.now() - new Date(i.deposited_at) > LATE_HOURS * 3600e3;

function claimCard(c) {
  const act = c.status !== 'pending' ? '' : `<div class="field"><label class="label" for="n-${c.id}">سبب الرفض (اختياري، يشوفه صاحب الطلب)</label><input id="n-${c.id}" class="input" maxlength="200"></div>
    <div class="row"><button class="btn btn-primary" data-d="1" data-id="${c.id}" type="button">وافق</button><button class="btn" data-d="0" data-id="${c.id}" type="button">ارفض</button></div>`;
  return `<article class="case"><div class="case-head"><h3>${esc(c.name)} <span dir="ltr">${esc(c.ref)}</span></h3>${pill(ST[c.status] || [c.status, ''])}</div>
    <div class="cmp"><div><b>وصف اللي لقاه</b>${esc(c.description)}</div><div><b>كلام صاحب الطلب</b>${esc(c.details)}</div></div>
    <p class="hint">${esc(c.claimant_name)}، الرقم الجامعي <span dir="ltr">${esc(c.student_id)}</span>، ${ago(c.created_at)}</p>${clear(c.deposit_photo_path)}${act}</article>`;
}
function itemRow(i) {
  const inside = ['available', 'claimed'].includes(i.status);
  const act = inside ? `<div class="row">${i.needs_review ? `<button class="btn btn-small" data-s="reviewed" data-id="${i.id}" type="button">راجعته وهو موجود</button>` : ''}<button class="btn btn-small" data-s="moved" data-id="${i.id}" type="button">نقلته لمكتب المفقودات</button><button class="btn btn-small" data-s="returned" data-id="${i.id}" type="button">سلّمته لصاحبه باليد</button></div>` : '';
  return `<article class="case"><div class="case-head"><h3>${esc(i.name)} <span dir="ltr">${esc(i.ref)}</span></h3><span class="row">${i.needs_review && inside ? pill(['يحتاج مراجعة', 'pill-pending']) : ''}${late(i) ? pill([`له أكثر من ${LATE_HOURS} ساعة`, 'pill-pending']) : ''}${pill(IT[i.status] || [i.status, ''])}</span></div>
    <p class="hint">${esc(i.category)}، انلقى في ${esc(i.found_location)}، ${ago(i.deposited_at || i.created_at)}</p>${img(i.photo_path)}${clear(i.deposit_photo_path)}${act}</article>`;
}
const evRow = (e) => `<div class="ev"><time datetime="${esc(e.created_at)}" dir="ltr">${new Date(e.created_at).toLocaleTimeString('en-GB')}</time><span>${EV[e.type] || esc(e.type)}</span></div>`;
const none = (t) => `<p class="hint">${t}</p>`;

function now(items, claims, box) {
  const s = boxState(box), inside = items.filter((i) => ['available', 'claimed'].includes(i.status)), wait = claims.filter((c) => c.status === 'pending').length;
  $('lk-pill').className = 'pill ' + (box && box.online ? s.c : ''); $('lk-t').textContent = s.t;
  $('now-t').textContent = inside.length ? (inside.length === 1 ? `في الصندوق: ${inside[0].name}` : `في الصندوق ${inside.length} أغراض`) : 'الصندوق فاضي';
  $('now-p').textContent = inside.some(late) ? `صار له أكثر من ${LATE_HOURS} ساعة. افتح الصندوق وانقله لمكتب المفقودات.` : wait ? (wait === 1 ? 'فيه طلب ينتظر قرارك.' : `فيه ${wait} طلبات تنتظر قرارك.`) : 'ما فيه شي ينتظرك.';
  $('n-claims').textContent = wait || ''; $('n-items').textContent = inside.filter((i) => i.needs_review || late(i)).length || '';
}

async function load(auto) {
  if (auto && $('list').contains(document.activeElement)) return; // do not wipe a note being typed
  const my = ++seq;
  try {
    const [claims, items, box, events] = await Promise.all([call('admin_list_claims'), call('admin_list_items'), readBox(), tab === 'events' ? call('admin_events') : null]);
    if (my !== seq) return;
    now(items, claims, box); $('note').textContent = '';
    if (code.on && box && !box.busy && Date.now() - codeAt > 4000) { code.hide(); $('open-box').hidden = false; } // the code was used
    const first = (f) => (a, b) => f(b) - f(a);
    $('list').innerHTML = tab === 'claims' ? claims.sort(first((c) => c.status === 'pending')).map(claimCard).join('') || none('ما وصل ولا طلب للحين.')
      : tab === 'items' ? items.sort(first((i) => ['available', 'claimed', 'depositing'].includes(i.status))).map(itemRow).join('') || none('ما فيه أغراض للحين.')
      : events.map(evRow).join('') || none('السجل فاضي.');
  } catch { if (secret) $('note').textContent = 'ما قدرنا نحمّل. تأكد من النت.'; }
}
function enter() { $('login').hidden = true; $('panel').hidden = false; $('logout').hidden = false; load(); clearInterval(timer); timer = setInterval(() => load(true), 8000); }

document.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.t; document.querySelectorAll('[data-t]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); load(); }));
$('logout').addEventListener('click', logout);

$('list').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-id]'); if (!b) return;
  const { id, d, s } = b.dataset;
  if (s === 'moved' && !confirm('طلّعت الغرض من الصندوق ونقلته للمكتب؟')) return;
  if (s === 'returned' && !confirm('سلّمت الغرض لصاحبه؟')) return;
  busy(b, true);
  try {
    const r = d ? await call('admin_decide_claim', { p_claim_id: id, p_approve: d === '1', p_note: $('n-' + id)?.value || null }) : await call('admin_set_item', { p_item_id: id, p_action: s });
    const why = { already_decided: 'فيه قرار على هذا الطلب من قبل.', not_available: 'الغرض ما عاد في الصندوق.', already_approved: 'وافقت على طلب ثاني لنفس الغرض.' };
    toast(r.error ? why[r.error] || 'ما انحفظ. حاول مرة ثانية.' : d === '1' ? 'وافقت. صاحبه يقدر يستلمه.' : d === '0' ? 'رفضت الطلب.' : s === 'moved' ? 'صار في مكتب المفقودات، والصندوق فاضي.' : s === 'returned' ? 'صار عند صاحبه، والصندوق فاضي.' : 'تمت المراجعة.', { type: r.error ? 'err' : 'ok' });
  } catch { toast('ما انحفظ. تأكد من النت.', { type: 'err' }); }
  document.activeElement?.blur?.(); load();
});

$('open-box').addEventListener('click', async () => {
  const b = $('open-box'); busy(b, true);
  try {
    const r = await call('admin_open_code');
    if (r.error) toast({ offline: 'الصندوق غير متصل.', door_open: 'الباب مفتوح أصلًا.', busy: 'فيه أحد معه رمز الحين. جرّب بعد 5 دقايق.' }[r.error] || 'ما طلع رمز.', { type: 'err' });
    else { code.show(r.code, r.expires_at); codeAt = Date.now(); b.hidden = true; }
  } catch { toast('ما طلع رمز. تأكد من النت.', { type: 'err' }); }
  busy(b, false);
});

$('login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fail = (m) => { $('login-e').hidden = false; $('login-e').textContent = m; shake($('pw')); };
  if (!configured) return fail(NOT_LINKED);
  secret = $('pw').value; $('login-e').hidden = true;
  try { await call('admin_list_items'); try { sessionStorage.setItem(KEY, secret); } catch {} $('pw').value = ''; enter(); }
  catch (x) { fail(/unauthorized/i.test(x.message) ? 'كلمة السر غلط.' : 'ما وصلنا لـ Supabase. تأكد من النت.'); }
});
if (configured && secret) enter();
