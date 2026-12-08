// The sky over the island: a plain wash first, broad strokes of it laid over, and a few fair-weather clouds, each a
// heap of dabs lit on top and cooler underneath. After the autumn wood's sky in Patch's oil-paint block (MIT).
import * as THREE from 'three';
import { COMMON } from './oilpaint/common.js';
import { dabMaterial, dabGeometry, dabMesh } from './oilpaint/dabs.js';
import { rng } from './layout.js';

const SKY = /* glsl */ `
vec3 skyColour(vec3 v) {
  float sunward = max(dot(v, uSunDir), 0.0);
  vec3 hor = vec3(0.97, 0.87, 0.72), mid = vec3(0.72, 0.87, 0.94), top = vec3(0.42, 0.7, 0.9);
  vec3 c = mix(hor, mid, smoothstep(-0.02, 0.2, v.y));
  c = mix(c, top, smoothstep(0.2, 0.75, v.y));
  c = mix(c, vec3(1.0, 0.95, 0.8), pow(sunward, 18.0) * 0.8);
  return c;
}
`;

export function createSky(shared) {
  const group = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: shared, side: THREE.BackSide, depthTest: false, depthWrite: false,
    vertexShader: /* glsl */ `${COMMON}
      out vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0); }`,
    fragmentShader: /* glsl */ `${COMMON}
      ${SKY}
      in vec3 vDir;
      layout(location = 0) out vec4 outC;
      void main() { outC = vec4(skyColour(normalize(vDir)) * 0.97, 1.0); }`,
  }));
  dome.frustumCulled = false; dome.renderOrder = -10;
  group.add(dome);

  // broad strokes of sky
  const count = 2200, rand = rng(515);
  const dirs = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2, y = -0.06 + Math.pow(rand(), 1.4) * 1.06, r = Math.sqrt(Math.max(0, 1 - y * y));
    dirs.set([Math.cos(a) * r, y, Math.sin(a) * r, rand() * 1000], i * 4);
  }
  group.add(dabMesh(dabGeometry(count, { aDir: [dirs, 4] }), dabMaterial(shared, {
    head: SKY + `in vec4 aDir;`,
    body: /* glsl */ `
      void makeDab(inout Dab d) {
        vec4 r = hash4(aDir.w);
        vec3 v = normalize(aDir.xyz);
        d.pos = cameraPosition + v * 800.0;
        vec3 level = normalize(cross(vec3(0.0, 1.0, 0.0), v));
        d.dir = normalize(level + vec3(0.0, (r.x - 0.5) * 0.4, 0.0));
        d.size = vec2(46.0 + 40.0 * r.y, 160.0 + 140.0 * r.z);
        vec3 c = skyColour(v);
        d.c1 = jitter(c, r.yzw, 0.2);
        d.c2 = jitter(c * 1.04, r.wxy, 0.26);
        d.seed = aDir.w;
        d.lift = 0.0;
      }`,
    minPx: [10, 20], maxPx: [900, 1800], cells: [0, 8], depthTest: false, depthWrite: false,
  }), -9));

  // clouds: heaps of round dabs on a few directions round the horizon
  const clouds = [];
  for (let k = 0; k < 14; k++) {
    const az = rand() * Math.PI * 2, el = 0.08 + rand() * 0.26, w = 0.08 + rand() * 0.12;
    const puffs = 60 + Math.floor(rand() * 80);
    for (let i = 0; i < puffs; i++) {
      const u = (rand() - 0.5) * 2, bump = Math.sqrt(Math.max(0, 1 - u * u));
      const a = az + u * w, e = el + rand() * bump * w * 0.55 + (rand() - 0.5) * 0.01;
      const top = (e - el) / (w * 0.55 + 1e-3);
      clouds.push(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e), rand() * 1000, Math.min(1, top + 0.1), w);
    }
  }
  const nc = clouds.length / 6;
  const cA = new Float32Array(nc * 4), cB = new Float32Array(nc * 2);
  for (let i = 0; i < nc; i++) { cA.set(clouds.slice(i * 6, i * 6 + 4), i * 4); cB.set(clouds.slice(i * 6 + 4, i * 6 + 6), i * 2); }
  group.add(dabMesh(dabGeometry(nc, { aDir: [cA, 4], aTop: [cB, 2] }), dabMaterial(shared, {
    head: SKY + `in vec4 aDir; in vec2 aTop;`,
    body: /* glsl */ `
      void makeDab(inout Dab d) {
        vec4 r = hash4(aDir.w);
        vec3 v = normalize(aDir.xyz);
        // they drift, slowly, round the island
        float drift = uTime * 0.004;
        v.xz = mat2(cos(drift), -sin(drift), sin(drift), cos(drift)) * v.xz;
        d.pos = cameraPosition + v * 780.0;
        d.dir = normalize(cross(vec3(0.0, 1.0, 0.0), v) + vec3(0.0, (r.x - 0.5) * 0.6, 0.0));
        float s = aTop.y * 780.0 * (0.22 + 0.2 * r.y);
        d.size = vec2(s, s * 1.4);
        float sunward = max(dot(normalize(vec3(v.x, 0.0, v.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
        float lit = clamp(aTop.x * 0.9 + 0.25 * sunward, 0.0, 1.0);
        vec3 c = paint3(vec3(1.0, 0.98, 0.93), vec3(0.93, 0.9, 0.9), vec3(0.7, 0.74, 0.86), lit, r.z);
        d.c1 = jitter(c, r.yzw, 0.12);
        d.c2 = jitter(c * 1.03, r.wxy, 0.15);
        d.seed = aDir.w;
        d.lift = 0.0;
        d.spin = (r.w - 0.5) * 0.8;
      }`,
    minPx: [8, 12], maxPx: [700, 900], cells: [4, 2], depthTest: false, depthWrite: false,
  }), -8));
  return { group };
}

