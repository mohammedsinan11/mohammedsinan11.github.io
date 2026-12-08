// The island's layout, taken over unchanged from the main page (index.html): coast, plateau with ramp, trodden
// paths, the five stations and the dock. Everything painted is planted on these same functions.

export function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return s - Math.floor(s); }
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, o = 4) { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); a *= .5; f *= 2.03; } return s; }
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); }

export const P = { x: -2, y: -13 }, PR = 8.5;            // plateau centre & radius
export const RAMP = (() => { const l = Math.hypot(.33, .944); return { x: .33 / l, y: .944 / l }; })();
export function coastR(a) { return 27 + 2.4 * Math.sin(3 * a + .5) + 1.6 * Math.cos(5 * a) + 1.0 * Math.sin(7 * a + 2); }
export function coastD(x, z) { return coastR(Math.atan2(z, x)) - Math.hypot(x, z); }
export function plateauMask(x, z) {
  const dx = x - P.x, dz = z - P.y, dist = Math.hypot(dx, dz);
  const c = dist > 0 ? (dx * RAMP.x + dz * RAMP.y) / dist : 0;
  const w = .55 + 7 * smooth(.9, .97, c);
  return smooth(-w * .5, w * .5, PR + Math.sin(Math.atan2(dz, dx) * 5) * .5 - dist);
}
export function segD(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(px - ax - vx * t, pz - az - vz * t);
}
export const DOCK_A = 101 * Math.PI / 180;
export const HS = 1.3;                                   // house scale
export const SITES = [[P.x, P.y - 1.4], [18.3, 2.6], [14.2, -11.1], [-15.6, -9.4], [-18.3, 2.6]].map(([x, z], i) => {
  let dx, dz;
  if (i === 0) { dx = RAMP.x; dz = RAMP.y; }
  else { const l = Math.hypot(x, z); dx = -x / l * .45; dz = -z / l * .45 + 1; const m = Math.hypot(dx, dz); dx /= m; dz /= m; }
  const door = [x + dx * 3.6 * HS, z + dz * 3.6 * HS];
  const ring = Math.hypot(...door), rp = [door[0] / ring * 12.5, door[1] / ring * 12.5];
  return { x, z, dx, dz, yaw: Math.atan2(dx, dz), door, rp };
});
export function pathD(x, z) {
  const r = Math.hypot(x, z), a = Math.atan2(z, x);
  let d = Math.abs(r - (12.5 + Math.sin(a * 3) * .8));
  d = Math.min(d, segD(x, z, 0, -3, P.x + RAMP.x * 6.5, P.y + RAMP.y * 6.5));
  d = Math.min(d, segD(x, z, P.x + RAMP.x * 6.5, P.y + RAMP.y * 6.5, P.x, P.y + 1.2));
  d = Math.min(d, segD(x, z, Math.cos(DOCK_A) * 12.5, Math.sin(DOCK_A) * 12.5, Math.cos(DOCK_A) * 23, Math.sin(DOCK_A) * 23));
  for (let i = 1; i < SITES.length; i++) { const S = SITES[i]; d = Math.min(d, segD(x, z, S.door[0], S.door[1], S.rp[0], S.rp[1])); }
  return d;
}
export function heightRaw(x, z) {
  const d = coastD(x, z);
  const land = smooth(-3.2, 2.6, d);
  let h = -3.4 + 3.95 * land;
  if (d < 1) h = Math.max(h, -.32 + d * (d > -4 ? .13 : .13 + (-4 - d) * .025));
  h += land * land * (fbm(x * .07 + 3, z * .07) - .5) * .7;
  h += 2.3 * plateauMask(x, z) * smooth(.9, 1, land);
  const pd = pathD(x, z); h -= .06 * smooth(1.4, .4, pd) * land;
  return h;
}
export const PAD = SITES.map(S => heightRaw(S.x, S.z));
export function heightAt(x, z) {
  let h = heightRaw(x, z);
  for (let i = 0; i < SITES.length; i++) { const S = SITES[i], d = Math.hypot(x - S.x, z - S.z); if (d < 6.5) h += (PAD[i] - h) * smooth(6.5, 4.2, d); }
  return h;
}
export function gradAt(x, z) { const e = .15; return Math.hypot(heightAt(x + e, z) - heightAt(x - e, z), heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e); }
export function onDock(x, z) {
  const t = x * Math.cos(DOCK_A) + z * Math.sin(DOCK_A), s = -x * Math.sin(DOCK_A) + z * Math.cos(DOCK_A);
  return t > 21.2 && t < 29.8 && Math.abs(s) < .95;
}
export function inFrontYard(x, z) {
  for (const S of SITES) {
    const lx = (x - S.x) * Math.cos(S.yaw) - (z - S.z) * Math.sin(S.yaw), lz = (x - S.x) * Math.sin(S.yaw) + (z - S.z) * Math.cos(S.yaw);
    if (Math.hypot(lx, lz) < 6.8 || (lz > 0 && lz < 12 && Math.abs(lx) < 5.5)) return true;
  }
  return false;
}

// the stations, as on the main page; links lead back to it
export const PROJECTS = [
  { name: 'TinySettler', sub: 'Spiel · Speed-Siedeln 1v1', url: '/TinySettler/', roof: [0.85, 0.44, 0.35], wall: [1.0, 0.94, 0.85], kind: 'flag' },
  { name: 'Werkstatt', sub: 'Tools und Experimente', url: '/#werkstatt', roof: [0.31, 0.6, 0.49], wall: [0.93, 0.95, 0.87], kind: 'lab' },
  { name: 'Kontakt', sub: 'Schreib mir auf LinkedIn', url: '/#kontakt', roof: [0.36, 0.53, 0.77], wall: [0.95, 0.93, 0.89], kind: 'radio' },
  { name: 'Über mich', sub: 'AI-Beratung', url: '/#ueber', roof: [0.56, 0.42, 0.71], wall: [0.96, 0.89, 0.8], kind: 'lighthouse' },
  { name: 'Archiv', sub: 'Frühere Spiele', url: '/#archiv', roof: [0.49, 0.54, 0.37], wall: [0.73, 0.58, 0.42], kind: 'shed' },
];

// colliders, shared by the planting (nothing on top of each other) and the walking
export const colliders = [];
export const solid = (x, z, r, h = Infinity) => colliders.push({ x, z, r, h, y: heightAt(x, z) });
export const free = (x, z, r) => colliders.every(c => (c.x - x) ** 2 + (c.z - z) ** 2 > (c.r + r) ** 2);
