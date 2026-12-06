/**
 * hud — the opt-in viewer bar for a built page.
 *
 * Three jobs only: pause the motion, name what is on screen, and say when the
 * system asked for reduced motion. It is deliberately not the studio inspector:
 * no sliders, no look switching, no sound (the ambience chip owns its own Sound
 * pill, and two controls for one bus is the redundancy this kit avoids).
 *
 * Built pages mount it only when the build sets `hud: true`; a page without the
 * option is byte-identical to before. Tokens come from the page (:root --type,
 * --muted, --fx-accent, --fx-surface), never from literal palette values.
 */
export function createHud({ engine, effects = [], host = document.body } = {}) {
  if (!engine) throw new Error('createHud needs the engine');
  const names = effects.map((e) => (typeof e === 'string' ? e : e && e.name)).filter(Boolean);
  const shown = names.length > 3 ? `${names.slice(0, 3).join(' · ')} +${names.length - 3}` : names.join(' · ');

  const style = document.createElement('style');
  style.id = 'fxhud-css';
  style.textContent = `
  .fxhud{position:fixed;right:16px;bottom:16px;z-index:8;font:10px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.12em;text-transform:uppercase;color:var(--type,#112b2b)}
  .fxhud summary{display:inline-flex;align-items:center;gap:8px;min-height:32px;padding:0 12px;background:rgba(217,215,207,.9);background:color-mix(in srgb,var(--fx-surface,#d9d7cf) 88%,transparent);border:1px solid color-mix(in srgb,var(--type,#112b2b) 24%,transparent);border-radius:999px;cursor:pointer;list-style:none;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
  .fxhud summary::-webkit-details-marker{display:none}
  .fxhud summary:hover,.fxhud summary:focus-visible{border-color:var(--fx-accent,#ffdb9e);outline:none}
  .fxhud[open] summary{border-color:var(--fx-accent,#ffdb9e)}
  .fxhud-dot{width:5px;height:5px;background:var(--fx-accent,#ffdb9e)}
  .fxhud-panel{position:absolute;right:0;bottom:40px;width:216px;padding:12px 14px 13px;background:rgba(217,215,207,.94);background:color-mix(in srgb,var(--fx-surface,#d9d7cf) 92%,transparent);border:1px solid color-mix(in srgb,var(--type,#112b2b) 24%,transparent);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
  .fxhud-kicker{margin:0 0 6px;color:var(--muted,#4a5c5a);font-size:9px}
  .fxhud-stack{margin:0 0 12px;text-transform:none;letter-spacing:.02em;font-size:11px;line-height:1.45}
  .fxhud-btn{display:block;width:100%;min-height:32px;padding:0 10px;background:transparent;border:1px solid color-mix(in srgb,var(--type,#112b2b) 24%,transparent);color:inherit;font:inherit;letter-spacing:.1em;text-transform:uppercase;text-align:left;cursor:pointer}
  .fxhud-btn:hover,.fxhud-btn:focus-visible{border-color:var(--fx-accent,#ffdb9e);outline:none}
  .fxhud-btn[aria-pressed="true"]{border-color:var(--fx-accent,#ffdb9e)}
  .fxhud-note{margin:10px 0 0;color:var(--muted,#4a5c5a);text-transform:none;letter-spacing:.02em;font-size:10px;line-height:1.45}
  @media (max-width:640px){.fxhud{right:12px;bottom:12px}.fxhud-panel{width:min(216px,calc(100vw - 24px))}}
  @media (prefers-reduced-motion:reduce){.fxhud summary,.fxhud-btn{transition:none}}
  `;

  const root = document.createElement('details');
  root.className = 'fxhud';
  const summary = document.createElement('summary');
  summary.setAttribute('aria-label', 'Scene controls');
  summary.innerHTML = '<span class="fxhud-dot" aria-hidden="true"></span><span>FX</span>';

  const panel = document.createElement('div');
  panel.className = 'fxhud-panel';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Scene');

  const kicker = document.createElement('p');
  kicker.className = 'fxhud-kicker';
  kicker.textContent = 'This scene';

  const stack = document.createElement('p');
  stack.className = 'fxhud-stack';
  stack.textContent = shown || 'No effects';

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'fxhud-btn';
  btn.setAttribute('data-pause', '');
  btn.setAttribute('aria-pressed', 'false');
  btn.textContent = 'Pause motion';

  const note = document.createElement('p');
  note.className = 'fxhud-note';
  note.textContent = 'Reduced motion is on in your system; the scene holds its quiet frame.';
  note.hidden = !engine.reduceMotion;

  panel.append(kicker, stack, btn, note);
  root.append(summary, panel);
  host.appendChild(root);
  document.head.appendChild(style);

  const setPaused = (v) => {
    const paused = !!v;
    engine.setPaused(paused);
    btn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    btn.textContent = paused ? 'Resume motion' : 'Pause motion';
  };
  btn.addEventListener('click', () => setPaused(!engine.paused));

  const onKey = (e) => {
    if (e.key === 'Escape' && root.open) {
      root.open = false;
      summary.focus();
    }
  };
  const onPointer = (e) => {
    if (root.open && !root.contains(e.target)) root.open = false;
  };
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', onPointer, true);

  return {
    el: root,
    setPaused,
    destroy() {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer, true);
      root.remove();
      style.remove();
    },
  };
}
