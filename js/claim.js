// Owner: prove the item is yours -> the admin decides -> a pickup code at the box.
import { supabase, configured, readBox, NOT_LINKED } from './supabase.js';
import { busy, shake, enter, celebrate, liveValidate, counter } from './ui.js';
import { mountBox, setBox, boxState, MINE } from './box.js';
import { codeBox, steps, note } from './code.js';
import { myClaims, addClaim, dropClaim } from './mine.js';
import { catIcon } from './icons.js';
import { esc, ago } from './cards.js';

const $ = (id) => document.getElementById(id);
const ref = new URLSearchParams(location.search).get('ref');
let claim = null, timer = null, cur = null, opened = false, checking = false;

function show(id) {
  if (id === cur) return;
  const first = cur === null; cur = id;
  ['form', 'pending', 'approved', 'picked', 'rejected', 'office', 'gone', 'none'].forEach((s) => ($(s).hidden = s !== id));
  enter($(id), { focus: !first });
}
function err(id, msg) { const m = $(id + '-e'), f = $(id); m.hidden = !msg; m.textContent = msg; if (f && f.matches('input,textarea')) msg ? f.setAttribute('aria-invalid', 'true') : f.removeAttribute('aria-invalid'); }
const stop = () => { clearInterval(timer); timer = null; };

// ---------- the form ----------
const rules = {
  details: () => ($('details').value.trim().length >= 6 ? '' : 'اكتب تفصيل يثبت إنه لك.'),
  cname: () => ($('cname').value.trim().length >= 2 ? '' : 'اكتب اسمك.'),
  sid: () => ($('sid').value.trim() ? '' : 'اكتب رقمك الجامعي.')
};
liveValidate(rules, err); counter('details');
$('form').addEventListener('submit', async (e) => {
  e.preventDefault(); err('form', '');
  let bad = null;
  for (const id of Object.keys(rules)) { const m = rules[id](); err(id, m); if (m) { shake($(id + '-e').parentElement); bad = bad || id; } }
  if (bad) return $(bad).focus();
  busy($('submit'), true); $('submit-t').textContent = 'نرسل الطلب';
  const { data, error } = await supabase.rpc('claim_item', { p_ref: ref, p_name: $('cname').value.trim(), p_student_id: $('sid').value.trim(), p_details: $('details').value.trim() });
  busy($('submit'), false); $('submit-t').textContent = 'أرسل الطلب';
  if (error || data.error) {
    err('form', error ? 'ما انرسل الطلب. تأكد من النت وحاول مرة ثانية.' : ({ too_many: 'فيه طلبات كثيرة على هذا الغرض. جرّب بعدين.', already_claimed: 'فيه طلب بنفس رقمك الجامعي على هذا الغرض. انتظر رد المشرف.', rate_limited: 'فيه ضغط على الموقع الحين. جرّب بعد 10 دقايق.' })[data.error] || 'الغرض ما عاد متاح.');
    return shake($('form-e'));
  }
  addClaim(data); follow(data);
});

// ---------- following the claim ----------
const WHY = {
  offline: ['الصندوق غير متصل الحين', 'غرضك داخله ومقفول عليه. جرّب بعد شوي.'], busy: ['فيه أحد يستخدم الصندوق', 'انتظر دقيقة وجرّب.'],
  door_open: ['باب الصندوق مفتوح', 'سكّره وجرّب مرة ثانية.'], not_available: ['الغرض ما عاد في الصندوق', 'راجع المشرف.'], not_approved: ['الطلب ما انعتمد', 'راجع المشرف.']
};
const bx = mountBox($('bx'));
const code = codeBox(() => { note($('open-msg'), 'انتهى وقت الرمز', 'خذ رمز جديد.'); ask('خذ رمز جديد'); steps($('todo'), 0); });
const ask = (t) => { $('show-code').textContent = t; $('show-code').hidden = false; };

function follow(c) { claim = c; opened = false; stop(); poll(); timer = setInterval(poll, 2500); }

