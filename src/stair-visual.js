import { Vector3, Quaternion } from 'three';
import { SOPHIA_STAIRS } from './sophia-stairs.js';
import { isTwoStoreyHall } from './sophia.js';
import landmarks from './data/city-landmarks.json' with {type:'json'};

const limit=(n,a,b)=>Math.min(b,Math.max(a,n));
const ease=t=>t*t*(3-2*t);
const carpet=asset=>asset?.revision===landmarks.sophiaRevision;
const stepHeight=4.5/24;
const rise=(i,asset)=>i*stepHeight+(carpet(asset) ? .048 : 0);
const platform=asset=>4.5+(carpet(asset) ? .06 : 0);

// Test the actual horizontal treads and their risers, not the infinite plane
// under the floor. Clip the destination to the walkable strip inside the rails.
// In fog only an already visible hit may be returned, without a height or map.
export function pickHallStair(ray,asset,visible,base=0) {
  if(!isTwoStoreyHall(asset))return;
  const o=ray.origin,v=ray.direction;
  let best=Infinity,hit;
  const take=(t,x,z)=>{
    if(!(t>=0&&t<best)||!visible([x,z]))return;
    best=t;hit=[x,z];
  };
  for(const d of SOPHIA_STAIRS){
    const {x,z,steps,run}=d;
    const top=z+run;
    if(v.y<0){
      const t=(platform(asset)-base-o.y)/v.y,u=o.x+t*v.x,w=o.z+t*v.z;
      if(Math.abs(u-x)<1.85&&w>=top&&w<=top+2)take(t,limit(u,x-1,x+1),top+.8);
    }
    for(const side of [-1,1]){
      const lane=x+side;
      for(let i=0;i<steps;i++){
        const a=side<0?z+i/4:top-i/4,b=a-side/4;
        const h=rise(i+1+(side>0?steps:0),asset)-base;
        if(v.y<0){
          const t=(h-o.y)/v.y,w=o.z+t*v.z;
          if(Math.abs(o.x+t*v.x-lane)<.93&&w>=Math.min(a,b)&&w<=Math.max(a,b))
            take(t,lane,limit(w,z+.02,top));
        }
        if(v.z*side<0){
          const t=(a-o.z)/v.z,y=o.y+t*v.y;
          if(Math.abs(o.x+t*v.x-lane)<.93&&y>=h-stepHeight&&y<=h)take(t,lane,(a+b)/2);
        }
      }
    }
  }
  return hit&&{point:hit,travel:best};
}

export function visualFlight(p,asset,base=0){
  if(!isTwoStoreyHall(asset)||p.z<67.5||p.z>75.01)return;
  const d=SOPHIA_STAIRS.find(d=>Math.abs(p.x-d.x)<=1.55);
  if(!d)return;
  const side=p.x<d.x?-1:1;
  const progress=limit((p.z-d.z)/d.run,0,1);
  const index=(side<0?progress:2-progress)*d.steps;
  if(Math.abs(p.y+base-index*stepHeight)>.12)return;
  return {d,side,index};
}

const pos=bone=>bone.getWorldPosition(new Vector3());
const rotation=bone=>bone.getWorldQuaternion(new Quaternion());
function rotateWorld(bone,delta){
  const q=rotation(bone.parent);
  bone.quaternion.premultiply(q.clone().invert().multiply(delta).multiply(q));
  bone.updateWorldMatrix(false,false);
}
function toward(bone,child,end){
  const at=pos(bone);
  rotateWorld(bone,new Quaternion().setFromUnitVectors(pos(child).sub(at).normalize(),end.clone().sub(at).normalize()));
}

// Two-bone solver in world space. Preserve the clip's knee pole, bone lengths
// and upper-body pose. No rig transform is left in the next AnimationMixer frame.
function solve({hip,knee,ankle},target,forward,weight){
  const a=pos(hip),b=pos(knee),c=pos(ankle);
  const l=a.distanceTo(b),r=b.distanceTo(c);
  const axis=target.clone().sub(a);
  if(Math.min(l,r,axis.length())<1e-5)return;
  const dist=limit(axis.length(),Math.abs(l-r)+.0001,l+r-.0001);
  axis.normalize();
  const pole=b.sub(a);
  pole.addScaledVector(axis,-pole.dot(axis));
  if(pole.length()<.025||pole.dot(forward)<0)pole.copy(forward).addScaledVector(axis,-forward.dot(axis));
  const along=(l*l-r*r+dist*dist)/(2*dist);
  const joint=a.clone().addScaledVector(axis,along).addScaledVector(pole.normalize(),Math.sqrt(Math.max(0,l*l-along*along)));
  const foot=rotation(ankle);
  toward(hip,knee,joint);
  toward(knee,ankle,target);
  const flat=foot.clone().slerp(weight.rest,weight.plant);
  ankle.quaternion.copy(rotation(ankle.parent).invert().multiply(flat));
}

