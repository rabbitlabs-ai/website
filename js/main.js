// The scene behind the page: one hand-drawn shot, taken apart in space and put back together as you scroll.
import * as THREE from './vendor/three.module.min.js';
import { loadShot, shared } from './shot.js';
import { loadSet } from './set.js';

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const span = (x, a, b) => clamp((x - a) / (b - a));
const lerp = (a, b, u) => a + (b - a) * u;
const ease = x => x * x * (3 - 2 * x);
const easeIO = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
const easeOut = x => 1 - Math.pow(1 - x, 3);

const qs = new URLSearchParams(location.search);
const PAPER = new THREE.Color('#ffffff'), GROUND = new THREE.Color(qs.get('bg') ? '#' + qs.get('bg') : '#eef1f4'), NAVY = new THREE.Color('#0a2540'), BLUE = new THREE.Color('#2f7fc1'), BLACK = new THREE.Color('#0b0b0d');
const KEYS = [1, 15, 26, 34, 44, 53, 63, 72], HERO = 72;
const UP = new THREE.Vector3(0, 0, 1);
const still = matchMedia('(prefers-reduced-motion:reduce)').matches;

const canvas = document.getElementById('gl'), film = document.getElementById('film');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setClearColor(GROUND, 0);
const scene = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(30, 1, .05, 3000);
cam.matrixAutoUpdate = false;
shared.uPaper.value = PAPER;

const S = { p: 0, target: 0, t: 0, t0: performance.now(), intro: 0, vw: 1, vh: 1, dpr: 1, mx: 0, my: 0, sx: 0, sy: 0, px: -999, py: -999, seen: false, frame: 1, fh: HERO - 1 + .5, down: false, demoT: 0, st: {}, cels: [], track: new THREE.Vector3(0, 0, 2.1), cur: null };
window.__rl = S;

// ---- poses -----------------------------------------------------------------------------------------------------
const pose = () => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 30, d: 10 });
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function look(out, from, to, fov) {
  out.p.copy(from); _m.lookAt(from, to, UP); out.q.setFromRotationMatrix(_m); out.fov = fov; out.d = from.distanceTo(to);
  return out;
}
function mix(out, a, b, u) {
  out.p.lerpVectors(a.p, b.p, u); out.q.slerpQuaternions(a.q, b.q, u); out.fov = lerp(a.fov, b.fov, u); out.d = lerp(a.d, b.d, u);
  return out;
}
const tanV = fov => Math.tan(fov * Math.PI / 360);

let H, set, cels = [], heroCel;
const P = { hero: pose(), wide: pose(), film: pose(), orbit: pose(), a: pose(), b: pose(), out: pose() };

function filmPose(out, fi) {
  const C = H.cams[fi];
  _m.set(...C.m); _m.decompose(out.p, out.q, _s);
  const th = C.sensor / 2 / C.lens, fa = H.res[0] / H.res[1], as = S.vw / S.vh;
  // between cropping the film frame to the window and showing its whole width
  out.fov = Math.atan(th / (as < fa ? lerp(fa, as, .55) : fa)) * 360 / Math.PI;
  out.d = 15;
  return out;
}

// ---- the drawings ----------------------------------------------------------------------------------------------
const F0 = new THREE.Vector3(0, 0, 2.1);          // where the drawing being looked at sits
const FILM_END = 99;                               // the shot's last frames are empty sky
const QUEUE_END = 76;                              // last drawing shown in the queue
const GAP = .28;                                  // distance between two frames in the queue
const tune = (k, v) => qs.has(k) ? +qs.get(k) : v;

