"""Editable pattern pieces for the town library."""
from math import sin,cos,pi,tau,exp
from mesh import Mesh, tint, smooth, torso, blend, skirt
from portrait import portrait,solid
from identity import FRAMES
import numpy as np

def fabric(rgb,kind='linen'):
    areas={'linen':(.506,.505,.994,.994),'wool':(.005,.005,.494,.494),
           'damask':(.505,.005,.994,.494),'hide':(.005,.506,.494,.994)}
    return ('drapery',tint(rgb),areas[kind])

def band(i,rgb='ffffff'):
    bounds=[0,156,299,466,628,795,942,1096,1254]
    return ('bands',tint(rgb),(.006,(bounds[i]+5)/1254,.994,(bounds[i+1]-5)/1254))

def armour(i):
    u,v=(i%2)*.5,(i//2)*.5
    return ('armour',np.ones(3),(u+.006,v+.006,u+.494,v+.494))

def panel(i):
    x,y=i%4/4,i//4/4
    return ('garments',np.ones(3),(x+.004,y+.004,x+.246,y+.246))

ROLES={
    'courier':(0,'a33a2b'),'merchant':(2,'394d83'),'guard':(4,'284258'),
    'priest':(10,'49302a'),'citizen':(3,'837352'),'artisan':(12,'79533e'),
    'militia':(5,'824836'),'noble':(8,'3a3866'),'thief':(15,'344744')
}
class Person(Mesh):
    def __init__(self,spec):
        super().__init__()
        self.seed=spec['seed']
        self.kid=spec['age']=='child'
        self.woman=spec['sex']=='f'
        self.role=spec['role']
        self.rolled=spec['sleeves']=='rolled' or (spec['sleeves']=='auto' and (
            self.role=='artisan' or (self.role=='citizen' and self.seed%3==2)))
        self.hat=spec['hat']
        self.outfit=spec['outfit']
        self.headwear=spec['headwear']
        self.cut=spec['cut']
        self.face=spec['face']
        self.color=spec['color']
        self.hair=spec['hair']
        self.scale=spec['height']/1.78
        self.frame=FRAMES[spec['build']]
        self.long=self.role=='priest' or (self.woman and self.role in ('citizen','merchant','artisan','noble'))
        if self.cut!='auto':self.long=self.cut=='gown'
        self.breath=3.3+(self.seed%18)*.07
        self.gold=('metal',tint('e3b56a'),(0,0,1,1))
        self.iron=('metal',tint('a8b3ba'),(0,0,1,1))
        self.leather=fabric('c9b4ac','hide')
        self.dark=fabric('685c69','hide')
        self.belt=band(1 if self.role in ('guard','militia','noble','thief') else 0)
        self.trim=band(5 if self.role=='priest' or spec['dye'].startswith('92') else 4)
        self.linen=fabric('fff1d9')
        dye=np.minimum(1,tint(spec['dye'])*1.25+.035)
        def dyed(kind):
            key,_,uv=fabric('ffffff',kind)
            return key,dye,uv
        self.main=dyed('damask' if self.role in ('merchant','noble','priest') else 'linen')
        self.drape=dyed('wool')
        self.panel=panel(spec['panel'])
        self.rich=self.role in ('noble','merchant','priest')
        self.head()
        self.costume()

    def head(self):
        portrait(self)

    def shape(self,p,bones=None):
        x,y,z=p
        # Head shell stays identical across body types; younger children have
        # a longer torso relative to legs and physically larger cranium ratio.
        t=smooth((y-1.465)/.082)
        head=1.24 if self.kid else (1.035 if self.woman else 1)
        if self.kid:
            fy=y*.907 if y<.94 else .94*.907+(y-.94)*1.08
            if y>1.50:fy=.94*.907+.56*1.08+(y-1.5)*head
        else:fy=y
        f=self.frame
        # Apply one continuous deformation to the garment, skin and bind skeleton.
        # Translate the pelvis up/down without scaling the boots or the neck.
        grow=.68 if self.kid else 1.
        fy+=f.leg*grow*smooth((y-.118)/.81)*(1-smooth((y-.95)/.53))
        head*=f.head
        width=f.shin+(f.hip-f.shin)*smooth((y-.35)/.5)
        width+=(f.waist-f.hip)*smooth((y-.9)/.18)
        width+=(f.shoulder-f.waist)*smooth((y-1.115)/.276)
        # Keep the arm silhouette continuous across the waist on larger builds.
        if f.waist>1.2 or f.hip>1.2:
            arm=smooth((abs(x)-.166)/.057)*smooth((y-.63)/.16)
            width+=(1.15-width)*arm*.83
        depth=f.shin+(f.depth-f.shin)*smooth((y-.36)/.59)
        if self.woman:width*=1.025-.108*smooth((y-.98)/.36)
        if self.kid:width*=1.02
        # Tailored shoulder line. Keep the cranium and neck unchanged. Apply to
        # garment layers AND bind joints, before scaling for the figure.
        drop=smooth((y-1.18)/.24)*(1-t)
        across=smooth((abs(x)-.067)/.216)
        fy-=drop*across*(.033 if self.woman else .029)
        width*=1-(.103 if self.woman else .085)*smooth((y-1.07)/.29)*(1-t)
        # Bring the resting forearms back in after narrowing the shoulders.
        width*=1-.042*smooth((abs(x)-.183)/.054)*smooth((y-.74)/.15)*(1-smooth((y-1.15)/.17))
        belly=f.belly*max(0.,1-((y-1.14)/.24)**2)**2*smooth((.23-abs(x))/.083)
        if f.belly>.22:belly*=.3+.7*smooth((z+.055)/.102)
        forward=f.lean*smooth((y-1.12)/.48)
        return (x*((1-t)*width+t*head)*self.scale,fy*self.scale,
                (z*((1-t)*depth+t*head)*(1+belly)+forward)*self.scale)

    def costume(self):
        feminine=self.woman and not self.kid
        self.waist=.129 if feminine else (.155 if self.frame.waist>=1.14 else .14)
        self.soldier=self.role in ('guard','militia')
        self.edge=self.trim if self.rich or self.soldier else band(6,'dfb985') if self.role=='citizen' else self.belt
        self.braced=self.soldier or self.role=='thief'
        self.sleeve=self.linen if self.role in ('artisan','merchant','citizen') else self.main

        if self.role=='guard':
            self.panel=armour(3)
            self.edge=self.dark
        if self.role=='militia':
            self.sleeve=armour(3)
            self.edge=band(1)
        if self.outfit!='classic':
            from wardrobe import tailor
            tailor(self,feminine)
            return
        self.legs()
        self.coat(feminine)
        self.arms()
        self.accessories()

    def legs(self):
        for s,side in [(1,'.L'),(-1,'.R')]:
            thigh,calf,foot='thigh'+side,'calf'+side,'foot'+side
            def leg(p):
                if p[1]<.23:return blend(foot,calf,(p[1]-.093)/.075)
                return blend(calf,thigh,(p[1]-.45)/.113)
            covered=self.long and not self.kid and self.role in ('noble','priest','merchant')
            def section(material,rows,weight=leg,n=24,folds=.04):
                points=[(y,w,d,z,s*x) for y,w,d,z,x in rows if not covered or y<.21]
                if len(points)>1:self.lathe(material,points,weight,n,2,folds)
            hose=fabric('77695e' if not self.soldier else '515e72')
            if self.long:
                # Continue short boots well inside the skirt. The calf follows
                # the shin in a lifted step and cannot detach from the foot.
                self.lathe(hose,[(.15,.039,.044,-.003,s*.106),(.22,.044,.046,0,s*.106),
                     (.327,.047,.05,.006,s*.104),(.449,.042,.049,.023,s*.103),
                     (.526,.043,.052,.031,s*.101)],leg,18,2,.019)
            else:
                section(hose,[(.288,.047,.044,.007,.106),(.432,.059,.056,.023,.103),
                     (.469,.056,.067,.028,.102),(.495,.065,.075,.035,.102),
                     (.536,.062,.069,.024,.1),(.576,.073,.082,.019,.099),
                     (.669,.073,.084,.009,.094),(.74,.073,.082,0,.093),
                     (.804,.066,.072,0,.089),(.842,.057,.057,0,.079)])
            # Turned leather boots, broad forefoot, low heel and piping.
            section(self.dark,[(.002,.054,.134,.046,.109),(.016,.059,.14,.047,.109),
                      (.033,.059,.141,.048,.109),(.037,.055,.138,.048,.109)],foot,24,0)
            section(self.leather,[(.029,.057,.139,.048,.109),(.052,.058,.138,.048,.109),
                         (.072,.057,.127,.043,.109),(.089,.052,.097,.018,.107),(.113,.048,.063,-.006,.106),
                         (.148,.05,.061,-.01,.106),(.159,.048,.058,-.01,.106),(.169,.056,.064,-.01,.106),(.192,.048,.056,-.003,.106),
                         (.207,.055,.062,0,.106),(.22,.05,.059,0,.106),
                         (.24,.052,.066,0,.106),(.30,.061,.072,.005,.106),(.362,.063,.07,.014,.104),
                         (.393,.058,.063,.016,.104)],leg,24,.022)
            section(band(1),[(.337,.064,.073,.013,.104),(.389,.07,.077,.017,.104),
                     (.4,.067,.075,.017,.104),(.399,.041,.043,.017,.104)],calf)
            for y,r,z in [(.143,.052,-.009),(.222,.054,0),(.36,.07,.013)]:
                section(band(0,'c1a898'),[(y,r,r+.011,z,.106),(y+.015,r+.002,r+.012,z,.106)],leg,20,.003)
            if not covered:self.orb(self.gold,(s*.144,.232,.048),(.009,.011,.006),calf,8,5)

    def coat(self,fem):
        w=self.waist
        chest=.133 if fem else .116
        guard=self.role=='guard'
        profile=[(.982,w-.01,.092,-.002),(1.024,w+.001,.098,.003),
                 (1.092,w,.1,.002),(1.145,w+.008,.107,.003),
                 (1.233,.159,.112,.003),(1.318,.179,chest,.011 if fem else .003),
                 (1.38,.195,.118,.003),(1.427,.207,.095),
                 (1.454,.187,.083),(1.477,.127,.076),(1.479,.082,.069)]
        # Smooth angular front and a separate plain back. Closures never repeat on the back.
        from mesh import curve
        sections=curve([(*r,0) if len(r)==3 else r for r in profile],3)
        for reverse in (False,True):
            rows=[]
            for j,(y,xr,zr,z0) in enumerate(sections):
                row=[]
                for i in range(33):
                    a=pi*(i/32-.5+int(reverse))
                    fold=(.009 if guard else .044)*(sin(a*11+y*8)+.58*sin(17*a-4*y))
                    tension=sin(66*y+3*cos(3*a)+a*2)*exp(-((y-1.14)/.091)**2)
                    if not guard:fold+=.041*tension
                    shade=(1+fold*2.35)*(1-.27*exp(-((y-1.08)/.04)**2))
                    if self.role in ('thief','militia','courier','guard','noble','priest'):
                        shade*=1-.30*smooth((y-1.313)/.092)
                    if self.role in ('thief','militia','courier','merchant'):
                        shade*=1-.29*exp(-((xr*sin(a)-.624*(y-1.25))/.036)**2)
                    u=.5+.494*sin(a)
                    p=(xr*sin(a)*(1+fold),y,z0+zr*cos(a)*(1+fold))
                    row.append((p,u,min(1,(1.488-y)/.427),shade))
                rows.append(row)
            self.grid(self.main if reverse else self.panel,rows,torso)
        hem={'priest':.114,'noble':.14,'citizen':.241,'artisan':.274,'merchant':.184}[self.role] if self.long else {
            'guard':.747,'militia':.707,'thief':.626,'noble':.506,'merchant':.591,
            'courier':.808,'artisan':.811}.get(self.role,.672+.058*(self.seed%3))
        if self.cut=='jerkin':hem=.789
        if self.cut=='coat':hem=.548
        if self.kid and self.long:hem=.337
        width=(.324 if fem else .301) if self.long else .225
        if self.kid and self.long:width=.282
        if self.role=='noble' and self.long:width=.367
        if self.role=='thief':width=.203
        depth=.29 if self.long else .182
        # Map edging and apron onto the VERY SAME garment grid. Matching seams
        # remain watertight when the hips and legs turn in different directions.
        rows=[]
        for j,t in enumerate(np.linspace(0,1,25)):
            y=hem+(1.048-hem)*t
            xr=np.interp(y,[hem,.927,1.048],[width,.193,w+.006])
            zr=np.interp(y,[hem,.927,1.048],[depth,.149,.115])
            row=[]
            for i,a in enumerate(np.linspace(-pi,pi,65)):
                ripple=(.077-.033*t)*(.72*sin(13*a+1.6*t)+.52*sin(9*a-3*t)+.31*cos(19*a+t))
                r=1+ripple
                fall={'thief':.122*cos(a)-.048*sin(a),'courier':.049*sin(a+.5),
                      'merchant':.033*cos(2*a),'noble':.038*cos(a),'guard':.025*cos(4*a)}.get(self.role,0.)
                p=(xr*r*sin(a),y+(fall+.012*sin(a*6)+.01*sin(3*a))*(1-t)**3,zr*r*cos(a))
                row.append((p,i/64,1-t,(.98+2.55*ripple)*(1-.38*t**10)))
            rows.append(row)
        apron=self.long and not self.kid and self.role in ('artisan','merchant','citizen')
        def patch(mat,lo,hi,start,end,tiles=1):
            section=[]
            for j in range(lo,hi+1):
                section.append([(p,1-abs(((i-start)*tiles/(end-start)+(.5 if tiles>1 else 0))%2-1),1-(j-lo)/(hi-lo),shade)
                                for i,(p,_,_,shade) in enumerate(rows[j]) if start<=i<=end])
            self.grid(mat,section,skirt,start==0 and end==64)
        edge=1 if self.long else 3
        patch(self.edge,0,edge,0,64,8 if self.long else 4)
        # Rolled hem follows the same deformed seam, including in a stride.
        for j in (0,edge):
            self.tube(self.gold if self.rich else self.dark,[(*q[0],.0029) for q in rows[j]],skirt,6,1)
        if apron:
            patch(self.main,edge,4,0,64,4)
            patch(self.drape,4,24,0,25)
            patch(self.drape,4,24,39,64)
            patch(self.leather if self.role=='artisan' else fabric('ffeed5','wool'),4,24,25,39)
            for i in (25,39):
                self.tube(self.dark if self.role=='artisan' else self.linen,[(*row[i][0],.004) for row in rows[4:]],skirt,7,1)
            if self.role!='artisan':
                # Embroidered apron facing over the last few centimetres.
                for j in (4,5):
                    for k in range(25,40):
                        (x,y,z),u,v,c=rows[j][k]
                        rows[j][k]=((x*1.009,y,z*1.009),u,v,c)
                patch(band(7 if self.role=='merchant' else 6),4,5,25,39,2)
        else:
            patch(self.main if self.role=='noble' else self.drape,edge,24,0,64,2 if self.long else 4)
        # Under collar, shaped standing collar and bound lip.
        self.lathe(armour(1) if guard else self.linen,[(1.435,.08,.069),(1.461,.087,.075),(1.497,.073,.07),
                               (1.514,.071,.068),(1.512,.048,.046)],'spine',40,3,.018)
        if self.role in ('thief','courier'):
            high=self.role=='thief'
            # Wrapped cowl. Sloped, offset folds turn into the knot at the left.
            def wrap(p,a,t):
                gather=sin(t*7*pi+.9*sin(2*a))*(sin(pi*t)**.6)
                r=1+.057*gather
                drop=-.078*(1-t)*cos(a+.42)+.014*sin(a*2+5*t)
                return (p[0]*r,p[1]+drop,p[2]*r),.94+.18*gather
            self.lathe(self.main,[(1.367,.164,.146),(1.398,.186,.148),
                    (1.444,.183,.137),(1.485,.135,.108),(1.529 if high else 1.506,.106,.093),
                    (1.537 if high else 1.515,.081,.08),(1.51,.059,.054)],'spine',48,5,.028,
                    modify=wrap,repeat=2)
            self.lathe(band(6,'ae9270') if self.role=='courier' else self.dark,
                       [(1.366,.171,.152),(1.382,.186,.159)],'spine',48,3,.028,
                       modify=lambda p,a,t:wrap(p,a,t*.09),repeat=4)
        if self.role=='merchant' or (self.role=='citizen' and self.kid and self.woman):
            # Flat linen collar, curved rather than a second shoulder shell.
            for side in (-1,1):
                self.ribbon(band(7) if self.role=='merchant' else self.linen,
                    [(side*.117,1.463,.066,.026),(side*.087,1.433,.103,.039),
                     (side*.064,1.398,.128,.036),(side*.028,1.348,.148,.01)],torso,5,9,.008)
        if self.role=='priest':
            cape=self.main
            def cape_fold(p,a,t):
                # Side and back hang lower. Pull tight at the collar.
                pleat=sin(10*a+1.5*t)+.62*sin(16*a-t)
                drop=(-.066*cos(a)-.009*sin(3*a))*(1-t)**1.6
                f=1+.031*pleat
                return (p[0]*f,p[1]+drop,p[2]*f),.98+.091*pleat
            self.lathe(cape,[(1.277,.277,.157),(1.33,.268,.157),(1.396,.249,.149),
                      (1.454,.204,.125),(1.502,.093,.081),(1.499,.059,.061)],'spine',64,3,.018,
                      modify=cape_fold,repeat=2)
            self.lathe(self.trim,[(1.273,.28,.163),(1.311,.276,.164)],'spine',64,3,.018,
                      modify=lambda p,a,t:cape_fold(p,a,.14*t),repeat=4)
            self.lathe(self.trim,
                       [(1.474,.113,.104),(1.49,.104,.094),(1.513,.084,.081),
                        (1.512,.071,.07)],'spine',48,2,.027,repeat=2)
        if self.role=='noble':
            # Pleated fan collar with a shallow V. No shoulder cape.
            def fan(p,a,t):
                k=cos(28*a)
                return (p[0],p[1]-(1-t)*(.11*max(0,cos(a))**4+.009*k),p[2]),.91+.088*k
            self.lathe(band(7),[(1.446,.17,.162),(1.472,.143,.129),(1.504,.087,.08),
                        (1.512,.075,.074)],'spine',112,3,.01,modify=fan,repeat=2)
        if guard:self.cuirass()
        if self.role in ('priest','citizen') and (not self.kid or self.woman):
            # Wrapped woven waist sash and asymmetric hanging tie.
            self.lathe(self.drape,[(1.018,w+.026,.13),(1.041,w+.029,.134),
                     (1.067,w+.019,.125),(1.091,w+.02,.123),(1.101,w+.009,.117)],torso,48,3,.019,
                     modify=lambda p,a,t:((p[0],p[1]+.017*sin(a+2*t),p[2]),.89+.12*cos(11*t+a)))
            for side in (-1,1):
                self.ribbon(self.main,[(-.078,1.062,.119,.028),(-.086,1.01,.136,.036),
                   (-.09+.033*side,.891,.169,.039),(-.104+.044*side,.786+.041*side,.183,.033)],skirt,4,7,.008)
            return
        # Waist leather and brass double frame.
        self.lathe(self.belt,[(1.033,w+.024,.126),(1.04,w+.025,.127),(1.093,w+.017,.119),(1.096,w+.014,.117)],torso,48,2,repeat=2)
        self.tube(self.gold,[(-.031,1.043,.128,.004),(.031,1.043,.131,.004),
                  (.031,1.091,.126,.004),(-.031,1.091,.124,.004),(-.031,1.043,.128,.004)],torso,8,1)
        self.tube(self.gold,[(0,1.064,.129,.003),(.036,1.064,.129,.003)],torso,6)


    def cuirass(self):
        # Central ridge, cutaway arm holes, rolled neck and projecting waist lames.
        w=self.waist
        from mesh import curve
        sections=curve([(1.099,w+.012,.122),(1.146,w+.016,.137),
             (1.22,.179,.152),(1.313,.19,.16),(1.382,.185,.147),
             (1.431,.149,.121),(1.457,.115,.105)],3)
        rows=[]
        for j,(y,xr,zr) in enumerate(sections):
            t=j/(len(sections)-1)
            row=[]
            for i in range(65):
                a=tau*(i/64-.5)
                c=cos(a)
                ridge=max(c,0)**33
                lift=.04*(1-abs(c))*(1-t)**4
                neckline=(.043*c**4+.092*sin(a)**6)*t**3
                p=(xr*sin(a),y+lift-neckline,zr*c+.018*ridge*(.56+.44*sin(t*pi)))
                row.append((p,i/64,1-t,.96+.08*ridge-.21*(1-t)**6))
            rows.append(row)
        self.grid(armour(0),rows,torso,True)
        for j in (0,-1):
            self.tube(self.iron,[(*q[0],.004) for q in rows[j]],torso,8,1)
        for i in [20,23,26,29,35,38,41,44]:
            p=rows[-3][i][0]
            self.orb(self.iron,p,(.005,.005,.005),torso,8,5)
        for s in (-1,1):
            self.ribbon(band(1),[(s*.125,1.457,.063,.018),(s*.12,1.407,.102,.018),
                   (s*.111,1.357,.131,.018),(s*.103,1.334,.145,.019)],torso)
            self.orb(self.gold,(s*.104,1.339,.148),(.007,.007,.004),torso,10,5)
        for i in range(2):
            y=1.124+i*.049
            self.lathe(self.iron,[(y-.002,w+.022,.136),(y+.002,w+.025,.14),
                      (y+.005,w+.024,.139)],torso,48,1,modify=lambda p,a,t:
                          ((p[0],p[1]-.025*cos(a)**6,p[2]+.021*max(0,cos(a))**10),.80))
            self.lathe(armour(0),[(y,w+.021,.135),(y+.007,w+.024,.139),
                      (y+.054,w+.028,.145)],torso,48,2,modify=lambda p,a,t:
                          ((p[0],p[1]-.025*cos(a)**6,p[2]+.021*max(0,cos(a))**10),1-.2*t**3))
        self.lathe(self.main,[(1.413,.143,.119),(1.446,.148,.13),
                   (1.482,.112,.107),(1.511,.084,.086),(1.503,.057,.059)],
                   'spine',48,4,.036,modify=lambda p,a,t:
                       ((p[0],p[1]-.043*(1-t)*cos(a+.32)+.01*sin(3*a+9*t),p[2]),.92+.075*sin(12*t)))
        # Tail pinned at one side, leaving most of the plate visible.
        self.ribbon(self.main,[(-.068,1.461,.119,.033),(-.082,1.397,.147,.046),
                    (-.071,1.341,.168,.041),(-.11,1.26,.154,.03)],torso,5,8,.009)
        self.orb(self.gold,(-.078,1.407,.156),(.013,.014,.006),torso,12,6)

    def arms(self):
        for s,side in [(1,'.L'),(-1,'.R')]:
            upper,fore,hand='arm'+side,'fore'+side,'hand'+side
            def sleeve(p):
                if p[1]>1.405:return blend(upper,'spine',(p[1]-1.405)/.09)
                return blend(fore,upper,(p[1]-1.075)/.147)
            def part(mat,points,w=sleeve,grain=.045,n=24,steps=2,modify=None,tiles=1):
                self.lathe(mat,[(y,r,d,z,x*s) for y,r,d,z,x in points],w,n,steps,grain,
                           modify=modify,repeat=tiles)
            big=.072 if self.role=='noble' else .061
            def creases(p,a,t):
                x,y,z=p
                # Compression fans at bent elbow and above the wrist band.
                pinch=exp(-((y-1.15)/.078)**2)+.84*exp(-((y-1.0)/.048)**2)
                k=107*y+2.9*sin(a+.2*s)+.46*cos(3*a+12*y)
                fold=(.73*sin(k)-.34*cos(2*k))*pinch
                pleat=sin(9*a+3*t+2*s)*exp(-((y-1.29)/.135)**2)
                r=.0088*fold+.0057*pleat
                shade=1+.205*fold+.102*pleat-.23*exp(-((y-.963)/.021)**2)
                fit=1
                if self.braced:fit-=.23*(1-smooth((y-1.084)/.037))
                if self.role=='noble' or self.soldier:fit-=.22*smooth((y-1.218)/.05)
                cx=s*np.interp(y,[.951,1.123,1.356,1.468],[.25,.234,.204,.142])
                cz=np.interp(y,[.951,1.123,1.356,1.468],[.056,-.017,-.006,0])
                return (cx+(x-cx+r*sin(a))*fit,y+.004*pinch*cos(k),cz+(z-cz+r*cos(a))*fit),shade
            pattern=[(.9,.033,.04,.075,.25),(.951,.04,.046,.056,.25),
                   (.98,.06,.067,.047,.247),(1.017,.063,.069,.033,.244),
                   (1.068,.057,.063,.009,.24),(1.123,.06,.071,-.017,.234),
                   (1.154,.058,.064,-.022,.232),(1.199,.073,.08,-.019,.224),
                   (1.271,big,big+.007,-.014,.213),(1.356,big+.005,big+.015,-.006,.204),
                   (1.411,big,big+.01,0,.19),(1.449,.064,.073,0,.172),
                   (1.46,.036,.045,0,.152),(1.463,.006,.008,0,.142)]
            if self.rolled:
                # The anatomical hand includes a continuous forearm up to the cuff.
                if not hasattr(self,'make_hand'):
                    part(self.skin,[(.9,.023,.03,.075,.251),(.94,.029,.031,.061,.249),
                           (1.026,.04,.044,.025,.244),(1.088,.048,.05,-.004,.237),
                           (1.14,.044,.047,-.02,.234),(1.172,.043,.047,-.021,.232)],sleeve,.002)
                pattern=pattern[5:]
                part(self.linen,[(1.079,.048,.051,.002,.237),(1.087,.059,.064,.001,.237),
                        (1.103,.06,.066,-.003,.236),(1.121,.056,.059,-.012,.235),
                        (1.131,.066,.071,-.015,.234),(1.157,.071,.074,-.019,.232),
                        (1.168,.053,.056,-.02,.232)],sleeve,.03,32,3,
                        lambda p,a,t:((p[0],p[1]+.012*sin(a+t*4),p[2]),.89+.14*cos(10*t)))
            else:
                part(band(7) if self.role=='noble' else self.edge,[(.901,.042,.049,.073,.251),(.93,.047,.055,.064,.251),
                     (.967,.053,.061,.054,.25)],fore,.011)
            if self.role=='priest':
                # Wide bell sleeve, cut back at the thumb.
                def bell(p,a,t):
                    return (p[0],p[1]-.077*(1-t)**3*(1-cos(a)),p[2]),.93+.06*cos(8*a)
                part(self.drape,[(.979,.084,.117,.037,.259),(1.038,.084,.107,.021,.251),
                     (1.17,.078,.09,-.021,.233),(1.314,.073,.082,-.012,.212),
                     (1.404,.055,.062,0,.19),(1.436,.023,.026,0,.161)],sleeve,.052,40,4,bell)
                part(self.trim,[(.975,.087,.12,.037,.259),(1.025,.086,.115,.024,.254)],
                     sleeve,.028,40,3,lambda p,a,t:bell(p,a,t*.17),2)
            part(self.sleeve,pattern,sleeve,.019,32,4,creases)
            if self.braced:
                part(self.leather,[(.963,.058,.067,.055,.248),(1.009,.069,.078,.033,.245),
                     (1.045,.066,.075,.018,.241),(1.09,.07,.08,.003,.237)],fore,.012)
                for y,z,r,x in [(.965,.051,.062,.248),(1.06,.009,.07,.239)]:
                    part(band(1),[(y,r,r+.011,z,x),(y+.027,r+.003,r+.014,z-.009,x-.002)],fore,.003,24,2,tiles=2)
            if self.soldier:
                steel=self.role=='guard'
                # Close-fitting mail under two sloped plates. Slim upper arm is visible below.
                part(armour(1) if steel else armour(2),[(1.205,.069,.085,-.014,.225),
                    (1.288,.073,.089,-.011,.212),(1.372,.071,.087,-.003,.197),
                    (1.43,.048,.065,0,.177),(1.456,.013,.023,0,.155)],sleeve,.005,32,3,tiles=2)
                if steel:
                    for j in range(2):
                        y=1.297+j*.06
                        x=.214-.013*j
                        def slope(p,a,t):
                            return (p[0],p[1]-.017*s*sin(a)*(1-t),p[2]),1-.24*t**3
                        rows=[(y,.074,.093,-.01,x),(y+.009,.079,.098,-.01,x),
                           (y+.048,.076,.097,-.003,x-.009),(y+.081,.061,.077,0,x-.02)]
                        if j:rows+=[(1.467,.039,.055,0,.161),(1.472,.003,.005,0,.143)]
                        part(armour(0),rows,sleeve,.002,32,3,slope)
                        part(self.iron,[(y-.002,.074,.094,-.01,x),(y+.003,.079,.099,-.01,x),
                             (y+.006,.078,.099,-.01,x)],sleeve,0,32,1,
                             lambda p,a,t:slope(p,a,t*.07))
                        for a in (.53,1.57,2.61):
                            self.orb(self.gold,(s*(x+.079*sin(a)),y+.018-.023*sin(a),-.01+.098*cos(a)),
                                     (.0048,.0048,.0048),sleeve,8,4)
            elif self.role=='noble' and self.outfit=='classic':
                def puff(p,a,t):
                    q=sin(12*a+.9*sin(4*t))*sin(t*pi)**.55
                    return (p[0]+.007*q*sin(a),p[1],p[2]+.007*q*cos(a)),.98+.19*q
                part(self.main,[(1.241,.064,.078,-.015,.218),(1.283,.083,.094,-.011,.217),
                      (1.331,.083,.099,-.008,.208),(1.41,.069,.089,0,.185),
                      (1.455,.044,.062,0,.157),(1.461,.004,.006,0,.141)],sleeve,.012,48,3,puff,2)
                part(self.trim,[(1.229,.072,.085,-.016,.219),(1.24,.077,.09,-.015,.218),
                     (1.266,.089,.101,-.012,.216)],sleeve,.012,32,2,tiles=2)
            if hasattr(self,'make_hand'):
                self.make_hand(s,hand)
                continue
            part(self.skin,[(.807,.012,.025,.085,.252),(.83,.021,.04,.086,.255),
                    (.862,.023,.04,.082,.254),(.907,.021,.03,.074,.25),
                    (.927,.024,.032,.068,.249)],hand,0,16)
            for k in range(4):
                z=.113-k*.018
                end=[.759,.751,.758,.774][k]
                self.tube(self.skin,[(s*.254,.839,z,.0095),(s*.256,.808,z,.009),
                         (s*.251,end+.019,z+.003,.008),(s*.24,end,z+.005,.006),
                         (s*.237,end,z+.005,.001)],hand,8,2,(1,0,0))
            self.tube(self.skin,[(s*.25,.878,.101,.014),(s*.245,.85,.124,.014),
                        (s*.237,.832,.134,.011),(s*.228,.808,.136,.008),
                        (s*.226,.806,.135,.001)],hand,8,2,(1,0,0))

    def accessories(self,strap=True):
        if strap and self.role in ('thief','courier','militia','merchant'):
            # Draped diagonal strap. Its two edges sit on the local chest ellipse.
            for back in (False,True):
                sign=-1 if back else 1
                path=[]
                for t in np.linspace(0,1,27):
                    y=1.025+.449*t
                    x=-.14+.28*t
                    w=np.interp(y,[1.025,1.094,1.232,1.38,1.474],[.169,.154,.161,.196,.206])
                    d=np.interp(y,[1.025,1.094,1.232,1.32,1.38,1.42,1.474],[.132,.12,.124,.137 if self.woman else .128,.13,.115,.081])
                    if self.outfit=='caravan':
                        d+=.016+.033*exp(-((y-1.376)/.105)**2)
                        d+=.028*exp(-((y-1.061)/.079)**2)
                    elif self.role=='merchant':d+=.021*exp(-((y-1.404)/.061)**2)
                    elif self.role in ('thief','courier'):
                        d-=.034*smooth((y-(1.404 if back else 1.298))/.042)
                    row=[]
                    for u in np.linspace(-1,1,7):
                        xx=x+.022*u
                        z=d*np.sqrt(max(.07,1-(xx/w)**2))
                        row.append(((xx,y,sign*(z+.011-.005*u*u)),t,(u+1)/2,.82+.18*(1-u*u)))
                    path.append(row)
                self.grid(self.belt,path,torso)
            if self.role in ('merchant','militia'):self.tube(self.leather,[(.14,1.46,-.069,.022,.005),(.14,1.482,-.032,.022,.005),
                      (.14,1.482,.032,.022,.005),(.14,1.46,.069,.022,.005)],torso,10,3,(0,1,0))
            clasp=(.001,1.249,.14) if self.role!='merchant' else (.074,1.366,.147)
            self.orb(self.gold,(.006,1.261,.167) if self.outfit=='caravan' else clasp,(.014,.014,.008),torso,12,8)
        if self.role not in ('noble','priest','guard','citizen') or (self.kid and not self.woman):
            x=-.154
            self.lathe(self.leather,[(.854,.042,.021,.122,x),(.866,.068,.038,.123,x),
                   (.946,.074,.045,.117,x),(1.013,.064,.034,.107,x),(1.049,.039,.02,.094,x),
                   (1.073,.03,.016,.085,x)],'hips',24,2,.025)
            self.lathe(self.dark,[(.933,.067,.045,.126,x),(.984,.076,.049,.121,x),
                      (1.026,.069,.041,.111,x),(1.031,.004,.002,.106,x)],'hips',24,2)
            self.lathe(band(0),[(.933,.068,.046,.126,x),(.967,.077,.05,.124,x)],'hips',24,2)
            self.orb(self.gold,(x,.95,.174),(.009,.012,.005),'hips',10,6)
        if self.role=='noble':
            for s in (1,-1):
                self.tube(self.gold,[(0,1.33,.148,.003),(.064*s,1.372,.143,.003),
                           (.092*s,1.407,.125,.003)],torso,7,4)
                self.orb(self.gold,(.092*s,1.407,.125),(.01,.01,.008),torso,10,5)
            self.orb(self.gold,(0,1.339,.154),(.027,.029,.01),torso)
            self.orb(solid('1c6263'),(0,1.34,.162),(.016,.02,.007),torso,12,8)
        if self.role=='guard':
            for side in (-1,1):
                x=side*.11
                self.ribbon(self.main,[(x*.84,1.04,.119,.043),(x,.90,.155,.054),
                           (x*1.16,.77,.156,.061),(x*1.19,.687,.147,.048)],skirt,5,10,.008)
        if self.role=='priest':
            for s in (-1,1):
                self.ribbon(band(5),[(s*.099,1.461,.123,.035),(s*.078,1.385,.173,.036),
                   (s*.086,1.254,.173,.035),(s*.084,1.069,.138,.034)],torso)
                self.ribbon(band(5),[(s*.084,1.069,.138,.034),(s*.1,.79,.195,.034),
                         (s*.12,.5,.244,.034),(s*.133,.331,.269,.034)],skirt)

        if self.role=='thief':
            # Open hood, arched over brow and joined to the cowl at the nape.
            rows=[]
            for t in np.linspace(0,1,21):
                row=[]
                for a in np.linspace(-pi,pi,49):
                    c=cos(a)
                    opening=smooth((c+.03)/1.03)
                    h=1.458+.255*opening**1.4
                    y=h+(1.822-h)*t
                    r=np.sqrt(max(0,1-smooth((y-1.686)/.138)**1.35))
                    x=.122*sin(a)*r*(1+.035*sin(8*a+3*t))
                    z=-.027+(.152+.037*opening)*c*r-.026*t
                    row.append(((x,y,z),a/tau+.5,1-t,.85+.09*cos(8*a+t)))
                rows.append(row)
            self.grid(self.main,rows,'head',True)
            self.tube(self.leather,[(*q[0],.0045) for q in rows[0]],'head',6,1)
        if self.role in ('noble','merchant') and not self.long and self.outfit=='classic':
            for side in [-1,1]:
                self.ribbon(self.trim,[(.15*side,1.423,.082,.012),(.118*side,1.36,.119,.012),
                    (.094*side,1.24,.104,.012),(.082*side,1.09,.096,.012)],torso)
        if self.role=='artisan' and not self.long and self.cut!='coat':
            # Separate long work apron.
            self.ribbon(self.leather,[(0,1.035,.13,.118),(0,.93,.166,.153),
                                     (0,.781,.204,.159),(0,.582,.202,.154)],skirt,5,16,.016)
