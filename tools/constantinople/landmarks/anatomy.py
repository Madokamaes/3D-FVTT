"""Anatomical heads for the crowd. Axes match the clothing rig: Y up, Z forward.

The head and hand cages are from the CC0 MakeHuman core. Measurements
are in mm until binding. Adapt the proportions before constructing the
corneas, eyebrows and facial hair so the detail follows each new face.
"""
from pathlib import Path
from functools import lru_cache
import numpy as np
from identity import SCULPTS, ELDERS, MEN, CHILDREN
from mesh import blend, smooth, tint, curve
from portrait import solid, HAIR
from groom import coiffure,facial_hair
from visage import BROWNS, BEARDS, landmarks_for

with np.load(Path(__file__).with_name('head-bank.npz')) as source:
    IDS=source['ids']
    Q=source['quads'].astype(int)
    M=source['mirror']
    NECK=source['neck']
    HAND=source['hand']*.01
    FINGERS=source['fingers'].astype(int)
    BANK={k:source[k]*.01 for k in source.files if '-' in k}
REF=BANK['caucasian-male-young']
IX=np.full(1+IDS.max(),-1,int)
IX[IDS]=np.arange(len(IDS))
def both(labels):
    a=IX[labels]
    if -1 in a:raise ValueError('Landmark outside cage')
    return np.unique(np.r_[a,M[a]])

def ease(x):
    k=np.clip(x,0,1)
    return k*k*(3-2*k)

def gaussian(x):
    return np.exp(-x*x)

# One Catmull-Clark step fixes the coarse transitions on the cheeks, jaw
# and nape. Lip and eyelid loops are dense already. Reuse the stencil across
# the cast, also for UVs and pigmentation, before the distance meshes are made.
EDGES,EDGEMAP,USES=np.unique(np.sort(np.stack([Q,np.roll(Q,-1,axis=1)],2).reshape(-1,2),axis=1),
                            return_inverse=True,return_counts=True,axis=0)
OUTER=EDGES[USES==1]
DEGREE=np.bincount(EDGES.ravel(),minlength=len(IDS))[:,None]
def subdivide(a):
    centres=a[Q].mean(1)
    mids=a[EDGES].mean(1)
    es=mids*.5
    np.add.at(es,EDGEMAP.ravel(),.25*np.repeat(centres,4,axis=0))
    es[USES==1]=mids[USES==1]
    vs=np.zeros_like(a)
    np.add.at(vs,EDGES.ravel(),np.repeat(2*mids,2,axis=0))
    np.add.at(vs,Q.ravel(),np.repeat(centres,4,axis=0))
    vs=(vs/DEGREE+(DEGREE-3)*a)/DEGREE
    boundary=np.unique(OUTER)
    vs[boundary]=a[boundary]*.75
    np.add.at(vs,OUTER.ravel(),a[OUTER[:,::-1].ravel()]*.125)
    return np.vstack((vs,es,centres))
E=EDGEMAP.reshape(-1,4)+len(IDS)
C=np.arange(len(Q))[:,None]+len(IDS)+len(EDGES)
QUADS=np.stack((Q,E,np.broadcast_to(C,Q.shape),np.roll(E,1,axis=1)),axis=-1).reshape(-1,4)
TRIS=QUADS[:,[0,1,2,0,2,3]].reshape(-1,3)
REST=subdivide(REF)

