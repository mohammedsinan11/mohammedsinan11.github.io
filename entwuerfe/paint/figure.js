// The islander from the main page (big head, short body, striped tee), painted: every part is a plain shape that
// carries an underpainting in its own three mixes, and a few hundred strokes are pinned to its surfaces and carried
// with it as it walks (oilpaint/pins.js). The face is left in smooth paint, as a painter would, so it stays readable.
// The windmill's sails are done the same way, since they turn.
import * as THREE from 'three';
import { COMMON } from './oilpaint/common.js';
import { pinDabs } from './oilpaint/pins.js';

export const PAL = {
  skin: [[1.0, 0.86, 0.74], [0.92, 0.66, 0.55], [0.56, 0.36, 0.4]],
  hair: [[0.56, 0.36, 0.22], [0.34, 0.21, 0.15], [0.14, 0.09, 0.11]],
  teal: [[0.38, 0.84, 0.76], [0.2, 0.6, 0.58], [0.08, 0.3, 0.38]],
  cream: [[1.0, 0.97, 0.9], [0.84, 0.8, 0.76], [0.46, 0.45, 0.55]],
  shorts: [[0.38, 0.52, 0.86], [0.22, 0.32, 0.62], [0.1, 0.14, 0.34]],
  shoe: [[1.0, 0.44, 0.3], [0.82, 0.28, 0.22], [0.42, 0.13, 0.18]],
  sole: [[1.0, 0.97, 0.92], [0.84, 0.8, 0.76], [0.46, 0.45, 0.55]],
  dark: [[0.17, 0.14, 0.13], [0.12, 0.1, 0.1], [0.06, 0.05, 0.08]],
  white: [[1.0, 1.0, 1.0], [0.95, 0.95, 0.95], [0.8, 0.8, 0.85]],
  blush: [[1.0, 0.62, 0.58], [0.92, 0.5, 0.5], [0.52, 0.3, 0.36]],
  mouth: [[0.55, 0.24, 0.2], [0.42, 0.18, 0.16], [0.24, 0.1, 0.12]],
  cloth: [[1.0, 0.97, 0.9], [0.84, 0.8, 0.76], [0.48, 0.46, 0.56]],
  wood: [[0.72, 0.5, 0.33], [0.5, 0.34, 0.24], [0.22, 0.15, 0.18]],
};
const NAMES = Object.keys(PAL);

