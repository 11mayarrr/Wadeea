// Finder: describe the item -> get a code at the box -> the page follows the real box until the item is saved.
import { supabase, configured, readBox, NOT_LINKED } from './supabase.js';
import { toast, busy, shake, enter, celebrate, liveValidate, counter } from './ui.js';
import { mountBox, setBox, boxState, MINE } from './box.js';
import { codeBox, steps, note } from './code.js';
import { savedDeposit, saveDeposit } from './mine.js';
import { CATS } from './icons.js';

const DRAFT = 'wadeea_draft';
const $ = (id) => document.getElementById(id);
let cat = '', photo = null, prevUrl = '';

// ---------- the form ----------
$('chips').innerHTML = CATS.map((c) => `<button type="button" class="chip" aria-pressed="false" data-c="${c}">${c}</button>`).join('');
const pickCat = (c) => { cat = c; document.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.c === c))); };
$('chips').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) { pickCat(b.dataset.c); err('cat', ''); saveDraft(); } });

function saveDraft() { try { sessionStorage.setItem(DRAFT, JSON.stringify({ name: $('name').value, desc: $('desc').value, loc: $('loc').value, cat })); } catch {} }
try {
  const d = JSON.parse(sessionStorage.getItem(DRAFT) || 'null');
  if (d) { $('name').value = d.name || ''; $('desc').value = d.desc || ''; $('loc').value = d.loc || ''; if (d.cat) pickCat(d.cat); }
} catch {}
['name', 'desc', 'loc'].forEach((id) => $(id).addEventListener('input', saveDraft));
counter('desc');

const rules = {
  name: () => ($('name').value.trim().length >= 2 ? '' : 'اكتب اسم الغرض.'),
  loc: () => ($('loc').value.trim().length >= 2 ? '' : 'اكتب وين لقيته.'),
  desc: () => ($('desc').value.trim().length >= 5 ? '' : 'اكتب تفصيل واحد على الأقل يعرفه صاحبه.')
};
function err(id, msg) {
  const m = $(id + '-e'), f = $(id); m.hidden = !msg; m.textContent = msg;
  if (f && f.matches('input,textarea')) msg ? f.setAttribute('aria-invalid', 'true') : f.removeAttribute('aria-invalid');
}
liveValidate(rules, err);

// The photo is blurred here, in the browser. The clear one never leaves the phone.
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
function clearPhoto() { photo = null; if (prevUrl) URL.revokeObjectURL(prevUrl); prevUrl = ''; $('preview-wrap').hidden = true; $('shoot').hidden = false; $('preview').removeAttribute('src'); }
$('photo-rm').addEventListener('click', () => { clearPhoto(); $('photo').value = ''; $('photo').focus(); });
$('photo').addEventListener('change', async (e) => {
  const f = e.target.files[0]; clearPhoto(); err('photo', '');
  if (!f) return;
  try {
    photo = await blurred(f);
    if (!photo) throw 0;
    prevUrl = URL.createObjectURL(photo); $('preview').src = prevUrl; $('preview-wrap').hidden = false; $('shoot').hidden = true;
  } catch { err('photo', 'ما قدرنا نقرأ الصورة. جرّب صورة ثانية.'); }
});

$('form').addEventListener('submit', async (e) => {
  e.preventDefault(); err('form', '');
  let bad = null;
  const check = (id, msg) => { err(id, msg); if (msg) { shake($(id + '-e').parentElement); bad = bad || id; } };
  check('photo', photo ? '' : 'أضف صورة للغرض.');
  check('name', rules.name()); check('cat', cat ? '' : 'اختر نوع الغرض.'); check('loc', rules.loc()); check('desc', rules.desc());
  if (bad) { const f = bad === 'cat' ? document.querySelector('.chip') : $(bad); f.focus(); (bad === 'photo' ? $('shoot') : f).scrollIntoView({ block: 'center' }); return; }
  if (!configured) return err('form', NOT_LINKED);

  busy($('submit'), true); $('submit-t').textContent = 'نحفظ الغرض';
  try {
    const path = `${crypto.randomUUID()}.jpg`;
    const up = await supabase.storage.from('item-photos').upload(path, photo, { contentType: 'image/jpeg' });
    if (up.error) throw up.error;
    const { data, error } = await supabase.rpc('create_item', { p_name: $('name').value.trim(), p_category: cat, p_description: $('desc').value.trim(), p_found_location: $('loc').value.trim(), p_photo_path: path });
    if (error) throw error;
    saveDeposit(data); try { sessionStorage.removeItem(DRAFT); } catch {}
    goToBox(data, true);
  } catch (x) {
    err('form', /rate_limited/.test(x?.message) ? 'فيه ضغط على الموقع الحين. جرّب بعد 10 دقايق.' : 'ما انحفظ الغرض. تأكد من النت وحاول مرة ثانية.'); shake($('form-e'));
  } finally { busy($('submit'), false); $('submit-t').textContent = 'احفظ وخذني للصندوق'; }
});

