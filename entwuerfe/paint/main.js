// SinanWorks island, painted in oils: a prototype. The island, its stations and its islander are those of the main
// page; the way of drawing is Patch's oil-paint block (oilpaint/, MIT): no filter, every thing a dab of the brush
// pinned to the world.
//   ?q=low       fewer pixels     ?shot=N    a fixed view for stills     ?canvas=0   no linen weave
import * as THREE from 'three';
import { createShared, SUN } from './oilpaint/common.js';
import { createBrushSheet } from './oilpaint/brush.js';
import { createShade } from './oilpaint/shade.js';
import { createFrame } from './oilpaint/finish.js';
import { prepareLand, createLand } from './land.js';
import { createSky, createIntroClouds } from './sky.js';
import { createVillage } from './village.js';
import { createTrees } from './trees.js';
import { createFigure, createSails } from './figure.js';
import { SITES, heightAt, gradAt, onDock, colliders, rng } from './layout.js';

const q = new URLSearchParams(location.search);
const LOW = q.get('q') === 'low' || matchMedia('(pointer: coarse)').matches;
const SHOT = +q.get('shot') || 0;
// ?embed: the world is the hero of the main page, in a frame; signs and doors then speak to that page
const EMBED = q.has('embed') && parent !== window;
const tell = (m) => { if (EMBED) parent.postMessage({ sw: 'x', ...m }, location.origin); };
if (EMBED) document.body.classList.add('embed');
tell({ sw: 'alive' });
function openUrl(url) {
  const hash = url.startsWith('/#') && url.slice(2);
  if (EMBED && hash) tell({ sw: 'section', id: hash });
  else if (EMBED) top.location.href = url;
  else location.href = url;
}
const say = (t) => { const el = document.getElementById('loading'); if (el) el.querySelector('span').textContent = t; };
const turn = () => new Promise((r) => setTimeout(r, 0));

const view = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, LOW ? 1 : 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.autoClear = false;
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
view.appendChild(renderer.domElement);

const shared = createShared();
shared.tBrush.value = createBrushSheet();
// a bright afternoon over the sea: little haze, and that pale and blue
shared.uHaze.value.setRGB(0.8, 0.88, 0.94);
shared.uHazeSun.value.setRGB(1.0, 0.92, 0.78);
shared.uHazeGlow.value.setRGB(0.04, 0.03, 0.01);
shared.uHazeDensity.value = 0.0042;
shared.uBounce.value.setRGB(0.05, 0.07, 0.02);
shared.uGlazeMul.value.setRGB(0.55, 0.62, 0.8);
shared.uGlazeAdd.value.setRGB(0.02, 0.03, 0.07);
shared.uShadeBias.value = 0.0012;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.3, 2000);

say('Lege den Boden an'); await turn();
prepareLand();
const land = createLand(shared);
say('Baue das Dorf'); await turn();
const village = createVillage(shared);
say('Pflanze die Bäume'); await turn();
const trees = createTrees(shared, village.mill);
const sky = createSky(shared);
const sails = createSails(shared, village.mill);
const fig = createFigure(shared);
const { player, ud } = fig;
scene.add(sky.group, land.group, village.group, trees.group, sails.group, player, fig.pins.mesh);
if (sails.pins) scene.add(sails.pins.mesh);

// the shade of the still world, once
say('Lasse die Sonne scheinen'); await turn();
const still = new THREE.Scene();
{
  const g = new THREE.PlaneGeometry(120, 120, 160, 160).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.max(heightAt(p.getX(i), p.getZ(i)), 0));
  still.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })), village.still, trees.still);
}
const shade = createShade(renderer, shared, still, { sun: SUN, size: LOW ? [2048, 2048] : [4096, 4096], box: [58, 58], centre: [0, 0, 0], back: 150, near: 10, far: 320 });
const frame = createFrame(renderer, shared, { samples: 4 });
frame.uniforms.uShafts.value = 0;
frame.uniforms.uCanvas.value = q.has('canvas') ? +q.get('canvas') : 1;

// ---------------------------------------------------------------- station signs
const labels = document.getElementById('labels');
for (const h of village.houses) {
  const el = document.createElement('a');
  el.className = 'label'; el.href = h.url; el.innerHTML = `${h.name}<small>${h.sub}</small>`;
  el.addEventListener('click', (e) => { e.preventDefault(); openUrl(h.url); });
  labels.appendChild(el); h.el = el;
}
const prompt = document.getElementById('prompt');

