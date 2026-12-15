"""Profession-specific patterns for the Constantinople casting room."""
from math import pi, tau, cos, sin, exp, sqrt
import numpy as np
from mesh import smooth, curve, torso, skirt, tint, blend
from townsfolk import band, fabric
from portrait import solid

def brocade(i):
    return ('brocade'+str(i),np.ones(3),(0,0,1,1))
def prepare(m):
    if m.id=='novice':m.headwear='none' # The academic flat cap is fitted with the gown.
    if m.id in ('rector','astronomer'):m.main=fabric('203856' if m.id=='rector' else '2c4e70','damask')
    if m.id in ('divan','legate','herald'):m.main=brocade(1)
    if m.id in ('interpreter','salon'):m.main=brocade(2)
    if m.id in ('pilot','scholar','clockmaker','assessor'):m.hair='close'
def dress(m):
    id=m.id
    # Line the same base patterns with the town's guild colours and attach
    # fittings to the correct moving limb rather than to the scene.
    if id in ('pupil','scholar','alumna','novice','junior','reader'):
        gown=m.main
        if id in ('novice','pupil','junior','alumna'):
            cape(m,fabric('235272' if id!='alumna' else '21595b','wool'),band(4),.32)
        if id in ('scholar','reader'):doublet(m,id=='reader')
        if id in ('scholar','novice'):flatcap(m,0)
        badge(m,-.145 if id in ('novice','pupil','junior','alumna') else -.108,1.402,.159,'star',.029)
        if id in ('pupil','alumna','junior'):case(m)
        if id in ('pupil','novice','reader','scholar'):satchel(m)
        if id=='alumna':dial(m,-.095,.947,.188,.056)
    elif id in ('rector','astronomer','astrologer','lecturer'):
        cape(m,brocade(0 if id!='astrologer' else 3),band(4),.51 if id=='rector' else .414)
        collar(m,band(4),.034)
        collar_chain(m,'star')
        if id=='rector':
            m.lathe(band(4),[(1.683,.108,.127),(1.706,.109,.129)],'head',64,2,repeat=3)
            pin(m,0,1.719,.118,.027,'173d57','head')
            for s,v in ((1,'.L'),(-1,'.R')):
                m.orb(m.gold,(s*.267,.844,.107),(.012,.009,.014),'hand'+v,12,6)
        else:dial(m,.104,1.042,.181,.078)
    elif id in ('deacon','diocese','prior','abbess'):
        cape(m,brocade(3 if id in ('diocese','prior') else 4),band(5),.34)
        collar(m,band(5),.049)
        collar_chain(m,'cross')
        if id=='diocese':
            for y in (1.665,1.78):
                m.lathe(band(5),[(y,.106,.124),(y+.024,.109,.127)],'head',56,2,repeat=3)
            badge(m,0,1.738,.123,'cross',.034,'head')
    elif id in ('legate','assessor','pilgrim','herald','cantor'):
        if id in ('legate','assessor','herald'):mantle(m)
        if id=='cantor':collar(m,band(5),.033)
        if id=='assessor':
            satchel(m,True)
            balances(m)
        elif id in ('legate','herald'):case(m,True)
        else:badge(m,.104,1.395,.122,'cross',.023)
    elif id in ('pilot','clockmaker','binder','tinker'):
        flatcap(m,1 if id=='pilot' else 7)
        if id in ('pilot','tinker'):doublet(m)
        if id in ('pilot','clockmaker'):dial(m,-.09,.953,.189,.064)
        if id=='pilot':case(m)
        elif id=='binder':satchel(m)
        else:kit(m)
    elif id in ('mosaicist','goldsmith','dyer','plumber','carver-workshop','weaver-workshop','apprentice-yelek','potter-workshop'):
        apron(m)
        kit(m)
    elif id in ('divan','salon','patron-court','interpreter','mariner','envoy','scribe-court'):
        if id in ('divan','salon','envoy','mariner','interpreter'):
            i={'divan':1,'salon':2,'envoy':3,'mariner':5}.get(id,2)
            cape(m,brocade(i),band(4),.57 if id=='divan' else .38)
            collar_chain(m,'sun')
            if id in ('divan','salon'):coronet(m)
        else:badge(m,-.102,1.403,.111,'sun',.029)
    elif id in ('keeper','court-reader'):
        if id=='keeper':
            m.lathe(fabric('8e6548','wool'),[(1.678,.098,.123),(1.724,.098,.12),(1.81,.096,.105),
                (1.926,.074,.088),(1.951,.049,.061),(1.955,.003,.004)],'head',48,3,.012)
            m.lathe(band(4),[(1.676,.101,.125),(1.699,.102,.125)],'head',48,2,repeat=3)
        mantle(m,True)
    elif id in ('lockmaster','customs','notary-kaftan','clerk-caravan'):
        satchel(m,True)
        dial(m,.108,.971,.174,.051)
    elif id in ('lampman','believer'):
        cape(m,m.drape,band(7),.32)
        lantern(m)
    elif id in ('cartographer','bookseller'):
        satchel(m)
        case(m)
    elif id in ('physician','herbalist-entari','clothier','linenkeeper','midwife-entari','tailor','healer'):
        apron(m)
        if id in ('physician','herbalist-entari','healer'):kit(m)
    elif m.soldier:badge(m,-.105,1.377,.144,'sun',.019)
    elif m.rich:badge(m,-.078,1.357,.157,'plain',.017)