def face_shape(m):
    f,d=m.face,SCULPTS.get(m.face)
    # Use the hand-authored identity bank. Repeated identities get distinct
    # cheek, jaw, mouth, brow and nose measurements, not just a paint change.
    seed=np.random.default_rng(m.seed+193*f)
    draw=seed.uniform
    female=m.woman
    old=f in ELDERS
    stock=m.frame.waist>1.12
    sex='female' if female else 'male'
    east={16:.92,22:.87,31:.61,38:.93,51:.48,56:.56}.get(f,draw(.025,.214))
    west={14:.94,20:.92,24:.37,27:.82,31:.29,35:.29,40:.87,56:.17}.get(f,draw(.025,.157))
    root=BANK['caucasian-'+sex+'-young']
    a=(1-east-west)*root+east*BANK['asian-'+sex+'-young']+west*BANK['african-'+sex+'-young']
    age=draw(.58,.83) if old else draw(.02,.14)
    if m.id in ('keeper','bosun-watch','legate','docker','smith-yelek','mariner','captain-watch'):age=.34
    if m.id in ('pupil','alumna','apprentice-yelek','tinker','cantor','luc-caravan'):age=0
    m.age_blend=age
    a+=age*(BANK['caucasian-'+sex+'-old']-root)
    if m.kid:
        a+=(.55 if m.id in ('junior','novice') else .85)*(BANK['caucasian-'+sex+'-child']-root)
    size=d.width if d else (1,.99,1.02,.97,.985,1.042)[f%6]
    length=d.length if d else [1,1.02,1.,.978,1.026,.958][f%6]
    jaw=d.jaw if d else [1.06,1.09,1.1,.88,.94,.91][f%6]
    cheek=d.cheek if d else [1,.86,1.04,.9,1.07,1.28][f%6]
    bridge=d.bridge if d else [1,1.12,1.08,.93,.94,.87][f%6]
    nose=d.nose if d else [1,1.06,1.14,.91,.94,.918][f%6]
    width=(1+.76*(size-1)+draw(-.021,.021))*(1.018 if stock else 1)
    jaw+=draw(-.06,.06)
    length+=draw(-.029,.029)
    nose+=draw(-.061,.061)
    bridge+=draw(-.068,.068)
    # Proportions of the skull belong to the person. The completed outfit
    # determines how high that skull sits above the collar, in Resident.
    jawline=1524+(-2 if female else 4)-(3 if m.kid else 0)
    depth=(87 if m.kid else 101 if female else 103)*(1+.47*(length-1))
    axis=jawline+depth
    m.eye_axis=axis
    x0,y0,z0=REF.T
    r=np.abs(x0)
    front=ease((z0+44)/43)
    def bell(cx,cy,w,h):
        return gaussian((r-cx)/w)*gaussian((y0-cy)/h)*front
    # Keep the lids coherent when widening the skull. Scale the eye in its
    # own frame, translating it with the orbit and the canthus together.
    wide=width*(1.046 if m.kid else 1.026 if female else 1.008)
    jawplane=gaussian((y0+79)/33)*ease((z0+113)/99)
    x,y,z=a.copy().T
    x*=wide+(.36*(jaw-1)+(.029 if stock else 0))*jawplane
    x*=(1+(.047*(cheek-1)+draw(-.025,.025))*bell(53,-32,31,24))
    z+=((cheek-1)*4.1+draw(-2.5,2.6))*bell(45,-19,19,17)
    z+=((cheek-1)*6.3+(4.6 if stock else 0)+draw(-3,2))*bell(43,-54,19,24)
    z+=((jaw-1)*7+draw(-2.8,2.6))*bell(0,-101,23,18)
    z+=draw(-1.1,1.8)*bell(7,-74,31,23)
    x*=1+(.35*(nose-1)+draw(-.034,.04))*bell(7,-39,14,15)
    z+=((bridge-1)*11.6+draw(-1.8,1.9))*bell(0,-28,11,20)
    z+=((bridge-1)*6.4+draw(-1.9,1.55))*bell(2,-40,13,10)
    y+=draw(-1.9,2.2)*bell(3,-42,14,14)
    z+=draw(-1.1,1.6)*bell(6,-3,15,15)
    orbital=bell(31,-2.5,23,16)
    x+=np.sign(x)*(((d.spacing-1)*22 if d else 0)+draw(-1.3,1.35))*orbital
    # Stretch from the iris out to the two canthi. The lid corners and
    # fold must move as a unit, especially for the narrow elderly eyes.
    aperture=(.054 if m.kid else .107 if female else .076)+draw(-.017,.064)
    x+=np.sign(x)*(r-30)*aperture*orbital
    openness=(.018 if female else .074)+draw(-.054,.031)-age*.112-(.094 if m.kid else 0)
    y+=(y0+2.5)*openness*bell(31,-2,16,8)
    y+=draw(-.38,1.36)*(r-26)*orbital/12
    # Relax wide upper lids independently of slant and eye spacing.
    # In a neutral gaze a little of the iris sits under this fold.
    rest=np.clip(.92*(y[IX[1]]-y[IX[44]]-8.97),0,1.75)
    y-=rest*bell(30,2.1,11.5,6.1)*ease((y0+5.7)/7.5)
    y+=.26*rest*bell(31,-6.5,12.7,5.2)
    z+=(draw(-.48,1.34)+(1.07 if female else 2.51))*bell(29,16,25,8)
    z-=1.51*bell(30,5.3,16,2.08)
    z+=1.11*bell(30,2.9,16,1.42)
    z-=1.51*bell(27,-14,15,3.7)
    z+=age*1.81*bell(26,-10,14,4.4)
    z+=2.31*bell(0,-30,10,26)*(not female and not m.kid)
    # Little differences in smile, philtrum and lip volume. Treat both
    # sides of the oral fissure identically so it cannot split on a smile.
    smile=draw(.1,3.2)
    if m.id in ('luc-caravan','keeper','prior','envoy','captain-watch','assessor'):smile=1.55
    if m.id in ('deacon','binder','astronomer','baker','cantor','street-01-yelek','miller'):
        smile=4.9+(m.seed%13)/10
    if m.id in ('mara-kaftan','legate','pupil','tinker'):smile=3.04
    if m.id in ('girl-entari','novice','scribe-court'):smile=4.07
    if m.id in ('boy-yelek','junior'):smile=3.46
    y+=smile*bell(24,-72,11.3,12)+np.sign(x)*.53*bell(23,-72,15,11)
    y+=max(0,smile-3.1)*.39*bell(0,-69,8,8)
    y+=smile*.25*bell(34,-11,19,5)
    x*=1+(draw(.019,.135)+smile*.0108)*bell(19,-70,23,14)
    z-=smile*.59*bell(24,-72,11,8)
    z+=smile*.38*bell(37,-35,20,16)
    z-=(.5+2.48*age)*gaussian((r-22+.41*(y0+52))/4.7)*gaussian((y0+55)/18)*front
    z+=draw(-1.34,1.31)*bell(6,-69,18,10)
    z+=1.52*bell(6,-75,14,5)
    # Bring the rolled inner edges into contact. Keep the cupid's bow
    # and slightly projecting lower lip on the outside of this fold.
    # The upper and lower lips have different vertex counts. Match their
    # arc by horizontal position; pairing indices pinches the corners.
    for idx in [IX,M[IX]]:
        top=idx[[468,465,462,459,453,5353,449,417,416,430,3733,428]]
        low=idx[[493,487,481,475,437,444,3707,432]]
        ut,lt=abs(x[top]),abs(x[low])
        seam=.52*y[top]+.48*np.interp(ut,lt,y[low])
        y[top]=seam-.40
        y[low]=np.interp(lt,ut,seam)+.43
        z[low]=np.interp(lt,ut,z[top])-.25
    y[both([509,508,507,506,505,5361,504,497,498,499])]-=.57
    y[both([523,494,488,482,476,438,443,510,511,512,513])]+=.92
    # Align eye, underside of chin and crown independently. Leave the
    # native curve of the jaw intact all the way around to the ear.
    y=axis+y*np.where(y>0,(1746-axis)/y.max(),depth/-y[IX[747]])
    z+=72+(1.5 if female else 0)
    z-=3.15*bell(2,-39,27,39)*female
    y-=4.4*bell(2,-39,15,13)*female
    z+=2.9*bell(8,-95,28,24)
    if m.kid:
        # Soften the adult cheek plane and the protruding muzzle without
        # stretching either lip over the chin.
        z+=3.15*bell(37,-45,22,21)+1.74*bell(0,-36,12,21)-2.48*bell(5,-68,21,18)
        x*=1+.062*bell(47,-57,16,25)
    z+=2.5*bell(32,-2,25,14)
    # Record a rise behind the chin rather than letting the underside
    # continue down to the collar. Recess the throat under the mandible.
    slope=gaussian((y0+116)/19)*gaussian((z0+33)/35)
    y+=(7.4 if not stock else 5.4)*slope
    z-=3.4*slope
    x*=1-.076*gaussian((y0+110)/29)*gaussian((z0+58)/45)
    # Taper only the vault under the hat, away from the exposed temples.
    cap=ease((y-1641)/80)
    x*=1+cap*(.968/width-1)
    z*=1-cap*.036
    # Preserve the shape of the mandible as it rises behind the ear.
    # The neck follows the dressed rig, tapering into the collar *inside*
    # its opening even in a bow. Use a smooth transition across the seam.
    t=ease((-y0-76-34*ease((z0+89)/68))/46)
    t=np.maximum(t,ease((-y0-118)/36))
    t*=ease((-z0+9)/37)
    t*=1-ease((r-69)/24)*ease((y0+102)/24)
    t[NECK]=np.maximum(t[NECK],ease((-y0[NECK]-110)/48))
    long=ease((-y0-112)/76)
    width=(44+9*(jaw-1)+(3.1 if stock else 0))*(.832 if m.kid else .921 if female else 1.)
    angle=np.arctan2(x0,z0+92)
    ridge=gaussian((np.abs(angle)-1.47+long*1.21)/.244)*(2.25 if female else 3.18)
    # The sternomastoid narrows near the jaw. Lower down the side and
    # back flare over the clavicle before vanishing into the shirt.
    flare=ease((-y0-117)/44)*(1-.76*np.cos(angle)**2)
    radius=width+2.4*long+9*long**3+13.4*flare+ridge-2.46*gaussian((y0+129)/21)
    x+=(np.sin(angle)*radius-x)*t
    front_neck=np.cos(angle)
    larynx=(1.2 if female or m.kid else 4)*gaussian((y0+147)/10)*gaussian(angle/.3)
    z+=(-10-4*long+(radius+3)*front_neck+larynx-z)*t
    y+=(jawline-14-(np.clip(-y0,122,200)-122)*1.44-y)*ease((-y0-118)/48)
    # Last rim stays below the clothing. This is the only open cut.
    seam=np.unique(OUTER)
    end=seam[y0[seam]<-140]
    y[end]=1398
    return np.stack([x,y,z],axis=1)

