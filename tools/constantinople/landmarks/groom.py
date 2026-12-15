"""Combed scalp, facial hair and headdress fitting for the ordinary cast."""
from math import pi, tau, sin, cos
import numpy as np
from mesh import tint, smooth, curve
from portrait import HAIR, solid
from identity import ELDERS

def ease(t):
    t=np.clip(t,0,1)
    return t*t*(3-2*t)

def bell(t):
    return np.exp(-t*t)

def bases(x,y,z):
    # Smooth bilateral terms on an ellipsoid. Do not include the ears,
    # cheekbones or forehead accessories in the fit.
    return np.stack([np.ones_like(x),y,z,y*z,z*z,y*y,y*z*z,y*y*z,y**3,z**3,
        y**4,y**3*z,y*y*z*z,y*z**3,z**4],axis=-1)

class Scalp:
    centre=np.array([0,1640,-6])
    axes=np.array([73,108,99])
    def __init__(self,m,p,rng):
        self.style=m.hair
        self.high=self.style in ('tail','braid','bun')
        self.covered=m.hat or m.headwear!='none' or m.id in (
            'keeper','tinker','pilot','binder','clockmaker','scholar') or m.role=='thief'
        self.phase=rng.uniform(0,tau)
        self.line=m.eye_axis+rng.uniform(51,59)+(4 if self.high else 0)
        self.part=rng.choice([-1,1])*rng.uniform(.33,.66) if not self.high else rng.uniform(-.18,.18)
        self.volume=(3.3 if self.covered else 6.3 if self.style in ('close','crop','recede')
                     else 8 if self.high else 10.6)
        self.bald=self.style=='recede' and not self.covered
        u=(p-self.centre)/self.axes
        r=np.linalg.norm(u,axis=1)
        x,y,z=(u/r[:,None]).T
        keep=((y>-.84)&(z<-.55)|(y>.099)&(z<.69)|(y>.217)&(z>=.69))
        keep&=(r>.85)&(r<1.165)
        a=bases(x,y,z)[keep]
        self.coef=np.linalg.solve(a.T@a+.08*np.eye(a.shape[1]),a.T@(r[keep]-1))
    def line_y(self,a):
        w=np.abs((a+pi)%tau-pi)
        h=np.interp(w,[0,.29,.59,.82,1,1.18,1.36,1.57,1.84,2.01,2.24,2.5,pi],
                        [self.line-2,self.line,self.line+1,self.line-7,1668,1653,1642,
                         1649,1641,1611,1581,1572,1566])
        h+=2.3*np.sin(4*a+self.phase)+1.3*np.sin(9*a)+.85*np.cos(15*a+self.phase)
        h+=4.5*bell((a-self.part)/.126)
        h-=(8 if self.high else 17)*bell((w-1.304)/.124)
        if self.bald:h+=20*ease(1-w/1.53)+19*bell((w-.84)/.36)
        if self.style=='crop':h-=8*ease(1-w/1.3)
        if self.style=='bob':h-=21*ease(w-1.95)
        return h
    def xyz(self,a,t,relief=0):
        # t=0 at the crown, t=1 at the hairline. The cap and its locks
        # are constructed in the same cranial coordinates.
        a,t=np.broadcast_arrays(a,t)
        s=np.sin(t)
        axis=np.stack([np.sin(a)*s,np.cos(t),np.cos(a)*s],axis=-1)
        radius=1+np.clip(bases(*np.moveaxis(axis,-1,0))@self.coef,-.116,.142)
        return self.centre+axis*(radius[...,None]*self.axes+np.asarray(relief)[...,None])
    def latitude(self,a):
        y=self.line_y(a)
        t=np.arccos(np.clip((y-1640)/108,-.95,.95))
        for _ in range(2):
            t+=(self.xyz(a,t)[...,1]-y)/(108*np.maximum(.4,np.sin(t)))
        return t