def pin(m,x,y,z,r,color,bone=torso):
    m.orb(m.gold,(x,y,z),(r,r,.34*r),bone,16,6)
    m.orb(solid(color),(x,y,z+.26*r),(.73*r,.73*r,.24*r),bone,14,6)

def badge(m,x,y,z,kind,r,bone=torso):
    start={key:len(v) for key,(v,_,_) in m.parts.items()}
    color={'star':'252b41','plain':'514173'}.get(kind,'5b2232')
    pin(m,x,y,z,r,color,bone)
    count=4 if kind=='cross' else 8
    for j in range(0 if kind=='plain' else count):
        a=tau*j/count
        u,v=r*cos(a),r*sin(a)
        k=.92 if kind=='cross' or not j%2 else .63
        m.tube(m.gold,[(x,y,z+.48*r,.14*r),(x+u*k,y+v*k,z+.263*r,.086*r if kind=='cross' else .03*r)],bone,6,1)
    if kind not in ('cross','plain'):m.orb(m.linen,(x,y,z+.578*r),(.17*r,.17*r,.135*r),bone,10,6)
    if bone==torso and y>1.32:
        fasten(m,start,x,y,z,r)

def fasten(m,start,x,y,z,r):
    # Fit the brooch to the actual folds underneath, without flattening
    # the metalwork. Sample the visible cloth across its whole footprint.
    pieces=[]
    for key,(v,f,_) in m.parts.items():
        if key not in ('garments','bands','drapery','armour','silks') and not key.startswith('brocade'):continue
        tri=np.array([p for p,*_ in v])[f]
        lo,hi=tri.min(1),tri.max(1)
        take=(lo[:,0]<x+r)&(hi[:,0]>x-r)&(lo[:,1]<y+r)&(hi[:,1]>y-r)&(hi[:,2]>0)
        # The pale stone in the centre can share the cloth material.
        take&=np.max(f,axis=1)<start.get(key,0)
        take&=np.min(f,axis=1)>=m.garment_start.get(key,0)
        pieces.extend(tri[take])
    if not pieces:return
    a,b,c=np.array(pieces).transpose(1,0,2)
    u,v=b-a,c-a
    den=u[:,0]*v[:,1]-u[:,1]*v[:,0]
    den[abs(den)<1e-10]=np.nan
    points=[]
    for t in (.39,.82):
        for phi in np.arange(12)*(pi/6):
            dx,dy=r*t*cos(phi),r*t*sin(phi)
            i=((x+dx-a[:,0])*v[:,1]-(y+dy-a[:,1])*v[:,0])/den
            j=(u[:,0]*(y+dy-a[:,1])-u[:,1]*(x+dx-a[:,0]))/den
            hits=(i>=0)&(j>=0)&(i+j<=1)
            if hits.any():points.append((dx,dy,(a[:,2]+i*u[:,2]+j*v[:,2])[hits].max()))
    if len(points)<6:return
    q=np.array(points)
    sx,sy,_=np.linalg.lstsq(np.column_stack([q[:,:2],np.ones(len(q))]),q[:,2],rcond=None)[0]
    sx,sy=np.clip([sx,sy],-.95,.95)
    z0=np.quantile(q[:,2]-sx*q[:,0]-sy*q[:,1],.71)+.001
    right=np.array([1.,0.,sx])/np.hypot(1,sx)
    front=np.array([-sx,-sy,1])/sqrt(1+sx*sx+sy*sy)
    rot=np.column_stack([right,np.cross(front,right),front])
    for key,(vs,_,_) in m.parts.items():
        for k in range(start.get(key,0),len(vs)):
            p,uv,c,b=vs[k]
            vs[k]=(rot@(np.asarray(p)-[x,y,z])+[x,y,z0],uv,c,b)

def collar_chain(m,kind):
    for s in (-1,1):
        points=[(s*.091,1.473,.109),(s*.12,1.449,.137),(s*.111,1.388,.175),
                (s*.079,1.332,.171),(0,1.288,.19)]
        m.tube(m.gold,[(*p,.003) for p in points],torso,7,4)
        for p in curve(points,4)[1:-1]:
            m.orb(m.gold,p,(.0063,.0063,.0047),torso,8,5)
    badge(m,0,1.266,.191,kind,.037)
    if kind=='cross':
        m.tube(m.gold,[(0,1.272,.206,.008),(0,1.176,.201,.007)],torso,8,1)
        m.tube(m.gold,[(-.031,1.236,.206,.007),(.031,1.236,.206,.007)],torso,8,1)
        m.orb(solid('992e44'),(0,1.236,.212),(.007,.007,.004),torso,10,6)

