// Found steps 1-2: validate, compress photo (<=500KB), upload to item-photos, call create_item, keep {item_id, token} in sessionStorage.
import { supabase, configured } from './supabase.js';
import { toast, busy, shake, bindCopy, enter, celebrate, ring, liveValidate, counter } from './ui.js';

const CATS = [['إلكترونيات', 'var(--brand)'], ['بطاقات ومفاتيح', 'var(--coral)'], ['ملابس وشنط', 'var(--ink)'], ['كتب وأدوات', 'var(--lavender)'], ['أخرى', 'var(--neutral)']];
const KEY = 'wadeea_item', DKEY = 'wadeea_draft';
const $ = (id) => document.getElementById(id);
let cat = '', blob = null, blurBlob = null, prevUrl = '';

$('chips').innerHTML = CATS.map(([c, d]) => `<button type="button" class="chip" aria-pressed="false" data-c="${c}"><span class="dot" style="background:${d}"></span>${c}</button>`).join('');
$('chips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip'); if (!b) return;
  cat = b.dataset.c;
  document.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  err('cat', ''); saveDraft();
});

// ---------- Drafts (text only, never the photo) ----------
function saveDraft() { try { sessionStorage.setItem(DKEY, JSON.stringify({ name: $('name').value, desc: $('desc').value, loc: $('loc').value, cat })); } catch {} }
function clearDraft() { try { sessionStorage.removeItem(DKEY); } catch {} }
function pickCat(c) { cat = c; document.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.c === c))); }
try {
  const d = JSON.parse(sessionStorage.getItem(DKEY) || 'null');
  if (d && (d.name || d.desc || d.loc || d.cat) && !sessionStorage.getItem(KEY)) {
    $('name').value = d.name || ''; $('desc').value = d.desc || ''; $('loc').value = d.loc || ''; if (d.cat) pickCat(d.cat);
    toast('رجّعنا لك اللي كتبته. كمّل من وين وقفت.', { ms: 3000 });
  }
} catch {}
['name', 'desc', 'loc'].forEach((id) => $(id).addEventListener('input', saveDraft));
counter('name'); counter('desc');

const rules = {
  name: () => ($('name').value.trim().length >= 2 ? '' : 'اكتب اسم الغرض (حرفين على الأقل).'),
  desc: () => ($('desc').value.trim().length >= 5 ? '' : 'اكتب وصف مختصر (٥ حروف على الأقل).'),
  loc: () => ($('loc').value.trim().length >= 2 ? '' : 'اكتب وين لقيته.')
};
liveValidate(rules, err);

function err(id, msg) {
  const m = $(id + '-e'), f = $(id); m.hidden = !msg; m.textContent = msg;
  if (f && f.matches('input,textarea')) { f.toggleAttribute('aria-invalid', !!msg); if (msg) f.setAttribute('aria-invalid', 'true'); }
}

async function compress(file) {
  const bmp = await createImageBitmap(file);
  let scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), q = 0.85, out;
  for (let i = 0; i < 8; i++) {
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    out = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
    if (out.size <= 500 * 1024) return out;
    q > 0.5 ? (q -= 0.1) : (scale *= 0.8);
  }
  return out.size <= 500 * 1024 ? out : null;
}

// The public photo is a heavily blurred copy made in the browser, so the clear original never leaves the device.
async function blurred(file) {
  const bmp = await createImageBitmap(file);
  const k = 28 / Math.max(bmp.width, bmp.height);
  const s = document.createElement('canvas'); s.width = Math.max(1, Math.round(bmp.width * k)); s.height = Math.max(1, Math.round(bmp.height * k));
  s.getContext('2d').drawImage(bmp, 0, 0, s.width, s.height);
  const up = 480 / Math.max(s.width, s.height), c = document.createElement('canvas');
  c.width = Math.round(s.width * up); c.height = Math.round(s.height * up);
  const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
}

