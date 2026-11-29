// Items page: public_items grid, search by name, category filter, empty/error/loading states.
import { supabase, configured, photoUrl } from './supabase.js';
import { categoryBg, categoryIcon } from './icons.js';

const CATS = ['الكل', 'إلكترونيات', 'بطاقات ومفاتيح', 'ملابس وشنط', 'كتب وأدوات', 'أخرى'];
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
      : `<div class="card-img card-ic" role="img" aria-label="${esc(i.category)}" style="background:${categoryBg(i.category)}">${categoryIcon(i.category, 56)}</div>`;
    return `<article class="card">${art}<div class="card-b"><b>${esc(i.name)}</b><span>${esc(i.category)}</span><span>${esc(i.found_location)}</span><a class="claim-link" href="claim.html?ref=${encodeURIComponent(i.ref)}">هذا غرضي</a></div></article>`;
  }).join('');
  $('state').innerHTML = list.length ? '' : (items.length
    ? '<p>ما لقينا غرض يطابق بحثك.</p>'
    : '<p>ما فيه أغراض الحين.</p><a class="btn btn-primary" href="found.html">سلّم غرض لقيته</a>');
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