def collar(m,mat,h):
    def fit(p,a,t):
        return (p[0],p[1]-.02*max(0,cos(a))**4+.004*sin(a*3+t),p[2]),.93+.06*sin(6*t)
    if m.common:
        # A stand collar is taller at the nape. Bind the top seam, then
        # turn the lining back under the base of the neck. A horizontal
        # disk here used to leave a conspicuous gap in a raised camera.
        height=1.469+min(.047,h)
        short=m.id in ('cantor','pilgrim')
        def rolled(p,a,t):
            x,y,z=p
            front=max(0,cos(a))
            dip=(.016*front**2+.011*front**9)*(.39 if short else 1)
            return (x,y-(dip-.004*sin(a*3+.9)+.002*sin(a*6))*smooth(t*2),
                    z-.008*smooth(t*1.7)),.96+.056*sin(a*8+t)-.32*smooth((t-.74)*5)
        base=[(1.451,.096,.074),(1.468,.089,.077)] if short else [(1.451,.105,.111),(1.453+h*.58,.094,.098)]
        m.lathe(mat,[*base,
            (height-.002,.074,.081),(height,.071,.076),(height-.003,.061,.066),
            (height-.017,.035,.039)],'spine',48,3,.012,modify=rolled,repeat=3)
        m.lathe(m.gold,[(height-.005,.077,.086),(height-.0007,.076,.083),(height,.072,.079)],
                'spine',48,1,modify=lambda p,a,t:rolled(p,a,.53+.07*t))
        return
    m.lathe(mat,[(1.46,.109,.115),(1.465+h*.4,.107,.111),(1.47+h,.084,.087),
                 (1.471+h,.066,.071)],'spine',52,3,.015,modify=fit,repeat=3)
    m.lathe(m.gold,[(1.47+h,.087,.089),(1.475+h,.085,.086)],'spine',52,1,modify=fit)

def overcoat(a,y,ripple=0,extra=0):
    # Shoulder envelope measured on the dressed rig. A superellipse gives
    # the armhole enough room without a hard corner at the deltoid.
    levels=(.78,1.09,1.21,1.33,1.385,1.415,1.438,1.454,1.467,1.482,1.501)
    width=(.319,.328,.336,.316,.291,.274,.255,.237,.211,.15,.098)
    depth=(.23,.202,.189,.179,.165,.152,.142,.128,.119,.112,.094)
    w=np.interp(y,levels,width)+ripple+extra
    d=np.interp(y,levels,depth)+ripple+extra
    return (w*sin(a)*(1+.162*cos(a)**2),y,d*cos(a)*(1+.209*sin(a)**2))

def shoulder(p):
    x,y,z=p
    influence=smooth((abs(x)-.152)/.109)*smooth((1.49-y)/.082)
    return blend('spine','arm.L' if x>0 else 'arm.R',influence*.91)

def mantle(m,plain=False):
    # A Roman shoulder clasp gathers the left side of the drape. The
    # opposite side passes under one arm and tapers well above the belt.
    material=m.linen if plain else fabric('822939' if m.id!='herald' else '28556a','wool')
    rows=[]
    for t in [*np.linspace(0,.875,15),.912,.946,.967,.986,1]:
        row=[]
        for j in range(73):
            a=tau*(j/72-.5)
            dx=sin(a)
            ridge=.01*sin(21*t+sin(a*3))*(1-t)**.62+.005*cos(a*10+4*t)
            y=1.498-(1-t)*(.31-.162*dx+.1*max(0,-cos(a)))
            x,y,z=overcoat(a,y,ridge)
            k=smooth((t-.89)/.11)
            front=max(0,cos(a+.12))
            # The fold rides on the shoulder clasp, scoops at the throat
            # and crests at the back. Let the other shoulder hang lower.
            x=x*(1-k)+.073*dx*k
            z=z*(1-k)+(.078*cos(a)-.007+.01*front)*k
            y+=k*(.002+.005*dx-.017*front**4+.002*sin(3*a+t))
            row.append(((x,y,z),j/36 if j<36 else 2-j/36,1-t,.93+.15*sin(21*t+sin(a*3))))
        rows.append(row)
    rim=rows[-1]
    for j,(u,drop,tone) in enumerate([(.07,.004,1.05),(.2,.005,1.),(.38,.003,.93),(.82,-.006,.79),(1,-.021,.61)]):
        row=[]
        for i,((x,y,z),v,_,_) in enumerate(rim):
            a=tau*(i/72-.5)
            p=(x*(1-u)+.035*sin(a)*u,y+drop,z*(1-u)+(.036*cos(a)-.011)*u)
            row.append((p,v,(j+1)*.051,tone))
        rows.append(row)
    m.grid(material,rows[1:],shoulder,True)
    m.grid(band(4 if not plain else 6),[[(p,u,j,c) for p,u,_,c in row] for j,row in enumerate(rows[:2])],shoulder,True)
    for j in (0,1,-5):m.tube(m.gold if not plain else m.drape,[(*p,.0025) for p,*_ in rows[j]],shoulder,6,1)
    badge(m,.143,1.41,.158,'sun',.035)