def hair_color(m):
    rgb=tint(HAIR[m.color])
    # Retain some local value under the crown, including in black hair.
    return .95*rgb+[.053,.048,.049] if m.color in ('ink','umber') else (
        rgb*[.91,1.015,1.11] if m.color=='chestnut' else rgb*[.99,1.,1.014])

# Cut, growth on the jaw in mm, free length at the chin. Reused face
# numbers can wear entirely different grooming without changing the skin.
BEARDS={
    'militia':('full',7,7), 'baker':('full',10,14),
    'clerk-caravan':('point',6,14), 'smith-yelek':('side',4,3),
    'street-01-yelek':('bristle',5,4), 'docker':('side',4,4),
    'red-watch-02-watch':('full',7,9), 'envoy':('point',7,15),
    'red-watch-03-watch':('full',9,12),'bosun-watch':('full',6,5),
    'captain-watch':('full',8,14),'carver-workshop':('bristle',4,2),
    'astronomer':('full',9,24),'keeper':('short',4,4),
    'astrologer':('full',11,28),'prior':('full',10,29),
    'pilgrim':('short',5,6),'lampman':('point',6,17),
    'plumber':('bristle',3,2),'lockmaster':('full',7,16),
    'clockmaker':('point',5,12),'herald':('bristle',5,6),
    'assessor':('short',5,5),'customs':('point',7,11),
    'mariner':('full',9,16)
}

