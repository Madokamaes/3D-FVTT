"""Rebuild the costumed map ensemble without rewriting the actor library."""
from pathlib import Path
import os, sys, json, hashlib
from concurrent.futures import ProcessPoolExecutor
os.environ.setdefault('OPENBLAS_NUM_THREADS','1')
ROOT=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT/'tools'/'npc-library'))
from build import expand
from townsfolk import Person
from mesh import smooth
from export_glb import export
from visage import carve
from anatomy import sculpt,swatch,shade_fittings,hand
from groom import BEARDS
from needlework import dress, prepare, roman, travel_belt, sling

textures=ROOT/'assets/npc-library/fine'
out=ROOT/'artifacts/cast'
common="""luc-caravan militia mara-kaftan boy-yelek baker deacon girl-entari
 fletcher-workshop clerk-caravan smith-yelek street-01-yelek street-02-yelek herbalist-entari
 street-03-entari scribe-court miller weaver-workshop abbess docker red-watch-02-watch
 tailor pupil envoy red-watch-01-watch healer reader red-watch-03-watch informant-street
 bosun-watch notary-kaftan potter-workshop florist-caravan midwife-entari captain-watch
 carver-workshop porter-yelek apprentice-yelek host-caravan patron-court""".split()
# The city is cosmopolitan by design. The profession determines the objects
# worn and carried. Neither face index nor gender chooses a costume tradition.
roles="""alumna 33 citizen entari none braid slim 235166
scholar 12 citizen yelek none close regular 643a3e
novice 46 citizen yelek cap waves slim 214e61
junior 44 citizen yelek none crop regular 5d5059
astronomer 38 merchant kaftan wrap recede stooped 204273
cartographer 50 merchant kaftan none curl regular 345749
lecturer 32 noble kaftan none bun round 723e47
physician 35 merchant entari kerchief tail flared 296554
binder 39 artisan workshop none bun regular 435b78
keeper 37 citizen entari none close lanky 9c8f6f
court-reader 34 noble kaftan kerchief braid regular 543472
astrologer 2 merchant kaftan turban recede regular 3a3257
legate 6 merchant kaftan none close athletic 993634
interpreter 51 merchant entari none bun regular 3a5f64
prior 36 priest orthodox kalimavkion close broad 412437
cantor 0 citizen entari cap waves slim 57223b
believer 41 citizen entari kerchief bun regular 355676
pilgrim 15 merchant kaftan none crop stocky 865338
lampman 55 artisan yelek cap recede stooped 6b4322
mosaicist 40 artisan workshop kerchief bun regular 25625f
linenkeeper 23 citizen entari kerchief braid stooped 4a8888
plumber 16 artisan workshop wrap close athletic 74462c
lockmaster 1 merchant kaftan wrap close stocky 42506d
clockmaker 17 artisan workshop none recede lanky 60443a
tinker 22 citizen yelek none braid slim 347270
herald 8 citizen entari none close athletic 722d2e
assessor 24 merchant kaftan none close athletic a08961
pilot 49 citizen yelek none sweep regular 254361
dyer 14 artisan workshop none crop broad 315c76
goldsmith 21 artisan yelek cap tail regular 683553
customs 25 merchant kaftan turban crop regular 644642
bookseller 52 merchant kaftan none braid slim 76404d
clothier 58 merchant entari kerchief bun regular 334451
mariner 29 merchant kaftan none close broad 204860"""
def specs():
    read=lambda p:json.loads((ROOT/p).read_text(encoding='utf8'))
    table=expand(read('assets/npc-library/townsfolk.json'))
    jobs={name:table[name] for name in common}
    # Bring the archive pupils into the same academic dress as the wings.
    jobs['pupil'].update(outfit='yelek',headwear='none',hair='sweep',dye='234361',sleeves='long')
    jobs['reader'].update(outfit='kaftan',headwear='none',dye='2a5766')
    jobs['deacon'].update(outfit='orthodox',headwear='none')
    jobs['abbess'].update(outfit='orthodox',headwear='kerchief')
    jobs.update(expand(read('tools/constantinople/rooms/hosts.json')))
    groups=[]
    for line in roles.splitlines():
        id,f,role,cut,hat,hair,build,dye=line.split()
        values=dict(id=id,face=int(f),role=role,outfit=cut,headwear=hat,hair=hair,build=build,dye=dye)
        if id in ('junior','novice'):values.update(age='child',sex='m' if id=='junior' else 'f')
        if id in ('keeper','cantor','herald'):values['seed']=1511+2*len(groups)
        if id in ('prior','mariner','lockmaster'):values.update(color='ink')
        groups.append(values)
    jobs.update(expand(dict(seed=15311215,wardrobe='bosphorus',groups=groups)))
    return jobs

