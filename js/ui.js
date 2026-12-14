// Everything on the page that is not the 3D scene: loader, headings, the exposure sheet, the cursor ring.
import { ready, hooks } from './main.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const body = document.body, root = document.documentElement;
const film = $('#film'), sheet = $('#sheet'), fno = $('#fno'), cursor = $('#cursor'), count = $('#count'), loader = $('#loader');
const marks = $$('.film [data-a]').map(el => ({ el, a: +el.dataset.a, b: +el.dataset.b }));
const row = r => $(`.row[data-r="${r}"]`, sheet), cellsOf = r => $('.cells', row(r));

// loader: a frame counter that runs up while the drawings download
let shown = 0, done = false;
const tick = setInterval(() => {
  shown = Math.min(shown + (done ? 9 : Math.max(.4, (82 - shown) * .06)), 96);
  count.textContent = String(Math.floor(shown)).padStart(3, '0');
  loader.style.setProperty('--load', shown / 96);
  if (shown >= 96) { clearInterval(tick); start(); }
}, 40);

let S = null, built = false;
ready.then(s => { S = s; done = true; });
function start() {
  body.classList.remove('loading');
  S.intro = -.25;
  scrollTo(0, scrollY);
}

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

// headings further down the page come up when they scroll into view
const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) e.target.classList.add('on'); }, { threshold: .35 });
$$('.big').forEach(el => io.observe(el));

let lastY = scrollY, vel = 0, cx = -100, cy = -100;
hooks.push(s => {
  if (!s.cels.length) return;
  if (!built) build();
  const p = s.p, st = s.st;
  for (const m of marks) m.el.classList.toggle('on', !body.classList.contains('loading') && p >= m.a && p < m.b);
  body.classList.toggle('sky', st.light > .5);
  body.classList.toggle('past', film.getBoundingClientRect().bottom < 70);

  // the sheet fills in as each pass arrives
  const n = s.cels.length;
  s.cels.forEach((c, i) => {
    c.m.classList.toggle('on', c.late ? st.film > .5 : c.appear > .5);
    c.mc.classList.toggle('on', st.flood * n > i);
    c.ml.classList.toggle('on', st.light * n > i);
  });
  s.setMark.classList.toggle('on', st.world > .2);
  row('key').classList.add('live');
  row('tween').classList.toggle('live', st.tweenK > 0);
  row('colour').classList.toggle('live', st.brushOn > 0);
  row('light').classList.toggle('live', st.light > 0);
  row('set').classList.toggle('live', st.world > 0);
  sheet.style.setProperty('--ph', clamp(s.fh / 96));
  fno.textContent = 'f ' + String(s.frame).padStart(3, '0');

  // squash and stretch: the display type widens with the speed of the scroll
  vel += ((scrollY - lastY) - vel) * .18; lastY = scrollY;
  root.style.setProperty('--wd', (64 + clamp(Math.abs(vel) / 3, 0, 26)).toFixed(1));

  // cursor ring; during the colour pass it is the size of the brush
  cx += (s.px - cx) * .3; cy += (s.py - cy) * .3;
  cursor.style.transform = `translate(${cx}px,${cy}px)`;
  const brush = st.brushOn > .5 && st.flood < .25;
  cursor.style.setProperty('--r', brush ? Math.round(s.vh * .4) + 'px' : '26px');
  cursor.firstElementChild.dataset.l = s.down ? '' : st.run > .5 && st.brushOn < .5 || st.orbit > .5 ? 'drag' : '';
  cursor.classList.toggle('off', !s.seen || st.flood >= .25 && st.flood < 1);
});