// ---------------------------------------------------------------- input
const keys = Object.create(null);
let wantJump = false, target = null, nearHouse = null;
addEventListener('keydown', (e) => {
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  if (/^(Arrow|Key[WASD]|Space)/.test(e.code) && introT < INTRO) endIntro();
  if (e.code === 'Space' && !e.repeat) wantJump = true;
  if (e.code === 'Enter' && nearHouse) openUrl(nearHouse.url);
  if (e.code === 'KeyH') document.getElementById('hint').classList.toggle('off');
  keys[e.code] = true;
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
let yaw = 0, zoom = 1, drag = null;
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), hitP = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -.5);
renderer.domElement.addEventListener('pointerdown', (e) => { if (introT < INTRO) endIntro(); drag = { x: e.clientX, y: e.clientY, yaw, moved: false }; renderer.domElement.setPointerCapture(e.pointerId); });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  if (Math.abs(dx) > 6) drag.moved = true;
  if (drag.moved) yaw = drag.yaw - dx * 0.006;
});
renderer.domElement.addEventListener('pointerup', (e) => {
  if (drag && !drag.moved) {
    ptr.set(e.clientX / innerWidth * 2 - 1, -e.clientY / innerHeight * 2 + 1);
    ray.setFromCamera(ptr, camera);
    plane.constant = -player.position.y;
    if (ray.ray.intersectPlane(plane, hitP)) target = hitP.clone();
  }
  drag = null;
});
if (!EMBED) addEventListener('wheel', (e) => { zoom = THREE.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.001), 0.55, 2.6); }, { passive: true });
function fitView() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  frame.resize();
}
addEventListener('resize', fitView);

// ---------------------------------------------------------------- walking (as on the main page)
player.position.set(0, heightAt(0, 5), 5);
player.rotation.y = 0;
const groundAt = (x, z) => onDock(x, z) ? Math.max(.47, heightAt(x, z)) : heightAt(x, z);
function supportAt(x, z, feet) {
  let y = groundAt(x, z);
  for (const c of colliders) if (c.h < 9 && (c.x - x) ** 2 + (c.z - z) ** 2 < (c.r + .2) ** 2 && c.y + c.h <= feet + .3) y = Math.max(y, c.y + c.h);
  return y;
}
function canStand(x, z, feet = -99) {
  if (onDock(x, z)) return true;
  if (heightAt(x, z) < .2 || gradAt(x, z) > 1.15) return false;
  const px = player.position.x, pz = player.position.z;
  for (const c of colliders) {
    const d2 = (c.x - x) ** 2 + (c.z - z) ** 2;
    if (d2 < (c.r + .4) ** 2 && feet < c.y + c.h - .25 && d2 < (c.x - px) ** 2 + (c.z - pz) ** 2) return false;
  }
  return true;
}
function hopAhead(x, z, feet) {
  if (heightAt(x, z) < .2 || gradAt(x, z) > 1.15) return false;
  const px = player.position.x, pz = player.position.z; let low = false;
  for (const c of colliders) {
    const d2 = (c.x - x) ** 2 + (c.z - z) ** 2;
    if (d2 < (c.r + .4) ** 2 && feet < c.y + c.h - .25 && d2 < (c.x - px) ** 2 + (c.z - pz) ** 2) { if (c.h < 9 && c.y + c.h - feet < 1.5) low = true; else return false; }
  }
  return low;
}

const SHOTS = {
  1: { pos: [0, 70, 62], look: [0, 0, 0] },
  2: { pos: [6.5, 5.2, 13.5], look: [0, 1.8, 3] },
  3: { pos: [18, 4.2, 20], look: [16, 3, 6] },
  4: { pos: [-6, 9, 22], look: [-4, 1, 2] },
};
SHOTS[11] = { intro: .3 }; SHOTS[12] = { intro: .62 }; SHOTS[13] = { intro: .08 }; SHOTS[14] = { intro: .18 };
const shot = SHOTS[SHOT];

