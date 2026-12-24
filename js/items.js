// Items page: everything in the box or at the lost property office, search by name or place, filter by type.
import { supabase, configured, NOT_LINKED } from './supabase.js';
import { CATS } from './icons.js';
import { itemCard, esc } from './cards.js';

const ALL = 'الكل';
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let items = [], cat = CATS.includes(params.get('cat')) ? params.get('cat') : ALL;
$('q').value = params.get('q') || '';

// Search ignores hamza, taa marbuta, alef maqsura, tashkeel and "ال", so "بطاقه" finds "البطاقة".
const norm = (s) => s.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/(^|\s)ال(?=\S{2})/g, '$1').trim();

function filters() {
  $('filters').innerHTML = [ALL, ...CATS].map((c) => `<button type="button" class="chip" aria-pressed="${c === cat}" data-c="${c}">${c}</button>`).join('');
}
$('filters').addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (!b) return; cat = b.dataset.c; $('filters').querySelectorAll('.chip').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(); });
$('q').addEventListener('input', draw);
$('sf').addEventListener('submit', (e) => { e.preventDefault(); $('q').blur(); });

function state(t, p, extra = '') { $('state').innerHTML = `<div class="empty"><h3>${t}</h3><p>${p}</p>${extra}</div>`; }

function draw() {
  const words = norm($('q').value).split(/\s+/).filter(Boolean);
  const list = items.filter((i) => (cat === ALL || i.category === cat) && words.every((w) => norm(`${i.name} ${i.found_location} ${i.category}`).includes(w)));
  $('count').textContent = list.length ? (list.length === 1 ? 'غرض واحد' : list.length === 2 ? 'غرضين' : `${list.length} ${list.length <= 10 ? 'أغراض' : 'غرض'}`) : '';
  $('grid').innerHTML = list.map(itemCard).join('');
  $('state').innerHTML = '';
  if (list.length) return;
  if (!items.length) return state('ما فيه أغراض الحين', 'أول ما يوصل غرض للصندوق يطلع هنا. ارجع بعد شوي.', '<a class="btn btn-small" href="found.html">سلّم غرض لقيته</a>');
  const q = $('q').value.trim();
  state(q ? `ما لقينا «${esc(q)}»` : 'ما فيه شي من هالنوع', 'جرّب كلمة أقصر، أو شوف كل الأنواع. يمكن اللي لقاه كتب له اسم ثاني.', '<button class="btn btn-small" type="button" id="reset">شوف كل الأغراض</button>');
  $('reset').onclick = () => { $('q').value = ''; cat = ALL; filters(); draw(); };
}

async function load() {
  filters();
  if (!configured) return state('الموقع ما انربط للحين', NOT_LINKED);
  $('grid').innerHTML = '<li class="skel"></li>'.repeat(3);
  const { data, error } = await supabase.from('public_items').select('*').order('deposited_at', { ascending: false });
  if (error) { $('grid').innerHTML = ''; state('ما قدرنا نحمّل الأغراض', 'تأكد من النت.', '<button class="btn btn-small" id="retry" type="button">حاول مرة ثانية</button>'); $('retry').onclick = load; return; }
  items = data; draw();
}
load();