# The inside edge of the lips turns back in on itself. Use the anatomical
# loops for pigment instead of projecting the mouth as a horizontal line.
VERMILION=both([455,454,450,456,409,5354,410,411,408,407,424,3736,422,423,441,440,478,484,490,496,
     466,463,460,457,451,447,413,412,427,425,426,442,439,477,483,489,495,
     467,464,461,458,452,448,415,414,430,428,429,443,438,476,482,488,494,509,508,507,506,505,504,
     497,498,499,500,501,502,503,510,511,512,513,468,465,462,459,453,449,417,416,433,431,432,444,
     437,475,481,487,493])
MOUTH=both([468,465,462,459,453,449,417,416,433,431,432,444,437,475,481,487,493,
            474,473,472,471,470,469,419,418,436,434,435,445,446,519,518,517,523,514,516,515])
INSIDE=both([420,421,*range(520,541),*range(3707,3710),*range(3730,3733),5359,5360,5362])
NARES=both([*range(381,399),345,346,347,348,349,350,351,352,353,354,366])
UPPER=[63,60,57,54,1,0,6,9,12,15,18]
LOWER=[69,72,53,50,47,44,41,36,33,30,27,24,21]
UPPER_EDGE=both(UPPER)
LOWER_EDGE=both(LOWER)
# The curled upper lip dips below the lower lip inside the mouth.
# Separate the two loops before subdivision so the upper fold never
# follows the jaw or cuts through the incisors as the mouth opens.
def jaw_side():
    x,y,_=REF.T
    edge=np.interp(abs(x),[0,6,12,17,20,24],[-70.1,-69.8,-69.88,-70.25,-70.97,-72.7])
    low=ease((edge-y+.81)/1.72)
    low[both([416,417,418,419,420,421,433,436,449,453,459,462,465,*range(468,475),
              514,515,516,520,521,522,524,525,528,531,532,533,537,538,539,5353,5359,5360,5362])]=0
    low[both([437,444,445,446,475,481,487,493,517,518,519,523,529,530,534,535,536,540])]=1
    return subdivide(low[:,None])[:,0]
JAW_SIDE=jaw_side()

def tint_skin(m):
    f=m.face
    skin=tint(SCULPTS[f].skin if f in SCULPTS else BROWNS[f])
    skin=skin*np.array([.988,1.03,1.061])+.012
    if m.id=='keeper':skin*=np.array([.885,.854,.798])
    if m.id=='legate':skin*=np.array([1.025,1.075,1.103])
    return skin

