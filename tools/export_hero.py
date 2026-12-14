# Blender: dump every visible Grease Pencil layer of the scene, with per-frame object and camera matrices
import bpy, sys, json, numpy as np
out=sys.argv[sys.argv.index('--')+1]
sc=bpy.context.scene
def M(m): return [round(v,6) for row in m for v in row]
D={'res':[sc.render.resolution_x,sc.render.resolution_y],'fps':sc.render.fps,'start':sc.frame_start,'end':sc.frame_end,'objects':{},'frames':[]}
gps=[o for o in sc.objects if o.type=='GREASEPENCIL']
track=[o for o in sc.objects if o.type in('GREASEPENCIL','EMPTY','MESH')]
for ob in gps:
    mats=[]
    for m in ob.data.materials:
        g=m.grease_pencil if m else None
        mats.append(None if not g else {'name':m.name,'stroke':bool(g.show_stroke),'sc':list(g.color),'fill':bool(g.show_fill),'fc':list(g.fill_color)})
    layers=[]
    for L in ob.data.layers:
        if L.hide: continue
        keys=[]
        try: lm=np.array(L.matrix_local)
        except Exception: lm=np.eye(4)
        for fr in L.frames:
            d=fr.drawing
            if d is None: continue
            n=len(d.attributes['position'].data)
            pos=np.empty(n*3,dtype=np.float32); d.attributes['position'].data.foreach_get('vector',pos); pos=pos.reshape(-1,3)
            pos=pos@lm[:3,:3].T+lm[:3,3]
            rad=np.empty(n,dtype=np.float32)
            if 'radius' in d.attributes: d.attributes['radius'].data.foreach_get('value',rad)
            else: rad[:]=0.01
            opa=np.ones(n,dtype=np.float32)
            if 'opacity' in d.attributes: d.attributes['opacity'].data.foreach_get('value',opa)
            strokes=[]; i=0
            for s in d.strokes:
                k=len(s.points)
                strokes.append({'m':s.material_index,'cyc':bool(s.cyclic),'p':[round(float(v),5) for v in pos[i:i+k].ravel()],'r':[round(float(v),5) for v in rad[i:i+k]],'o':round(float(opa[i:i+k].mean()),3),'fo':round(float(s.fill_opacity),3)})
                i+=k
            keys.append({'n':fr.frame_number,'s':strokes})
        layers.append({'name':L.name,'opacity':L.opacity,'keys':keys})
    D['objects'][ob.name]={'mats':mats,'layers':layers}
cam=sc.camera
for f in range(sc.frame_start,sc.frame_end+1):
    sc.frame_set(f)
    D['frames'].append({'f':f,'cam':M(cam.matrix_world),'lens':cam.data.lens,'sensor':cam.data.sensor_width,'ob':{o.name:M(o.matrix_world) for o in track}})
json.dump(D,open(out,'w'))
print('DONE',out)
