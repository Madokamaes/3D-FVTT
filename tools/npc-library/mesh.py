"""Parametric surfaces, +Y up, +Z forward. One GLB primitive per surface material."""
from math import pi, sin, cos, exp, tau
import numpy as np

def unit(a):
    return a / max(np.linalg.norm(a), 1e-10)

def smooth(t):
    t = min(1., max(0., t))
    return t*t*(3-2*t)

def curve(rows, steps):
    a = np.array(rows, float)
    out = []
    for i in range(len(a)-1):
        p,q,r,s = a[max(0,i-1)],a[i],a[i+1],a[min(len(a)-1,i+2)]
        for k in range(steps):
            t = k/steps
            out.append(q + .5*t*(r-p+t*(2*p-5*q+4*r-s+t*(3*(q-r)+s-p))))
    return out+[a[-1]]

def tint(hexcode):
    return np.array(bytes_to_rgb(hexcode)) / 255

def bytes_to_rgb(code):
    return list(bytes.fromhex(code))

class Mesh:
    def __init__(self):
        self.parts = {}
        self.count = 0

    def grid(self, mat, rows, weight, wrap=False):
        # Split UV seam, join its normals at export.
        key, rgb, area = mat
        vs, fs, seams = self.parts.setdefault(key, ([],[],[]))
        c = np.array(rgb)
        u0,v0,u1,v1 = area
        n = len(rows[0])
        for j,row in enumerate(rows):
            if wrap:
                seams.append((len(vs),len(vs)+n-1))
            for i,(p,u,v,shade) in enumerate(row):
                k = len(vs)
                w = weight(p) if callable(weight) else weight
                vs.append((p,(u0+u*(u1-u0),v0+v*(v1-v0)),c*shade,w))
                if i and j:
                    fs.extend([(k-n-1,k-n,k),(k-n-1,k,k-1)])
                    self.count += 2

    def lathe(self, mat, profile, weight, n=32, steps=1, folds=0, phase=0, modify=None, repeat=1):
        # y, half width, depth, centre z, centre x
        a = curve([tuple(r)+(0.,)*(5-len(r)) for r in profile],steps)
        rows=[]
        for j,(y,w,d,z,x) in enumerate(a):
            t = j/(len(a)-1)
            row = []
            for i in range(n+1):
                u=i/n
                b=(u-.5)*tau
                ripple = .55*sin(13*b+phase+2*t)+.3*sin(9*b-3*t)+.32*cos(19*b+t)
                r=1+folds*ripple
                p=(x+w*r*sin(b),y,z+d*r*cos(b))
                shade=1+folds*1.9*ripple
                if modify:
                    p,extra=modify(p,b,t)
                    shade *= extra
                uu = 1-abs((u*repeat)%2-1)
                row.append((p,uu,1-t,shade))
            rows.append(row)
        self.grid(mat,rows,weight,True)

    def orb(self,mat,center,dims,weight,n=16,m=10):
        x,y,z=center
        w,h,d=dims
        self.lathe(mat,[(y+h*sin(a),w*cos(a),d*cos(a),z,x) for a in np.linspace(-pi/2,pi/2,m+1)],weight,n)

    def tube(self,mat,path,weight,n=10,steps=2,normal=(0,0,1),hair=False,folds=0):
        # x,y,z,radius,depth. Parallel transport is used for swept hair locks.
        a=curve([tuple(r) if len(r)==5 else (*r,r[3]) for r in path],steps)
        rows=[]
        outward=np.array(normal,float)
        for j,r in enumerate(a):
            tangent=unit(a[min(j+1,len(a)-1)][:3]-a[max(0,j-1)][:3])
            if abs(np.dot(tangent,outward))>.998:
                outward=np.array((1,0,0) if abs(tangent[0])<.95 else (0,1,0))
            left=unit(np.cross(tangent,outward))
            outward=np.cross(left,tangent)
            row=[]
            t=j/(len(a)-1)
            for i in range(n+1):
                u=i/n
                b=(u-.5)*tau
                delta=folds*(sin(7*b+4*t)*.7+sin(5*b-6*t)*.65)
                p=r[:3]+(left*sin(b)*r[3]+outward*cos(b)*r[4])*(1+delta)
                shade=1+delta*2
                if hair:
                    shade*= (.53+.52*sin(pi*t)**.7+.28*exp(-((t-.42)/.11)**2))*(.94+.2*cos(4*b+2*t))
                row.append((p,u,1-t,shade))
            rows.append(row)
        self.grid(mat,rows,weight,True)

    def ribbon(self,mat,path,weight,steps=3,across=4,bulge=.002):
        # Strip lies against front or back, width included in path.
        a=curve(path,steps)
        rows=[]
        for j,(x,y,z,w) in enumerate(a):
            dx,dy=(a[min(len(a)-1,j+1)]-a[max(0,j-1)])[:2]
            L=max(.00001,(dx**2+dy**2)**.5)
            rows.append([((x+dy/L*w*t,y-dx/L*w*t,z+bulge*(1-t*t)),j/(len(a)-1),(1+t)/2,1-.22*t*t)
                        for t in np.linspace(-1,1,across+1)])
        self.grid(mat,rows,weight)

def blend(a,b,t):
    t=smooth(t)
    return {a:1-t,b:t}

def torso(p):
    return blend('hips','spine',(p[1]-.99)/.36)

def skirt(p):
    x,y,z=p
    t=smooth((.991-y)/.273)
    # Below the knee the thigh swings much farther forward than the heel.
    # Keep the back panel near the pelvis and allow the front pleats to lift.
    t*=1-smooth((.65-y)/.38)*(.87-.44*smooth((z+.12)/.24))
    l=smooth(.5+x/.24)
    return {'hips':1-t,'thigh.L':l*t,'thigh.R':(1-l)*t}
