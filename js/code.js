// The 4-digit code with its countdown, plus the numbered steps. Shared by the finder, owner and admin pages.
const $ = (id) => document.getElementById(id);

export function codeBox(onExpire) {
  let timer = null, until = 0, total = 300;
  const box = $('code-box');
  const tick = () => {
    const left = Math.max(0, Math.round((until - Date.now()) / 1000));
    $('left-t').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    $('left-bar').style.width = `${Math.min(100, (left / total) * 100)}%`;
    box.classList.toggle('low', left <= 30);
    if (left === 0) { api.hide(); onExpire(); }
  };
  const api = {
    get on() { return !box.hidden; },
    show(code, expiresAt) {
      until = new Date(expiresAt).getTime(); total = 300;
      if (until <= Date.now()) return false;
      $('code').innerHTML = [...code].map((d) => `<span>${d}</span>`).join('');
      $('code').setAttribute('aria-label', 'الرمز ' + [...code].join(' '));
      box.hidden = false; clearInterval(timer); timer = setInterval(tick, 1000); tick();
      return true;
    },
    hide() { box.hidden = true; clearInterval(timer); }
  };
  return api;
}

// n = the step happening now (1-based); 0 = nothing started; more than the number of steps = all done
export function steps(list, n) {
  [...list.children].forEach((li, i) => {
    li.className = i + 1 < n ? 'done' : '';
    i + 1 === n ? li.setAttribute('aria-current', 'step') : li.removeAttribute('aria-current');
  });
}

export function note(el, title, text = '') {
  el.hidden = !title; el.querySelector('b').textContent = title || ''; el.querySelector('p').textContent = text; el.querySelector('p').hidden = !text;
}