def cape(m,material,trim,drop):
    # Curved capelet with open fronts. The hem and its rolled edges share
    # the actual seam vertices. Weight the outer corners partly to the arms.
    rows=[]
    weight=shoulder
    for t in np.linspace(0,1,25):
        row=[]
        gap=.065+.48*(1-t)**1.65
        for i in range(81):
            a=gap+(tau-2*gap)*i/80
            f=max(0,cos(a))
            delta=sin(17*a+3*t)*.6+.39*sin(9*a-2*t)
            d=.014*(1-t)**.7*delta
            y=1.501-drop*(1-t)**1.48*(.94-.46*f+.34*max(0,-cos(a)))+.004*sin(a*5)*(1-t)
            y-=.014*(t**3)*f
            p=overcoat(a,y,d,.009 if m.role=='priest' else 0)
            if m.common:
                # Fold under the bound edge at the base of the neck.
                k=smooth((t-.80)*5)
                p=(p[0]*(1-k)+.071*sin(a)*k,
                   y+k*(.004*sin(3*a-.8)-.015*f**6+.004),
                   p[2]*(1-k)+(.079*cos(a)-.007)*k)
            row.append((p,1-abs((i/20)%2-1),1-t,.94+.185*delta*(1-t)))
        rows.append(row)
    m.grid(material,[r[2:-2] for r in rows[1:]],weight)  # lined outer shell
    m.grid(trim,[[(p,u,j,b) for p,u,_,b in row] for j,row in enumerate(rows[:2])],weight)
    for side in (0,78):
        m.grid(trim,[[(p,1-v,i/2,b) for i,(p,_,v,b) in enumerate(r[side:side+3])] for r in rows[1:]],weight)
        for k in (side,side+2):
            m.tube(m.gold,[(*r[k][0],.0032) for r in rows],weight,7,1)
    for j in (0,1,-1):
        m.tube(m.gold,[(*e[0],.0032) for e in rows[j]],weight,7,1)
    # Turn the neckline inward over the undercoat. The top piping and
    # the neck binding share an edge even at an oblique camera angle.
    facing=[]
    for t in [0,.38,.78,1]:
        row=[]
        for i,(p,u,v,k) in enumerate(rows[-1]):
            a=.065+(tau-.13)*i/80
            x,y,z=p
            f=max(0,cos(a))
            if m.common:
                q=(x*(1-t)+.033*sin(a)*t,y-.016*t+.007*sin(t*pi),z*(1-t)+(.034*cos(a)-.011)*t)
            else:
                q=(x*(1-t)+.049*sin(a)*t,
                   y*(1-t)+(1.488-.019*f**3)*t+.0032*sin(t*pi),
                   z*(1-t)+.054*cos(a)*t)
            row.append((q,u,t,.86-.23*t))
        facing.append(row)
    m.grid(material,facing,weight)
    if m.common:
        # Take the facing far enough down both edges to overlap the tunic.
        # A shallow notch behind the clasp exposed bare neck below it.
        bib=[]
        placket=rows[-11:]
        for j,r in enumerate(placket):
            a,b=[np.array(r[k][0]) for k in (0,-1)]
            t=j/(len(placket)-1)
            dip=(1-t)**2
            bib.append([((1-u)*a+u*b+[0,-.029*dip,.003*sin(pi*u)],
                         u,t,.99-.085*dip) for u in np.linspace(0,1,9)])
        m.grid(material,bib,weight)
        m.tube(m.gold,[(*v[0],.0023) for v in bib[0]],weight,6,1)
        x,y,z=bib[-6][4][0]
        pin(m,0,y-.003,z+.008,.012,'574532')
    for i in range(7,76,6):
        x,y,z=rows[0][i][0]
        m.orb(m.gold,(x,y-.006,z),(.006,.009,.006),weight,8,5)