let vy = 0, grounded = true, squash = 0, idleT = 0, walkT = 0, time = 0;
const dir = new THREE.Vector3(), next = new THREE.Vector3(), look = new THREE.Vector3(), camPos = new THREE.Vector3(), size = new THREE.Vector2(), proj = new THREE.Vector3();
let camReady = false;

// ---------------------------------------------------------------- the eye, and the descent at the start
function followCam(pos, at) {
  const dist = 18 * zoom, el = .68 + .22 * (zoom - .55) / 2.05;
  pos.set(Math.sin(yaw) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(yaw) * Math.cos(el) * dist).add(player.position);
  at.set(player.position.x, player.position.y + 1.6, player.position.z);
}
const INTRO = SHOT || q.has('nointro') || matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 4.6;
let introT = 0;
const ease = (u) => u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
const introFrom = new THREE.Vector3(0, 150, 46), introLookFrom = new THREE.Vector3(0, 0, 4);
const _p = new THREE.Vector3(), _l = new THREE.Vector3();
/** Where the eye is at e (0 high over the sea .. 1 behind him), and what it looks at. */
function introCam(e, pos, at) {
  followCam(_p, _l);
  pos.lerpVectors(introFrom, _p, e);
  const sw = (1 - e) * 1.1, ox = pos.x - player.position.x, oz = pos.z - player.position.z;
  pos.x = player.position.x + ox * Math.cos(sw) - oz * Math.sin(sw);
  pos.z = player.position.z + ox * Math.sin(sw) + oz * Math.cos(sw);
  at.lerpVectors(introLookFrom, _l, e);
}
// clouds round the way down, never on the line of sight while they can still be seen
const clouds = (() => {
  const rand = rng(77), path = [], P = new THREE.Vector3(), L = new THREE.Vector3();
  for (let k = 0; k <= 30; k++) { const e = k / 30; introCam(e, P, L); path.push({ c: P.clone(), l: L.clone(), e }); }
  const clearOf = (x, y, z, rad) => {
    for (const p of path) {
      if (p.e > .55 || p.c.y < y) continue;
      const u = (p.c.y - y) / (p.c.y - p.l.y), sx = p.c.x + (p.l.x - p.c.x) * u, sz = p.c.z + (p.l.z - p.c.z) * u;
      if ((sx - x) ** 2 + (sz - z) ** 2 < rad * rad) return false;
    }
    return true;
  };
  const shaftAt = (y) => path.reduce((b, p) => Math.abs(p.c.y - y) < Math.abs(b.y - y) ? p.c : b, path[0].c);
  const place = [];
  for (let tries = 0; place.length < (INTRO || shot?.intro !== undefined ? 30 : 0) && tries < 1500; tries++) {
    const y = 64 + rand() * 44, c = shaftAt(y), a = rand() * Math.PI * 2, r = 15 + rand() * 42, sc = 20 + rand() * 22;
    const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
    if (r < 11 + sc * .42 || !clearOf(x, y, z, 12 + sc * .5)) continue;
    place.push([x, y, z, sc, place.length % 3 ? 0 : 1]);
  }
  const cl = createIntroClouds(shared, place);
  scene.add(cl.mesh);
  return cl;
})();
function endIntro() {
  introT = INTRO;
  clouds.mesh.visible = false;
  camReady = false;
  document.body.classList.remove('intro');
  tell({ sw: 'intro', on: false });
}
if (INTRO) document.body.classList.add('intro');
else tell({ sw: 'intro', on: false });

// ---------------------------------------------------------------- stations: a hop over the island to a door
let travel = null, lastNear;
function goStation(i) {
  const S = SITES[i]; if (!S) return;
  if (introT < INTRO) endIntro();
  const dest = new THREE.Vector3(S.door[0] + S.dx * 1.1, 0, S.door[1] + S.dz * 1.1);
  if (!canStand(dest.x, dest.z)) dest.set(S.door[0] + S.dx * 2.2, 0, S.door[1] + S.dz * 2.2);
  dest.y = heightAt(dest.x, dest.z);
  const dist = dest.distanceTo(player.position);
  travel = { from: player.position.clone(), to: dest, t: 0, dur: Math.min(1.9, Math.max(.8, dist / 13)), face: Math.atan2(-S.dx, -S.dz), yaw0: yaw, yaw: S.yaw, hop: Math.min(6, 1.5 + dist * .18) };
  target = null;
}
let awake = true;
addEventListener('message', (e) => {
  if (e.origin !== location.origin || e.source !== parent || !e.data) return;
  const m = e.data;
  if (m.sw === 'go') goStation(+m.i);
  else if (m.sw === 'jump') { if (introT < INTRO) endIntro(); wantJump = true; }
  else if (m.sw === 'visible') awake = !!m.on;
});
if (q.has('go')) setTimeout(() => goStation(+q.get('go')), 300);

