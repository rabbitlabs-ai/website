// Everything on the page that is not the 3D scene: headings, the exposure sheet, the tool on the laptop.
import { ready, hooks } from './main.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const body = document.body;
const film = $('#film'), sheet = $('#sheet'), gl = $('#gl'), stage = gl.parentNode;
const app = $('#app'), view = $('#view'), frame = $('#frame'), tl = $('#tl'), frNo = $('#fr');
const marks = $$('.film [data-a]').map(el => ({ el, a: +el.dataset.a, b: +el.dataset.b, c: +(el.dataset.c || -9) }));
const row = r => $(`.row[data-r="${r}"]`, sheet);
const toolRow = r => $(`.row[data-r="${r}"]`, tl);

let S = null, built = false;
ready.then(s => { S = s; });

// one mark per drawing in each row of a sheet
function fill(root) {
  const N = 96, pc = n => (n - 1) / N * 100 + '%', w = k => `calc(${k / N * 100}% - 1.5px)`;
  const cells = r => $(`.row[data-r="${r}"] .cells`, root);
  const add = (r, c, span) => { const i = document.createElement('i'); i.style.left = pc(c.n); i.style.width = w(span); cells(r).append(i); return i; };
  const out = S.cels.map(c => ({ m: add(c.key ? 'key' : 'tween', c, 1), mc: add('colour', c, Math.min(c.end, N + 1) - c.n), ml: add('light', c, Math.min(c.end, N + 1) - c.n), late: c.n > 76 }));
  const all = document.createElement('i'); all.style.left = 0; all.style.width = '100%'; cells('set').append(all);
  out.set = all;
  return out;
}
let onSheet, onTool;
function build() { onSheet = fill(sheet); onTool = fill(tl); built = true; }

hooks.push(s => {
  if (!s.cels.length) return;
  if (!built) build();
  const p = s.p, st = s.st, dm = st.demo, n = s.cels.length;
  // each heading arrives large in the middle while the scene falls out of focus, then drifts to its corner as you keep scrolling
  let soft = 0; const now = performance.now(), dt = Math.min((now - (film._t || now)) / 1000, .1); film._t = now;
  for (const m of marks) {
    const on = p >= m.a && p < m.b;
    m.el.classList.toggle('on', on);
    if (m.c < 0) continue;
    // however fast the scroll, a heading that has just arrived holds in the middle for a moment before it moves off
    if (on && !m.was && m.from < m.a) m.t0 = now;
    m.was = on; m.from = p;
    const age = (now - (m.t0 ?? -1e9)) / 1000;
    const io = x => x * x * (3 - 2 * x), sp = (x, a, b) => clamp((x - a) / (b - a));
    const want = on ? 1 - io(sp(p, m.b - .014, m.b)) : 0;
    m.show = (m.show ?? want) + clamp(want - (m.show ?? want), -dt / .3, dt / .5);
    const show = io(m.show), u = Math.min(sp(p, m.c - .03, m.c + .02), sp(age, .9, 2)), k = u * u * u * (u * (u * 6 - 15) + 10);
    const h = m.el.firstElementChild, w = h.offsetWidth, z = Math.min(1.5, (s.vw - 36) / w, s.vw * .62 / w + .45);
    const x = (s.vw - w * z) / 2 - m.el.offsetLeft, y = s.vh * .45 - h.offsetHeight * z / 2 - m.el.offsetTop;
    const sc = 1 + (z - 1) * (1 - k);
    m.el.style.opacity = show.toFixed(3);
    m.el.style.transform = `translate(${(x * (1 - k)).toFixed(1)}px,${(y * (1 - k) + (1 - show) * 14).toFixed(1)}px) scale(${sc.toFixed(4)})`;
    m.el.lastElementChild.style.opacity = (k * k * .8).toFixed(3);
    soft = Math.max(soft, show * (1 - k));
  }
  if (soft !== film._soft) { film._soft = soft; gl.style.filter = soft > .004 ? `blur(${(soft * 12).toFixed(1)}px) opacity(${(1 - soft * .55).toFixed(3)})` : ''; }
  body.classList.toggle('sky', st.light > .5 && st.dock < .35);
  body.classList.toggle('past', film.getBoundingClientRect().bottom < 70);

  // at the end the canvas shrinks into the tool's viewport on the laptop
  const k = st.dock;
  stage.style.setProperty('--dock', k.toFixed(3));
  if (k > 0) {
    const v = view.getBoundingClientRect(), stg = stage.getBoundingClientRect(), m = v.width * .03 * 1;
    const fw = v.width - 2 * m, z1 = fw / s.vw, fhh = Math.min(v.height - 2 * m, s.vh * z1), top = (v.height - fhh) / 2;
    frame.style.cssText = `left:${m}px;top:${top}px;width:${fw}px;height:${fhh}px`;
    const cut = Math.max(0, (s.vh - fhh / z1) / 2) * k;        // a tall window is cropped to the frame
    gl.style.transform = `translate(${(v.left + m - stg.left) * k}px,${(v.top + top + fhh / 2 - s.vh * z1 / 2 - stg.top) * k}px) scale(${1 + (z1 - 1) * k})`;
    gl.style.clipPath = cut > .5 ? `inset(${cut}px 0)` : '';
    gl.style.opacity = dm.fade;

    // the tool itself
    s.cels.forEach((c, i) => {
      const o = onTool[i];
      o.m.classList.toggle('on', c.key || i < dm.tw * n);
      o.mc.classList.toggle('on', dm.flood * n > i);
      o.ml.classList.toggle('on', dm.light * n > i);
    });
    onTool.set.classList.toggle('on', dm.world > .5);
    // the row being worked on is the one that reads dark
    const at = dm.tw < 1 ? 'tween' : dm.flood < 1 ? 'colour' : dm.light < 1 ? 'light' : dm.world < 1 ? 'set' : null;
    for (const r of ['key', 'tween', 'colour', 'light', 'set']) toolRow(r).classList.toggle('live', at ? r === at || r === 'key' && at === 'tween' && dm.tw === 0 : true);
    frNo.textContent = Math.floor(s.fh) + 1;
    tl.style.setProperty('--ph', clamp(s.fh / 96));
  } else if (gl.style.transform) { gl.style.transform = gl.style.clipPath = gl.style.opacity = ''; }

  // the sheet fills in as each pass arrives
  s.cels.forEach((c, i) => {
    const o = onSheet[i];
    o.m.classList.toggle('on', o.late ? st.film > .5 : c.appear > .5 && s.p > .09);
    o.mc.classList.toggle('on', st.flood * n > i);
    o.ml.classList.toggle('on', st.light * n > i);
  });
  onSheet.set.classList.toggle('on', st.world > .2);
  row('key').classList.add('live');
  row('tween').classList.toggle('live', st.tweenK > 0);
  row('colour').classList.toggle('live', st.flood > 0);
  row('light').classList.toggle('live', st.light > 0);
  row('set').classList.toggle('live', st.world > 0);
  sheet.style.setProperty('--ph', clamp(s.fh / 96));
});