def roman(m):
    # Broad clavus bands and an unbroken linen tunic. Split seams at the
    # neckline and thigh instead of painting two stripes onto a kaftan.
    from wardrobe import sash
    m.long=True
    m.waist=.145
    m.soldier=False
    m.braced=False
    m.legs()
    base=fabric({'legate':'f8e9cb','assessor':'e9d7ad','herald':'c78c4a','cantor':'613142'}.get(m.id,'c7a478'))
    m.sleeve=base
    m.edge=band(4 if m.id!='cantor' else 5)
    trim=brocade(6 if m.id in ('legate','assessor') else 3)
    hem=.388 if m.id=='assessor' else .198
    sections=curve([(hem,.288,.242),(.71,.252,.214),(.94,.198,.166),
        (1.04,.162,.134),(1.126,.172,.14),(1.263,.187,.128),
        (1.363,.197,.123),(1.435,.215,.103),(1.469,.136,.093),(1.479,.074,.068)],4)
    rows=[]
    def bone(p):return skirt(p) if p[1]<1 else torso(p)
    for j,(y,w,d) in enumerate(sections):
        row=[]
        for i in range(81):
            a=(i/80-.5)*tau
            nudge=.63*sin(13*a+2*y)+.44*cos(19*a-4*y)
            r=1+(.04+.032*smooth((1.03-y)/.56))*nudge
            p=(w*r*sin(a),y+.014*sin(a*5)*smooth((.77-y)/.5),d*r*cos(a))
            row.append((p,1-abs((i/20)%2-1),1-abs(((y-hem)*1.53)%2-1),.946+.15*nudge))
        rows.append(row)
    for start,end in ((0,5),(5,8),(8,32),(32,35),(35,45),(45,48),(48,72),(72,75),(75,80)):
        if end-start==3:
            piece=[[(p,i/3,1-abs((p[1]*3.4)%2-1),b) for i,(p,_,_,b) in enumerate(r[start:end+1])] for r in rows[1:]]
            m.grid(trim,piece,bone)
            for index in (start,end):m.tube(m.gold,[(*r[index][0],.0028) for r in rows],bone,6,1)
        else:m.grid(base,[r[start:end+1] for r in rows[1:]],bone)
    m.grid(m.edge,[[(p,u,j,b) for p,u,_,b in r] for j,r in enumerate(rows[:2])],bone,True)
    m.tube(m.gold,[(*p,.0044) for p,*_ in rows[0]],skirt,7,1)
    if m.id=='pilgrim':collar(m,band(4),.024)
    sash(m,True)
    m.arms()

def flatcap(m,i):
    cloth=fabric('372f41' if i!=1 else '273a52','wool')
    def fit(p,a,t):
        return (p[0]+.028*t,p[1]+.019*sin(a)*t-.012*cos(a),p[2]-.014*t),.9+.082*cos(11*a+t)
    m.lathe(cloth,[(1.67,.094,.115),(1.699,.106,.123),(1.708,.147,.166),
        (1.72,.148,.168),(1.755,.124,.139),(1.794,.065,.081),(1.803,.002,.002)],
        'head',56,4,.029,modify=fit)
    m.lathe(band(4 if i==1 else 1),[(1.675,.098,.12),(1.697,.109,.131)],'head',56,2,
            modify=lambda p,a,t:fit(p,a,t*.172),repeat=2)
    badge(m,-.065,1.674,.097,'sun',.018,'head')
    if i==1:
        m.tube(m.gold,[(-.102,1.684,.062,.002),(-.156,1.805,.022,.003),(-.17,1.863,-.02,.001)],'head',7,4)
        m.ribbon(m.linen,[(-.101,1.687,.059,.002),(-.135,1.779,.041,.023),(-.161,1.85,-.007,.013),
            (-.17,1.863,-.021,.001)],'head',6,6,.005)

def doublet(m,reader=False):
    # Slashed puff sleeves with six raised ribbons over a light lining.
    lining=fabric('e9d3ae','linen')
    jacket=fabric('203e56' if m.id=='pilot' else '773242' if m.id=='scholar' else '295858','wool')
    for s,bone in ((1,'arm.L'),(-1,'arm.R')):
        pattern=[(1.232,.071,.08,-.018,s*.22),(1.276,.081,.086,-.01,s*.217),
                 (1.338,.088,.105,-.006,s*.21),(1.411,.083,.091,0,s*.198),
                 (1.453,.063,.067,0,s*.168),(1.469,.019,.021,0,s*.134)]
        m.lathe(lining,pattern,bone,40,3,.029)
        for j in range(10):
            line=[]
            for i,(y,w,d,z,x) in enumerate(pattern):
                a=tau*j/10+.22*sin(pi*i/5)
                line.append((x+(w+.004)*sin(a),y,z+(d+.004)*cos(a),.022 if i<4 else .014,.005))
            m.tube(jacket,line,bone,8,3,(sin(a),0,cos(a)))
        m.lathe(band(4),[(1.218,.078,.089,-.018,s*.223),(1.247,.081,.092,-.016,s*.219)],bone,40,2,repeat=2)
    if not reader:
        m.lathe(jacket,[(1.098,.17,.148),(1.15,.177,.134),(1.265,.19,.14),
             (1.357,.198,.144),(1.404,.201,.132),(1.46,.155,.099),(1.485,.082,.072)],
             torso,52,4,.029,repeat=2)
        m.ribbon(band(4),[(0,1.095,.155,.026),(0,1.262,.15,.023),(0,1.365,.154,.023),
                  (0,1.417,.137,.026),(0,1.484,.08,.027)],torso,6,7,.004)
        for i in range(8):
            y=1.133+.04*i
            z=.159-.024*smooth((y-1.355)/.062)
            m.orb(m.gold,(0,y,z),(.008,.008,.006),torso,10,6)
    collar(m,band(7),.052)

