import * as THREE from 'three';

/**
 * rock-landscape — a field of faceted rocks that lifts, drifts and explodes.
 *
 * The studied version is a sculpted GLB landscape with baked matcaps, seven
 * normal maps and day/night LUTs. That art is theirs, so this module keeps the
 * behaviour and rebuilds the look procedurally:
 *
 *   - rocks are displaced icosahedra (flat-shaded), generated from a seed, so
 *     there is no mesh asset to license;
 *   - the matcap is a canvas gradient lit from the upper left — the same read a
 *     baked matcap gives on a faceted stone, generated at runtime;
 *   - day/night is a colour+LUT-free mix on the material, not a lookup table.
 *
 * Behaviour is the part that matters and the part the shell animates: a slow
 * bob and spin keeps the field alive, `setExplode()` (or a click) throws the
 * rocks outward along per-rock axes and pulls them back, and `setNight()`
 * cools the palette. Under prefers-reduced-motion the drift stops and clicks
 * are ignored — the field stays as a static landscape.
 */

const PALETTE = {
  day: new THREE.Color(0xd8d2c6),
  night: new THREE.Color(0x2c3540),
};

function makeMatcap() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  // base: mid grey stone
  ctx.fillStyle = '#8f8b83';
  ctx.fillRect(0, 0, 256, 256);
  // key light from the upper left, like the reference matcaps
  const g = ctx.createRadialGradient(92, 78, 8, 128, 128, 176);
  g.addColorStop(0, '#fffdf6');
  g.addColorStop(0.28, '#d9d4c8');
  g.addColorStop(0.62, '#8d877c');
  g.addColorStop(0.86, '#4a463f');
  g.addColorStop(1, '#171512');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(128, 128, 126, 0, Math.PI * 2);
  ctx.fill();
  // a small sky bounce under the horizon keeps the lower facets readable
  const b = ctx.createLinearGradient(0, 150, 0, 256);
  b.addColorStop(0, 'rgba(140,160,170,0)');
  b.addColorStop(1, 'rgba(140,160,170,0.28)');
  ctx.fillStyle = b;
  ctx.beginPath();
  ctx.arc(128, 128, 126, 0, Math.PI * 2);
  ctx.fill();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

