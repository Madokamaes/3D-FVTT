import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { previewHeadVisible } from "./movement-preview.js";
import { wakeLimit } from "./flight-wake.js";

const samples = 44, length = .35;
function streamers(scene) {
  // Two tapering, transparent-edged ribbons in one draw. No additive glow,
  // screen-space speed lines, or geometry extending in front of the hands.
  const geometry = new BufferGeometry(), index = [];
  const attribute = size => new BufferAttribute(new Float32Array(samples*6*size),size).setUsage(DynamicDrawUsage);
  const position = attribute(3), color = attribute(4);
  geometry.setAttribute("position",position);
  geometry.setAttribute("color",color);
  for (let i=0; i<samples-1; i++) for (const k of [0,1,3,4]) {
    const j=i*6+k;
    index.push(j,j+1,j+6,j+6,j+1,j+7);
  }
  geometry.setIndex(index);
  const material = new MeshBasicMaterial({vertexColors:true,transparent:true,side:DoubleSide,
    depthWrite:false,forceSinglePass:true,toneMapped:false});
  const mesh = new Mesh(geometry,material);
  mesh.name="FlightSlipstream";
  mesh.frustumCulled=false;
  mesh.raycast=()=>{};
  scene.add(mesh);
  const normal = new Vector3(), lastNormal = new Vector3(), view = new Vector3();
  const p = new Vector3(), tangent = new Vector3();
  return {
    show(path, now, eye, size) {
      let count=0;
      for (const s of path) {
        const t=(now-s.time)/length;
        if (t>1) break;
        const taper=Math.sin(Math.PI*t);
        const width=.011*size*taper**.6;
        // Round a keyboard corner only on the transparent trail. The body
        // and collision path still pass through the actual turn point.
        const a=path[count-1] ?? s, b=path[count+1] ?? s;
        p.copy(s.p).multiplyScalar(.5).addScaledVector(a.p,.25).addScaledVector(b.p,.25);
        tangent.subVectors(a.p,b.p).normalize();
        const side=.18*size*(1+.34*t);
        view.subVectors(eye,p).normalize();
        normal.crossVectors(tangent,view);
        if (normal.lengthSq()<.002) normal.set(s.rightX,0,s.rightZ);
        normal.normalize();
        // Keep the two strip edges on the same side when the camera looks
        // straight into the turn. An inverted normal twists a quad into a bow.
        if (count && normal.dot(lastNormal)<0) normal.negate();
        lastNormal.copy(normal);
        normal.multiplyScalar(width);
        for (let k=0; k<2; k++) {
          const sign=k===0 ? 1 : -1, offset=side*sign;
          const x=p.x+offset*s.rightX, z=p.z+offset*s.rightZ;
          const y=p.y+size*(.56+sign*.07-.05*t+sign*.02*Math.sin(t*4+s.time*5));
          const alpha=(k===0 ? .35 : .24)*Math.max(0,s.power-.29)*taper**.8;
          for (let lane=-1; lane<=1; lane++) {
            const i=6*count+3*k+lane+1;
            position.setXYZ(i,x+lane*normal.x,y+lane*normal.y,z+lane*normal.z);
            color.setXYZW(i,.77,.925,1,lane===0 ? alpha : 0);
          }
        }
        count++;
      }
      mesh.visible=count>2;
      geometry.setDrawRange(0,Math.max(0,count-1)*24);
      position.needsUpdate=color.needsUpdate=true;
    },
    dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); }
  };
}

function record(history, point, state, now) {
  const previous=history[0];
  if (previous && now-previous.time < .015) return;
  const row=history.length===samples ? history.pop() : {p:new Vector3()};
  row.p.copy(point); row.time=now; row.power=state.intensity;
  const heading=state.heading ?? 0;
  const delta=previous ? heading-previous.heading : 0;
  row.heading=previous ? previous.heading + Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-19*(now-previous.time))) : heading;
  row.rightX=Math.cos(row.heading);
  row.rightZ=-Math.sin(row.heading);
  history.unshift(row);
}

