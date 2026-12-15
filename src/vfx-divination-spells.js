import * as T from 'three';

// Frozen presentation identities, never inferred from names, descriptions or outcomes.
const FAMILIES=Object.freeze({
  'sensing-sweep':['arcane-eye','beast-sense','clairvoyance','detect-evil-and-good','detect-poison-and-disease','detect-thoughts','scrying','see-invisibility','true-strike'],
  'locate-search':['find-traps','locate-animals-or-plants','locate-creature','locate-object'],
  'language-knowledge':['beast-bond','borrowed-knowledge','comprehend-languages','identify','legend-lore','speak-with-animals','telepathic-bond','tongues'],
  'oracle-invocation':['augury','commune','contact-other-plane','divination']
});
export const DIVINATION_SPELL_IDS=Object.freeze(Object.values(FAMILIES).flat());
export const DIVINATION_FINITE_IDS=Object.freeze(['augury','commune','contact-other-plane','divination','find-traps','identify','legend-lore','true-strike']);
export const DIVINATION_DEFERRED_IDS=Object.freeze(['warp-sense']);
const routes=new Map(Object.entries(FAMILIES).flatMap(([style,ids])=>ids.map(id=>[id,{style,variant:id==='beast-bond'?'tether':id==='contact-other-plane'?'portal':'rune'}])));
export function divinationSpellId(e){const r=typeof e?.spellId==='string'&&routes.get(e.spellId);return r&&e.effect==='divination'&&e.visualVariant===r.variant?e.spellId:null;}
export const divinationStyle=e=>divinationSpellId(e)?routes.get(e.spellId).style:null;
export const divinationTemplateStage=e=>!!divinationSpellId(e)&&typeof e.templateId==='string'&&!!e.templateId.trim();
export const divinationFiniteSpell=e=>!!divinationSpellId(e)&&(DIVINATION_FINITE_IDS.includes(e.spellId)||!!e.area||e.templateId!=null);
export function divinationSpellRejected(e){
  if(!divinationSpellId(e))return false;
  // Native templates keep a silent finite completion stage for existing native
  // workflow settlement. They never replay source art or depict detection fields.
  return DIVINATION_DEFERRED_IDS.includes(e.spellId)
    ||(e.templateId!=null&&(typeof e.templateId!=='string'||!e.templateId.trim()||e.templateId.length>512||e.area!==true||e.spatial!==true||e.motion!==null))
    ||typeof e.sourceKey!=='string'||!e.sourceKey.trim()||e.sourceKey.length>512||e.spatial===false||e.geometryMasked===true
    ||(e.targetKeys!=null&&(!Array.isArray(e.targetKeys)||e.targetKeys.some(k=>typeof k!=='string'||!k.trim()||k.length>512)))
    ||![undefined,'opening','sustain'].includes(e.lifecycle?.phase)
    ||(e.lifecycle?.mode==='persistent'&&(typeof e.lifecycle.key!=='string'||!e.lifecycle.key.trim()||e.lifecycle.key.length>512))
    ||(divinationFiniteSpell(e)&&!divinationTemplateStage(e)&&e.lifecycle?.phase==='sustain');
}
// A silent template under a native duration/dependency must not signal finish
// early: instant+dependentOn is still owned by that exact native effect.
// This wrapper also adopts a live finite stage through the existing finite
// dispatch, without changing CombatEffects or manufacturing another event.
export function bindDivinationTemplateStage(visual,event,{age=0}={}){
  if(!divinationTemplateStage(event)||divinationSpellRejected(event)||event.lifecycle?.mode!=='persistent'
    ||!visual||visual.end||!Number.isFinite(age)||age<0)return null;
  let lastAge=age,endAt=null,finished=false,disposed=false;
  const root=visual.root;root.visible=false;root.userData.lifecycle='persistent';root.userData.lifecycleKey=event.lifecycle.key;
  return {root,duration:Infinity,cues:[],openingDuration:0,endingDuration:.48,
    get phase(){return endAt===null?'sustain':'ending';},get finished(){return finished;},
    update(t){if(disposed||!Number.isFinite(t)||t<0)return;lastAge=t;root.visible=false;if(endAt!==null&&t-endAt>=.48)finished=true;},
    end(reason='native-ended'){if(disposed||endAt!==null)return false;endAt=lastAge;root.userData.endReason=reason;return true;},
    dispose(){if(disposed)return;disposed=true;visual.dispose();}
  };
}
export const DIVINATION_PEAKS=Object.freeze({'sensing-sweep':.182857142857,'locate-search':.157619047619,'language-knowledge':.059455782313,'oracle-invocation':.233265306122});
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
const batch=()=>({p:[],uv:[],center:[],piece:[],ix:[]});
function ribbon(b,path,width,n,piece,c,scale){
  const first=b.p.length/3;
  for(let i=0;i<=n;i++){
    const t=i/n,p=path(t),a=path(Math.max(0,t-.002)),z=path(Math.min(1,t+.002));
    const dx=z[0]-a[0],dz=z[2]-a[2],length=Math.hypot(dx,dz)||1;
    for(let side=0;side<2;side++){
      const w=(side-.5)*width;
      // Real horizontal cross-section, including on predominantly vertical arcs.
      b.p.push(c[0]+(p[0]-dz/length*w)*scale,c[1]+(p[1]+w*.28)*scale,c[2]+(p[2]+dx/length*w)*scale);
      b.uv.push(t,side);b.center.push(...c);b.piece.push(piece);
    }
    if(i){const q=first+i*2;b.ix.push(q-2,q-1,q,q,q-1,q+1);}
  }
}
function motif(b,style,c,scale,economy,residue){
  const n=economy?6:12;
  if(style==='sensing-sweep')for(let j=0;j<2;j++)ribbon(b,t=>{const a=-1.1+t*2.3;return[Math.cos(a)*.43-.22,Math.sin(a)*.68,(j-.5)*.40+Math.sin(a)*.1];},residue?.16:.24,n,j,c,scale);
  else if(style==='locate-search')for(let j=0;j<3;j++)ribbon(b,t=>[(t-.5)*(.95-j*.1),j*.07,(j-1)*.34+Math.sin(t*Math.PI)*.07],residue?.13:.24,economy?2:4,j,c,scale);
  else if(style==='language-knowledge')for(let j=0;j<(residue?2:4);j++)ribbon(b,t=>[(t-.5)*.70+(Math.floor(j/2)-.5)*.44,Math.abs(t-.5)*.52+(j%2-.5)*.30,(j%2-.5)*.56+(Math.floor(j/2)-.5)*.20],residue?.24:.38,economy?2:4,j,c,scale);
  else for(let j=0;j<3;j++)ribbon(b,t=>[(j-1)*.37+(t-.5)*.33,(t-.5)*1.45+j*.16,(j%2-.5)*.34+(t-.5)*.24],.22,economy?3:6,j,c,scale);
}
const MOTION={
  'sensing-sweep':'d.z+=sin(t*2.3+j*2.2)*.17;d.x+=sin(t*1.5+j)*.07;d.y*=.85+.15*cos(t*1.8+j);',
  'locate-search':'d.x+=sin(t*3.2+j*2.0)*.16;d.z+=(j-1.)*.05*sin(t*1.3);',
  'language-knowledge':'float a=(mod(j,2.)<.5?1.:-1.)*.65*exp(-t*2.);d.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*d.xz;d.y+=(j-1.5)*.055*(1.-exp(-t*1.8));',
  'oracle-invocation':'float lift=max(0.,t-j*.12);d.y+=lift*.28;d.x+=(j-1.)*.07*lift;d.z*=1.-.25*min(1.,lift);'
};
const COLORS={'sensing-sweep':0x8ebbc8,'locate-search':0xadbac6,'language-knowledge':0xbcb1d0,'oracle-invocation':0xcabf9c};
function layer(k,b,style,residue){
  const g=new T.BufferGeometry();for(const [name,a,size]of[['position',b.p,3],['divinationUv',b.uv,2],['divinationCenter',b.center,3],['divinationPiece',b.piece,1]])g.setAttribute(name,new T.Float32BufferAttribute(a,size));
  g.setIndex(b.ix);g.computeVertexNormals();
  const mesh=k.mesh((residue?'divination-source-residue-':'source-casting-divination-')+style,g,{style:'mist',color:COLORS[style],hot:0xe8e3df,clip:false}),m=mesh.material;
  m.vertexShader='attribute vec2 divinationUv;attribute vec3 divinationCenter;attribute float divinationPiece;varying vec2 foldUv;uniform float age;\n'+m.vertexShader.replace('void main(){vec4 q=vec4(position,1.);objectP=position;',`void main(){vec4 q=vec4(position,1.);objectP=position;foldUv=divinationUv;float t=max(0.,age-.1)${residue?'*.18':''},j=divinationPiece;vec3 d=q.xyz-divinationCenter;${MOTION[style]}q.xyz=divinationCenter+d;`);
  m.fragmentShader='varying vec2 foldUv;\n'+m.fragmentShader.slice(0,m.fragmentShader.indexOf('void main(){'))+`
void main(){if(!permitted(worldP))discard;
 float soft=.45+.55*sin(clamp(foldUv.x,0.,1.)*3.14159265);float rim=pow(abs(foldUv.y-.5)*2.,2.);
 float a=opacity*soft*(.72+.28*rim);if(a<.006)discard;gl_FragColor=vec4(mix(tint,hot,.16+.4*rim),a);
 #include <colorspace_fragment>
}`;
  m.depthTest=true;m.depthWrite=false;m.forceSinglePass=true;m.blending=T.NormalBlending;m.needsUpdate=true;mesh.frustumCulled=false;
  k.updates.push(age=>{const t=age-.1,open=smooth(t/DIVINATION_PEAKS[style]),fade=1-smooth((t-1.10)/1.1);m.opacity=(residue?.23:.78)*open*fade;mesh.visible=m.opacity>.001;});
}
export function buildDivinationSpellVisual(k){
  const id=divinationSpellId(k.event);if(!id)return false;
  const style=divinationStyle(k.event),residue=!divinationFiniteSpell(k.event);
  if(k.event.templateId){
    // makeVfxKit already validated the real public footprint. No drawable or
    // cue is created; the existing finished hook retains its deletion safeguards.
    k.duration=2.5;k.root.userData.divinationSpell=id;k.root.userData.divinationMode='silent-native-template-stage';return true;
  }
  // Outside the source model's core; never place art at a selected target or a
  // remote sensor. A changed visible source is rebuilt by the existing bridge.
  if(k.event.lifecycle?.phase!=='sustain'){
    const b=batch();motif(b,style,[k.source.x-1.05,k.source.y+.88,k.source.z],1.25,k.economy,false);layer(k,b,style,false);
  }
  if(residue){const b=batch();motif(b,style,[k.source.x-.90,k.source.y+.48,k.source.z+.12],.72,k.economy,true);layer(k,b,style,true);}
  k.duration=2.5;k.root.userData.divinationSpell=id;k.root.userData.divinationStyle=style;k.root.userData.divinationMode=residue?'source-neutral-residue':'finite-attempt';return true;
}
