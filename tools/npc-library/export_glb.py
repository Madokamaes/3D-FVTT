"""Self-contained skinned GLB, compatible with the existing character pool."""
import struct
import json
from pathlib import Path
from functools import lru_cache
import numpy as np
from rig import Rig

ROOT=Path(__file__).resolve().parents[2]
ASSETS=ROOT/'assets/npc-library'

@lru_cache(maxsize=16)
def texture(name):
    return (ASSETS/(name+'.jpg')).read_bytes()

FABRIC=('drapery','garments','bands','armour','silks')

def contact_shade(model):
    """Soft visibility of the dressed surface, computed once in bind pose.
    Use a small normal bias to avoid self shadow and ignore distant blockers.
    Only shade garments. The head and hands retain their authored colours.
    """
    from math import sin, cos, sqrt
    points,faces,spans=[],[],{}
    count=0
    for key,(verts,fs,_) in model.parts.items():
        if key not in FABRIC and key!='metal': continue
        points.extend(v[0] for v in verts)
        faces.append(np.asarray(fs)+count)
        spans[key]=slice(count,len(points))
        count=len(points)
    p=np.asarray(points)
    f=np.concatenate(faces)
    a,b,c=p[f].transpose(1,0,2)
    N=np.zeros_like(p)
    fn=np.cross(b-a,c-a)
    for i in range(3):np.add.at(N,f[:,i],fn)
    N/=np.maximum(1e-9,np.linalg.norm(N,axis=1)[:,None])
    cloud=np.concatenate([p,(a+b+c)/3,(a+b)/2,(b+c)/2,(c+a)/2])
    sample=p+.006*N
    visibility,weight=np.zeros((2,len(p)))
    # Fibonacci sphere. A coarse z buffer is sufficient for soft contact.
    for i in range(32):
        y=(i+.5)/16-1
        r=sqrt(1-y*y)
        x,z=sin(i*2.39996),cos(i*2.39996)
        d=np.array([x*r,y,z*r])
        rot=np.column_stack(([z,0,-x],[-x*y,r,-z*y],d))
        def project(q):
            u,v,h=(q@rot).T
            return np.rint(u*100).astype(int)+256*np.rint(v*100).astype(int)+256*210+128,h
        k,h=project(cloud)
        depth=np.full(256*420,-10.)
        np.maximum.at(depth,k,h)
        k,h=project(sample)
        delta=depth[k]-h
        cosine=np.maximum(0,N@d)
        weight+=cosine
        visibility+=cosine*np.clip((delta-.001)*135,0,1)*np.clip((.35-delta)*5,0,1)
    shade=1-.56*visibility/np.maximum(weight,1e-8)
    return {key:shade[span,None] for key,span in spans.items()}