function place() {
  const lines = H.drawings.filter(d => d.kind === 'line' && d.line).sort((a, b) => a.n - b.n);
  // how big the figure was drawn tells how far away it is; undo that so every drawing is the same size, at its own depth.
  // Full-body drawings are measured directly. In the closing close-ups only part of him is in frame, so line weight stands in.
  const smooth = (i, get, sig) => {
    let s = 0, w = 0;
    for (let j = -4; j <= 4; j++) { if (!lines[i + j]) continue; const g = Math.exp(-j * j / sig); s += get(lines[i + j], i + j) * g; w += g; }
    return s / w;
  };
  const last = lines.findIndex(d => d.n >= 75);
  const size = lines.map((d, i) => i <= last ? Math.max(d.w, d.h) : Math.max(lines[last].w, lines[last].h) * Math.max(1, d.r / lines[last].r));
  lines.forEach((d, i) => { d.k = 2.5 / Math.exp(smooth(i, (_, j) => Math.log(size[j]), 5)); });
  // the middle of the figure, steadied so it does not swim when a limb shoots out
  lines.forEach((d, i) => { d.mx = smooth(i, l => (l.ox + l.w / 2) * l.k, 6) / d.k; d.mz = smooth(i, l => (l.oy + l.h / 2) * l.k, 6) / d.k; });
  const camAt = n => { const m = H.cams[clamp(n, H.start, H.end) - H.start].m; return new THREE.Vector3(m[3], m[7], m[11]); };
  const sub = { Humo_Back: -1, color: 0, Bane_CleanUp: 2 };
  for (const d of H.drawings) {
    let c = lines[0];
    for (const l of lines) if (l.n <= d.n) c = l;
    d.cel = c; d.k = c.k;
    const C = camAt(d.n);
    d.tB = C.clone().multiplyScalar(1 - d.k).add(new THREE.Vector3(d.ox, 0, d.oy).multiplyScalar(d.k));   // where it belongs in the shot
    d.oA = new THREE.Vector3(d.ox - c.mx, 0, d.oy - c.mz).multiplyScalar(d.k);                             // offset from the queue point
    d.c = new THREE.Vector3(d.ox + d.w / 2, 0, d.oy + d.h / 2).sub(C).multiplyScalar(d.k).add(C);
    d.pos = new THREE.Vector3();
    d.sub = sub[d.layer] ?? 4;
    for (const m of d.meshes) {
      const u = m.material.uniforms;
      u.uUnit.value = Math.max(d.w, d.h);
      if (u.uScale) u.uScale.value = d.k;
      scene.add(m);
    }
  }
  cels = lines;
  cels.forEach((d, i) => { d.i = i; d.key = KEYS.includes(d.n); });
  heroCel = cels.find(d => d.n === HERO);
}

// a point s units down the queue, which bends away to the side so the waiting drawings can be seen
const queue = (s, out) => out.set(F0.x + tune('qx', 1.5) * s, F0.y + s, F0.z + tune('qz', .04) * s);

// The loop that plays on the laptop: the finished shot, then keys only, then each pass run in turn.
const DEMO = 15;
function demo(T) {
  const t = T % DEMO, d = { t, tw: 1, flood: 1, light: 1, world: 1, fade: 1, aim: null, press: false };
  if (t < 3.3) { d.fade = 1 - span(t, 3, 3.3); return d; }
  d.fade = span(t, 3.3, 3.6);
  d.tw = span(t, 5.6, 8.4); d.flood = ease(span(t, 9.4, 10.8)); d.light = ease(span(t, 11, 12.2)); d.world = span(t, 12.4, 13.8);
  d.aim = t < 4.2 ? null : t < 8.6 ? 'tween' : t < 10.2 ? 'colour' : t < 11.6 ? 'light' : t < 13.6 ? 'set' : null;
  d.press = [5.6, 9.4, 11, 12.4].some(x => t > x - .14 && t < x + .1);
  return d;
}

