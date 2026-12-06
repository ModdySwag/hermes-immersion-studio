// MODDYS finish system — the chip, the key, the default.
// Shared by the studio, the surfaces index and the front door.
//
// One storage key (`moddys-theme`) is the site's existing one. The site has
// eleven finishes; this product area designs two of them: paper and graphite.
// `black` (the site's default, #0B0C0E — the same family) aliases to graphite,
// and any other site finish maps to graphite here. A stored choice always wins;
// the landing default is graphite, on any OS.

const KEY = 'moddys-theme';
const FINISHES = ['paper', 'graphite'];

export function normaliseFinish(value) {
  return value === 'paper' ? 'paper' : 'graphite';
}

export function currentFinish() {
  try {
    return normaliseFinish(localStorage.getItem(KEY));
  } catch {
    return 'graphite';
  }
}

export function applyFinish(value, { persist = true } = {}) {
  const f = normaliseFinish(value);
  document.documentElement.setAttribute('data-finish', f);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', f === 'graphite' ? '#0B0C0E' : '#F2EEE3');
  if (persist) {
    try { localStorage.setItem(KEY, f); } catch {}
  }
  syncChip(f);
  return f;
}

function syncChip(f) {
  const root = document.getElementById('finish');
  if (!root) return;
  const name = root.querySelector('[data-finish-name]');
  if (name) name.textContent = f.toUpperCase();
  for (const b of root.querySelectorAll('[data-set]')) {
    b.setAttribute('aria-pressed', String(b.getAttribute('data-set') === f));
  }
}

/** Wire the mast chip. The pre-paint script in <head> has already painted the
 *  stored/default finish, so this only syncs the closed chip and the menu. */
export function initFinish() {
  const root = document.getElementById('finish');
  if (!root) return;
  syncChip(currentFinish());
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-set]');
    if (!b) return;
    applyFinish(b.getAttribute('data-set'));
    root.open = false;
    root.querySelector('summary')?.focus();
  });
  document.addEventListener('click', (e) => {
    if (root.open && !root.contains(e.target)) root.open = false;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && root.open) {
      root.open = false;
      root.querySelector('summary')?.focus();
    }
  });
}