async function poll() {
  if (checking) return; checking = true;
  try {
    const lk = cur === 'approved' ? await readBox() : null; // the box first: the claim status is then at least as new
    const { data: d, error } = await supabase.rpc('claim_status', { p_claim_id: claim.claim_id, p_token: claim.token });
    if (error || !d) return; // network problem: keep the claim, try again on the next round
    if (d.error) { stop(); dropClaim(claim.claim_id); return show('gone'); }
    $('pend-item').textContent = `${d.name} (${d.ref})`;
    if (d.status === 'pending') return show('pending');
    if (d.status === 'rejected') { stop(); dropClaim(claim.claim_id); $('rej-msg').textContent = d.note || 'التفاصيل ما كفت عشان يتأكد إن الغرض لك. تقدر تقدّم طلب بتفاصيل أدق.'; $('again').href = `claim.html?ref=${encodeURIComponent(d.ref)}`; $('again').hidden = !!d.note && /انتقل|تسليم/.test(d.note); return show('rejected'); }
    if (d.status === 'approved') {
      if (cur !== 'approved') { show('approved'); steps($('todo'), 0); }
      if (opened) { opened = false; $('open-h').textContent = 'غرضك للحين داخل الصندوق'; note($('open-msg'), 'تسكّر الباب والغرض داخله', 'خذ رمز جديد وافتحه.'); ask('خذ رمز جديد'); steps($('todo'), 0); }
      return drawBox(lk, false);
    }
    if (d.status === 'picked_up') {
      // the door is open: wait until it closes, because the sensor may still see the item inside
      if (cur === 'approved' && lk && lk.online && lk.door_state !== 'closed') { opened = true; code.hide(); $('show-code').hidden = true; note($('open-msg'), ''); $('open-h').textContent = 'خذ غرضك وسكّر الباب'; steps($('todo'), 2); return drawBox(lk, true); }
      if (cur === 'approved' && !opened && lk && lk.door_state === 'closed') { opened = true; return; }
      stop(); dropClaim(claim.claim_id); show('picked'); celebrate($('picked').querySelector('h1'));
    }
  } finally { checking = false; }
}
function drawBox(lk, open) {
  if (!lk) return;
  let s = boxState(lk); if (s.key === 'busy' && code.on) s = MINE;
  $('lk-loc').textContent = lk.location || ''; $('lk-hint').textContent = lk.location_hint || '';
  $('lk-pill').className = 'pill ' + s.c; $('lk-t').textContent = s.key === 'occupied' ? 'غرضك داخله' : s.t;
  setBox(bx, { off: !lk.online, door: open ? 'open' : 'closed', item: 1, keys: code.on, lcd: open ? ['TAKE YOUR ITEM', 'CLOSE THE DOOR'] : undefined });
}
$('show-code').addEventListener('click', async () => {
  const b = $('show-code'); busy(b, true); note($('open-msg'), '');
  const { data, error } = await supabase.rpc('request_pickup_code', { p_claim_id: claim.claim_id, p_token: claim.token });
  busy(b, false);
  if (error || !data) return note($('open-msg'), 'ما وصلنا لـ Supabase', 'تأكد من النت وحاول مرة ثانية.');
  if (data.error) { note($('open-msg'), ...(WHY[data.error] || ['ما قدرنا نطلع رمز', 'حاول مرة ثانية.'])); return shake($('open-msg')); }
  code.show(data.code, data.expires_at); b.hidden = true; $('open-h').textContent = 'هذا رمز الاستلام'; steps($('todo'), 1); poll();
});

// ---------- start ----------
(async function start() {
  if (!configured) { $('none-h').textContent = 'الموقع ما انربط للحين'; $('none-p').textContent = NOT_LINKED; return show('none'); }
  const mine = myClaims();
  if (!ref) {
    if (mine.length === 1) return follow(mine[0]);
    if (mine.length) { $('none-h').textContent = 'طلباتك'; $('none-p').hidden = true; $('mine').innerHTML = mine.map((c) => `<li><a href="claim.html?ref=${encodeURIComponent(c.ref)}"><span dir="ltr">${esc(c.ref)}</span><span>شوف الطلب</span></a></li>`).join(''); }
    return show('none');
  }
  const known = mine.find((c) => c.ref === ref);
  if (known) return follow(known);
  const { data } = await supabase.from('public_items').select('*');
  const it = (data || []).find((x) => x.ref === ref);
  if (!it) return show('gone');
  if (it.place === 'office') { $('office-ref').textContent = it.ref; return show('office'); }
  $('this').innerHTML = `<div class="item-art">${catIcon(it.category)}</div><div><h3>${esc(it.name)}</h3><p class="item-meta">انلقى في ${esc(it.found_location)}، ${ago(it.deposited_at)}</p></div>`;
  show('form');
})();