def coronet(m):
    king=m.id=='divan'
    if king:
        for s in (-1,1):
            m.tube(m.gold,[(0,1.727,.147,.003),(s*.076,1.744,.121,.003),
                    (s*.099,1.78,.079,.002)],'head',7,4)
        pin(m,0,1.732,.143,.03,'157467','head')
        for j in (-1,0,1):
            m.ribbon(m.linen,[(0,1.743,.139,.004),(.022*j,1.831,.103,.023),
                (.037*j,1.924-.029*abs(j),.038,.012),(.049*j,1.943-.024*abs(j),.009,.001)],'head',6,5,.006)
    else:
        m.lathe(band(4),[(1.668,.093,.119),(1.7,.095,.118)],'head',48,2,repeat=2)
        for j in range(13):
            a=(j-6)*.234
            x,z=.096*sin(a),.122*cos(a)
            y=1.676+.018*abs(a)
            pin(m,x,y,z,.009 if j!=6 else .015,'276b68','head')
            m.orb(m.linen,(x,y-.012,z+.001),(.004,.007,.004),'head',10,5)

def box(m,mat,x,y,z,w,h,d,bone=torso):
    # A bound rectangular block with small bevels, used for the codex and
    # artisan tools. All faces have their own UV direction.
    ring=[(-.89,-1),(.89,-1),(1,-.79),(1,.79),(.89,1),(-.89,1),(-1,.79),(-1,-.79),(-.89,-1)]
    rows=[]
    for t,r in ((-.5,.001),(-.498,.95),(-.45,1),(.45,1),(.498,.95),(.5,.001)):
        rows.append([((x+u*w*r/2,y+t*h,z+v*d*r/2),i/8,t+.5,.88+.12*r) for i,(u,v) in enumerate(reversed(ring))])
    m.grid(mat,rows,bone,True)

def case(m,imperial=False):
    def at(t,r):return (.112-.249*t,.855+.738*t,-.207+.029*t,r)
    m.tube(m.leather if not imperial else brocade(6),[at(0,.036),at(1,.036)],'spine',24,1)
    for k in (0,.123,.711,.949):
        m.tube(m.gold,[at(k,.038),at(k+.032,.039)],'spine',20,1)
    m.tube(m.linen,[at(.98,.029),at(1.044,.029),at(1.046,.019)],'spine',20,1)
    m.tube(m.gold,[at(0,.036),at(-.012,.032),at(-.013,.001)],'spine',20,1)
    for u in (.131,.693):
        x,y,z,_=at(u,.04)
        m.tube(m.dark,[(x-.05,y,z-.006,.014),(x-.027,y,z+.074,.016),
                (x+.013,y,z+.092,.022)],'spine',8,3)

def travel_belt(m):
    """A continuous leather sling fitted over the scarf and the sleeve."""
    m.accessories(strap=False)
    sling(m,m.belt)
    # The rolled seam of the woven scarf hugs the base of the throat.
    cloth=fabric('803128' if m.seed%2 else '244755','wool')
    def curl(p,a,t):
        return (p[0],p[1]+.011*sin(3*a+4)-.015*max(0,cos(a-.24)),p[2]),.89-.31*t
    m.lathe(cloth,[(1.508,.082,.078),(1.516,.072,.07,-.004),(1.513,.055,.055,-.01),
         (1.493,.035,.035,-.011)],'spine',48,2,.027,modify=curl)

def sling(m,mat,apron=False):
    # Parameterise the diagonal band on the dressed torso, tracing from
    # the bag, around the shoulder, to the back of the belt. A maximum
    # radius through a triangle keeps it outside the scarf or cloak.
    pieces=[]
    for key,(verts,faces,_) in m.parts.items():
        if key not in ('drapery','garments','silks','bands','armour') and not key.startswith('brocade'):continue
        tri=np.array([p for p,*_ in verts])[faces]
        close=(tri[:,:,1].max(1)>.962)&(tri[:,:,1].min(1)<1.546)&(abs(tri[:,:,0]).min(1)<.224)
        # A long kerchief hangs over the back and moves with the head.
        # Do not wrap the straps around it or tug the collar during a nod.
        close&=np.min(faces,axis=1)>=m.garment_start.get(key,0)
        pieces.extend(tri[close])
    x,y,z=np.asarray(pieces).transpose(2,0,1)
    rad=np.hypot(y-1.31,z)
    angle=np.arctan2(y-1.31,z)
    angle[angle<-1.51]+=tau
    for side in ((-1,1) if apron else (0,)):
        shoulder_band(m,mat,x,y,angle,rad,side)