// ---- frame -----------------------------------------------------------------------------------------------------
const order = [], _q = new THREE.Vector3(), _t = new THREE.Vector3();
function update(dt) {
  const p = S.p, t = S.t, wide = S.vw > S.vh * 1.05;

  // On the opening screen the shot plays as line art. It holds still while the keys and in-betweens arrive, then plays again.
  const solo = 1 - span(p, .04, .08);
  const run = still ? 0 : Math.max(solo > 0 && S.intro > 1.2 ? 1 : 0, ease(span(p, .4, .43)));
  const keysK = span(p, .1, .22), tweenK = span(p, .26, .4);
  const dock = easeIO(span(p, .87, .97)), orbit = 0;
  // once the shot sits inside the tool on the laptop, it is made again there, pass by pass
  S.demoT = qs.has('dt') ? +qs.get('dt') : dock > .99 ? S.demoT + dt : 0;
  const dm = demo(S.demoT);
  const flood = ease(span(p, .5, .58)) * dm.flood, ink = 1 - flood;
  const toFilm = easeIO(span(p, .6, .72)), light = ease(span(p, .62, .72)) * dm.light, film_ = ease(span(p, .66, .72));
  const world = span(p, .74, .84) * dm.world;
  const stackCam = easeIO(span(p, .06, .18));
  const intro = clamp(S.intro);                     // the first drawing is drawn stroke by stroke, then the shot starts to play

  // the shot plays on a loop; before the first scroll it waits on one drawing
  // In the queue the loop stops before the closing close-ups, which were drawn to be cropped by the film frame.
  const len = film_ > .5 ? FILM_END : QUEUE_END + 2;
  S.fh = qs.has('fh') ? +qs.get('fh') : run > 0 ? (S.fh + dt * H.fps * run) % len : HERO - .5;
  const fr = Math.min(H.start + Math.floor(S.fh), H.end), fi = fr - H.start;
  S.frame = fr;

  // camera
  const f0 = filmPose(P.film, fi);
  if (!wide) {
    // an upright screen cannot hold the film frame, so the camera follows the figure instead
    S.track.lerp(S.cur ? S.cur.c : F0, Math.min(1, dt * 3.5));
    // wide enough to take in most of the film frame's width, with the figure below the heading
    const C = H.cams[fi], pv = Math.atan(C.sensor / 2 / C.lens * tune('pw', .8) / (S.vw / S.vh)) * 360 / Math.PI;
    look(f0, f0.p.clone(), S.track.clone().add(_t.set(0, 0, tune('pz', .8))), Math.min(pv, 75));
  }
  const hs = 2.6, hd = hs / (2 * tanV(26)) * (wide ? 1.75 : 3.3);
  const heroAt = F0.clone().add(new THREE.Vector3(wide ? -hs * .82 : 0, 0, wide ? -.1 : .9));
  look(P.hero, heroAt.clone().add(new THREE.Vector3(wide ? .5 : 0, -hd, .1)), heroAt, 26);
  const sAt = F0.clone().add(new THREE.Vector3(tune('ax', wide ? 2.5 : 1.7), tune('ay', 3), tune('az', wide ? 1.05 : .1)));
  look(P.wide, F0.clone().add(new THREE.Vector3(tune('cx', wide ? -1.5 : -1), tune('cy', wide ? -10.6 : -13.5), tune('cz', .9))), sAt, tune('fov', 36));
  mix(P.a, P.hero, P.wide, stackCam);
  mix(P.b, P.a, f0, toFilm);
  const oy = clamp(.24 + Math.sin(t * .22) * .1 , -.55, .7), od = 17.6;
  look(P.orbit, new THREE.Vector3(Math.sin(oy) * od, -Math.cos(oy) * od, 3.6), _t.set(0, 0, 2.4), 28);
  mix(P.out, P.b, P.orbit, orbit);

  // the pointer leans the camera around what it is looking at
  S.sx += (S.mx - S.sx) * Math.min(1, dt * 4); S.sy += (S.my - S.sy) * Math.min(1, dt * 4);
  const lean = lerp(.035, .012, toFilm) + orbit * .03;
  cam.fov = P.out.fov; cam.aspect = S.vw / S.vh; cam.updateProjectionMatrix();
  const focus = new THREE.Vector3(0, 0, -P.out.d).applyQuaternion(P.out.q).add(P.out.p);
  const qy = new THREE.Quaternion().setFromAxisAngle(UP, -S.sx * lean * 2), right = new THREE.Vector3(1, 0, 0).applyQuaternion(P.out.q);
  const rot = qy.multiply(new THREE.Quaternion().setFromAxisAngle(right, -S.sy * lean));
  const cp = P.out.p.clone().sub(focus).applyQuaternion(rot).add(focus), cq = rot.multiply(P.out.q);
  cam.matrix.compose(cp, cq, _s.set(1, 1, 1)); cam.matrixWorld.copy(cam.matrix); cam.matrixWorldInverse.copy(cam.matrix).invert();

  // shared uniforms
  shared.uTime.value = t;
  shared.uPointer.value.set(S.px / S.vw * 2 - 1, 1 - S.py / S.vh * 2);
  // with no pointer yet (touch, or a mouse that has not moved) the brush wanders on its own
  const bx = S.seen ? S.px : S.vw * (.5 + .3 * Math.sin(t * .9)), by = S.seen ? S.py : S.vh * (.5 + .25 * Math.sin(t * 1.3));
  shared.uBrush.value.set(bx * S.dpr, (S.vh - by) * S.dpr);
  shared.uBrushOn.value = 0;
  shared.uBrushR.value = S.dpr * S.vh * (.2 + Math.pow(flood, 1.6) * 2.4) ;

  // which drawings exist yet, and which one is at the front
  const nk = KEYS.length, fhN = S.fh + H.start;
  let cur = null, kr = 0;
  for (const c of cels) {
    c.ds = ((c.n - fhN) % len + len) % len;
    c.appear = c.n > QUEUE_END ? 0 : c === heroCel || solo > 0 ? 1 : c.key ? span(keysK * nk - kr, 0, .8) : span(tweenK * (len + 3) - c.ds, 0, 2.2);
    if (c.key) kr++;
    if (c.appear > .02 && c.n <= fhN) cur = c;
  }
  if (!cur) for (const c of cels) if (c.appear > .02) cur = c;    // before the first drawing of a loop, the last one holds
  let filmCur = cels[0];
  for (const c of cels) if (c.n <= fr && (c.key || c.i < dm.tw * cels.length)) filmCur = c;
  const showing = dm.tw < 1 || fr < filmCur.end;       // until the in-betweens exist, each key holds
  S.cur = filmCur;

  order.length = 0;
  for (const d of H.drawings) {
    const c = d.cel;
    let alpha = 0, reveal = 2;
    if (d.kind === 'fx') {
      alpha = fr >= d.n && fr < d.end ? film_ * dm.flood * (d.layer.startsWith('Placa') ? world : 1) : 0;
      d.pos.copy(d.tB); d.sc = d.k;
    } else {
      // in the queue
      const gone = len - c.ds;                        // frames since it left the front
      const past = c !== cur && gone < 5;
      const s = c === cur ? 0 : (past ? -gone : c.ds) * tune('gap', GAP);
      queue(s, _q).add(d.oA);
      const far = 1 - span(s, 16, 40);
      let a = Math.min(c.appear * 4, 1) * far * far * (1 - film_) * (c === cur ? 1 : 1 - span(toFilm, .12, .6));
      if (past || solo > 0 && c !== cur) a = 0;
      if (c.appear < 1) reveal = c.appear * 1.02;
      if (intro < 1) reveal = Math.min(reveal, (intro * intro * (3 - 2 * intro) * .6 + intro * .4) * 1.02);
      // in the film
      let b = 0;
      if (showing) {
        const gap = filmCur.i - c.i;
        if (gap === 0) b = film_;
        else if (gap > 0 && gap <= 3 && d.kind === 'line' && (c.key || c.i < dm.tw * cels.length)) b = film_ * [0, .3, .16, .07][gap] * ink;
      }
      alpha = Math.max(a, b);
      if (b > a) reveal = 2;
      const u = easeIO(span(toFilm * 1.3 - (c.ds / len) * .3, 0, 1));
      d.pos.lerpVectors(_q, d.tB, u); d.sc = d.k;
    }
    const vis = alpha > .003;
    for (const m of d.meshes) {
      m.visible = vis;
      if (!vis) continue;
      m.matrix.makeScale(d.sc, d.sc, d.sc).setPosition(d.pos); m.matrixWorldNeedsUpdate = true;
      const u = m.material.uniforms, isLine = d.kind === 'line';
      // solid blacks in the line drawing wait for the colour pass
      u.uAlpha.value = isLine && m === d.fill ? alpha * (1 - ink) : alpha; u.uReveal.value = reveal;
      u.uLight.value = light * 1.01;
      u.uColor.value = isLine || d.kind === 'fx' ? 1 : flood;
      u.uScatter.value = 0;
      u.uBoil.value = 0;
      u.uRepel.value = 0;
      if (u.uInkMix) {
        if (isLine) { u.uInked.value = 1; u.uInkMix.value = ink; u.uInk.value.copy(c.key || solo > 0 ? NAVY : BLUE); u.uWidth.value = .92; u.uMinPx.value = .8; }
        else { u.uInkMix.value = 0; u.uWidth.value = d.kind === 'fx' ? 1 : .8; }
      }
    }
    if (vis) { d.depth = _t.copy(d.pos).addScaledVector(d.oA, -1).distanceToSquared(cp); d.front = c === (film_ > .5 ? filmCur : cur); order.push(d); }
  }
  // painter's order: far drawings first, and inside a drawing fills, then their outlines, then ink
  order.sort((a, b) => (a.front - b.front) || (a.cel === b.cel ? a.sub - b.sub : b.cel.ds - a.cel.ds) );
  order.forEach((d, i) => d.meshes.forEach((m, j) => { m.renderOrder = 10 + i * 4 + j; }));

  Object.assign(S.st, { demo: dm, dock, run, keysK, tweenK, flood, light, world, orbit, toFilm, film: film_, len });
  S.cels = cels;
  set.update(fi, world, light);
}

