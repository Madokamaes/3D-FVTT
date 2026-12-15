import * as T from 'three';

// Frozen exact presentation routes; targets are never summoned entities.
const ROUTES=Object.freeze({
  'animal-messenger':["swarm", "service-invocation", "finite"],
  'animate-dead':["swarm", "summon-invocation", "finite"],
  'animate-objects':["orbit", "object-shaping", "residue"],
  'arcane-hand':["column", "object-shaping", "residue"],
  'conjure-elemental':["portal", "summon-invocation", "finite"],
  'conjure-minor-elementals':["portal", "summon-invocation", "finite"],
  'danse-macabre':["swarm", "summon-invocation", "finite"],
  'find-familiar':["portal", "summon-invocation", "finite"],
  'find-steed':["portal", "summon-invocation", "finite"],
  'flock-of-familiars':["swarm", "summon-invocation", "finite"],
  'galders-speedy-courier':["portal", "service-invocation", "finite"],
  'galders-tower':["rune", "object-shaping", "finite"],
  'guardian-of-faith':["column", "spiritual-guard-invocation", "residue"],
  'infernal-calling':["portal", "summon-invocation", "finite"],
  'mage-hand':["rune", "object-shaping", "residue"],
  'mordenkainens-faithful-hound':["portal", "spiritual-guard-invocation", "residue"],
  'secret-chest':["portal", "service-invocation", "finite"],
  'spirit-of-death':["portal", "summon-invocation", "finite"],
  'summon-aberration-tce':["portal", "summon-invocation", "finite"],
  'summon-beast-tce':["portal", "summon-invocation", "finite"],
  'summon-celestial':["portal", "summon-invocation", "finite"],
  'summon-construct-tce':["portal", "summon-invocation", "finite"],
  'summon-draconic-spirit':["portal", "summon-invocation", "finite"],
  'summon-elemental-tce':["portal", "summon-invocation", "finite"],
  'summon-fey-tce':["portal", "summon-invocation", "finite"],
  'summon-greater-demon':["portal", "summon-invocation", "finite"],
  'summon-lesser-demon':["portal", "summon-invocation", "finite"],
  'summon-shadowspawn-tce':["portal", "summon-invocation", "finite"],
  'summon-undead-tce':["portal", "summon-invocation", "finite"],
  'tensers-floating-disk':["orbit", "object-shaping", "residue"],
  'unseen-servant':["rune", "service-invocation", "finite"],
  'watery-sphere':["vortex", "object-shaping", "residue"],
});
export const SUMMONING_SPELL_IDS=Object.freeze(Object.keys(ROUTES));
export const SUMMONING_DEFERRED_IDS=Object.freeze(['air-bubble']);
export const SUMMONING_RESIDUE_IDS=Object.freeze(SUMMONING_SPELL_IDS.filter(id=>ROUTES[id][2]==='residue'));
export function summoningSpellId(e){const r=typeof e?.spellId==='string'&&Object.hasOwn(ROUTES,e.spellId)&&ROUTES[e.spellId];return r&&e.effect==='summon'&&e.visualVariant===r[0]?e.spellId:null;}
export const summoningStyle=e=>summoningSpellId(e)?ROUTES[e.spellId][1]:null;
export const summoningTemplateStage=e=>!!summoningSpellId(e)&&typeof e.templateId==='string'&&!!e.templateId.trim();
export const summoningResidue=e=>!!summoningSpellId(e)&&SUMMONING_RESIDUE_IDS.includes(e.spellId)&&!e.templateId;
export const summoningFiniteSpell=e=>!!summoningSpellId(e);
export function summoningSpellRejected(e){
  if(!summoningSpellId(e))return false;
  return typeof e.sourceKey!=='string'||!e.sourceKey.trim()||e.sourceKey.length>512||e.spatial===false||e.geometryMasked===true
    ||(e.targetKeys!=null&&(!Array.isArray(e.targetKeys)||e.targetKeys.some(k=>typeof k!=='string'||!k.trim()||k.length>512)))
    ||(e.templateId!=null&&(typeof e.templateId!=='string'||!e.templateId.trim()||e.templateId.length>512||e.area!==true||e.spatial!==true||e.motion!==null))
    ||![undefined,'opening','sustain'].includes(e.lifecycle?.phase)
    ||(e.lifecycle?.mode==='persistent'&&(typeof e.lifecycle.key!=='string'||!e.lifecycle.key.trim()||e.lifecycle.key.length>512))
    ||(!summoningResidue(e)&&!summoningTemplateStage(e)&&e.lifecycle?.phase==='sustain');
}
// Whole-cast clocks, no template engine: exact native ownership alone keeps a
// silent stage/residue alive. Adoption uses the existing root and absolute age.
export function bindSummoningNativeVisual(visual,event,{age=0}={}){
  if(!summoningSpellId(event)||summoningSpellRejected(event)||event.lifecycle?.mode!=='persistent'||!visual||visual.end||!Number.isFinite(age)||age<0)return null;
  const stage=summoningTemplateStage(event),residue=summoningResidue(event);
  if(!stage&&!residue)return null;
  if(!stage&&event.lifecycle.phase!=='sustain'&&age>=visual.duration)return null;
  let lastAge=age,endAt=null,finished=false,disposed=false;
  const root=visual.root;root.userData.lifecycle='persistent';root.userData.lifecycleKey=event.lifecycle.key;
  const resumed=event.lifecycle.phase==='sustain';
  return {root,duration:Infinity,cues:resumed||stage?[]:visual.cues,openingDuration:resumed||stage?0:visual.duration,endingDuration:.48,
    get phase(){return endAt!==null?'ending':!resumed&&lastAge<visual.duration?'opening':'sustain';},get finished(){return finished;},
    update(t){if(disposed||!Number.isFinite(t)||t<0)return;lastAge=t;visual.update(t);
      const release=endAt===null?1:1-smooth((t-endAt)/.48);
      if(stage)root.visible=false;
      else root.traverse(o=>{if(o.name.startsWith('summoning-source-residue-')){o.visible=release>0;o.material.opacity=.30*release*(resumed?1:smooth(t/.55));o.material.uniforms.opacity.value=o.material.opacity;}});
      if(endAt!==null&&t-endAt>=.48){finished=true;root.visible=false;}
    },
    end(reason='native-ended'){if(disposed||endAt!==null)return false;endAt=lastAge;root.userData.endReason=reason;return true;},
    dispose(){if(disposed)return;disposed=true;visual.dispose();}
  };
}
export const SUMMONING_PEAKS=Object.freeze({'summon-invocation':.09018140589569161,'object-shaping':.2810884353741497,'service-invocation':.01886621315192744,'spiritual-guard-invocation':.046031746031746035});
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
const batch=()=>({p:[],normal:[],center:[],piece:[],ix:[]});
function solid(b,g,c,scale,j,rotation=[0,0,0]){
  g.scale(...scale);g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)));
  const first=b.p.length/3,p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<p.count;i++){b.p.push(c[0]+p.getX(i),c[1]+p.getY(i),c[2]+p.getZ(i));b.normal.push(n.getX(i),n.getY(i),n.getZ(i));b.center.push(...c);b.piece.push(j);}
  for(const i of g.index?.array??Array.from({length:p.count},(_,i)=>i))b.ix.push(first+i);g.dispose();
}
function motif(b,style,c,economy,residue){
  const s=residue?.56:1,at=(x,y,z)=>[c[0]+x*s,c[1]+y*s,c[2]+z*s],sz=(x,y,z)=>[x*s,y*s,z*s];
  const pod=()=>new T.SphereGeometry(1,economy?6:8,3);
  if(style==='summon-invocation')for(let j=0;j<(residue?3:5);j++){
    const a=-1.12+j*.55;solid(b,pod(),at(Math.sin(a)*.55,(j%2)*.10,Math.cos(a)*.38),sz(.13,.36,.18),j,[0,a,.18*Math.sin(a)]);
  }else if(style==='object-shaping')for(let j=0;j<3;j++)solid(b,pod(),at((j-1)*.26,(j-1)*.20,(j%2-.5)*.36),sz(.35,.08,.23),j,[.18,j*.65,.18]);
  else if(style==='service-invocation')for(let j=0;j<(residue?3:5);j++)solid(b,new T.OctahedronGeometry(1,0),at((j-2)*.24,Math.sin(j*1.5)*.10,(j%2-.5)*.32),sz(.15,.16,.18),j,[.25,j*.6,.2]);
  else for(let j=0;j<(residue?2:3);j++){
    // Short open curved light pieces, neither shield surface nor closed gate.
    const g=new T.TorusGeometry(.35,.10,economy?3:4,economy?5:8,1.5);
    solid(b,g,at((j-1)*.36,(j%2)*.20,(j%2-.5)*.38),sz(.9,1.35,1.1),j,[.60,j*.45,-.75+j*.55]);
  }
}
const MOTION={
  'summon-invocation':'float a=1.-exp(-t*2.5);d.x+=sin(j*.55-1.12)*a*.18;d.y+=a*.16+sin(t*1.4+j)*.025;',
  'object-shaping':'float a=exp(-t*3.);d.x+=(j-1.)*.22*a;d.y+=(mod(j,2.)-.5)*.20*a;d.z+=sin(j*2.)*.16*a;',
  'service-invocation':'float a=sin(clamp(t-j*.11,0.,.7)*4.48);d.y+=a*.15;d.x+=a*.07;',
  'spiritual-guard-invocation':'float a=(1.-exp(-t*4.))*.16;d.z+=(mod(j,2.)-.5)*a;d.y+=sin(t*.8+j)*.02;'
};
const COLORS={'summon-invocation':0x98add0,'object-shaping':0x9fccc5,'service-invocation':0xc5b5a2,'spiritual-guard-invocation':0xd1bf95};
function layer(k,b,style,residue){
  const g=new T.BufferGeometry();for(const [name,a,n]of[['position',b.p,3],['normal',b.normal,3],['summoningCenter',b.center,3],['summoningPiece',b.piece,1]])g.setAttribute(name,new T.Float32BufferAttribute(a,n));g.setIndex(b.ix);
  const mesh=k.mesh((residue?'summoning-source-residue-':'source-casting-summoning-')+style,g,{style:'mist',color:COLORS[style],hot:0xf0ece1,clip:false}),m=mesh.material;
  m.vertexShader='attribute vec3 summoningCenter;attribute float summoningPiece;varying vec3 facetLocal;uniform float age;\n'+m.vertexShader.replace('void main(){vec4 q=vec4(position,1.);objectP=position;',`void main(){vec4 q=vec4(position,1.);objectP=position;facetLocal=position-summoningCenter;float t=max(0.,age-.1)${residue?'*.18':''},j=summoningPiece;vec3 d=q.xyz-summoningCenter;${MOTION[style]}q.xyz=summoningCenter+d;`);
  m.fragmentShader='varying vec3 facetLocal;\n'+m.fragmentShader.slice(0,m.fragmentShader.indexOf('void main(){'))+`void main(){if(!permitted(worldP))discard;
 float facing=abs(dot(normalize(normalV),normalize(viewV))),rim=pow(1.-facing,1.6);
 float glow=exp(-dot(facetLocal,facetLocal)*8.);
 float a=opacity*(.24+.30*rim+.21*glow);if(a<.006)discard;
 gl_FragColor=vec4(mix(tint,hot,.16+.36*rim+.13*glow),a);
 #include <colorspace_fragment>
}`;
  m.depthTest=true;m.depthWrite=false;m.forceSinglePass=true;m.blending=T.NormalBlending;m.needsUpdate=true;mesh.frustumCulled=false;
  // Preserve the measured peak; make only object-shaping's finite source visible
  // at its first audible PCM sample. Residues and the other three families retain
  // their existing envelopes, and the shared cue remains exactly at .1 seconds.
  k.updates.push(age=>{const t=age-.1,body=smooth(t/SUMMONING_PEAKS[style]),open=style==='object-shaping'?.12*smooth(t/.007)+.88*body:body;m.opacity=residue?0:.94*open*(1-smooth((t-1.0)/1.15));mesh.visible=m.opacity>.001;});
}
export function buildSummoningSpellVisual(k){
  const id=summoningSpellId(k.event);if(!id)return false;const style=summoningStyle(k.event);
  k.duration=2.5;k.root.userData.summoningSpell=id;k.root.userData.summoningStyle=style;
  if(summoningTemplateStage(k.event)){k.root.userData.summoningMode='silent-native-template-stage';return true;}
  if(k.event.lifecycle?.phase!=='sustain'){const b=batch();motif(b,style,[k.source.x-1.13,k.source.y+.35,k.source.z],k.economy,false);layer(k,b,style,false);}
  if(summoningResidue(k.event)){const b=batch();motif(b,style,[k.source.x-.96,k.source.y+.10,k.source.z+.12],k.economy,true);layer(k,b,style,true);}
  k.root.userData.summoningMode=summoningResidue(k.event)?'native-neutral-source-residue':'finite-opening';return true;
}
