import {partyScores} from './party-spells.js';
import * as THREE from 'three';
import { disposeObject } from './character-pool.js';
import { displayVolume,panelRuns } from './spell-volume.js';
import { directedBurst } from './vfx-volume.js';
import { spellScores } from './spell-score.js';

const TAU = 2 * Math.PI;
const V = THREE.Vector3;
const colors = {正常:0x8adeff,无效:0xff6570,敌方:0xff7a60,友方:0xffcf55,自身:0xffcf55,其他:0xd3bdff,遮挡:0x948e9b,保护:0x66f9b2};
function outline(material, points) {
  return new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), material);
}
function circle(points, x, y, z, r, axis='y', n=64) {
  for (let i=0;i<n;i++) for (const step of [i,i+1]) {
    const c=r*Math.cos(step*TAU/n), s=r*Math.sin(step*TAU/n);
    points.push(axis==='x' ? new V(x,y+c,z+s) : axis==='y' ? new V(x+c,y,z+s) : new V(x+c,y+s,z));
  }
}

function bodyGeometry(v) {
  if (v.kind==='sphere') return new THREE.SphereGeometry(v.radius,48,32);
  if (v.kind==='cylinder' || v.kind==='cone') {
    const end = v.kind==='cone' ? 0 : v.startRadius??v.radius;
    return new THREE.CylinderGeometry(end,v.radius,v.length,48).rotateZ(Math.PI/2).translate(v.length/2,0,0);
  }
  return new THREE.BoxGeometry(v.length,v.height,v.width).translate(v.centered ? 0 : v.length/2,0,0);
}
function place(group,v) {
  group.position.fromArray(v.origin);
  group.rotation.set(0,-v.direction,v.pitch,'YXZ');
  group.updateMatrix();
}

export function solidDisplay(v) {
  if (v.panels) {
    const group=new THREE.Group();
    for (const part of panelRuns({...v,panels:null},[...v.panels].map(Number))) group.add(solidDisplay(part));
    return group;
  }
  const group = new THREE.Group(), geometry=bodyGeometry(v), tint = colors.正常;
  const mesh = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    color:tint,opacity:.105,transparent:true,side:THREE.DoubleSide,depthWrite:false,forceSinglePass:true
  }));
  const material = new THREE.LineBasicMaterial({color:tint,transparent:true,opacity:.82,depthWrite:false});
  const points=[];
  if (v.kind==='sphere') {
    for (const axis of ['x','y','z']) circle(points,0,0,0,v.radius,axis);
  } else if (v.radius) {
    const r = v.kind==='cone' ? 0 : v.startRadius??v.radius;
    if (r) circle(points,0,0,0,r,'x');
    circle(points,v.length,0,0,v.radius,'x');
    for (let i=0;i<8;i++) {
      const c=Math.cos(i*TAU/8),s=Math.sin(i*TAU/8);
      points.push(new V(0,r*c,r*s),new V(v.length,v.radius*c,v.radius*s));
    }
  }
  group.add(mesh,points.length ? outline(material,points) : new THREE.LineSegments(new THREE.EdgesGeometry(geometry),material));
  place(group,v);
  return group;
}

// One-shot release for a true 3D volume. Move the wave front in local space
// so a vertical beam doesn't turn into a flat polygon at the caster's feet.
const elementalSound={fire:'burning-hands',cold:'cone-of-cold',lightning:'lightning-bolt',
  thunder:'thunderwave',acid:'acid-splash',poison:'poison-spray'};
export function volumeBurst(event,onCue,economy,flow) {
  const burst=directedBurst(event,economy,flow) ?? genericBurst(event,economy);
  const id=spellScores.includes(event.spellId)||partyScores.has(event.spellId)?event.spellId:elementalSound[event.element];
  const cue=id?'score-'+id:'vfx-wind-cast';
  let sounded=false;
  const update=t=>{
    burst.update(t);
    if(!sounded && t>=.015){
      sounded=true;
      onCue(cue,event.volume.origin,event);
    }
  };
  update(0);
  return {...burst,event,age:0,update};
}