def swatch(f):
    style=(4+int(f in MEN)) if f in ELDERS else 2 if f in (5,12,28,34,46,49,57) else (
        3 if f in (1,2,6,8,13,14,15,24,25,26,27,29,36,37,48,50,54,55,56) else 1 if f in MEN else 0)
    return dict(**landmarks_for(f),style=style,beard=f in BEARDS,kid=f in CHILDREN)

def surface(m):
    skin=tint_skin(m)
    x,y,z=REF.T
    r=np.abs(x)
    front=ease((z+65)/53)
    def mask(cx,cy,w,h):return gaussian((r-cx)/w)*gaussian((y-cy)/h)*front
    # Temple roll-off uses clean skin at the margin on both sides. Fold
    # back only at the nape where the hair and the collar cover the join.
    u=x*(.99+.30*ease((-z-13)/55))
    v=y-144*ease((-z-59)/59)
    u=np.clip(.5+u/200,.013,.987)
    v=np.clip((80-v)/224,.015,.985)
    uv=np.stack((u,v),axis=1)
    c=np.tile(skin,(len(x),1))
    def local(mask,tone):
        c[:]*=1+mask[:,None]*(np.array(tone)-1)
    local(mask(44,-25,20,19),[1.042,.932,.951])
    local(mask(4,-40,19,12),[1.033,.941,.957])
    local(mask(31,2,23,12),[.825,.74,.69])
    local(mask(30,5.44,17,1.63),[.653,.572,.546])
    local(mask(27,10.5,20,4.17),[.89,.845,.813])
    local(mask(30,3.1,16,1.43),[1.139,1.114,1.094])
    local(mask(31,-3,18,6.4),[.89,.83,.80])
    local(mask(31,-10,16,2.6),[1.067,1.045,1.032])
    local(mask(31,-14,15,2.7),[.955,.914,.89])
    local(mask(12,8,6,13),[.917,.858,.854])
    local(mask(0,9,7,15),[1.054,1.055,1.051])
    local(mask(31,14,22,5),[.884,.817,.79])
    local(mask(26,-72,6,6),[.89,.83,.852])
    local(mask(0,-85,18,4),[.859,.818,.808])
    local(mask(19,-45,4,9),[.85,.82,.79])
    local(mask(1,-51,11,3),[.86,.815,.807])
    local(mask(53,-49,19,15),[.888,.847,.829])
    local(mask(45,-79,18,10),[.953,.913,.89])
    local(mask(31,-54,15,15),[.985,.954,.943])
    local(gaussian((r-22+.41*(y+52))/3.2)*gaussian((y+57)/20)*front,
          np.array([.82,.731,.697])**(.49+1.2*m.age_blend))
    local(gaussian((r-79)/10)*gaussian((y+18)/31),[1.014,.923,.894])
    local(ease((-y-86)/39),[.875,.827,.816])
    local(ease((-y-128)/38),[.838,.827,.838])
    local(gaussian((y+118)/18)*ease((z+92)/54),[.878,.837,.823])
    local(ease((y-42)/32),[.93,.888,.855])
    if m.kid:
        c[:]=.69*c+.31*skin
        local(mask(42,-31,18,13),[1.046,.907,.935])
    c[VERMILION]*=([.91,.673,.769] if m.woman and not m.kid else [.921,.755,.816])
    c[both([5351,5352,5354,5361])]*=[.957,.774,.821]
    c[MOUTH]*=[.438,.323,.344]
    c[INSIDE]=tint('36151a')
    c[NARES]*=[.465,.329,.355]
    c[UPPER_EDGE]*=[.32,.214,.197]
    c[LOWER_EDGE]*=[.92,.76,.73]
    c[both([*range(1055,1081),*range(1081,1107)])]*=[.74,.41,.45]
    return uv,c

def normals(p,tri=TRIS):
    a,b,c=p[tri].transpose(1,0,2)
    n=np.zeros_like(p)
    fn=np.cross(b-a,c-a)
    for i in range(3):np.add.at(n,tri[:,i],fn)
    n/=np.maximum(1e-10,np.linalg.norm(n,axis=1,keepdims=True))
    return n

def patina(p,n,quads=QUADS):
    # Short-range occlusion around the actual tragus, jaw, nostrils and
    # eyelids. Bake on the shared head once, never trace rays in the viewer.
    cavity=np.zeros(len(p))
    density=np.zeros(len(p))
    for j in range(4):
        i,k=quads[:,j],quads[:,(j+1)%4]
        v=p[k]-p[i]
        length=np.linalg.norm(v,axis=1)
        np.add.at(cavity,i,(v*n[i]).sum(1)/np.maximum(.01,length))
        np.add.at(density,i,1.)
    cav=np.clip(cavity/np.maximum(density,1.),-.09,.52)
    return (1-.56*cav)*(1-.55*contact(p,n,quads))

