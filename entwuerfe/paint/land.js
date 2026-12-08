// The island's ground and the sea round it, in paint. The maps (height; and what lies where: path, sand, meadow,
// paving) are worked out once from layout.js; every dab of grass, path, sand and water reads them.
import * as THREE from 'three';
import { COMMON, EXTENT, LAND_RES } from './oilpaint/common.js';
import { groundRings } from './oilpaint/ground.js';
import { heightAt, pathD, fbm, smooth, gradAt } from './layout.js';

const N = LAND_RES;
const heights = new Float32Array(N * N);
const land = new Uint8Array(N * N * 4);

export function prepareLand() {
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = -EXTENT + (i / (N - 1)) * 2 * EXTENT, z = -EXTENT + (j / (N - 1)) * 2 * EXTENT;
      const h = heightAt(x, z), k = (i + j * N) * 4;
      heights[i + j * N] = h;
      const n2 = fbm(x * .5 + 9, z * .5);
      const pd = Math.hypot(x, z) < 34 ? pathD(x, z) : 99;
      land[k] = Math.round(255 * smooth(.95, .45, pd + (n2 - .5) * .4));                 // r: trodden path
      land[k + 1] = Math.round(255 * smooth(.62, .32, h + (n2 - .5) * .12));             // g: sand
      land[k + 2] = Math.round(255 * fbm(x * .11, z * .11));                             // b: meadow, lush .. dry
      const r = Math.hypot(x, z);
      // a: paving (the plaza: 1) or rock on the plateau's steep flanks (up to .5 by steepness)
      const rock = r < 34 && h > .1 ? smooth(1.1, 1.9, gradAt(x, z)) : 0;
      land[k + 3] = r < 5.9 ? 255 : Math.round(255 * .5 * rock);
    }
  }
}

