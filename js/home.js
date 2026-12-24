// Home: the live box, the latest items, and a reminder for an unfinished deposit or a claim.
import { supabase, configured, readBox, NOT_LINKED } from './supabase.js';
import { mountBox, setBox, boxState, fromStatus } from './box.js';
import { itemCard } from './cards.js';
import { myClaims, savedDeposit } from './mine.js';

const $ = (id) => document.getElementById(id);
const bx = mountBox($('bx'));

async function box() {
  let d = null;
  try { d = await readBox(); } catch {}
  const s = boxState(d);
  setBox(bx, fromStatus(d));
  $('lk-pill').className = 'pill ' + s.c; $('lk-t').textContent = s.t;
  $('lk-loc').textContent = d ? [d.location, d.location_hint].filter(Boolean).join('، ') : configured ? '' : NOT_LINKED;
}

async function recent() {
  const empty = (t, p, btn = '') => { $('recent').innerHTML = ''; $('recent-empty').innerHTML = `<div class="empty"><h3>${t}</h3><p>${p}</p>${btn}</div>`; };
  if (!configured) return empty('الموقع ما انربط للحين', NOT_LINKED);
  const { data, error } = await supabase.from('public_items').select('*').order('deposited_at', { ascending: false }).limit(3);
  if (error) return empty('ما قدرنا نحمّل الأغراض', 'تأكد من النت، وحدّث الصفحة.');
  if (!data.length) return empty('ما فيه أغراض الحين', 'أول ما يوصل غرض للصندوق يطلع هنا.', '<a class="btn btn-small" href="found.html">سلّم غرض لقيته</a>');
  $('recent').innerHTML = data.slice(0, 3).map(itemCard).join('');
}

function resume() {
  const dep = savedDeposit(), claims = myClaims();
  if (!dep && !claims.length) return;
  $('resume').hidden = false;
  $('resume').href = dep ? 'found.html' : 'claim.html';
  $('resume').innerHTML = dep ? '<b>باقي تحط الغرض في الصندوق</b><span>كمّل</span>' : `<b>${claims.length > 1 ? 'عندك طلبات استلام' : 'عندك طلب استلام'}</b><span>شوف وين وصل</span>`;
}

resume(); box(); recent();
if (configured) setInterval(() => { if (!document.hidden) box(); }, 5000);