def contact(p,n,quads,occluders=None):
    """Soft visibility at the scale of an eyelid, nostril or ear fold."""
    # Multi-sample the smooth surface, ignoring the far side of the head.
    # Shadows are a property of the individual 3D sculpt, not the UV tile.
    centre=p.mean(0)
    p=p-centre
    if occluders is None:
        cloud=np.vstack((p,p[quads].mean(1),(p[quads[:,0]]+p[quads[:,1]])*.5,
                         (p[quads[:,1]]+p[quads[:,2]])*.5))
    else:cloud=occluders-centre
    step=.51 if occluders is None else .277
    sample=p+(1.37 if occluders is None else 2.4)*n
    shadow,weight=np.zeros((2,len(p)))
    for i in range(32):
        y=(i+.5)/16-1
        r=np.sqrt(1-y*y)
        s,c=np.sin(i*2.399963),np.cos(i*2.399963)
        direction=np.array([r*s,y,r*c])
        mat=np.column_stack(([c,0,-s],[-s*y,r,-c*y],direction))
        def project(pts):
            u,v,h=(pts@mat).T
            return np.rint(u*step).astype(int)+256*np.rint(v*step).astype(int)+32896,h
        k,h=project(cloud)
        depth=np.full(256*256,-500.)
        np.maximum.at(depth,k,h)
        k,h=project(sample)
        d=depth[k]-h
        w=np.maximum(0,n@direction)
        weight+=w
        shadow+=w*ease(d/3.5)*ease((87-d)/50)
    return shadow/np.maximum(.0001,weight)

def shade_fittings(m):
    # Bake the soft local shadow where a cap, curls or rolled collar
    # touch skin. Both sides of the contact use the final bind positions.
    cloud=[]
    def positions(vs):
        return np.array([m.shape(v[0],v[3]) for v in vs])*(1000/m.scale)
    for key,(vs,faces,_) in m.parts.items():
        if key not in ('hair','beard','silks','drapery','armour','garments','bands') and not key.startswith('brocade'):continue
        tri=np.asarray(faces)
        p=np.array([v[0] for v in vs])
        take=(abs(p[:,0])<.157)&(p[:,1]>1.428)&(p[:,1]<1.815)&(abs(p[:,2])<.167)
        tri=tri[take[tri].all(1)]
        if not len(tri):continue
        used,ix=np.unique(tri,return_inverse=True)
        v=positions([vs[i] for i in used])
        a,b,c=v[ix.reshape(-1,3)].transpose(1,0,2)
        cloud.extend([v,(a+b+c)/3,.5*(a+b),.5*(a+c),.5*(b+c)])
    vs=m.parts['dermis'][0]
    p=positions(vs)
    occ=contact(p,normals(p),None,np.vstack(cloud))
    # Average sampling noise on each continuous patch. In particular
    # avoid a vertical shadow stripe per coarse meridian of the neck.
    a,b=QUADS.ravel(),np.roll(QUADS,-1,axis=1).ravel()
    div=np.maximum(1,np.bincount(a,minlength=len(p)))
    for _ in range(5):
        occ=.34*occ+.66*np.bincount(a,occ[b],minlength=len(p))/div
    # The iris and lips have their own edge shading. Keep their glints.
    for i,(pt,uv,col,bone) in enumerate(vs):
        vs[i]=(pt,uv,col*(1-.525*occ[i]),bone)

def head_surface(m,a):
    uv,col=surface(m)
    data=subdivide(np.column_stack((a,uv,col)))
    pos=data[:,:3]
    n=normals(pos)
    data[:,5:]*=patina(pos,n)[:,None]
    verts=[]
    for x,y,z,u,v,r,g,b in data:
        # Stiff jaw, with the neck flexing between the collar and mastoid.
        k=smooth((y-1462)/62)
        k=max(k,smooth((z-35)/32)*smooth((y-1493)/17))
        bones='head' if k>.999 else {'head':k,'spine':1-k}
        verts.append(((x*.001,y*.001,z*.001),(u,v),np.array((r,g,b)),bones))
    m.parts['dermis']=(verts,TRIS.tolist(),[])
    m.count+=len(TRIS)
    return pos,n

def close_mouth(m,p):
    # Stitch all the way around the inner lip loop, including subdivided
    # edge points. Reuse its animated vertices. A fixed insert either
    # shows through a slim cheek or leaves a gap when the jaw drops.
    verts,faces,_=m.parts['dermis']
    centre=len(verts)
    throat=p[IX[474]]-[0,2,26]
    verts.append((throat*.001,(.5,.674),tint('260f18'),'head'))
    m.targets['talk']['dermis']=np.vstack((m.targets['talk']['dermis'],[0,-.002,0]))
    m.targets['blink']['dermis']=np.vstack((m.targets['blink']['dermis'],[0,0,0]))
    for k in np.flatnonzero(USES[EDGEMAP.ravel()]==1):
        i,j=divmod(int(k),4)
        u,v=Q[i,j],Q[i,(j+1)%4]
        if -95<REF[u,1]<-40:
            mid=E[i,j]
            faces.extend([(centre,mid,u),(centre,v,mid)])
            m.count+=2
    # A narrow enamel arc in shadow is barely visible at the peak of a
    # syllable. Keep it behind the upper lip, even on the smallest face.
    loop=IX[[468,465,462,459,453,5353,449,417,416,430]]
    edge=(p[loop]+p[M[loop]]*[-1,1,1])*.5
    width=abs(edge[-1,0])*.78
    for side in (-1,1):
        rows=[]
        for j in (0,.21,1):
            row=[]
            for i in range(17):
                t=i/16
                x=t*width
                seam=np.interp(x,abs(edge[:,0]),edge[:,1])
                bevel=(2*(i%7)/7-1)**4
                y=.36*seam+.64*edge[0,1]-1.99+.53*t+.34*bevel+4*j
                z=np.interp(x,abs(edge[:,0]),edge[:,2])-3.32-.81*t-.32*bevel
                shade=(.93-.5*t)*(1-.29*bevel)*(.76 if j!=.21 else 1)
                row.append(((side*x*.001,y*.001,z*.001),t,j,shade))
            rows.append(row[::side])
        m.grid(('enamel',tint('b59d88'),(0,0,1,1)),rows,'head')

