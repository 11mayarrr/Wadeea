// Home: reads public_items + locker_status from Supabase; falls back to mock data until js/supabase.js is configured.
import { supabase, configured, photoUrl } from './supabase.js';
import { categoryBg, categoryIcon } from './icons.js';

const steps = [
  { n: '01', t: 'صف الغرض', d: 'اسمه ونوعه ووين لقيته. التفاصيل الدقيقة تخليها لصاحبه يثبت فيها إنه له.' },
  { n: '02', t: 'خذ رمز الصندوق', d: 'يطلع لك رمز من 4 أرقام، يشتغل 5 دقايق.' },
  { n: '03', t: 'حطّه في الخانة', d: 'اكتب الرمز على الصندوق، حط الغرض، وسكّر الباب. خلاص.' }
];
const CATS = ['إلكترونيات', 'بطاقات ومفاتيح', 'ملابس وشنط', 'كتب وأدوات'];
const grads = [
  'radial-gradient(circle at 40% 35%,#8A8A90,#2E2E33 75%)', 'radial-gradient(circle at 40% 35%,#fff,#D4D0E0 70%)', 'var(--coral)',
  'radial-gradient(circle at 40% 35%,#A0A0A6,#3C3C42 75%)', 'radial-gradient(circle at 40% 35%,#E6DDFF,#8B6CF6 75%)',
  'radial-gradient(circle at 40% 35%,#5A6890,#1E2645 75%)', 'radial-gradient(circle at 40% 35%,#FFD9B8,#F2A066 75%)'
];
const sizes = [96, 120, 144, 168, 200, 160, 132, 104];
const mock = {
  items: ['شاحن لابتوب', 'سماعة بيضاء', 'مفتاح سيارة', 'بطاقة جامعية', 'مطارة ماء', 'جاكيت كحلي', 'نظارة شمسية', 'كتاب']
    .map((name, i) => ({ name, category: CATS[i % 4] })),
  locker: { id: 'WD-01', location: 'مبنى 3 · الدور الأرضي', location_hint: 'جنب مدخل المكتبة', online: true, busy: false }
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function load() {
  if (!configured) return mock;
  const [items, lockers] = await Promise.all([
    supabase.from('public_items').select('id,ref,name,category,photo_path,deposited_at').order('deposited_at', { ascending: false }).limit(60),
    supabase.from('locker_status').select('*').eq('id', 'WD-01').maybeSingle()
  ]);
  if (items.error || lockers.error) throw items.error || lockers.error;
  return { items: items.data, locker: lockers.data || mock.locker, real: true };
}

function render({ items, locker, real }) {
  $('steps').innerHTML = steps.map((s) => `<li><span class="numeral">${s.n}</span><div><h3>${s.t}</h3><p>${s.d}</p></div></li>`).join('');

  $('cats').innerHTML = CATS.map((t, i) => {
    const n = items.filter((x) => x.category === t).length;
    return `<a class="cat${i === 0 ? ' on' : ''}" href="items.html?cat=${encodeURIComponent(t)}"><span class="cat-n">0${i + 1}/</span><span class="cat-t">${t}</span><span class="cat-c">${n} غرض</span></a>`;
  }).join('');

  const recent = items.slice(0, 8);
  $('recent').innerHTML = recent.length
    ? recent.map((r, i) => {
        const hasPhoto = real && r.photo_path && !r.photo_path.startsWith('seed/');
        const bg = hasPhoto ? `url('${photoUrl(r.photo_path)}') center/cover, ${categoryBg(r.category)}` : categoryBg(r.category);
        return `<a href="items.html" class="bubble" aria-label="${esc(r.name)}" title="${esc(r.name)}" style="--s:${sizes[i % sizes.length]}px;background:${bg}">${hasPhoto ? '' : categoryIcon(r.category, Math.round(sizes[i % sizes.length] / 3))}</a>`;
      }).join('')
    : '<p class="empty">ما فيه أغراض الحين. كن أول من يسلّم غرض!</p>';
  $('see-all').textContent = `شوف الكل (${items.length})`;

  const line = recent.map((r) => esc(r.name)).slice(0, 7).join(' <i aria-hidden="true">●</i> ') || 'ما فيه أغراض بعد';
  $('ticker').innerHTML = `<span>${line} <i aria-hidden="true">●</i> </span><span aria-hidden="true">${line} <i>●</i> </span>`;

  $('lk-id').textContent = locker.id;
  $('lk-loc').textContent = locker.location || '';
  $('lk-hint').textContent = locker.location_hint || '';
  const state = !locker.online ? ['غير متصل', ''] : locker.busy ? ['مشغول الحين', 'pill-pending'] : ['متاح للتسليم', 'pill-ok live'];
  const pill = $('lk-status');
  pill.className = `pill ${state[1]}`;
  $('lk-status-t').textContent = state[0];
  $('locker').classList.toggle('offline', !locker.online);
}

load().then(render).catch((e) => {
  console.error(e);
  render(mock);
  $('recent').insertAdjacentHTML('afterend', '<p class="empty" role="alert">تعذّر تحميل البيانات، نعرض بيانات تجريبية.</p>');
});
