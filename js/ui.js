// Everything on the page that is not the 3D scene: headings, the exposure sheet.
import { ready, hooks } from './main.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const body = document.body, root = document.documentElement;
const film = $('#film'), sheet = $('#sheet'), studio = $('#studio');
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
  // the header turns white over the sky and over the navy sheet that follows it
  const sr = studio.getBoundingClientRect(), navy = sr.top < 60 && sr.bottom > 40;
  body.classList.toggle('sky', sr.bottom > 40 && (st.light > .5 || navy));
  body.classList.toggle('past', sr.bottom <= 40);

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

// the statement after the film inks in word by word as it comes up the screen
const say = $('#say');
say.innerHTML = say.textContent.trim().split(/\s+/).map(w => `<span>${w}</span>`).join(' ');
const words = $$('span', say);
const lightUp = () => {
  const r = say.getBoundingClientRect(), k = clamp((innerHeight * .82 - r.top) / (r.height + innerHeight * .3));
  words.forEach((w, i) => w.classList.toggle('lit', i < k * (words.length + 1)));
};
addEventListener('scroll', lightUp, { passive: true }); lightUp();
