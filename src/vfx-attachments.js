import * as T from 'three';
import {bladeSpell,weaponSpell} from './spell-library.js';
import {clamp,makeVfxKit} from './vfx-kernel.js';
import {animate,fade,flare,layer,sheets,spectrum,strokes,sparks} from './vfx-traces.js';

// Attach only to a visible, owner-projected item. Never walk the inventory or
// choose a hidden alternative. Skinned attachments are in bind-pose coordinates,
// so local bounding boxes would leave the light behind during a swing.
export function strikeMount(item,e){
  const enchanted=weaponSpell(e.spellId);
  const areaSwing=bladeSpell(e.spellId)&&e.motion==='melee'&&(e.attack||e.damageOnly);
  const arrow=e.spellId==='lightning-arrows'&&e.attack&&e.motion==='ranged'&&e.targetKeys?.length===1;
  if(!item?.group?.visible||!item.model||!item.equipment||!e.spatial||e.geometryMasked||
    (!enchanted&&(!['sneak-attack','divine-smite','ranged'].includes(e.effect)||!e.targetKeys?.length))||
    e.targetKeys?.length!==e.targets.length||e.templateId||(e.area&&!areaSwing&&!arrow))return;
  const {model,animator}=item,profile=animator?.currentEquipment;
  const rev=item.equipment.inventoryKey,serial=animator?.actionSerial;
  if(animator?.isDown||e.weapon?.inventoryKey!=null&&e.weapon.inventoryKey!==rev)return;
  let node,mesh,hand,ammo=false;
  const left=profile?.grip==='offhand';
  model.traverseVisible(o=>{
    const d=o.userData;
    if(profile&&d.fvttWeapon===profile.weapon&&(d.fvttHand===(left?'left':'right')||
      (!left&&d.fvttHand==='primary-left')))node=o;
    if(!profile&&d.fvttWeaponProp)node=o;
    if(o.isBone&&(left?/^(hand_l|hand\.L|LeftHand)$/:/^(hand_r|hand\.R|RightHand)$/).test(o.name))hand=o;
  });
  if(!node||!hand)return;
  const ranged=profile?.ranged||['bow','crossbow'].includes(node.userData.fvttWeaponProp);
  if(ranged&&(e.effect==='divine-smite'||enchanted&&!['flame-arrows','lightning-arrows'].includes(e.spellId))||e.effect==='ranged'&&(!e.attack||e.targets.length!==1||!ranged
    ||e.weapon?.weapon!==profile?.weapon||!animator.isActing))return;
  // A separate arrow primitive shares the actor's skeleton. Restrict the
  // copy to geometry wholly weighted to the arrow bone, never body or bow.
  const point=new T.Vector3(),anchor=new T.Vector3();
  model.updateWorldMatrix(true,true);
  hand.getWorldPosition(anchor);
  let far=-1,index=0;
  node.traverseVisible(o=>{
    if(!o.isMesh||!o.geometry?.attributes.position||o.isInstancedMesh)return;
    const a=o.geometry.attributes,count=a.position.count;
    if(ranged){
      const bone=o.skeleton?.bones.findIndex(b=>b.name==='arrow_nock');
      if(!(bone>=0)||count>2048||!a.skinIndex||!a.skinWeight)return;
      for(let i=0;i<count;i++)if(a.skinIndex.getX(i)!==bone||a.skinWeight.getX(i)<.999)return;
      ammo=true;
    }
    for(let i=0;i<count;i+=Math.max(1,Math.floor(count/512))){
      o.getVertexPosition(i,point).applyMatrix4(o.matrixWorld);
      const d=point.distanceToSquared(anchor);
      if(d>far){far=d;mesh=o;index=i;}
    }
  });
  if(!mesh||far<.003||far>25)return;
  const valid=()=>item.model===model&&item.animator===animator&&item.group.visible&&model.visible&&node.visible
    &&(mesh.visible||animator?.releasedArrow===mesh)&&((enchanted&&!arrow)||serial===animator?.actionSerial)
    &&item.equipment!=null&&item.equipment.inventoryKey===rev&&!animator?.isDown;
  return {ammo,mesh,valid,item,detach:()=>animator?.releaseArrow(mesh),release:animator?.remainingToArrowRelease,sample(base,tip){
    if(!valid())return false;
    // Update this attachment's skeleton before WebGLRenderer's own traversal.
    hand.getWorldPosition(base);
    mesh.updateWorldMatrix(true,false);
    if(mesh.isSkinnedMesh){
      const joints=mesh.geometry.attributes.skinIndex;
      for(let j=0;j<4;j++)mesh.skeleton.bones[joints.getComponent(index,j)]?.updateWorldMatrix(true,false);
    }
    mesh.getVertexPosition(index,tip).applyMatrix4(mesh.matrixWorld);
    return tip.distanceToSquared(base)<25;
  }};
}