def shoulder_band(m,mat,x,y,angle,rad,side):
    def at(a):
        t=np.minimum(a,pi-a)
        if side:return side*np.interp(t,[.14,.32,.68,.99,1.39],[.076,.083,.101,.115,.12])
        return np.interp(t,[-1.15,-.96,-.71,-.31,.07,.51,.95,1.33],
                         [-.155,-.123,-.069,-.013,.025,.079,.109,.118])
    u=x-at(angle)
    angles=np.linspace(.14,pi+1.08,75) if side else np.linspace(-1.15,pi+1.15,97)
    half=.014 if side else .019
    offsets=np.linspace(-half,half,5 if side else 7)
    surface=np.zeros((len(angles),len(offsets)))
    for k,a in enumerate(angles):
        take=(angle.min(1)<=a)&(angle.max(1)>=a)&(np.ptp(angle,axis=1)<1.7)
        U,V,R=u[take].T,angle[take].T,rad[take].T
        du,dv=U[1:]-U[0],V[1:]-V[0]
        area=du[0]*dv[1]-du[1]*dv[0]
        area[abs(area)<1e-10]=np.nan
        for j,w in enumerate(offsets):
            v0=((w-U[0])*dv[1]-(a-V[0])*du[1])/area
            v1=(du[0]*(a-V[0])-dv[0]*(w-U[0]))/area
            hit=(v0>=0)&(v1>=0)&(v0+v1<=1)
            h=R[0]+v0*(R[1]-R[0])+v1*(R[2]-R[0])
            surface[k,j]=h[hit].max(initial=.091)
    # Tension bridges small valleys between folds, leaving the ridges
    # in contact. A few extra millimetres account for the two LOD shells.
    # A real strip has some stiffness across its width. Distribute tall
    # pleats across the strip, so its edge does not stand up like a spike.
    for _ in range(len(offsets)-1):
        surface[:,:-1]=np.maximum(surface[:,:-1],surface[:,1:]-.0036)
        surface[:,1:]=np.maximum(surface[:,1:],surface[:,:-1]-.0036)
    depth=surface.copy()
    for _ in range(24):
        depth[1:-1]=np.maximum(surface[1:-1],.5*(depth[2:]+depth[:-2])-.00035)
        depth[:,1:-1]=np.maximum(depth[:,1:-1],.5*(depth[:,2:]+depth[:,:-2])-.0003)
    rows=[]
    for i,a in enumerate(angles):
        row=[]
        for j,w in enumerate(offsets):
            r=depth[i,j]+.0046+.0012*(1-(w/half)**2)
            if side:
                r+=(.16-r)*smooth((.445-a)/.251) if a<1 else -.022*smooth((a-4.)/.21)
            y=1.31+r*sin(a)
            p=(at(a)+w,y,r*cos(a))
            row.append((p,1-abs(i*4/(len(angles)-1)%2-1),.5+w/(2*half),1.-.13*(w/half)**2))
        rows.append(row)
    m.grid(mat,rows,torso)
    for k in (0,-1):
        m.tube(m.dark,[(*row[k][0],.0022) for row in rows],torso,5,1)
    if side:return
    for k in (8,16,26):
        x,y,z=rows[k][3][0]
        m.orb(m.gold,(x,y,z+.001),(.0055,.0055,.0045),torso,10,5)

def satchel(m,ledger=False):
    # The strap passes over the shoulder, behind the back and around the
    # hip. It is not attached to a forearm that swings independently.
    if m.id!='clerk-caravan':sling(m,m.leather)
    x,y,z=-.119,.907,.157
    box(m,m.leather,x,y,z,.19,.214,.079,'hips')
    box(m,m.linen,x,y+.026,z+.011,.16,.185,.062,'hips')
    box(m,brocade(6) if ledger else m.dark,x,y-.003,z+.046,.19,.209,.018,'hips')
    for a in (-1,1):
        for b in (-1,1):box(m,m.gold,x+.077*a,y+.086*b,z+.058,.027,.025,.006,'hips')
    box(m,m.leather,x,y+.041,z+.063,.037,.131,.012,'hips')
    pin(m,x,y-.019,z+.077,.014,'884526','hips')

def dial(m,x,y,z,r):
    pin(m,x,y,z,r,'314452')
    for radius in (.39,.82):
        m.tube(m.gold,[(x+r*radius*cos(a),y+r*radius*sin(a),z+.46*r,.003) for a in np.linspace(0,tau,29)],torso,6,1)
    for i in range(16):
        a=tau*i/16
        m.tube(m.gold,[(x+k*r*cos(a),y+k*r*sin(a),z+.5*r,.0026) for k in (.62 if i%2 else .3,.88)],torso,6,1)
    m.tube(m.gold,[(x-r*.74,y-r*.53,z+.55*r,.003),(x+r*.74,y+r*.53,z+.55*r,.003)],torso,7,1)
    m.tube(m.leather,[(x,y+r,z,.011),(x,1.08,.136,.012)],torso,7,2)
    m.orb(m.gold,(x,y,z+.58*r),(.008,.008,.006),torso,10,6)

