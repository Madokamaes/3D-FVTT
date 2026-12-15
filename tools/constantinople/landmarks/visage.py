"""A single surface from the clavicle, around the jaw and over the skull.
Coordinates in millimetres here, metres at the shared rig boundary.
"""
from math import cos, sin, exp, pi, tau, sqrt
import numpy as np
from PIL import Image
from identity import SCULPTS, MEN, ELDERS
from mesh import tint, smooth, blend, curve

# Jaw and scalp use different section centres. Pulling the chin to the
# skull centre gives a pointed jaw in profile. The lower rows instead travel
# out from the throat along the underside of the mandible before turning up.
# y, half width, foremost point, nape, lateral rise, nose ridge height
SHAPE=[
 (1425,78,62,-85,-3,0),(1464,65,51,-70,-2,0),(1490,54,43,-62,0,0),
 (1506,48,36,-58,4,0),(1515,46.5,33,-57,10,0),(1524,46.4,40,-58,17,0),
 (1526,47.5,55,-59,23,0),(1530,49.5,77,-60,26,0),(1537,52,89,-63,25,0),
 (1544,55,93,-65,22,0),(1551,57,92,-69,19,0),(1557,59.6,90,-72,17,0),
 (1561,61,91.5,-74,15,0),(1565,63,95,-75,14,0),(1570,64,97,-77,12,0),
 (1572,65.3,97.3,-78,11,0),(1575,65.8,98,-79,10,0),(1579,66.5,97.5,-80,9,0),
 (1585,68,96,-82,8,0),(1588,69,95.8,-83,7,2),(1591,69.6,95.4,-84,6,10),
 (1594,70,95.2,-85,5,18),(1598,71,95,-86,4,21),(1602,72,95,-87,3,20),
 (1608,73,95,-89,2,16.5),(1616,74,94.5,-92,1,13),(1624,74.6,94,-95,0,9),
 (1632,74.9,93.5,-96,0,5.6),(1637,75,94,-98,0,4.6),(1642,75.5,97,-99,0,3.5),
 (1649,76.5,100,-100,0,2.1),(1659,77,101,-101,0,.6),(1674,78,100,-101,0,0),
 (1691,77,96,-98,0,0),(1710,72,84,-92,0,0),(1728,61,69,-82,0,0),
 (1744,44,50,-61,0,0),(1753,26,28,-39,0,0),(1757,1,-1,-5,0,0)]
# Narrow features receive more arcs than the hidden rear of the skull.
ANGLES=np.r_[np.linspace(0,.34,13),np.linspace(.39,1.08,14),np.linspace(1.16,pi,19)]
ANGLES=[(float(a),sin(a),cos(a)) for a in np.r_[-ANGLES[:0:-1],ANGLES]]
BROWNS=('d59570','c68660','d19b79','dfa380','d89976','e4aa89',
        'c18158','b97551','d7946d','ca8464','d49973','e6ae8b')
BEARDS={1,2,7,8,25,27,29,36,38,48,54}
def landmarks_for(f):
    d=SCULPTS.get(f)
    return dict(center=d.center if d else (257 if f in (0,2,9) else 256),
                eye=d.eye if d else [148,144,144,153,152,166,143,140,144,150,147,165][f],
                nostril=d.nostril if d else [275,265,265,278,272,268,271,258,259,273,274,267][f],
                lips=d.lips if d else [349,335,341,355,346,343,344,331,335,347,347,344][f])

