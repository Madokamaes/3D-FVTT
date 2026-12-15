"""Build reusable waterfront planting from [east, south, scale] beds in metres."""
import json
from math import sin, cos, tau
from pathlib import Path
from random import Random
import numpy as np


def garden(beds, seed=1531):
    rng = Random(seed)
    rand = rng.uniform
    batches = {}
    up = np.array([0., 1., 0.])

    def radial(a):
        return np.array([cos(a), 0., sin(a)])

    def strip(points, tint, brightness):
        start = len(vertices)
        vertices.extend(points)
        colors.extend(np.outer(brightness, tint))
        for j in range(0, len(points)-2, 2):
            i = start+j
            faces.extend([(i, i+2, i+1), (i+1, i+2, i+3)])

    def stem(p, q, width, angle, color):
        for a in (angle, angle+1.571):
            r = radial(a)*width
            strip([p-r, p+r, q-r*.3, q+r*.3], color, [.52, .69, 1., .85])

    def leaf(p, a, length, width, rise, color, arch=.2):
        d, w = radial(a)*length, radial(a+tau/4)*width
        end = p+d+up*rise
        mid = p+.47*d+up*(rise*.54+arch*length)
        ridge = mid+up*(width*.31)
        # Two folded halves catch the light independently.
        for side in (-1, 1):
            strip([p, p+w*side*.07, ridge, mid+w*side, end, end+w*side*.028],
                  color, [.55, .47, 1.16, .82+side*.1, 1.18, .91])

    for kind, sites in beds.items():
        vertices, colors, faces = [], [], []
        for x, z, s in sites:
            root = np.array([x, -.012, z])
            phase = rand(0, tau)
            green = np.array([.093, .154, .039])*rand(.78, 1.23)
            if kind == 'laurel':
                for i in range(11):
                    a = phase+i*2.4
                    end = root+s*(radial(a)*(.11+.041*i)+up*(1.1-.054*i)*rand(.84, 1.08))
                    stem(root, end, .017*s, a, [.17, .094, .038])
                    for j in range(11):
                        t = .32+.061*j
                        angle = a+(-1)**j*rand(.5, 1.95)
                        leaf(root+t*(end-root), angle, s*rand(.145,.205), .055*s, s*rand(.025,.115),
                             np.array([.058,.135,.042])*t*rand(.7,1.46))
            elif kind == 'sedge':
                for i in range(42):
                    a = phase+i*2.4
                    p = root+radial(a)*rand(0,.23)*s
                    h = s*rand(.15,.46)
                    w = radial(a+tau/4)*s*.012
                    d = radial(a)*h*rand(.22,.87)
                    m = p+up*h*.7+d*.22
                    tip = p+up*h+d
                    strip([p-w,p+w,m-w*.72,m+w*.72,tip,tip+w*.04],
                          green*rand(.64,1.4), [.29,.34,.94,.8,1.45,1.3])
                    if i%9 == 1:
                        stem(tip,tip+up*h*.24+d*.45,.008*s,a,[.57,.35,.1])
            elif kind == 'clover':
                for i in range(14):
                    p = root+radial(i*2.4)*rand(0,.21)*s
                    h = rand(.06,.145)*s
                    stem(p,p+up*h,.002*s,i,green)
                    for j in range(3):
                        leaf(p+up*h,phase+i+j*tau/3,.049*s,.026*s,.01*s,green)
            elif kind == 'fern':
                for i in range(8):
                    a = phase+i*2.4
                    def frond(t):
                        return root+s*(radial(a)*.46*t+up*(.72*t-.52*t*t))
                    for j in range(9):
                        t = j/9
                        stem(frond(t),frond(t+1/9),.004*s,a,green)
                        for k in (-1,1):
                            leaf(frond(t+.08),a+1.14*k,(1-.73*t)*.126*s,.016*s,.015*s,green*1.2)
            elif kind == 'poppy':
                for i in range(7):
                    a = phase+i*2.4
                    p = root+radial(a)*rand(.04,.31)*s
                    end = p+s*(up*rand(.22,.44)+radial(a)*.07)
                    stem(p,end,.004*s,a,green)
                    leaf(p+.39*(end-p),a,.105*s,.022*s,.048*s,green)
                    for j in range(5):
                        leaf(end,a+j*tau/5,.041*s,.027*s,.028*s,
                             [.64,.041,.012] if i%3 else [.83,.54,.17],.06)
                    stem(end,end+up*.018*s,.011*s,a,[.082,.034,.018])
            elif kind == 'stone':
                for i in range(5):
                    a = phase+i*2.4
                    p = root+radial(a)*s*rand(.1,.52)
                    radius = s*rand(.076,.31)
                    rim = [radial(a+j*tau/9)*radius*rand(.79,1.12) for j in range(9)]
                    for u,v in zip(rim,rim[1:]+rim[:1]):
                        strip([p+u-up*.04,p+v-up*.04,p+u*.78+up*radius*.43,
                               p+v*.78+up*radius*.43,p+up*radius*.61,p+v*.025+up*radius*.61],
                              [.24,.21,.167],[.46,.5,.93,.88,1.05,1.05])
            else:
                raise ValueError(kind)
        if not faces:
            continue
        xyz = np.asarray(vertices, '<f4')
        idx = np.asarray(faces, '<u4')
        a,b,c = xyz[idx].transpose(1,0,2)
        n = np.cross(b-a,c-a)
        back = n[:,1] < 0
        idx[back] = idx[back,::-1]
        n[back] *= -1
        normals = np.zeros_like(xyz)
        for col in idx.T:
            np.add.at(normals,col,n)
        normals /= np.maximum(1e-14,np.linalg.norm(normals,axis=1,keepdims=True))
        normals[np.linalg.norm(normals,axis=1)<.5] = up
        batches[kind] = (xyz,normals,np.asarray(colors,'<f4').clip(0,1),idx.ravel())
    return batches