/**
 * The clouds the eye comes down through at the start: heaps of soft round dabs hung round the line of descent,
 * kept off the line of sight (clearOf), lit on top and cool underneath. As the eye passes, and as the descent
 * ends, they come apart stroke by stroke (uIntro: 0 at the top .. 1 landed).
 */
export function createIntroClouds(shared, place) {
  const rand = rng(77);
  const data = [];
  for (const [cx, cy, cz, sc, warm] of place) {
    const n = Math.round(70 + sc * 2.2);
    for (let i = 0; i < n; i++) {
      // an ellipsoid, flat beneath and heaped above
      let x, y, z;
      do { x = rand() * 2 - 1; y = rand() * 2 - 1; z = rand() * 2 - 1; } while (x * x + y * y + z * z > 1);
      y = y < 0 ? y * 0.35 : y;
      const px = cx + x * sc * 0.62, py = cy + y * sc * 0.36, pz = cz + z * sc * 0.34;
      data.push(px, py, pz, rand() * 1000, (y + 0.35) / 1.35, sc * (0.16 + 0.1 * rand()), warm);
    }
  }
  const n = data.length / 7;
  const a = new Float32Array(n * 4), b = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a.set(data.slice(i * 7, i * 7 + 4), i * 4); b.set(data.slice(i * 7 + 4, i * 7 + 7), i * 3); }
  const uIntro = { value: 0 };
  const mesh = dabMesh(dabGeometry(n, { aPos: [a, 4], aCl: [b, 3] }), dabMaterial(shared, {
    head: `in vec4 aPos; in vec3 aCl; uniform float uIntro;`,
    body: /* glsl */ `
      void makeDab(inout Dab d) {
        vec4 r = hash4(aPos.w);
        vec3 P = aPos.xyz + vec3(sin(uTime * 0.2 + r.x * 6.0), 0.0, cos(uTime * 0.17 + r.y * 6.0)) * 0.6;
        float dd = distance(P, cameraPosition);
        d.alive = smoothstep(6.0, 20.0, dd) * (1.0 - smoothstep(0.42 + 0.1 * r.z, 0.66, uIntro));
        if (d.alive <= 0.0) return;
        float sunward = max(dot(normalize(P - cameraPosition), uSunDir), 0.0);
        float lit = clamp(aCl.x * 0.95 + 0.15 * sunward, 0.0, 1.0);
        vec3 L = mix(vec3(1.0, 1.0, 0.98), vec3(1.0, 0.95, 0.88), aCl.z);
        vec3 c = paint3(L, vec3(0.9, 0.9, 0.93), vec3(0.72, 0.76, 0.88), lit, r.z);
        d.pos = P;
        d.dir = normalize(vec3(1.0, (r.x - 0.5) * 0.7, 0.0));
        d.size = vec2(aCl.y, aCl.y * (1.2 + 0.4 * r.w));
        d.c1 = jitter(c, r.yzw, 0.1);
        d.c2 = jitter(c * 1.03, r.wxy, 0.12);
        d.seed = aPos.w;
        d.lift = 0.0;
        d.spin = (r.w - 0.5) * 0.9;
      }`,
    uniforms: { uIntro },
    minPx: [6, 9], maxPx: [900, 1200], cells: [4, 2],
  }), 6);
  return { mesh, uIntro };
}
