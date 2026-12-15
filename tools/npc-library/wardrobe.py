"""Constantinople wardrobe. Reuse the town rig, body grading, boots and sleeve blocks."""
from math import sin, cos, pi, tau, exp
import numpy as np
from mesh import tint, torso, skirt, smooth, blend, curve
from townsfolk import band, fabric

OUTFITS={
    'merchant':['caravan','kaftan','entari','caravan'],
    'citizen':['entari','yelek','workshop','yelek'],
    'artisan':['workshop','yelek','workshop'],
    'noble':['court','court','kaftan'],
    'priest':['orthodox'], 'guard':['watch'],'militia':['watch'],
    'courier':['caravan','yelek'],'thief':['street']
}

def dress(row,role,sex,kid,wardrobe,rng):
    auto=wardrobe=='bosphorus' and row.get('cut','auto')=='auto'
    choices=OUTFITS[role]
    outfit=row.get('outfit',rng.choice(choices) if auto else 'classic')
    if outfit!='classic' and (outfit not in choices or row.get('cut','auto')!='auto'):
        raise ValueError('版型和职业不匹配，地方服饰使用 cut=auto')
    hats=['none']
    if outfit not in ('classic','street') and not row.get('hat'):
        if outfit=='orthodox':hats=['kalimavkion']
        elif kid:hats+=['cap','none']
        elif sex=='f':hats+=['kerchief','none','cap']
        else:hats+=['turban','cap','wrap','turban' if role in ('merchant','noble') else 'none']
    head=row.get('headwear',rng.choice(hats))
    if head not in ('none','cap','turban','wrap','kerchief','kalimavkion') or (
        head!='none' and (role=='thief' or row.get('hat'))):
        raise ValueError('头巾、帽子和兜帽不能叠戴')
    return dict(outfit=outfit,headwear=head)

