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
