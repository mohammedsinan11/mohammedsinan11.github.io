// The village, painted: the five station houses round the plaza, the fountain, benches and lamps, the dock, the
// windmill, rocks along the shore and the sandstone round the plateau. All of it still, so it is laid once with the
// building kit (oilpaint/kit.js): faces as an underpainting and strokes over them along their grain.
import * as THREE from 'three';
import { createKit } from './oilpaint/kit.js';
import { SITES, PAD, HS, PROJECTS, DOCK_A, P, PR, RAMP, heightAt, heightRaw, gradAt, coastD, coastR, pathD, onDock, solid, free, rng, fbm } from './layout.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const shade3 = (c, m = 0.66, s = 0.36, cool = [0.92, 0.92, 1.12]) => ({ l: c, m: c.map((x) => x * m), s: c.map((x, i) => x * s * cool[i]) });

export const LIGHT = /* glsl */ `
vec3 kitPaint(vec3 P, vec3 Nn, int k, float tone, float r) {
  if (PAL_G[k] > 0.5) return PAL_L[k] * tone * (PAL_G[k] > 1.5 ? 1.0 : 0.85 + 0.15 * sin(uTime * 7.0 + P.x * 5.0));
  float lit = sunAt(P + Nn * 0.12) * clamp(dot(Nn, uSunDir) * 1.1 + 0.3, 0.0, 1.0);
  vec3 c = paint3(PAL_L[k], PAL_M[k], PAL_S[k], lit, r) * tone;
  // sky light into the shade from above, and warm light thrown up from the sunny ground
  c = mix(c, c * vec3(0.85, 0.93, 1.2), (1.0 - lit) * max(Nn.y, 0.0) * 0.5);
  c += vec3(0.07, 0.05, 0.0) * (1.0 - lit) * max(-Nn.y, 0.0);
  return c;
}`;