def silk(i,rgb='ffffff'):
    x=.5*(i%2)
    y=.5*(i//2)
    return 'silks',tint(rgb),(x+.007,y+.007,x+.493,y+.493)

def headdress(m):
    kind=m.headwear
    black=fabric('302c38','wool')
    cloth=silk(3) if kind=='turban' else m.drape
    if kind=='kalimavkion':
        m.lathe(black,[(1.668,.089,.111),(1.686,.097,.115),(1.791,.099,.116),
                  (1.804,.105,.119),(1.808,.101,.114),(1.809,0,0)],'head',48,2)
        m.lathe(fabric('403747','damask'),[(1.663,.095,.115),(1.693,.098,.119)],'head',48)
        return
    if kind in ('cap','kerchief'):
        def drape(p,a,t):
            k=sin(8*a+2*t)*sin(pi*t)
            return (p[0]+.028*t*t,p[1]+(.028*cos(a)-.018*sin(a))*(1-t),p[2]-.034*t*t),.96+.16*k
        m.lathe(silk(3,'fcead5') if kind=='kerchief' else m.main,
                [(1.655,.094,.115),(1.684,.102,.12),(1.742,.1,.119),
                 (1.781,.081,.089),(1.792,.049,.065),(1.785,.003,.002)],
                'head',48,4,.036,modify=drape)
        m.lathe(band(4) if m.rich else silk(2),[(1.651,.095,.117),(1.664,.101,.12),(1.683,.104,.123)],
                'head',48,2,.012,modify=lambda p,a,t:drape(p,a,t*.19),repeat=2)
        if kind=='kerchief':
            # A kerchief knotted below the occiput with two folded corners.
            m.orb(cloth,(.042,1.637,-.113),(.038,.036,.032),'head')
            for s in (-1,1):
                m.ribbon(silk(3),[(.04,1.65,-.119,.022),(.052+s*.022,1.596,-.135,.037),
                    (.057+s*.04,1.505,-.141,.043),(.076+s*.053,1.43+s*.052,-.158,.004)],'head',5,7,-.014)
        return
    # The inner cap peeks through several oblique, overlapping turns of linen.
    large=kind=='turban'
    m.lathe(m.main,[(1.659,.092,.108),(1.736,.108,.124),(1.79,.086,.097),
            (1.804 if large else 1.789,.049,.055),(1.812 if large else 1.79,0,0)],'head',44,3,.023)
    for j in range(4 if large else 3):
        rows=[]
        for t in np.linspace(0,1,10):
            row=[]
            for i in range(65):
                a=(i/64-.5)*tau
                tilt=(.022 if j%2 else -.025)*sin(a+.44*j)
                y=1.639+.025*j+.061*t+tilt+(.039-.008*j)*cos(a)
                k=sin(t*pi)**.7
                fold=sin(t*5*pi+.66*sin(3*a+j))*.003
                w=(.102 if large else .095)+.009*k+.006*sin(pi*(j+t)/4)+fold
                w-=.027*(1-k)**3
                row.append(((w*sin(a),y,(w+.018)*cos(a)-.004),i/64,1-t,.68+.31*k+38*fold))
            rows.append(row)
        m.grid(cloth,rows,'head',True)

def trousers(m):
    for s,side in [(1,'.L'),(-1,'.R')]:
        def weight(p):
            return blend('calf'+side,'thigh'+side,(p[1]-.45)/.113)
        def gather(p,a,t):
            k=sin(9*a+t*3)*.52+sin(13*a-3*t)*.36
            return (p[0]+.008*sin(a)*k,p[1]+.018*sin(4*a+3*t)*sin(pi*t),p[2]+.013*cos(a)*k),.94+.17*k
        m.lathe(fabric('485261' if m.soldier else '625160' if m.seed%2 else '45565b','linen'),
            [(.383,.055,.068,.018,.104*s),(.408,.069,.077,.018,.104*s),
             (.45,.088,.104,.019,.105*s),(.53,.098,.113,.027,.098*s),
             (.635,.103,.118,.017,.095*s),(.778,.088,.099,.004,.092*s),
             (.864,.071,.078,0,.08*s)],weight,32,3,.032,modify=gather)

def sash(m,plain=False):
    w=m.waist
    cloth=fabric('a34330' if m.seed%2 else '2e5e66','wool') if plain else silk(2)
    if m.outfit=='watch':cloth=m.main
    # Three independently curved courses converge at one hip.
    for j in range(3):
        rows=[]
        for t in np.linspace(0,1,8):
            row=[]
            for i in range(49):
                a=(i/48-.5)*tau
                y=.995+.031*j+.057*t+.017*sin(a+j*.87)+.009*sin(a*2+t)
                ridge=sin(pi*t)**.55
                f=.009*ridge+.003*cos(4*pi*t+a*3)
                x=(w+.029+.006*(2-j)+f)*sin(a)
                z=(.141+.005*(2-j)+f)*cos(a)
                row.append(((x,y,z),.05+.3*t,1-abs((i/12)%2-1),.72+.27*ridge+.069*cos(4*pi*t+a*3)))
            rows.append(row)
        m.grid(cloth,rows,torso,True)
    if m.outfit=='watch':return
    x=.091
    m.orb(cloth,(x,1.044,.14),(.038,.039,.026),torso,16,8)
    for s in (-1,1):
        m.ribbon(cloth,[(x,1.042,.152,.018),(x+.018*s,.983,.153,.027),
             (x+.026*s,.87,.164,.033),(x+.034*s,.745+s*.059,.195,.031)],skirt,4,8,.012)

def robe(m,fem):
    kind=m.outfit
    priest=kind=='orthodox'
    court=kind=='court'
    caravan=kind=='caravan'
    vest=kind in ('yelek','workshop')
    gown=m.long
    outer=silk(m.seed%2) if court else m.main
    under=silk(2) if caravan or kind=='entari' else m.linen if vest else m.drape
    if priest:under=outer
    hem={'court':.146,'kaftan':.215,'entari':.236 if gown else .583,
         'orthodox':.111,'caravan':.539,'yelek':.699,'workshop':.785}[kind]
    if m.kid and gown:hem=.325
    w=m.waist
    width=(.334 if fem or court else .297) if gown else (.253 if caravan else .226)
    depth=.279 if gown else .195
    # Cross sections of a single lined garment. Angular columns are shared by
    # inset, binding and shell, even where the fronts swing apart at the hem.
    profile=[(hem,width,depth),(.5*(hem+.942),.5*(width+.203),.5*(depth+.17)),
             (.936,.195,.156),(1.027,w+.012,.114),(1.086,w+.006,.113),
             (1.157,w+.016,.116),(1.232,.166,.122),(1.317,.184,.144 if fem else .127),
             (1.381,.197,.121),(1.428,.201,.097),(1.456,.177,.086),
             (1.474,.118,.078),(1.48,.06,.067)]
    sections=curve(profile,3)
    rows=[]
    for j,(y,xr,zr) in enumerate(sections):
        t=min(1,(y-hem)/(1.032-hem))
        lap=smooth((y-1.118)/.359)
        gap=.044+(.82 if vest or caravan else .44 if kind=='entari' else .25)*lap
        gap+=(.66 if caravan else .49 if vest or kind=='entari' else .265)*(1-t)**1.35
        if priest:gap=.063
        if kind=='entari':gap=.083+.35*lap+.44*(1-t)**1.4
        row=[]
        for i in range(-36,37):
            k=abs(i)
            a=gap*k/5 if k<=5 else gap+.135*min(1,(k-5)/2)+(pi-gap-.135)*max(0,(k-7)/29)
            a*=np.sign(i)
            if kind=='entari':
                a+=.49*(1-lap)*smooth((y-.843)/.354)*max(0,1-abs(a)/pi)**2
            ripple=(.078-.035*t)*(.77*sin(13*a+1.6*t)+.48*sin(9*a-3*t)+.36*cos(19*a+t))
            ripple+=.032*sin(77*y+3*cos(3*a)+a)*exp(-((y-1.146)/.076)**2)
            fall=(.013*sin(6*a)+.012*sin(a*3)+(.072 if caravan else .026)*cos(2*a))*(1-t)**3
            r=1+ripple+.033*(k==6)-.025*(k<5)
            if vest and k<5:r+=.027*cos(20*a+y)*lap
            p=(xr*r*sin(a),y+fall,zr*r*cos(a))
            row.append((p,(a+pi)/tau,(1.48-y)/(1.48-hem),(.97+2.4*ripple)*(1-.24*exp(-((y-1.064)/.072)**2))))
        rows.append(row)
    def sew(material,start,end,lo,hi,trim=False):
        piece=[]
        for j in range(lo,hi+1):
            r=[]
            for i in range(start,end+1):
                p,u,v,shade=rows[j][i+36]
                if trim:
                    u,v=1-abs(((j-lo)/6)%2-1),(i-start)/(end-start)
                elif start==-5:
                    u=.28+.44*(i-start)/(end-start)
                    if caravan or kind=='entari':u=.5+(u-.5)*(.44+.56*abs(2*v-1))
                else:
                    u=1-abs((u*2)%2-1)
                    if gown:v=1-abs((v*2)%2-1)
                r.append((p,u,v,shade))
            piece.append(r)
        m.grid(material,piece,lambda p:skirt(p) if p[1]<1 else torso(p))
    seam=9
    top=len(rows)-1
    sew(under,-5,5,0,top)
    edge=band(5 if priest else 4) if m.rich or court else band(6,'dbaf75')
    for s in (-1,1):
        a,b=sorted((s*7,s*36))
        c,d=sorted((s*5,s*7))
        sew(edge,c,d,0,top,True)
        sew(outer if not vest else m.drape,a,b,0,seam)
        sew(outer,a,b,seam,top)
        for k in (5,7):
            m.tube(m.gold if m.rich else m.dark,[(*r[36+k*s][0],.0032) for r in rows],
                   lambda p:skirt(p) if p[1]<1 else torso(p),6,1)
    m.tube(edge,[(*q[0],.007) for q in rows[0]],skirt,8,1)
    collar=m.drape if priest else outer if court or kind=='kaftan' else silk(3)
    def neckline(p,a,t):
        drop=.028*max(cos(a),0)**5
        return (p[0],p[1]-drop*(.73+.27*t)+.003*cos(4*a+7*t),p[2]+drop*.56),.85+.13*t
    m.lathe(collar,[(1.448,.091,.087),(1.479,.084,.079),
             (1.498,.071,.068),(1.496,.05,.055)],'spine',40,4,.021,modify=neckline)
    if vest:
        m.ribbon(m.linen,[(0,1.466,.089,.017),(0,1.404,.118,.018),
                 (0,1.355,.135 if fem else .125,.012),(0,1.313,.145 if fem else .127,.007)],torso,4,5,.005)
        for y,z in [(1.437,.11),(1.396,.126),(1.357,.14 if fem else .131)]:
            m.orb(m.dark,(0,y,z),(.005,.006,.004),torso,8,5)
    # Cord closures straddle the bound edges; never printed on the back.
    if not priest:
        for j in (14,16,18,20,22,24,26):
            if ((vest or caravan) and j>18) or (kind=='entari' and j>22):break
            path=[(x,y,z+.005,.0038) for (x,y,z),*uv in rows[j][28:45]]
            m.tube(m.gold if m.rich else m.dark,path,torso,6,1)
            m.orb(m.gold,path[10][:3],(.008,.008,.007),torso,8,5)
        sash(m,vest or caravan or court)
    else:
        stole(m,rows)
    if caravan:
        scarf=fabric('803128' if m.seed%2 else '244755','wool')
        m.lathe(scarf,[(1.354,.174,.156),(1.414,.188,.144),
            (1.478,.143,.114),(1.516,.091,.09),(1.513,.064,.06)],'spine',52,5,.04,
            modify=lambda p,a,t:((p[0],p[1]-.065*cos(a-.55)*(1-t)+.014*sin(3*a+4*t),p[2]),.88+.125*cos(17*t+a)))
        m.ribbon(scarf,[(-.066,1.42,.138,.041),(-.09,1.345,.156,.041),
                (-.088,1.23,.145,.046),(-.078,1.128,.145,.04)],torso,5,8,.016)
        m.orb(m.gold,(-.071,1.375,.167),(.014,.016,.006),torso,12,6)
    if kind=='workshop':
        m.ribbon(m.leather,[(0,1.023,.15,.112),(0,.933,.17,.143),
                   (0,.774,.201,.163),(0,.607,.187,.16)],skirt,6,14,.022)

def stole(m,rows):
    # Paired stole follows the front surface down to the embroidered fringe.
    def weight(p):return skirt(p) if p[1]<1 else torso(p)
    for s in (-1,1):
        line=[]
        for r in rows[2:]:
            y=r[36][0][1]
            x=s*(.035+.044*smooth((y-1.336)/.134))
            z=max(q[0][2] for q in r[27:46])+.009
            line.append((x,y,z,.034))
        cloth=[]
        for x,y,z,w in curve(line,3):
            cloth.append([((x+u*w,y,z+.007*(1-u*u)),1-abs(((y-.19)/.48)%2-1),
                           (u+1)/2,1-.18*u*u) for u in np.linspace(-1,1,9)])
        m.grid(band(5),cloth,weight)
        for dx in (-.034,.034):
            m.tube(m.gold,[(x+dx,y,z,.003) for x,y,z,_ in line],weight,6,1)
        for j in (1,2,3,4,5,7,11,16,21,24):
            x,y,z,_=line[j]
            m.orb(m.drape,(x,y,z+.008),(.026,.032,.004),weight,12,6)
            for w,h in ((.004,.023),(.018,.004)):
                m.orb(m.gold,(x,y,z+.013),(w,h,.003),weight,8,4)
        x,y,z,_=line[0]
        for dx in np.linspace(-.03,.03,8):
            m.tube(m.gold,[(x+dx,y,z,.003),(x+dx,y-.054,z+.018,.002)],weight,5,1)
    m.lathe(m.drape,[(1.378,.214,.127),(1.422,.21,.117),(1.472,.16,.097),
             (1.503,.091,.082),(1.511,.065,.068)],'spine',48,4,.026,
             modify=lambda p,a,t:((p[0],p[1]-(.126-.127*cos(a))*(1-t)**2,p[2]),.95+.06*sin(a*12)))

def tailor(m,fem):
    kind=m.outfit
    if kind in ('watch','street'):
        m.legs()
        if kind=='watch':trousers(m)
        m.coat(fem)
        m.arms()
        m.accessories()
        sash(m,kind=='street')
        return
    m.long=kind in ('kaftan','court','orthodox') or (kind=='entari' and (m.woman or m.seed%2))
    if kind=='orthodox':
        m.main=fabric('302b3b','damask')
        m.drape=fabric('292737','wool')
    m.legs()
    if not m.long:trousers(m)
    robe(m,fem)
    m.sleeve=silk(m.seed%2) if kind=='court' else m.main if kind in ('orthodox','kaftan','entari') else m.linen
    m.arms()
    if kind=='caravan':
        if hasattr(m,'travel_belt'):
            m.travel_belt()
            return
        m.accessories()
        if m.role=='courier':
            m.tube(m.belt,[(.14,1.454,-.092,.023,.005),(.14,1.485,-.056,.023,.005),
                 (.14,1.486,.05,.023,.005),(.14,1.452,.095,.023,.005)],torso,10,3,(0,1,0))
