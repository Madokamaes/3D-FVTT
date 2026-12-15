import * as T from 'three';

// Frozen exact identities; no names, outcomes or selected illusion content.
const ROUTES=Object.freeze({
  "animal-friendship": [
    "charm",
    "rune",
    "convergent-nodes",
    "neutral-source-persistent"
  ],
  "antagonize": [
    "psychic",
    "rune",
    "discrete-impulse",
    "finite-neutral-cast"
  ],
  "arcanists-magic-aura": [
    "illusion",
    "veil",
    "open-construction",
    "finite-neutral-cast"
  ],
  "catnap": [
    "charm",
    "veil",
    "offset-cells",
    "neutral-source-persistent"
  ],
  "color-spray": [
    "illusion",
    "cone",
    "public-field-studs",
    "finite-neutral-cast"
  ],
  "compelled-duel": [
    "charm",
    "tether",
    "convergent-nodes",
    "neutral-source-persistent"
  ],
  "creation": [
    "illusion",
    "rune",
    "open-construction",
    "finite-neutral-cast"
  ],
  "crown-of-madness": [
    "charm",
    "rune",
    "offset-cells",
    "neutral-source-persistent"
  ],
  "distort-value": [
    "illusion",
    "veil",
    "open-construction",
    "finite-neutral-cast"
  ],
  "dominate-person": [
    "charm",
    "rune",
    "convergent-nodes",
    "neutral-source-persistent"
  ],
  "dream": [
    "psychic",
    "veil",
    "offset-cells",
    "finite-neutral-cast"
  ],
  "enemies-abound": [
    "charm",
    "rune",
    "offset-cells",
    "neutral-source-persistent"
  ],
  "fast-friends": [
    "charm",
    "rune",
    "convergent-nodes",
    "neutral-source-persistent"
  ],
  "friends": [
    "charm",
    "rune",
    "convergent-nodes",
    "neutral-source-persistent"
  ],
  "gaseous-form": [
    "illusion",
    "veil",
    "open-construction",
    "finite-neutral-cast"
  ],
  "geas": [
    "charm",
    "rune",
    "convergent-nodes",
    "neutral-source-persistent"
  ],
  "hallucinatory-terrain": [
    "illusion",
    "veil",
    "open-construction",
    "finite-neutral-cast"
  ],
  "hideous-laughter": [
    "charm",
    "rune",
    "offset-cells",
    "neutral-source-persistent"
  ],
  "illusory-script": [
    "illusion",
    "rune",
    "open-construction",
    "finite-neutral-cast"
  ],
  "incite-greed": [
    "charm",
    "rune",
    "convergent-nodes",
    "neutral-source-persistent"
  ],
  "jims-glowing-coin": [
    "charm",
    "orbit",
    "convergent-nodes",
    "neutral-source-persistent"
  ],
  "magic-mouth": [
    "illusion",
    "rune",
    "open-construction",
    "finite-neutral-cast"
  ],
  "major-image": [
    "illusion",
    "veil",
    "open-construction",
    "finite-neutral-cast"
  ],
  "mind-spike": [
    "psychic",
    "projectile",
    "discrete-impulse",
    "finite-neutral-cast"
  ],
  "minor-illusion": [
    "illusion",
    "veil",
    "open-construction",
    "finite-neutral-cast"
  ],
  "mislead": [
    "illusion",
    "veil",
    "open-construction",
    "finite-neutral-cast"
  ],
  "modify-memory": [
    "charm",
    "rune",
    "offset-cells",
    "neutral-source-persistent"
  ],
  "nathairs-mischief": [
    "illusion",
    "veil",
    "public-field-studs",
    "native-public-area"
  ],
  "phantasmal-force": [
    "illusion",
    "veil",
    "open-construction",
    "finite-neutral-cast"
  ],
  "phantasmal-killer": [
    "fear",
    "veil",
    "offset-cells",
    "finite-neutral-cast"
  ],
  "phantom-steed": [
    "illusion",
    "portal",
    "open-construction",
    "finite-neutral-cast"
  ],
  "seeming": [
    "illusion",
    "veil",
    "open-construction",
    "finite-neutral-cast"
  ],
  "silent-image": [
    "illusion",
    "veil",
    "open-construction",
    "finite-neutral-cast"
  ],
  "silvery-barbs": [
    "charm",
    "rune",
    "discrete-impulse",
    "finite-neutral-cast"
  ],
  "wrathful-smite": [
    "fear",
    "weapon",
    "discrete-impulse",
    "finite-neutral-cast"
  ],
  "zone-of-truth": [
    "charm",
    "rune",
    "public-field-studs",
    "native-public-area"
  ]
});
export const MENTAL_SPELL_IDS=Object.freeze(Object.keys(ROUTES));
export const MENTAL_SOURCE_IDS=Object.freeze(MENTAL_SPELL_IDS.filter(id=>ROUTES[id][3]==='neutral-source-persistent'));
export const MENTAL_AREA_IDS=Object.freeze(['nathairs-mischief','zone-of-truth']);
export const MENTAL_FINITE_IDS=Object.freeze(MENTAL_SPELL_IDS.filter(id=>ROUTES[id][3]==='finite-neutral-cast'));
export function mentalSpellId(e){const r=typeof e?.spellId==='string'&&Object.hasOwn(ROUTES,e.spellId)&&ROUTES[e.spellId];return r&&e.effect===r[0]&&e.visualVariant===r[1]?e.spellId:null;}
export const mentalStyle=e=>mentalSpellId(e)?ROUTES[e.spellId][2]:null;
export const mentalTemplateStage=e=>!!mentalSpellId(e)&&typeof e.templateId==='string'&&!!e.templateId.trim()&&!MENTAL_AREA_IDS.includes(e.spellId)&&e.spellId!=='color-spray';
export const mentalFiniteSpell=e=>!!mentalSpellId(e)&&(MENTAL_FINITE_IDS.includes(e.spellId)||mentalTemplateStage(e)||(!e.templateId&&(!MENTAL_SOURCE_IDS.includes(e.spellId)||!!e.area)));
export function mentalSpellRejected(e){
  if(!mentalSpellId(e))return false;
  return typeof e.sourceKey!=='string'||!e.sourceKey.trim()||e.sourceKey.length>512||e.spatial===false||e.geometryMasked===true
    ||(e.targetKeys!=null&&(!Array.isArray(e.targetKeys)||e.targetKeys.some(k=>typeof k!=='string'||!k.trim()||k.length>512)))
    ||(e.templateId!=null&&(typeof e.templateId!=='string'||!e.templateId.trim()||e.templateId.length>512||e.area!==true||e.spatial!==true||e.motion!==null))
    ||![undefined,'opening','sustain'].includes(e.lifecycle?.phase)
    ||(e.lifecycle?.mode==='persistent'&&(typeof e.lifecycle.key!=='string'||!e.lifecycle.key.trim()||e.lifecycle.key.length>512))
    ||(mentalFiniteSpell(e)&&!mentalTemplateStage(e)&&e.lifecycle?.phase==='sustain');
}
// Same silent native-template contract as 036. Exact native control, not the
// finite source motif, owns this stage's end, including instant + dependentOn.
export function bindMentalTemplateStage(visual,event,{age=0}={}){
  if(!mentalTemplateStage(event)||mentalSpellRejected(event)||event.lifecycle?.mode!=='persistent'||!visual||visual.end||!Number.isFinite(age)||age<0)return null;
  let lastAge=age,endAt=null,finished=false,disposed=false;
  const root=visual.root;root.visible=false;root.userData.lifecycle='persistent';root.userData.lifecycleKey=event.lifecycle.key;
  return {root,duration:Infinity,cues:[],openingDuration:0,endingDuration:.48,
    get phase(){return endAt===null?'sustain':'ending';},get finished(){return finished;},
    update(t){if(disposed||!Number.isFinite(t)||t<0)return;lastAge=t;root.visible=false;if(endAt!==null&&t-endAt>=.48)finished=true;},
    end(reason='native-ended'){if(disposed||endAt!==null)return false;endAt=lastAge;root.userData.endReason=reason;return true;},
    dispose(){if(disposed)return;disposed=true;visual.dispose();}
  };
}
// Illusory Script retains its pre-existing exact book-pages audio identity.
export const MENTAL_ID_PEAKS=Object.freeze({'illusory-script':.794444});
export const MENTAL_PEAKS=Object.freeze({'convergent-nodes':.0782539683,'offset-cells':.1964399093,'open-construction':.401361,'public-field-studs':.050091,'discrete-impulse':.050091});
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
const batch=()=>({p:[],center:[],piece:[],ix:[]});
function solid(b,g,c,scale,j){
  const first=b.p.length/3,p=g.attributes.position;
  for(let i=0;i<p.count;i++){b.p.push(c[0]+p.getX(i)*scale[0],c[1]+p.getY(i)*scale[1],c[2]+p.getZ(i)*scale[2]);b.center.push(...c);b.piece.push(j);}
  const ix=g.index?.array??Array.from({length:p.count},(_,i)=>i);for(const i of ix)b.ix.push(first+i);g.dispose();
}
function box(b,c,scale,j){solid(b,new T.BoxGeometry(1,1,1),c,scale,j);}
function motif(b,style,c,scale,economy,residue=false){
  const at=(x,y,z)=>[c[0]+x*scale,c[1]+y*scale,c[2]+z*scale],sz=(x,y,z)=>[x*scale,y*scale,z*scale];
  if(style==='convergent-nodes')for(let j=0;j<(economy?6:8);j++)solid(b,new T.CylinderGeometry(.13,.18,.25,3,1),at((j%3-1)*.33,Math.floor(j/3)*.20-.2,(j%2-.5)*.48),sz(1,1,1),j);
  else if(style==='offset-cells')for(let j=0;j<(economy?3:4);j++){
    const x=(j%2-.5)*.59,y=(Math.floor(j/2)-.5)*.37,z=(j%2-.5)*.42;
    box(b,at(x-.15,y,z),sz(.07,.32,.13),j);box(b,at(x,y+.16,z),sz(.37,.07,.13),j);box(b,at(x+.15,y-.1,z),sz(.07,.13,.13),j);
  }else if(style==='open-construction')for(let j=0;j<4;j++){
    const x=(j%2-.5)*.8,z=(Math.floor(j/2)-.5)*.70,y=(j%2-.5)*.38;
    box(b,at(x,y,z),sz(.11,.44,.17),j);box(b,at(x+(j%2?-.13:.13),y+.21,z),sz(.36,.09,.17),j);
  }else if(style==='discrete-impulse')for(let j=0;j<(economy?2:3);j++)solid(b,new T.OctahedronGeometry(1,0),at((j-1)*.41,(j%2-.5)*.27,(j%2-.5)*.38),sz(.22,.35,.15),j);
  else for(let j=0;j<3;j++)solid(b,new T.CylinderGeometry(.16,.21,.18,6,1),at((j-1)*.38,0,(j%2-.5)*.30),sz(1,1,1),j);
}
// Stratified area-weighted triangulation plus deterministic Poisson rejection.
// Density falls at the fixed count cap; individual studs never grow with area.
export function mentalAreaSamples(k){
  const p=k.area.points.map(([x,z])=>new T.Vector2(x,z)),tri=T.ShapeUtils.triangulateShape(p,[]);
  const weights=tri.map(([a,b,c])=>Math.abs((p[b].x-p[a].x)*(p[c].y-p[a].y)-(p[b].y-p[a].y)*(p[c].x-p[a].x))/2),total=weights.reduce((a,b)=>a+b,0);
  const count=Math.min(k.economy?16:32,Math.max(1,Math.ceil(total*1.1))),out=[];
  for(let j=0;j<count*12&&out.length<count&&total>0;j++){
    let w=((j%count+k.rng())/count)*total,i=0;while(i<weights.length-1&&(w-=weights[i])>0)i++;
    const [a,b,c]=tri[i].map(n=>p[n]),u=Math.sqrt(k.rng()),v=k.rng(),x=a.x*(1-u)+b.x*u*(1-v)+c.x*u*v,z=a.y*(1-u)+b.y*u*(1-v)+c.y*u*v;
    if(out.some(q=>Math.hypot(q[0]-x,q[2]-z)<.42))continue;out.push([x,k.area.center.y+.12,z]);
  }
  return {points:out,area:total};
}
const MOTION={
  'convergent-nodes':'d.x+=(mod(j,3.)-1.)*.18*exp(-t*3.);d.z+=sin(j*2.4)*.13*exp(-t*3.);d.y+=sin(t*.8+j)*.018;',
  'offset-cells':'d.x+=sin(t*1.3+j*2.2)*.075;d.y+=cos(t*.9+j*1.6)*.035;',
  'open-construction':'float a=exp(-t*4.)+.18*max(0.,t-1.);d.x+=sin(j*2.4)*a*.22;d.y+=cos(j*1.5)*a*.18;d.z+=sin(j*1.8)*a*.18;',
  'discrete-impulse':'float a=sin(min(1.,max(0.,t-j*.12))*6.2831853);d.x+=a*.16;d.y+=sin(t*3.+j)*.055;',
  'public-field-studs':'d.y+=sin(t*.8+j*3.14159265)*.018;'
};
const COLORS={'convergent-nodes':0xabb9c9,'offset-cells':0xb4a9c8,'open-construction':0x99bcb8,'public-field-studs':0xb4bcd8,'discrete-impulse':0x9bb3cd};
function layer(k,b,style,{residue=false,area=false}={}){
  const g=new T.BufferGeometry();for(const [name,a,n]of[['position',b.p,3],['mentalCenter',b.center,3],['mentalPiece',b.piece,1]])g.setAttribute(name,new T.Float32BufferAttribute(a,n));g.setIndex(b.ix);g.computeVertexNormals();
  const name=area?'mental-public-field-studs':residue?'mental-source-residue-'+style:'source-casting-mental-'+style;
  const mesh=k.mesh(name,g,{style:'mist',color:COLORS[style],hot:0xe2e1d7,clip:area}),m=mesh.material;
  m.vertexShader='attribute vec3 mentalCenter;attribute float mentalPiece;varying vec3 facetLocal;uniform float age;\n'+m.vertexShader.replace('void main(){vec4 q=vec4(position,1.);objectP=position;',`void main(){vec4 q=vec4(position,1.);objectP=position;facetLocal=position-mentalCenter;float t=max(0.,age-.1)${residue?'*.22':''},j=mentalPiece;vec3 d=q.xyz-mentalCenter;${k.event.spellId==='catnap'?'d.x+=sin(j*2.2)*.10*exp(-t*1.8);d.y+=cos(j*1.6)*.05*exp(-t*1.8);':k.event.spellId==='color-spray'?'float a=sin(min(1.,t)*3.14159265);d.x*=1.+a*.45;d.z*=1.+a*.45;d.y+=a*.045;':MOTION[style]}q.xyz=mentalCenter+d;`);
  m.fragmentShader='varying vec3 facetLocal;\n'+m.fragmentShader.slice(0,m.fragmentShader.indexOf('void main(){'))+`void main(){if(!permitted(worldP))discard;
 float facing=abs(dot(normalize(normalV),normalize(viewV))),rim=pow(1.-facing,1.7);
 float core=exp(-abs(facetLocal.y)*4.),gradient=.86+.14*sin(facetLocal.y*8.+age*.9);
 float alpha=opacity*(.25+.26*rim+.18*core)*gradient;
 float facet=.5+.5*abs(dot(normalize(normalV),normalize(vec3(.3,.8,.5))));
 if(alpha<.006)discard;gl_FragColor=vec4(mix(tint,hot,.13+.32*rim+.13*facet),alpha);
 #include <colorspace_fragment>
}`;
  m.depthTest=true;m.depthWrite=false;m.forceSinglePass=true;m.blending=T.NormalBlending;m.needsUpdate=true;mesh.frustumCulled=false;
  // Only the 13 new open-construction source attempts need an early component.
  // Illusory Script already meets its own later PCM onset and keeps its envelope.
  const quick=!area&&!residue&&style==='open-construction'&&k.event.spellId!=='illusory-script';
  k.updates.push(age=>{const t=age-.1,body=smooth(t/(MENTAL_ID_PEAKS[k.event.spellId]??MENTAL_PEAKS[style])),open=quick?.12*smooth(t/.007)+.88*body:body,fade=1-smooth((t-1.15)/1.1);m.opacity=(residue?.24:.94)*open*fade;mesh.visible=m.opacity>.001;});
}
export function buildMentalSpellVisual(k){
  const id=mentalSpellId(k.event);if(!id)return false;const style=mentalStyle(k.event);
  k.duration=2.5;k.root.userData.mentalSpell=id;k.root.userData.mentalStyle=style;
  if(mentalTemplateStage(k.event)){k.root.userData.mentalMode='silent-native-template-stage';return true;}
  const area=!!k.area&&(MENTAL_AREA_IDS.includes(id)||id==='color-spray');
  if(area){const b=batch(),samples=mentalAreaSamples(k);samples.points.forEach((c,j)=>solid(b,new T.CylinderGeometry(.10,.19,.14,id==='color-spray'?3:6,1),c,[1,1,1],j));layer(k,b,style,{area:true});k.root.userData.mentalFootprint={area:samples.area,count:samples.points.length};k.root.userData.mentalMode='public-area';}
  else{
    if(k.event.lifecycle?.phase!=='sustain'){const b=batch();motif(b,style,[k.source.x-1.08,k.source.y+.55,k.source.z],1.05,k.economy);layer(k,b,style);}
    const residue=!mentalFiniteSpell(k.event);if(residue){const b=batch();motif(b,style,[k.source.x-.98,k.source.y+.24,k.source.z+.12],.70,k.economy,true);layer(k,b,style,{residue:true});}
    k.root.userData.mentalMode=residue?'source-neutral-residue':'finite-attempt';
  }
  return true;
}