def carve(m):
    f=m.face
    d=SCULPTS.get(f)
    man=f in MEN
    young=m.kid
    # The portrait margin contains the subject's blended temple colour.
    # Sample the exact tile also used by the ear, throat and city atlas.
    key='portrait-%s'%f
    with Image.open(m.extra_textures[key]) as face:
        pixels=np.asarray(face)
        h,w=pixels.shape[:2]
        m.hand_tone=pixels[h*2//5:h//2,w*9//10:w*19//20].mean((0,1))*(.94/255)
    size=d.width if d else [1,.99,1.02,.97,.985,1.042][f%6]
    chin=d.jaw if d else [1.03,1.12,1.13,.84,.97,.92][f%6]
    length=d.length if d else 1.
    neck=(1.032 if man else .915)*(.7+.3*chin)
    cheeks=d.cheek if d else 1.
    bridge=.95+(d.bridge-1)*.61 if d else (1 if man else .85)
    nose=d.nose if d else (1 if man else .89)
    spacing=d.spacing if d else 1.
    center,eyes,nostril,lips=landmarks_for(f).values()
    landmarks=[502,465,lips,nostril,eyes,eyes-52,9,6]
    tex=(key,np.ones(3),(0,0,1,1))
    rows=[]
    # A separate vertical path for the underside. Moving outward from
    # the throat, descend to the tip of the chin before turning upward.
    # Extra sections at the larynx are skipped by the beard attachment.
    recess=[0,0,0,0,3.1,8.5,6.9,1.65]+[0]*(len(SHAPE)-8)
    outline=curve([(*p,k) for p,k in zip(SHAPE,recess)],4)
    for i,(y,r,F,B,rise,rad,under) in enumerate(outline):
        if i%2 and not 8<i<20:continue
        row=[]
        y,r,F,B,rise,rad=map(float,(y,r,F,B,rise,rad))
        v=float(np.interp(y,[1524,1534,1572,1593,1632,1648,1690,1757],landmarks))
        jaw=smooth((1610-y)/67)
        throat=smooth((1545-y)/35)
        mature=smooth((y-1498)/30)
        widen=size+(chin-size)*jaw*.48
        widen+=(neck-widen)*throat
        for a,s,c in ANGLES:
            # Wider cheeks, rounded upper jaw, triangular turn under the cheekbone.
            ax=abs(a)
            x=r*s*widen
            # The nape follows the spine. The forward bend of the chin
            # must die out *before* the back half of the horizontal section.
            h=y+rise*(1-max(0,c)**2.1)*smooth((c+.87)/.968)
            h+=under*max(0,c)**2.2
            core=-5.1+10.2*smooth((h-1510)/69)-5.6*smooth((h-1570)/82)
            front=F if c>0 else B
            z=core+(front-core)*abs(c)
            # Round the change in curvature ahead of the mastoid.
            z+=.5*(F+B-2*core)*(.21-abs(c))**2/.42 if abs(c)<.21 else 0
            h-=((length-1)*.83*(1634-y)-(11 if young else 0))*smooth((1634-y)/74)*mature*(.25+.75*max(0,c))
            if y<1562:
                pull=exp(-((y-1534)/22)**2)
                z+=pull*(3.7*sin(a*2)**2*max(0,c)-1.1*max(0,-c))
                x*=1-.058*pull*max(0,c)
            if y<1610:
                plane=exp(-((ax-1.16)/.496)**2)
                x+=s*(2.45*exp(-((h-1557)/12)**2)-2.516*exp(-((h-1533)/14)**2))*plane
                x+=s*plane*(1.61+4.1*(chin-1))*exp(-((h-1581)/23)**2)
                x-=s*exp(-((ax-1.46)/.21)**2-((h-1602)/14)**2)*2.2
            if y<1551:
                # Paired tendons descend from the mastoid towards the sternum.
                ridge=exp(-((ax-(.397+.0146*max(0,h-1460)))/.24)**2)
                x+=s*ridge*4.94*throat
                z+=(3.24*ridge+(4.09 if man else 1.45)*exp(-((y-1500)/11.5)**2-(ax/.32)**2))*throat*c
                # The throat widens at the clavicle, especially behind the ear.
                z-=6.15*smooth((1514-y)/40)*smooth((ax-1.45)/1.17)
                x+=s*3.51*smooth((1515-y)/30)
            if 1510<y<1586:
                # A tiny step at the angle of the jaw, rising from the chin
                # to the ear. Keep the corners of the mouth clear above it.
                x+=s*(1.8 if man else 1.34)*exp(-((ax-1.08)/.53)**2-((h-(1533+17*ax))/12.4)**2)
            def g(u,w,dx,dy):
                return exp(-((abs(x)-u)/dx)**2-((y-w)/dy)**2)
            if c>0:
                # The eyelids sit on a curved globe, with an orbital hollow
                # above it and a separate tear trough below it.
                offset=abs(x)-30*size*spacing
                lid=1632+offset*.078
                edge=max(0,1-(offset/15.5)**2)**.62
                z+=c*(7.2*g(30,1647,24,9)-5.1*g(32,1633,22,12)
                     +4.6*g(30*spacing,lid,13,6)
                     +1.8*edge*g(30*spacing,lid+4.2*edge,17,2.15)
                     +1.1*edge*g(30*spacing,lid-3.4*edge,17,2)
                     -1.6*g(28,1622,15,3.7)
                     +(7.3+3.7*(cheeks-1))*g(43,1611,20,18)
                     +(cheeks-1)*5*g(43,1592,25,19)
                     -3.5*g(54,1581,18,17)+2.0*g(20,1577,18,19))
                # Bridge, bulb, alae, columella and nostril grooves.
                width=(8.4+3*exp(-((y-1597)/8)**2)+3.6*smooth((y-1622)/21))*(.72+.28*nose)
                z+=rad*bridge*exp(-(abs(x)/width)**2.25)
                z+=c*(8.4*g(12*nose,1596,5.3*nose,6.2)
                     -3.3*g(8.3*nose,1592,3.9*nose,2.05)
                     +3.3*g(0,1590,3.5,3.2)-1.7*g(18*nose,1595,3,6)
                     +1.45*g(4.1,1584,2.3,5.9)-.7*g(0,1584,2,5.2))
                z+=c*((2.8 if man else 3.37)*g(3,1576,14,3.8)
                     +3.37*g(0,1568.5,15,4.4)-1.97*g(0,1572,20,1.65)
                     -2*g(21,1573,5,4.3)-.91*g(0,1558,17,3.4)
                     +(.27+11.1*(chin-1))*g(0,1546,19,9)
                     -1.36*g(0,1574,13.2,10.25))
                if f in BEARDS:z+=c*4.4*smooth((1590-y)/27)*mature
            # The outer atlas gutters carry cheek colour, not an ear or the
            # second projection of an eye. Match the neck to the very same texels.
            u=abs(x)*2.78/(size*spacing)
            k=smooth((ax-.824)/.57)
            # Span a strip rather than stretching one texel around the nape.
            u+=(179+66*min(1,(ax-1.021)/2.12)-u)*k
            # Stay on the corresponding cheek. Interpolating the left
            # neck across the entire portrait would draw the mouth again.
            u+=(min(242,164+25*ax)*smooth(ax/.86)-u)*smooth((1534-y)/16)
            px=center+(u if a>=0 else -u)
            vv=v+((.42+(1615-h)*.0021)*512-v)*k
            shade=1-.067*smooth((ax-.8)/.8)-.147*throat
            shade-=.136*exp(-((y-1520)/15)**2)*max(c,0)
            shade-=.086*exp(-((h-1604)/20)**2-((ax-1.43)/.33)**2)
            shade-=.152*exp(-((h-1612)/25)**2-((ax-1.553)/.231)**2)
            shade-=.076*exp(-((h-1591)/4.317)**2-((abs(x)-8.6)/4.27)**2)*max(c,0)
            shade-=.071*exp(-((h-1534)/19)**2-((ax-1.36)/.351)**2)
            shade-=.048*exp(-((ax-(.68+.0139*max(0,h-1460)))/.258)**2)*throat
            shade-=.135*smooth((1506-y)/31)
            angle=1530+16.9*ax+2.1*max(0,ax-.93)
            shade+=.069*exp(-((h-angle-10.5)/13.4)**2-((ax-1.07)/.62)**2)
            shade-=.113*exp(-((h-angle+9.2)/12.5)**2-((ax-.94)/.74)**2)
            if f in ELDERS:
                shade-=.071*exp(-((h-1507+6.1*c)/4.96)**2)*(.29+.71*max(c,0))
                shade-=.055*exp(-((h-1494+3.9*c)/4.2)**2)
            row.append(((x*.001,h*.001,z*.001),min(.982,max(.018,px/512)),vv/512,shade))
        rows.append(row)
    soften_cheeks(rows)
    def weight(p):return blend('spine','head',(p[1]-1.475)/.063)
    m.grid(tex,rows,weight,True)
    for s in (-1,1):ear(m,s,size,tex,man)
    from coiffure import hairline
    hairline(m)
    # Pin the wisps to the hair mass. Avoid bare skin on the top seam.
    if 'hair' in m.parts:
        hair=m.parts['hair'][0]
        for i,((x,y,z),uv,col,bones) in enumerate(hair):
            fade=smooth((y-1.62)/.073)
            k=1+(size-1)*(.72-.64*fade)
            hair[i]=((x*k,y,z),uv,col*(.95 if m.color!='ink' else 1.),bones)
    if f in BEARDS and not young:beard(m,f,rows[:4]+rows[4:16:2]+rows[16:])

def soften_cheeks(rows):
    # The closely spaced loops shaping the lips must not print through
    # on the masseter. Fair each lateral meridian by arc length so the
    # spacing and direction reversal below the chin introduce no crease.
    for j,(a,s,c) in enumerate(ANGLES):
        falloff=smooth((abs(a)-.196)/.406)
        if falloff==0:continue
        points=np.array([r[j][0] for r in rows[:61]])
        arc=np.r_[0,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))]
        radius=.009+.003*min(1,abs(a))
        weights=np.exp(-.5*((arc[:,None]-arc[None,:])/radius)**2)*np.gradient(arc)
        filtered=(weights@points)/weights.sum(axis=1)[:,None]
        for i,p in enumerate(points):
            q=falloff*smooth((p[1]-1.467)/.07)*smooth((1.627-p[1])/.04)
            if q==0:continue
            rows[i][j]=(tuple(p+q*(filtered[i]-p)),*rows[i][j][1:])

