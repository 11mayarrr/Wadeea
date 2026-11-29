// Mock data for Phase 2. Phase 3 replaces this with Supabase (public_items + locker_status).
const steps = [
  { n: '01', t: 'صف الغرض', d: 'اسمه ونوعه ووين لقيته. التفاصيل الدقيقة تخليها لصاحبه يثبت فيها إنه له.' },
  { n: '02', t: 'خذ رمز الصندوق', d: 'يطلع لك رمز من 4 أرقام، يشتغل 5 دقايق.' },
  { n: '03', t: 'حطّه في الخانة', d: 'اكتب الرمز على الصندوق، حط الغرض، وسكّر الباب. خلاص.' }
];
const cats = [
  { n: '01', t: 'إلكترونيات', count: 64 }, { n: '02', t: 'بطاقات ومفاتيح', count: 91 },
  { n: '03', t: 'ملابس وشنط', count: 47 }, { n: '04', t: 'كتب وأدوات', count: 36 }
];
const recent = [
  { label: 'شاحن لابتوب', size: 96, bg: 'radial-gradient(circle at 40% 35%,#8A8A90,#2E2E33 75%)' },
  { label: 'سماعة بيضاء', size: 120, bg: 'radial-gradient(circle at 40% 35%,#fff,#D4D0E0 70%)' },
  { label: 'مفتاح سيارة', size: 144, bg: 'var(--coral)' },
  { label: 'بطاقة جامعية', size: 168, bg: 'radial-gradient(circle at 40% 35%,#A0A0A6,#3C3C42 75%)' },
  { label: 'مطارة ماء', size: 200, bg: 'radial-gradient(circle at 40% 35%,#E6DDFF,#8B6CF6 75%)' },
  { label: 'جاكيت كحلي', size: 160, bg: 'radial-gradient(circle at 40% 35%,#5A6890,#1E2645 75%)' },
  { label: 'نظارة شمسية', size: 132, bg: 'radial-gradient(circle at 40% 35%,#FFD9B8,#F2A066 75%)' },
  { label: 'كتاب', size: 104, bg: 'radial-gradient(circle at 40% 35%,#DCD3FF,#A88BFA 75%)' }
];
const locker = { status: 'متاح للتسليم', free: '4 خانات فاضية من 6' };

const $ = (id) => document.getElementById(id);
$('steps').innerHTML = steps.map(s => `<li><span class="numeral">${s.n}</span><div><h3>${s.t}</h3><p>${s.d}</p></div></li>`).join('');
$('cats').innerHTML = cats.map((c, i) => `<a class="cat${i === 0 ? ' on' : ''}" href="items.html?cat=${encodeURIComponent(c.t)}"><span class="cat-n">${c.n}/</span><span class="cat-t">${c.t}</span><span class="cat-c">${c.count} غرض</span></a>`).join('');
$('recent').innerHTML = recent.map(r => `<a href="items.html" class="bubble" aria-label="${r.label}" title="${r.label}" style="--s:${r.size}px;background:${r.bg}"></a>`).join('');
const names = recent.map(r => r.label).slice(0, 7);
const line = names.join(' <i aria-hidden="true">●</i> ');
$('ticker').innerHTML = `<span>${line} <i aria-hidden="true">●</i> </span><span aria-hidden="true">${line} <i>●</i> </span>`;
$('lk-free').textContent = locker.free;
