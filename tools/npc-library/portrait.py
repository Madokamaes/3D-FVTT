"""Continuous sculpted head with portrait UV landmarks and swept locks."""
from math import sin, cos, exp, pi, tau
import numpy as np
from identity import MEN, SCULPTS
from mesh import tint, curve, blend, smooth

WHITE=(0,0,1,1)
HAIR={'ink':'362b2c','umber':'58352a','chestnut':'803f25','honey':'b58551','ash':'a49b90','silver':'d2c8bb'}
def solid(color):
    return ('surface',tint(color) if isinstance(color,str) else color,WHITE)

def portrait(m):
    f=m.face%6
    young=m.kid
    shape=SCULPTS.get(m.face)
    man=m.face in MEN
    beard=m.face in (1,2,7,8,25,27,29,36,38,48,54)
    w=[1,.995,1.015,.945,.985,1.025][f]
    chin=[1,1.10,1.14,.86,.97,.87][f]
    skin=tint(['cf9071','bf8161','d09979','df9f83','d39879','e1a889'][f])
    if shape:
        skin=tint(shape.skin)
        w,chin=shape.width,shape.jaw
    elif m.face>=6:
        skin=tint(['ca8c68','bb7755','dd9d7d','ce8966','d29571','e6ae90'][f])
        w*=[1.02,.96,1,.97,1.03,.97][f]
        chin*=[1.05,.95,.97,.95,1.04,.99][f]
    m.skin=solid(skin)
    neck=(.05 if man else .043)*(1 if not shape else .45+.55*chin)
    m.lathe(solid(skin*.84),[(1.416,.084,.068),(1.484,neck*1.12,.062),(1.538,neck*.91,.047,-.008),
                            (1.592,neck*.94,.049,-.013)],lambda p:blend('spine','head',(p[1]-1.493)/.062),32,3)
    # y, x radius, front, back. Shorten lower face for children.
    scaffold=[(1.525,.004,.081,.076),(1.531,.022*chin,.098,.041),(1.544,.043*chin,.101,-.006),
              (1.562,.056*chin,.099,-.048),(1.595,.069*w,.1,-.080),(1.618,.076*w,.1,-.091),
              (1.639,.076*w,.094,-.097),(1.656,.078*w,.102,-.097),(1.688,.08,.099,-.1),
              (1.72,.071,.077,-.091),(1.746,.047,.046,-.064),(1.757,.002,-.006,-.011)]
    sheet=m.face//6+1
    tex=('portraits'+(str(sheet) if sheet>1 else ''),np.ones(3),((f%3)/3,(f//3)/2,(f%3+1)/3,(f//3+1)/2))
    rows=[]
    spacing,bridge,nose,cheek=(shape.spacing,shape.bridge,shape.nose,shape.cheek) if shape else (1,1,1,1)
    if shape:
        anchors=[496,465,shape.lips,shape.nostril,shape.eye,shape.eye-47,16,6]
    else:
        anchors=[497,465,345 if f!=3 else 356,266,163 if young else (155 if f==3 else 144),104,16,6]
    for y,r,F,B in curve(scaffold,6):
        row=[]
        for a in np.linspace(-pi,pi,81):
            x=r*sin(a)
            if shape:x*=1+.18*(cheek-1)*exp(-((y-1.589)/.025)**2)
            c=cos(a)
            z=(F+B)/2+(F-B)*.5*c
            def g(X,Y,U,V):
                return exp(-((abs(x)-X)/U)**2-((y-Y)/V)**2)
            if c>0:
                z+=c*(.010*g(.032*spacing,1.633,.017,.010)+.006*cheek*g(.04,1.614,.024,.015)
                     +(.018 if man else .015)*bridge*g(0,1.612,.009*nose,.032)
                     +(.018 if man else .013)*bridge*g(0,1.597,.012*nose,.009)
                     +.007*g(.011*nose,1.594,.006*nose,.006)+.004*g(0,1.568,.019,.006)
                     +.003*g(0,1.577,.016,.004)-.002*g(0,1.573,.015,.002))
                if shape:
                    z+=c*(.012*(cheek-1)*g(.042,1.59,.029,.021)
                         +.019*(chin-1)*g(0,1.543,.036,.016)
                         -.004*g(.032*spacing,1.628,.019,.007))
            if beard:
                z+=.007*max(0,c)*smooth((1.592-y)/.038)
            # Clamp the sides inside cheek pixels, avoid projecting a second face onto the back.
            v=np.interp(y,[1.524,1.533,1.572,1.595,1.634,1.650,1.68,1.76],
                        anchors)
            px=min(.348,abs(x)*5.47/(w*spacing))
            if c<.27:
                px=.348
            u=(shape.center/512 if shape else .504)+(-px if a<0 else px)
            if shape:
                # Sample the temple beyond the outer corner of the eye.
                # Spread unused cheek pixels around the side of the cranium.
                edge=smooth((.57-c)/.42)
                v+=(204+46*(1-c)-v)*edge
                u+=(.012 if a<0 else -.012)*edge
                if y>1.668 and c>.15:
                    v+=(max(5.,.4*(shape.eye-47)+9.6-710*(y-1.668))-v)*smooth((c-.15)/.44)
            else:
                v+=(246-v)*smooth((.61-c)/.41)*smooth((v-218)/75)
            height=y+(.013*smooth((1.634-y)/.1) if young else 0)
            if shape:
                height+=(y-1.634)*(shape.length-1)*smooth((1.657-y)/.061)
            row.append(((x,height,z),u,v/512,1-.17*smooth((.35-c)/.38)))
        rows.append(row)
    m.grid(tex,rows,'head',True)
    for s in (-1,1):
        # Rolled helix and recessed concha. Seat the ear at the temple width.
        ear=.073*w
        m.orb(solid(skin*.91),(s*ear,1.614,.011),(.012,.025,.014),'head')
        m.orb(solid(skin*.72),(s*(ear+.007),1.614,.016),(.0058,.014,.008),'head',12,8)
        m.tube(m.skin,[(s*(ear+.001),1.596,.022,.003),(s*(ear+.008),1.602,.017,.004),
                   (s*(ear+.013),1.628,.008,.004),(s*(ear+.01),1.637,.015,.004),
                   (s*(ear+.004),1.635,.023,.003),(s*ear,1.622,.022,.001)],'head',7,3)
        m.tube(solid(skin*.92),[(s*(ear+.006),1.603,.023,.001),(s*(ear+.012),1.616,.019,.002),
                    (s*(ear+.01),1.628,.017,.0004)],'head',6,2)
        if m.role in ('merchant','noble') and not man:
            m.orb(m.gold,(s*.084,1.588,.017),(.005,.008,.005),'head',10,6)
    locks(m)

def locks(m):
    rng=np.random.default_rng(m.seed)
    style=m.hair
    color=tint(HAIR[m.color])*1.26
    def fiber(c):return ('hair',c,(.025,.985,.26,.015))
    hood=m.role=='thief'
    hat=m.hat
    short=style in ('crop','sweep','waves','close','recede','curl')
    volume=.82 if hat or hood else 1.
    def cap(a,t,raise_=0):
        # Crown, temples, nape, all on the same shell.
        a=(a+pi)%tau-pi
        edge=1.632+.064*cos(a)-.014*sin(a)**2
        if style in ('recede','close','curl','tail'):
            edge+=.02*sin(a)**2+.011*cos(a)
            edge-=.021*exp(-((abs(a)-1.24)/.156)**2)
            edge+=.003*sin(8*a)+.002*sin(13*a)
            if style=='recede':edge+=.022*max(0,cos(a))**.65+.023*exp(-((abs(a)-.69)/.34)**2)
            if style=='close':edge+=.01*exp(-((abs(a)-.62)/.3)**2)
            if style=='tail':edge-=.014*cos(a)
        angle=np.arccos((edge-1.656)/.119)*t
        if style in ('close','recede'):raise_-=.0018
        return np.array([(.086+raise_)*sin(angle)*sin(a),1.656+(.114+raise_)*cos(angle),
                         -.003+(.109+raise_)*sin(angle)*cos(a)])
    rows=[]
    for t in np.linspace(1,0,18):
        rows.append([(cap(a,t),i/48,t,.7+.18*cos(19*a+t)) for i,a in enumerate(np.linspace(-pi,pi,49))])
    m.grid(fiber(color),rows,'head',True)
    def strand(path,normal,shade=1,res=3):
        m.tube(fiber(color*shade),path,'head',8,res,normal,hair=True)
    if m.headwear!='none':
        from wardrobe import headdress
        headdress(m)
        for s in (-1,1):
            strand([(s*.072,1.697,.051,.014),(s*.079,1.659,.039,.011),
                    (s*.077,1.617,.037,.001)],(s,0,0))
        return
    if style in ('recede','close','curl','tail') and not (hood or hat):
        # Comb locks along the hairline. Thin the crown on receding hair.
        for i in range(40):
            a=i*tau/40
            path=[]
            for k in range(7):
                t=k/6
                b=a+(.38 if style=='recede' else .2)*sin(t*pi)+.027*sin(3*a+t*4)
                tip=cap(b,.06+(.937+.015*sin(6*a))*t,.0025)
                if style=='tail':
                    # Sweep locks toward the nape, exposing forehead and ears.
                    tip=cap(b,1-t,.004)
                    tip[2]-=.012*t
                if style=='curl':tip+=.004*np.array([sin(14*t+i),cos(17*t+2*i),sin(i+16*t)])
                r=(.006 if style=='recede' else .008 if style=='close' else .011)*(.18+sin(t*pi)**.58)
                path.append((*tip,r,.53*r))
            strand(path,(sin(a),.05,cos(a)),rng.uniform(.82,1.19),2)
        for s in (-1,1):
            for k in range(4):
                x=.075+.001*k
                strand([(s*.068,1.692,.049,.009),(s*x,1.662,.045-.004*k,.008),
                       (s*(x+.002),1.639,.042-.003*k,.005),
                       (s*(x-.001),1.616+.004*k,.046-.004*k,.0003)],(s,.1,.25))
        if style=='recede':
            for i in range(13):
                x=(i-6)*.008
                strand([(x-.029,1.728-abs(x)*.6,.064,.002),(x-.016,1.756-abs(x)*.4,.061,.008),
                        (x+.023,1.764-abs(x)*.42,.023,.008),(x+.037,1.724-abs(x)*.4,-.062,.0002)],
                       (0,1,.3),rng.uniform(.84,1.1))
        if style=='curl':
            for j,n in enumerate((7,14,19,23,27)):
                for i in range(n):
                    a=(i+.36*j)*tau/n
                    p=cap(a,.16+j*.192,.003)
                    r=rng.uniform(.011,.017)
                    m.orb(fiber(color*rng.uniform(.73,1.26)),p,(r,r*.92,r),'head',9,5)
        if style=='tail':
            m.orb(fiber(color),(0,1.677,-.106),(.038,.033,.032),'head')
            m.lathe(m.leather,[(1.653,.029,.032,-.128),(1.687,.03,.032,-.126)],'head',24)
            for i in range(13):
                a=tau*i/13
                s=sin(a)
                strand([(.017*s,1.687,-.123,.012),(.031*s,1.672,-.155,.016),
                        (.038*s,1.616,-.177+.021*cos(a),.019),(.031*s,1.531,-.174+.026*cos(a),.016),
                        (.021*s+.018,1.468,-.179+.024*cos(a),.012),
                        (.022*s+.026,1.422+rng.uniform(-.035,.02),-.192,.0003)],
                        (s,.12,cos(a)),rng.uniform(.8,1.13))
        return
    for layer in range(0 if hood else (1 if hat else 2)):
        for i in range(26):
            a=tau*(i+.46*layer+rng.uniform(-.34,.34))/26
            lateral=sin(a)
            fore=cos(a)
            turn=(.85 if style=='sweep' else .61)*(-1 if lateral<-.2 else 1)
            if style=='sweep': turn=.58
            wide=rng.uniform(.011,.019)
            end=1+rng.uniform(-.05,.14)
            path=[]
            for k,(t,r,off) in enumerate([(.10,.32,0),(.41,.84,.003),(.68,1,.005),(.87,.90,.004),(end,.5,0),(end+.05,0,-.001)]):
                b=a-turn*(1-t)+.085*sin(5*t+i)
                if not short:
                    b=a+.14*sin(pi*t)*lateral
                p=cap(b,t,.001+volume*(off+.004*layer))
                if k in (2,3,4,5) and layer and short:
                    p+=np.array((sin(b),.6,cos(b)))*rng.uniform(.001,.011)
                    if k==5:p[0]+=.012*sin(i)
                if k==0:p[1]-=.015
                if k>3:
                    p[1]-=(k-3)*(.012 if short else .017)*max(0,-fore)
                    if fore>.4 and not short: p[1]+=.018*(k-3)
                path.append((*p,max(.00035,wide*r),max(.0003,.0085*r)))
            strand(path,(sin(a),.26,cos(a)),rng.uniform(.82,1.25),2)
    for s in (-1,1):
        for k in range(5):
            d=.004*k
            length=.038 if style in ('bob','waves') else .013
            strand([(s*.066,1.729,.048-d,.011),(s*(.078+d*.4),1.685,.047-d,.016),
                    (s*(.079+d*.45),1.651,.049-d,.012),(s*.077,1.622-length*k/4,.05-d,.0004)],
                    (s,0,.45),1+.06*k)
            if style=='bob':
                strand([(s*.066,1.712,.03-d,.02),(s*.088,1.631,.033-d*3,.022),
                        (s*(.09+d*.6),1.569,.032-d*4,.02),(s*(.081+d),1.524+.008*k,.058-d*5,.001)],(s,0,.4),.94+.06*k)
        if not hat and style in ('bun','braid','bob'):
            for k in range(5):
                strand([(s*.011,1.734,.057,.004),(s*.043,1.716+.006*k,.093,.016),
                        (s*.078,1.675+.008*k,.063,.014),(s*.093,1.659+.007*k,-.009,.012),
                        (s*.038,1.639,-.103,.0004)],(s,.15,1),.98+.054*k)
    if short and not hat and not hood:
        for i in range(14):
            u=(i-6.5)/7
            x=.075*u
            end=1.647+.023*abs(u)+rng.uniform(-.013,.014)
            dx=.021 if style=='sweep' else (.024 if u>-.27 else -.024)
            if style=='crop':end+=.021
            if style=='sweep':end+=.024
            z=.116-.043*u*u
            strand([(x*.56-dx,1.734,.034,.004),(x*.79-dx,1.742+rng.uniform(-.012,.018),z-.016,.015),
                    (x-dx*.73,1.704,z+rng.uniform(.002,.017),.012),(x,1.68,z+.009,.007),
                    (x+dx*.68,end,z-.008,.0002)],(u,.24,1),rng.uniform(.86,1.34))
    if style in ('bun','braid'):
        m.orb(solid(color),(0,1.672,-.114),(.066,.061,.06),'head')
        for j in range(11):
            a=tau*j/11
            strand([(0,1.67,-.11,.012),(.064*sin(a),1.672+.053*cos(a),-.116,.021),
                    (.045*sin(a+.66),1.672+.045*cos(a+.66),-.155,.016),(.011*sin(a+1),1.67+.015*cos(a+1),-.176,.002)],(0,0,-1),1+.12*cos(j))
        if style=='braid':
            for j in range(7):
                s=(-1)**j
                m.orb(solid(color*(1.08-.09*s)),(.012*s,1.621-j*.028,-.138),(.025-j*.001,.034,.021),'head',12,8)
            m.orb(m.gold,(0,1.45,-.138),(.022,.009,.02),'head',12,6)
    if hood:
        for k in range(-4,5):
            x=k*.013
            strand([(x-.012,1.702,.07,.005),(x,1.68,.104-x*x*4,.012),(x+.017,1.653+.009*sin(k*2.1),.096-x*x*4,.00018)],(0,0,1))
    if hat:
        # Pull only the locks under the cap, leaving the temples and ears intact.
        vertices=m.parts['hair'][0]
        for i,((x,y,z),uv,col,weights) in enumerate(vertices):
            scale=1-.22*smooth((y-1.645)/.047)
            vertices[i]=((x*scale,y,z*scale),uv,col,weights)
        m.lathe(m.main,[(1.667,.097,.119),(1.689,.108,.13),(1.73,.119,.132,-.009,.01),
                        (1.77,.117,.13,-.016,.019),(1.785,.081,.082,-.02,.03),(1.79,.002,.003,-.021,.03)],
                'head',40,3,.053)
        m.lathe(m.trim,[(1.666,.106,.129),(1.695,.117,.141)],'head',48,2,repeat=2)
        m.orb(m.gold,(.07,1.688,.099),(.014,.014,.008),'head')
