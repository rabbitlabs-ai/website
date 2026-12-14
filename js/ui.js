// Everything on the page that is not the 3D scene: headings, the exposure sheet.
import { ready, hooks } from './main.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const body = document.body, root = document.documentElement;
const film = $('#film'), sheet = $('#sheet'), gl = $('#gl'), stage = gl.parentNode, screen_ = $('#screen');
const marks = $$('.film [data-a]').map(el => ({ el, a: +el.dataset.a, b: +el.dataset.b }));
const row = r => $(`.row[data-r="${r}"]`, sheet), cellsOf = r => $('.cells', row(r));

let S = null, built = false;
ready.then(s => { S = s; });

function build() {
  const N = 96, pc = n => (n - 1) / N * 100 + '%', w = k => `calc(${k / N * 100}% - 1.5px)`;
  const add = (r, c, span) => { const i = document.createElement('i'); i.style.left = pc(c.n); i.style.width = w(span); cellsOf(r).append(i); return i; };
  for (const c of S.cels) {
    c.m = add(c.key ? 'key' : 'tween', c, 1);
    c.late = c.n > 76;
    c.mc = add('colour', c, Math.min(c.end, N + 1) - c.n);
    c.ml = add('light', c, Math.min(c.end, N + 1) - c.n);
  }
  const all = document.createElement('i'); all.style.left = 0; all.style.width = '100%'; all.style.transformOrigin = '0 50%'; cellsOf('set').append(all);
  S.setMark = all;
  built = true;
}

hooks.push(s => {
  if (!s.cels.length) return;
  if (!built) build();
  const p = s.p, st = s.st;
  for (const m of marks) m.el.classList.toggle('on', p >= m.a && p < m.b);
  body.classList.toggle('sky', st.light > .5 && st.dock < .35);
  body.classList.toggle('past', film.getBoundingClientRect().bottom < 70);

  // at the end the canvas shrinks into the laptop's screen
  const sc = screen_.getBoundingClientRect(), stg = gl.parentNode.getBoundingClientRect(), k = st.dock;
  root.style.setProperty('--ar', (s.vw / s.vh).toFixed(4));
  stage.style.setProperty('--dock', k.toFixed(3));
  const z = 1 + (sc.width / s.vw - 1) * k;
  gl.style.transform = k > 0 ? `translate(${(sc.left - stg.left) * k}px,${(sc.top - stg.top) * k}px) scale(${z})` : '';

  // the sheet fills in as each pass arrives
  const n = s.cels.length;
  s.cels.forEach((c, i) => {
    c.m.classList.toggle('on', c.late ? st.film > .5 : c.appear > .5 && s.p > .09);
    c.mc.classList.toggle('on', st.flood * n > i);
    c.ml.classList.toggle('on', st.light * n > i);
  });
  s.setMark.classList.toggle('on', st.world > .2);
  row('key').classList.add('live');
  row('tween').classList.toggle('live', st.tweenK > 0);
  row('colour').classList.toggle('live', st.flood > 0);
  row('light').classList.toggle('live', st.light > 0);
  row('set').classList.toggle('live', st.world > 0);
  sheet.style.setProperty('--ph', clamp(s.fh / 96));

});

// try typefaces on the live page: open the site with ?fonts
const FACES = [
  ['Cabinet', "'Cabinet Grotesk'", "'Cabinet Grotesk'", 500, '-.03em'],
  ['Clash', "'Clash Display'", 'Switzer', 500, '-.02em'],
  ['Funnel', "'Funnel Display'", "'Funnel Sans'", 500, '-.03em'],
  ['Syne', 'Syne', 'Switzer', 600, '-.04em'],
  ['Zodiak', 'Zodiak', 'Switzer', 400, '-.025em'],
  ['Fraunces', 'Fraunces', 'Switzer', 400, '-.03em'],
];
const setFace = i => {
  const f = FACES[i] || FACES[0];
  for (const [k, v] of [['--hf', f[1]], ['--bf', f[2]], ['--hw', f[3]], ['--ht', f[4]]]) root.style.setProperty(k, v);
  try { localStorage.setItem('face', i); } catch {}
  $$('.fonts button').forEach((b, j) => b.classList.toggle('on', j === i));
};
if (new URLSearchParams(location.search).has('fonts')) {
  const bar = document.createElement('div'); bar.className = 'fonts';
  FACES.forEach((f, i) => { const b = document.createElement('button'); b.textContent = `${i + 1} ${f[0]}`; b.onclick = () => setFace(i); bar.append(b); });
  body.append(bar);
  let saved = 0; try { saved = +localStorage.getItem('face') || 0; } catch {}
  setFace(saved);
}
