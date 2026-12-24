// Shared UI helpers: toast (aria-live), busy buttons, shake, copy, confetti, step enter, countdown ring, live validation.
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const CHECK = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const WARN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 7v6M12 17h.01"/></svg>';

const host = document.createElement('div');
host.className = 'toasts'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite');
document.body.appendChild(host);

export function toast(msg, { type = 'ok', ms } = {}) {
  while (host.children.length >= 3) host.firstChild.remove();
  const el = document.createElement('div');
  el.className = 'toast toast-' + type;
  el.innerHTML = (type === 'err' ? WARN : CHECK) + '<span></span>';
  el.lastChild.textContent = msg;
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 220); };
  el.addEventListener('click', close);
  host.appendChild(el);
  setTimeout(close, ms || (type === 'err' ? 5000 : 3600));
  return el;
}

export function busy(btn, on) {
  btn.disabled = on; btn.classList.toggle('is-busy', on);
  on ? btn.setAttribute('aria-busy', 'true') : btn.removeAttribute('aria-busy');
}

export function shake(el) {
  if (!el) return;
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  setTimeout(() => el.classList.remove('shake'), 600);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  try {
    const t = document.createElement('textarea');
    t.value = text; t.setAttribute('readonly', ''); t.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.appendChild(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  } catch { return false; }
}
export function bindCopy(btn, getText) {
  const label = btn.querySelector('span'), orig = label.textContent;
  btn.addEventListener('click', async () => {
    const ok = await copyText(getText());
    toast(ok ? 'تم نسخ الرمز' : 'ما قدرنا ننسخ. انسخ الرمز يدوياً.', { type: ok ? 'ok' : 'err', ms: 2200 });
    if (ok) { label.textContent = 'تم النسخ'; btn.classList.add('copied'); setTimeout(() => { label.textContent = orig; btn.classList.remove('copied'); }, 1800); }
  });
}

// Animated section change: fade/slide in, scroll to top, move focus to the heading.
export function enter(sec, { focus = true } = {}) {
  sec.classList.remove('step-in'); void sec.offsetWidth; sec.classList.add('step-in');
  const h = sec.querySelector('h1');
  if (focus && h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
  if (focus) window.scrollTo({ top: 0, behavior: reduce() ? 'auto' : 'smooth' });
}

// Soft confetti dots around an element (transform/opacity only, skipped for reduced motion).
export function celebrate(anchor) {
  if (reduce() || !anchor) return;
  const r = anchor.getBoundingClientRect();
  if (!r.width) return;
  const box = document.createElement('div');
  box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
  box.style.left = r.left + r.width / 2 + 'px'; box.style.top = r.top + r.height / 2 + 'px';
  const cols = ['var(--brand)', 'var(--lavender)', 'var(--glow-1)', 'var(--glow-2)', 'var(--glow-3)', 'var(--ok)'];
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + Math.random() * 0.4, d = 70 + Math.random() * 90, s = 6 + Math.random() * 6;
    const p = document.createElement('i');
    p.style.cssText = `--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d - 20}px;--c:${cols[i % cols.length]};--s:${s}px;--t:${(Math.random() * 120) | 0}ms`;
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 1800);
}

// Countdown ring: <div class="ring"><svg>..<circle class="ring-fg" pathLength="1">..</svg>...</div>
export function ring(el, left, total) {
  const fg = el.querySelector('.ring-fg');
  if (fg) fg.style.strokeDashoffset = String(1 - Math.max(0, Math.min(1, left / (total || 300))));
  el.classList.toggle('low', left <= 30);
}

// Inline validation: rules = {fieldId: () => 'message' | ''}; validates on blur, re-checks while typing once invalid.
export function liveValidate(rules, setErr) {
  for (const [id, check] of Object.entries(rules)) {
    const el = document.getElementById(id); if (!el) continue;
    el.addEventListener('blur', () => setErr(id, check()));
    el.addEventListener('input', () => { if (el.getAttribute('aria-invalid') === 'true') setErr(id, check()); });
  }
}

// Character counter: needs <span id="{id}-c" class="counter">.
export function counter(id) {
  const el = document.getElementById(id), c = document.getElementById(id + '-c'); if (!el || !c) return;
  const up = () => { c.textContent = `${el.value.length}/${el.maxLength}`; c.classList.toggle('warn', el.value.length >= el.maxLength * 0.9); };
  el.addEventListener('input', up); up();
  return up;
}