/** One rock: an icosahedron pushed around by a deterministic hash-noise. */
function rockGeometry(seed, detail = 3) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n =
      Math.sin(v.x * 3.1 + seed * 1.7) * 0.55 +
      Math.sin(v.y * 4.3 + seed * 2.3) * 0.3 +
      Math.sin(v.z * 5.7 + seed * 0.9) * 0.15;
    // second octave: crags, not a smooth potato
    const crag = Math.abs(Math.sin(v.x * 9.3 + seed * 2.1) * Math.sin(v.z * 8.1 - seed));
    const s = 1 + n * 0.22 + crag * 0.10 + 0.04 * Math.sin(v.y * 13 + seed);
    v.multiplyScalar(s);
    // flatten the base a little so the field reads as ground, not floating balls
    if (v.y < 0) v.y *= 0.62;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createRockLandscape(engine, {
  rocks = 7,
  spread = 1,
  explode = 0,
  night = 0,
  speed = 1,
} = {}) {
  const count = Math.max(1, Math.min(12, Math.round(rocks)));
  const matcap = makeMatcap();
  const group = new THREE.Group();
  engine.world.add(group);

  const fields = [];
  const rnd = (a, b, s) => a + ((Math.sin(s * 127.1) * 43758.5453) % 1 + 1) % 1 * (b - a);

  for (let i = 0; i < count; i++) {
    const seed = i * 3.17 + 1.3;
    const geo = rockGeometry(seed, 2);
    const mat = new THREE.MeshMatcapMaterial({
      matcap,
      color: PALETTE.day.clone(),
      flatShading: true,
    });
    const mesh = new THREE.Mesh(geo, mat);

    // a landscape band: wider than tall, bigger rocks behind
    const x = (i / Math.max(1, count - 1) - 0.5) * 8.4 * spread + (rnd(-0.5, 0.5, seed) * 0.8);
    const y = -1.9 + rnd(0, 0.9, seed + 1) - (i % 3) * 0.18;
    const z = 2.4 + rnd(0, 1.6, seed + 2);
    const s = 0.55 + rnd(0, 0.8, seed + 3);
    mesh.position.set(x, y, z);
    // boulders, not spheres: wider than they are tall, each on its own axes
    mesh.scale.set(s * rnd(0.9, 1.35, seed + 12), s * rnd(0.55, 0.78, seed + 13), s * rnd(0.82, 1.15, seed + 14));
    mesh.rotation.set(rnd(0, 3, seed + 4), rnd(0, 3, seed + 5), rnd(0, 3, seed + 6));

    const dir = new THREE.Vector3(x, y + 0.6, z).normalize();
    fields.push({
      mesh,
      mat,
      base: mesh.position.clone(),
      baseRot: mesh.rotation.clone(),
      baseScale: mesh.scale.clone(),
      dir,
      spin: new THREE.Vector3(rnd(-1, 1, seed + 7), rnd(-1, 1, seed + 8), rnd(-1, 1, seed + 9)),
      phase: rnd(0, Math.PI * 2, seed + 10),
      rate: 0.4 + rnd(0, 0.5, seed + 11),
    });
    group.add(mesh);
  }

  const reduced = !!engine.reduceMotion;
  let speedNow = speed;
  let explodeNow = Math.min(1, Math.max(0, explode));
  let explodeTarget = explodeNow;
  let nightNow = Math.min(1, Math.max(0, night));
  let nightTarget = nightNow;

  const onDown = () => {
    if (reduced) return;
    explodeTarget = explodeTarget > 0.5 ? 0 : 1;
  };
  engine.renderer.domElement.addEventListener('pointerdown', onDown);

  const layer = {
    name: 'rock-landscape',
    label: 'Rock landscape',
    enabled: true,
    group,
    setEnabled(on) { this.enabled = !!on; group.visible = !!on; },
    rocks: fields,
    setSpeed(v) { speedNow = Math.max(0, v); },
    /** 0..1 — rocks fly out along their own axes and settle back at 0. */
    setExplode(v) {
      explodeTarget = Math.min(1, Math.max(0, v));
      if (reduced) explodeNow = explodeTarget;
    },
    /** 0..1 — day to night palette. */
    setNight(v) {
      nightTarget = Math.min(1, Math.max(0, v));
      if (reduced) nightNow = nightTarget;
    },
    update(dt, time) {
      // easing is frame-rate independent; under reduced motion it snaps
      const k = reduced ? 1 : Math.min(1, dt * 1.8);
      explodeNow += (explodeTarget - explodeNow) * k;
      nightNow += (nightTarget - nightNow) * k;

      for (const f of fields) {
        const e = explodeNow;
        const bob = reduced ? 0 : Math.sin(time * f.rate * speedNow + f.phase) * 0.09;
        const sway = reduced ? 0 : Math.sin(time * f.rate * 0.6 + f.phase * 1.7) * 0.05;

        f.mesh.position.copy(f.base);
        f.mesh.position.x += f.dir.x * e * 6.2 * spread + sway;
        f.mesh.position.y += f.dir.y * e * 6.2 * spread + bob;
        f.mesh.position.z += f.dir.z * e * 6.2 * spread;
        f.mesh.rotation.set(
          f.baseRot.x + f.spin.x * e * 2.6 + (reduced ? 0 : time * 0.05 * speed),
          f.baseRot.y + f.spin.y * e * 2.6 + (reduced ? 0 : time * 0.07 * speed),
          f.baseRot.z + f.spin.z * e * 2.6
        );
        f.mesh.scale.copy(f.baseScale).multiplyScalar((1 - 0.18 * e) * (1 + (reduced ? 0 : bob * 0.12)));
        f.mat.color.copy(PALETTE.day).lerp(PALETTE.night, nightNow);
      }
    },
    dispose() {
      engine.renderer.domElement.removeEventListener('pointerdown', onDown);
    },
    destroy() {
      this.dispose();
      engine.world.remove(group);
      for (const f of fields) {
        f.mesh.geometry.dispose();
        f.mat.dispose();
      }
      matcap.dispose();
    },
  };

  return layer;
}
