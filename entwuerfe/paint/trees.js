// Trees and bushes of the island, painted: trunks are real shapes that carry an underpainting and bark strokes;
// every crown is a few lobes of leaf dabs, lit toward the sun and dark inside. Planted in loose groves as on the
// main page. After the autumn wood in Patch's oil-paint block (MIT).
import * as THREE from 'three';
import { COMMON } from './oilpaint/common.js';
import { dabMaterial, dabGeometry, dabMesh } from './oilpaint/dabs.js';
import { heightAt, gradAt, pathD, plateauMask, inFrontYard, free, solid, rng } from './layout.js';

const LEAF = /* glsl */ `
const vec3 LEAF_L[6] = vec3[6](vec3(0.6, 0.82, 0.38), vec3(0.48, 0.76, 0.4), vec3(1.0, 0.84, 0.9), vec3(1.0, 0.78, 0.3), vec3(0.44, 0.72, 0.44), vec3(1.0, 0.62, 0.3));
const vec3 LEAF_M[6] = vec3[6](vec3(0.28, 0.58, 0.24), vec3(0.2, 0.5, 0.28), vec3(0.9, 0.52, 0.66), vec3(0.85, 0.45, 0.16), vec3(0.16, 0.42, 0.3), vec3(0.86, 0.4, 0.2));
const vec3 LEAF_S[6] = vec3[6](vec3(0.08, 0.25, 0.21), vec3(0.06, 0.21, 0.22), vec3(0.5, 0.28, 0.42), vec3(0.42, 0.2, 0.17), vec3(0.04, 0.16, 0.19), vec3(0.45, 0.2, 0.16));
`;
const BARK = /* glsl */ `
vec3 bark(vec3 P, vec3 Nn, float r) {
  float lit = sunAt(P + Nn * 0.3) * clamp(dot(Nn, uSunDir) * 1.2 + 0.25, 0.0, 1.0);
  return paint3(vec3(0.8, 0.58, 0.4), vec3(0.46, 0.32, 0.25), vec3(0.2, 0.14, 0.19), lit, r);
}
`;
const KINDS = {
  round: { fam: 0, lobes: [[0, 3.1, 0, 1.55], [.95, 2.6, .35, 1.1], [-.85, 2.7, -.3, 1.15], [.1, 4.0, .1, 1.0], [-.2, 2.5, 1.0, .95]] },
  round2: { fam: 1, lobes: [[0, 2.7, 0, 1.45], [1.1, 2.4, -.2, 1.05], [-1.0, 2.5, .4, .95]] },
  blossom: { fam: 2, lobes: [[0, 3.1, 0, 1.55], [.95, 2.6, .35, 1.1], [-.85, 2.7, -.3, 1.15], [.1, 4.0, .1, 1.0], [-.2, 2.5, 1.0, .95]] },
  autumn: { fam: 3, lobes: [[0, 3.1, 0, 1.55], [.95, 2.6, .35, 1.1], [-.85, 2.7, -.3, 1.15], [.1, 4.0, .1, 1.0]] },
  fruit: { fam: 0, fruit: true, lobes: [[0, 2.9, 0, 1.45], [.9, 2.5, .3, 1.05], [-.8, 2.6, -.3, 1.0], [0, 3.75, .1, .95]] },
  pine: { fam: 4, pine: true },
  bush: { fam: 1, bush: true, lobes: [[0, .45, 0, .8], [.7, .35, .2, .62], [-.6, .3, -.2, .58]] },
};

