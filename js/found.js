// Found step 1: validate, compress photo (<=500KB), upload to item-photos, call create_item, keep {item_id, token} in sessionStorage.
import { supabase, configured } from './supabase.js';

const CATS = [['إلكترونيات', 'var(--brand)'], ['بطاقات ومفاتيح', 'var(--coral)'], ['ملابس وشنط', 'var(--ink)'], ['كتب وأدوات', 'var(--lavender)'], ['أخرى', 'var(--neutral)']];
const KEY = 'wadeea_item';
const $ = (id) => document.getElementById(id);
let cat = '', blob = null;

$('chips').innerHTML = CATS.map(([c, d]) => `<button type="button" class="chip" aria-pressed="false" data-c="${c}"><span class="dot" style="background:${d}"></span>${c}</button>`).join('');
$('chips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip'); if (!b) return;
  cat = b.dataset.c;
  document.querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  err('cat', '');
});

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

$('photo').addEventListener('change', async (e) => {
  const f = e.target.files[0]; blob = null; $('preview').hidden = true; err('photo', '');
  if (!f) return;
  if (!f.type.startsWith('image/')) return err('photo', 'اختر ملف صورة.');
  try {
    blob = await compress(f);
    if (!blob) return err('photo', 'الصورة كبيرة. جرّب صورة ثانية.');
    $('preview').src = URL.createObjectURL(blob); $('preview').hidden = false;
  } catch { err('photo', 'ما قدرنا نقرأ الصورة. جرّب ثانية.'); }
});

function showSaved(ref) {
  $('form').hidden = true; $('saved').hidden = false; $('ref').textContent = ref;
  $('stepn').textContent = '1';
}
try { const s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s) showSaved(s.ref); } catch {}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault(); err('form', '');
  const v = { name: $('name').value.trim(), desc: $('desc').value.trim(), loc: $('loc').value.trim() };
  let bad = null;
  const chk = (id, ok, msg) => { err(id, ok ? '' : msg); if (!ok && !bad) bad = id; };
  chk('name', v.name, 'اكتب اسم الغرض.');
  chk('cat', cat, 'اختر نوع الغرض.');
  chk('desc', v.desc, 'اكتب وصف مختصر.');
  chk('loc', v.loc, 'اكتب وين لقيته.');
  chk('photo', blob, 'أضف صورة للغرض.');
  if (bad) return ($(bad) || document.querySelector('.chip')).focus();
  if (!configured) return err('form', 'الموقع غير مربوط بـ Supabase بعد. عدّل js/supabase.js.');

  const btn = $('submit'); btn.disabled = true; $('submit-t').textContent = 'جاري الحفظ…';
  try {
    const path = `${crypto.randomUUID()}.jpg`;
    const up = await supabase.storage.from('item-photos').upload(path, blob, { contentType: 'image/jpeg' });
    if (up.error) throw up.error;
    const { data, error } = await supabase.rpc('create_item', { p_name: v.name, p_category: cat, p_description: v.desc, p_found_location: v.loc, p_photo_path: path });
    if (error) throw error;
    sessionStorage.setItem(KEY, JSON.stringify(data));
    showSaved(data.ref);
  } catch {
    err('form', 'ما انحفظ الغرض. تأكد من الاتصال وحاول مرة ثانية.');
    btn.disabled = false; $('submit-t').textContent = 'التالي: افتح الصندوق';
  }
});