function setWake(uniforms,path,now) {
  const slot = uniforms.uFlightCount.value++;
  const head=path[0];
  let bend=head, tail=head, power=head.power;
  for (const row of path) {
    const age=now-row.time;
    if (age>.65) break;
    if (age<=.24) bend=row;
    tail=row;
    power=Math.max(power,row.power*(1-age/.65));
  }
  uniforms.uFlightHead.value[slot].set(head.p.x,head.p.y,head.p.z,power);
  uniforms.uFlightBend.value[slot].set(bend.p.x,bend.p.y,bend.p.z,now-bend.time);
  uniforms.uFlightTail.value[slot].set(tail.p.x,tail.p.y,tail.p.z,now-tail.time);
}

export class FlightEffects {
  constructor(scene,uniforms) {
    this.scene=scene;
    this.uniforms=uniforms;
    this.live=new Map();
    this.nearest=[];
    this.relative=new Vector3();
    this.time=0;
  }
  update(view,dt,allowed) {
    const {snapshot,meshes,camera,controls,audio}=view;
    const u=this.uniforms, previous=u.uFlightCount.value;
    u.uFlightCount.value=0;
    this.time+=dt;
    u.uFlightTime.value=this.time;
    const masked=snapshot?.vision?.mode==="masked";
    let best=0, wind;
    const nearest=this.nearest;
    nearest.length=0;
    for (const entry of this.live.values()) entry.keep=false;
    if (allowed && !snapshot.vision.withdrawing) for (const token of snapshot.tokens) {
      const item=meshes.get(token.key), f=item?.flight;
      if (!f || f.jumped || token.hidden || token.invisible || !item.group.visible || token.visible===false
        || token.pose?.down || masked && !token.owner) continue;
      const p=item.group.position;
      if (masked && !previewHeadVisible(snapshot,[p.x,p.z])) continue;
      const distance=p.distanceTo(controls.target);
      const own=!!token.controlled;
      const attenuation=own ? .94 : Math.max(0,1-distance/20);
      const strength=attenuation*f.intensity;
      if (strength>Math.max(.009,best) && (own || snapshot.environment?.geometryAllowed)) {
        const eye=this.relative.copy(p).applyMatrix4(camera.matrixWorldInverse);
        best=strength;
        wind={source:token.key,scene:snapshot.key,own,intensity:f.intensity,turn:f.turn,rise:f.rise,
          attenuation,pan:eye.x/Math.max(5,-eye.z)};
      }
      if (!own && distance>60 || f.intensity<.045 && !this.live.has(token.key)) continue;
      nearest.push({token,item,priority:own ? -1 : distance});
    }
    if (nearest.length>wakeLimit) nearest.sort((a,b)=>a.priority-b.priority);
    for (const {token,item} of nearest) {
      if (u.uFlightCount.value>=wakeLimit) break;
      const f=item.flight, p=item.group.position;
      let entry=this.live.get(token.key);
      if (entry && (entry.state!==f || masked && entry.path.some(s=>!previewHeadVisible(snapshot,[s.p.x,s.p.z])))) {
        entry.lines?.dispose(); this.live.delete(token.key); entry=null;
      }
      if (!entry) {
        if (f.intensity<.045) continue;
        this.live.set(token.key,entry={state:f,path:[],last:this.time});
      }
      if (f.intensity>.045) entry.last=this.time;
      if (this.time-entry.last>.65) continue;
      entry.keep=true;
      record(entry.path,p,f,this.time);
      setWake(u,entry.path,this.time);
      if (f.intensity>.33) entry.lines ??= streamers(this.scene);
      if (entry.lines && dt>0) {
        const box=item.modelPose?.bounds;
        const size=box ? Math.max(.45,Math.min(3.8,(box.max.y-box.min.y)*item.model.scale.y)) : 1.05;
        entry.lines.show(entry.path,this.time,camera.position,size);
      }
    }
    nearest.length=0;
    for (const [key,entry] of this.live) if (!entry.keep) {
      entry.lines?.dispose();
      this.live.delete(key);
    }
    for (let i=u.uFlightCount.value; i<previous; i++) {
      u.uFlightHead.value[i].set(0,0,0,0);
      u.uFlightBend.value[i].set(0,0,0,0);
      u.uFlightTail.value[i].set(0,0,0,0);
    }
    audio?.wind?.(wind);
  }
}
