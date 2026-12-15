import * as T from 'three';
import { applyFabFlipbook } from './vfx-fab-flipbook.js';
import { SPELL_CATALOG } from './spell-catalog.js';

// Exact identities still have to be accepted by their native-stage builder.
// The whole catalogue shares authored texture families, not a guessed outcome.
const families = {
  fire: 'fire-bolt scorching-ray burning-hands aganazzars-scorcher flaming-sphere flame-blade flaming-arrows fire-shield wall-of-fire flame-strike fire-storm searing-smite continual-flame create-bonfire hellish-rebuke melfs-minute-meteors',
  lightning: 'lightning-bolt witch-bolt call-lightning shocking-grasp lightning-lure storm-sphere',
  ice: 'ray-of-frost ice-knife ice-storm cone-of-cold frostbite frost-finger rimes-binding-ice armor-of-agathys snillocs-snowball-swarm',
  holy: 'guiding-bolt sacred-flame word-of-radiance daylight dawn moonbeam branding-smite blinding-smite spirit-guardians crusaders-mantle guardian-of-faith holy-weapon wall-of-light',
  heal: 'cure-wounds healing-word mass-healing-word mass-cure-wounds prayer-of-healing aura-of-vitality healing-spirit lesser-restoration greater-restoration revivify raise-dead',
  ward: 'shield shield-of-faith mage-armor protection-from-evil-and-good protection-from-energy protection-from-poison magic-circle circle-of-power sanctuary bless aid beacon-of-hope heroism aura-of-life aura-of-purity stoneskin',
  arcane: 'magic-missile jims-magic-missile eldritch-blast chromatic-orb chaos-bolt magic-weapon elemental-weapon spiritual-weapon',
  shadow: 'chill-touch toll-the-dead blight arms-of-hadar hunger-of-hadar vampiric-touch enervation shadow-blade spirit-shroud',
  portal: 'misty-step thunder-step dimension-door far-step teleportation-circle'
};
const generic={fire:'fire','fire-bolt':'fire',lightning:'lightning',cold:'ice','ray-of-frost':'ice',
  'guiding-bolt':'holy','sacred-flame':'holy','divine-smite':'holy','divine-soul':'holy','radiant-form':'holy','divine-intervention':'holy',
  heal:'heal',bless:'ward',shield:'ward',protection:'ward',arcane:'arcane',force:'arcane','magic-missile':'arcane',
  necrotic:'shadow','twilight-sanctuary':'shadow','shadow-veil':'shadow',teleport:'portal',
  acid:'acid',poison:'poison',psychic:'psychic',charm:'charm',illusion:'illusion',divination:'divination',
  summon:'summon',wind:'wind',thunder:'thunder',cloud:'cloud',ensnare:'nature',thorns:'nature',
  'spirit-guardians':'holy','feign-death':'shadow',fear:'shadow','rope-trick':'portal',
  'manifest-mind':'divination','steps-of-night':'illusion'};
export const FAB_SPELL_FAMILIES=Object.freeze({
  ...Object.fromEntries(SPELL_CATALOG.filter(row=>Object.hasOwn(generic,row.effect)).map(row=>[row.identifier,generic[row.effect]])),
  ...Object.fromEntries(Object.entries(families).flatMap(([family,ids])=>ids.split(' ').map(id=>[id,family]))),
  'animate-dead':'shadow','danse-macabre':'shadow','infernal-calling':'shadow','summon-undead-tce':'shadow',
  'summon-shadowspawn-tce':'shadow','summon-greater-demon':'shadow','summon-lesser-demon':'shadow',
  'summon-celestial':'holy','conjure-elemental':'arcane','conjure-minor-elementals':'arcane',
  'find-familiar':'nature','find-steed':'nature','summon-beast-tce':'nature','summon-fey-tce':'nature',
  'goodberry':'nature','barkskin':'nature','mold-earth':'nature','stone-shape':'nature',
  'water-walk':'wind','water-breathing':'wind','control-water':'wind','shape-water':'wind',
  'light':'holy','dancing-lights':'holy','sunbeam':'holy','sunburst':'holy','sickening-radiance':'poison',
  'faerie-fire':'illusion','glyph-of-warding':'ward','hunters-mark':'mark',
  'wall-of-force':'ward','thunderwave':'thunder','thunderclap':'thunder','shatter':'thunder',
  'thunderous-smite':'thunder','destructive-wave':'thunder','booming-bladetce':'thunder'
});
const palette={fire:[0xf34e12,0xffedb4],lightning:[0x467bff,0xe5f5ff],ice:[0x4395c7,0xe2fcff],
  holy:[0xdea745,0xfff4c6],heal:[0x4fae99,0xffe6ac],ward:[0x6488db,0xe8efff],
  arcane:[0x8758de,0xf3d8ff],shadow:[0x654284,0xcda5f1],portal:[0x7251be,0xe5beff],
  acid:[0x9fbd27,0xedff9e],poison:[0x438b57,0xadcc5c],psychic:[0xb35bbb,0xffc8ef],
  charm:[0xb85387,0xffd1e9],illusion:[0x6c73ce,0xd4d7ff],divination:[0x418cae,0xdbf5ff],
  summon:[0x826ab0,0xf3ddb8],nature:[0x658e43,0xd9eaa2],wind:[0x79aab6,0xe4f7f6],
  thunder:[0x768aaa,0xe9efff],cloud:[0x708394,0xbcc9d5],mark:[0x9e6837,0xf7d8a6]};
