// Items page: public_items grid, search by name, category filter, empty/error/loading states.
import { supabase, configured, photoUrl } from './supabase.js';
import { categoryPhoto } from './icons.js';

const CATS = ['الكل', 'إلكترونيات', 'بطاقات ومفاتيح', 'ملابس وشنط', 'كتب وأدوات', 'أخرى'];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EI = '<span class="empty-ic"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
const params = new URLSearchParams(location.search);
let items = [], cat = CATS.includes(params.get('cat')) ? params.get('cat') : 'الكل';
$('q').value = params.get('q') || '';

function filters() {
  $('filters').innerHTML = CATS.map((c) => `<button type="button" class="chip" aria-pressed="${c === cat}" data-c="${c}">${c}</button>`).join('');
}
$('filters').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) { cat = b.dataset.c; filters(); draw(); } });
$('q').addEventListener('input', draw);
$('sf').addEventListener('submit', (e) => e.preventDefault());

function draw() {
  const q = $('q').value.trim();
  const list = items.filter((i) => (cat === 'الكل' || i.category === cat) && (!q || i.name.includes(q)));
  $('count').textContent = `${list.length} غرض`;
  $('grid').innerHTML = list.map((i) => {
    const has = i.photo_path && !i.photo_path.startsWith('seed/');
    const art = has ? `<div class="card-img" role="img" aria-label="صورة الغرض مموّهة" style="background-image:url('${photoUrl(i.photo_path)}')"><i></i></div>`
      : `<div class="card-img" role="img" aria-label="${esc(i.category)}" style="background-image:url('${categoryPhoto(i.category)}')"></div>`;
    return `<article class="card">${art}<div class="card-b"><b>${esc(i.name)}</b><span>${esc(i.category)}</span><span>${esc(i.found_location)}</span><a class="claim-link" href="claim.html?ref=${encodeURIComponent(i.ref)}">هذا غرضي</a></div></article>`;
  }).join('');
  $('state').innerHTML = list.length ? '' : (items.length
    ? `<div class="empty-card">${EI}<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2M9 11h4"/></svg></span><p class="empty-t">ما لقينا شي بهالاسم</p><p>جرّب كلمة ثانية أو غيّر النوع.</p></div>`
    : `<div class="empty-card">${EI}<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 12h6"/></svg></span><p class="empty-t">الصندوق فاضي الحين</p><p>إذا لقيت شي، سلّمه وخلّ صاحبه يلقاه.</p><a class="btn btn-primary" href="found.html">سلّم غرض لقيته</a></div>`);
}

async function load() {
  filters();
  $('grid').innerHTML = '<div class="skel"></div>'.repeat(4);
  if (!configured) { $('grid').innerHTML = ''; $('state').innerHTML = '<p>الموقع غير مربوط بـ Supabase بعد.</p>'; return; }
  const { data, error } = await supabase.from('public_items').select('*').order('deposited_at', { ascending: false });
  if (error) { $('grid').innerHTML = ''; $('state').innerHTML = '<p>تعذّر تحميل الأغراض.</p><button class="btn btn-secondary" id="retry" type="button">حاول مرة ثانية</button>'; $('retry').onclick = load; return; }
  items = data; draw();
}
load();