/** Smooth paint in three mixes, lit by the sun; stripes: a second palette in bands along the part's own y. */
export function paintMat(shared, pal, stripes = null) {
  const v3 = (c) => new THREE.Vector3(...c);
  const p = PAL[pal], q = stripes ? PAL[stripes.pal] : p;
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { ...shared, uL: { value: v3(p[0]) }, uM: { value: v3(p[1]) }, uS: { value: v3(p[2]) }, uL2: { value: v3(q[0]) }, uM2: { value: v3(q[1]) }, uS2: { value: v3(q[2]) }, uBand: { value: stripes ? stripes.band : 0 } },
    vertexShader: /* glsl */ `${COMMON}
      out vec3 vWorld; out vec3 vN; out float vY;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vY = position.y; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `${COMMON}
      uniform vec3 uL, uM, uS, uL2, uM2, uS2; uniform float uBand;
      in vec3 vWorld; in vec3 vN; in float vY;
      layout(location = 0) out vec4 outC;
      void main() {
        vec3 Nn = normalize(vN);
        float lit = sunAt(vWorld + Nn * 0.08) * clamp(dot(Nn, uSunDir) * 0.85 + 0.42, 0.0, 1.0);
        bool alt = uBand > 0.0 && mod(floor(vY / uBand), 2.0) > 0.5;
        vec3 c = alt ? paint3(uL2, uM2, uS2, lit, 0.5) : paint3(uL, uM, uS, lit, 0.5);
        c += uBounce * max(-Nn.y, 0.0) * (1.0 - lit);
        c = mix(c, c * vec3(0.86, 0.92, 1.18), (1.0 - lit) * max(Nn.y, 0.0) * 0.5);
        outC = vec4(hazed(c, vWorld), 1.0);
      }`,
  });
}

export function createFigure(shared) {
  const player = new THREE.Group();
  const parts = [];       // { mesh, count, pal, size, dir, accept }
  const mats = {};
  const mat = (pal, stripes) => { const k = pal + (stripes ? '/s' : ''); return mats[k] ??= paintMat(shared, pal, stripes); };
  const mesh = (geo, pal, parent, x = 0, y = 0, z = 0, pins = 0, opts = {}) => {
    const o = new THREE.Mesh(geo, mat(pal, opts.stripes));
    o.position.set(x, y, z); o.layers.enable(1); parent.add(o);
    if (pins) parts.push({ mesh: o, count: pins, pal: opts.pinPal ?? pal, size: opts.size ?? [.05, .09], dir: opts.dir ?? 'y', accept: opts.accept, stripes: opts.stripes });
    return o;
  };
  const lathe = (pts, seg = 28) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg);

  const rig = new THREE.Group(); player.add(rig);
  const hips = new THREE.Group(); hips.position.y = .42; rig.add(hips);
  mesh(lathe([[0, -.08], [.27, -.07], [.33, .04], [.33, .16], [.3, .2], [0, .2]]), 'shorts', hips, 0, 0, 0, 60, { size: [.06, .1] });
  const torso = new THREE.Group(); torso.position.y = .18; hips.add(torso);
  mesh(lathe([[0, 0], [.335, 0], [.345, .08], [.33, .3], [.27, .46], [.15, .53], [0, .54]]), 'teal', torso, 0, 0, 0, 170, { stripes: { pal: 'cream', band: .0675 }, size: [.05, .1], dir: 'round' });
  mesh(new THREE.TorusGeometry(.15, .045, 8, 24).rotateX(Math.PI / 2), 'teal', torso, 0, .52, 0, 16, { size: [.03, .06], dir: 'round' });
  const arms = [-1, 1].map((sd) => {
    const sh = new THREE.Group(); sh.position.set(sd * .3, .42, 0); sh.rotation.z = sd * .32; torso.add(sh);
    mesh(new THREE.SphereGeometry(.12, 16, 12), 'teal', sh, 0, -.04, 0, 20, { size: [.04, .07] }).scale.set(1, 1.1, 1);
    mesh(new THREE.CapsuleGeometry(.075, .16, 4, 10), 'skin', sh, 0, -.2, 0, 16, { size: [.035, .07] });
    mesh(new THREE.SphereGeometry(.095, 14, 10), 'skin', sh, 0, -.33, 0, 10, { size: [.035, .05] });
    return sh;
  });
  const legs = [-1, 1].map((sd) => {
    const lg = new THREE.Group(); lg.position.set(sd * .14, 0, 0); hips.add(lg);
    mesh(new THREE.CapsuleGeometry(.085, .14, 4, 10), 'skin', lg, 0, -.17, 0, 14, { size: [.035, .07] });
    mesh(new THREE.SphereGeometry(.13, 16, 12), 'shoe', lg, 0, -.33, .05, 30, { size: [.05, .08], dir: 'z' }).scale.set(.95, .7, 1.35);
    mesh(new THREE.CylinderGeometry(.12, .12, .04, 16), 'sole', lg, 0, -.4, .05).scale.set(.95, 1, 1.35);
    return lg;
  });
  const head = new THREE.Group(); head.position.y = .56; torso.add(head);
  // the face is kept clear of strokes
  const face = (p) => !(p.z > .3 && p.y > -.32 && p.y < .14 && Math.abs(p.x) < .46);
  mesh(new THREE.SphereGeometry(.6, 36, 28), 'skin', head, 0, .5, 0, 260, { size: [.07, .11], dir: 'round', accept: face }).scale.set(1.04, .94, .98);
  const eyes = [-1, 1].map((sd) => {
    const e = new THREE.Group(); e.position.set(sd * .2, .5, .54); e.rotation.y = sd * .32; head.add(e);
    mesh(new THREE.SphereGeometry(.085, 16, 12), 'dark', e).scale.set(.85, 1.15, .45);
    mesh(new THREE.SphereGeometry(.026, 8, 6), 'white', e, sd * -.02 + .015, .04, .035);
    return e;
  });
  for (const sd of [-1, 1]) { const c = mesh(new THREE.SphereGeometry(.085, 14, 10), 'blush', head, sd * .34, .35, .48); c.scale.set(1, .55, .35); c.rotation.y = sd * .55; }
  mesh(new THREE.SphereGeometry(.04, 10, 8), 'skin', head, 0, .4, .59);
  const mouth = mesh(new THREE.TorusGeometry(.055, .014, 6, 14, Math.PI), 'mouth', head, 0, .3, .565); mouth.rotation.z = Math.PI; mouth.rotation.x = -.25;
  const HC = new THREE.Vector3(0, .5, 0);
  const hairPins = { size: [.06, .13], dir: 'down' };
  const back = mesh(new THREE.SphereGeometry(.645, 36, 24, 0, Math.PI * 2, 0, Math.PI * .62), 'hair', head, 0, .5, -.02, 150, hairPins); back.rotation.x = -1.05; back.scale.set(1.04, .97, 1);
  const cap = mesh(new THREE.SphereGeometry(.64, 36, 24, 0, Math.PI * 2, 0, Math.PI * .5), 'hair', head, 0, .52, 0, 90, hairPins); cap.rotation.x = -.18; cap.scale.set(1.04, .96, 1);
  const onSkull = (az, el, r) => new THREE.Vector3(Math.sin(az) * Math.cos(el) * r * 1.04, Math.sin(el) * r * .95, Math.cos(az) * Math.cos(el) * r).add(HC);
  for (let i = -3; i <= 3; i++) {
    const az = i * .26, el = .5 - Math.abs(i) * .035, p = onSkull(az, el, .6);
    const f = mesh(new THREE.SphereGeometry(.17, 16, 12), 'hair', head, p.x, p.y, p.z, 8, hairPins);
    f.lookAt(head.localToWorld(onSkull(az, el, 2))); f.scale.set(1.15 - Math.abs(i) * .05, .95, .45); f.rotateZ(i * .12);
  }
  for (const sd of [-1, 1]) {
    const p = onSkull(sd * 1.25, .05, .6); const t = mesh(new THREE.SphereGeometry(.17, 14, 10), 'hair', head, p.x, p.y, p.z, 10, hairPins);
    t.lookAt(head.localToWorld(onSkull(sd * 1.25, .05, 2))); t.scale.set(.85, 1.25, .45);
  }
  const curl = mesh(new THREE.TorusGeometry(.09, .035, 8, 16, Math.PI * 1.5), 'hair', head, .04, 1.13, -.02); curl.rotation.set(0, .4, .6);
  player.scale.setScalar(1.45);
  player.updateMatrixWorld(true);

  // ---- strokes pinned to the parts ----
  const palList = NAMES.map((n) => [...PAL[n], PAL[n][0]]);
  const up = new THREE.Vector3(0, 1, 0);
  const pins = pinDabs(shared, palList, parts.map((part) => ({
    mesh: part.mesh, count: part.count, accept: part.accept,
    style: (p, n) => {
      let pal = part.pal;
      if (part.stripes && Math.floor(p.y / part.stripes.band) % 2 === 1) pal = part.stripes.pal;
      let dir;
      if (part.dir === 'round') dir = new THREE.Vector3().crossVectors(up, n).lengthSq() > 1e-4 ? new THREE.Vector3().crossVectors(up, n) : new THREE.Vector3(1, 0, 0);
      else if (part.dir === 'down') dir = up.clone().addScaledVector(n, -n.y).negate().lengthSq() > 1e-4 ? up.clone().addScaledVector(n, -n.y).negate() : new THREE.Vector3(0, 0, 1);
      else if (part.dir === 'z') dir = new THREE.Vector3(0, 0, 1);
      else dir = up.clone();
      return { pal: NAMES.indexOf(pal), size: part.size, dir };
    },
  })));
  return { player, ud: { rig, hips, torso, head, legs, arms, eyes }, pins };
}

/** The windmill's sails: a turning hub with four arms of cloth, painted and pinned. */
export function createSails(shared, mill) {
  const group = new THREE.Group();
  if (!mill) return { group, update() {}, pins: null };
  const base = new THREE.Group();
  base.position.set(mill.x, mill.h + 4.7, mill.z); base.rotation.y = mill.yaw; group.add(base);
  const sails = new THREE.Group(); sails.position.z = 1.5; base.add(sails);
  const parts = [];
  const add = (geo, pal, parent, x, y, z, pins, size) => { const m = new THREE.Mesh(geo, paintMat(shared, pal)); m.position.set(x, y, z); parent.add(m); if (pins) parts.push({ mesh: m, count: pins, pal, size }); return m; };
  add(new THREE.CylinderGeometry(.22, .22, .4, 12).rotateX(Math.PI / 2), 'wood', sails, 0, 0, 0, 10, [.06, .1]);
  for (let k = 0; k < 4; k++) {
    const arm = new THREE.Group(); arm.rotation.z = k * Math.PI / 2 + .3; sails.add(arm);
    add(new THREE.BoxGeometry(.1, 3.5, .1), 'wood', arm, 0, 1.85, .12, 20, [.06, .3]);
    add(new THREE.BoxGeometry(.75, 2.6, .02), 'cloth', arm, .45, 2.15, .14, 70, [.14, .34]);
    for (let r = 0; r < 4; r++) add(new THREE.BoxGeometry(.85, .05, .05), 'wood', arm, .43, 1.05 + r * .72, .2, 0);
  }
  group.updateMatrixWorld(true);
  const palList = ['cloth', 'wood'].map((n) => [...PAL[n], PAL[n][0]]);
  const pins = pinDabs(shared, palList, parts.map((p) => ({ mesh: p.mesh, count: p.count, style: () => ({ pal: p.pal === 'cloth' ? 0 : 1, size: p.size, dir: new THREE.Vector3(0, 1, 0) }) })));
  return {
    group, pins,
    update(dt) { sails.rotation.z -= dt * .6; group.updateMatrixWorld(true); pins.update(); },
  };
}
