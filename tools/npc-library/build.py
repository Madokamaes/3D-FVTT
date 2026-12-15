"""Build a reproducible collection of independent Townsfolk GLBs for 3DFVTT."""
from argparse import ArgumentParser
import hashlib
import json
import random
import re
import time
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
from townsfolk import Person, ROLES
from portrait import HAIR
from collections import Counter
from identity import ELDERS, FRAMES, CHILD_FRAMES, faces_for, hair_colors
from export_glb import ASSETS, ROOT, export

STYLES=['crop','sweep','waves','bob','bun','braid','close','recede','curl','tail']
DYES=['385555','8d4a36','6b7853','405582','813746','af784e','73634e','49415a']
CUTS={'citizen':[3,14,13], 'merchant':[1,2,9],'noble':[1,8,9],'artisan':[12,14],'militia':[5,7]}
IDENTITY=('sex','age','height','build','face','hair','color','seed')
SLUG=re.compile('[a-z0-9][a-z0-9_-]{0,62}')

def stable(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':')).encode()).hexdigest()

# Cast lists for this campaign. They affect face selection only.
OCCASIONAL=({14,20,27,40,43,47},{16,22,26,31,38,39,45})

def resolve(row,seed,usage,pairs,casting,wardrobe):
    r=random.Random(seed)
    sex=row.get('sex',r.choice(['m','f']))
    age=row.get('age','adult')
    kid=age=='child'
    role=row['role']
    if sex not in ('m','f') or age not in ('adult','child') or role not in ROLES:
        raise ValueError(row)
    if kid and role not in ('citizen','courier','merchant','noble','artisan'):
        raise ValueError('儿童预设仅使用日常角色')
    if not kid and 'sex' not in row:
        other='m' if sex=='f' else 'f'
        if 'face' in row:
            if row['face'] in faces_for(other,age):sex=other
        elif min(usage[i] for i in faces_for(other,age))<min(usage[i] for i in faces_for(sex,age)):
            sex=other
    faces=faces_for(sex,age)
    frames=CHILD_FRAMES if kid else tuple(FRAMES)
    build=row.get('build',r.choice(frames))
    if build not in FRAMES:raise ValueError(build)
    # Reserve explicit assignments before drawing. Use every compatible face
    # once before repeating, then prefer a different body for reused heads.
    f=row.get('face')
    if 'face' not in row:
        def rank(i):
            penalty=0
            if casting=='constantinople':
                # Encourage a 13:1:1 mix while unique compatible faces last.
                group=next((g for g in OCCASIONAL if i in g),None)
                if group:
                    penalty=15*sum(usage[k] for k in group)+7-sum(usage.values())
            return usage[i],penalty,pairs[i,build]
        f=min(r.sample(faces,len(faces)),key=rank)
        usage[f]+=1
    if type(f) is not int or f not in faces:raise ValueError(f'脸号与人物不匹配 {f} {sex} {age}')
    colors=hair_colors(f)
    hairstyles=['crop','sweep','waves'] if sex=='m' else ['waves','bob','bun','braid']
    if not row.get('hat'):hairstyles+=['close','curl','tail']
    if sex=='m' and f in ELDERS and not row.get('hat'):hairstyles+=['recede','recede']
    if role=='thief':hairstyles=STYLES[:3]
    hair=row.get('hair',r.choice(hairstyles))
    h=r.uniform(1.16,1.39) if kid else r.uniform(1.67,1.86) if sex=='m' else r.uniform(1.57,1.76)
    h+=FRAMES[build].stature*(.65 if kid else 1.)
    panel,dye=ROLES[role]
    spec=dict(sex=sex,age=age,role=role,seed=seed,face=f,build=build,height=round(h,3),
              color=r.choice(colors),hair=hair,hat=False,cut='auto',sleeves='auto',panel=r.choice(CUTS.get(role,[panel])),
              dye=dye if role in ('guard','priest','thief') else r.choice(DYES))
    from wardrobe import dress
    spec.update(dress(row,role,sex,kid,wardrobe,r))
    for k,v in row.items():
        if k not in spec: raise ValueError(f'Unknown appearance field {k}')
        spec[k]=v
    if not (type(f) is int and f in faces and spec['build'] in FRAMES and hair in STYLES and spec['color'] in HAIR and
            re.fullmatch('[a-fA-F0-9]{6}',spec['dye']) and type(spec['hat']) is bool and
            type(spec['panel']) is int and 0<=spec['panel']<16 and type(spec['seed']) is int and spec['seed']>=0
            and (1.05<=spec['height']<=1.48 if kid else 1.45<=spec['height']<=2.05)):
        raise ValueError(spec)
    if spec['sleeves']!='auto' and (spec['sleeves'] not in ('rolled','long') or role not in ('artisan','citizen','merchant','courier')):
        raise ValueError('袖长可用于工匠、市民、商人、信使')
    if spec['cut']!='auto' and (spec['cut'] not in ('jerkin','coat','gown') or role not in ('citizen','merchant','artisan','noble')):
        raise ValueError('短衣、及膝衣、长裙可用于市民、商人、工匠、贵族')
    if role=='thief' and (spec['hat'] or hair not in STYLES[:3]):
        raise ValueError('兜帽使用短发且不另戴帽子')
    return spec

