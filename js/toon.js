// Team photos start as ink line drawings, like the art at the top of the page. The cursor paints the photograph back in.
const INK = [10, 37, 64], S = 800;

function boxBlur(a, w, h, rad, times) {
  const n = w * h; let s = a, t = new Float32Array(n), o = new Float32Array(n);
  for (let k = 0; k < times; k++) {
    for (let y = 0; y < h; y++) { let acc = 0, c = 0; const row = y * w;
      for (let x = -rad; x < w; x++) { const add = x + rad, sub = x - rad - 1; if (add < w) { acc += s[row + add]; c++; } if (sub >= 0) { acc -= s[row + sub]; c--; } if (x >= 0) t[row + x] = acc / c; } }
    for (let x = 0; x < w; x++) { let acc = 0, c = 0;
      for (let y = -rad; y < h; y++) { const add = y + rad, sub = y - rad - 1; if (add < h) { acc += t[add * w + x]; c++; } if (sub >= 0) { acc -= t[sub * w + x]; c--; } if (y >= 0) o[y * w + x] = acc / c; } }
    s = o; o = new Float32Array(n);
  }
  return s;
}

function lineArt(src, w, h) {
  const n = w * h, R = 6;
  let a = new Float32Array(n * 3), b = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = src[i * 4]; a[i * 3 + 1] = src[i * 4 + 1]; a[i * 3 + 2] = src[i * 4 + 2]; }
  // flatten skin, hair and cloth first (bilateral filter), so the lines that survive are the real edges and not texture
  const wr = new Float32Array(766); for (let d = 0; d < 766; d++) wr[d] = Math.exp(-(d * d) / (2 * 40 * 40));
  for (let pass = 0; pass < 4; pass++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k0 = (y * w + x) * 3, r0 = a[k0], g0 = a[k0 + 1], b0 = a[k0 + 2];
      let sr = 0, sg = 0, sb = 0, sw = 0;
      for (let dy = -R; dy <= R; dy += 3) { const v = y + dy; if (v < 0 || v >= h) continue;
        for (let dx = -R; dx <= R; dx += 3) { const u = x + dx; if (u < 0 || u >= w) continue;
          const k = (v * w + u) * 3, r = a[k], g = a[k + 1], bl = a[k + 2];
          const wt = wr[(Math.abs(r - r0) + Math.abs(g - g0) + Math.abs(bl - b0)) | 0];
          sr += r * wt; sg += g * wt; sb += bl * wt; sw += wt; } }
      b[k0] = sr / sw; b[k0 + 1] = sg / sw; b[k0 + 2] = sb / sw;
    }
    [a, b] = [b, a];
  }
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) lum[i] = (a[i * 3] * .3 + a[i * 3 + 1] * .59 + a[i * 3 + 2] * .11) / 255;
  // a line is where a narrow band is darker than its wider surroundings
  const g1 = boxBlur(lum, w, h, 1, 3), g2 = boxBlur(lum, w, h, 4, 3);
  const bin = new Uint8Array(n);
  for (let i = 0; i < n; i++) bin[i] = g2[i] - g1[i] > .012 + .02 * g2[i] ? 1 : 0;
  // nothing along the rim of the round crop, and nothing where marks crowd together, such as leaves
  const al = new Float32Array(n); for (let i = 0; i < n; i++) al[i] = src[i * 4 + 3] / 255;
  const inside = boxBlur(al, w, h, 16, 2), busy = boxBlur(Float32Array.from(bin), w, h, 10, 2);
  for (let i = 0; i < n; i++) if (inside[i] < .995 || busy[i] > .52) bin[i] = 0;
  // drop specks: keep only connected marks of a decent size
  const lab = new Int32Array(n), stack = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (!bin[i] || lab[i]) continue;
    let top = 0, count = 0; stack[top++] = i; lab[i] = 1; const members = [];
    while (top) { const p = stack[--top]; members.push(p); count++; const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const u = x + dx, v = y + dy; if (u < 0 || v < 0 || u >= w || v >= h) continue; const q = v * w + u; if (bin[q] && !lab[q]) { lab[q] = 1; stack[top++] = q; } } }
    if (count < 90) for (const p of members) bin[p] = 0;
  }
  const soft = boxBlur(Float32Array.from(bin), w, h, 1, 2);
  const out = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const e = Math.max(0, Math.min(1, (soft[i] - .3) / .3));
    out[i * 4] = 255 + (INK[0] - 255) * e; out[i * 4 + 1] = 255 + (INK[1] - 255) * e; out[i * 4 + 2] = 255 + (INK[2] - 255) * e; out[i * 4 + 3] = src[i * 4 + 3];
  }
  return new ImageData(out, w, h);
}

function setup(img) {
  const mk = cls => { const c = document.createElement('canvas'); c.width = c.height = S; if (cls) c.className = cls; return c; };
  const photo = mk(), px = photo.getContext('2d', { willReadFrequently: true });
  px.imageSmoothingQuality = 'high'; px.drawImage(img, 0, 0, S, S);
  const art = mk('art'), view = mk('toon'), mask = mk();
  art.getContext('2d').putImageData(lineArt(px.getImageData(0, 0, S, S).data, S, S), 0, 0);
  const mx = mask.getContext('2d'), vx = view.getContext('2d');
  img.after(art, view);
  img.parentNode.classList.add('drawn');
  const paint = e => {
    const r = view.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * S, y = (e.clientY - r.top) / r.height * S, rad = S * .2;
    const g = mx.createRadialGradient(x, y, rad * .45, x, y, rad);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    mx.fillStyle = g; mx.beginPath(); mx.arc(x, y, rad, 0, 7); mx.fill();
    vx.globalCompositeOperation = 'copy'; vx.drawImage(mask, 0, 0);
    vx.globalCompositeOperation = 'source-in'; vx.drawImage(photo, 0, 0);
  };
  view.addEventListener('pointermove', paint);
  view.addEventListener('pointerdown', paint);
}

const io = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); const go = () => setTimeout(() => setup(e.target), 30); e.target.complete ? go() : e.target.addEventListener('load', go); }
}, { rootMargin: '1500px' });
document.querySelectorAll('.people img').forEach(i => io.observe(i));