export function createTrees(shared, mill) {
  const rand = rng(11);
  const placeOK = (x, z, r, yard = false) => {
    const h = heightAt(x, z);
    if (mill && Math.hypot(x - mill.x, z - mill.z) < 5.2 + r) return false;
    if (h < .62 || gradAt(x, z) > .7) return false;
    if (pathD(x, z) < 1.6 + r * .4 || Math.hypot(x, z) < 8) return false;
    if (!yard && inFrontYard(x, z)) return false;
    return free(x, z, r);
  };
  const list = [];
  const groves = [];
  for (let i = 0; i < 400 && groves.length < 11; i++) {
    const x = (rand() - .5) * 50, z = (rand() - .5) * 50;
    if (placeOK(x, z, 2) && groves.every((g) => Math.hypot(g[0] - x, g[1] - z) > 8)) groves.push([x, z]);
  }
  for (let i = 0; i < 4000 && list.length < 42; i++) {
    const gv = groves[i % groves.length], lone = rand() < .15;
    const x = lone ? (rand() - .5) * 50 : gv[0] + (rand() + rand() - 1) * 6, z = lone ? (rand() - .5) * 50 : gv[1] + (rand() + rand() - 1) * 6;
    if (!placeOK(x, z, 1.4)) continue;
    if (z > 3 && Math.abs(x) < 20 && rand() < .9) continue;
    const r = rand(), onPlat = plateauMask(x, z) > .9;
    const kind = onPlat ? (r < .65 ? 'pine' : 'round2') : r < .38 ? 'round' : r < .58 ? 'round2' : r < .74 ? 'fruit' : r < .86 ? 'pine' : r < .93 ? 'blossom' : 'autumn';
    list.push({ x, z, y: heightAt(x, z) - .1, s: .62 + rand() * .62, rot: rand() * 6, kind });
    solid(x, z, .75);
  }
  for (let i = 0; i < 3000 && list.filter((t) => t.kind === 'bush').length < 26; i++) {
    const x = (rand() - .5) * 54, z = (rand() - .5) * 54;
    if (!placeOK(x, z, .9)) continue;
    const s = .6 + rand() * .6;
    list.push({ x, z, y: heightAt(x, z) - .05, s, rot: rand() * 6, kind: 'bush' });
    solid(x, z, .7, s * 1.1);
  }

  const wood = { position: [], normal: [], index: [] };
  const barkDabs = [], leafDabs = [], balls = [];
  const v = new THREE.Vector3();
  const tube = (x, y, z, r0, r1, h, sides = 8) => {
    const base = wood.position.length / 3;
    for (let k = 0; k <= 3; k++) {
      const u = k / 3, r = r0 + (r1 - r0) * u;
      for (let s = 0; s < sides; s++) {
        const a = s / sides * Math.PI * 2;
        wood.position.push(x + Math.cos(a) * r, y + u * h, z + Math.sin(a) * r);
        wood.normal.push(Math.cos(a), 0, Math.sin(a));
      }
    }
    for (let k = 0; k < 3; k++) for (let s = 0; s < sides; s++) {
      const a = base + k * sides + s, c = base + k * sides + (s + 1) % sides;
      wood.index.push(a, a + sides, c, c, a + sides, c + sides);
    }
    // bark: strokes up the trunk
    for (let k = 0; k < Math.round(18 + h * r0 * 30); k++) {
      const u = rand(), a = rand() * Math.PI * 2, r = r0 + (r1 - r0) * u;
      barkDabs.push(x + Math.cos(a) * r, y + u * h, z + Math.sin(a) * r, Math.cos(a), 0, Math.sin(a), rand() * 1000, Math.min(.22, r * .8), .5 + rand() * .5);
    }
  };
  const lobe = (cx, cy, cz, lr, fam, centre, opts = {}) => {
    balls.push(cx, cy, cz, lr);
    const n = Math.ceil(lr * lr * (opts.bush ? 90 : 105));
    for (let k = 0; k < n; k++) {
      const d = v.set(rand() - .5, rand() - .5, rand() - .5).normalize().add(new THREE.Vector3(0, .12, 0)).normalize().clone();
      const reach = lr * (.72 + rand() * .38);
      const px = cx + d.x * reach, py = cy + d.y * reach * .9, pz = cz + d.z * reach;
      const nn = d.clone().multiplyScalar(.6).addScaledVector(new THREE.Vector3(px - centre.x, py - centre.y, pz - centre.z).normalize(), .5).normalize();
      const f = opts.fruit && rand() < .07 ? 5 : rand() < .1 ? (fam === 0 ? 1 : fam === 1 ? 0 : fam) : fam;
      leafDabs.push(px, py, pz, nn.x, nn.y, nn.z, rand() * 1000, lr * (opts.bush ? .3 : .26) * (1 + rand() * .5) * (f === 5 ? .5 : 1), f, 0);
    }
    for (let k = 0; k < 2; k++) leafDabs.push(cx + (rand() - .5) * lr * .4, cy - lr * .15 * k, cz + (rand() - .5) * lr * .4, 0, -1, 0, rand() * 1000, lr * 1.2, fam, 1);
  };

  for (const t of list) {
    const K = KINDS[t.kind], s = t.s;
    const centre = new THREE.Vector3(t.x, t.y + (K.bush ? .4 : K.pine ? 3 : 3) * s, t.z);
    if (K.pine) {
      tube(t.x, t.y, t.z, .34 * s, .2 * s, 2.6 * s, 7);
      for (let k = 0; k < 4; k++) {
        const r = (1.5 - k * .3) * s, y = t.y + (1.0 + k * .85) * s, h = 1.6 * s;
        balls.push(t.x, y + h * .4, t.z, r * .8);
        const n = Math.ceil(r * h * 46);
        for (let j = 0; j < n; j++) {
          const a = rand() * Math.PI * 2, u = Math.pow(rand(), .7);   // u: 0 at the tip .. 1 at the skirt
          const rr = r * u * (.92 + rand() * .16), py = y + h * (1 - u);
          const nn = new THREE.Vector3(Math.cos(a) * h, r, Math.sin(a) * h).normalize();
          leafDabs.push(t.x + Math.cos(a) * rr, py, t.z + Math.sin(a) * rr, nn.x, nn.y, nn.z, rand() * 1000, (.22 + rand() * .14) * s, 4, 0);
        }
        leafDabs.push(t.x, y + h * .2, t.z, 0, -1, 0, rand() * 1000, r * 1.1, 4, 1);
      }
      continue;
    }
    if (!K.bush) tube(t.x, t.y, t.z, .34 * s, .2 * s, 2.6 * s, 8);
    const c = Math.cos(t.rot), sn = Math.sin(t.rot);
    for (const [lx, ly, lz, lr] of K.lobes) {
      const x = t.x + (lx * c - lz * sn) * s, z = t.z + (lx * sn + lz * c) * s;
      lobe(x, t.y + ly * s * (K.bush ? 1 : .95), z, lr * s * 1.05, K.fam, centre, K);
    }
  }

  // ---- the trunks' underpainting ----
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wood.position, 3));
  wg.setAttribute('normal', new THREE.Float32BufferAttribute(wood.normal, 3));
  wg.setIndex(wood.index);
  const woodMesh = new THREE.Mesh(wg, new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: shared,
    vertexShader: `${COMMON}
      out vec3 vWorld; out vec3 vN;
      void main() { vWorld = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `${COMMON}
      ${BARK}
      in vec3 vWorld; in vec3 vN;
      layout(location = 0) out vec4 outC;
      void main() { vec3 Nn = normalize(vN); outC = vec4(hazed(bark(vWorld, Nn, 0.5) * 0.75, vWorld), 1.0); }`,
  }));
  woodMesh.frustumCulled = false;

  // ---- bark ----
  const nb = barkDabs.length / 9;
  const bp = new Float32Array(nb * 3), bn = new Float32Array(nb * 3), bx = new Float32Array(nb * 3);
  for (let i = 0; i < nb; i++) for (let k = 0; k < 3; k++) { bp[i * 3 + k] = barkDabs[i * 9 + k]; bn[i * 3 + k] = barkDabs[i * 9 + 3 + k]; bx[i * 3 + k] = barkDabs[i * 9 + 6 + k]; }
  const barkMesh = dabMesh(dabGeometry(nb, { aPos: [bp, 3], aNrm: [bn, 3], aData: [bx, 3] }), dabMaterial(shared, {
    head: BARK + `in vec3 aPos; in vec3 aNrm; in vec3 aData;`,
    body: /* glsl */ `
      void makeDab(inout Dab d) {
        vec4 r = hash4(aData.x);
        vec3 Nn = normalize(aNrm);
        vec3 c = jitter(bark(aPos, Nn, r.x), r.yzw, 0.6);
        d.pos = aPos; d.dir = vec3(0.0, 1.0, 0.0);
        d.size = vec2(aData.y, aData.z);
        d.c1 = hazed(c, aPos); d.c2 = hazed(jitter(c * 1.2, r.wxy, 0.5), aPos);
        d.seed = aData.x; d.lift = 0.5; d.turnabout = 1.0;
      }`,
    minPx: [3, 8], maxPx: [120, 400], cells: [0, 4],
  }), 3);

  // ---- leaves ----
  const nl = leafDabs.length / 10;
  const lp = new Float32Array(nl * 3), ln = new Float32Array(nl * 3), lx = new Float32Array(nl * 4);
  for (let i = 0; i < nl; i++) {
    for (let k = 0; k < 3; k++) { lp[i * 3 + k] = leafDabs[i * 10 + k]; ln[i * 3 + k] = leafDabs[i * 10 + 3 + k]; }
    for (let k = 0; k < 4; k++) lx[i * 4 + k] = leafDabs[i * 10 + 6 + k];
  }
  const leafMesh = dabMesh(dabGeometry(nl, { aPos: [lp, 3], aNrm: [ln, 3], aData: [lx, 4] }), dabMaterial(shared, {
    head: LEAF + `in vec3 aPos; in vec3 aNrm; in vec4 aData;`,
    body: /* glsl */ `
      void makeDab(inout Dab d) {
        vec4 r = hash4(aData.x), q = hash4(aData.x + 271.3);
        vec3 toEye = cameraPosition - aPos;
        float dist = length(toEye);
        float gust = gustAt(aPos.xz);
        vec3 P = aPos;
        float high = clamp((P.y - heightAt(P.xz)) / 5.0, 0.0, 1.0);
        P.xz += uWind.xy * (gust * 0.12 + sin(uTime * (1.1 + r.x) + r.y * 30.0) * (0.02 + 0.05 * gust)) * high;
        P.y += sin(uTime * (1.7 + r.z) + r.w * 30.0) * (0.01 + 0.03 * gust) * high;
        vec3 Nn = aNrm, view = -toEye / dist;
        // the painter leaves out what would hide the islander: a way kept clear from the eye to him
        vec3 seg = uFocus + vec3(0.0, 1.2, 0.0) - cameraPosition;
        float L = length(seg), t = dot(P - cameraPosition, seg / L);
        if (t > 0.0 && t < L - 1.0) d.alive = smoothstep(1.3, 2.6, length(P - cameraPosition - seg / L * t));
        if (d.alive <= 0.0) return;
        int k = int(aData.z + 0.5);
        vec3 c;
        if (aData.w > 0.5) c = mix(LEAF_S[k] * 0.7, vec3(0.08, 0.14, 0.18), 0.25);
        else {
          float sun = mix(0.45, 1.0, sunAt(P + Nn * 0.6));
          float x = sun * clamp(0.52 + 0.5 * dot(Nn, uSunDir), 0.0, 1.0);
          x *= mix(0.6, 1.0, smoothstep(-0.7, 0.1, Nn.y));
          c = paint3(LEAF_L[k], LEAF_M[k], LEAF_S[k], x, r.x);
          if (q.x < gust * 0.2) c = mix(c, vec3(0.95, 1.0, 0.75), 0.3 * sun);
        }
        c = jitter(c, r.yzw, aData.w > 0.5 ? 0.3 : 0.5);
        vec3 round_ = cross(Nn, view);
        d.dir = dot(round_, round_) > 1e-4 ? normalize(round_) : vec3(0.0, 1.0, 0.0);
        d.spin = (q.y - 0.5) * 2.0 + sin(uTime * 3.0 + r.w * 50.0) * 0.4 * gust;
        d.pos = P;
        float s = aData.y;
        d.size = vec2(s, s * (aData.w > 0.5 ? 1.2 : 1.4 + 0.5 * q.z));
        if (k == 4 && aData.w < 0.5) { d.size = vec2(s * 0.6, s * 1.6); d.dir = normalize(vec3(Nn.x, -0.8, Nn.z)); d.spin = (q.y - 0.5) * 0.4; }
        d.c1 = hazed(c, P);
        d.c2 = hazed(jitter(c * 1.16, q.zxy, 0.6), P);
        d.seed = aData.x;
        d.lift = aData.w > 0.5 ? -0.2 : 0.5;
        d.turnabout = 1.0;
      }`,
    minPx: [4, 7], maxPx: [64, 100], cells: [4, 2],
  }), 4);

  // ---- what stands in the sun's way ----
  const still = new THREE.Group();
  const black = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  still.add(new THREE.Mesh(wg, black));
  const bm = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), black, balls.length / 4);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < balls.length / 4; i++) { const r = balls[i * 4 + 3] * .85; m4.makeScale(r, r * .85, r).setPosition(balls[i * 4], balls[i * 4 + 1], balls[i * 4 + 2]); bm.setMatrixAt(i, m4); }
  still.add(bm);

  const group = new THREE.Group();
  group.add(woodMesh, barkMesh, leafMesh);
  return { group, still, counts: { trees: list.length, bark: nb, leaves: nl } };
}