def ear(m,s,size,tex,man):
    # Use this face's own cheek tones for the helix and earlobe.
    key,_,(x0,y0,x1,y1)=tex
    tone=(key,np.array([.953,.902,.906]),(x0+.882*(x1-x0),y0+.312*(y1-y0),x0+.965*(x1-x0),y0+.61*(y1-y0)))
    base=.071*size
    magnitude=(1.067 if man else 1.)*(.931 if m.kid else 1.02)
    def place(u,v,q):
        return (s*(base+.001*(q-.228*u+.095*v)),1.612+.001*v*magnitude,.002+.001*(u-.162*v)*magnitude)
    rows=[]
    for r,q,k in [(.89,-10,.52),(1,-1,.69),(.982,6,.887),(.931,10,.97),(.827,12,1.043),(.763,11,.99),
                  (.685,7,.794),(.62,6,.772),(.54,9,.954),(.42,7,.804),(.32,4,.662),(.17,2,.616),(.001,1,.605)]:
        row=[]
        for a in np.linspace(-pi,pi,41):
            v=29.8*r*cos(a)
            u=(15.05+v*.132-1.6*exp(-((v+16)/7)**2))*r*sin(a)*s
            lobule=smooth((-v-9)/15)
            depth=q+(7.98-q)*lobule*.76*smooth((q+7)/14)+2.14*exp(-((u-2.25)/8.1)**2-((v+22)/7)**2)
            row.append((place(u,v,depth),.5+u/42,.5-v/65,k+(1-k)*lobule*.72))
        rows.append(row)
    m.grid(tone,rows,'head',True)
    def fold(nodes,col):
        m.tube((key,tone[1]*col,tone[2]),[(*place(u,v,q),r*.001) for u,v,q,r in nodes],'head',8,3,(s,0,0))
    fold([(12,5,6,1),(6,8,11,2.6),(-2,11,11.5,1.6),(-4,17,8,.4)],1.)
    fold([(3,-17,8,1),(-5,-9,9,2.6),(-5,4,10,2.4),(0,15,10,1.7),(3,18,8,.4)],.98)
    m.orb(tone,place(8,-5,8),(.0044,.0065,.0047),'head',12,7)
    # Close the lobe into the side of the jaw so the front silhouette
    # turns back into the cheek instead of ending in a suspended point.
    m.orb(tone,place(1,-19,1),(.0093,.0107,.0087),'head',16,9)
    if (m.role in ('merchant','noble') or m.id in ('alumna','cantor')) and not man:
        m.orb(m.gold,place(1,-26,8),(.0047,.0062,.0044),'head',12,6)
        m.orb(m.linen,place(1,-35,8),(.0041,.006,.0039),'head',10,6)

