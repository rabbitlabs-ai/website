// Reads assets/shot.bin (see tools/pack_hero.py) and turns every drawing into two meshes: flat fills and ink lines.
import * as THREE from './vendor/three.module.min.js';

const COMMON = /* glsl */`
  uniform float uTime, uUnit, uScatter, uBoil, uRepel;
  uniform vec2 uPointer, uView;
  attribute float aU;
  attribute vec3 aRnd;
  varying float vU;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 wander(vec3 p){
    // strokes drift apart as loose marks, each on its own path
    float t = uTime * (.25 + aRnd.z * .2);
    vec3 d = vec3(aRnd.x - .5, (aRnd.z - .5) * 1.6, aRnd.y - .5);
    d += .12 * vec3(sin(t + aRnd.x * 40.), cos(t * 1.3 + aRnd.y * 40.), sin(t * .7 + aRnd.z * 40.));
    return p + d * uScatter * uUnit * 3.2;
  }
  vec4 bend(vec4 clip){
    // the cursor pushes the drawing aside
    vec2 ndc = clip.xy / clip.w, d = ndc - uPointer;
    d.x *= uView.x / uView.y;
    float l = length(d);
    vec2 push = (d / max(l, 1e-4)) * exp(-l * l * 14.) * uRepel * .09;
    push.x *= uView.y / uView.x;
    clip.xy += push * clip.w;
    return clip;
  }
`;

const PAINT = /* glsl */`
  uniform vec3 uPaper; uniform float uColor, uAlpha, uReveal, uLight, uBrushR, uBrushOn; uniform vec2 uBrush;
  varying float vU, vL, vR; varying vec3 vCol;
  float painted(){
    // colour shows where the brush has been, or everywhere once uColor is up
    vec2 q = gl_FragCoord.xy - uBrush;
    float d = length(q) * (1. + .05 * sin(atan(q.y, q.x) * 9. + vR * 6.));
    return uBrushOn * smoothstep(uBrushR, uBrushR * .86, d);
  }
  vec3 paint(vec3 c){ return mix(uPaper, c, max(uColor, painted())); }
  void gate(){
    if (vU > uReveal) discard;
    if (vL > .5 && vR > uLight) discard;
  }
`;
const LINE_VS = /* glsl */`
  ${COMMON}
  uniform float uWidth, uMinPx, uScale;
  attribute vec2 aN;
  attribute float aR, aL;
  attribute vec3 color;
  varying vec3 vCol; varying float vL, vR;
  void main(){
    vU = aU; vCol = color; vL = aL; vR = aRnd.x;
    vec3 p = position;
    float step8 = floor(uTime * 8.);
    p.xz += (vec2(hash(p.xz * 31. + step8), hash(p.zx * 17. - step8)) - .5) * uBoil * uUnit * .012;
    p = wander(p);
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    float px = -mv.z * 2. / (uView.y * projectionMatrix[1][1]) / uScale;
    float half_ = max(aR * uWidth, px * uMinPx);
    p.xz += aN * half_;
    gl_Position = bend(projectionMatrix * modelViewMatrix * vec4(p, 1.));
  }
`;
const LINE_FS = /* glsl */`
  ${PAINT}
  uniform vec3 uInk; uniform float uInkMix, uInked;
  void main(){
    gate();
    gl_FragColor = vec4(mix(paint(vCol), uInk, uInkMix * (1. - painted() * uInked)), uAlpha);
  }
`;
const FILL_VS = /* glsl */`
  ${COMMON}
  attribute vec3 color; attribute float aL;
  varying vec3 vCol; varying float vL, vR;
  void main(){
    vU = aU; vCol = color; vL = aL; vR = aRnd.x;
    vec3 p = wander(position);
    gl_Position = bend(projectionMatrix * modelViewMatrix * vec4(p, 1.));
  }
`;
const FILL_FS = /* glsl */`
  ${PAINT}
  void main(){
    gate();
    gl_FragColor = vec4(paint(vCol), uAlpha);
  }
`;

THREE.ColorManagement.enabled = false;

export const shared = {
  uTime: { value: 0 }, uPointer: { value: new THREE.Vector2(9, 9) }, uView: { value: new THREE.Vector2(1, 1) },
  uBrush: { value: new THREE.Vector2(-999, -999) }, uBrushR: { value: 0 }, uBrushOn: { value: 0 },
  uPaper: { value: new THREE.Color('#ffffff') }, uInk: { value: new THREE.Color('#0a2540') },
};