def append_garden(doc, data, beds):
    def stream(values, target):
        view = len(doc['bufferViews'])
        doc['bufferViews'].append(dict(buffer=0, byteOffset=len(data), byteLength=values.nbytes, target=target))
        data.extend(values.tobytes())
        attr = dict(bufferView=view, count=len(values), componentType=5126 if values.ndim==2 else 5125,
                    type='VEC3' if values.ndim==2 else 'SCALAR')
        if values.ndim==2:
            attr.update(min=values.min(0).tolist(),max=values.max(0).tolist())
        doc['accessors'].append(attr)
        return len(doc['accessors'])-1

    for kind,(xyz,normals,colors,indices) in garden(beds).items():
        name = 'Verge_'+kind
        attrs = {k:stream(v,34962) for k,v in zip(('POSITION','NORMAL','COLOR_0'),(xyz,normals,colors))}
        doc['materials'].append(dict(name=name,doubleSided=True,
            pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=.81)))
        primitive = dict(attributes=attrs, indices=stream(indices,34963),material=len(doc['materials'])-1)
        doc['meshes'].append(dict(name=name,primitives=[primitive]))
        doc['nodes'].append(dict(name=name,mesh=len(doc['meshes'])-1))
        doc['scenes'][doc['scene']]['nodes'].append(len(doc['nodes'])-1)


def glb(doc, data):
    doc['buffers'][0]['byteLength'] = len(data)
    raw = json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
    raw += b' '*(-len(raw)%4)
    import struct
    return (struct.pack('<4sIII4s',b'glTF',2,28+len(raw)+len(data),len(raw),b'JSON')+
            raw+struct.pack('<I4s',len(data),b'BIN\0')+data)


if __name__ == '__main__':
    import sys
    beds = json.loads(Path(sys.argv[1]).read_text(encoding='utf8'))
    doc = dict(asset=dict(version='2.0'),scene=0,scenes=[dict(nodes=[])],buffers=[{}],
               bufferViews=[],accessors=[],materials=[],nodes=[],meshes=[])
    data = bytearray()
    append_garden(doc,data,beds)
    Path(sys.argv[2]).write_bytes(glb(doc,data))
