// The parts of the shot that are 3D models: the aircraft and the painted sky dome (assets/set.bin, see tools/export_set.py).
import * as THREE from './vendor/three.module.min.js';

const VS = /* glsl */`
  uniform float uHull;
  varying vec2 vUv; varying vec3 vW;
  void main(){
    vUv = uv;
    vec4 w = modelMatrix * vec4(position + normal * uHull, 1.);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const FS = /* glsl */`
  uniform sampler2D uMap; uniform vec3 uCol, uPaper, uFrom; uniform float uUseMap, uR, uHullK;
  varying vec2 vUv; varying vec3 vW;
  void main(){
    // the model grows outward from one point: first as a white shape with an ink outline, then its colour follows
    float d = distance(vW, uFrom);
    if (d > uR) discard;
    vec3 c = mix(uCol, texture2D(uMap, vUv).rgb, uUseMap);
    gl_FragColor = vec4(mix(c, uPaper, smoothstep(uR - 4.5, uR - 2.5, d) * (1. - uHullK)), 1.);
  }
`;

export async function loadSet(url, H, paper) {
  const buf = await (await fetch(url)).arrayBuffer();
  const dv = new DataView(buf), hl = dv.getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))).meshes;
  const tl = new THREE.TextureLoader();
  const tex = { 'plane.png.001': tl.load('assets/plane.jpg'), 'sky_dif.jpg.001': tl.load('assets/sky.jpg') };
  const group = new THREE.Group(), parts = [];
  let sky = null;
  const srgb = v => v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055;
  for (const m of meta) {
    const base = 4 + hl + m.off, n = m.n;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf.slice(base, base + n * 12)), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(buf.slice(base + n * 12, base + n * 24)), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf.slice(base + n * 24, base + n * 32)), 2));
    const frames = H.obs[m.name];
    if (m.name.startsWith('sky')) {
      sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex[m.tex], side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false }));
      sky.renderOrder = -10; sky.frustumCulled = false; sky.matrixAutoUpdate = false; sky.userData.frames = frames;
      group.add(sky);
      continue;
    }
    const mk = hull => new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, side: hull ? THREE.BackSide : THREE.DoubleSide,
      uniforms: {
        uMap: { value: m.tex ? tex[m.tex] : null }, uUseMap: { value: m.tex && !hull ? 1 : 0 }, uR: { value: 0 }, uFrom: { value: new THREE.Vector3() }, uHullK: { value: hull ? 1 : 0 }, uPaper: { value: paper },
        uCol: { value: hull ? new THREE.Color('#0b0b0d') : new THREE.Color(...(m.col || [1, 1, 1]).map(srgb)) }, uHull: { value: hull ? .018 : 0 },
      },
    });
    for (const hull of [true, false]) {
      const mesh = new THREE.Mesh(g, mk(hull));
      mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.userData.frames = frames; mesh.userData.hull = hull;
      group.add(mesh); parts.push(mesh);
    }
  }
  const at = (mesh, fi) => { const a = mesh.userData.frames[fi]; mesh.matrix.set(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8], a[9], a[10], a[11], 0, 0, 0, 1); mesh.matrixWorldNeedsUpdate = true; };
  return {
    group, sky, parts,
    update(fi, amount, skyAmount) {
      sky.visible = skyAmount > .002; sky.material.opacity = skyAmount; at(sky, fi);
      for (const p of parts) { p.visible = amount > .002; at(p, fi); }
      const e = parts[0].matrix.elements;      // grows out from the fuselage
      for (const p of parts) { p.material.uniforms.uR.value = amount * 30; p.material.uniforms.uFrom.value.set(e[12], e[13], e[14]); }
    },
  };
}