// Temporal strip, sampled from the displayed hand and blade tip. Samples age
// in seconds, so the same sliver survives at both low and high frame rates.
export function followBlade(k,mount,colors,until){
  const n=k.economy?16:36,geo=sheets(1,n,1,()=>[0,0,0]);
  const history=Array.from({length:n+1},()=>({t:-10,h:new T.Vector3(),p:new T.Vector3()}));
  const xyz=geo.attributes.position.setUsage(T.DynamicDrawUsage);
  const ribbon=layer(k,k.root,'live-blade-ribbon',geo,colors,
    `varying vec2 q;
    void main(){q=uv;gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));}`,
    `varying vec2 q;vec4 paint(){
      float edge=exp(-sq((q.y-.94)*22.));
      float grain=texture2D(flowTex,q*vec2(1.,.4)-age*.36).r;
      return vec4(mix(tint,hot,edge+.15)*1.8,
        (edge+.33*q.y*grain+.15*line(q.y-.76,.016))*sq(1.-q.x));
    }`,4);
  const base=new T.Vector3(),tip=new T.Vector3(),h=new T.Vector3(),p=new T.Vector3();
  const curve=new T.CatmullRomCurve3([],false,'catmullrom',.42);
  let last=-1,ok=true;
  animate(k,ribbon,t=>{
    if(!ok||t>until+.23)return 0;
    if(t<until){
      ok=mount.sample(base,tip);
      if(!ok)return 0;
      if(t-last>=.22/n){
        const entry=history.pop();entry.t=t;entry.h.copy(base);entry.p.copy(tip);
        history.unshift(entry);last=t;
      }
    }
    const a=geo.attributes.uv;
    let count=0;
    while(count<history.length&&t-history[count].t<=.23)count++;
    if(count<2)return 0;
    // Round the joins of fast swings even on a 30 Hz client. Preserve the
    // physical edge length so interpolation cannot stretch it across a turn.
    for(let i=0;i<=n;i++){
      const u=i/n,d=u*(count-1),j=Math.min(Math.floor(d),count-2);
      const from=history[j],to=history[j+1],f=d-j;
      const age=(t-T.MathUtils.lerp(from.t,to.t,f))/.23;
      const len=T.MathUtils.lerp(from.h.distanceTo(from.p),to.h.distanceTo(to.p),f);
      h.lerpVectors(from.h,to.h,f);
      const points=curve.points;
      points[0]=history[Math.max(0,j-1)].p;points[1]=from.p;
      points[2]=to.p;points[3]=history[Math.min(count-1,j+2)].p;
      curve.getPoint((1+f)/3,p).sub(h).setLength(len).add(h);
      h.lerp(p,.21+.72*age*age);
      xyz.setXYZ(2*i,h.x,h.y,h.z);xyz.setXYZ(2*i+1,p.x,p.y,p.z);
      a.setX(2*i,age);a.setX(2*i+1,age);
    }
    xyz.needsUpdate=a.needsUpdate=true;
    return fade(t,0,.12,until-.03,until+.21);
  });
  // Glow at the moving edge also reads on short or nearly stationary props.
  flare(k,k.root,colors,.43,[0,0,0],(t,m)=>{
    m.position.copy(tip);
    return ok?fade(t,.012,.124,until-.14,until):0;
  });
}

// The attack owns one flying mesh. A concurrent Sneak Attack can add a red
// wake to this very flight. It cannot create a second shot or restart a clip.
export function arrowFlight(e,mount,economy){
  const colors=[0x667982,0xfef2c3];
  const k=makeVfxKit(e,{colors},{economy});
  const {flight,release,stop}=mountArrow(k,mount,colors);
  k.duration=flight.impact+.25;
  return {root:k.root,flight,duration:k.duration,dispose(){stop();k.dispose();},update:k.update,
    cues:[{name:'vfx-wind-cast',at:Math.max(.01,release-.13),position:e.source}]};
}