class Resident(Person):
    travel_belt=travel_belt
    make_hand=hand

    def __init__(self,name,recipe):
        self.id=name
        self.common=name not in ('divan','diocese','rector','salon')
        if self.common:
            self.extra_textures={'dermis':textures/('dermis-%s.jpg'%recipe['face']),'cornea':textures/'cornea.jpg'}
            self.texture_aliases={'brows':'hair','beard':'hair'}
        else:
            key='portrait-%s'%recipe['face']
            self.extra_textures={key:textures/(key+'.jpg')}
        super().__init__(recipe)
        self.extra_textures.update({k:textures/(k+'.jpg') for k in self.parts if k.startswith('brocade')})
    def head(self):
        prepare(self)
        if self.common:sculpt(self)
        else:carve(self)
    def accessories(self,strap=True):
        if strap and self.role in ('militia','merchant'):
            super().accessories(strap=False)
            if self.role=='militia':sling(self,self.belt)
        else:super().accessories(strap=strap)

    def shape(self,p,bones=None):
        # Move the whole skull, hair, headwear and joint together *after*
        # body shaping. Only the flexible skin of the neck takes a blend.
        x,y,z=super().shape(p)
        if bones is None:weight=float(p[1]>1.5)  # head pivot on the 15-joint rig
        elif isinstance(bones,str):weight=float(bones=='head')
        else:weight=bones.get('head',0.)
        forward=.002 if self.common else .0085
        return x,y+self.head_shift*weight,z+forward*self.scale*weight
    def costume(self):
        before=self.garment_start={key:len(v) for key,(v,_,_) in self.parts.items()}
        if self.id in ('legate','assessor','pilgrim','herald','cantor'):roman(self)
        else:super().costume()
        if self.common and self.id in ('keeper','court-reader','legate','assessor','herald','deacon','abbess',
                'prior','astronomer','lecturer','astrologer','pupil','alumna','novice','junior','mariner','envoy'):
            # Wear the tunic *inside* the mantle. Leave the original neck
            # opening for wearers of the same cut without the outer layer.
            for key,(verts,_,_) in self.parts.items():
                for i in range(before.get(key,0),len(verts)):
                    (x,y,z),uv,col,bones=verts[i]
                    if not 1.36<y<1.55:continue
                    if self.id in ('legate','assessor','herald','keeper','court-reader'):
                        # Keep the points of the sleeves inside the mantle
                        # where the cloth gathers on the unclasped side.
                        tuck=smooth((abs(x)-.097)/.076)*smooth((y-1.365)/.078)
                        x*=1-.072*tuck
                        z*=1-.081*tuck
                        y-=.013*tuck
                    k=smooth((.171-abs(x))/.077)*smooth((y-1.36)/.115)
                    verts[i]=((x,y-(.019+.017*smooth((z+.05)/.115))*k,z),uv,col,bones)
        dress(self)
        # Fit the inner shoulder slope, lining and piping together. Measure
        # the dressed throat in front, away from the lifted back of a hood.
        rim=[]
        for key,(verts,_,_) in self.parts.items():
            for i in range(before.get(key,0),len(verts)):
                (x,y,z),uv,col,bones=verts[i]
                if not 1.355<y<1.58 or abs(x)>.23 or abs(z)>.18 or bones=='head':continue
                t=smooth((y-1.355)/.114)*smooth((1.526-y)/.043)
                t*=smooth((.23-abs(x))/.134)*smooth((.18-abs(z))/.068)
                y+=.007*t-.004*smooth((z+.025)/.097)*smooth((y-1.483)/.028)*smooth((1.58-y)/.041)
                verts[i]=((x,y,z),uv,col,bones)
                if abs(x)<.012 and .029<z<.139 and 1.43<y<1.54:
                    rim.append(super().shape((x,y,z))[1])
        chin=super().shape((0,getattr(self,'chin',1.531),.076))[1]
        # Leave clearance when looking down. Long beards can overhang the
        # garment, but raising their entire length recreates a long neck.
        beard=BEARDS.get(self.id,('',0,0))[2]
        clearance=(.026 if self.kid else .0275 if self.woman else .029)+min(.009,.00055*beard)
        if self.id in ('keeper','legate','herald','assessor','court-reader'):clearance-=.002
        if self.id in ('divan','diocese'):clearance=.037
        gap=(chin-max(rim))/self.scale
        self.head_shift=self.scale*max(-.023,min(.005,clearance-gap))
        if self.common:shade_fittings(self)

def one(pair):
    name,spec=pair
    npc=Resident(name,spec)
    data=export(npc)
    dest=out/(name+'.glb')
    dest.write_bytes(data)
    model=dict(sha256=hashlib.sha256(data).hexdigest(),height=round(spec['height']*.823,4))
    return dict(id=name,file=dest.name,model=model,recipe=spec,triangles=npc.count)

if __name__=='__main__':
    if sys.argv[1:]==['--swatches']:
        print(json.dumps([swatch(i) for i in range(60)]))
        sys.exit(0)
    out.mkdir(parents=True,exist_ok=True)
    jobs=specs()
    selection=sys.argv[1:] or list(jobs)
    index=out/'catalog.json'
    old={m['id']:m for m in json.loads(index.read_text())['models']} if index.exists() else {}
    with ProcessPoolExecutor(max_workers=min(6,len(selection))) as pool:
        for item in pool.map(one,[(id,jobs[id]) for id in selection]):
            print(item['id'],item['triangles'],flush=True)
            old[item['id']]=item
    index.write_text(json.dumps(dict(models=[old[id] for id in jobs if id in old])),encoding='utf8')