def facial_hair(m,p,rest,n,tri,lip,project):
    if m.id not in BEARDS:return
    kind,height,length=BEARDS[m.id]
    rng=np.random.default_rng(m.seed+421)
    tone=hair_color(m)*[.959,.953,.971]
    if m.color=='honey':tone*=[.902,.739,.807]
    # Grow a second surface from the cheek/jaw loops. Its limits run
    # between the ear and corner of the lips and return under the chin.
    x,y,z=rest.T
    angle=np.arctan2(x,z+65)
    a=abs(angle)
    wide=kind=='full'
    goatee=kind in ('point','bristle')
    if kind!='bristle':
        top=np.interp(a,[0,.083,.16,.244,.311,.455,.745,1.,1.21,1.36],
                      [-79,-82,-87,-79,-72,-62,-54,-46,-24,9])
        if wide:top+=np.interp(a,[0,.18,.46,1.26],[.2,3.8,8.,6.])
        if kind=='side':top-=4
        if goatee:top=np.interp(a,[0,.09,.17,.32],[-80,-82,-88,-95])
        top+=1.09*np.sin(x*.46+y*.21)+rng.normal(0,.61,len(x))
        under=-127+25*ease((a-.22)/1.12)
        edge=1.46-.32*ease((-y-27)/76)
        if goatee:edge=.351+.074*np.cos((y+93)*.095)
        mask=ease((top-y+6)/14)*ease((y-under)/17)*ease((edge-a)/(.116 if goatee else .193))
        mask*=ease((y+140)/13)*ease((-y+14)/16)
        # Keep inner mouth, nose and the centre of the lower lip bare.
        mask*=1-ease((.317-a)/.095)*ease((y+81)/5)
        mask*=ease((z+69)/16)
        low=ease((-y-81)/31)
        chin=bell(a/(.29 if goatee else .54))*low
        curl=1.24*np.sin(73*angle+y*.097)+.62*np.cos(37*angle-.21*y)
        coat=height*(.58+.37*ease((-y-34)/63))+.54*curl+length*.191*chin
        outward=np.column_stack([np.sin(angle*1.26),-.21-.33*low,np.cos(angle*1.26)])
        q=p+(outward*.68+.32*n)*((coat+1.48)*mask-1.48)[:,None]
        q[:,1]-=length*mask*chin*(.91+.106*np.sin(42*angle))
        q[:,2]+=mask*low*ease((y+123)/7)*1.84
        indices=tri[mask[tri].max(1)>.19]
        used=np.unique(indices)
        local=np.empty(len(p),int)
        local[used]=np.arange(len(used))
        shade=np.clip(.79+.23*mask+.127*curl+rng.normal(0,.127,len(x)),.54,1.41)
        shade+=.13*bell((a-1.1)/.19)
        verts=[]
        face=m.parts['dermis'][0]
        for i in used:
            uv=(.5+.305*angle[i]+.009*sin(.156*y[i]+angle[i]*9),.247-.00547*y[i])
            pos,coords,c,bone=face[i]
            k=ease((.944-mask[i])/.816)
            hairs=shade[i]*tone*1.57
            verts.append((q[i]*.001,uv,hairs*(1-k)+c*1.04*k,'head'))
            face[i]=(pos,coords,c*(1-.46*mask[i]),bone)
        m.parts['beard']=(verts,local[indices].tolist(),[])
        m.count+=len(indices)
        # Break the beard silhouette with short, tapered groups growing
        # downwards along the actual cheek plane.
        candidates=np.flatnonzero((mask>.47)&(y<-32)&(y>-111)&(z>-48)&(n[:,1]>-.83))
        for i in rng.choice(candidates,min(len(candidates),58 if goatee else 121),replace=False):
            t=np.linspace(0,1,5)
            h=rng.uniform(6.24,12.1)+length*chin[i]*.45
            line=q[i]+(.78*np.sin(t*pi)+.42)[:,None]*outward[i]
            line[:,0]+=t*(rng.uniform(-1.1,1.1)-h*.13*np.sign(x[i]))
            line[:,1]-=h*(t-.23)
            line[:,2]+=.23*np.sin(6*t)+rng.uniform(-1.09,.74)*t
            widths=np.array([.07,.51,.71,.48,.01])*rng.uniform(.64,1.84)
            lock(m,line,widths,outward[i],tone*rng.uniform(1.16,1.91),(.22,.34,.3,.9),'beard',True)
    if kind=='side':return
    # The upper lip line is a better guide than a plane perpendicular
    # to the nose. This keeps the moustache in contact during a smile.
    weight=1.17 if wide else .84 if kind=='short' else 1.
    for s,outer in zip((-1,1),lip):
        width=abs(outer[-1,0])+(8.62 if not goatee else 6.36)
        t=np.linspace(0,1,31)
        u=np.linspace(0,1,7)
        r=(.7 if goatee else -.28)+width*t
        low=np.interp(r,abs(outer[:,0]),outer[:,1])+1.34*bell(t/.23)
        low-=(8.94 if goatee else 14.46)*ease((t-.566)/.43)
        depth=(.66+.34*ease(t/.18))*(1-.71*t**4.96)
        xx=s*(r[None,:]+(1-u[:,None])*(1.03+4.72*t)*ease(t/.23))
        yy=low[None,:]+(u[:,None]-.17)*depth*weight*11.79
        zz=project(p,np.stack([xx,yy],axis=2).reshape(-1,2)).reshape(xx.shape)
        swell=weight*(5.83 if wide else 3.92)
        zz+=(swell+1.46)*np.sin(pi*u[:,None])**.66*depth**.44-1.11
        points=np.stack((xx,yy,zz),axis=-1)
        rows=[]
        for j,v in enumerate(u):
            row=[]
            for i,h in enumerate(t):
                row.append((points[j,i]*.001,.18+h*.65+.13*v,.39+.53*v,1.+.23*sin(108*h+v)+.49*abs(2*v-1)**2))
            rows.append(row[::s])
        m.grid(('beard',tone*1.54,(0,0,1,1)),rows,'head')
        for j in range(0,25):
            q=points[[5,4,3,2,1,0],[j,j+1,j+2,j+3,j+4,j+5]].copy()
            q[:,2]+=[.12,.67,1.13,1.13,1.57,2.65]
            q[-1,1]-=rng.uniform(-.76,2.1)
            lock(m,q,np.array([.09,.57,.81,.74,.54,.047])*weight,(0,0,1),
                 tone*rng.uniform(1.31,2.32),(.21,.42,.29,.88),'beard',True)

