// The box drawing. One SVG, driven by the real box: door, screen, keypad and "online" all come from locker_status.
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const SVG = `<svg class="bx" viewBox="0 0 320 400" role="img" aria-label="صندوق وديعة">
  <ellipse cx="160" cy="386" rx="132" ry="8" fill="#E7E2F3"/>
  <rect x="20" y="10" width="280" height="374" rx="28" fill="#20115E"/>
  <circle class="led" cx="50" cy="36" r="5"/><text x="276" y="42" text-anchor="end" direction="ltr" fill="#DDD3FA" style="font:600 15px var(--font-mono)">WD-01</text>
  <rect class="lcd" x="44" y="56" width="232" height="66" rx="10"/>
  <text class="lcd-t" x="160" y="84" text-anchor="middle" direction="ltr"></text><text class="lcd-t" x="160" y="108" text-anchor="middle" direction="ltr"></text>
  ${KEYS.map((k, i) => { const x = 44 + (i % 3) * 32, y = 142 + ((i / 3) | 0) * 32; return `<rect class="key" x="${x}" y="${y}" width="26" height="26" rx="7"/><text class="key-t" x="${x + 13}" y="${y + 18.5}" text-anchor="middle">${k}</text>`; }).join('')}
  <text x="89" y="330" text-anchor="middle" fill="#fff" style="font:900 30px var(--font-display)">وديعة</text>
  <rect x="152" y="142" width="124" height="216" rx="10" fill="#0F0736"/>
  <path class="beam" d="M214 156L160 350h108z" fill="#fff"/><circle cx="214" cy="154" r="5" fill="#9483CD"/>
  <g class="inside"><rect x="172" y="288" width="72" height="58" rx="8" fill="#fff"/><path d="M208 288v22" stroke="#9483CD" stroke-width="12"/><path d="M182 334h20" stroke="#9483CD" stroke-width="4" stroke-linecap="round"/></g>
  <g class="leaf"><rect x="152" y="142" width="124" height="216" rx="10" fill="#3A2A8C" stroke="#9483CD" stroke-width="1.5"/><rect x="163" y="230" width="7" height="42" rx="3.5" fill="#DDD3FA"/></g>
</svg>`;

export function mountBox(host) { host.innerHTML = SVG; return host.firstElementChild; }

// s: { door:'open'|'closed', item, keys, cam, off, lcd:[line1, line2] }
export function setBox(svg, s) {
  svg.dataset.door = s.door || 'closed';
  for (const k of ['item', 'keys', 'cam', 'off']) svg.dataset[k] = s[k] ? '1' : '0';
  const t = svg.querySelectorAll('.lcd-t'), l = s.off ? ['', ''] : s.lcd || ['WADEEA', 'ENTER CODE'];
  t[0].textContent = l[0]; t[1].textContent = l[1] || '';
}

// What locker_status means for people. can = a finder can use the box right now.
export function boxState(d) {
  if (!d || !d.online) return { key: 'offline', t: 'غير متصل', c: '', say: 'الصندوق غير متصل الحين. جرّب بعد شوي.' };
  if (d.door_state !== 'closed') return { key: 'door_open', t: 'الباب مفتوح', c: 'pill-pending', say: 'فيه أحد يستخدم الصندوق الحين.' };
  if (d.busy) return { key: 'busy', t: 'فيه أحد يستخدمه', c: 'pill-pending', say: 'فيه أحد طلب رمز. يفضى خلال دقايق.' };
  if (d.occupied) return { key: 'occupied', t: 'فيه غرض', c: 'pill-brand', say: 'فيه غرض ينتظر صاحبه.' };
  return { key: 'free', can: true, t: 'فاضي وجاهز', c: 'pill-ok live', say: 'جاهز يستقبل غرض.' };
}
export const MINE = { key: 'mine', t: 'ينتظر رمزك', c: 'pill-ok live' }; // the open code is this person's own
export const fromStatus = (d) => ({ door: d && d.online && d.door_state !== 'closed' ? 'open' : 'closed', item: d && d.occupied, off: !d || !d.online, lcd: d && d.door_state !== 'closed' ? ['DOOR IS OPEN', 'CLOSE THE DOOR'] : ['WADEEA', 'ENTER CODE'] });