function material(line) {
  const u = {
    ...shared,
    uUnit: { value: 1 }, uScatter: { value: 0 }, uBoil: { value: 0 }, uRepel: { value: 0 },
    uAlpha: { value: 1 }, uReveal: { value: 2 }, uColor: { value: 0 }, uLight: { value: 0 },
  };
  if (line) Object.assign(u, { uWidth: { value: 1 }, uMinPx: { value: .55 }, uScale: { value: 1 }, uInkMix: { value: 0 }, uInked: { value: 0 }, uInk: { value: new THREE.Color('#0a2540') } });
  return new THREE.ShaderMaterial({
    uniforms: u, vertexShader: line ? LINE_VS : FILL_VS, fragmentShader: line ? LINE_FS : FILL_FS,
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
}

// one ribbon per stroke: two vertices a point, pushed apart along the normal in the vertex shader
function ribbon(L, xs, ys, rs, n, cyc, col, u, rnd, lit, du = 0) {
  const b = L.p.length / 3;
  for (let i = 0; i < n; i++) {
    const a = cyc ? (i + n - 1) % n : Math.max(i - 1, 0), c = cyc ? (i + 1) % n : Math.min(i + 1, n - 1);
    let ax = xs[i] - xs[a], ay = ys[i] - ys[a], bx = xs[c] - xs[i], by = ys[c] - ys[i];
    const al = Math.hypot(ax, ay), bl = Math.hypot(bx, by);
    if (al > 0) { ax /= al; ay /= al; } if (bl > 0) { bx /= bl; by /= bl; }
    if (al === 0) { ax = bx; ay = by; } if (bl === 0) { bx = ax; by = ay; }
    let tx = ax + bx, ty = ay + by; const tl = Math.hypot(tx, ty);
    if (tl < 1e-4) { tx = bx; ty = by; } else { tx /= tl; ty /= tl; }
    // miter, limited so sharp turns do not spike
    const m = Math.min(1 / Math.max(tx * bx + ty * by, .5), 2), nx = -ty * m, ny = tx * m;
    for (const sd of [1, -1]) { L.p.push(xs[i], 0, ys[i]); L.n.push(nx * sd, ny * sd); L.r.push(rs[i]); L.c.push(col.r, col.g, col.b); L.u.push(u + du * i / n); L.rnd.push(...rnd); L.l.push(lit); }
  }
  const segs = cyc ? n : n - 1;
  for (let i = 0; i < segs; i++) { const p = b + i * 2, q = b + ((i + 1) % n) * 2; L.i.push(p, p + 1, q, q, p + 1, q + 1); }
}

// round the corners of an ink stroke (two rounds of Chaikin's corner cutting), so lines read as one clean sweep
function soften(xs, ys, rs, n, cyc) {
  for (let k = 0; k < 2; k++) {
    const X = [], Y = [], R = [];
    if (!cyc) { X.push(xs[0]); Y.push(ys[0]); R.push(rs[0]); }
    const m = cyc ? n : n - 1;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n;
      X.push(xs[i] * .75 + xs[j] * .25, xs[i] * .25 + xs[j] * .75);
      Y.push(ys[i] * .75 + ys[j] * .25, ys[i] * .25 + ys[j] * .75);
      R.push(rs[i] * .75 + rs[j] * .25, rs[i] * .25 + rs[j] * .75);
    }
    if (!cyc) { X.push(xs[n - 1]); Y.push(ys[n - 1]); R.push(rs[n - 1]); }
    xs = X; ys = Y; rs = R; n = X.length;
  }
  return [xs, ys, rs, n];
}

function build(dv, base, d, pal) {
  let o = base + d.off;
  const F = { p: [], c: [], u: [], rnd: [], l: [], i: [] };
  const lists = () => ({ p: [], n: [], r: [], c: [], u: [], rnd: [], l: [], i: [] });
  const L = lists(), E = lists();
  for (let s = 0; s < d.strokes; s++) {
    const col = pal[dv.getUint8(o)], flags = dv.getUint8(o + 1), rmax = dv.getFloat32(o + 4, true);
    let n = dv.getUint16(o + 2, true);
    o += 8;
    let xs = new Float32Array(n), ys = new Float32Array(n), rs = new Float32Array(n);
    for (let i = 0; i < n; i++) { xs[i] = dv.getUint16(o + i * 4, true) * d.q; ys[i] = dv.getUint16(o + i * 4 + 2, true) * d.q; }
    o += n * 4;
    for (let i = 0; i < n; i++) rs[i] = dv.getUint8(o + i) / 255 * rmax;
    o += n;
    if (!(flags & 1) && n > 2) [xs, ys, rs, n] = soften(xs, ys, rs, n, flags & 4);
    const u = s / d.strokes, rnd = [Math.random(), Math.random(), Math.random()], lit = flags & 8 ? 1 : 0;
    if (flags & 1) {
      const pts = [];
      for (let i = 0; i < n; i++) pts.push(new THREE.Vector2(xs[i], ys[i]));
      const b = F.p.length / 3;
      for (let i = 0; i < n; i++) { F.p.push(xs[i], 0, ys[i]); F.c.push(col.r, col.g, col.b); F.u.push(u); F.rnd.push(...rnd); F.l.push(lit); }
      for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) F.i.push(b + t[0], b + t[1], b + t[2]);
      // the fill's own outline, which closes the hairline gaps between neighbouring fills
      if (flags & 2) ribbon(E, xs, ys, rs, n, true, col, u, rnd, lit);
    } else if (flags & 2) ribbon(L, xs, ys, rs, n, flags & 4, col, u, rnd, lit, 1 / d.strokes);
  }
  const geo = (pos, idx, attrs) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    for (const [k, v, n] of attrs) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    g.setIndex(idx);
    return g;
  };
  const strip = l => new THREE.Mesh(geo(l.p, l.i, [['aN', l.n, 2], ['aR', l.r, 1], ['color', l.c, 3], ['aU', l.u, 1], ['aRnd', l.rnd, 3], ['aL', l.l, 1]]), material(true));
  const out = { meshes: [] };
  if (F.i.length) out.fill = new THREE.Mesh(geo(F.p, F.i, [['color', F.c, 3], ['aU', F.u, 1], ['aRnd', F.rnd, 3], ['aL', F.l, 1]]), material(false));
  if (E.i.length) out.edge = strip(E);
  if (L.i.length) out.line = strip(L);
  for (const m of [out.fill, out.edge, out.line]) if (m) { m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; out.meshes.push(m); }
  return out;
}

export async function loadShot(url) {
  const buf = await (await fetch(url)).arrayBuffer();
  const dv = new DataView(buf), hl = dv.getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  const pal = H.pal.map(c => new THREE.Color(c));
  for (const d of H.drawings) Object.assign(d, build(dv, 4 + hl, d, pal));
  return H;
}
