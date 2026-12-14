// Team photos: wherever the cursor passes, the photo turns into a flat-colour drawing with ink lines.
const INK = [10, 37, 64];

function toon(src, w, h) {
  const n = w * h, R = 4;
  let a = new Float32Array(n * 3), b = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = src[i * 4]; a[i * 3 + 1] = src[i * 4 + 1]; a[i * 3 + 2] = src[i * 4 + 2]; }
  // bilateral filter, a few times: skin and cloth go flat while the edges between them stay sharp
  const ws = []; for (let d = 0; d <= 2 * R * R; d++) ws.push(Math.exp(-d / 18));
  const wr = new Float32Array(766); for (let d = 0; d < 766; d++) wr[d] = Math.exp(-(d * d) / (2 * 34 * 34));
  for (let pass = 0; pass < 4; pass++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k0 = (y * w + x) * 3, r0 = a[k0], g0 = a[k0 + 1], b0 = a[k0 + 2];
      let sr = 0, sg = 0, sb = 0, sw = 0;
      for (let dy = -R; dy <= R; dy += 2) { const v = y + dy; if (v < 0 || v >= h) continue;
        for (let dx = -R; dx <= R; dx += 2) { const u = x + dx; if (u < 0 || u >= w) continue;
          const k = (v * w + u) * 3, r = a[k], g = a[k + 1], bl = a[k + 2];
          const wt = ws[dx * dx + dy * dy] * wr[(Math.abs(r - r0) + Math.abs(g - g0) + Math.abs(bl - b0)) | 0];
          sr += r * wt; sg += g * wt; sb += bl * wt; sw += wt; } }
      b[k0] = sr / sw; b[k0 + 1] = sg / sw; b[k0 + 2] = sb / sw;
    }
    [a, b] = [b, a];
  }
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = (a[i * 3] * .3 + a[i * 3 + 1] * .59 + a[i * 3 + 2] * .11) / 255;
  // a soft copy of the tones, for finding lines
  const blur = (srcA, rad) => { const t = new Float32Array(n), o = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let d = -rad; d <= rad; d++) { const u = x + d; if (u >= 0 && u < w) { s += srcA[y * w + u]; c++; } } t[y * w + x] = s / c; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let d = -rad; d <= rad; d++) { const v = y + d; if (v >= 0 && v < h) { s += t[v * w + x]; c++; } } o[y * w + x] = s / c; }
    return o; };
  const g1 = blur(lum, 1), g2 = blur(lum, 3);
  const out = new Uint8ClampedArray(n * 4), L = 6;
  for (let i = 0; i < n; i++) {
    const l = lum[i];
    // a handful of flat tones with soft steps between them
    const f = l * L, fr = f - Math.floor(f), lq = (Math.floor(f) + .5 + Math.max(-.5, Math.min(.5, (fr - .5) * 5))) / L;
    const s = (lq * .8 + l * .2) / Math.max(l, .03);
    let r = a[i * 3] * s, g = a[i * 3 + 1] * s, bl = a[i * 3 + 2] * s;
    const m = (r + g + bl) / 3; r = m + (r - m) * 1.25; g = m + (g - m) * 1.25; bl = m + (bl - m) * 1.25;
    // ink where a thin dark feature sits against lighter surroundings
    const e = Math.max(0, Math.min(1, ((g2[i] - g1[i]) - .018) / .03)) * .9;
    out[i * 4] = r + (INK[0] - r) * e; out[i * 4 + 1] = g + (INK[1] - g) * e; out[i * 4 + 2] = bl + (INK[2] - bl) * e; out[i * 4 + 3] = src[i * 4 + 3];
  }
  return new ImageData(out, w, h);
}

function setup(img) {
  const w = img.naturalWidth, h = img.naturalHeight;
  const art = document.createElement('canvas'); art.width = w; art.height = h;
  const ax = art.getContext('2d', { willReadFrequently: true });
  ax.drawImage(img, 0, 0);
  ax.putImageData(toon(ax.getImageData(0, 0, w, h).data, w, h), 0, 0);
  const mask = document.createElement('canvas'); mask.width = w; mask.height = h;
  const mx = mask.getContext('2d');
  const view = document.createElement('canvas'); view.width = w; view.height = h; view.className = 'toon';
  const vx = view.getContext('2d');
  img.parentNode.insertBefore(view, img.nextSibling);
  const paint = e => {
    const r = view.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * w, y = (e.clientY - r.top) / r.height * h, rad = w * .2;
    const g = mx.createRadialGradient(x, y, rad * .45, x, y, rad);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    mx.fillStyle = g; mx.beginPath(); mx.arc(x, y, rad, 0, 7); mx.fill();
    vx.globalCompositeOperation = 'copy'; vx.drawImage(mask, 0, 0);
    vx.globalCompositeOperation = 'source-in'; vx.drawImage(art, 0, 0);
  };
  view.addEventListener('pointermove', paint);
  view.addEventListener('pointerdown', paint);
}

const imgs = [...document.querySelectorAll('.people img')];
const io = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); const go = () => setTimeout(() => setup(e.target), 0); e.target.complete ? go() : e.target.addEventListener('load', go); }
}, { rootMargin: '600px' });
imgs.forEach(i => io.observe(i));
