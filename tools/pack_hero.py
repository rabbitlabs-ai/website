# Pack the raw dump from export_hero.py into assets/shot.bin: header JSON + quantized strokes.
# usage: pack_hero.py raw.json out.bin
import json, struct, sys
import numpy as np

raw, out = sys.argv[1], sys.argv[2]
D = json.load(open(raw))
OBJ = 'Bane_GP'
KIND = {'Bane_CleanUp': 'line', 'color': 'color', 'Humo_Back': 'fx', 'Humo_Front': 'fx', 'Propuslor_Front': 'fx',
        'Placa 01': 'fx', 'Placa 02': 'fx', 'Placa 02.001': 'fx'}

def srgb(c):
    c = np.clip(np.array(c[:3]), 0, 1)
    v = np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
    return '#%02x%02x%02x' % tuple(int(round(x * 255)) for x in v)

def rdp(P, eps):
    n = len(P)
    if n < 3: return np.arange(n)
    keep = np.zeros(n, bool); keep[0] = keep[-1] = True
    st = [(0, n - 1)]
    while st:
        a, b = st.pop()
        if b <= a + 1: continue
        A, B = P[a], P[b]; d = B - A; L = np.dot(d, d)
        Q = P[a + 1:b] - A
        if L < 1e-18: dist = np.linalg.norm(Q, axis=1)
        else:
            t = np.clip(Q @ d / L, 0, 1); dist = np.linalg.norm(Q - np.outer(t, d), axis=1)
        i = int(np.argmax(dist))
        if dist[i] > eps:
            m = a + 1 + i; keep[m] = True; st.append((a, m)); st.append((m, b))
    return np.nonzero(keep)[0]

ob = D['objects'][OBJ]
mats = ob['mats']
pal, palidx = [], {}
def pid(hexc):
    if hexc not in palidx: palidx[hexc] = len(pal); pal.append(hexc)
    return palidx[hexc]

frames = D['frames']
off = {f['f']: (f['ob'][OBJ][3], f['ob'][OBJ][11]) for f in frames}
payload = bytearray()
drawings = []
tot_in = tot_out = 0
for L in ob['layers']:
    kind = KIND.get(L['name'])
    if not kind: continue
    keys = L['keys']
    for ki, k in enumerate(keys):
        end = keys[ki + 1]['n'] if ki + 1 < len(keys) else D['end'] + 1
        S = []
        for s in k['s']:
            m = mats[s['m']]
            if not m: continue
            P = np.array(s['p']).reshape(-1, 3)[:, [0, 2]]
            R = np.array(s['r'])
            if len(P) < 2: continue
            fill = m['fill'] and m['fc'][3] * s['fo'] > 0.05 and len(P) > 2
            stroke = m['stroke'] and m['sc'][3] > 0.05
            if not fill and not stroke: continue
            S.append((P, R, fill, stroke, m, s['cyc']))
        if not S: continue
        allp = np.concatenate([s[0] for s in S])
        lo, hi = allp.min(0), allp.max(0)
        diag = float(np.linalg.norm(hi - lo))
        sc = float(max(hi - lo)) / 65000 or 1e-6
        head = len(payload)
        rs = []
        ns = 0
        for P, R, fill, stroke, m, cyc in S:
            tot_in += len(P)
            rm = float(R.mean())
            eps = diag * 0.0007 if fill else max(rm * 0.1, diag * 0.00012)
            P3 = np.column_stack([P, R * (0 if fill else 1.5)])
            idx = rdp(P3, eps)
            P, R = P[idx], R[idx]
            if len(P) < (3 if fill else 2): continue
            tot_out += len(P)
            rmax = float(R.max()) or 1e-6
            lit = 'shadow' in m['name'].lower() or 'backlight' in m['name'].lower()
            flags = (1 if fill else 0) | (2 if stroke else 0) | (4 if cyc else 0) | (8 if lit else 0)
            col = pid(srgb(m['fc'] if fill else m['sc']))
            payload += struct.pack('<BBHf', col, flags, len(P), rmax)
            q = np.round((P - lo) / sc).astype('<u2')
            r8 = np.clip(np.round(R / rmax * 255), 1, 255).astype('u1')
            payload += q.tobytes() + r8.tobytes()
            if not fill: rs.append(rm)
            ns += 1
        o = off[max(k['n'], D['start'])]
        drawings.append({'layer': L['name'], 'kind': kind, 'n': k['n'], 'end': end, 'ox': round(float(lo[0]) + o[0], 5), 'oy': round(float(lo[1]) + o[1], 5),
                         'q': sc, 'w': round(float(hi[0] - lo[0]), 4), 'h': round(float(hi[1] - lo[1]), 4), 'r': round(float(np.median(rs)), 6) if rs else 0, 'strokes': ns, 'off': head})

cams = []
for f in frames:
    c = f['cam']
    cams.append({'f': f['f'], 'm': [round(v, 5) for v in c], 'lens': f['lens'], 'sensor': f['sensor'],
                 'dx': round(off[f['f']][0], 5), 'dy': round(off[f['f']][1], 5)})
SET = ['Cylinder.002', 'Plane.003', 'Plane.004', 'Ala Rota Izda', 'sky.001', 'Cylinder.000']
obs = {n: [[round(v, 5) for v in f['ob'][n][:12]] for f in frames] for n in SET}
H = {'obs': obs, 'res': D['res'], 'fps': D['fps'], 'start': D['start'], 'end': D['end'], 'pal': pal, 'drawings': drawings, 'cams': cams,
     'credit': 'HERO, Blender Studio open movie, CC BY 4.0'}
hb = json.dumps(H, separators=(',', ':')).encode()
hb += b' ' * (-len(hb) % 4)
open(out, 'wb').write(struct.pack('<I', len(hb)) + hb + payload)
print('points', tot_in, '->', tot_out, 'drawings', len(drawings), 'bytes', 4 + len(hb) + len(payload), 'header', len(hb), 'pal', len(pal))
