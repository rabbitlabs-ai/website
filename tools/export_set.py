# Blender: write the shot's meshes (aircraft, sky dome) to a small binary, in each object's local space.
# usage: blender -b shot.blend --python export_set.py -- out.bin
import bpy, sys, json, struct
import numpy as np
out = sys.argv[sys.argv.index('--') + 1]
sc = bpy.context.scene
sc.frame_set(1)
BUDGET = {'Cylinder.002': 26000}
metas, blob = [], bytearray()
for ob in sc.objects:
    if ob.type != 'MESH': continue
    for m in ob.modifiers:
        if m.type == 'SUBSURF': m.show_viewport = m.show_render = False
    if ob.name in BUDGET and len(ob.data.polygons) * 2 > BUDGET[ob.name]:
        d = ob.modifiers.new('dec', 'DECIMATE'); d.ratio = BUDGET[ob.name] / (len(ob.data.polygons) * 2)
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    me.calc_loop_triangles()
    uvl = me.uv_layers.active
    n = len(me.loop_triangles)
    pos = np.empty((n * 3, 3), 'f4'); uv = np.zeros((n * 3, 2), 'f4'); nor = np.empty((n * 3, 3), 'f4')
    for i, t in enumerate(me.loop_triangles):
        for j in range(3):
            v = me.vertices[t.vertices[j]]
            pos[i * 3 + j] = v.co; nor[i * 3 + j] = v.normal
            if uvl: uv[i * 3 + j] = uvl.data[t.loops[j]].uv
    mat = ob.data.materials[0]
    tex = None; col = None
    if mat and mat.use_nodes:
        for nd in mat.node_tree.nodes:
            if nd.type == 'TEX_IMAGE' and nd.image: tex = nd.image.name
            if nd.type == 'EMISSION' and not nd.inputs[0].is_linked: col = list(nd.inputs[0].default_value)[:3]
    metas.append({'name': ob.name, 'n': n * 3, 'off': len(blob), 'tex': tex, 'col': col})
    blob += pos.tobytes() + nor.tobytes() + uv.tobytes()
    print('MESH', ob.name, n, tex, col)
hb = json.dumps({'meshes': metas}, separators=(',', ':')).encode(); hb += b' ' * (-len(hb) % 4)
open(out, 'wb').write(struct.pack('<I', len(hb)) + hb + blob)