def export(model):
    rig=Rig(model)
    names=list(rig.joints)
    index={name:i for i,name in enumerate(names)}
    data=bytearray()
    doc={k:[] for k in ('nodes','accessors','bufferViews','materials','textures','images','animations')}
    doc.update(asset=dict(version='2.0',generator='3DFVTT / Townsfolk 3'),scene=0,scenes=[dict(nodes=[0,len(names)])])
    def view(blob):
        data.extend(bytes(-len(data)%4))
        doc['bufferViews'].append(dict(buffer=0,byteOffset=len(data),byteLength=len(blob)))
        data.extend(blob)
        return len(doc['bufferViews'])-1

    def acc(array,kind='VEC3',ctype=5126,bounds=False):
        a=np.asarray(array,dtype={5126:'<f4',5121:'u1',5123:'<u2',5125:'<u4'}[ctype])
        entry=dict(bufferView=view(a.tobytes()),count=len(a),componentType=ctype,type=kind)
        if bounds:
            entry.update(min=a.reshape(len(a),-1).min(axis=0).tolist(),max=a.reshape(len(a),-1).max(axis=0).tolist())
        doc['accessors'].append(entry)
        return len(doc['accessors'])-1

    ibm=[]
    for b,pt in rig.joints.items():
        parent=rig.parent[b]
        node=dict(name=b,translation=(pt-rig.joints[parent] if parent else pt).tolist())
        children=[i for i,child in enumerate(names) if rig.parent[child]==b]
        if children: node['children']=children
        doc['nodes'].append(node)
        m=np.eye(4)
        m[3,:3]=-pt
        ibm.append(m)
    doc['skins']=[dict(inverseBindMatrices=acc(ibm,'MAT4'),joints=list(range(len(names))),skeleton=0)]
    doc['nodes'].append(dict(name='Costume',skin=0,mesh=0))
    prims=[]
    shade=contact_shade(model)
    images={}
    def image(name,source=None):
        if name in images:return images[name]
        slot=len(doc['images'])
        doc['images'].append(dict(name=name,mimeType='image/jpeg',bufferView=view(texture(name) if source is None else source)))
        doc['textures'].append(dict(source=slot))
        images[name]=dict(index=slot)
        return images[name]
    targets=getattr(model,'targets',{})
    for key,(verts,faces,seams) in model.parts.items():
        ps,uv,col,weights=zip(*verts)
        pos=np.array([model.shape(p,w) for p,w in zip(ps,weights)])
        tri=np.asarray(faces)
        v0,v1,v2=pos[tri].transpose(1,0,2)
        face_normals=np.cross(v1-v0,v2-v0)
        normal=np.zeros_like(pos)
        for k in range(3):
            np.add.at(normal,tri[:,k],face_normals)
        for a,b in seams:
            normal[a]=normal[b]=normal[a]+normal[b]
        lengths=np.linalg.norm(normal,axis=1)
        normal[lengths<1e-12]=[0,1,0]
        normal/=np.linalg.norm(normal,axis=1)[:,None]
        joints=np.zeros((len(ps),4),np.uint8)
        factors=np.zeros((len(ps),4),'f4')
        for i,w in enumerate(weights):
            if isinstance(w,str):
                joints[i,0]=index[w]
                factors[i,0]=1
            else:
                for k,(name,x) in enumerate(w.items()):
                    joints[i,k],factors[i,k]=index[name],x
        # glTF vertex colours are linear, normalized RGBA8.
        colors=np.ones((len(ps),4))
        colors[:,:3]=np.clip(np.asarray(col)*shade.get(key,1.),0,1)**2.2
        attrs=dict(POSITION=acc(pos,bounds=True),NORMAL=acc(normal),TEXCOORD_0=acc(uv,'VEC2'),
                   COLOR_0=acc(np.rint(255*colors),'VEC4',5121),JOINTS_0=acc(joints,'VEC4',5121),WEIGHTS_0=acc(factors,'VEC4'))
        doc['accessors'][attrs['COLOR_0']]['normalized']=True
        pbr=dict(metallicFactor=.62 if key=='metal' else 0,roughnessFactor=.4 if key=='metal' else .79)
        material=dict(name=key,pbrMetallicRoughness=pbr,doubleSided=True)
        if key in getattr(model,'extra_textures',{}):
            pbr['baseColorTexture']=image(key,model.extra_textures[key].read_bytes())
            pbr['roughnessFactor']=.29 if key=='cornea' else .61
        base=getattr(model,'texture_aliases',{}).get(key,key)
        if key in FABRIC or base=='hair' or key.startswith('portraits'):
            pbr['baseColorTexture']=image(base)
        if key in FABRIC:
            # ORM is linear data. One image serves two glTF texture slots.
            material['normalTexture']=dict(**image(key+'-normal'),scale=.96)
            orm=image(key+'-orm')
            pbr.update(roughnessFactor=1,metallicFactor=1,metallicRoughnessTexture=orm)
            material['occlusionTexture']=dict(**orm,strength=.8)
        prims.append(dict(material=len(doc['materials']),attributes=attrs,
                          indices=acc(tri.ravel(),'SCALAR',5123 if len(ps)<65536 else 5125)))
        if targets:
            # All primitives of a glTF mesh share the same target order.
            # An accessor without a bufferView is the all-zero displacement.
            deltas=[]
            for changes in targets.values():
                if key in changes:
                    delta=np.zeros_like(pos)
                    for i in np.flatnonzero(np.any(changes[key],axis=1)):
                        delta[i]=model.shape(ps[i]+changes[key][i])-pos[i]
                    slot=acc(delta,bounds=True)
                else:
                    slot=len(doc['accessors'])
                    doc['accessors'].append(dict(count=len(ps),componentType=5126,type='VEC3',min=[0]*3,max=[0]*3))
                deltas.append(dict(POSITION=slot))
            prims[-1]['targets']=deltas
        doc['materials'].append(material)
    doc['meshes']=[dict(primitives=prims)]
    if targets:
        doc['meshes'][0].update(weights=[0]*len(targets),extras=dict(targetNames=list(targets)))
    clips=[('idle',model.breath,37),('walk',.86 if model.kid else 1.04,33),('greet',2,33)]
    if model.role in ('militia','guard','thief'):
        clips.append(('melee',.83,25))
    if model.role=='priest':
        clips.extend([('cast',1.45,31),('heal',1.75,31)])
    for name,duration,n in clips:
        poses=[rig.pose(t,name) for t in np.linspace(0,1,n)]
        time=acc(np.linspace(0,duration,n),'SCALAR',bounds=True)
        channels,samplers=[],[]
        for bone in names:
            for k,path in enumerate(('translation','rotation')):
                values=np.array([f[bone][k] for f in poses])
                if np.allclose(values,rig.joints[bone]-rig.joints.get(rig.parent[bone],0) if not k else [0,0,0,1],atol=1e-6):
                    continue
                channels.append(dict(sampler=len(samplers),target=dict(node=index[bone],path=path)))
                samplers.append(dict(input=time,output=acc(values,'VEC4' if k else 'VEC3')))
        doc['animations'].append(dict(name=name,channels=channels,samplers=samplers))
    data.extend(bytes(-len(data)%4))
    doc['buffers']=[dict(byteLength=len(data))]
    meta=json.dumps(doc,separators=(',',':'),allow_nan=False).encode()
    meta+=b' '*(-len(meta)%4)
    return struct.pack('<4sIII4s',b'glTF',2,28+len(meta)+len(data),len(meta),b'JSON')+meta+struct.pack('<I4s',len(data),b'BIN\0')+data