// ---------- at the box ----------
const WHY = {
  offline: ['الصندوق غير متصل الحين', 'جرّب بعد شوي. وصفك محفوظ 24 ساعة، أو سلّم الغرض لمكتب المفقودات.'],
  occupied: ['الصندوق فيه غرض ثاني', 'يفضى أول ما يستلمه صاحبه. وصفك محفوظ 24 ساعة، أو سلّم الغرض لمكتب المفقودات.'],
  busy: ['فيه أحد يستخدم الصندوق', 'انتظر دقيقة وجرّب.'],
  door_open: ['باب الصندوق مفتوح', 'سكّره وجرّب مرة ثانية.']
};
const bx = mountBox($('bx'));
let item = null, timers = [], wasOpen = false, savingSince = 0, checking = false;
const code = codeBox(() => { keepCode(null); note($('open-msg'), 'انتهى وقت الرمز', 'خذ رمز جديد.'); ask('خذ رمز جديد'); steps($('todo'), 0); });
const keepCode = (c) => { item = { ...item, code: c }; saveDeposit(item); };
const ask = (t) => { $('show-code').textContent = t || 'أنا عند الصندوق، عطني الرمز'; $('show-code').hidden = false; };
const stop = () => { timers.forEach(clearInterval); timers = []; };

function pill(d) { let s = boxState(d); if (s.key === 'busy' && code.on) s = MINE; $('lk-pill').className = 'pill ' + s.c; $('lk-t').textContent = s.t; return s; }

function goToBox(it, fresh) {
  item = it; $('form').hidden = true; $('open').hidden = false; steps($('todo'), 0);
  enter($('open'), { focus: fresh });
  if (it.code && code.show(it.code.code, it.code.expires_at)) { $('show-code').hidden = true; steps($('todo'), 1); }
  stop(); poll(); timers = [setInterval(poll, 2000)];
}

async function poll() {
  if (checking) return; checking = true;
  try {
    // the status first, then the box: the box reading is always at least as new as the status
    const { data: d } = await supabase.rpc('deposit_status', { p_item_id: item.item_id, p_token: item.token });
    const lk = await readBox();
    if (!d || !lk) return;
    const s = pill(lk), mine = d.status === 'depositing', open = lk.door_state !== 'closed';
    $('lk-loc').textContent = lk.location || ''; $('lk-hint').textContent = lk.location_hint || '';
    if (d.error === 'not_found' || d.status === 'expired') { stop(); saveDeposit(null); code.hide(); $('show-code').hidden = true; return note($('open-msg'), 'انتهى وقت هذا الوصف', 'اضغط «ابدأ بغرض ثاني» وعبّه من جديد.'); }
    if (d.status === 'available' || d.status === 'moved' || d.status === 'returned') return finish(d.ref);
    if (mine) {
      $('show-code').hidden = true; code.hide(); note($('open-msg'), '');
      $('cancel').hidden = true;
      if (open) { wasOpen = true; savingSince = 0; $('open-h').textContent = 'حط الغرض وسكّر الباب'; steps($('todo'), 2); setBox(bx, { door: 'open', lcd: ['PUT THE ITEM IN', 'CLOSE THE DOOR'] }); }
      else {
        savingSince = savingSince || Date.now(); $('open-h').textContent = 'نصوّر الغرض ونحفظه'; steps($('todo'), 3); setBox(bx, { item: 1, cam: 1, lcd: ['THANK YOU!', 'SAVING PHOTO'] });
        if (Date.now() - savingSince > 45000) note($('open-msg'), 'الصورة تأخرت، وغرضك محفوظ', 'تقدر تمشي. بينزل في الأغراض لحاله خلال 10 دقايق.');
      }
      return;
    }
    if (wasOpen) { // the door closed and the sensor saw nothing inside
      wasOpen = false; keepCode(null); $('open-h').textContent = 'الصندوق تسكّر وهو فاضي'; $('cancel').hidden = false; steps($('todo'), 0);
      note($('open-msg'), 'ما حسّ الصندوق بغرض داخله', 'خذ رمز جديد، وحط الغرض في النص.'); ask('خذ رمز جديد');
    }
    setBox(bx, { off: s.key === 'offline', door: open ? 'open' : 'closed', item: lk.occupied, keys: code.on, lcd: code.on ? ['WADEEA', 'ENTER CODE'] : undefined });
  } finally { checking = false; }
}

$('show-code').addEventListener('click', async () => {
  const b = $('show-code'); busy(b, true); note($('open-msg'), '');
  const { data, error } = await supabase.rpc('request_deposit_code', { p_item_id: item.item_id, p_token: item.token });
  busy(b, false);
  if (error || !data) return note($('open-msg'), 'ما وصلنا لـ Supabase', 'تأكد من النت وحاول مرة ثانية.');
  if (data.error) { const w = WHY[data.error] || ['ما قدرنا نطلع رمز', 'حاول مرة ثانية.']; note($('open-msg'), ...w); return shake($('open-msg')); }
  keepCode(data); code.show(data.code, data.expires_at); b.hidden = true; $('open-h').textContent = 'هذا رمزك'; steps($('todo'), 1); poll();
});
$('cancel').addEventListener('click', () => { stop(); saveDeposit(null); location.href = 'found.html'; });

function finish(ref) {
  if (!$('done').hidden) return;
  stop(); saveDeposit(null); $('open').hidden = true; $('done').hidden = false; $('ref').textContent = ref;
  enter($('done')); celebrate($('ref').parentElement);
}

// ---------- start ----------
const saved = savedDeposit();
if (saved && configured) goToBox(saved, false);
else if (configured) readBox().then((d) => {
  const w = WHY[boxState(d).key];
  if (w && boxState(d).key !== 'busy' && boxState(d).key !== 'door_open') { $('box-note').hidden = false; $('box-note-t').textContent = w[0]; $('box-note-p').textContent = 'اكتب الوصف الحين وارجع بعدين، يبقى محفوظ 24 ساعة. أو سلّم الغرض لمكتب المفقودات.'; }
}).catch(() => {});
else { $('box-note').hidden = false; $('box-note-t').textContent = 'الموقع ما انربط للحين'; $('box-note-p').textContent = NOT_LINKED; }
