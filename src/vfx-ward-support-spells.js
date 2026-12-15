import * as T from 'three';

// Exact frozen presentation routes. No inferred recipient state or spell rules.
const ROUTES=Object.freeze({
  "absorb-elements": [
    "protection",
    "shield",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "alarm": [
    "protection",
    "rune",
    "public-area-ward",
    "actual-public-template-continuous"
  ],
  "arcane-lock": [
    "protection",
    "rune",
    "ward-weaving",
    "finite-opening"
  ],
  "aura-of-life": [
    "heal",
    "aura",
    "restoration-ascent",
    "actual-public-template-continuous"
  ],
  "aura-of-purity": [
    "heal",
    "aura",
    "restoration-ascent",
    "actual-public-template-continuous"
  ],
  "aura-of-vitality": [
    "heal",
    "aura",
    "restoration-ascent",
    "actual-public-template-continuous"
  ],
  "beacon-of-hope": [
    "protection",
    "aura",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "ceremony": [
    "bless",
    "rune",
    "ward-weaving",
    "finite-opening"
  ],
  "circle-of-power": [
    "protection",
    "aura",
    "public-area-ward",
    "actual-public-template-continuous"
  ],
  "counterspell": [
    "protection",
    "shield",
    "ward-weaving",
    "finite-opening"
  ],
  "crusaders-mantle": [
    "bless",
    "aura",
    "public-area-ward",
    "actual-public-template-continuous"
  ],
  "death-ward": [
    "protection",
    "shield",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "divine-favor": [
    "bless",
    "weapon",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "enhance-ability": [
    "bless",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "expeditious-retreat": [
    "bless",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "false-life": [
    "heal",
    "aura",
    "restoration-ascent",
    "finite-opening"
  ],
  "feather-fall": [
    "bless",
    "aura",
    "reinforcement-current",
    "finite-opening"
  ],
  "fire-shield": [
    "shield",
    "shield",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "fly": [
    "bless",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "freedom-of-movement": [
    "protection",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "hallow": [
    "protection",
    "aura",
    "public-area-ward",
    "actual-public-template-continuous"
  ],
  "healing-spirit": [
    "heal",
    "orbit",
    "restoration-ascent",
    "actual-public-template-continuous"
  ],
  "intellect-fortress-tce": [
    "protection",
    "shield",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "jump": [
    "bless",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "kinetic-jaunt": [
    "bless",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "leomunds-tiny-hut": [
    "protection",
    "shield",
    "public-area-ward",
    "actual-public-template-continuous"
  ],
  "levitate": [
    "bless",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "longstrider": [
    "bless",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "magic-circle": [
    "protection",
    "rune",
    "public-area-ward",
    "actual-public-template-continuous"
  ],
  "mordenkainens-private-sanctum": [
    "protection",
    "shield",
    "public-area-ward",
    "actual-public-template-continuous"
  ],
  "motivational-speech": [
    "bless",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "nondetection": [
    "protection",
    "shield",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "power-word-heal": [
    "heal",
    null,
    "restoration-ascent",
    "finite-opening"
  ],
  "protection-from-energy": [
    "protection",
    "aura",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "protection-from-evil-and-good": [
    "protection",
    "aura",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "protection-from-poison": [
    "protection",
    "aura",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "remove-curse": [
    "heal",
    "contact",
    "restoration-ascent",
    "finite-opening"
  ],
  "resistance": [
    "protection",
    "aura",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "spare-the-dying": [
    "heal",
    "contact",
    "restoration-ascent",
    "finite-opening"
  ],
  "spider-climb": [
    "bless",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ],
  "warding-bond": [
    "protection",
    "tether",
    "ward-weaving",
    "neutral-source-residue"
  ],
  "warding-wind": [
    "protection",
    "vortex",
    "public-area-ward",
    "actual-public-template-continuous"
  ],
  "water-walk": [
    "bless",
    "aura",
    "reinforcement-current",
    "neutral-source-residue"
  ]
});
export const WARD_SUPPORT_SPELL_IDS=Object.freeze(Object.keys(ROUTES));
export const WARD_SUPPORT_DEFERRED_IDS=Object.freeze(['gate-seal']);
export const WARD_SUPPORT_FINITE_IDS=Object.freeze(WARD_SUPPORT_SPELL_IDS.filter(id=>ROUTES[id][3]==='finite-opening'));
export const WARD_SUPPORT_AREA_IDS=Object.freeze(WARD_SUPPORT_SPELL_IDS.filter(id=>ROUTES[id][3]==='actual-public-template-continuous'));
export const WARD_SUPPORT_RESIDUE_IDS=Object.freeze(WARD_SUPPORT_SPELL_IDS.filter(id=>ROUTES[id][3]==='neutral-source-residue'));
export function wardSupportSpellId(e){const r=typeof e?.spellId==='string'&&Object.hasOwn(ROUTES,e.spellId)&&ROUTES[e.spellId];return r&&e.effect===r[0]&&e.visualVariant===r[1]?e.spellId:null;}
export const wardSupportStyle=e=>wardSupportSpellId(e)?ROUTES[e.spellId][2]:null;
export const wardSupportTemplateStage=e=>!!wardSupportSpellId(e)&&typeof e.templateId==='string'&&!!e.templateId.trim()&&!WARD_SUPPORT_AREA_IDS.includes(e.spellId);
export const wardSupportArea=e=>!!wardSupportSpellId(e)&&!!e.templateId&&WARD_SUPPORT_AREA_IDS.includes(e.spellId);
export const wardSupportResidue=e=>!!wardSupportSpellId(e)&&!e.templateId&&!e.area&&WARD_SUPPORT_RESIDUE_IDS.includes(e.spellId);
export const wardSupportContinuous=e=>wardSupportTemplateStage(e)||wardSupportArea(e)||wardSupportResidue(e);
export function wardSupportSpellRejected(e){
  if(!wardSupportSpellId(e))return false;
  return typeof e.sourceKey!=='string'||!e.sourceKey.trim()||e.sourceKey.length>512||e.spatial===false||e.geometryMasked===true
    ||(e.targetKeys!=null&&(!Array.isArray(e.targetKeys)||e.targetKeys.some(k=>typeof k!=='string'||!k.trim()||k.length>512)))
    ||(e.templateId!=null&&(typeof e.templateId!=='string'||!e.templateId.trim()||e.templateId.length>512||e.area!==true||e.spatial!==true||e.motion!==null))
    ||![undefined,'opening','sustain'].includes(e.lifecycle?.phase)
    ||(e.lifecycle?.mode==='persistent'&&(typeof e.lifecycle.key!=='string'||!e.lifecycle.key.trim()||e.lifecycle.key.length>512))
    ||(!wardSupportContinuous(e)&&e.lifecycle?.phase==='sustain');
}
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
// Absolute-age adoption preserves the exact root, buffers and cast clock. Only
// native proof may expose the already allocated neutral source/area layer.
export function bindWardSupportNativeVisual(visual,event,{age=0}={}){
  if(!wardSupportContinuous(event)||wardSupportSpellRejected(event)||event.lifecycle?.mode!=='persistent'||!visual||visual.end||!Number.isFinite(age)||age<0)return null;
  const stage=wardSupportTemplateStage(event),resumed=event.lifecycle.phase==='sustain';
  if(!stage&&!resumed&&age>=visual.duration)return null;
  let lastAge=age,endAt=null,finished=false,disposed=false;
  const root=visual.root;root.userData.lifecycle='persistent';root.userData.lifecycleKey=event.lifecycle.key;
  return{root,duration:Infinity,cues:resumed||stage?[]:visual.cues,openingDuration:resumed||stage?0:visual.duration,endingDuration:.48,
    get phase(){return endAt!==null?'ending':!resumed&&lastAge<visual.duration?'opening':'sustain';},get finished(){return finished;},
    update(t){if(disposed||!Number.isFinite(t)||t<0)return;lastAge=t;visual.update(t);const release=endAt===null?1:1-smooth((t-endAt)/.48);
      if(stage)root.visible=false;
      else root.traverse(o=>{if(o.userData.wardSustain){o.visible=release>0;o.material.opacity=(wardSupportArea(event)?.54:.24)*release*(resumed?1:smooth(t/.40));o.material.uniforms.opacity.value=o.material.opacity;}});
      if(endAt!==null&&t-endAt>=.48){finished=true;root.visible=false;}
    },
    end(reason='native-ended'){if(disposed||endAt!==null)return false;endAt=lastAge;root.userData.endReason=reason;return true;},
    dispose(){if(disposed)return;disposed=true;visual.dispose();}
  };
}
export const WARD_SUPPORT_PEAKS=Object.freeze({'ward-weaving':.073515,'public-area-ward':.084762,'reinforcement-current':.062993,'restoration-ascent':.136508});
const batch=()=>({p:[],normal:[],center:[],piece:[],ix:[]});
function solid(b,g,c,scale,j,rotation=[0,0,0],area=null){
  g.scale(...scale);g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)));
  const first=b.p.length/3,p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<p.count;i++){
    let x=c[0]+p.getX(i),z=c[2]+p.getZ(i);
    // Boundary motifs retain their authored size. Only outside vertices are
    // clipped along their center ray; fragment clipping handles concave edges.
    if(area&&!area.contains(x,z)){let lo=0,hi=1;for(let q=0;q<30;q++){const t=(lo+hi)/2;if(area.contains(c[0]+(x-c[0])*t,c[2]+(z-c[2])*t))lo=t;else hi=t;}x=c[0]+(x-c[0])*lo*.999;z=c[2]+(z-c[2])*lo*.999;}
    if(area)for(let q=0;q<12&&!area.contains(Math.fround(x),Math.fround(z));q++){x=c[0]+(x-c[0])*.99;z=c[2]+(z-c[2])*.99;}
    b.p.push(x,c[1]+p.getY(i),z);b.normal.push(n.getX(i),n.getY(i),n.getZ(i));b.center.push(...c);b.piece.push(j);
  }
  for(const i of g.index?.array??Array.from({length:p.count},(_,i)=>i))b.ix.push(first+i);g.dispose();
}
function form(id){
  if(['counterspell','remove-curse'].includes(id))return 'release';
  if(['arcane-lock','ceremony'].includes(id))return 'seal';
  if(['fly','feather-fall','levitate'].includes(id))return 'feather';
  if(['jump','longstrider','expeditious-retreat','kinetic-jaunt','water-walk'].includes(id))return 'step';
  if(id==='spider-climb')return 'clasp';
  if(id==='spare-the-dying')return 'bud';
  if(id==='leomunds-tiny-hut')return 'arch';
  if(id==='warding-wind')return 'sail';
  if(id==='mordenkainens-private-sanctum')return 'screen';
  return 'woven';
}
function motif(b,style,c,economy,residue,id,area=null,piece=0,orientation=0){
  const f=form(id),s=residue?.58:1,at=(x,y,z)=>[c[0]+x*s,c[1]+y*s,c[2]+z*s],sz=(x,y,z)=>[x*s,y*s,z*s];
  const petal=()=>new T.SphereGeometry(1,economy?6:8,3);
  const arc=()=>new T.TorusGeometry(.34,.09,3,economy?4:6,1.8);
  const add=(g,p,sc,j,r)=>solid(b,g,p,sc,piece+j,r,area);
  if(area){
    if(f==='arch')add(arc(),c,[1,.9,1],0,[0,0,.7]);
    else if(f==='sail'||f==='screen')add(petal(),c,[.16,.26,.30],0,[.3,.5,.2]);
    else if(style==='restoration-ascent')add(petal(),c,[.17,.24,.17],0,[.3,0,.3]);
    else add(arc(),c,[1,1,1],0,[Math.PI/2,0,orientation]);
    return;
  }
  if(style==='ward-weaving'||style==='public-area-ward'){
    const count=f==='seal'?2:3;
    for(let j=0;j<count;j++){const a=j*2.094;add(arc(),at(Math.sin(a)*.30,.08+Math.cos(a)*.26,Math.cos(a)*.20),sz(1,1.15,1),j,[.65,a,.5+j*1.8]);}
  }else if(style==='reinforcement-current'){
    const count=f==='clasp'?4:3;
    for(let j=0;j<count;j++){
      const a=j*Math.PI/2;
      if(f==='clasp')add(arc(),at(Math.sin(a)*.35,0,Math.cos(a)*.35),sz(.7,.7,.7),j,[Math.PI/2,0,a]);
      else add(petal(),at((j-1)*.29,(f==='step'?.05:j*.14),(j%2-.5)*.34),sz(f==='feather'?.17:.34,f==='step'?.065:.12,f==='feather'?.48:.23),j,[.15,(j-1)*.65,f==='feather'?.35:0]);
    }
  }else{
    const count=f==='bud'?1:4;
    for(let j=0;j<count;j++){const a=j*2.4;add(petal(),at(Math.sin(a)*.27,(j%3)*.16,Math.cos(a)*.27),sz(.16,.30,.20),j,[Math.sin(a)*.4,0,Math.cos(a)*.4]);}
  }
}
const COLORS={'ward-weaving':0xa8c3d6,'public-area-ward':0xbfc8aa,'reinforcement-current':0x9ccfc4,'restoration-ascent':0xd4c6a2};
const MOTION={
  'ward-weaving':'float a=exp(-t*3.5);d.x+=sin(j*2.094)*a*.16;d.z+=cos(j*2.094)*a*.14;',
  'public-area-ward':'d.y+=sin(t*.9+j)*.025;',
  'reinforcement-current':'float a=sin(clamp(t,0.,1.)*3.14159265);d.x+=(j-1.)*a*.11;d.y+=a*.08;',
  'restoration-ascent':'d.y+=smoothstep(j*.08,.8+j*.08,t)*.22;'
};
function layer(k,b,style,{residue=false,area=false}={}){
  const g=new T.BufferGeometry();for(const [name,a,n]of[['position',b.p,3],['normal',b.normal,3],['wardCenter',b.center,3],['wardPiece',b.piece,1]])g.setAttribute(name,new T.Float32BufferAttribute(a,n));g.setIndex(b.ix);
  const mesh=k.mesh(area?'ward-public-area':residue?'ward-source-residue':'source-casting-ward-support',g,{style:'mist',color:COLORS[style],hot:0xf0f2e5,clip:area}),m=mesh.material;
  mesh.userData.wardSustain=area||residue;
  m.vertexShader='attribute vec3 wardCenter;attribute float wardPiece;varying vec3 facetLocal;uniform float age;\n'+m.vertexShader.replace('void main(){vec4 q=vec4(position,1.);objectP=position;',`void main(){vec4 q=vec4(position,1.);objectP=position;facetLocal=position-wardCenter;float t=max(0.,age-.1)${residue?'*.18':''},j=wardPiece;vec3 d=q.xyz-wardCenter;${area?'d.y+=sin(t*.9+j)*.018;':form(k.event.spellId)==='release'?'float a=1.-exp(-t*3.);d.x+=sin(j*2.094)*a*.18;d.z+=cos(j*2.094)*a*.16;':MOTION[style]}q.xyz=wardCenter+d;`);
  m.fragmentShader='varying vec3 facetLocal;\n'+m.fragmentShader.slice(0,m.fragmentShader.indexOf('void main(){'))+`void main(){if(!permitted(worldP))discard;
 float rim=pow(1.-abs(dot(normalize(normalV),normalize(viewV))),1.5);
 float glow=exp(-dot(facetLocal,facetLocal)*7.);
 float a=opacity*(.28+.24*rim+.20*glow);if(a<.006)discard;
 gl_FragColor=vec4(mix(tint,hot,.17+.30*rim+.17*glow),a);
 #include <colorspace_fragment>
}`;
  m.depthTest=true;m.depthWrite=false;m.forceSinglePass=true;m.blending=T.NormalBlending;m.needsUpdate=true;mesh.frustumCulled=false;
  k.updates.push(age=>{const t=age-.1;m.opacity=residue?0:.94*smooth(t/WARD_SUPPORT_PEAKS[style])*(1-smooth((t-1.05)/1.2));mesh.visible=m.opacity>.001;});
}
// Tiny public polygons cannot retain an open arc's hole and still show a
// top face. Use the actual triangulated footprint, slightly inset per triangle;
// no inferred radius, out-of-bounds expansion or additional draw call.
function tinyAreaFacet(b,area){
  const polygon=area.points.map(([x,z])=>new T.Vector2(x,z));
  const triangles=T.ShapeUtils.triangulateShape(polygon,[]);
  let size=0;for(const [a,c,d] of triangles){const p=polygon[a],q=polygon[c],r=polygon[d];size+=Math.abs((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x))*.5;}
  if(size>=.12)return false;
  for(const [a,c,d] of triangles){
    const p=polygon[a],q=polygon[c],r=polygon[d],x=(p.x+q.x+r.x)/3,z=(p.y+q.y+r.y)/3,first=b.p.length/3;
    for(const v of [p,q,r]){b.p.push(x+(v.x-x)*.999,area.center.y+.16,z+(v.y-z)*.999);b.normal.push(0,1,0);b.center.push(x,area.center.y+.16,z);b.piece.push(0);}
    b.ix.push(first,first+1,first+2);
  }
  return true;
}
// Bounded perimeter accents plus a few inner petals, all from the actual
// public polygon. No guessed radius, no density proportional to world area.
export function wardSupportAreaSamples(k){
  const polygon=k.area.points,interior=k.area.sample(48),out=[];
  if(!interior.length)return out;
  const lengths=polygon.map((a,i)=>Math.hypot(a[0]-polygon[(i+1)%polygon.length][0],a[1]-polygon[(i+1)%polygon.length][1]));
  const perimeter=lengths.reduce((a,b)=>a+b,0),count=k.economy?8:16;
  for(let j=0;j<count;j++){
    let distance=(j+.5)*perimeter/count,i=0;while(i<lengths.length-1&&distance>lengths[i])distance-=lengths[i++];
    const a=polygon[i],b=polygon[(i+1)%polygon.length],t=distance/(lengths[i]||1),x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;
    const anchor=interior.reduce((best,p)=>Math.hypot(p.x-x,p.z-z)<Math.hypot(best.x-x,best.z-z)?p:best,interior[0]);
    const d=Math.hypot(anchor.x-x,anchor.z-z),u=Math.min(1,.18/(d||1));let c=new T.Vector3(x+(anchor.x-x)*u,k.area.center.y+.18,z+(anchor.z-z)*u);
    if(!k.area.contains(c.x,c.z))c=anchor.clone().setY(k.area.center.y+.18);
    c.wardTangent=Math.atan2(b[1]-a[1],b[0]-a[0]);
    if(out.every(p=>p.distanceTo(c)>.52))out.push(c);
  }
  for(const p of interior){if(out.length>=count+(k.economy?2:4))break;if(out.every(q=>Math.hypot(p.x-q.x,p.z-q.z)>.80))out.push(p.clone().setY(k.area.center.y+.18));}
  return out;
}
export function buildWardSupportSpellVisual(k){
  const id=wardSupportSpellId(k.event);if(!id)return false;const style=wardSupportStyle(k.event);
  k.duration=2.5;k.root.userData.wardSupportSpell=id;k.root.userData.wardSupportStyle=style;k.root.userData.wardSupportForm=form(id);
  if(wardSupportTemplateStage(k.event)){k.root.userData.wardSupportMode='silent-native-template-stage';return true;}
  if(wardSupportArea(k.event)&&k.area){
    const b=batch(),tiny=style==='public-area-ward'&&tinyAreaFacet(b,k.area),samples=tiny?[]:wardSupportAreaSamples(k);
    if(!tiny)samples.forEach((v,j)=>motif(b,style,[v.x,v.y,v.z],k.economy,false,id,k.area,j,v.wardTangent??0));
    layer(k,b,style,{area:true});k.root.userData.wardSupportMode='actual-public-area';k.root.userData.wardSupportSamples=samples.length;k.root.userData.wardSupportTinyFacet=tiny;
  }else{
    if(k.event.lifecycle?.phase!=='sustain'){const b=batch();motif(b,style,[k.source.x-1.05,k.source.y+.40,k.source.z],k.economy,false,id);layer(k,b,style);}
    if(wardSupportResidue(k.event)){const b=batch();motif(b,style,[k.source.x-.95,k.source.y+.15,k.source.z+.10],k.economy,true,id);layer(k,b,style,{residue:true});}
    k.root.userData.wardSupportMode=wardSupportResidue(k.event)?'neutral-source-residue':'finite-opening';
  }
  return true;
}