def balances(m):
    # The short double pan balance hangs from the belt by a folded cord.
    x,y,z=.101,.917,.213
    m.tube(m.gold,[(x,1.083,.15,.005),(x,y+.061,z,.004),(x,y,z,.004)],'hips',7,2)
    m.tube(m.gold,[(x-.085,y,z,.004),(x+.085,y,z,.004)],'hips',7,1)
    for s in (-1,1):
        u=x+.075*s
        for v in (-1,1):
            m.tube(m.gold,[(u,y,z,.0019),(u+v*.041,y-.098,z,.0016)],'hips',6,1)
        m.lathe(m.gold,[(y-.117,.012,.012,z,u),(y-.113,.03,.03,z,u),
           (y-.099,.046,.046,z,u),(y-.096,.047,.047,z,u)],'hips',18,2)

def apron(m):
    wool=m.id in ('physician','herbalist-entari','linenkeeper','clothier','midwife-entari','healer')
    base=fabric('eadaba' if m.id!='linenkeeper' else 'e7f1e5') if wool else m.leather
    mosaic=m.id in ('mosaicist','goldsmith')
    def weight(p):return torso(p) if p[1]>=1 else skirt(p)
    points=[(0,.587,.215,.157),(0,.873,.211,.155),(0,.969,.194,.158),
        (0,1.073,.179,.16),(0,1.142,.151,.121),(0,1.312,.156,.097),(0,1.358,.147,.092)]
    if m.long:points[0]=(0,.464,.27,.182)
    m.ribbon(base,points,weight,5,12,.018)
    sling(m,band(4 if mosaic else 1),apron=True)
    for s in (-1,1):
        m.tube(m.gold if mosaic else m.dark,[(s*w,y,z,.003) for _,y,z,w in points],weight,6,5)
        m.orb(m.gold,(s*.077,1.341,.163),(.007,.007,.006),torso,10,5)
    y,z,w=points[0][1:]
    m.grid(band(4 if mosaic else 7),[[((w*u,y+.012+.042*j,z+.004+.019*(1-u*u)),(u+1)/2,j,1)
           for u in np.linspace(-1,1,19)] for j in (0,1)],weight)
    if mosaic:
        cape(m,brocade(2 if m.id=='mosaicist' else 3),band(4),.235)
        badge(m,-.105,1.409,.152,'cross',.021)

def kit(m):
    x,y,z=.013,1.017,.209
    box(m,m.dark,x,y,z,.235,.106,.058)
    box(m,m.leather,x,y-.004,z+.024,.236,.083,.029)
    gems=m.id in ('mosaicist','goldsmith','dyer','weaver-workshop','apprentice-yelek')
    if gems:
        shades=['356178','ce7251','f4c85a','379f91','dbd2b7','7a3257']
        for i,color in enumerate(shades):
            for j in range(2):
                box(m,solid(color) if i!=2 else m.gold,x-.086+.034*i,y-.021+.037*j,z+.044,.03,.032,.015)
        for i in range(3):
            v=x-.055+i*.032
            m.tube(m.dark,[(v,y+.03,z,.006),(v+.012*(i-1),y+.137,z-.036,.006)],torso,7,1)
            m.orb(m.linen,(v+.012*(i-1),y+.146,z-.039),(.009,.019,.008),torso,10,6)
    else:
        for i in range(5):
            v=x-.085+.041*i
            mat=m.gold if i%2 else m.iron
            p=y+.126+.02*sin(7*i)
            m.tube(m.dark,[(v,y+.026,z,.008),(v,p,z-.025,.009)],torso,8,1)
            m.orb(mat,(v,p,z-.025),(.013,.016,.01),torso,10,6)
            box(m,mat,v,y-.005,z+.04,.01,.081,.008)

def lantern(m):
    x,y,z=.125,.901,.194
    m.tube(m.gold,[(x,1.064,.139,.004),(x,y+.08,z,.004)],'hips',8,1)
    m.lathe(solid('ffdf93'),[(y-.064,.044,.044,z,x),(y+.05,.044,.044,z,x)],'hips',8)
    for v in (y+.05,y-.072):
        m.lathe(m.gold,[(v,.053,.053,z,x),(v+.014,.052,.052,z,x),(v+.029,.016,.016,z,x)],'hips',8)
    for i in range(6):
        a=tau*i/6
        m.tube(m.gold,[(x+.043*sin(a),v,z+.043*cos(a),.0036) for v in (y-.061,y+.055)],'hips',6,1)
