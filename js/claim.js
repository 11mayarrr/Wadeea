// Owner flow: claim an item with hidden details -> wait for admin -> pickup code at the locker.
import { supabase, configured } from './supabase.js';

const KEY = 'wadeea_claim', LID = 'WD-01';
const $ = (id) => document.getElementById(id);
const ref = new URLSearchParams(location.search).get('ref');
let claim = null, timers = [], expiresAt = 0, codeShown = false;
const MSG = { busy: 'الصندوق مشغول الحين. جرّب بعد دقيقة.', offline: 'الصندوق غير متصل. جرّب بعد شوي.', door_open: 'باب الصندوق مفتوح. سكّره وحاول مرة ثانية.', not_available: 'الغرض ما عاد متاح.', not_approved: 'الطلب غير معتمد.' };

function show(id) { ['form', 'pending', 'approved', 'rejected', 'picked', 'gone'].forEach((s) => ($(s).hidden = s !== id)); }
function err(id, msg) { const m = $(id + '-e'), f = $(id); m.hidden = !msg; m.textContent = msg; if (f) f.setAttribute('aria-invalid', msg ? 'true' : 'false'); }
function stop() { timers.forEach(clearInterval); timers = []; }

async function pollLocker() {
  const { data } = await supabase.from('locker_status').select('*').eq('id', LID).maybeSingle();
  if (!data) return;
  $('lk-id').textContent = data.id; $('lk-loc').textContent = data.location || ''; $('lk-hint').textContent = data.location_hint || '';
  const [t, c] = !data.online ? ['غير متصل', ''] : data.door_state !== 'closed' ? ['الباب مفتوح', 'pill-pending'] : ['متاح', 'pill-ok live'];
  $('lk-st').textContent = t; $('lk-pill').className = 'pill ' + c; $('locker').classList.toggle('offline', !data.online);
}
function tick() {
  if (!codeShown) return;
  const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
  $('timer').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  $('timer').classList.toggle('low', left <= 30);
  if (left === 0) { codeShown = false; $('code-box').hidden = true; $('open-msg').textContent = 'انتهت صلاحية الرمز.'; $('show-t').textContent = 'اطلب رمز جديد'; $('show-code').hidden = false; $('show-code').disabled = false; }
}

async function poll() {
  const { data: d } = await supabase.rpc('claim_status', { p_claim_id: claim.claim_id, p_token: claim.token });
  if (!d || d.error) { stop(); localStorage.removeItem(KEY); show('gone'); return; }
  $('item-ref').textContent = d.ref;
  if (d.status === 'pending') show('pending');
  else if (d.status === 'approved') { show('approved'); pollLocker(); }
  else if (d.status === 'rejected') { stop(); $('rej-msg').textContent = d.note || 'المشرف ما قدر يتأكد إن الغرض لك. تقدر تقدم طلب جديد بتفاصيل أدق.'; localStorage.removeItem(KEY); show('rejected'); }
  else if (d.status === 'picked_up') { stop(); localStorage.removeItem(KEY); show('picked'); }
}
function start() { poll(); timers.push(setInterval(poll, 4000), setInterval(tick, 1000)); }

$('show-code').addEventListener('click', async () => {
  const b = $('show-code'); b.disabled = true; $('open-msg').textContent = '';
  const { data, error } = await supabase.rpc('request_pickup_code', { p_claim_id: claim.claim_id, p_token: claim.token });
  if (error) { b.disabled = false; $('open-msg').textContent = 'تعذّر الاتصال. حاول مرة ثانية.'; return; }
  if (data.error) { b.disabled = false; $('open-msg').textContent = MSG[data.error] || 'صار خطأ. حاول مرة ثانية.'; return; }
  $('code').innerHTML = [...data.code].map((d) => `<span class="code-digit">${d}</span>`).join('');
  $('code').setAttribute('aria-label', 'الرمز ' + [...data.code].join(' '));
  expiresAt = new Date(data.expires_at).getTime(); codeShown = true; $('code-box').hidden = false; b.hidden = true; tick();
});

$('form').addEventListener('submit', async (e) => {
  e.preventDefault(); err('form', '');
  const v = { n: $('cname').value.trim(), s: $('sid').value.trim(), d: $('details').value.trim() };
  err('cname', v.n ? '' : 'اكتب اسمك.'); err('sid', v.s ? '' : 'اكتب رقمك الجامعي.'); err('details', v.d ? '' : 'اكتب تفاصيل تثبت إنه لك.');
  if (!v.n || !v.s || !v.d) return;
  const b = $('submit'); b.disabled = true; $('submit-t').textContent = 'جاري الإرسال…';
  const { data, error } = await supabase.rpc('claim_item', { p_ref: ref, p_name: v.n, p_student_id: v.s, p_details: v.d });
  b.disabled = false; $('submit-t').textContent = 'أرسل الطلب';
  if (error) return err('form', 'ما انرسل الطلب. تأكد من الاتصال وحاول مرة ثانية.');
  if (data.error) return err('form', data.error === 'too_many' ? 'فيه طلبات كثيرة على هذا الغرض. جرّب لاحقاً.' : 'الغرض ما عاد متاح.');
  claim = data; localStorage.setItem(KEY, JSON.stringify(data)); start();
});

(function init() {
  if (!configured) { show('gone'); return; }
  try { claim = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
  if (claim && (!ref || ref === claim.ref)) return start();
  claim = null;
  if (!ref) { show('gone'); return; }
  $('item-ref').textContent = ref; show('form');
})();