export function createLand(shared) {
  const tHeight = new THREE.DataTexture(heights, N, N, THREE.RedFormat, THREE.FloatType);
  tHeight.minFilter = tHeight.magFilter = THREE.LinearFilter; tHeight.needsUpdate = true;
  const tLand = new THREE.DataTexture(land, N, N);
  tLand.minFilter = tLand.magFilter = THREE.LinearFilter; tLand.needsUpdate = true;
  shared.tHeight.value = tHeight; shared.tLand.value = tLand;

  // ---- the underpainting: what shows between the dabs, laid in broadly ----
  const seg = 320;
  const geometry = new THREE.PlaneGeometry(2 * EXTENT, 2 * EXTENT, seg, seg).rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, Math.max(heightAt(pos.getX(i), pos.getZ(i)), 0) - .05);
  const under = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: shared,
    vertexShader: /* glsl */ `${COMMON}
      out vec3 vWorld;
      void main() { vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }`,
    fragmentShader: /* glsl */ `${COMMON}
      ${GROUND}
      in vec3 vWorld;
      layout(location = 0) out vec4 outC;
      void main() {
        vec2 sq = floor(vWorld.xz / 0.4 + (texture(tNoise, vWorld.xz / 2.3).rg - 0.5) * 1.8) * 0.4;
        float h = heightAt(sq);
        vec3 c;
        if (h < 0.03) c = seaColour(-h, sq, 0.5) * 0.8;
        else {
          float lit = step(0.5, woodSunAt(vec3(sq.x, h + 0.25, sq.y)));
          c = groundColour(sq, h, lit, 0.5, 0.5) * 0.72;
        }
        outC = vec4(hazed(c, vWorld), 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, under);
  mesh.frustumCulled = false;
  // the far sea, out to the horizon
  const far = new THREE.Mesh(new THREE.RingGeometry(EXTENT * 0.98, 1200, 64, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, uniforms: shared,
    vertexShader: /* glsl */ `${COMMON}
      out vec3 vWorld;
      void main() { vWorld = position + vec3(0.0, -0.06, 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }`,
    fragmentShader: /* glsl */ `${COMMON}
      ${GROUND}
      in vec3 vWorld;
      layout(location = 0) out vec4 outC;
      void main() { outC = vec4(hazed(seaColour(4.0, vWorld.xz, 0.5) * 0.8, vWorld), 1.0); }`,
  }));
  far.frustumCulled = false;

  // ---- the carpet: grass, path, sand and paving, in flat dabs that lie on the ground ----
  const carpet = groundRings(shared, { head: GROUND, body: CARPET, per: 3, n: 160, cell0: 0.16, levels: 6, minPx: [5, 9], maxPx: [4000, 4000], cells: [0, 8] });
  // ---- the sea: long flat strokes lying with the swell ----
  const sea = groundRings(shared, { head: GROUND, body: SEA, per: 2, n: 128, cell0: 0.3, levels: 6, minPx: [5, 10], maxPx: [4000, 4000], cells: [0, 4] });
  // ---- tufts of grass and flowers that stand up out of the meadow ----
  const growth = groundRings(shared, { head: GROUND, body: GROWTH, per: 5, n: 96, cell0: 0.34, levels: 4, minPx: [2.5, 10], maxPx: [60, 360], cells: [0, 4] });

  const group = new THREE.Group();
  group.add(mesh, far, carpet.group, sea.group, growth.group);
  return { group, follow(x, z) { carpet.follow(x, z); sea.follow(x, z); growth.follow(x, z); } };
}

// colours of the ground, as paint: meadow, path, sand, paving, rock; and of the water by its depth
export const GROUND = /* glsl */ `
vec3 groundColour(vec2 xz, float h, float lit, float r, float q) {
  vec4 m = texture(tLand, landUv(xz));
  float patch_ = texture(tNoise, xz / 11.0).r;
  // meadow: three greens, warmer and drier where the meadow map says so
  vec3 gL = mix(vec3(0.56, 0.78, 0.36), vec3(0.8, 0.82, 0.46), smoothstep(0.55, 0.8, m.b + (patch_ - 0.5) * 0.3));
  vec3 gM = mix(vec3(0.26, 0.52, 0.26), vec3(0.46, 0.56, 0.28), smoothstep(0.55, 0.8, m.b));
  vec3 gS = vec3(0.11, 0.27, 0.22);
  vec3 c = paint3(gL, gM, gS, lit, r);
  // a dab of a neighbouring green now and then
  if (q > 0.86) c = paint3(vec3(0.95, 0.92, 0.5), vec3(0.58, 0.66, 0.3), vec3(0.16, 0.3, 0.2), lit, r);
  vec3 path = paint3(vec3(0.95, 0.78, 0.52), vec3(0.74, 0.55, 0.36), vec3(0.36, 0.26, 0.27), lit, r);
  vec3 sand = paint3(vec3(1.0, 0.92, 0.7), vec3(0.88, 0.74, 0.52), vec3(0.52, 0.44, 0.45), lit, r);
  vec3 wet = paint3(vec3(0.85, 0.7, 0.5), vec3(0.66, 0.52, 0.38), vec3(0.36, 0.3, 0.34), lit, r);
  vec3 pave = paint3(vec3(0.98, 0.9, 0.76), vec3(0.8, 0.7, 0.58), vec3(0.42, 0.38, 0.42), lit, r);
  vec3 rock = paint3(vec3(0.86, 0.66, 0.45), vec3(0.6, 0.45, 0.33), vec3(0.3, 0.22, 0.26), lit, r);
  c = mix(c, path, step(q * 0.6 + 0.3, m.r));
  c = mix(c, sand, step(q * 0.5 + 0.25, m.g));
  c = mix(c, wet, step(h, 0.16 + (q - 0.5) * 0.08));
  if (m.a > 0.97) c = pave * (q > 0.5 ? 1.0 : 0.9);
  else if (m.a < 0.55) c = mix(c, rock, step(q * 0.5 + 0.2, m.a * 2.0));
  return c;
}
// water by depth: turquoise over the sandy shelf, deeper blue beyond; the sky in it where it faces away
vec3 seaColour(float depth, vec2 xz, float r) {
  vec3 shallowL = vec3(0.5, 0.95, 0.86), midL = vec3(0.22, 0.72, 0.86), deepL = vec3(0.16, 0.42, 0.76);
  vec3 c = mix(shallowL, midL, smoothstep(0.0, 1.1, depth));
  c = mix(c, deepL, smoothstep(1.1, 3.2, depth));
  return c * (0.92 + 0.16 * r);
}
`;

const CARPET = /* glsl */ `
void makeDab(inout Dab d) {
  vec2 cell; float sub;
  if (!ringCell(0.0, true, cell, sub)) { d.alive = 0.0; return; }
  vec4 r = hash4(cell, sub * 3.0 + 1.0);
  vec4 q = hash4(cell + 31.7, sub + 11.0);
  vec2 xz = (cell + r.xy) * uCell0;
  float h = heightAt(xz);
  if (h < 0.02) { d.alive = 0.0; return; }
  float lod;
  d.alive = ringGrow(distance(xz, cameraPosition.xz), lod);
  if (d.alive <= 0.0) return;
  vec3 P = vec3(xz.x, h, xz.y);
  vec3 Nn = normalAt(xz);
  vec4 m = texture(tLand, landUv(xz));
  float lit = woodSunAt(P + vec3(0.0, 0.25, 0.0)) * clamp(dot(Nn, uSunDir) * 2.2, 0.0, 1.0);
  vec3 c1 = groundColour(xz, h, lit, q.y, q.x);
  vec3 c2 = groundColour(xz, h, lit, q.w, fract(q.x * 7.3));
  c1 = jitter(c1, r.wzy, 0.45);
  c2 = jitter(c2 * 1.08, q.wzy, 0.5);
  // grass lies every which way in tufts; a path is worn along its length; paving is laid in rings
  float a = (texture(tNoise, xz / 5.3).a * 1.3 + q.y * 0.7) * TAU;
  if (m.a > 0.97) a = atan(xz.y, xz.x) + 1.5708 + (q.y - 0.5) * 0.5;
  d.dir = vec3(cos(a), 0.0, sin(a));
  d.pos = P;
  d.size = uCell0 * vec2(1.1 + 0.5 * r.z, 1.7 + 0.9 * r.w) * lod;
  d.c1 = hazed(c1, P);
  d.c2 = hazed(c2, P);
  d.seed = dot(cell, vec2(1.0, 57.0)) + sub * 0.37;
  d.turnabout = 1.0;
  d.lie = 1.0;
  d.nrm = Nn;
  d.height = (0.03 + 0.06 * q.z) * pow(lod, 0.35);
  d.glaze = 1.0;
}
`;

const SEA = /* glsl */ `
void makeDab(inout Dab d) {
  vec2 cell; float sub;
  if (!ringCell(90.0, true, cell, sub)) { d.alive = 0.0; return; }
  vec4 r = hash4(cell, sub * 5.0 + 90.0);
  vec4 q = hash4(cell + 13.1, sub + 97.0);
  vec2 xz = (cell + r.xy) * uCell0;
  float h = heightAt(xz);
  if (h > 0.03) { d.alive = 0.0; return; }
  float lod;
  d.alive = ringGrow(distance(xz, cameraPosition.xz), lod);
  if (d.alive <= 0.0) return;
  float depth = -h;
  vec3 P = vec3(xz.x, 0.0, xz.y);
  // the swell: bands that roll toward the shore and a slow shimmer over them
  float swell = sin(dot(xz, vec2(0.38, 0.92)) * 0.9 - uTime * 1.2 + texture(tNoise, xz / 17.0).r * 6.0);
  float shimmer = texture(tNoise, xz / 7.0 + vec2(uTime * 0.02, -uTime * 0.015)).g;
  vec3 c = seaColour(depth, xz, q.y);
  vec3 toEye = normalize(cameraPosition - P);
  // where the water tips away from the eye it gives back the sky; on the near side of a swell, its own depth
  float sky = pow(1.0 - toEye.y, 3.0) * 0.5 + smoothstep(0.55, 0.95, swell) * 0.18;
  c = mix(c, vec3(0.84, 0.94, 1.0), sky * (0.6 + 0.4 * q.x));
  c = mix(c, c * vec3(0.82, 0.88, 0.95), smoothstep(0.2, -0.8, swell) * 0.35);
  // the sun's glitter: a few strokes nearly white
  vec3 hv = normalize(uSunDir + toEye);
  float glint = pow(max(hv.y, 0.0), 40.0) * step(0.7, shimmer + q.z * 0.35);
  c = mix(c, vec3(1.0, 0.97, 0.86), clamp(glint * 1.5, 0.0, 0.9));
  // foam along the shore
  float foam = smoothstep(0.2, 0.05, depth + (q.w - 0.5) * 0.12 + 0.05 * sin(uTime * 1.4 + dot(xz, vec2(1.3, 0.7))));
  c = mix(c, vec3(1.0, 0.99, 0.95), foam * step(0.25, q.x));
  c = jitter(c, r.wzy, 0.25);
  // strokes lie along the swell's crest, the length of the shore
  float a = atan(0.92, -0.38) + (q.y - 0.5) * 0.35 + (texture(tNoise, xz / 23.0).b - 0.5) * 0.8;
  d.dir = vec3(cos(a), 0.0, sin(a));
  d.pos = P;
  d.size = uCell0 * vec2(0.9 + 0.4 * r.z, 2.6 + 1.6 * r.w) * lod;
  d.c1 = hazed(c, P);
  d.c2 = hazed(mix(c * 1.1, vec3(0.92, 0.98, 1.0), 0.25 + 0.3 * foam), P);
  d.seed = dot(cell, vec2(1.0, 57.0)) + sub * 0.37 + 0.21;
  d.turnabout = 1.0;
  d.lie = 1.0;
  d.nrm = vec3(0.0, 1.0, 0.0);
  d.height = (0.01 + 0.04 * q.z) * pow(lod, 0.35);
}
`;

const GROWTH = /* glsl */ `
void makeDab(inout Dab d) {
  vec2 cell; float sub;
  if (!ringCell(40.0, false, cell, sub)) { d.alive = 0.0; return; }
  vec4 r = hash4(cell, 40.0);
  vec4 q = hash4(cell + 17.3, 51.0);
  vec4 f = hash4(cell + sub * 7.7 + 3.1, sub * 13.0 + 3.0);
  vec2 foot = (cell + r.xy) * uCell0;
  float h0 = heightAt(foot);
  vec4 m = texture(tLand, landUv(foot));
  // only in the meadow: not on the paths, the sand, the paving or rock
  if (h0 < 0.5 || m.r > 0.35 || m.g > 0.3 || m.a > 0.02) { d.alive = 0.0; return; }
  float lod;
  d.alive = ringGrow(distance(foot, cameraPosition.xz), lod);
  if (d.alive <= 0.0) return;
  float drift = smoothstep(0.4, 0.68, texture(tNoise, foot / 21.0).a);
  if (q.x > 0.18 + 0.75 * drift) { d.alive = 0.0; return; }
  float big = min(pow(lod, 0.6), 2.2);
  float a = (sub + f.x) / 5.0 * TAU + r.z * TAU;
  vec2 fan = vec2(cos(a), sin(a));
  vec2 xz = foot + fan * 0.04 * big;
  vec3 P = vec3(xz.x, heightAt(xz), xz.y);
  float gust = gustAt(xz);
  float lit = sunAt(P + vec3(0.0, 0.3, 0.0));
  // a few tufts carry flowers: the top flick is a blot of colour
  bool flower = q.y < 0.16 && sub > 3.5;
  vec3 c = paint3(vec3(0.72, 0.92, 0.36), vec3(0.34, 0.62, 0.24), vec3(0.12, 0.3, 0.22), lit, f.w);
  if (q.z > 0.7) c = paint3(vec3(0.92, 0.9, 0.44), vec3(0.6, 0.64, 0.26), vec3(0.18, 0.28, 0.2), lit, f.w);
  if (flower) {
    float k = fract(q.w * 5.0);
    vec3 fl = k < 0.3 ? vec3(1.0, 0.5, 0.66) : k < 0.55 ? vec3(1.0, 0.86, 0.3) : k < 0.8 ? vec3(1.0, 0.98, 0.94) : vec3(0.76, 0.56, 1.0);
    c = paint3(fl, fl * 0.78, fl * vec3(0.4, 0.38, 0.5), lit, f.w);
  }
  c = jitter(c, f.zwx, 0.5);
  float sway = sin(uTime * (1.6 + f.z) + f.w * 40.0) * (0.04 + 0.1 * gust);
  vec2 lean = fan * (0.12 + 0.4 * f.y) + uWind.xy * (0.08 + 0.5 * gust + sway);
  d.dir = normalize(vec3(lean.x, 1.0, lean.y));
  d.pos = P - vec3(0.0, 0.02, 0.0);
  float tall = mix(0.28, 0.55, f.z);
  d.size = flower ? vec2(0.13, 0.13) * big : vec2(0.05 * big * (0.8 + 0.5 * f.x), tall);
  if (flower) { d.pos.y += tall * 0.85; d.base = 0.0; d.cell = 4.0 + floor(f.y * 1.99); }
  else { d.base = 1.0; d.cell = floor(f.y * 2.99); }
  d.c1 = hazed(c, P);
  d.c2 = hazed(jitter(c * 1.2, f.xzy, 0.8), P);
  d.seed = dot(cell, vec2(1.0, 57.0)) + sub * 0.37 + 0.5;
  d.lift = 0.25;
}
`;