def expand(plan):
    wardrobe=plan.get('wardrobe','classic')
    if wardrobe not in ('classic','bosphorus'):raise ValueError(wardrobe)
    casting=plan.get('casting','constantinople')
    if casting not in ('constantinople','all'):raise ValueError(casting)
    all_specs={}
    usage=Counter()
    pairs=Counter()
    for g in plan['groups']:
        if 'face' in g and not g.get('samePerson'):
            usage[g['face']]+=g.get('count',1)
    jobs={}
    for group in plan['groups']:
        fields=group.copy()
        count=fields.pop('count',1)
        base=fields.pop('id')
        source=fields.pop('samePerson',None)
        if type(count) is not int or count<1:raise ValueError('count')
        if source and source not in jobs:raise ValueError(f'Unknown earlier identity {source}')
        for i in range(count):
            key=base if count==1 else f'{base}-{i+1:02}'
            if not SLUG.fullmatch(key) or key in jobs:raise ValueError(key)
            seed=int(stable([plan['seed'],key])[:8],16)
            jobs[key]=(source,fields,seed)
    # Place fixed faces, then fixed sexes, before filling mixed crowds. Reordering
    # independent groups cannot change the assignment. Resolve costumes last.
    def priority(key):
        _,row,seed=jobs[key]
        return 'face' not in row,'sex' not in row,seed,key
    for key in sorted((k for k in jobs if not jobs[k][0]),key=priority):
        _,fields,seed=jobs[key]
        spec=resolve(fields,seed,usage,pairs,casting,wardrobe)
        pairs[spec['face'],spec['build']]+=1
        all_specs[key]=spec
    for key,(source,fields,seed) in jobs.items():
        if not source:continue
        if any(fields[k]!=all_specs[source][k] for k in IDENTITY if k in fields):
            raise ValueError(f'samePerson 不能覆盖原身份 {source}')
        fields={**{k:all_specs[source][k] for k in IDENTITY},**fields}
        all_specs[key]=resolve(fields,seed,usage,pairs,casting,wardrobe)
    return {k:all_specs[k] for k in jobs}

def build_one(job):
    name,spec,folder,root=job
    npc=Person(spec)
    blob=export(npc)
    sha=hashlib.sha256(blob).hexdigest()
    path=folder/(name+'-'+sha[:12]+'.glb')
    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest()!=sha:
        temp=path.with_suffix('.part')
        temp.write_bytes(blob)
        temp.replace(path)
    clips=dict(idle='idle',walk='walk')
    if npc.role in ('guard','thief','militia'):clips.update(melee='melee')
    if npc.role=='priest':clips.update(cast='cast',heal='heal')
    model=dict(src=root+'/'+path.name,sha256=sha,height=round(spec['height']*.823,4),
               fitWidth=False,showBase=False,preciseFit=True,yaw=0,clips=clips)
    return dict(id=name,file=path.name,bytes=len(blob),triangles=npc.count,recipe=spec,model=model)

def main():
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('plan',nargs='?',type=Path,default=ASSETS/'townsfolk.json')
    parser.add_argument('--out',type=Path)
    parser.add_argument('--root',default='assets/3dfvtt/characters/townsfolk')
    parser.add_argument('--jobs',type=int,choices=range(1,9),default=2)
    parser.add_argument('--only',nargs='+')
    args=parser.parse_args()
    start=time.monotonic()
    plan=json.loads(args.plan.read_text(encoding='utf-8-sig'))
    specs=expand(plan)
    if args.only:
        specs={name:specs[name] for name in args.only}
    root=args.root.rstrip('/')
    if not re.fullmatch(r'(?:worlds|modules|assets)/[\w./-]+',root) or '..' in root:raise ValueError(root)
    folder=(args.out or ROOT/'artifacts/npc-library'/('common' if args.plan.stem=='townsfolk' else args.plan.stem)).resolve()
    folder.mkdir(parents=True,exist_ok=True)
    jobs=[(name,spec,folder,root) for name,spec in specs.items()]
    with ProcessPoolExecutor(args.jobs) as pool:
        entries=list(pool.map(build_one,jobs))
    catalog=folder/('selection.json' if args.only else 'catalog.json')
    catalog.write_text(json.dumps(dict(version=1,models=entries),indent=2,ensure_ascii=False)+'\n',encoding='utf8')
    print(f'{len(entries)} GLB | {sum(m["bytes"] for m in entries)/1048576:.1f} MiB | {time.monotonic()-start:.2f}s | {catalog}')

if __name__=='__main__':main()