function genericBurst(event,economy) {
  const {volume:v}=event, group=new THREE.Group(), body=solidDisplay(v);
  place(group,v); body.position.set(0,0,0); body.rotation.set(0,0,0); group.add(body);
  const tint=({fire:0xff8a46,cold:0x79dfff,lightning:0xc2a2ff,radiant:0xffce5f,necrotic:0xb789da,
    poison:0xb3df6a,acid:0xc4fb50,psychic:0xff91cf,thunder:0x85bcff,force:0x85eadd})[event.element] ?? 0x96d5ff;
  const [skin,edge]=body.children;
  for (const m of [skin.material,edge.material]) {m.color.setHex(tint);m.blending=THREE.AdditiveBlending;}
  const points=[], count=economy?36:84, radial=v.kind==='sphere'||v.centered;
  for (let i=0;i<count;i++) {
    const a=i*2.399963, f=(i+.5)/count*2-1, r=Math.sqrt(1-f*f);
    const end = v.kind==='sphere' ? new V(f,r*Math.cos(a),r*Math.sin(a)).multiplyScalar(v.radius)
      : v.radius ? new V(v.length,Math.cos(a)*r*v.radius,Math.sin(a)*r*v.radius)
      : new V(v.centered?f*v.length*.5:v.length,Math.sin(a)*v.height*.5,Math.cos(a*3.7)*v.width*.5);
    points.push(end.clone().multiplyScalar(.78+.16*(i%5)/5),end);
  }
  const sparks=outline(new THREE.LineBasicMaterial({color:tint,blending:THREE.AdditiveBlending,
    transparent:true,depthWrite:false}),points);
  group.add(sparks);
  const update=t=>{
    const u=Math.max(0,Math.min(1,(t-.12)/.45)), front=Math.max(.001,1-(1-u)**3);
    const fade=Math.min(1,t*8,Math.max(0,(1.35-t)/.84)**2);
    if (radial || v.kind==='cone') body.scale.setScalar(front);
    else body.scale.x=front;
    sparks.scale.setScalar(Math.max(.001,1-(1-u)**2));
    skin.material.opacity=.19*fade;
    edge.material.opacity=.57*fade;
    sparks.material.opacity=fade*Math.sin(u*Math.PI);
  };
  return {group,duration:1.35,update};
}

// The floor curve is the cut through the solid, not its overhead shadow.
// Intersections with the convex mesh edges are sorted around the section's
// centroid. The sphere uses its exact radius even very near the poles.
function section(v,solid,y) {
  const points=[];
  if (v.kind==='sphere') {
    const [x,h,z]=v.origin, r2=v.radius**2-(y-h)**2;
    if (r2>0) circle(points,x,y+.024,z,Math.sqrt(r2));
    return points;
  }
  const geometry = solid.children[0].geometry, attr=geometry.attributes.position;
  const vertices=Array.from({length:attr.count},(_,i)=>new V().fromBufferAttribute(attr,i).applyMatrix4(solid.matrix));
  const index=geometry.index.array, cut=[];
  for (let i=0;i<index.length;i++) {
    const a=vertices[index[i]], b=vertices[index[i%3===2 ? i-2 : i+1]];
    if (Math.abs(a.y-y)<1e-6) cut.push(a);
    else if ((a.y-y)*(b.y-y)<0) cut.push(a.clone().lerp(b,(y-a.y)/(b.y-a.y)));
  }
  if (cut.length<3) return points;
  const mid=cut.reduce((c,p)=>c.add(p),new V()).divideScalar(cut.length);
  const angle=p=>Math.atan2(p.z-mid.z,p.x-mid.x);
  cut.sort((a,b)=>angle(a)-angle(b));
  for (let i=0;i<cut.length;i++) points.push(cut[i].clone().setY(y+.024),cut.at(i-1).clone().setY(y+.024));
  return points;
}

