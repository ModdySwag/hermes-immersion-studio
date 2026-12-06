import * as THREE from 'three';

/**
 * Design tokens — effects take their palette from the page.
 *
 * An effect arriving with its own colours is how a stack stops looking like one
 * site. The page declares four custom properties; modules read them at mount,
 * and any explicit colour is pulled into the token's neighbourhood before use.
 *
 *   --fx-ink      ink / fluid colour        (default the kit teal)
 *   --fx-accent   warm particle colour      (fireflies / dust)
 *   --fx-cool     cool particle colour      (the second firefly hue)
 *   --fx-surface  page surface, 0..1        (decides stain vs glow)
 *
 * Defaults are the values the verified frames were built from, so a page with
 * no tokens renders exactly as before.
 */
export const DEFAULTS = {
  ink: [0.16, 0.55, 0.55],
  accent: [1.0, 0.86, 0.62],
  cool: [0.72, 0.86, 1.0],
  surface: [0.85, 0.845, 0.81],
};

const clamp01 = (v) => Math.min(1, Math.max(0, v));

function parseColor(raw, fallback) {
  if (!raw) return fallback.slice();
  const s = String(raw).trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return m[1].split('').map((h) => parseInt(h + h, 16) / 255);
  m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m) {
    const p = m[1].split(/[,\s/]+/).filter(Boolean).map(Number);
    if (p.length >= 3 && p.slice(0, 3).every((n) => !Number.isNaN(n))) {
      return p.slice(0, 3).map((n) => clamp01(n / 255));
    }
  }
  return fallback.slice();
}

/** Read the palette off an element (default :root). Safe outside a DOM. */
export function readTokens(el) {
  const root = el || (typeof document !== 'undefined' ? document.documentElement : null);
  if (!root || typeof getComputedStyle !== 'function') {
    return { ...DEFAULTS, present: false };
  }
  const cs = getComputedStyle(root);
  const raw = (name) => (cs.getPropertyValue(name) || '').trim();
  const out = {
    ink: parseColor(raw('--fx-ink'), DEFAULTS.ink),
    accent: parseColor(raw('--fx-accent'), DEFAULTS.accent),
    cool: parseColor(raw('--fx-cool'), DEFAULTS.cool),
    surface: parseColor(raw('--fx-surface'), DEFAULTS.surface),
    present: raw('--fx-ink') !== '',
  };
  return out;
}

export const luminance = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/**
 * Pull a colour back toward a token so a module cannot land outside the page's
 * palette. Distance is L1 in linear 0..1 channels; anything within `tolerance`
 * is left alone (accent colours are allowed to differ), anything beyond is
 * projected onto the tolerance boundary — hue preserved, drift capped.
 */
export function clampToTokens(color, token, tolerance = 0.45) {
  if (!Array.isArray(color) || color.length < 3) return token.slice();
  const d =
    Math.abs(color[0] - token[0]) + Math.abs(color[1] - token[1]) + Math.abs(color[2] - token[2]);
  if (d <= tolerance || d === 0) return [clamp01(color[0]), clamp01(color[1]), clamp01(color[2])];
  const k = tolerance / d;
  return [0, 1, 2].map((i) => clamp01(token[i] + (color[i] - token[i]) * k));
}

/** True when the page is light enough that effects must stain, not glow. */
export function prefersStain(tokens) {
  return luminance(tokens.surface) > 0.5;
}

export const tokenVec3 = (c) => new THREE.Vector3(c[0], c[1], c[2]);
