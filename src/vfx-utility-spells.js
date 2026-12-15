import * as T from 'three';

// Exact audited native presentation identities. Never infer outcomes or paths.
const ROUTES=Object.freeze({
  "alter-self":["arcane", "veil", "alteration-invocation", "residue"],
  "ashardalons-stride":["arcane", "aura", "movement-invocation", "residue"],
  "banishment":["teleport", "portal", "spacefold-invocation", "finite"],
  "barkskin":["arcane", "shield", "alteration-invocation", "residue"],
  "blink":["teleport", "portal", "spacefold-invocation", "residue"],
  "chromatic-orb":["arcane", "projectile", "alteration-invocation", "finite"],
  "control-water":["arcane", "vortex", "material-shaping", "residue"],
  "control-wind":["arcane", "vortex", "material-shaping", "residue"],
  "create-food-and-water":["arcane", "rune", "material-shaping", "finite"],
  "create-or-destroy-water":["arcane", "rune", "material-shaping", "finite"],
  "dancing-lights":["arcane", "orbit", "alteration-invocation", "residue"],
  "darkvision":["arcane", "rune", "alteration-invocation", "residue"],
  "dimension-door":["teleport", "portal", "spacefold-invocation", "finite"],
  "dispel-evil-and-good":["arcane", "vortex", "alteration-invocation", "residue"],
  "dispel-magic":["arcane", "vortex", "alteration-invocation", "finite"],
  "dragons-breath":["arcane", "cone", "alteration-invocation", "residue"],
  "earthbind":["arcane", "vines", "alteration-invocation", "finite"],
  "elemental-bane":["arcane", "rune", "alteration-invocation", "finite"],
  "enlargereduce":["arcane", "aura", "alteration-invocation", "residue"],
  "fabricate":["arcane", "rune", "material-shaping", "finite"],
  "far-step":["teleport", "portal", "spacefold-invocation", "residue"],
  "goodberry":["arcane", "aura", "material-shaping", "finite"],
  "gust":["arcane", "cone", "alteration-invocation", "finite"],
  "jims-magic-missile":["arcane", "projectile", "alteration-invocation", "finite"],
  "knock":["arcane", "rune", "material-shaping", "finite"],
  "meld-into-stone":["arcane", "veil", "material-shaping", "finite"],
  "mending":["arcane", "contact", "material-shaping", "finite"],
  "message":["arcane", "rune", "communication-invocation", "finite"],
  "misty-step":["teleport", "portal", "spacefold-invocation", "finite"],
  "mold-earth":["arcane", "ground", "material-shaping", "finite"],
  "pass-without-trace":["shadow-veil", "veil", "movement-invocation", "residue"],
  "passwall":["arcane", "portal", "spacefold-invocation", "finite"],
  "planar-binding":["arcane", "tether", "alteration-invocation", "finite"],
  "polymorph":["arcane", "veil", "alteration-invocation", "finite"],
  "prestidigitation":["arcane", "rune", "alteration-invocation", "finite"],
  "purify-food-and-drink":["arcane", "rune", "material-shaping", "finite"],
  "pyrotechnics":["arcane", "blast", "alteration-invocation", "finite"],
  "rope-trick":["rope-trick", "portal", "spacefold-invocation", "finite"],
  "sending":["arcane", "rune", "communication-invocation", "finite"],
  "shape-water":["arcane", "ground", "material-shaping", "finite"],
  "skill-empowerment":["arcane", "aura", "alteration-invocation", "residue"],
  "skywrite":["arcane", "storm", "communication-invocation", "finite"],
  "stone-shape":["arcane", "ground", "material-shaping", "finite"],
  "telekinesis":["arcane", "rune", "material-shaping", "residue"],
  "teleportation-circle":["teleport", "portal", "spacefold-invocation", "finite"],
  "thaumaturgy":["arcane", "rune", "communication-invocation", "finite"],
  "thunder-step":["teleport", "vortex", "spacefold-invocation", "finite"],
  "tiny-servant":["arcane", "rune", "material-shaping", "finite"],
  "vortex-warp":["teleport", "portal", "spacefold-invocation", "finite"],
  "water-breathing":["arcane", "aura", "alteration-invocation", "residue"],
  "zephyr-strike":["arcane", "weapon", "movement-invocation", "residue"],
});
export const UTILITY_SPELL_IDS=Object.freeze(Object.keys(ROUTES));
export const UTILITY_RESIDUE_IDS=Object.freeze(UTILITY_SPELL_IDS.filter(id=>ROUTES[id][3]==='residue'));
export const UTILITY_FINITE_IDS=Object.freeze(UTILITY_SPELL_IDS.filter(id=>ROUTES[id][3]==='finite'));
export function utilitySpellId(e){const r=typeof e?.spellId==='string'&&Object.hasOwn(ROUTES,e.spellId)&&ROUTES[e.spellId];return r&&e.effect===r[0]&&e.visualVariant===r[1]?e.spellId:null;}
export const utilityStyle=e=>utilitySpellId(e)?ROUTES[e.spellId][2]:null;
export const utilityTemplateStage=e=>!!utilitySpellId(e)&&typeof e.templateId==='string'&&!!e.templateId.trim();
export const utilityResidue=e=>!!utilitySpellId(e)&&UTILITY_RESIDUE_IDS.includes(e.spellId)&&!e.templateId;
export const utilityFiniteSpell=e=>!!utilitySpellId(e);
export function utilitySpellRejected(e){
  if(!utilitySpellId(e))return false;
  return typeof e.sourceKey!=='string'||!e.sourceKey.trim()||e.sourceKey.length>512||e.spatial===false||e.geometryMasked===true
    ||(e.targetKeys!=null&&(!Array.isArray(e.targetKeys)||e.targetKeys.some(k=>typeof k!=='string'||!k.trim()||k.length>512)))
    ||(e.templateId!=null&&(typeof e.templateId!=='string'||!e.templateId.trim()||e.templateId.length>512||e.area!==true||e.spatial!==true||e.motion!==null))
    ||![undefined,'opening','sustain'].includes(e.lifecycle?.phase)
    ||(e.lifecycle?.mode==='persistent'&&(typeof e.lifecycle.key!=='string'||!e.lifecycle.key.trim()||e.lifecycle.key.length>512))
    ||(!utilityResidue(e)&&!utilityTemplateStage(e)&&e.lifecycle?.phase==='sustain');
}
// Whole-cast clocks, no template engine: exact native ownership alone keeps a
// silent stage/residue alive. Adoption uses the existing root and absolute age.
export function bindUtilityNativeVisual(visual,event,{age=0}={}){
  if(!utilitySpellId(event)||utilitySpellRejected(event)||event.lifecycle?.mode!=='persistent'||!visual||visual.end||!Number.isFinite(age)||age<0)return null;
  const stage=utilityTemplateStage(event),residue=utilityResidue(event);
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
      else root.traverse(o=>{if(o.name.startsWith('utility-source-residue-')){o.visible=release>0;o.material.opacity=.30*release*(resumed?1:smooth(t/.55));o.material.uniforms.opacity.value=o.material.opacity;}});
      if(endAt!==null&&t-endAt>=.48){finished=true;root.visible=false;}
    },
    end(reason='native-ended'){if(disposed||endAt!==null)return false;endAt=lastAge;root.userData.endReason=reason;return true;},
    dispose(){if(disposed)return;disposed=true;visual.dispose();}
  };
}
export const UTILITY_PEAKS=Object.freeze({'movement-invocation':.34956916099773244,'spacefold-invocation':.1327437641723356,'material-shaping':.12045351473922902,'communication-invocation':.27988662131519276,'alteration-invocation':.12045351473922902});
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
const batch=()=>({p:[],normal:[],center:[],piece:[],uv:[],ix:[]});
// Closed soft cross-sections provide real overhead width/depth. Each curved
// light wisp is tapered, merged into one draw, and unrelated to world objects.
function wisp(b,path,width,depth,c,j,segments,scale){
 const first=b.p.length/3,sides=4;
 for(let i=0;i<=segments;i++){
  const t=i/segments,p=path(t),lo=path(Math.max(0,t-.002)),hi=path(Math.min(1,t+.002));
  const tangent=new T.Vector3(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2]).normalize();
  const side=new T.Vector3(-tangent.z,0,tangent.x);if(side.lengthSq()<.001)side.set(1,0,0);side.normalize();
  const up=new T.Vector3().crossVectors(tangent,side).normalize(),taper=.08+.92*Math.pow(Math.sin(t*Math.PI),.65);
  for(let s=0;s<sides;s++){
   const a=s/sides*Math.PI*2,n=side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up,Math.sin(a));
   const offset=side.clone().multiplyScalar(Math.cos(a)*width*taper).addScaledVector(up,Math.sin(a)*depth*taper);
   b.p.push(c[0]+(p[0]+offset.x)*scale,c[1]+(p[1]+offset.y)*scale,c[2]+(p[2]+offset.z)*scale);b.normal.push(...n.toArray());b.center.push(...c);b.piece.push(j);b.uv.push(t,s/sides);
   if(i){const q=first+i*sides+s,r=first+i*sides+(s+1)%sides;b.ix.push(q-sides,r-sides,q,q,r-sides,r);}
  }
 }
}
function motif(b,style,c,economy,residue){
 const count=residue?2:style==='communication-invocation'?4:style==='spacefold-invocation'?2:3;
 const n=residue?(economy?4:8):(economy?6:style==='communication-invocation'?10:12),scale=residue?.56:1;
 for(let j=0;j<count;j++){
  let path,width=.115,depth=.075;
  if(style==='movement-invocation')path=t=>[(t-.5)*1.12+(j-1)*.12,Math.sin(t*Math.PI)*.28+(j-1)*.22,(j-1)*.29+Math.sin(t*Math.PI*1.5)*.16];
  else if(style==='spacefold-invocation'){path=t=>{const a=-1.15+t*2.3;return[(j?1:-1)*(.22+.32*Math.cos(a)),Math.sin(a)*.61,(j?1:-1)*.28+Math.sin(a)*.42];};width=.15;depth=.10;}
  else if(style==='material-shaping'){path=t=>{return[(t-.5)*.78+(j-1)*.10,Math.sin(t*Math.PI*2+j)*.10+(j-1)*.16,(j-1)*.29+Math.sin(t*Math.PI*2)*.12];};width=.13;depth=.075;}
  else if(style==='communication-invocation'){path=t=>[(j-1.5)*.30+Math.sin(t*Math.PI)*.17,(t-.5)*.47+(j%2-.5)*.25,(j%2-.5)*.54+(t-.5)*.58];width=.105;depth=.08;}
  else {path=t=>{const a=j*2.094+t*1.2;return[Math.cos(a)*(.16+Math.sin(t*Math.PI)*.31),(t-.5)*.9,Math.sin(a)*(.16+Math.sin(t*Math.PI)*.31)];};width=.14;depth=.085;}
  wisp(b,path,width,depth,c,j,n,scale);
 }
}
const MOTION={
 'movement-invocation':'float a=sin(min(t,1.5)*2.094);d.x+=a*.22;d.y+=sin(t*2.+j)*.055;',
 'spacefold-invocation':'float a=exp(-t*3.);d.x+=(j-.5)*a*.27;d.z+=(j-.5)*sin(t*2.)*.18;',
 'material-shaping':'float a=.55*exp(-t*2.);d.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*d.xz;d.y+=(j-1.)*.10*exp(-t*3.);',
 'communication-invocation':'float a=sin(clamp(t-j*.10,0.,.8)*3.92699);d.y+=a*.19;d.z+=a*(mod(j,2.)-.5)*.13;',
 'alteration-invocation':'float a=.32*sin(t*1.8+j*.4);d.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*d.xz;d.y*=.85+.15*(1.-exp(-t*3.));'
};
const COLORS={'movement-invocation':0x9ac7cf,'spacefold-invocation':0xb2a4dc,'material-shaping':0xc7c3a2,'communication-invocation':0xc5b5d3,'alteration-invocation':0x98c9b3};
function layer(k,b,style,residue){
 const g=new T.BufferGeometry();for(const[name,a,n]of[['position',b.p,3],['normal',b.normal,3],['utilityCenter',b.center,3],['utilityPiece',b.piece,1],['utilityUv',b.uv,2]])g.setAttribute(name,new T.Float32BufferAttribute(a,n));g.setIndex(b.ix);
 const mesh=k.mesh((residue?'utility-source-residue-':'source-casting-utility-')+style,g,{style:'mist',color:COLORS[style],hot:0xf1efe6,clip:false}),m=mesh.material;
 m.vertexShader='attribute vec3 utilityCenter;attribute float utilityPiece;attribute vec2 utilityUv;varying vec2 wispUv;uniform float age;\n'+m.vertexShader.replace('void main(){vec4 q=vec4(position,1.);objectP=position;',`void main(){vec4 q=vec4(position,1.);objectP=position;wispUv=utilityUv;float t=max(0.,age-.1)${residue?'*.18':''},j=utilityPiece;vec3 d=q.xyz-utilityCenter;${MOTION[style]}q.xyz=utilityCenter+d;`);
 m.fragmentShader='varying vec2 wispUv;\n'+m.fragmentShader.slice(0,m.fragmentShader.indexOf('void main(){'))+`void main(){if(!permitted(worldP))discard;
 float rim=pow(1.-abs(dot(normalize(normalV),normalize(viewV))),1.4);
 float soft=pow(max(0.,sin(wispUv.x*3.14159265)),.55);
 float a=opacity*soft*(.30+.30*rim);if(a<.006)discard;
 gl_FragColor=vec4(mix(tint,hot,.24+.32*rim),a);
 #include <colorspace_fragment>
}`;
 m.depthTest=true;m.depthWrite=false;m.forceSinglePass=true;m.blending=T.NormalBlending;m.needsUpdate=true;mesh.frustumCulled=false;
 k.updates.push(age=>{const t=age-.1;m.opacity=residue?0:.94*(.12*smooth(t/.007)+.88*smooth(t/UTILITY_PEAKS[style]))*(1-smooth((t-1.05)/1.15));mesh.visible=m.opacity>.001;});
}
export function buildUtilitySpellVisual(k){
 const id=utilitySpellId(k.event);if(!id)return false;const style=utilityStyle(k.event);
 k.duration=2.5;k.root.userData.utilitySpell=id;k.root.userData.utilityStyle=style;
 if(utilityTemplateStage(k.event)){k.root.userData.utilityMode='silent-native-template-stage';return true;}
 if(k.event.lifecycle?.phase!=='sustain'){const b=batch();motif(b,style,[k.source.x-1.14,k.source.y+.38,k.source.z],k.economy,false);layer(k,b,style,false);}
 if(utilityResidue(k.event)){const b=batch();motif(b,style,[k.source.x-1.00,k.source.y+.12,k.source.z+.12],k.economy,true);layer(k,b,style,true);}
 k.root.userData.utilityMode=utilityResidue(k.event)?'native-neutral-source-residue':'finite-opening';return true;
}