def lock(m,p,w,out,tone,texture=(.14,.05,.54,.96),key='hair',fine=False):
    """Domed lock with both edges tucked into the layer below."""
    p=np.asarray(p)
    v=np.asarray(out,dtype=float)
    v=v/np.maximum(.001,np.linalg.norm(v,axis=-1,keepdims=True))
    t=np.gradient(p,axis=0)
    t/=np.maximum(.001,np.linalg.norm(t,axis=-1,keepdims=True))
    across=np.cross(t,v)
    across/=np.maximum(.001,np.linalg.norm(across,axis=-1,keepdims=True))
    v=np.cross(across,t)
    rows=[]
    for j,x in enumerate(w):
        a=j/(len(w)-1)
        row=[]
        glow=.88+.21*sin(a*pi)**.68
        for u in ((-1,0,1) if fine else (-1,-.66,-.24,.27,.73,1)):
            y=.36-.73*u*u
            pt=p[j]+x*(u*across[j]+y*v[j])
            row.append((pt*.001,(u+1)*.5,1-a,glow*(1-.32*u*u)))
        rows.append(row)
    m.grid((key,tone,texture),rows,'head')

def coiffure(m,p):
    rng=np.random.default_rng(m.seed+718)
    hair=Scalp(m,p,rng)
    tone=hair_color(m)
    style=hair.style
    cap=hair.covered
    short=style in ('close','recede','crop')
    high=hair.high
    # Continuous underlying mass. Indent the part, soften the transition
    # into the scalp, and comb the grain towards the same crown.
    def flow(a,t):
        turn=(.32 if short else .65)*np.sin(a-hair.part)
        if style=='sweep':turn+=.39*np.cos(a)
        return a+(1-t)*turn+.064*np.sin(6*a+4*t)*np.sin(t*pi)
    def volume(a,t):
        q=hair.volume+.98*np.sin(19*a+1.5*t)+.52*np.sin(37*a-2*t)
        q+=2.56*np.maximum(0,np.cos(a))*np.sin(pi*t)
        q*=1-.51*bell((a-hair.part)/.057)*ease((t-.42)/.54)
        return q*(1-ease((t-.871)/.171))-4*ease((t-.969)/.052)
    a=np.linspace(-pi,pi,97)
    start=hair.latitude(a)
    rows=[]
    for t in np.r_[1.04,1.016,.99,.967,.94,np.linspace(.891,.001,15)]:
        d=flow(a,t)
        strand=volume(a,t)
        pts=hair.xyz(d,t*start,strand)
        row=[]
        for j,(q,pt) in enumerate(zip(a,pts)):
            shade=(.872+.068*cos(q*19+2*t)+.033*sin(31*q))
            shade*=1-.35*smooth((t-.926)/.08)
            row.append((pt*.001,1-abs((j/16)%2-1),t*.96,shade))
        rows.append(row)
    m.grid(('hair',tone*1.22,(.016,.982,.968,.019)),rows,'head',True)
    # Ground the hairline in the skin. Keep the sparse temporal fringe
    # separate from the brow; never darken the cartilage of the ear.
    u=(p-hair.centre)/hair.axes
    a=np.arctan2(u[:,0],u[:,2])
    mask=ease((p[:,1]-hair.line_y(a)+8)/12)*ease((p[:,1]-1552)/27)
    mask*=1-ease((abs(p[:,0])-64)/10)*ease((1656-p[:,1])/19)*ease((12-p[:,2])/13)
    verts=m.parts['dermis'][0]
    for i in np.flatnonzero(mask):
        pos,uv,c,bone=verts[i]
        verts[i]=(pos,uv,c*(1-.43*mask[i]),bone)
    # Each lock follows an individual combing curve. The denser fringe
    # tapers to much smaller ends than the locks defining the silhouette.
    count=28 if cap else 53 if short or high else 66
    for fine,N in [(False,count),(True,74 if cap else 102)]:
        a=np.linspace(-pi,pi,N,endpoint=False)+rng.uniform(-.052,.052,N)
        if cap:a=a[(abs(a)>.68)|(abs(a)<.47)]
        if fine:
            t=np.linspace(.834,1.002,6)
            widths=np.array([.18,.77,1,.78,.44,.035])
            thick=rng.uniform(.54,1.76,(len(a),1))
        else:
            t=np.linspace(.043,1,14)
            widths=.008+np.sin(np.linspace(0,pi,len(t)))**.58
            thick=rng.uniform(4.05,7.8,(len(a),1))*(.9 if short else 1.19)
        t=t[None,:]+rng.uniform(-.02,.035,(len(a),1))*t**4
        az=flow(a[:,None],t)
        az+=rng.uniform(-.093,.086,(len(a),1))*np.sin(pi*t)
        az+=rng.uniform(-.066,.072,(len(a),1))*ease((t-.83)/.19)
        if style=='curl':az+=.073*np.sin(19*t+6*a[:,None])
        rad=volume(a[:,None],np.minimum(.971,t))
        rad+=np.sin(pi*t)*rng.uniform(0,2.01,(len(a),1))
        if fine:rad+=.96-3.18*ease((t-.95)/.086)
        else:rad-=.71+2.88*ease((t-.856)/.15)
        pts=hair.xyz(az,hair.latitude(a)[:,None]*t,rad)
        for q,r in zip(pts,thick):
            u0=rng.uniform(.025,.61)
            lock(m,q,r*widths,q-hair.centre,tone*rng.uniform(.975,1.57),
                 (u0,.15,u0+(.086 if fine else .35),.954),fine=fine)
    if not cap:
        if high:tied(m,hair,tone,rng)
        elif not hair.bald:fringe(m,hair,tone,rng)
    temples(m,hair,tone,rng)
    if cap:headwear(m)