def eyes(m,p):
    f=m.face
    shade=0 if f in (0,1,2,13,14,16,19,20,24,26,27,31,33,35,36,38,40,44,48,51,56,58) else (f*7+m.seed)%4
    if f in (6,10,37,54):shade=1
    if m.kid and f!=46:shade=0
    tinting=tint('ded1c7')
    contrast=.17*ease((.285-tint_skin(m)[1])/.214)
    # Each eye is a separate convex surface. The exposed cap follows both
    # lid margins, continuing behind the skin to avoid a crack on rotation.
    for side in (-1,1):
        idx=IX if side<0 else M[IX]
        top=p[idx[UPPER]]
        bottom=p[idx[LOWER]]
        left=abs(top[0,0])+.4
        right=abs(top[-1,0])-.09
        cx=(abs(p[idx[1],0])+abs(p[idx[44],0]))*.5+.38
        cy=(p[idx[1],1]+p[idx[44],1])*.5+.49
        rad=6.18 if not m.kid else 6.38
        tex=('cornea',tinting,(shade%2*.5,shade//2*.5,shade%2*.5+.5,shade//2*.5+.5))
        xs=np.linspace(left-1.6,right+1.18,25)
        if side<0:xs=xs[::-1]
        def line(path):
            return np.stack([np.interp(xs,abs(path[:,0]),path[:,j]) for j in [1,2]],axis=-1)
        up,low=line(top),line(bottom)
        rows=[]
        for t in np.linspace(-.22,1.24,15):
            row=[]
            for x,(yu,zu),(yl,zl) in zip(xs,up,low):
                y=yl+t*(max(.72,yu-yl))
                z=zl+(zu-zl)*t-.75+.5*t*(1-t)*(yu-yl)**2/15
                z+=.28*gaussian((x-cx)/5)*gaussian((y-cy)/5)
                z-=1.65*ease((left+1-x)/4)+1.8*ease((x-right+1.5)/4)
                u=.5+side*(x-cx)/(rad*5.94)
                v=.5-(y-cy)/(rad*5.94)
                occlusion=.963-.512*ease((t-.54)/.5)-.249*ease((.23-t)/.25)
                occlusion-=.409*ease((abs(x-cx)-4.91)/8.3)
                occlusion*=1-contrast*ease((abs(x-cx)-4)/3)
                tear=ease((left+4.3-x)/4.3)
                color=np.array([1.,1.-.36*tear,1.-.32*tear])*max(.12,occlusion)
                row.append(((x*side*.001,y*.001,z*.001),u,v,color))
            rows.append(row)
        m.grid(tex,rows,'head')
        # Lash line and a slightly warmer waterline, both embedded in the lid.
        for top_lid,path in [(True,top),(False,bottom)]:
            points=[]
            for i,(x,y,z) in enumerate(path):
                t=i/(len(path)-1)
                w=(.606 if top_lid else .161)*np.sin(t*np.pi)**.5+.043
                if m.woman and top_lid:w*=1.31
                if m.kid:w*=.771
                points.append((x*.001,y*.001,(z+.185)*.001,w*.001,w*.0013))
            m.tube(('lash',tint('38231c' if top_lid else '925045'),(0,0,1,1)),points,'head',6,2)
        # Thin tapered tufts, leaving the inner corner bare.
        for j in range(4,19):
            t=j/20
            k=t*(len(top)-1)
            a=int(k)
            x,y,z=top[a]+(top[a+1]-top[a])*(k-a)
            v=(.64+.3*t+.16*np.sin(j*7))*(1.14 if m.woman else .74)
            q=[(x,y,z+.18,.26),(x+side*t*.87,y+.11,z+2*v,.228),
               (x+side*t*2.43*v,y+1.38*v,z+3.61*v,.023)]
            m.tube(('lash',tint('3a251d'),(0,0,1,1)),np.asarray(q)*.001,'head',3,1,normal=(0,1,0))

def sample_front(p,points):
    """Drape a set of small details onto the subdivided brow or lip."""
    pts=np.asarray(points)
    low=pts.min(0)-.02
    high=pts.max(0)+.02
    tri=p[TRIS,:]
    near=(tri[:,:,:2].max(1)>=low).all(1)&(tri[:,:,:2].min(1)<=high).all(1)
    a,b,c=tri[near].transpose(1,0,2)
    u,v=b-a,c-a
    den=u[:,0]*v[:,1]-u[:,1]*v[:,0]
    den[abs(den)<1e-7]=np.nan
    out=[]
    for x,y in pts:
        dx,dy=x-a[:,0],y-a[:,1]
        i=(v[:,1]*dx-v[:,0]*dy)/den
        j=(u[:,0]*dy-u[:,1]*dx)/den
        mask=(i>-.0001)&(j>-.0001)&(i+j<1.0001)
        out.append((a[:,2]+i*u[:,2]+j*v[:,2])[mask].max())
    return np.asarray(out)

def brows(m,p):
    # Match the hair colour with a softer, denser root and a tapered
    # outer tail. The fitted strips follow the temporal turn in profile.
    rng=np.random.default_rng(m.seed+31)
    f=m.face
    tone=tint(HAIR[m.color])
    if f in ELDERS:tone=tone*.77+tint('40302a')*.42
    else:tone=tone*.81+tint('382420')*.39
    fine=m.woman or m.kid
    width=(2.94 if fine else 3.98)*rng.uniform(.88,1.16)
    if m.kid:tone=.65*tone+.48*tint_skin(m)
    inner=rng.uniform(8.6,12.7)
    brow_top=(12.94 if fine else 11.7)+rng.uniform(-1.51,2.31)
    if m.id=='luc-caravan':brow_top=10.8
    if m.id=='keeper':brow_top=12.1
    peak=rng.uniform(1.21,3.74) if fine else rng.uniform(.44,2.83)
    arch=rng.uniform(.52,.71)
    tail=rng.uniform(2.25,5.46)
    skin=tint_skin(m)*1.14
    mat=('brows',np.ones(3),(0,0,1,1))
    for side in (-1,1):
        lift=rng.uniform(-.68,.74)
        tilt=rng.uniform(.33,1.84) if m.kid else rng.uniform(.12,2.59)
        if m.id in ('luc-caravan','legate','keeper','mara-kaftan'):tilt=3.42
        xy=[]
        for t in np.linspace(0,1,32):
            x=inner+(39.3 if not m.kid else 34.8)*t
            y=m.eye_axis+brow_top+lift*(1-t)-tilt*(1-t)**2
            y+=peak*gaussian((t-arch)/.368)-tail*t**4
            y+=.15*np.sin(t*14+side)+rng.uniform(-.096,.096)
            w=width*(.38+.62*smooth(t*6.17))*(1-.953*t**2.24)
            for k in range(7):
                a=k/3-1
                xy.append((side*(x+(1.68-1.65*t)*a),y+w*a+rng.uniform(-.123,.123)))
        z=sample_front(p,xy)
        rows=[]
        for k in range(7):
            row=[]
            for j in range(32):
                i=j*7+k
                x,y=xy[i]
                t=j/31
                w=abs(k/3-1)
                h=(1-w**2)*.91+.34-.5*w-.34*t**4-.43*(1-smooth(t*7))
                v=.31+.68*t
                falloff=max(w**1.9,.92*(1-smooth(t*4.24)),.53*t**4)
                shade=(tone*1.53*(1-falloff)+skin*falloff)*rng.uniform(.842,1.09)
                row.append(((x*.001,y*.001,(z[i]+h)*.001),.37+.37*k/6-.23*t/(t+.18),v,shade))
            rows.append(row[::side])
        m.grid(mat,rows,'head')
        # Sparsely offset tufts at the thicker end. They meet the skin
        # again at the tip to keep a continuous silhouette from the side.
        for j in range(0,26,2):
            line=[]
            for k in range(5):
                i=(j+k)*7+min(6,k+1)
                x,y=xy[i]
                radius=(.026,.14,.178,.124,.026)[k]
                line.append((x*.001,y*.001,(z[i]+[.73,1.4,1.73,1.44,.86][k])*.001,radius*.001))
            m.tube(('brows',tone*rng.uniform(1.07,1.93),(.22,.02,.25,.73)),line,'head',4,1)

@lru_cache(maxsize=1)
def hand_shading():
    tri=FINGERS[:,[0,1,2,0,2,3]].reshape(-1,3)
    n=normals(HAND,tri)
    x,y,z=HAND.T
    c=patina(HAND,n,FINGERS)[:,None]*np.ones(3)
    # Occlusion where fingers meet, slightly warmer knuckles, and the
    # pale outer nail beds near the ends of the five fingers.
    c+=gaussian((y+109)/14)[:,None]*[.025,-.061,-.028]
    for X,Y,Z in [(-44,-183,55),(-44,-200,9),(-38,-187,-28),(-35,-152,-50),(-65,-97,87)]:
        k=gaussian((y-Y-8)/9)*gaussian((z-Z)/6.4)*ease((n[:,0]+.15)/.77)
        c+=k[:,None]*[.098,.168,.211]
        c*=1-.136*gaussian((y-Y-23)/3.41)[:,None]*gaussian((z-Z)/7.35)[:,None]
    # The only open loop is at the wrist. Keep its winding to extend
    # the *same* vertices up the forearm, including their normals and weights.
    edges=np.stack((FINGERS.ravel(),np.roll(FINGERS,-1,axis=1).ravel()),axis=1)
    _,first,n=np.unique(np.sort(edges,axis=1),axis=0,return_index=True,return_counts=True)
    return tri,c,edges[first[n==1]]

def hand(m,side,bone):
    tri,shade,rim=hand_shading()
    x,y,z=HAND.T
    grip=.79 if m.kid else .804 if m.woman else .826
    wrist=ease((y+12)/44)
    curl=ease((-y-84)/89)
    palm=ease((-y+21)/117)
    reach=ease((-y-25)/77)
    # Roll the fingers towards the palm and away from the skirt. Below
    # the cuff the wrist and palm retain their existing joint and swing.
    px=250+x*(.91+.22*wrist)+14*palm+7*curl
    py=903+grip*y+4.8*curl
    pz=75+z*(.892-.179*reach+.18*wrist)+12*palm-.349*y*wrist
    pos=np.column_stack([side*px,py,pz])*.001
    verts,faces,_=m.parts.setdefault('hands',([],[],[]))
    off=len(verts)
    if m.rolled:
        shade=shade+(1-shade)*wrist[:,None]
    else:
        shade=shade*(.83+.17*ease((8-y)/36))[:,None]
    for pt,rgb,k in zip(pos,shade*m.hand_tone,wrist):
        bind=bone if k<.001 else {'fore'+bone[4:]:k,bone:1-k}
        verts.append((pt,(0,0),rgb,bind))
    faces.extend((tri[:,::side]+off).tolist())
    m.count+=len(tri)
    if not m.rolled:return
    # Match the wrist's elliptical cross section first, then widen
    # towards the elbow. The final two rings sit inside the folded linen.
    loop,links=np.unique(rim,return_inverse=True)
    a=np.arctan2((x[loop]+1.3)/23,z[loop]/27)
    sn,cs=np.sin(a),np.cos(a)
    # Preserve the carpal contour for the first 40 mm, then ease into
    # the rounder section of the arm. Work in one local frame for both hands.
    dx=pos[loop,0]*1000*side-250-26*sn
    dz=z[loop]*1.072-29*cs
    previous=loop+off
    profile=[(940,28,31,61,249,1.01),(968,31,35,50,248,1.024),
             (1004,36,41,34,245,1.029),(1040,42,46,18,242,1.028),
             (1068,46,48,5,239,1.),(1086,47,49,-3,237,.84),(1130,43,46,-18,234,.73)]
    for h,r,d,cz,cx,light in profile:
        nxt=np.arange(len(loop))+len(verts)
        t=1-smooth((h-927)/40)
        coords=np.stack((side*(cx+r*sn+t*dx),np.full_like(sn,h),cz+d*cs+t*dz),axis=1)
        weight=blend('fore'+bone[4:],'arm'+bone[4:],(h-1075)/147)
        for p in coords:verts.append((p*.001,(0,0),m.hand_tone*light,weight))
        for i,j in links.reshape(-1,2):
            faces.extend(((previous[j],previous[i],nxt[i])[::side],(previous[j],nxt[i],nxt[j])[::side]))
        previous=nxt
        m.count+=2*len(loop)

def expression(m,p):
    """Bind two small shape keys to the fitted lid and lip margins.

    The jaw moves a few mm when speaking. The upper lid covers most
    of the cornea, while the lower lid rises a little to meet it.
    """
    m.targets={'blink':{},'talk':{}}
    for key in ('dermis','lash','cornea','beard'):
        if key not in m.parts:continue
        v=np.array([pt for pt,*_ in m.parts[key][0]])*1000
        x,y,z=v.T
        r=abs(x)
        motion=np.zeros_like(v)
        for side,L in [(-1,IX),(1,M[IX])]:
            def arc(loop,j):return np.interp(r,abs(p[L[loop],0]),p[L[loop],j])
            up,lo=arc(UPPER,1),arc(LOWER,1)
            gap=np.maximum(.16,up-lo)
            upper=y>(up+lo)/2
            if key=='dermis':
                # Use the shared topology for the inner and outer lid
                # corners. Nearest-height alone swaps these in a squint.
                x0,y0,z0=REST.T
                def path(ids):return np.interp(abs(x0),abs(REF[IX[ids],0]),REF[IX[ids],1])
                upper=y0>(path(UPPER)+path(LOWER))*.5
                upper[UPPER_EDGE]=True
                upper[LOWER_EDGE]=False
            distance=np.where(upper,y-up,lo-y)
            contact=lo+gap*.207
            lid=ease((r-abs(p[L[63],0])+2.74)/4.36)*ease((abs(p[L[18],0])+2.76-r)/4.08)
            lid*=ease((z-58)/15)*(x*side>0)
            if key=='lash':lid=(side*x>0)
            if key=='cornea':
                motion[:,2]-=1.32*(x*side>0)
            elif key!='beard':
                follow=lid*ease((12-np.abs(distance))/10.7)
                if key=='lash':follow=lid
                motion[:,1]+=np.where(upper,contact-up-.47,contact-lo+.3)*follow
                motion[:,2]+=np.where(upper,.48,.95)*follow
        if np.any(motion):m.targets['blink'][key]=motion*.001
        if key not in ('dermis','beard'):continue
        if key=='dermis':
            x0,y0,z0=REST.T
            edge=np.interp(abs(x0),[0,6,12,17,20,24],[-70.1,-69.8,-69.88,-70.25,-70.97,-72.7])
            low=JAW_SIDE
            span=ease((31-abs(x0))/18)
            front=ease((z0+15)/28)
            jaw=ease((-y0-74)/24)*ease((y0+134)/19)*ease((54-abs(x0))/31)
            part=span*gaussian((y0-edge)/9)
        else:
            seam=p[IX[468],1]
            low=ease((seam-y+3)/5)
            span=ease((31-r)/16)
            part=span*gaussian((y-seam)/9)
            jaw=ease((seam-4-y)/21)*ease((55-r)/31)
            front=ease((z-36)/35)
        drop=(2.34*jaw+part*(low*4.67-.72))*front
        m.targets['talk'][key]=np.stack([np.zeros_like(y),-drop,-.32*drop],axis=1)*.001

def sculpt(m):
    m.hand_tone=tint_skin(m)*.865
    cage=face_shape(m)
    pos,normal=head_surface(m,cage)
    m.chin=pos[IX[747],1]*.001
    eyes(m,pos)
    brows(m,pos)
    lip=IX[[455,454,450,456,409,5354,410,411,408,407]]
    facial_hair(m,pos,REST,normal,TRIS,(pos[lip],pos[M[lip]]),sample_front)
    expression(m,pos)
    close_mouth(m,pos)
    coiffure(m,pos)
    # Anchor small studs to the lobe, including in a head turn.
    enamel={'mara-kaftan':'397883','florist-caravan':'b14c39','goldsmith':'734054',
            'interpreter':'2f7861','patron-court':'33928f','tailor':'754330','scribe-court':'334788'}
    if m.id in enamel:
        for s,i in [(-1,IX[5450]),(1,M[IX[5450]])]:
            pt=pos[i]*.001+[s*.0017,-.0008,.0019]
            m.orb(m.gold,pt,(.0048,.005,.005),'head',10,5)
            m.orb(solid(enamel[m.id]),pt+[s*.0029,0,.002],(.0031,.0035,.0032),'head',10,5)
            if m.woman:m.orb(m.gold,pt+[s*.0008,-.007,.0004],(.0022,.0042,.0023),'head',10,5)