export function createVillage(shared) {
  const palettes = {
    stone: shade3([0.92, 0.84, 0.7]), stoneDark: shade3([0.74, 0.66, 0.55]), trim: shade3([1.0, 0.98, 0.93], 0.74, 0.44),
    door: shade3([0.66, 0.42, 0.26]), timber: shade3([0.42, 0.29, 0.2]), glass: { l: [1.0, 0.86, 0.5], glow: 2 },
    lamp: { l: [1.0, 0.9, 0.62], glow: 1 }, copper: shade3([0.9, 0.6, 0.32], 0.7, 0.38), iron: shade3([0.4, 0.37, 0.36]),
    red: shade3([0.9, 0.36, 0.26]), white: shade3([1.0, 0.96, 0.9], 0.76, 0.46), plank: shade3([0.8, 0.58, 0.38]), post: shade3([0.6, 0.42, 0.28]),
    water: { l: [0.55, 0.92, 0.92], m: [0.3, 0.72, 0.84], s: [0.2, 0.45, 0.6] }, flag: shade3([1.0, 0.78, 0.25]),
    rock: shade3([0.82, 0.78, 0.72], 0.62, 0.36), sandstone: shade3([0.9, 0.7, 0.48], 0.66, 0.38), moss: shade3([0.55, 0.68, 0.32]),
    mill: shade3([0.98, 0.93, 0.85], 0.74, 0.44), millRoof: shade3([0.8, 0.38, 0.28]), crate: shade3([0.8, 0.58, 0.36]),
  };
  PROJECTS.forEach((p, i) => { palettes['wall' + i] = shade3(p.wall, 0.86, 0.5); palettes['roof' + i] = shade3(p.roof, 0.68, 0.4); });
  const kit = createKit(shared, { palettes, light: LIGHT, seed: 1301, haze: true, order: 3 });
  const glowAt = []; // little lights for the frame (windows, lamps)
  const lamps = [];

  // ---------- houses ----------
  const houses = [];
  PROJECTS.forEach((p, i) => {
    const S = SITES[i], y = PAD[i];
    const M = new THREE.Matrix4().compose(V(S.x, y, S.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), S.yaw), V(HS, HS, HS));
    const L3 = new THREE.Matrix3().setFromMatrix4(M);
    const w = (x, yy, z) => V(x, yy, z).applyMatrix4(M);
    const d = (x, yy, z) => V(x, yy, z).applyMatrix3(L3);
    const quad = (o, u, v, pal, opts) => kit.quad(w(...o).toArray(), d(...u).toArray(), d(...v).toArray(), pal, opts);
    const tri = (a, b, c, pal, opts = {}) => kit.tri(w(...a).toArray(), w(...b).toArray(), w(...c).toArray(), pal, opts);
    const box = (geo, x, yy, z, pal, opts = {}) => kit.add(geo, M.clone().multiply(new THREE.Matrix4().makeTranslation(x, yy, z)), pal, opts);
    const wall = 'wall' + i, roof = 'roof' + i;
    const plaster = { stroke: [0.24, 0.5], grain: 'v', density: 1.8 };
    // plinth
    box(new THREE.BoxGeometry(4.6, .5, 4.1), 0, .05, 0, 'stone', { stroke: [0.22, 0.4] });
    // walls, with the door and windows cut out
    const win = (s) => [s - .095, s + .095, .436, .74];
    quad([-2, .25, 1.75], [4, 0, 0], [0, 2.5, 0], wall, { ...plaster, holes: [win(.18), [.375, .625, 0, .72], win(.82)] });
    quad([2, .25, -1.75], [-4, 0, 0], [0, 2.5, 0], wall, plaster);
    quad([-2, .25, -1.75], [0, 0, 3.5], [0, 2.5, 0], wall, { ...plaster, holes: [[.391, .609, .436, .74]] });
    quad([2, .25, 1.75], [0, 0, -3.5], [0, 2.5, 0], wall, { ...plaster, holes: [[.391, .609, .436, .74]] });
    // glass in the openings (lit from within), the door, frames and shutters
    const pane = (o, u, v) => quad(o, u, v, 'glass', { stroke: [0.12, 0.2] });
    for (const sx of [-1.32, 1.32]) {
      pane([sx - .38, 1.34, 1.7], [.76, 0, 0], [0, .76, 0]);
      quad([sx - .04, 1.34, 1.79], [.08, 0, 0], [0, .76, 0], 'trim', { stroke: [0.06, 0.2], grain: 'v' });
      quad([sx - .38, 1.68, 1.79], [.76, 0, 0], [0, .08, 0], 'trim', { stroke: [0.06, 0.2] });
      for (const off of [-.66, .5]) quad([sx + off - .08, 1.22, 1.8], [.32, 0, 0], [0, 1.0, 0], roof, { stroke: [0.1, 0.3], grain: 'v' });
      box(new THREE.BoxGeometry(1.05, .22, .32), sx, 1.1, 1.9, 'timber', { stroke: [0.08, 0.3] });
    }
    for (const sx of [-2, 2]) {
      const sgn = Math.sign(sx);
      pane([sx - sgn * .05, 1.34, -.38 * -sgn], [0, 0, .76 * -sgn], [0, .76, 0]);
    }
    quad([-.5, .25, 1.7], [1, 0, 0], [0, 1.8, 0], 'door', { stroke: [0.12, 0.5], grain: 'v' });
    quad([-.65, 2.03, 1.79], [1.3, 0, 0], [0, .16, 0], 'trim', { stroke: [0.08, 0.3] });
    box(new THREE.BoxGeometry(1.6, .2, .8), 0, .25, 2.3, 'stoneDark', { stroke: [0.15, 0.3] });
    // gables and roof in courses of shingles
    tri([-2, 2.75, 1.75], [2, 2.75, 1.75], [0, 4.6, 1.75], wall, plaster);
    tri([2, 2.75, -1.75], [-2, 2.75, -1.75], [0, 4.6, -1.75], wall, plaster);
    pane([-.3, 3.35, 1.72], [.6, 0, 0], [0, .5, 0]);
    const shingles = { rows: 0.34, stroke: [0.3, 0.7], detail: true };
    quad([-2.6, 2.2, -2.2], [0, 0, 4.4], [2.6, 2.6, 0], roof, shingles);
    quad([2.6, 2.2, 2.2], [0, 0, -4.4], [-2.6, 2.6, 0], roof, shingles);
    // chimney
    box(new THREE.BoxGeometry(.62, 1.6, .62), 1.15, 4.0, -.7, 'stone', { stroke: [0.12, 0.24], grain: V(0, 1, 0) });
    box(new THREE.BoxGeometry(.8, .16, .8), 1.15, 4.85, -.7, 'stoneDark', { stroke: [0.1, 0.2] });
    // what each station has of its own
    const roundL = (x, yy, z, r, h, pal, opts = {}) => { const q = w(x, yy, z); kit.round(q.x, q.y, q.z, r * HS, h * HS, pal, { ...opts, top: opts.top !== undefined ? opts.top * HS : undefined }); };
    if (p.kind === 'flag') {
      roundL(0, 6.1, -.9, .05, 2.6, 'trim', { stroke: [0.05, 0.3] });
      quad([.04, 6.55, -.9], [1.5, -.2, 0], [0, .75, 0], 'flag', { stroke: [0.14, 0.4] });
      quad([1.54, 6.35, -.9], [-1.5, .2, 0], [0, .75, 0], 'flag', { stroke: [0.14, 0.4] });
    } else if (p.kind === 'lab') {
      roundL(2.85, 1.3, -.5, .72, 2.4, 'copper', { stroke: [0.14, 0.4], sides: 14 });
      roundL(2.85, 2.6, -.5, .72, .3, 'copper', { top: .3, stroke: [0.12, 0.3], sides: 14 });
      roundL(2.85, 3.3, -.5, .06, 1.4, 'copper', { stroke: [0.05, 0.25] });
    } else if (p.kind === 'radio') {
      roundL(-.9, 6.15, -.3, .2, 4.3, 'iron', { top: .06, stroke: [0.05, 0.4], sides: 5 });
      const q = w(-.9, 8.4, -.3); glowAt.push(q); roundL(-.9, 8.4, -.3, .14, .26, 'red', { stroke: [0.06, 0.1] });
    } else if (p.kind === 'lighthouse') {
      for (let k = 0; k < 6; k++) roundL(-3.05, .6 + k * 1.2, -.6, 1.08 - k * .045, 1.2, k % 2 ? 'red' : 'white', { top: 1.08 - (k + 1) * .045, stroke: [0.16, 0.4], sides: 16, grain: V(1, 0, 0) });
      roundL(-3.05, 7.28, -.6, 1.15, .16, 'iron', { stroke: [0.1, 0.3], sides: 16 });
      roundL(-3.05, 7.86, -.6, .62, 1.0, 'lamp', { stroke: [0.1, 0.25], sides: 12 });
      roundL(-3.05, 8.6, -.6, .78, .5, 'copper', { top: .1, stroke: [0.12, 0.3], sides: 12 });
      glowAt.push(w(-3.05, 7.86, -.6));
    } else if (p.kind === 'shed') {
      [[2.6, .3, 1.3, .6], [2.75, .85, 1.25, .5], [-2.7, .28, 1.5, .55]].forEach(([x, yy, z, s]) => box(new THREE.BoxGeometry(s, s, s), x, yy, z, 'crate', { stroke: [0.08, 0.3], grain: V(1, 0, 0) }));
    }
    solid(S.x, S.z, 3.1 * HS);
    if (p.kind === 'lighthouse') { const tp = w(-3.05, 0, -.6); solid(tp.x, tp.z, 1.5 * HS); }
    houses.push({ idx: i, door: V(S.door[0], y, S.door[1]), top: V(S.x, y + (p.kind === 'lighthouse' ? 8.4 : p.kind === 'radio' ? 7.6 : 6.6) * HS, S.z), url: p.url, name: p.name, sub: p.sub });
  });

  // ---------- plaza ----------
  const y0 = heightAt(0, 0);
  kit.round(0, y0 + .3, 0, 2.75, .6, 'stone', { top: 2.55, stroke: [0.2, 0.4], sides: 28, grain: V(1, 0, 0) });
  kit.round(0, y0 + .52, 0, 2.36, .08, 'water', { stroke: [0.3, 0.8], sides: 28 });
  kit.round(0, y0 + 1.25, 0, .48, 1.6, 'stone', { top: .32, stroke: [0.1, 0.3], sides: 12 });
  kit.round(0, y0 + 2.0, 0, .62, .32, 'stoneDark', { top: 1.05, stroke: [0.12, 0.3], sides: 18 });
  kit.round(0, y0 + 2.15, 0, .94, .05, 'water', { stroke: [0.2, 0.5], sides: 18 });
  kit.round(0, y0 + 2.4, 0, .22, .6, 'stone', { top: .14, stroke: [0.06, 0.2], sides: 10 });
  kit.add(new THREE.SphereGeometry(.2, 10, 8), new THREE.Matrix4().makeTranslation(0, y0 + 2.76, 0), 'stoneDark', { smooth: true, stroke: [0.06, 0.1] });
  solid(0, 0, 2.9);
  // curb round the paving
  for (let a = 0; a < Math.PI * 2; a += .12) {
    const x = Math.cos(a) * 5.75, z = Math.sin(a) * 5.75;
    kit.add(new THREE.BoxGeometry(.4, .2, .74), new THREE.Matrix4().compose(V(x, heightAt(x, z) + .05, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -a), V(1, 1, 1)), 'stoneDark', { stroke: [0.12, 0.3] });
  }
  for (const a of [.35, 2.0, 3.6, 5.3]) {
    const x = Math.cos(a) * 6.7, z = Math.sin(a) * 6.7, yy = heightAt(x, z), yaw = Math.atan2(-x, -z);
    const B = new THREE.Matrix4().compose(V(x, yy, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw), V(1, 1, 1));
    const bx = (geo, lx, ly, lz, pal, opts) => kit.add(geo, B.clone().multiply(new THREE.Matrix4().makeTranslation(lx, ly, lz)), pal, opts);
    bx(new THREE.BoxGeometry(1.8, .09, .7), 0, .55, 0, 'plank', { stroke: [0.08, 0.5], grain: V(Math.cos(yaw), 0, -Math.sin(yaw)) });
    bx(new THREE.BoxGeometry(1.8, .38, .09), 0, .9, -.36, 'plank', { stroke: [0.08, 0.5], grain: V(Math.cos(yaw), 0, -Math.sin(yaw)) });
    for (const lx of [-.75, .75]) bx(new THREE.BoxGeometry(.09, .55, .55), lx, .28, 0, 'iron', { stroke: [0.05, 0.2] });
    solid(x, z, 1.0, 1.1);
  }
  const lamp = (x, z, yy = heightAt(x, z), s = 1) => {
    kit.round(x, yy + 1.4 * s, z, .08 * s, 2.8 * s, 'iron', { top: .06 * s, stroke: [0.05, 0.3], sides: 6 });
    kit.round(x, yy + 2.85 * s, z, .14 * s, .42 * s, 'lamp', { top: .19 * s, stroke: [0.06, 0.12], sides: 6 });
    kit.round(x, yy + 3.2 * s, z, .3 * s, .28 * s, 'iron', { top: .02, stroke: [0.06, 0.15], sides: 6 });
    glowAt.push(V(x, yy + 2.85 * s, z)); lamps.push(V(x, yy + 2.85 * s, z));
    solid(x, z, .35);
  };
  for (const dg of [20, 120, 160, 250, 290, 340]) { const a = dg * Math.PI / 180, r = 14.0 + Math.sin(a * 3) * .8; lamp(Math.cos(a) * r, Math.sin(a) * r); }

  // ---------- dock ----------
  {
    const dir = V(Math.cos(DOCK_A), 0, Math.sin(DOCK_A)), side = V(-dir.z, 0, dir.x), yaw = Math.atan2(side.x, side.z) - Math.PI / 2;
    const rand = rng(77);
    for (let t = 21.4; t < 29.6; t += .5) {
      const c = dir.clone().multiplyScalar(t); c.y = .4 + (rand() - .5) * .03;
      kit.add(new THREE.BoxGeometry(2.2 * (.92 + rand() * .12), .12, .4), new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.atan2(-side.z, side.x) + (rand() - .5) * .06), V(1, 1, 1)), 'plank', { stroke: [0.1, 0.6], grain: side.clone(), tone: .9 + rand() * .2 });
      if (Math.abs((t - 21.4) % 2.0) < .25) for (const s of [-1.05, 1.05]) { const q = dir.clone().multiplyScalar(t).addScaledVector(side, s); kit.round(q.x, -.6, q.z, .15, 2.4, 'post', { top: .13, stroke: [0.08, 0.4], sides: 7 }); }
    }
    const end = dir.clone().multiplyScalar(29.25).addScaledVector(side, 1.05);
    lamp(end.x, end.z, .2, .8);
  }

  // ---------- windmill ----------
  let mill = null;
  {
    let best = null;
    for (let x = -18; x <= 18; x += 1) for (let z = 5; z <= 20; z += 1) {
      const h = heightAt(x, z); if (h < .3 || gradAt(x, z) > .7 || coastD(x, z) < 4 || z < 9) continue;
      const sc = -Math.hypot(x + 8, z - 12) + Math.min(pathD(x, z), 4.5) * .5;
      if (pathD(x, z) > 3.0 && free(x, z, 2.4) && (!best || sc > best.sc)) best = { x, z, h, sc };
    }
    if (best) {
      const { x, z, h } = best;
      mill = { x, z, h, yaw: Math.atan2(-x, 30 - z) * .5 };
      kit.round(x, h + .2, z, 1.9, .5, 'stone', { top: 1.75, stroke: [0.16, 0.3], sides: 8 });
      kit.round(x, h + 2.7, z, 1.6, 4.6, 'mill', { top: 1.15, stroke: [0.2, 0.5], sides: 8, grain: V(0, 1, 0) });
      kit.round(x, h + 2.2, z, 1.3, .18, 'timber', { stroke: [0.1, 0.3], sides: 8 });
      kit.round(x, h + 5.85, z, 1.5, 1.7, 'millRoof', { top: .02, stroke: [0.16, 0.45], sides: 8, grain: V(0, 1, 0) });
      const fwd = V(Math.sin(mill.yaw), 0, Math.cos(mill.yaw));
      const door = V(x, h, z).addScaledVector(fwd, 1.55);
      kit.quad(door.clone().add(V(-.4 * fwd.z, .3, .4 * fwd.x)).toArray(), [.8 * fwd.z, 0, -.8 * fwd.x], [0, 1.3, 0], 'door', { stroke: [0.1, 0.4], grain: 'v' });
      solid(x, z, 2.1);
    }
  }

  // ---------- rocks on the shore, sandstone round the plateau ----------
  const blob = (r, s, sx = 1, sy = 1, sz = 1) => {
    const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 + (fbm(x * 1.3 + s, y * 1.3 + z * .7 + s, 3) - .5) * .45;
      p.setXYZ(i, x * f * sx, y * f * sy, z * f * sz);
    }
    g.computeVertexNormals(); return g;
  };
  const rand = rng(31);
  for (let a = 0; a < Math.PI * 2; a += .27) {
    const ca = Math.cos(a), sa = Math.sin(a);
    if (ca * RAMP.x + sa * RAMP.y > .86) continue;
    const rr = PR + Math.sin(a * 5) * .5;
    for (const [off, sc, lift] of [[.6, 1.45, -.2], [-.15, 1.1, 1.0]]) {
      const x = P.x + ca * (rr + off), z = P.y + sa * (rr + off);
      const base = heightRaw(P.x + ca * (rr + 2.5), P.y + sa * (rr + 2.5));
      if (base < 0) continue;
      const s = sc * (.7 + rand() * .7);
      kit.add(blob(1, a * 9, 1.35, .72, 1.1), new THREE.Matrix4().compose(V(x, base + .4 * s + lift, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), a + rand() * 1.5), V(s, s, s)), 'sandstone', { stroke: [0.22, 0.45], density: .9 });
    }
  }
  let rocks = 0;
  for (let i = 0; i < 4000 && rocks < 30; i++) {
    const a = rand() * Math.PI * 2, r = coastR(a) - 2.4 + (rand() - .5) * 3.5;
    const n = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const x = Math.cos(a) * r + (rand() - .5) * 2, z = Math.sin(a) * r + (rand() - .5) * 2, h = heightAt(x, z);
      if (h < -.6 || h > .55 || !free(x, z, .8) || onDock(x, z) || Math.abs(a - DOCK_A) < .25) continue;
      const rs = (k ? .4 : .7) + rand() * .8;
      kit.add(blob(.8, i + k, 1.2, .7, 1), new THREE.Matrix4().compose(V(x, h - .1, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rand() * 6), V(rs, rs, rs)), 'rock', { stroke: [0.14, 0.3], smooth: true });
      if (h > 0) solid(x, z, .55, rs * .8);
      rocks++;
    }
    i += 40 * (rand() < .9);
  }
  // ramp fence
  for (let t = 4.8; t < 11.5; t += 1.15) for (const sd of [-1.75, 1.75]) {
    const x = P.x + RAMP.x * t - RAMP.y * sd, z = P.y + RAMP.y * t + RAMP.x * sd, h = heightAt(x, z);
    kit.round(x, h + .5, z, .1, 1.0, 'post', { stroke: [0.06, 0.3], sides: 6 });
    solid(x, z, .25, 1.25);
  }

  const built = kit.build();
  // the still things, for the shade they cast
  const still = new THREE.Mesh(built.under.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  return { group: built.group, still, houses, mill, glowAt, lamps, count: built.count };
}