def temples(m,hair,tone,rng):
    for s in (-1,1):
        # The short sideburn grows in front of the ear. The free ends
        # of a tied-up style curl out and back against the cheekbone.
        for k in range(8):
            a=s*(1.07+.03*k)
            t=np.linspace(0,1,9)
            angle=a+.09*s*np.sin(2*t)
            lat=hair.latitude(a)*.78
            end=1.79-.018*k+rng.uniform(-.047,.045)
            if hair.high:end+=.11*np.sin(2*k)
            q=hair.xyz(angle,lat+(end-lat)*t,2.79+2.25*np.sin(pi*t)-1.13*t)
            w=(1-t**2.36)*(2.8 if hair.high else 3.48)+.12
            q[:,2]+=2.7*np.sin(6*t+k)
            q[:,0]+=s*(3.16*t if hair.high else 2*t)
            lock(m,q,w,q-hair.centre,tone*rng.uniform(.91,1.53),(.11,.16,.31,.93))

def fringe(m,hair,tone,rng):
    style=hair.style
    if style=='close':
        # Short hair sweeps obliquely across the forehead, away from a
        # side part. Keep the ends broken instead of cutting a straight arc.
        for i in range(29):
            u=i/28
            t=np.linspace(0,1,14)
            end=(1-.824*u)*hair.part-np.sign(hair.part)*u*1.29
            a=end+(hair.part-end)*.7*(1-t)+.11*sin(i*5)*np.sin(pi*t)
            lo=hair.latitude(end)
            lat=.45+.42*u
            v=lat+(lo-lat+.088*sin(i*.74)+.062)*t-.13*np.sin(pi*t)
            w=rng.uniform(4.4,9.1)*np.sin(pi*t)**.59+.1
            q=hair.xyz(a,v,hair.volume+2.91+.68*w-8*t**6)
            lock(m,q,w,q-hair.centre,tone*rng.uniform(1.05,1.62))
        return
    # Fan the fringe out from a part rather than ending every lock at
    # the same height. A few thin tips cross the hairline.
    short=style=='crop'
    count=18 if short else 26
    for i in range(count):
        s=-1 if i<count/2 else 1
        r=(.5+i%(count/2))/(count/2)
        end=(1-r)*hair.part+s*r*1.15
        gap=(end-hair.part)
        t=np.linspace(0,1,13)
        a=hair.part+gap*(.34+.66*t)+s*.117*np.sin(t*2*pi)
        if style=='curl':a+=.105*np.sin(t*12+i*1.3)
        if style=='sweep':a+=.17*np.sin(t*5.6)
        drop=(.09 if short else .142)*sin(pi*r)**.5+rng.uniform(-.127,.064)
        lat=.39+.21*r+.036*sin(5*i)
        v=lat+(hair.latitude(end)-lat+drop)*t
        width=rng.uniform(5.5,9.72)*np.sin(pi*t)**.68+.11
        rad=hair.volume+.38*width+rng.uniform(1,4)*np.sin(3*t)-.88*hair.volume*t**5
        q=hair.xyz(a,v,rad)
        lock(m,q,width,q-hair.centre,tone*rng.uniform(1.09,1.58))
        for j in range(2):
            q2=hair.xyz(a+(.018+.024*j)*s,v+(.037+.018*j)*t**5,rad+.19*width+.89)
            lock(m,q2,width*rng.uniform(.096,.27),q2-hair.centre,tone*rng.uniform(1,1.69),fine=True)
    if style in ('waves','bob'):
        for s in (-1,1):
            for i in range(16):
                a=s*(1.25+1.29*i/15)
                t=np.linspace(0,1,15)
                q=hair.xyz(a+.084*np.sin(8*t+i*.55),.56+1.29*t,10+2*np.sin(9*t+i*.25))
                q[:,1]-=(78 if style=='bob' else 32)*t**2+rng.uniform(-11,16)*t**2
                q[:,2]+=9*np.sin(7*t+i*.34)
                q[:,0]+=s*(6*np.sin(pi*t)+9*t)
                w=10*np.sin(pi*t)**.54+.12
                lock(m,q,w,q-hair.centre,tone*rng.uniform(1.02,1.66))