// Reuse the body, material instances and dynamic line buffers while aiming.
// Bind the entire group once so every guide respects the native vision mask.
export function spellGuide(scene,bind) {
  const root=new THREE.Group(), lines=new Map();
  scene.add(root);
  let solid, signature;
  const pinned=[];
  for (const [key,color] of Object.entries(colors)) {
    const line = outline(new THREE.LineBasicMaterial({color,transparent:true,opacity:.96,depthWrite:false}),[]);
    line.frustumCulled=false;
    root.add(line); lines.set(key,line);
  }
  bind?.(root);
  const set = (key,points)=>{
    const line=lines.get(key);
    if (line.geometry.attributes.position.count<points.length) {
      line.geometry.dispose();
      line.geometry=new THREE.BufferGeometry();
      const buffer = new THREE.BufferAttribute(new Float32Array(3*Math.max(256,points.length*2)),3);
      buffer.setUsage(THREE.DynamicDrawUsage);
      line.geometry.setAttribute('position',buffer);
    }
    const pos=line.geometry.attributes.position;
    for (let i=0;i<points.length;i++) pos.setXYZ(i,points[i].x,points[i].y,points[i].z);
    line.geometry.setDrawRange(0,points.length);
    pos.needsUpdate=true;
    line.visible=!!points.length;
  };
  return {
    hide(){root.visible=false;},
    dispose(){root.removeFromParent();disposeObject(root);},
    draw(plan,frame,floors=[]) {
      root.visible=true;
      const v=plan.volume && displayVolume(plan.volume,frame);
      const next=v && [v.kind,v.length,v.radius,v.startRadius,v.width,v.height,v.centered].join('/');
      if (signature!==next) {
        if (solid) {solid.removeFromParent(); disposeObject(solid);}
        solid=v && solidDisplay(v); signature=next;
        if (solid) { root.add(solid); bind?.(solid); }
      }
      const buffers=Object.fromEntries([...lines.keys()].map(k=>[k,[]]));
      const previous=plan.volumes??[];
      while (pinned.length>previous.length) {
        const item=pinned.pop();
        item.removeFromParent();disposeObject(item);
      }
      for (const [i,volume] of previous.entries()) {
        const old=displayVolume(volume,frame);
        if (!pinned[i]) {
          const item=solidDisplay(old);
          root.add(item);bind?.(item);pinned.push(item);
          for (const child of item.children) child.material.color.setHex(colors.保护);
        } else place(pinned[i],old);
      }
      const style=plan.reason?'无效':'正常', guide=buffers[style];
      const world=(p,h=p.elevation)=>new V((p.x-frame.sceneX)/frame.size,(h-frame.baseElevation)/frame.distance,(p.y-frame.sceneY)/frame.size);
      const at=world(plan.point), origin=world(plan.center);
      if (solid) {
        place(solid,v);
        for (const child of solid.children) child.material.color.setHex(colors[style]);
        for (const floor of new Set(floors)) if (Number.isFinite(floor))
          guide.push(...section(v,solid,(floor-frame.baseElevation)/frame.distance));
        if (plan.spell.shape.directed) guide.push(at, new V(v.length,0,0).applyMatrix4(solid.matrix));
        if (plan.spell.when?.gale) {
          const edge=(x,z)=>new V(x,-v.height/2+.04,z).applyMatrix4(solid.matrix);
          const d=.4*v.length;
          for (const z of [-d/2,0,d/2]) buffers['敌方'].push(edge(-d,z),edge(d,z),
            edge(d,z),edge(d*.8,z-d*.1),edge(d,z),edge(d*.8,z+d*.1));
        }
        if (plan.spell.when?.barrier==='fire' || plan.spell.when?.panels) {
          const front=v.width/2, back=front+(plan.spell.when.panels?v.height/2:10*v.width);
          const edge=(x,z)=>new V(x,-v.height/2+.04,z).applyMatrix4(solid.matrix);
          const a=-v.length/2,b=-a;
          buffers['敌方'].push(edge(a,front),edge(a,back),edge(a,back),edge(b,back),edge(b,back),edge(b,front));
          for (const x of [a/2,0,b/2]) for (const sign of [-1,1])
            buffers['敌方'].push(edge(x,back),edge(x+sign*.28,back-.38));
        }
      }
      if (at.distanceTo(origin)>.1) guide.push(origin,at);
      circle(guide,at.x,at.y,at.z,.15,'y',24);
      for (const axis of ['x','y','z']) {
        const a=at.clone(), b=at.clone();
        a[axis]-=.22;b[axis]+=.22;guide.push(a,b);
      }
      if (Number.isFinite(floors[0])) {
        const floor=(floors[0]-frame.baseElevation)/frame.distance;
        const n=Math.min(80,Math.ceil(Math.abs(at.y-floor)/.25));
        for (let i=0;i<n;i++) guide.push(...[i,i+.5].map(t=>at.clone().setY(floor+(at.y-floor)*t/n)));
        circle(guide,at.x,floor+.035,at.z,.19,'y',24);
      }
      for (const body of plan.wards ?? []) {
        const p=world(body);
        circle(buffers.保护,p.x,p.y+.07,p.z,Math.max(body.width,body.depth)/frame.distance*.56,'y',32);
      }
      for (const {body,side,reason,protected:safe} of plan.entries) {
        const p=world(body), r=Math.max(body.width,body.depth)/frame.distance*.55;
        const b=buffers[reason?'遮挡':safe?'保护':side];
        if (plan.split && !reason && plan.targets[0]?.body!==body)
          b.push(origin,world(body,(body.top+body.elevation)/2));
        circle(b,p.x,p.y+.08,p.z,r,'y',32);
        if (!reason) {
          if (side==='友方'||side==='自身') circle(b,p.x,p.y+.08,p.z,r+.1,'y',32);
          const h=world(body,body.top).y+.26;
          b.push(new V(p.x-.18,h+.25,p.z),new V(p.x,h,p.z),new V(p.x,h,p.z),new V(p.x+.18,h+.25,p.z));
        }
      }
      for (const key of lines.keys()) set(key,buffers[key]);
    }
  };
}