// A lightning arrow can use the same displayed projectile and release clock
// while retaining its own sound and storm layers.
export function mountArrow(k,mount,colors){
  const src=mount.mesh,g=new T.BufferGeometry();
  const count=src.geometry.attributes.position.count;
  const points=new T.Float32BufferAttribute(new Float32Array(count*3),3);
  g.setAttribute('position',points);
  if(src.geometry.index)g.setIndex(src.geometry.index.clone());
  const hand=new T.Vector3(),head=new T.Vector3(),tail=new T.Vector3(),tmp=new T.Vector3();
  const to=k.targets[0].clone();to.y+=.79;
  const origin=new T.Vector3(),axis=new T.Vector3();
  const tip=new T.Vector3(),m=layer(k,k.root,'released-ammunition',g,colors,
    `varying vec3 point;void main(){point=position;gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));}`,
    `varying vec3 point;
    vec4 paint(){return vec4(mix(tint,hot,exp(-dot(point,point)*68.)),1.);}`,3,true);
  const release=mount.release??.56,impact=release+.48;
  let fired=false,active=true;
  const flight={owner:mount.item,tip,impact,get active(){return active&&mount.valid();}};
  animate(k,m,t=>{
    if(!active||t>=impact||!mount.valid()){active=false;return 0;}
    if(!fired){
      if(!mount.sample(hand,head)){active=false;return 0;}
      tip.copy(head);
      if(t<release)return 0;
      fired=true;origin.copy(head);
      let max=-1;
      for(let i=0;i<count;i++){
        src.getVertexPosition(i,tmp).applyMatrix4(src.matrixWorld).sub(origin);
        if(tmp.lengthSq()>max){max=tmp.lengthSq();tail.copy(tmp);}
        points.setXYZ(i,tmp.x,tmp.y,tmp.z);
      }
      axis.copy(tail).normalize().negate();points.needsUpdate=true;mount.detach();
    }
    const u=clamp((t-release)/.48);
    tip.lerpVectors(origin,to,u);tip.y+=.095*Math.sin(u*Math.PI);
    tmp.subVectors(to,origin);tmp.y+=.095*Math.PI*Math.cos(u*Math.PI);
    m.position.copy(tip);m.quaternion.setFromUnitVectors(axis,tmp.normalize());
    return 1;
  });
  flare(k,k.root,colors,.27,[0,0,0],(t,o)=>{
    o.position.copy(tip);return active?fade(t,release-.17,release,impact-.01,impact+.09):0;
  });
  return {flight,release,stop(){active=false;}};
}

export function shadowArrow(k,flight){
  const hit=flight.remaining,tip=flight.ref.tip;
  const colors=spectrum.blood;
  // Flight data is read-only and scoped to one matching live native attack.
  const awake=hit-.48,back=k.source.clone().sub(k.targets[0]).normalize();
  const wake=layer(k,k.root,'arrow-shadow-wake',sheets(3,29,1,(u,v,i)=>{
    const s=(1-u)*.15*Math.min(1,u*6.3),f=i*2.094+5.1*u,h=(v-.5)*s;
    return [back.x*u*1.61+back.z*s*Math.cos(f),back.y*u*1.61+s*Math.sin(f)+h,back.z*u*1.61-back.x*s*Math.cos(f)];
  }),colors,
    `varying vec2 q;void main(){q=uv;gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));}`,
    `varying vec2 q;vec4 paint(){
      float edge=exp(-sq((q.y-.51)*11.)),strands=texture2D(flowTex,q*vec2(1.,.23)-age*.81).r;
      return vec4(mix(tint,hot,edge*.79)*1.47,(.24*strands+.76*edge)*(1.-q.x));
    }`,4);
  animate(k,wake,t=>{
    wake.position.copy(tip);wake.scale.setScalar(smoothFlight(t));
    return flight.ref.active?fade(t,awake,awake+.103,hit-.08,hit):0;
  });
  function smoothFlight(t){return clamp((t-awake)*6.7);}
  flare(k,k.root,colors,.59,[0,0,0],(t,m)=>{
    m.position.copy(tip);return flight.ref.active?fade(t,.01,.23,hit-.07,hit+.04):0;
  });
  const g=k.group('shadow-ammunition-impact',k.targets[0]);
  flare(k,g,colors,.86,[0,.8,0],t=>fade(t,hit-.03,hit+.02,hit+.08,hit+.41));
  const paths=Array.from({length:12},(_,i)=>{
    const a=i*2.4,r=.43+k.rng()*.57;
    return {path:u=>[u*r*Math.cos(a),.8+u*r*Math.sin(a),u*.52],start:hit,span:.19,tail:1.84,width:.076};
  });
  strokes(k,g,'shadow-splinters',colors,paths.map(p=>({...p,width:.17})),true);
  strokes(k,g,'red-splinters',colors,paths);
  sparks(k,g,colors,{start:hit,span:.82,y:.77,count:61,up:1.2,speed:1.36,gravity:3.54});
  k.duration=hit+1.02;
  k.score=[{name:'score-shadow-arrow',at:Math.max(.01,hit-.46),position:k.event.source}];
}