def tied(m,hair,tone,rng):
    # Hair parts over the forehead. The combed sections arc around the
    # ear and disappear inside the gathered knot or the braid at the nape.
    for side in (-1,1):
        for k in range(21):
            u=k/20
            t=np.linspace(0,1,24)
            a=hair.part*(1-t)+side*(2.97*t+.16*sin(pi*u)*t*(1-t))
            part=hair.latitude(hair.part)
            v=part*(.969-.941*u)+(.51+.18*u)*ease((t-.078)/.656)
            v+=(1.45-v)*ease((t-.5)/.54)
            v+=.046*np.sin(7*t+u*5)-.127*np.sin(4*t)*u+.021*sin(k*4.16)*np.sin(pi*t)
            w=rng.uniform(6.78,10.36)*(.24+.76*np.sin(pi*t)**.79)
            rad=hair.volume-.46+np.sin(pi*t)*rng.uniform(.8,3.08)-4.27*(1-t)**12
            q=hair.xyz(a,v,rad)
            lock(m,q,w,q-hair.centre,tone*rng.uniform(1.18,1.5),(.19,.34,.5,.97))
            q=hair.xyz(a,v+.018*np.sin(t*8+k),rad+w*.34+.46)
            lock(m,q,.113*w,q-hair.centre,tone*rng.uniform(1.23,1.7),(.09,.34,.22,.97),fine=True)
        # A pair of stray curls at the temple, rooted behind the fringe.
        for i in range(3):
            t=np.linspace(0,1,17)
            a=side*(1.07+.05*i+.11*np.sin(t*6))
            q=hair.xyz(a,1.07+.77*t,5.1+.69*np.sin(t*10)+1.17*i)
            q[:,1]-=(6.7+6.11*i)*t**2
            q[:,2]+=6.92*np.sin(6.9*t+i*.4)
            w=(.25+np.sin(pi*t)**.51)*(1.91-.57*i)*(1-t**6)
            lock(m,q,w+.028,q-hair.centre,tone*(1.22+.13*i),(.12,.36,.29,.93),fine=i!=0)
    mat=('hair',tone,(.018,.954,.896,.032))
    if hair.style=='bun':
        c=np.array([0,1659,-109])
        m.orb(mat,c*.001,(.053,.05,.043),'head',20,13)
        for k in range(16):
            q=[]
            for t in np.linspace(0,1,19):
                a=k*tau/16+2.61*t
                r=55*sin(pi*t**.74)**.756
                q.append([r*sin(a),r*cos(a)*.91,25-70*t])
            pts=np.array(q)+c
            w=2+11*np.sin(np.linspace(0,pi,len(q)))**.72
            lock(m,pts,w,pts-c,tone*rng.uniform(1.2,1.59))
        m.orb(m.gold,(0,1.659,-.155),(.012,.012,.005),'head',16,7)
        m.orb(solid('46777d'),(0,1.659,-.159),(.007,.007,.004),'head',12,6)
    else:
        braid=hair.style=='braid'
        for k in range(5 if braid else 8):
            line=[]
            for t in np.linspace(0,1,37):
                a=tau*k/(5 if braid else 8)+t*(18.51 if braid else 2.51)
                r=.019*(1-.59*t)
                line.append((r*sin(a)+.012*sin(5*t),1.676-.274*t,
                    -.095-.061*smooth(t*3)-.026*t+r*cos(a),.015*(1-.64*t)))
            m.tube(('hair',tone*rng.uniform(1,1.46),(.032,.011,.74,.95)),line,'head',6,1,(0,0,-1))
        m.lathe(m.gold,[(1.423,.018,.019,-.179,-.012),(1.435,.018,.019,-.179,-.012)],'head',16)