function clearPhoto() { blob = null; blurBlob = null; if (prevUrl) URL.revokeObjectURL(prevUrl); prevUrl = ''; $('preview-wrap').hidden = true; $('preview').removeAttribute('src'); }
$('photo-rm').addEventListener('click', () => { clearPhoto(); $('photo').value = ''; $('photo').focus(); toast('تم حذف الصورة.', { ms: 1800 }); });
$('photo').addEventListener('change', async (e) => {
  const f = e.target.files[0]; clearPhoto(); err('photo', '');
  if (!f) return;
  if (!f.type.startsWith('image/')) return err('photo', 'اختر ملف صورة.');
  try {
    blob = await compress(f);
    blurBlob = blob ? await blurred(f) : null;
    if (!blob) return err('photo', 'الصورة كبيرة. جرّب صورة ثانية.');
    prevUrl = URL.createObjectURL(blob); $('preview').src = prevUrl; $('preview-wrap').hidden = false;
  } catch { err('photo', 'ما قدرنا نقرأ الصورة. جرّب ثانية.'); }
});

// ---------- Step 2: open the locker ----------
const LID = 'WD-01';
let item = null, expiresAt = 0, total = 300, timers = [], codeShown = false, curCode = '';
const MSG = {
  busy: 'الصندوق مشغول الحين. جرّب بعد دقيقة.',
  offline: 'الصندوق غير متصل. جرّب بعد شوي، أو سلّم الغرض لمكتب شؤون الطلاب.',
  door_open: 'باب الصندوق مفتوح. سكّره وحاول مرة ثانية.',
  not_pending: 'هذا الغرض ما عاد ينتظر الإيداع.',
  not_found: 'ما لقينا الغرض. ابدأ من جديد.'
};
function setStep(n) {
  $('stepn').textContent = n;
  document.querySelectorAll('#stepper li').forEach((li, i) => {
    li.className = i + 1 < n ? 'done' : ''; li.toggleAttribute('aria-current', i + 1 === n); if (i + 1 === n) li.setAttribute('aria-current', 'step');
  });
}
function stopAll() { timers.forEach(clearInterval); timers = []; }
function showSaved(it, fresh) {
  item = it; $('form').hidden = true; $('open').hidden = false; setStep(2); startPolling();
  enter($('open'), { focus: fresh });
  if (fresh) toast('تم حفظ الوصف. باقي خطوة وحدة!');
}

async function pollLocker() {
  const { data } = await supabase.from('locker_status').select('*').eq('id', LID).maybeSingle();
  if (!data) return null;
  $('lk-id').textContent = data.id; $('lk-loc').textContent = data.location || ''; $('lk-hint').textContent = data.location_hint || '';
  const [t, c] = !data.online ? ['غير متصل', ''] : data.door_state !== 'closed' ? ['الباب مفتوح', 'pill-pending'] : data.busy ? ['مشغول الحين', 'pill-pending'] : ['متاح للتسليم', 'pill-ok live'];
  $('lk-st').textContent = t; $('lk-pill').className = 'pill ' + c;
  $('locker').classList.toggle('offline', !data.online);
  return data;
}

function drawCode(code) {
  $('code').innerHTML = [...code].map((d) => `<span class="code-digit">${d}</span>`).join('');
  $('code').setAttribute('aria-label', 'الرمز ' + [...code].join(' ')); curCode = code;
}
bindCopy($('copy-code'), () => curCode);
function tick() {
  const left = Math.max(0, Math.round((expiresAt - Date.now()) / 1000));
  $('timer').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  $('timer').classList.toggle('low', left <= 30); ring($('ring'), left, total);
  if (left === 0 && codeShown) expired();
}
function expired() {
  codeShown = false;
  $('code-box').hidden = true; $('open-msg').textContent = 'انتهت صلاحية الرمز.';
  $('show-t').textContent = 'اطلب رمز جديد'; $('show-code').hidden = false; $('show-code').disabled = false;
  toast('انتهت صلاحية الرمز. اطلب رمز جديد.', { type: 'err' });
}

