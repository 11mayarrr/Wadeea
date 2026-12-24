// One item card, used on the home page and the items page.
import { photoUrl, isRealPhoto } from './supabase.js';
import { catIcon } from './icons.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const count = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`);
export function ago(iso) {
  const m = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (!(m >= 1)) return 'الحين';
  if (m < 60) return 'قبل ' + count(m, 'دقيقة', 'دقيقتين', 'دقايق', 'دقيقة');
  const h = Math.floor(m / 60);
  if (h < 24) return 'قبل ' + count(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
  const d = Math.floor(h / 24);
  return d === 1 ? 'أمس' : 'قبل ' + count(d, 'يوم', 'يومين', 'أيام', 'يوم');
}

export function itemCard(i) {
  const art = isRealPhoto(i.photo_path)
    ? `<div class="item-art" role="img" aria-label="صورة الغرض مموّهة" style="background-image:url('${photoUrl(i.photo_path)}')"></div>`
    : `<div class="item-art">${catIcon(i.category)}</div>`;
  const office = i.place === 'office';
  return `<li class="item">${art}<h3>${esc(i.name)}</h3>
    <p class="item-meta">انلقى في ${esc(i.found_location)}، ${ago(i.deposited_at)}</p>
    <div class="item-foot"><span class="pill ${office ? '' : 'pill-brand'}">${office ? 'في مكتب المفقودات' : 'في الصندوق'}</span><a class="btn btn-small" href="claim.html?ref=${encodeURIComponent(i.ref)}" aria-label="هذا غرضي: ${esc(i.name)}">هذا غرضي</a></div></li>`;
}
