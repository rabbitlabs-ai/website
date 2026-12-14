// Team portraits are line drawings. The cursor paints the photograph back in, and it stays.
for (const pic of document.querySelectorAll('.people .pic')) {
  const S = 800, photo = new Image();
  photo.src = pic.dataset.photo;
  const view = document.createElement('canvas'), mask = document.createElement('canvas');
  view.width = view.height = mask.width = mask.height = S;
  const vx = view.getContext('2d'), mx = mask.getContext('2d');
  pic.append(view);
  const paint = e => {
    if (!photo.complete) return;
    const r = view.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * S, y = (e.clientY - r.top) / r.height * S, rad = S * .19;
    const g = mx.createRadialGradient(x, y, rad * .45, x, y, rad);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    mx.fillStyle = g; mx.beginPath(); mx.arc(x, y, rad, 0, 7); mx.fill();
    vx.globalCompositeOperation = 'copy'; vx.drawImage(mask, 0, 0);
    vx.globalCompositeOperation = 'source-in'; vx.drawImage(photo, 0, 0, S, S);
  };
  view.addEventListener('pointermove', paint);
  view.addEventListener('pointerdown', paint);
}