let polling = false;
async function pollDeposit() {
  if (polling) return; polling = true;
  try { await pollDepositOnce(); } finally { polling = false; }
}
async function pollDepositOnce() {
  // sequential on purpose: reading the locker after the status keeps door_state at least as new as the status
  const { data: d } = await supabase.rpc('deposit_status', { p_item_id: item.item_id, p_token: item.token });
  const lk = await pollLocker();
  if (!d) return;
  if (d.error === 'not_found') { stopAll(); sessionStorage.removeItem(KEY); $('open-msg').textContent = 'ما لقينا الغرض. ابدأ من جديد.'; $('show-code').hidden = true; return; }
  if (d.error) return;
  if (d.status === 'available') return finish(d.ref);
  if (d.status === 'expired') { stopAll(); sessionStorage.removeItem(KEY); $('open-msg').textContent = 'انتهت صلاحية الطلب. ابدأ من جديد.'; $('show-code').hidden = true; return; }
  if (d.status === 'depositing') {
    $('show-code').hidden = true; $('code-box').hidden = false; codeShown = false; $('ring').hidden = true;
    $('live-st').textContent = lk && lk.door_state === 'closed' ? 'نوثّق الإيداع…' : 'الصندوق مفتوح. حط الغرض وسكّر الباب.';
  } else if (codeShown) {
    $('live-st').textContent = 'بانتظار الرمز';
  }
}
function startPolling() {
  stopAll(); pollLocker(); pollDeposit();
  timers.push(setInterval(pollDeposit, 2000), setInterval(tick, 1000));
}
function finish(ref) {
  if (!$('done').hidden) return;
  stopAll(); sessionStorage.removeItem(KEY);
  $('open').hidden = true; $('done').hidden = false; $('ref').textContent = ref; setStep(3);
  document.querySelectorAll('#stepper li').forEach((li) => li.classList.add('done'));
  enter($('done')); toast('تم الإيداع. الله يجزاك خير!'); celebrate(document.querySelector('#done .ok-badge'));
}

$('show-code').addEventListener('click', async () => {
  const btn = $('show-code'); busy(btn, true); $('open-msg').textContent = '';
  const { data, error } = await supabase.rpc('request_deposit_code', { p_item_id: item.item_id, p_token: item.token });
  if (error) { busy(btn, false); $('open-msg').textContent = 'تعذّر الاتصال. حاول مرة ثانية.'; toast('تعذّر الاتصال. حاول مرة ثانية.', { type: 'err' }); return; }
  if (data.error) { busy(btn, false); $('open-msg').textContent = MSG[data.error] || 'صار خطأ. حاول مرة ثانية.'; toast(MSG[data.error] || 'صار خطأ. حاول مرة ثانية.', { type: 'err' }); return; }
  busy(btn, false);
  drawCode(data.code); expiresAt = new Date(data.expires_at).getTime(); total = Math.max(1, Math.round((expiresAt - Date.now()) / 1000)); codeShown = true;
  $('ring').hidden = false; $('live-st').textContent = 'بانتظار الرمز';
  $('code-box').hidden = false; btn.hidden = true; tick(); toast('هذا رمزك. اكتبه على الصندوق.', { ms: 2600 });
});

try { const s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s && configured) showSaved(s, false); } catch {}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault(); err('form', '');
  const v = { name: $('name').value.trim(), desc: $('desc').value.trim(), loc: $('loc').value.trim() };
  let bad = null;
  const chk = (id, msg) => { err(id, msg); if (msg) { shake($(id + '-e').parentElement); if (!bad) bad = id; } };
  chk('name', rules.name());
  chk('cat', cat ? '' : 'اختر نوع الغرض.');
  chk('desc', rules.desc());
  chk('loc', rules.loc());
  chk('photo', blob ? '' : 'أضف صورة للغرض.');
  if (bad) { toast('فيه حقول تحتاج تعبئة.', { type: 'err', ms: 2800 }); return ($(bad) || document.querySelector('.chip')).focus(); }
  if (!configured) return err('form', 'الموقع غير مربوط بـ Supabase بعد. عدّل js/supabase.js.');

  const btn = $('submit'); busy(btn, true); $('submit-t').textContent = 'جاري الحفظ…';
  try {
    const path = `${crypto.randomUUID()}.jpg`;
    const up = await supabase.storage.from('item-photos').upload(path, blurBlob || blob, { contentType: 'image/jpeg' });
    if (up.error) throw up.error;
    const { data, error } = await supabase.rpc('create_item', { p_name: v.name, p_category: cat, p_description: v.desc, p_found_location: v.loc, p_photo_path: path });
    if (error) throw error;
    sessionStorage.setItem(KEY, JSON.stringify(data));
    clearDraft(); showSaved(data, true); busy(btn, false);
  } catch {
    err('form', 'ما انحفظ الغرض. تأكد من الاتصال وحاول مرة ثانية.');
    busy(btn, false); $('submit-t').textContent = 'التالي: افتح الصندوق'; shake($('form-e')); toast('ما انحفظ الغرض. حاول مرة ثانية.', { type: 'err' });
  }
});