export function createStairFeet(model){
  const bones=new Map();
  const yawCorrection=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),-model.rotation.y);
  const facing=()=>new Vector3(0,0,1).applyQuaternion(rotation(model).multiply(yawCorrection));
  model.traverse(n=>{if(n.isBone)bones.set(n.name.toLowerCase().replace(/[_.-]/g,''),n);});
  const legs=['l','r'].map(side=>{
    const find=names=>names.map(n=>bones.get(n+side)).find(Boolean);
    const hip=find(['thigh','defthigh','thighcr']),knee=find(['calf','shin','knee','defshin','shincr']),
      ankle=find(['foot','ankle','deffoot','tarsalcr']);
    if(!hip||!knee||!ankle)return;
    const descends=(node,ancestor)=>{for(let n=node.parent;n;n=n.parent)if(n===ancestor)return true;return false;};
    if(!descends(ankle,knee)||!descends(knee,hip))return;
    const floor=pos(model).y;
    return {hip,knee,ankle,sole:limit(pos(ankle).y-floor,.025,.32),
      rest:rotation(model).invert().multiply(rotation(ankle)),original:[hip,knee,ankle].map(n=>n.quaternion.clone())};
  });
  if(legs.some(l=>!l))return;
  // Some equipment idles have one heel raised or the rear foot almost
  // sideways. Use the planted side's sole clearance and toe pitch as reference.
  const support=legs[0].sole<legs[1].sole?legs[0]:legs[1];
  const toe=l=>l.ankle.children.find(n=>n.isBone&&/^(ball|toe)/i.test(n.name));
  if(toe(support)){
    const ref=pos(toe(support)).sub(pos(support.ankle)).normalize();
    for(const leg of legs){
      const tip=toe(leg);
      if(!tip)continue;
      const delta=pos(tip).sub(pos(leg.ankle)).normalize();
      const target=facing().multiplyScalar(Math.sqrt(Math.max(0,1-ref.y*ref.y)));
      target.y=ref.y;
      leg.sole=support.sole;
      leg.rest=rotation(model).invert().multiply(new Quaternion().setFromUnitVectors(delta,target)).multiply(rotation(leg.ankle));
    }
  }
  let applied=false,lift=0,motion=0,prior=null;
  function reset(){
    if(!applied)return;
    for(const l of legs)[l.hip,l.knee,l.ankle].forEach((b,i)=>b.quaternion.copy(l.original[i]));
    model.position.y-=lift;
    applied=false;
  }
  function update(p,asset,elapsed,{down=false,acting=false,base=0}={}){
    reset();
    const flight=!down&&visualFlight(p,asset,base);
    if(!flight){prior=null;motion=lift=0;return;}
    const {side,index,d}=flight;
    const dt=limit(elapsed,0,.09);
    const moving=prior&&Math.abs(index-prior.index)>.0001&&!acting;
    const blend=1-Math.exp(-dt*19);
    motion+=((moving?1:0)-motion)*blend;
    const forward=facing();
    forward.y=0;forward.normalize();
    const weight=limit((p.z-67.5)*2,0,1);
    const onPlatform=p.z>=74;
    const targets=legs.map((l,i)=>{
      [l.hip,l.knee,l.ankle].forEach((b,j)=>l.original[j].copy(b.quaternion));
      const foot=pos(l.ankle);
      // Each stance lasts one tread. Swing the other leg over the next
      // nosing before planting, in either direction and at any frame rate.
      const n=2*Math.floor((index-i)/2)+i;
      const t=limit((index-n-.48)/1.04,0,1);
      const swing=Math.sin(Math.PI*t);
      const stride=n+2*ease(t);
      // Keep a stationary stance through attack and casting clips. A planted
      // ankle must not toggle between adjacent steps as the idle pose breathes.
      if(!prior||prior.side!==side||moving||Math.abs(index-l.at)>.02||Math.abs(l.heading-forward.z)>.6){
        l.at=index;
        l.heading=forward.z;
        // Limit a wide combat idle to neighbouring steps. The raw clip can
        // otherwise spread an archer's stance over three or four risers.
        const nearest=Math.round(index);
        l.step=limit(limit(Math.floor(index-side*(foot.z-p.z)*4),nearest-1,nearest),side<0?0:24,side<0?23:47);
      }
      const rest=l.step;
      const step=limit(rest+(stride-rest)*motion,side<0?0:24,side<0?23:47);
      const treadZ=d.z+(side<0?step+.5:47.5-step)/4-forward.z*.045;
      const flat=limit((p.z-73.94)/.38,0,1);
      const h=rise(step+1,asset)*(1-flat)+platform(asset)*flat;
      const y=h-base+l.sole+swing*.16*motion*(1-flat);
      const target=foot.clone();
      target.y+=(y-target.y)*weight;
      const across=limit(foot.x-p.x,-.28,.28);
      target.x+=(p.x+across-foot.x)*weight*(1-flat);
      target.z+=(treadZ-target.z)*weight*(1-flat);
      return {l,target,plant:weight*(1-.75*swing*motion),rest:rotation(model).multiply(l.rest)};
    });
    // Lower the pelvis just enough for the supporting leg to reach the step.
    let desired=(onPlatform?platform(asset)-4.5:stepHeight*.5+(carpet(asset) ? .048 : 0))*weight;
    for(const {l,target} of targets){
      const a=pos(l.hip),b=pos(l.knee),r=a.distanceTo(b)+b.distanceTo(pos(l.ankle));
      const reach=Math.sqrt(Math.max(0,r*r-(target.x-a.x)**2-(target.z-a.z)**2));
      desired=Math.min(desired,target.y+reach-a.y-.005);
    }
    desired=limit(desired,-.28,.2);
    lift=prior?lift+(desired-lift)*blend:desired;
    model.position.y+=lift;
    for(const target of targets)solve(target.l,target.target,forward,target);
    applied=true;prior=flight;
  }
  return {reset,update};
}