const clamp=v=>Math.max(0,Math.min(1,v));
const point=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
export function fabFamily(event){
  if(event?.spatial===false||event?.geometryMasked||['sustain','ending','restored','restore'].includes(event?.lifecycle?.phase))return null;
  return typeof event?.spellId==='string'&&Object.hasOwn(FAB_SPELL_FAMILIES,event.spellId)?FAB_SPELL_FAMILIES[event.spellId]
    :event?.spellId?null:Object.hasOwn(generic,event?.effect)?generic[event.effect]:null;
}

// All cells in a layer share one geometry, material and authored atlas. No
// camera-facing callback, asynchronous load, per-frame allocation or new light.
function layer(k,family,texture,cells,{name,start,span,alpha=1,ground=false,cylinder=false,clip=false,additive=true,turn=.1}={}){
  const colors=palette[family],mat=k.material(additive?'energy':'mist',{color:colors[0],hot:colors[1],clip});
  mat.forceSinglePass=true;
  applyFabFlipbook(mat,texture,{start,span,intensity:texture==='lightning'?2.7:texture==='smoke'?2.3:1.6});
  mat.uniforms.fabVolume.value=cylinder?1:0;
  mat.uniforms.fabFeather.value=!ground&&!cylinder?1:0;
  const geo=cylinder?new T.CylinderGeometry(1,1,1,k.economy?24:40,1,true):new T.PlaneGeometry(2,2);
  const mesh=new T.InstancedMesh(geo,mat,cells.length);mesh.name=name;mesh.frustumCulled=false;k.root.add(mesh);
  const dummy=new T.Object3D();
  k.updates.push(age=>{
    const t=age-start,u=clamp(t/span),envelope=t<=0||t>=span?0:Math.min(1,t/.055)*Math.pow(1-u,1.15);
    mesh.visible=envelope>.001;mat.opacity=envelope*alpha;
    for(let i=0;i<cells.length;i++){
      const c=cells[i],growth=.5+.5*Math.min(1,u*3),r=c.r*growth;
      dummy.position.set(c.p[0],c.p[1]+(cylinder?c.h*growth*.5:ground?.035:c.h*.45),c.p[2]);
      dummy.rotation.set(ground?-Math.PI/2:0,ground?0:c.angle??i*2.399,ground?c.angle??0:0);
      if(c.quaternion)dummy.quaternion.copy(c.quaternion);
      if(ground)dummy.rotation.z+=(i%2?-1:1)*u*turn;
      dummy.scale.set(r,cylinder?c.h*growth:ground?r:c.h*(c.quaternion?1:.6+.4*u),cylinder?r:1);
      dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  });
  return mesh;
}

// Preserve the existing residue name and envelope: the native lifecycle binders
// own it by that identity. Only its art becomes a quiet, source-local seal.
function restyleResidues(k,family){
  const meshes=[];k.root.traverse(o=>{if(o.isMesh&&!o.isInstancedMesh&&/source-(?:invocation-)?residue/.test(o.name))meshes.push(o);});
  for(const mesh of meshes){
    const oldMaterial=mesh.material;
    mesh.geometry.dispose();mesh.geometry=new T.PlaneGeometry(1.05,1.05);
    const mat=k.material('energy',{color:palette[family][0],hot:palette[family][1]});
    applyFabFlipbook(mat,'sigil',{start:.1,span:2.4,loop:true,intensity:1});
    mesh.material=mat;k.root.add(mesh);mesh.position.set(k.event.source[0],k.event.source[1]+.035,k.event.source[2]);
    mesh.rotation.set(-Math.PI/2,0,0);mesh.scale.setScalar(1);
    k.updates.push(()=>{mat.opacity=oldMaterial.opacity*.65;});
  }
  k.root.userData.fabReplacedResidues=meshes.length;
  return meshes.length;
}

export function buildFabLayers(k){
  const e=k.event;
  if(e.spellId==='wall-of-force'&&e.effect==='wall'&&e.visualVariant==='wall'&&e.spatial!==false&&!e.geometryMasked){
    const legacy=[];k.root.traverse(o=>{if(o.geometry)legacy.push(o);});
    k.updates.push(()=>{for(const o of legacy)o.visible=false;});
    k.root.userData.fabForceWallSpell=e.spellId;
    if(k.area){
      const [a,b]=k.area.spine(),delta=b.clone().sub(a),length=delta.length();
      const height=Math.max(1.2,Math.min(3,length*.4)),center=a.clone().add(b).multiplyScalar(.5);
      const face=k.mesh('fab-force-wall-field',new T.PlaneGeometry(length,height),{style:'energy',color:0x6c96c7,hot:0xd9f2ff,clip:true});
      face.position.copy(center);face.position.y+=height*.5;face.rotation.y=-Math.atan2(delta.z,delta.x);
      applyFabFlipbook(face.material,'aura',{start:.42,span:1.6,loop:true,intensity:.8});
      const corners=[a,a.clone().add(new T.Vector3(0,height,0)),b.clone().add(new T.Vector3(0,height,0)),b,a];
      const boundary=new T.CurvePath();for(let i=1;i<corners.length;i++)boundary.add(new T.LineCurve3(corners[i-1],corners[i]));
      const rim=k.mesh('fab-force-wall-boundary',new T.TubeGeometry(boundary,24,.012,k.economy?5:7,false),{style:'energy',color:0x79a4de,hot:0xd9f2ff,clip:true});
      k.updates.push(age=>{const t=age-.42,alpha=t<=0?0:Math.min(1,t/.28)*Math.max(0,Math.min(1,(k.duration-age)/.7));
        face.visible=rim.visible=alpha>.001;face.material.opacity=alpha*.32;rim.material.opacity=alpha*.52;});
      k.root.userData.fabFamily='ward';k.root.userData.fabExactIdentity=true;k.root.userData.fabLayers=2;k.root.userData.fabReplacedWall=true;
      return true;
    }
    // Before a real wall template exists, retain only a neutral source seal.
    // Its non-transient identity allows a late native duration to adopt it.
    const residue=k.mesh('fab-force-wall-source-residue',new T.PlaneGeometry(1.05,1.05),{style:'energy',color:0x6488db,hot:0xe8efff});
    residue.position.set(e.source[0],e.source[1]+.035,e.source[2]);residue.rotation.x=-Math.PI/2;
    applyFabFlipbook(residue.material,'sigil',{start:.1,span:2.4,loop:true,intensity:1});
    k.updates.push(age=>{residue.material.opacity=.2*Math.min(1,Math.max(0,(age-.1)/.3))*Math.min(1,Math.max(0,(k.duration-age)/.7));residue.visible=residue.material.opacity>.001;});
    k.root.userData.fabFamily='ward';k.root.userData.fabExactIdentity=true;k.root.userData.fabLayers=1;
    return true;
  }
  const exact=typeof e.spellId==='string'&&Object.entries(k.root.userData).some(([key,value])=>key.endsWith('Spell')&&value===e.spellId);
  const identity=exact?e:{...e,spellId:null};
  const family=fabFamily({...identity,lifecycle:null});if(!family)return false;
  restyleResidues(k,family);
  if(!fabFamily(identity))return false;
  // The old exact builder must have accepted this identity + family + variant.
  // Merely attaching a known string to an incompatible fallback grants nothing.
  if(e.visualVariant==='wall'&&e.templateId)return false;
  // Existing specialised builders may intentionally refuse a guessed template
  // stage. Never add an accent to a silent or unproved stage.
  if(Object.entries(k.root.userData).some(([key,value])=>key.endsWith('Mode')&&String(value).startsWith('silent-')))return false;
  if(e.templateId&&!k.area)return false;
  const colors=palette[family],small=k.economy;
  const sourceOnly=!!(k.root.userData.wardSupportSpell||k.root.userData.utilitySpell||k.root.userData.summoningSpell
    ||k.root.userData.mentalSpell||k.root.userData.divinationSpell
    ||k.root.userData.controlSpell||k.root.userData.illusionSpell||k.root.userData.areaSpell
    ||k.root.userData.supportSpell==='detect-magic'||k.root.userData.offensiveSpell==='lightning-bolt'
    ||e.visualVariant==='wall'
    ||['weapon','ground','cone'].includes(k.root.userData.combatNatureFamily));
  const source=point(e.source)&&e.motion&&!e.templateId?[{p:e.source,r:sourceOnly?.72:.52,h:1.25}]:[];
  let sites=[];
  if(k.area)sites=[{p:k.area.center.toArray(),r:Math.min(5,k.area.radius*1.15),h:Math.min(4,1+k.area.radius*.7)}];
  else if(!e.area)sites=e.targets.slice(0,small?3:4).flatMap((p,i)=>point(p)&&typeof e.targetKeys?.[i]==='string'&&e.targetKeys[i].trim()?[{p,r:.72,h:1.4}]:[]);
  if(!e.templateId&&sourceOnly)sites=[];
  // A teleport invocation never fabricates a destination/arrival.
  if(family==='portal')sites=[];
  if(family==='mark')sites=sites.map(c=>({...c,r:.42,h:.58}));
  let added=0;
  if(source.length){
    const veil=['shadow','portal','illusion','psychic','charm'].includes(family),natural=['wind','cloud','nature','poison'].includes(family);
    const span=sourceOnly?1.45:.75;
    layer(k,family,natural?'ripple':'sigil',source,{name:'source-casting-fab-sigil',start:.06,span,alpha:sourceOnly?.86:.6,ground:true,turn:veil?-.9:.45});added++;
    if(sourceOnly){
      // These replace the weak grey floating chips with a local invocation.
      // They do not display a summoned actor, successful condition or arrival.
      const astral=['arcane','divination','summon'].includes(family);
      const texture=family==='fire'?'flame':family==='lightning'?'lightning':family==='divination'?'sigil':family==='summon'?'vortex':family==='arcane'||family==='nature'?'flare':veil?'vortex':natural?'smoke':'aura';
      const crossed=veil||natural||astral||family==='fire'||family==='lightning';
      let cells=crossed?source.flatMap(c=>[0,Math.PI/2].map(angle=>({...c,r:astral?.48:.65,h:astral?.52:.72,p:astral?[c.p[0],c.p[1]+.45,c.p[2]]:c.p,angle}))):source;
      if(family==='nature')cells=source.flatMap(c=>Array.from({length:small?3:5},(_,i)=>{const a=i*2.4;return{p:[c.p[0]+Math.cos(a)*.4,c.p[1]+.2+(i%3)*.16,c.p[2]+Math.sin(a)*.4],r:.19,h:.28,angle:a};}));
      layer(k,family,texture,cells,{name:'source-casting-fab-mantle',start:.11,span:1.35,alpha:astral?.6:veil?.6:natural?.7:.55,cylinder:!crossed,additive:!['poison','cloud','wind'].includes(family)});added++;
      if(!small){
        k.particles('source-casting-fab-motes',e.source,{count:36,size:.025,spread:.48,speed:.20,up:.7,gravity:.08,start:.14,span:1.5,color:colors[0],hot:colors[1]});added++;
        if(['ward','holy','heal','ice'].includes(family)){
          layer(k,family,'sigil',source.map(c=>({...c,p:[c.p[0],c.p[1]+.6,c.p[2]],r:.40,h:.4})),
            {name:'source-casting-fab-floating-seal',start:.15,span:1.15,alpha:.4,ground:true,turn:-1});added++;
        }
      }
      const replaced=[];k.root.traverse(o=>{
        if(o.geometry&&/(?:source-casting-(?:mental|summoning|ward-support|utility|divination|control|illusion)|combat-nature-opening-|support-source-casting-detect-magic|offensive-source-casting-lightning-bolt)/.test(o.name))replaced.push(o);
      });
      // The old neutral native residue remains available after the opening.
      // Retaining allocation ownership lets the normal kit cleanup dispose it.
      k.updates.push(()=>{for(const o of replaced)o.visible=false;});
      k.root.userData.fabReplacedOpening=replaced.length;
    }else if(!small){layer(k,family,family==='shadow'||family==='portal'?'vortex':'flare',source.map(c=>({...c,r:.44,h:.65})),
      {name:'source-casting-fab-gather',start:.1,span:.6,alpha:.75,ground:family==='portal',turn:-1});added++;}
  }
  const start=Math.min(k.duration-.4,family==='heal'?.26:k.timing.impact),span=Math.min(1.35,k.duration-start-.03);
  if(sites.length&&span>.15){
    const clip=!!k.area;
    layer(k,family,'ripple',sites,{name:'fab-impact-wave-authored-ripple',start,span:Math.min(.85,span),alpha:.85,ground:true,clip,turn:.2});added++;
    const mist=['shadow','poison','cloud','nature'].includes(family),swirl=['portal','psychic','charm','illusion','wind','thunder'].includes(family);
    const texture=family==='fire'?'flame':family==='lightning'?'lightning':mist?'smoke':swirl?'vortex':'aura';
    let cylinder=!['lightning','shadow','poison','cloud','nature'].includes(family)&&!swirl;
    let cells=cylinder?sites:sites.flatMap(c=>Array.from({length:small?2:3},(_,i)=>({...c,r:c.r*(family==='lightning'?.75:1.1),h:c.h*(family==='lightning'?1.5:.8),angle:i*Math.PI/3})));
    if(k.area&&['fire','lightning','ice','nature','acid'].includes(family)){
      // Separate eruptions follow the public polygon instead of turning a cone
      // or broad blast into a clipped, cylindrical wall.
      cylinder=false;
      cells=k.area.sample(small?5:9).map((p,i)=>({p:p.toArray(),r:Math.max(.14,Math.min(.8,k.area.radius*.30)),h:Math.min(1.5,sites[0].h*.6),angle:i*2.4}));
    }
    const lightningBeam=family==='lightning'&&!e.templateId&&['beam','tether'].includes(e.visualVariant);
    if(lightningBeam){
      const axisY=new T.Vector3(0,1,0);
      cells=sites.flatMap(c=>{
        const from=new T.Vector3(...e.source).add(new T.Vector3(0,.85,0)),to=new T.Vector3(...c.p).add(new T.Vector3(0,.72,0));
        const delta=to.clone().sub(from),h=delta.length()*.5,mid=from.add(to).multiplyScalar(.5);
        const q=new T.Quaternion().setFromUnitVectors(axisY,delta.normalize());
        return Array.from({length:small?2:3},(_,i)=>({p:[mid.x,mid.y-h*.45,mid.z],r:.52,h,
          quaternion:q.clone().multiply(new T.Quaternion().setFromAxisAngle(axisY,i*Math.PI/3))}));
      });
    }
    layer(k,family,texture,cells,{name:'fab-impact-wave-authored-body',start:start+.025,span:lightningBeam?Math.min(.45,span):span,alpha:family==='fire'?.8:family==='lightning'?.95:.42,
      cylinder,clip,additive:!mist});added++;
    if(!small){
      layer(k,family,'flare',sites.map(c=>({...c,r:c.r*.8,h:c.h*.9})),{name:'fab-impact-wave-authored-flare',start,span:Math.min(.6,span),alpha:.68,clip});added++;
    }
    // One bounded set of fragments, regardless of target count. Actual template
    // fragments use the very same shader clip, including concave footprints.
    if(family==='ice')k.shards('fab-impact-wave-ice-fragments',sites[0].p,{count:small?12:28,radius:sites[0].r,size:.055,start,span,clip,color:colors[0],hot:colors[1]});
    else if(!small)k.particles('fab-impact-wave-trailing-grains',sites[0].p,{count:48,size:.026,spread:.12,speed:sites[0].r*.65,up:.55,gravity:.25,start,span:Math.min(1.1,span),clip,color:colors[0],hot:colors[1]});
    added++;
  }
  k.root.userData.fabFamily=family;k.root.userData.fabExactIdentity=exact;k.root.userData.fabLayers=added;
  return added>0;
}
