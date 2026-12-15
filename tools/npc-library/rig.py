"""Bind-space skeleton and absolute ground-constrained gait, glTF axes."""
from math import sin, cos, tau, pi, sqrt, radians
import numpy as np
from mesh import unit
from identity import ELDERS

def rot(x=0,y=0,z=0):
    a,b,c=map(radians,(x,y,z))
    X,Y,Z=cos(a),cos(b),cos(c)
    i,j,k=sin(a),sin(b),sin(c)
    return np.array(((Y*Z,i*j*Z-X*k,X*j*Z+i*k),(Y*k,i*j*k+X*Z,X*j*k-i*Z),(-j,i*Y,X*Y)))

def quaternion(m):
    # All local animation rotations stay below 180 degrees.
    w=sqrt(max(1e-12,1+np.trace(m)))/2
    return unit(np.array([(m[2,1]-m[1,2])/(4*w),(m[0,2]-m[2,0])/(4*w),(m[1,0]-m[0,1])/(4*w),w]))

def aim(a,b):
    a,b=unit(a),unit(b)
    x,y,z=np.cross(a,b)
    v=np.array(((0,-z,y),(z,0,-x),(-y,x,0)))
    return np.eye(3)+v+(v@v)/(1+np.dot(a,b))

class Rig:
    def __init__(self,person):
        self.person=person
        self.joints={}
        self.parent={}
        def bone(key,pt,parent=None):
            self.joints[key]=np.array(person.shape(pt))
            self.parent[key]=parent
        bone('hips',(0,.944,0))
        bone('spine',(0,1.162,0),'hips')
        bone('head',(0,1.524,.003),'spine')
        for side,s in [('.L',1),('.R',-1)]:
            bone('thigh'+side,(s*.096,.914,0),'hips')
            bone('calf'+side,(s*.102,.502,.034),'thigh'+side)
            bone('foot'+side,(s*.106,.11,-.012),'calf'+side)
            bone('arm'+side,(s*.184,1.421,.002),'spine')
            bone('fore'+side,(s*.234,1.145,-.026),'arm'+side)
            bone('hand'+side,(s*.25,.903,.075),'fore'+side)

    def pose(self,t,clip):
        j=self.joints
        h=self.person.scale
        phase=t*tau
        walk=clip=='walk'
        wave=clip=='greet'
        focus=sin(pi*t)**2
        blessing=focus if clip=='heal' else 0
        spell=focus if clip=='cast' else 0
        strike=sin(pi*t)**4 if clip=='melee' else 0
        elder=self.person.face in ELDERS
        a=sin(phase)
        g=sin(phase/2)**4 if wave else 0
        dy=(-.023-.011*cos(phase*2)) if walk else -.004+.003*a
        shift=h*np.array([-.019*sin(phase) if walk else .008*a,dy,0])
        pelvis=rot(0,-4*cos(phase),2*a) if walk else rot(0,a)
        body=rot(4,6*cos(phase),-2*a) if walk else rot(1+a+5*elder+9*strike,2*a-8*g-18*strike,-a)
        skull=rot(1+1.3*a+7*g+8*blessing-5*spell,2*a if walk else 6*a,1.3*a)
        poses={}
        def put(b,p,m):
            poses[b]=(p,m)
        def follow(b,m):
            parent=self.parent[b]
            p,r=poses[parent]
            put(b,p+r@(j[b]-j[parent]),m)
        put('hips',j['hips']+shift,pelvis)
        follow('spine',body)
        follow('head',skull)
        for side,s in [('.L',1),('.R',-1)]:
            thigh,calf,foot,arm,fore,hand=[k+side for k in ('thigh','calf','foot','arm','fore','hand')]
            A,B,C=j[thigh],j[calf],j[foot]
            start=poses['hips'][0]+pelvis@(A-j['hips'])
            end=C.copy()
            tilt=0
            if walk:
                u=(t+(0 if s==1 else .5))%1
                length=.133 if self.person.long else .186
                if u<=.5:
                    end[2]+=h*length*(1-4*u)
                else:
                    f=2*u-1
                    end[2]-=h*length*cos(f*tau/2)
                    end[1]+=h*.088*sin(f*tau/2)**1.5
                    tilt=12*sin(tau*f)
            length1,length2=np.linalg.norm(B-A),np.linalg.norm(C-B)
            axis=unit(end-start)
            d=min(np.linalg.norm(end-start),length1+length2-.00001)
            end=start+axis*d
            x=(length1**2-length2**2+d*d)/(2*d)
            pole=np.array([s*.09,0,1])
            mid=start+axis*x+unit(pole-axis*np.dot(axis,pole))*sqrt(max(0,length1**2-x*x))
            put(thigh,start,aim(B-A,mid-start))
            put(calf,mid,aim(C-B,end-mid))
            put(foot,end,rot(tilt))
            swing=s*18*cos(phase) if walk else s*2*a
            lift=g if s==1 else 0
            reach=strike if s==1 else 0
            upper=body@rot(swing-44*lift-86*reach-62*spell-37*blessing,0,s*(2+24*lift+21*spell+11*blessing))
            rest=0 if walk else (9 if elder else 3)+s*2
            lower=upper@rot(-2-rest-76*lift+22*reach-24*spell-51*blessing,0,-s*(8*lift+14*blessing))
            follow(arm,upper)
            follow(fore,lower)
            follow(hand,lower@rot(0,0,12*sin(phase*3)*lift))
        out={}
        for b,(p,r) in poses.items():
            par=self.parent[b]
            if par:
                o,R=poses[par]
                p,r=R.T@(p-o),R.T@r
            out[b]=(p,quaternion(r))
        return out
