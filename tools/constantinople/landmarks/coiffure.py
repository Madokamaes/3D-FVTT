"""Fitted coifs with a bound nape, combed crown and fine tapered flyaways."""
from math import pi,tau,sin,cos,exp,acos
import numpy as np
from portrait import HAIR, solid
from mesh import tint,smooth

def hairline(m):
    from wardrobe import headdress
    rng=np.random.default_rng(m.seed)
    style=m.hair
    colour=tint(HAIR[m.color])*1.21
    under=m.headwear!='none' or m.hat or m.role=='thief'
    high=style in ('bun','braid','tail')
    short=style in ('close','recede')
    curl=style=='curl'
    if m.id=='pupil':colour*=.92
    def mat(k=1.):return ('hair',colour*k,(.028,.983,.88,.014))
    def path(points,normal,k=1,n=7,steps=3):
        m.tube(mat(k),points,'head',n,steps,normal,hair=True)
    def root(a):
        a=(a+pi)%tau-pi
        c=cos(a)
        h=1.632+.056*c-.007*sin(a)**2
        h+=.006*sin(a*2+.5)+.0035*cos(a*4)
        h+=.014*exp(-((abs(a)-.91)/.31)**2)
        h-=.014*exp(-((abs(a)-1.13)/.134)**2)
        h+=.012*exp(-((abs(a)-1.49)/.21)**2)
        if high:h+=.014*sin(a)**2
        if style=='recede':h+=.023*max(c,0)+.015*exp(-((abs(a)-.69)/.35)**2)
        if style=='bob':h-=.018*max(-c,0)
        if style=='crop':h-=.008*max(c,0)
        return h+.0014*sin(17*a)+.001*sin(33*a)
    def cap(a,t,r=0):
        angle=acos((root(a)-1.65)/.1165)*t
        p=sin(angle)
        ridge=.0015*sin(24*a+4*t)+.00065*sin(41*a-3*t)
        volume=(.001 if under else .0046 if short else .007)*p
        f=r+volume+ridge*p
        return np.array([(.082+f)*p*sin(a),1.650+(.115+f)*cos(angle),-.002+(.109+f)*p*cos(a)])
    rows=[]
    for t in np.linspace(1,0,24):
        row=[]
        for j in range(73):
            a=(j/72-.5)*tau
            p=cap(a,t)
            if high and cos(a)<.5:p*=np.array([.975,1,.97])
            if t==1.:
                p[0]*=.92;p[2]*=.936
            row.append((p,1-abs((j/18)%2-1),t,.78+.12*sin(24*a+t*4)+.045*cos(38*a-2*t)))
        rows.append(row)
    m.grid(mat(),rows,'head',True)
    # Small wisps break the profile in front of the ears. Their ends
    # remain in the hairline, even at the lowest detail level.
    if not under and not high:
        for side in [-1,1]:
            for j in range(5):
                line=[]
                for t in (0,.34,.67,.87,1.):
                    x=.069+.012*sin(t*2.34)+.001*sin(5*j+t)
                    y=1.673-(.064-.0028*j+.004*sin(j*1.531))*t
                    z=.053-.004*j-.023*t+.002*sin(2*j+t*3)
                    r=.00039+.0051*(1-t**2.7)
                    line.append((side*x,y,z,r,r*.72))
                path(line,(side,.01,.31),.84+.24*sin(3.2*j),7,2)
    if under:
        if m.hat: # Retain the original wool cap for older town recipes.
            m.lathe(m.main,[(1.669,.096,.116),(1.719,.115,.133),(1.774,.108,.126),
                (1.793,.067,.077),(1.792,0,0)],'head',40,3,.04)
            m.lathe(m.trim,[(1.666,.099,.121),(1.69,.107,.128)],'head',48,2,repeat=2)
        elif m.headwear!='none':headdress(m)
        for s in (-1,1):
            for k in range(4):
                v=k*.004
                path([(s*.067,1.692,.052-v,.006),(s*.075,1.653,.049-v,.006),
                      (s*.076,1.628+.002*k,.044-v,.004),(s*.074,1.612+.004*k,.041-v,.0006)],
                      (s,0,.34),rng.uniform(.82,1.19),6,2)
        return
    # A swept groove winds from the crown to each temple and along the hair
    # line. Blended roots make a single silhouette in strong rim light.
    for k in range(44):
        a=tau*k/44
        track=[]
        width=rng.uniform(.006,.011) if short else rng.uniform(.009,.015)
        bend=.56 if style=='sweep' else .24*sin(a)
        for j in range(10):
            t=j/9
            b=a+bend*(1-t)+(.09 if style in ('waves','bob') else .042)*sin(8*t+a*3)
            r=sin(t*pi)**.56
            p=cap(b,.036+(.963+.032*sin(a*8))*t,r*(.0008 if short else .0034))
            if curl:p+=np.array([sin(14*t+k),cos(14*t+k),sin(14*t-k)])*.006*r
            if high and cos(a)<.62:
                p[0]*=1-.095*t
                p[2]*=1-.049*t
            if t==1:p*=np.array([.946,1,.971])
            track.append((*p,.00035+width*r,.00035+width*r*.47))
        path(track,(sin(a),.13,cos(a)),rng.uniform(.89,1.15),7,2)
    if high:
        # Both sides sweep away from the temples, tucked into the knot.
        for s in (-1,1):
            for j in range(8):
                t=j/7
                path([(s*.006,1.693+.046*t,.086-.035*t,.003),
                      (s*.046,1.697+.042*t,.088-.026*t,.009,.006),
                      (s*.075,1.674+.049*t,.058-.019*t,.011,.005),
                      (s*.088,1.66+.046*t,-.008,.0098,.0063),
                      (s*.068,1.645+.048*t,-.071,.012,.006),
                      (s*.018,1.651+.032*t,-.107,.005)],(s,.22,.87),.95+.115*sin(j*3.56),8,3)
            path([(s*.068,1.686,.064,.004),(s*.076,1.637,.046,.004),
                  (s*.078,1.613,.051,.002),(s*.072,1.604,.049,.0003)],(s,0,.28))
        if style=='bun':
            m.orb(mat(.82),(0,1.662,-.114),(.056,.054,.044),'head',28,16)
            for j in range(7):
                a=tau*j/7
                arc=[]
                for k in range(14):
                    t=k/13
                    q=a+2.4*t
                    r=.057*sin(pi*(t**.74))**.72
                    arc.append((sin(q)*r,1.662+cos(q)*r*.9,-.083-.082*t,
                             .003+.012*sin(t*pi),.003+.010*sin(t*pi)))
                path(arc,(sin(a),cos(a),-.2),.98+.12*cos(2*j),8,3)
            m.orb(m.gold,(0,1.662,-.165),(.014,.014,.005),'head',18,8)
            m.orb(solid('46777d'),(0,1.662,-.169),(.009,.009,.005),'head',14,8)
        else:
            for j in range(6):
                line=[]
                for k in range(24):
                    t=k/23
                    q=tau*j/6+t*(17 if style=='braid' else 2.14)
                    r=.020*(1-.6*t)
                    line.append((r*sin(q)+.013*sin(5*t),1.682-.288*t,
                        -.095-.057*smooth(t*3)-.031*t+r*cos(q),.015*(1-.69*t)))
                path(line,(0,0,-1),.92+.12*cos(2.7*j),7,2)
            m.lathe(m.gold,[(1.422,.022,.024,-.177,-.013),(1.433,.022,.024,-.177,-.012)],'head',18)
    elif not short:
        for j in range(18):
            t=j/17
            q=.022*sin(t*pi)
            if style=='crop':q-=.013
            if style=='sweep':q+=.005
            turn=.012*sin(j*2.37)
            lift=.004*cos(j*6.8)
            # Parted fringe curves back over the brow instead of a flat wall.
            path([(-.059+.033*t,1.717,.059,.003),(-.036+.051*t,1.735+lift,.081,.009,.005),
                   (-.017+.075*t,1.714+lift,.104-t*.025,.010,.005),
                   (-.024+.098*t,1.688+lift-q,.113-t*t*.046,.008,.004),
                   (-.036+.105*t+turn,1.673+lift-q,.104-t*t*.051,.00045)],
                  (.43,.26,1),rng.uniform(.86,1.19),7,3)
        if style in ('waves','bob'):
            for s in (-1,1):
                for j in range(12):
                    a=j/11
                    f=.053-.122*a
                    p=s*(.081-.017*a*a)
                    end=(1.528 if style=='bob' else 1.593)+.037*sin(a*5)+.006*sin(2*j)
                    path([(p*.8,1.721,f*.6,.005),(p,1.68,f,.011),
                        (p*1.08,1.635,f-.008,.009),(p*1.07,end+.025,f,.007),
                        (p,end,f+.008,.00036)],(s,0,.13),rng.uniform(.89,1.14))
