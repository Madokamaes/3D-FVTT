import * as T from 'three';
import {COMBAT_NATURE_AUDIO_MAPPING,COMBAT_NATURE_AUDIO_TIMING} from './spell-fx-audio-v041.js';
import {elementalConeAxis} from './vfx-elemental-spells.js';

// Audited canonical identity, actual native variant, shared form, lifetime policy.
// No feature-name extension: Divine Smite remains on the old feature fallback.
const ROUTES=Object.freeze({
  "aganazzars-scorcher": ["fire","beam","beam","current",false,false],
  "arms-of-hadar": ["necrotic","vortex","blast","inward",false,false],
  "bestow-curse": ["necrotic","rune","nature","broken",true,true],
  "blight": ["necrotic","swarm","nature","inward",false,false],
  "blinding-smite": ["divine-smite","weapon","weapon","rays",true,false],
  "blindnessdeafness": ["necrotic","veil","nature","broken",true,true],
  "booming-bladetce": ["thunder","weapon","weapon","pressure",true,false],
  "branding-smite": ["divine-smite","weapon","weapon","slats",true,false],
  "burning-hands": ["fire","cone","cone","fork",false,false],
  "cloud-of-daggers": ["cloud","orbit","ground","slats",true,true],
  "contagion": ["poison","swarm","nature","seed",false,false],
  "continual-flame": ["fire","column","ground","tongue",true,true],
  "control-flames": ["fire","rune","ground","fork",true,true],
  "cordon-of-arrows": ["thorns","weapon","nature","lance",true,true],
  "create-bonfire": ["fire","column","ground","tongue",true,true],
  "dawn": ["sacred-flame","storm","ground","petal",true,true],
  "daylight": ["sacred-flame","column","ground","rays",true,true],
  "dust-devil": ["cloud","vortex","ground","helix",true,true],
  "earth-tremor": ["force","blast","blast","pressure",false,false],
  "elemental-weapon": ["mark","weapon","weapon","braid",true,false],
  "enervation": ["necrotic","beam","beam","inward",true,false],
  "ensnaring-strike": ["ensnare","vines","nature","branch",true,true],
  "entangle": ["ensnare","vines","nature","branch",true,true],
  "faerie-fire": ["mark","rune","nature","petal",true,true],
  "feign-death": ["feign-death","veil","nature","feather",true,true],
  "fire-bolt": ["fire-bolt","projectile","projectile","tongue",false,false],
  "flame-arrows": ["fire","weapon","weapon","lance",true,false],
  "flame-strike": ["fire","column","blast","descent",false,false],
  "flaming-sphere": ["fire","orbit","ground","current",true,true],
  "frost-finger": ["cold","cone","cone","crystal",false,false],
  "frostbite": ["cold","contact","blast","crystal",false,false],
  "gentle-repose": ["necrotic","veil","nature","feather",true,true],
  "glyph-of-warding": ["mark","rune","ground","broken",true,true],
  "green-flame-blade": ["fire","weapon","weapon","fork",true,false],
  "guiding-bolt": ["guiding-bolt","projectile","projectile","lance",false,false],
  "gust-of-wind": ["wind","beam","beam","helix",true,false],
  "hail-of-thorns": ["thorns","swarm","nature","thorn",false,false],
  "hellish-rebuke": ["fire","column","blast","tongue",false,false],
  "holy-weapon": ["mark","weapon","weapon","petal",true,false],
  "hunters-mark": ["mark","rune","nature","broken",true,true],
  "ice-storm": ["cold","storm","blast","hail",false,false],
  "immolation": ["fire","column","ground","fork",true,true],
  "infestation": ["poison","swarm","nature","seed",false,false],
  "life-transference": ["necrotic","tether","beam","broken",false,false],
  "light": ["sacred-flame","rune","ground","rays",true,true],
  "lightning-lure": ["lightning","tether","beam","zigzag",false,false],
  "magic-missile": ["magic-missile","projectile","projectile","braid",false,false],
  "magic-weapon": ["mark","weapon","weapon","slats",true,false],
  "maximilians-earthen-grasp": ["force","vines","nature","crystal",true,true],
  "melfs-minute-meteors": ["fire","orbit","ground","seed",true,true],
  "moonbeam": ["sacred-flame","column","ground","descent",true,true],
  "negative-energy-flood": ["necrotic","swarm","blast","inward",false,false],
  "ray-of-enfeeblement": ["necrotic","beam","beam","pulse",true,false],
  "ray-of-frost": ["ray-of-frost","projectile","projectile","crystal",false,false],
  "rimes-binding-ice": ["cold","cone","cone","feather",false,false],
  "sacred-flame": ["sacred-flame","column","blast","petal",false,false],
  "searing-smite": ["fire","weapon","weapon","tongue",true,false],
  "shadow-blade": ["mark","weapon","weapon","broken",true,false],
  "sickening-radiance": ["sacred-flame","storm","ground","petal",true,true],
  "snare": ["ensnare","vines","nature","branch",true,true],
  "snillocs-snowball-swarm": ["cold","storm","blast","hail",false,false],
  "speak-with-dead": ["necrotic","rune","nature","broken",true,true],
  "spike-growth": ["thorns","ground","nature","thorn",true,true],
  "spirit-guardians": ["spirit-guardians","orbit","ground","slats",true,true],
  "spirit-shroud": ["necrotic","orbit","ground","broken",true,true],
  "spray-of-cards": ["force","projectile","projectile","cards",false,false],
  "storm-sphere": ["force","storm","ground","helix",true,true],
  "sunbeam": ["sacred-flame",null,"beam","rays",true,false],
  "sunburst": ["sacred-flame",null,"blast","rays",false,false],
  "tashas-caustic-brew-tce": ["acid","cone","cone","droplet",false,false],
  "thunderclap": ["thunder","blast","blast","pressure",false,false],
  "thunderous-smite": ["thunder","weapon","weapon","pressure",true,false],
  "transmute-rock": ["force","ground","ground","crystal",true,true],
  "vitriolic-sphere": ["acid","blast","blast","droplet",false,false],
  "wither-and-bloom": ["necrotic","swarm","blast","seed",false,false],
  "word-of-radiance": ["sacred-flame","blast","blast","petal",false,false],
});
export const COMBAT_NATURE_SPELL_IDS=Object.freeze(Object.keys(ROUTES));
export const COMBAT_NATURE_DEFERRED_IDS=Object.freeze(['divine-smite']);
export const COMBAT_NATURE_RESIDUE_IDS=Object.freeze(COMBAT_NATURE_SPELL_IDS.filter(id=>ROUTES[id][4]));
export const COMBAT_NATURE_AREA_IDS=Object.freeze(COMBAT_NATURE_SPELL_IDS.filter(id=>ROUTES[id][5]));
export function combatNatureSpellId(e){const r=typeof e?.spellId==='string'&&Object.hasOwn(ROUTES,e.spellId)&&ROUTES[e.spellId];return r&&e.effect===r[0]&&e.visualVariant===r[1]?e.spellId:null;}
export const combatNatureFamily=e=>combatNatureSpellId(e)?ROUTES[e.spellId][2]:null;
export const combatNatureForm=e=>combatNatureSpellId(e)?ROUTES[e.spellId][3]:null;
export const combatNatureTemplateStage=e=>!!combatNatureSpellId(e)&&typeof e.templateId==='string'&&!!e.templateId.trim();
export const combatNatureResidue=e=>!!combatNatureSpellId(e)&&!e.templateId&&ROUTES[e.spellId][4];
export const combatNatureContinuous=e=>combatNatureTemplateStage(e)||combatNatureResidue(e);
export function combatNatureSpellRejected(e){
 if(!combatNatureSpellId(e))return false;
 return typeof e.sourceKey!=='string'||!e.sourceKey.trim()||e.sourceKey.length>512||e.spatial===false||e.geometryMasked===true
  ||(e.targetKeys!=null&&(!Array.isArray(e.targetKeys)||e.targetKeys.some(k=>typeof k!=='string'||!k.trim()||k.length>512)))
  ||(e.templateId!=null&&(typeof e.templateId!=='string'||!e.templateId.trim()||e.templateId.length>512||e.area!==true||e.spatial!==true||e.motion!==null||e.targets?.length!==1))
  ||![undefined,'opening','sustain'].includes(e.lifecycle?.phase)
  ||(e.lifecycle?.mode==='persistent'&&(typeof e.lifecycle.key!=='string'||!e.lifecycle.key.trim()||e.lifecycle.key.length>512))
  ||(!combatNatureContinuous(e)&&e.lifecycle?.phase==='sustain');
}
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
// Native ownership controls neutral residue only. One finite opening is never
// replayed as periodic damage/healing. Adopting uses the same root and age.
export function bindCombatNatureNativeVisual(visual,event,{age=0}={}){
 if(!combatNatureContinuous(event)||combatNatureSpellRejected(event)||event.lifecycle?.mode!=='persistent'||!visual||visual.end||!Number.isFinite(age)||age<0)return null;
 const resumed=event.lifecycle.phase==='sustain';
 if(!resumed&&age>=visual.duration)return null;
 const root=visual.root,held=[];root.traverse(o=>{if(o.userData.combatNatureSustain)held.push(o);});
 root.userData.lifecycle='persistent';root.userData.lifecycleKey=event.lifecycle.key;
 let lastAge=age,endAt=null,finished=false,disposed=false;
 return {root,duration:Infinity,cues:resumed?[]:visual.cues,openingDuration:resumed?0:visual.duration,endingDuration:.48,
  get phase(){return endAt!==null?'ending':!resumed&&lastAge<visual.duration?'opening':'sustain';},get finished(){return finished;},
  update(t){if(disposed||!Number.isFinite(t)||t<0)return;lastAge=t;visual.update(t);const release=endAt===null?1:1-smooth((t-endAt)/.48);
   for(const o of held){o.visible=release>0;o.material.opacity=(o.userData.combatNatureArea?.43:.55)*release*(resumed?1:smooth(t/.5));o.material.uniforms.opacity.value=o.material.opacity;}
   if(endAt!==null&&t-endAt>=.48){finished=true;root.visible=false;}
  },
  end(reason='native-ended'){if(disposed||endAt!==null)return false;endAt=lastAge;root.userData.endReason=reason;return true;},
  dispose(){if(disposed)return;disposed=true;visual.dispose();}
 };
}
const TAU=Math.PI*2;
const FAMILIES=['projectile','beam','cone','blast','ground','weapon','nature'];
const FORMS=['tongue','lance','braid','crystal','cards','current','inward','helix','broken','zigzag','pulse','rays','fork','feather','droplet','pressure','descent','hail','petal','seed','slats','branch','thorn'];
const batch=()=>({p:[],center:[],dest:[],uv:[],piece:[],ix:[]});
function vertex(b,p,c,d,uv,j){b.p.push(...p);b.center.push(...c);b.dest.push(...d);b.uv.push(...uv);b.piece.push(j);}
// True width and depth remain readable from an overhead board camera. Geometry
// is batched once; all subsequent movement is bounded shader arithmetic.
function wisp(b,path,width,depth,c,d,j,steps,scale=1){
 const first=b.p.length/3,sides=4;
 for(let i=0;i<=steps;i++){
  const t=i/steps,p=path(t),lo=path(Math.max(0,t-.002)),hi=path(Math.min(1,t+.002));
  const tangent=new T.Vector3(hi[0]-lo[0],hi[1]-lo[1],hi[2]-lo[2]).normalize(),side=new T.Vector3(-tangent.z,0,tangent.x);
  if(side.lengthSq()<.001)side.set(1,0,0);side.normalize();const up=new T.Vector3().crossVectors(tangent,side).normalize();
  const taper=.10+.90*Math.pow(Math.max(0,Math.sin(t*Math.PI)),.65);
  for(let s=0;s<sides;s++){
   const a=s/sides*TAU,offset=side.clone().multiplyScalar(Math.cos(a)*width*taper).addScaledVector(up,Math.sin(a)*depth*taper);
   vertex(b,[c[0]+(p[0]+offset.x)*scale,c[1]+(p[1]+offset.y)*scale,c[2]+(p[2]+offset.z)*scale],c,d,[t,s/sides],j);
   if(i){const x=first+i*sides+s,y=first+i*sides+(s+1)%sides;b.ix.push(x-sides,y-sides,x,x,y-sides,y);}
  }
 }
}
function facet(b,points,c,d,j){const first=b.p.length/3;points.forEach((p,i)=>vertex(b,p,c,d,[i/Math.max(1,points.length-1),i%2],j));for(let i=1;i<points.length-1;i++)b.ix.push(first,first+i,first+i+1);}
function crystal(b,c,d,j,scale,flat=false){
 const a=j*2.39996,x=Math.cos(a)*.30*scale,z=Math.sin(a)*.30*scale,y=(j%2)*.17*scale;
 const p=[[x-.12*scale,y,z],[x+.13*scale,y+.04*scale,z+.04*scale],[x+.04*scale,y+(flat?.19:.48)*scale,z],[x,y+.03*scale,z-.10*scale]].map(p=>p.map((v,i)=>v+c[i]));
 for(const ix of [[0,1,2],[0,3,1],[0,2,3],[1,3,2]])facet(b,ix.map(i=>p[i]),c,d,j);
}
function motif(b,{family,form,c,d=c,economy=false,low=false,scale=1}){
 const n=low?(economy?3:4):(economy?5:8),count=low?2:3;
 const line=(p,w,h,j)=>wisp(b,p,w,h,c,d,j,n,scale);
 if(['crystal','hail','thorn','seed'].includes(form)){
  for(let j=0;j<(low?3:economy?4:6);j++)crystal(b,c,d,j,scale*(form==='seed'?.5:1),form==='thorn'||form==='seed');
 }else if(form==='cards'||form==='slats'){
  for(let j=0;j<count;j++){
   const a=(j-1)*.45,x=(j-1)*.32,y=(j%2)*.11,pitch=.62+(j%2)*.18;
   const outline=form==='slats'?[[-.095,-.38],[.095,-.38],[.11,.20],[0,.55],[-.11,.20]]:[[-.18,-.29],[.18,-.29],[.18,.29],[-.18,.29]];
   const point=([u,v],z)=>{const xx=x+u*Math.cos(a)-v*Math.sin(a),yy=y+u*Math.sin(a)+v*Math.cos(a);return[c[0]+xx*scale,c[1]+(yy*Math.cos(pitch)-z*Math.sin(pitch))*scale,c[2]+((j-1)*.22+yy*Math.sin(pitch)+z*Math.cos(pitch))*scale];};
   const front=outline.map(p=>point(p,.045)),back=outline.map(p=>point(p,-.045));
   facet(b,front,c,d,j);facet(b,back.slice().reverse(),c,d,j);
   for(let q=0;q<outline.length;q++){const next=(q+1)%outline.length;facet(b,[front[q],back[q],back[next],front[next]],c,d,j);}
  }
 }else if(form==='pressure'||form==='broken'){
  for(let j=0;j<count;j++)line(t=>{const a=j*TAU/3+.18+t*(form==='broken'?1.15:1.62),r=.40+(j%2)*.16;return[Math.cos(a)*r,(j-1)*.13+Math.sin(t*Math.PI)*.10,Math.sin(a)*r];},.10,.07,j);
 }else if(form==='branch'){
  line(t=>[(t-.5)*.3,t*.8-.4,Math.sin(t*4)*.10],.10,.065,0);
  for(let j=0;j<2;j++)line(t=>[(j?1:-1)*t*.46,t*.30-.04,Math.sin(t*3+j)*.18],.075,.06,j+1);
 }else if(form==='petal'||form==='descent'||form==='rays'){
  for(let j=0;j<count;j++)line(t=>{const a=j*TAU/3,r=form==='rays'?.22+t*.38:Math.sin(t*Math.PI)*.4;return[Math.cos(a)*r,(t-.5)*(form==='descent'?1.35:.95),Math.sin(a)*r];},form==='rays'?.09:.16,.075,j);
 }else if(form==='pulse'){
  for(let j=0;j<count;j++)line(t=>[(j-(count-1)/2)*.40+(t-.5)*.22,Math.sin(t*Math.PI)*.16,(j%2-.5)*.24+Math.sin(t*3)*.04],.12,.08,j);
 }else if(form==='helix'){
  for(let j=0;j<(low?1:2);j++)line(t=>{const a=t*5+j*Math.PI;return[(t-.5)*1.1,Math.sin(a)*.26,Math.cos(a)*.26];},.11,.075,j);
 }else if(form==='fork'||form==='tongue'||form==='feather'){
  for(let j=0;j<count;j++)line(t=>[(t-.5)*.80+(j-1)*.12,(j-1)*.20+Math.sin(t*Math.PI)*(.24+j*.05),Math.sin(t*(form==='feather'?5:3)+j)*.27],form==='tongue'?.16:.12,.07,j);
 }else if(form==='droplet'){
  for(let j=0;j<count;j++)line(t=>[(j-1)*.28+Math.sin(t*2)*.08,(t-.5)*.7,(j%2-.5)*.35+Math.sin(t*3)*.13],.16,.11,j);
 }else{
  for(let j=0;j<count;j++)line(t=>{
   const wave=form==='zigzag'?Math.abs((t*4)%2-1)*.34-.17:Math.sin(t*(form==='braid'?TAU:Math.PI)+(j-1)*1.7)*.19;
   return[(t-.5)*(form==='lance'?1.5:1.08),wave+(j-1)*.14,Math.cos(t*5+j*2.094)*(form==='lance'?.05:.18)];
  },form==='lance'?.12:.08,.065,j);
 }
}
// Only matching, public endpoint keys are usable. Extra coordinates, duplicate
// keys and absent target identity cannot manufacture another selected endpoint.
// The audited primary Activities of these two spells are damage/save, not
// attacks. Their one public selection trail is still finite and never counts
// missiles/hits. Auxiliary/future Activities retain source/site cues only.
export function combatNatureTravel(e){
 if(!combatNatureSpellId(e)||combatNatureFamily(e)!=='projectile')return false;
 if(e.attack===true&&!e.damageOnly)return true;
 if(typeof e.activityUuid!=='string'||!e.activityUuid.endsWith('.Activity.dnd5eactivity000'))return false;
 return e.spellId==='magic-missile'&&e.damageOnly===true
  ||e.spellId==='spray-of-cards'&&e.attack===false&&e.damageOnly===false;
}
export function combatNatureEndpoints(k){
 if(k.event.templateId||k.event.area||k.event.spatial!==true||!Array.isArray(k.event.targetKeys)||k.event.targetKeys.length!==k.event.targets.length)return [];
 const seen=new Set(),out=[];for(let i=0;i<Math.min(8,k.event.targetKeys.length);i++){const key=k.event.targetKeys[i];if(seen.has(key))continue;seen.add(key);out.push(k.targets[i]);}return out;
}
function beam(b,source,target,form,economy,multi){
 const delta=target.map((v,i)=>v-source[i]),length=Math.hypot(...delta);if(length<.001)return;
 const direction=delta.map(v=>v/length),side=[-direction[2],0,direction[0]],sn=Math.hypot(...side);if(sn<.001){side[0]=1;side[2]=0;}else{side[0]/=sn;side[2]/=sn;}
 const count=form==='pulse'?3:form==='helix'||form==='braid'?2:1,baseSteps=multi?(economy?5:8):(economy?8:14),steps=form==='pulse'?Math.max(2,Math.floor(baseSteps/3)):baseSteps;
 for(let j=0;j<count;j++)wisp(b,t=>{
  if(form==='pulse')t=(j+t*.72)/3;
  const a=t*(form==='zigzag'?18:10)+j*Math.PI,wave=form==='zigzag'?(Math.abs((t*8)%2-1)-.5)*.17:Math.sin(a)*.10;
  return delta.map((v,i)=>v*t+side[i]*wave+(i===1?Math.cos(a)*.055:0));
 },.04,.04,source,source,j,steps);
}
// Reliable area geometry means actual public polygon vertices, not the radius
// fallback of the shared legacy kernel. Concave polygons are triangulated;
// tiny triangles remain visible without expanding any footprint.
function actualArea(k){
 const p=k.event.shape?.points;if(!k.area||!Array.isArray(p)||p.length<3||p.length>64)return null;
 return k.area;
}
function areaPieces(b,area,family,form,economy,residue){
 const p=area.points.map(([x,z])=>new T.Vector2(x,z)),tri=T.ShapeUtils.triangulateShape(p,[]),limit=economy?7:12;
 if(!tri.length)return;
 const triangles=tri.map(ix=>ix.map(j=>p[j]));
 const candidates=area.sample(limit*14);
 candidates.push(...triangles.map(([a,c,d])=>new T.Vector3((a.x+c.x+d.x)/3,area.center.y,(a.y+c.y+d.y)/3)));
 const clearances=candidates.map(q=>area.clearance(q.x,q.z)),maximum=Math.max(...clearances),chosen=[];
 const size=triangles.reduce((sum,[a,c,d])=>sum+Math.abs((c.x-a.x)*(d.y-a.y)-(c.y-a.y)*(d.x-a.x))*.5,0);
 if(size<.12||maximum<(form==='seed'?.14:.06)){
  for(const [a,c,d] of triangles){const x=(a.x+c.x+d.x)/3,z=(a.y+c.y+d.y)/3,center=[x,area.center.y+.13,z],first=b.p.length/3;
   for(const q of [a,c,d])vertex(b,[x+(q.x-x)*.998,center[1],z+(q.y-z)*.998],center,center,[.5,.5],0);b.ix.push(first,first+1,first+2);
  }return;
 }
 // Triangles supply certain interior anchors; deterministic sampling fills out
 // the footprint without a grid of per-cell objects or a guessed radius.
 const usable=candidates.map((q,i)=>({q,clearance:clearances[i]})).filter(v=>v.clearance>=Math.min(.2,maximum*.25));
 for(let j=0;j<limit&&usable.length;j++){
  let best=0,score=-Infinity;for(let i=0;i<usable.length;i++){const v=usable[i],distance=chosen.length?Math.min(...chosen.map(p=>Math.hypot(p.x-v.q.x,p.z-v.q.z))):v.clearance;
   const candidate=distance*(.35+Math.min(.7,v.clearance));if(candidate>score){score=candidate;best=i;}}
  const {q,clearance}=usable.splice(best,1)[0];if(chosen.length&&chosen.some(p=>Math.hypot(p.x-q.x,p.z-q.z)<.18))continue;chosen.push(q);
  const s=Math.min(1.05,clearance*.62);if(s<.012)continue;
  const center=[q.x,q.y+.13,q.z],first=b.p.length;
  motif(b,{family,form,c:center,economy,low:true,scale:s*(residue?.75:1)});
  // Natural branches lie low and open across the footprint, not upright poles.
  if(family==='nature'&&form==='branch')for(let i=first;i<b.p.length;i+=3){const y=b.p[i+1]-center[1],z=b.p[i+2]-center[2];b.p[i+1]=center[1]+z*.35;b.p[i+2]=center[2]+y;}
 }

}
const VERTEX=`attribute vec3 cnCenter;attribute vec3 cnDest;attribute vec2 cnUv;attribute float cnPiece;
 varying vec2 formUv;varying vec3 formLocal;uniform float age,familyMode,formMode,roleMode;
`;
const MOVE=`formUv=cnUv;float t=max(0.,age-.10),j=cnPiece;vec3 d=q.xyz-cnCenter;formLocal=d;
 if(roleMode>3.5){d.y+=sin(t*.7+j)*.018;}
 else if(roleMode>2.5){d.y+=sin(t*1.1+j)*.028;}
 else if(roleMode>1.5){float u=smoothstep(.1,.72,age);q.xyz+=mix(vec3(0.),cnDest-cnCenter,u);}
 else if(familyMode<.5){d.y+=sin(t*3.+j)*.045;}
 else if(familyMode<1.5){d.y+=sin(t*4.+j)*.035;}
 else if(familyMode<2.5){d.x*=.75+.25*smoothstep(0.,.5,t);}
 else if(familyMode<3.5){float u=smoothstep(.0,.85,t);d.xz*=.65+u*.55;d.y+=(formMode==16.||formMode==17.?1.-u:u*.18);}
 else if(familyMode<4.5){d.y+=sin(t*1.8+j)*.06;}
 else if(familyMode<5.5){d.y+=sin(clamp(t-j*.05,0.,1.)*3.14159)*.14;}
 else{d.y+=sin(t*2.+j)*.04;}
 if(roleMode<1.5){if(formMode==6.)d.xz*=1.-.35*smoothstep(.0,1.,t);if(formMode==4.||formMode==20.){float a=.35*sin(t*3.+j);d.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*d.xz;}q.xyz=cnCenter+d;}
 else if(roleMode>2.5)q.xyz=cnCenter+d;
`;
const FRAGMENT=`void main(){if(!permitted(worldP))discard;
 float rim=pow(1.-abs(dot(normalize(normalV),normalize(viewV))),1.5);
 float soft=.35+.65*pow(max(0.,sin(formUv.x*3.14159265)),.5);
 float flow=.75+.25*sin(formUv.x*17.-age*(formMode==6.?-7.:7.));
 float a=opacity*soft*(.32+.28*rim)*flow;if(a<.006)discard;
 gl_FragColor=vec4(mix(tint,hot,.23+.34*rim),a);
 #include <colorspace_fragment>
}`;
export const COMBAT_NATURE_VISUAL_PEAK=.16;
const LEGACY_SOURCE_PEAKS=Object.freeze({'burning-hands':.159546485,'fire-bolt':.159546485,'ice-storm':.202199546,'ray-of-frost':.202199546});
function layer(k,b,family,form,{role='opening',area=false,start=.10,peak=COMBAT_NATURE_VISUAL_PEAK,end=2.35}={}){
 if(!b.ix.length)return null;
 const g=new T.BufferGeometry();for(const[name,a,n]of[['position',b.p,3],['cnCenter',b.center,3],['cnDest',b.dest,3],['cnUv',b.uv,2],['cnPiece',b.piece,1]])g.setAttribute(name,new T.Float32BufferAttribute(a,n));g.setIndex(b.ix);g.computeVertexNormals();
 const mesh=k.mesh(`combat-nature-${role}-${family}-${form}`,g,{style:'mist',color:k.profile.colors[0],hot:k.profile.colors[1],clip:area}),m=mesh.material;
 const held=role==='residue'||role==='area-residue';mesh.userData.combatNatureSustain=held;mesh.userData.combatNatureArea=area;
 Object.assign(m.uniforms,{familyMode:{value:FAMILIES.indexOf(family)},formMode:{value:FORMS.indexOf(form)},roleMode:{value:area?4:held?3:role==='travel'?2:0}});
 m.vertexShader=VERTEX+m.vertexShader.replace('void main(){vec4 q=vec4(position,1.);objectP=position;',`void main(){vec4 q=vec4(position,1.);objectP=position;${MOVE}`);
 m.fragmentShader='varying vec2 formUv;varying vec3 formLocal;uniform float familyMode,formMode,roleMode;\n'+m.fragmentShader.slice(0,m.fragmentShader.indexOf('void main(){'))+FRAGMENT;
 m.depthTest=true;m.depthWrite=false;m.forceSinglePass=true;m.blending=T.NormalBlending;m.needsUpdate=true;mesh.frustumCulled=false;
 k.updates.push(age=>{const t=age-start;m.opacity=held?0:.94*(.14*smooth(t/.007)+.86*smooth(t/peak))*(1-smooth((age-(role==='travel'?.67:1.2))/(end-(role==='travel'?.67:1.2))));mesh.visible=m.opacity>.001;});
 return mesh;
}
export function buildCombatNatureSpellVisual(k){
 const id=combatNatureSpellId(k.event);if(!id)return false;
 const [, ,family,form]=ROUTES[id],resumed=k.event.lifecycle?.phase==='sustain';
 k.duration=2.6;k.root.userData.combatNatureSpell=id;k.root.userData.combatNatureFamily=family;k.root.userData.combatNatureForm=form;k.root.userData.presentationOnly=true;
 if(combatNatureTemplateStage(k.event)){
  const area=actualArea(k),cone=family==='cone'?elementalConeAxis(k.event):null;
  if(!area||(family==='cone'&&!cone)){k.root.userData.combatNatureMode='silent-native-template-stage';return true;}
  k.root.userData.combatNatureMode='actual-public-polygon';
  if(!resumed){const b=batch();areaPieces(b,area,family,form,k.economy,false);layer(k,b,family,form,{area:true,start:.10});}
  if(ROUTES[id][5]){const b=batch();areaPieces(b,area,family,form,k.economy,true);layer(k,b,family,form,{area:true,role:'area-residue'});}
  return true;
 }
 const source=[k.source.x-.88,k.source.y+.25,k.source.z+.08];
 if(!resumed){
  const b=batch();motif(b,{family,form,c:source,economy:k.economy,scale:.8});const audioStyle=COMBAT_NATURE_AUDIO_MAPPING[id]?.style,audio=COMBAT_NATURE_AUDIO_TIMING[audioStyle];
  layer(k,b,family,form,{start:audio?.at??.10,peak:audio?audio.rmsPeak-audio.at:(LEGACY_SOURCE_PEAKS[id]??.26)-.10});
  const endpoints=combatNatureEndpoints(k),body=batch(),arrival=batch();
  for(const p of endpoints){
   const target=[p.x,p.y+.72,p.z],from=[k.source.x,k.source.y,k.source.z],multi=endpoints.length>1;
   if(family==='projectile'){
    // Existing native gates already proved the stage. Only the two audited
    // non-attack main Activities may additionally make a selection trail.
    if(combatNatureTravel(k.event))motif(body,{family,form,c:from,d:target,economy:k.economy,low:multi,scale:.4});
    motif(arrival,{family:'blast',form:form==='cards'?'cards':form==='crystal'?'crystal':'petal',c:target,economy:k.economy,low:multi,scale:.46});
   }else if(family==='beam')beam(body,from,target,form,k.economy,multi);
   else if(family==='blast'||family==='nature')motif(body,{family,form,c:target,economy:k.economy,low:multi,scale:.66});
   // Cone needs a real apex/polygon. Weapon and ground families stay source
   // invocations unless an exact public polygon is actually supplied.
  }
  layer(k,body,family,form,{role:family==='projectile'?'travel':'endpoint',start:.12,end:family==='projectile'?.88:2.35});
  layer(k,arrival,'blast',form,{role:'arrival',start:.72,end:2.35});
 }
 if(combatNatureResidue(k.event)){const b=batch();motif(b,{family,form,c:[source[0]+.14,source[1]-.18,source[2]],economy:k.economy,low:true,scale:.60});layer(k,b,family,form,{role:'residue'});}
 k.root.userData.combatNatureMode=combatNatureResidue(k.event)?'finite-opening-with-native-residue':'finite-opening';return true;
}