function tick(dt) {
  dt = Math.min(dt, 1 / 20);
  time += dt;
  // --- movement, relative to where the eye looks
  if (travel) {
    travel.t += dt;
    const u = Math.min(1, travel.t / travel.dur), e = ease(u);
    player.position.lerpVectors(travel.from, travel.to, e);
    player.position.y += Math.sin(Math.PI * u) * travel.hop;
    let d = travel.face - player.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); player.rotation.y += d * Math.min(1, dt * 8);
    let dy = travel.yaw - travel.yaw0; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw = travel.yaw0 + dy * e;
    vy = 0; grounded = u >= 1;
    if (u >= 1) travel = null;
  }
  dir.set((keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0), 0, (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0));
  if (dir.lengthSq()) { target = null; dir.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw); }
  else if (target) { dir.subVectors(target, player.position).setY(0); if (dir.lengthSq() < .09) { target = null; dir.set(0, 0, 0); } }
  if (travel) dir.set(0, 0, 0);
  const moving = dir.lengthSq() > 0, feet = player.position.y;
  const run = keys.ShiftLeft || keys.ShiftRight;
  if (moving) {
    dir.normalize();
    next.copy(player.position).addScaledVector(dir, (run ? 11 : 6.5) * dt);
    if (grounded && hopAhead(player.position.x + dir.x * .9, player.position.z + dir.z * .9, feet)) wantJump = true;
    if (canStand(next.x, next.z, feet)) player.position.copy(next);
    else if (canStand(next.x, player.position.z, feet)) player.position.x = next.x;
    else if (canStand(player.position.x, next.z, feet)) player.position.z = next.z;
    else if (!wantJump && grounded) target = null;
    let d = Math.atan2(dir.x, dir.z) - player.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
    player.rotation.y += d * Math.min(1, dt * 12);
    walkT += dt * (run ? 19 : 14);
  } else walkT += (Math.round(walkT / Math.PI) * Math.PI - walkT) * Math.min(1, dt * 10);
  const sup = supportAt(player.position.x, player.position.z, player.position.y);
  if (travel) { wantJump = false; }
  else {
  if (wantJump && grounded) { vy = 10.5; grounded = false; squash = -.18; }
  vy -= 30 * dt; player.position.y += vy * dt;
  if (player.position.y <= sup || (grounded && player.position.y - sup < .35 && vy <= 0)) {
    if (!grounded && vy < -4) squash = Math.min(.25, -vy * .022);
    player.position.y = grounded ? player.position.y + (sup - player.position.y) * Math.min(1, dt * 18) : sup;
    if (player.position.y < sup) player.position.y = sup;
    vy = 0; grounded = true;
  } else grounded = false;
  }
  wantJump = false;

  // --- stations: the nearest door within reach
  nearHouse = null;
  for (const h of village.houses) if (Math.hypot(player.position.x - h.door.x, player.position.z - h.door.z) < 3.4) nearHouse = h;
  if (nearHouse !== lastNear && introT >= INTRO && !travel) { lastNear = nearHouse; tell({ sw: 'near', i: nearHouse ? nearHouse.idx : -1 }); }

  // --- the islander's walk
  const sw = Math.sin(walkT), air = !grounded;
  idleT = moving || air ? 0 : idleT + dt;
  const waving = !!nearHouse && idleT > .25;
  squash += (0 - squash) * Math.min(1, dt * 10);
  ud.rig.scale.set(1 + squash * .5, 1 - squash, 1 + squash * .5);
  ud.legs[0].rotation.x += ((air ? -.6 : sw * .8) - ud.legs[0].rotation.x) * Math.min(1, dt * 20);
  ud.legs[1].rotation.x += ((air ? .3 : -sw * .8) - ud.legs[1].rotation.x) * Math.min(1, dt * 20);
  for (const k of [0, 1]) {
    const a = ud.arms[k], side = k ? 1 : -1, wave = k === 1 && waving;
    a.rotation.x += ((air ? -.4 : (k ? 1 : -1) * -(air ? 0 : sw) * .9) - a.rotation.x) * Math.min(1, dt * 20);
    a.rotation.z += ((air ? side * 1.9 : wave ? side * (2.05 + Math.sin(time * 10) * .4) : side * .32) - a.rotation.z) * Math.min(1, dt * 14);
    if (wave) a.rotation.x += (-.55 - a.rotation.x) * Math.min(1, dt * 14);
  }
  if (waving) { let d = yaw - player.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); player.rotation.y += d * Math.min(1, dt * 5); }
  ud.hips.position.y = .42 + (moving && !air ? Math.abs(sw) * .07 : Math.sin(time * 2.2) * .008);
  ud.torso.rotation.x += ((moving && !air ? .12 : 0) - ud.torso.rotation.x) * Math.min(1, dt * 8);
  ud.head.rotation.z = moving && !air ? Math.sin(walkT) * .06 : Math.sin(time * 1.3) * .03;
  ud.head.rotation.x = air ? -.15 : 0;
  const blink = (time % 3.7) < .12 ? .12 : 1; for (const e of ud.eyes) e.scale.y = blink;
  player.updateMatrixWorld(true);
  fig.pins.update();
  sails.update(dt);

  // --- the eye: behind and above, a little ahead of where he walks
  followCam(camPos, look);
  if (shot && shot.intro === undefined) { camera.position.set(...shot.pos); camera.lookAt(...shot.look); }
  else if (introT < INTRO || shot) {
    // the descent from high over the sea, down through the clouds, swinging round him (as on the main page)
    introT += dt;
    const e = shot ? shot.intro : ease(Math.min(1, introT / INTRO));
    introCam(e, camera.position, look);
    camera.lookAt(look);
    clouds.uIntro.value = e;
    if (!shot && introT >= INTRO) endIntro();
  } else {
    if (!camReady) { camera.position.copy(camPos); camReady = true; }
    camera.position.lerp(camPos, Math.min(1, dt * 5));
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 1.2);
    camera.lookAt(look);
  }
  camera.updateMatrixWorld(true);

  // --- signs over the houses
  for (const h of village.houses) {
    proj.copy(h.top).project(camera);
    const vis = proj.z < 1 && Math.abs(proj.x) < 1.1 && proj.y > -1.1 && proj.y < 4;
    h.el.style.display = vis ? '' : 'none';
    // a sign whose house reaches above the picture is kept just inside its top edge
    if (vis) h.el.style.transform = `translate(${((proj.x + 1) / 2 * innerWidth).toFixed(1)}px, ${Math.max(70, (1 - proj.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
    h.el.classList.toggle('near', h === nearHouse);
  }
  prompt.classList.toggle('on', !!nearHouse);
  if (nearHouse) prompt.querySelector('b').textContent = nearHouse.name;

  // --- paint
  renderer.getDrawingBufferSize(size);
  shared.uTime.value = time;
  shared.uPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / size.y;
  shared.uFocus.value.copy(player.position);
  land.follow(camera.position.x, camera.position.z);
  shade.update(scene, player.position);
  frame.render(scene, camera);
}

say('Mische die Farben'); await turn();
renderer.debug.checkShaderErrors = q.has('debug');
await renderer.compileAsync(scene, camera);
tick(1 / 60);
document.getElementById('loading')?.remove();
let last = performance.now();
renderer.setAnimationLoop(() => { const now = performance.now(); if (awake) tick((now - last) / 1000); last = now; });
tell({ sw: 'ready' });
setTimeout(() => document.getElementById('hint')?.classList.add('faded'), 9000);
window.lab = { THREE, renderer, scene, camera, shared, player, village, trees, counts: { ...trees.counts, village: village.count }, step: (n = 1) => { for (let i = 0; i < n; i++) tick(1 / 60); }, setYaw(v) { yaw = v; }, setZoom(v) { zoom = v; }, teleport(x, z) { player.position.set(x, heightAt(x, z), z); camReady = false; } };