def beard(m,f,head):
    # Grow away from the actual skin vertices. The outline follows the chin,
    # not a separate generic head, so a wide jaw cannot pierce it.
    if f in (7,8,38,48) and m.id!='divan':return
    grey=f in (2,27,38)
    tone=tint('d9cbb4') if grey else tint('a76337' if f in (25,54) else '4c3025')
    depth=.023 if m.id in ('divan','prior') else .016 if f in (27,29,54) else .006
    mat=('hair',tone,(.045,.96,.81,.014))
    rng=np.random.default_rng(m.seed)
    # Align the strip from under the chin to an arched cheek line. Every
    # point is interpolated from two rows of the sculpt, including the ends.
    columns=[]
    for k,(a,s,c) in enumerate(ANGLES):
        if abs(a)>1.40:continue
        extent=min(1,abs(a)/1.4)
        top=21.5+11*extent**1.3+15*extent**4+1.05*sin(17*a)+.75*cos(24*a)
        bottom=8.6+extent**2*16+15*extent**6
        col=[]
        for j in range(16):
            t=j/15
            level=bottom+(top-bottom)*t
            u=int(level)
            p=np.array(head[u][k][0])*(1-level+u)+np.array(head[u+1][k][0])*(level-u)
            bump=sin(t*pi)**.62*(1-smooth((extent-.77)/.23))
            q=depth*(1-.7*extent)*bump
            lip=.00075+.002*max(0,1-abs(t-.53))
            p[0]+=(lip+.34*q)*s
            p[1]-=q*(1.06-.99*t)+bump*.0015*cos(a*25+t*2)
            p[2]+=(lip+.29*q+.0012*bump*sin(a*43+t*3))*c
            if j in (0,1,15) or abs(a)>=1.34:p-=np.array([s,0,c])*.0026
            col.append((p,(a+1.27)/2.54,t,.89+.12*cos(44*a+t*2)+.068*sin(26*a-t)))
        columns.append(col)
        if abs(a)<1.33:
            # Uneven short curls interrupt the outline at the cheeks.
            for dl in (-1,1):
                nodes=[]
                for j in (14,12,10,7,5,3):
                    x,y,z=col[j][0]
                    dx=.0017*dl
                    r=(.00024 if j in (14,3) else .00175+.00075*abs(a))
                    nodes.append((x+dx+.0012*s,y+.001*sin(j+a),z+.0009*c,r,r*.72))
                tone=tint('d6c4b0' if grey else 'a76e47' if f in (25,54) else '643e2d')
                m.tube(('hair',tone*rng.uniform(.85,1.15),(.17,.975,.231,.05)),nodes,'head',6,1,(s,.05,c),hair=True)
    m.grid(mat,list(zip(*columns)),'head')