def headwear(m):
    from wardrobe import headdress,silk
    from townsfolk import band
    if m.hat:
        m.lathe(m.main,[(1.669,.096,.116),(1.719,.115,.133),(1.774,.108,.126),
            (1.793,.067,.077),(1.792,0,0)],'head',40,3,.04)
        m.lathe(m.trim,[(1.666,.099,.121),(1.69,.107,.128)],'head',48,2,repeat=2)
    elif m.headwear in ('cap','kerchief'):
        # Only fold fabric above the lower band; the earlier roll crossed
        # through the woven strip and left red triangles in the border.
        def fold(p,a,t):
            k=sin(8*a+2*t)*sin(pi*t)
            r=1+.042*k*smooth((t-.17)/.23)
            return (p[0]*r+.026*t*t,p[1]+(.028*cos(a)-.018*sin(a))*(1-t),p[2]*r-.032*t*t),.96+.16*k
        scarf=m.headwear=='kerchief'
        m.lathe(silk(3,'fcead5') if scarf else m.main,[(1.656,.091,.111),(1.684,.101,.119),(1.742,.1,.121),
                (1.781,.081,.089),(1.792,.049,.065),(1.785,.003,.002)],'head',48,4,modify=fold)
        m.lathe(band(4) if m.rich else silk(2),[(1.655,.065,.086),(1.654,.089,.109),(1.651,.098,.119),
                (1.659,.101,.123),(1.681,.107,.126),(1.684,.101,.119)],'head',56,2,
                modify=lambda p,a,t:fold(p,a,max(0,t-.2)*.244),repeat=2)
        if scarf:
            m.orb(m.drape,(.042,1.637,-.113),(.038,.036,.032),'head')
            for s in (-1,1):
                m.ribbon(silk(3),[(.04,1.65,-.119,.022),(.052+s*.022,1.596,-.135,.037),
                    (.057+s*.04,1.505,-.141,.043),(.076+s*.053,1.43+s*.052,-.158,.004)],'head',5,7,-.014)
    elif m.headwear!='none':headdress(m)