function resize() {
  S.dpr = Math.min(devicePixelRatio || 1, 2); S.vw = canvas.clientWidth; S.vh = canvas.clientHeight;
  renderer.setPixelRatio(S.dpr); renderer.setSize(S.vw, S.vh, false);
  shared.uView.value.set(S.vw * S.dpr, S.vh * S.dpr);
}
function measure() {
  const r = film.getBoundingClientRect();
  S.target = qs.has('p') ? +qs.get('p') : clamp(-r.top / (r.height - innerHeight));
  S.off = r.bottom < 0;
}

let last = 0;
function loop(ms) {
  const dt = Math.min((ms - last) / 1000, .1); last = ms;
  S.t = (ms - S.t0) / 1000;
  S.intro += dt / 2.2;
  S.p += (S.target - S.p) * (still ? 1 : Math.min(1, dt * 5));
  if (!S.off) { const a = performance.now(); update(dt); renderer.render(scene, cam); S.ms = (S.ms || 0) * .95 + (performance.now() - a) * .05; }
  for (const f of hooks) f(S);
  requestAnimationFrame(loop);
}
export const hooks = [];

addEventListener('scroll', measure, { passive: true });
addEventListener('resize', () => { resize(); measure(); });
addEventListener('pointermove', e => {
  S.px = e.clientX; S.py = e.clientY; S.mx = e.clientX / innerWidth - .5; S.my = e.clientY / innerHeight - .5; S.seen = e.pointerType === 'mouse' || S.seen;
});

export const ready = (async () => {
  H = await loadShot('assets/shot.bin');
  set = await loadSet('assets/set.bin', H, PAPER);
  scene.add(set.group);
  place(); resize(); measure();
  S.p = S.target; S.t0 = performance.now(); S.intro = qs.has('p') ? 2 : qs.has('i') ? +qs.get('i') : 0;
  requestAnimationFrame(ms => { last = ms; loop(ms); });
  return S;
})();
