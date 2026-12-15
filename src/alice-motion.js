// Rig-specific, in-place motion for the Rosarium staff GLB. Never infer a rig
// from a character name; the loader has already verified the complete file.
import { AnimationClip, Euler, NumberKeyframeTrack, Quaternion, QuaternionKeyframeTrack,
  Vector3, VectorKeyframeTrack } from 'three';
import { CHARACTER_SCALE, TRAVEL_SPEED } from './board-scale.js';

export const STAFF = '12abca77a9c54b05a59518b01d609287d239cf634bc4779ba838f76e9ab25fa8';
const rad = Math.PI/180, tau = 2*Math.PI;
const {sin,cos} = Math;
const rotation = (x=0,y=0,z=0) => new Quaternion().setFromEuler(new Euler(x*rad,y*rad,z*rad,'YXZ'));
const smooth = (t,a,b) => { const u=Math.min(1,Math.max(0,(t-a)/(b-a))); return u*u*(3-2*u); };
const pulse = (t,a,b,c,d) => smooth(t,a,b)*(1-smooth(t,c,d));
const align = (a,b) => new Quaternion().setFromUnitVectors(a.clone().normalize(),b.clone().normalize());
const vec = (...v) => new Vector3(...v);
const cache = new Map();

export function rosariumClips(root, digest, height, clips) {
  if (digest!==STAFF || clips.length) return clips;
  const bones = new Map();
  root.traverse(o=>{ if(o.isBone) bones.set(o.name,o); });
  if (bones.get('Astrolabe')?.parent!==bones.get('WristR') || !bones.has('Pelvis')) return clips;
  // One stride spans 1.34 model metres. Match the translation of the stock
  // placement without changing the document or using root-motion translation.
  const period=Math.min(1.12,Math.max(.62,1.34*height*CHARACTER_SCALE/(1.63593*TRAVEL_SPEED)));
  if (cache.has(period)) return cache.get(period);
  const pos = name => bones.get(name).position;
  const base = name => bones.get(name).quaternion;
  function clip(name, duration, frames) {
    const tracks=new Map(), times=[];
    function key(id,kind,value) {
      const k=id+'.'+kind;
      if (!tracks.has(k)) tracks.set(k,[]);
      tracks.get(k).push(...value);
    }
    for(let frame=0;frame<=frames;frame++){
      const t=frame/frames, a=t*tau;
      times.push(t*duration);
      const local=new Map();
      function set(id,q){local.set(id,q);key(id,'quaternion',q.toArray());}
      const turn=(id,...xyz)=>set(id,rotation(...xyz).multiply(base(id)));
      const world=id=>{
        const node=bones.get(id);
        const q=local.get(id) ?? node.quaternion;
        return node.parent?.isBone ? world(node.parent.name).multiply(q) : q.clone();
      };
      const walking=name==='walk', idle=name==='idle', heal=name==='heal', strike=name==='melee', shot=name==='ranged';
      const phase=a-.12*tau;
      const sway=walking?sin(phase):0, lead=walking?cos(phase):0;
      const rise=walking?sin(phase)**2:0;
      const breath=idle?sin(a*2):0;
      const gather=idle||walking?0:pulse(t,0,.44,.54,.73);
      const release=idle||walking?0:pulse(t,.53,.71,.75,1);
      const gesture=gather+release;
      const magic=name==='cast'||heal;
      const aim=magic?release:0;
      const look=idle?pulse(t,.18,.34,.47,.69):0;
      const hip=pos('Pelvis').clone();
      hip.x+=.027*sway+.005*breath-.012*gather+.014*release;
      // Lower the hips at double support and roll up over the planted leg.
      hip.y+=walking?-.079+.055*rise:-(strike ? 0.062:.026)*gather-.019*release;
      hip.z+=.017*gather+.038*release;
      key('Pelvis','position',hip.toArray());
      const twist=magic?-.45*gather+aim:0;
      turn('Pelvis',0,-6*lead+(magic?5*twist:6*gather-7*release),-2*sway);
      turn('Waist',1.8*Number(walking)-1.3*gather+3*release,5*lead+(magic?6*twist:4*gather-6*release),1.2*sway);
      turn('Spine',.85*breath-2*gather+3*release,4*lead+(magic?7*twist:6*gather-5*release),-.6*sway);
      turn('Chest',1.3*Number(walking)-1.25*breath+2*release,3*lead+(magic?6*twist:5*gather-5*release)+2*look,sway);
      turn('Neck',-.6*breath-1.2*rise,-2*lead+(magic?-10*twist:-7*gather+9*release),1.1*look);
      turn('Head',.55*breath-1.2*rise+(magic?7:-5)*gather-4*release,-3*lead+(magic?-14*twist:-11*gather+12*release)+6*look,2*look-1.5*gather);
      const blink=idle ? pulse(t,.12,.139,.147,.171)+pulse(t,.68,.698,.705,.729) : 0;
      for (const [m,v] of [['Blink',blink],['Part',.13*release]])
        key('Alice_Skin_Expressions','morphTargetInfluences['+m+']',[v]);

      for(const [side,sign] of [['L',1],['R',-1]]) {
        const u=(t-.12+(sign===1?1:1.5))%1, foot=sin(tau*u);
        // Planted ankle moves back at constant scene speed. Cubic swing
        // matches both position and velocity at heel strike and toe-off.
        const support=.53, swing=Math.max(0,(u-support)/(1-support));
        const z=walking?1.34*(support/2-u+smooth(swing,0,1)):0;
        const lift=walking ? 0.108*sin(Math.PI*swing)**2:0;
        const roll=walking?(-8*(1-smooth(u,0,.10))+21*pulse(u,.39,.56,.62,.81)-8*smooth(u,.84,1)):0;
        const sole=rotation(roll,0,0);
        const ankle=vec(sign*.039,.084+lift,-.009+z);
        // Pivot about the heel at contact and the ball of the foot at push-off.
        const pivot=vec(0,-.084,roll>0 ? 0.138:-.04);
        ankle.add(pivot).sub(pivot.clone().applyQuaternion(sole));
        const thigh='Thigh'+side, knee='Knee'+side, boot='Ankle'+side;
        const upper=pos(knee), lower=pos(boot);
        const target=ankle.sub(hip).applyQuaternion(local.get('Pelvis').clone().invert()).sub(pos(thigh));
        const d=Math.min(target.length(),upper.length()+lower.length()-.0001);
        const axis=target.normalize(), pole=vec(sign*.07,0,1);
        pole.addScaledVector(axis,-pole.dot(axis)).normalize();
        const along=(upper.lengthSq()-lower.lengthSq()+d*d)/(2*d);
        const bend=axis.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,upper.lengthSq()-along*along)));
        const q=align(upper,bend);
        set(thigh,q);
        set(knee,q.clone().invert().multiply(align(lower,axis.multiplyScalar(d).sub(bend))));
        set(boot,world(knee).invert().multiply(sole));
        turn('Toe'+side,-Math.max(0,roll)*.68);
        const stride=walking?cos(tau*u):0;
        const back=Math.min(0,stride);
        // Drive the front panels from the flexed knee, including the
        // passing phase when the ankle is behind the body.
        const kneePitch=Math.max(0,Math.atan2(bend.z,-bend.y)/rad-2);
        turn('Apron'+side,-.65*kneePitch-3*Number(walking)-3*gesture,0,sign*(rise+gesture));
        turn('ApronTip'+side,-.15*kneePitch+10*Math.max(0,-foot)*Number(walking),0,sign*rise);
        turn('Panel'+side,-6*stride-.24*kneePitch,0,sign*(4*rise+3*gather));
        turn('PanelTip'+side,-6*stride+3*foot*Number(walking));
        turn('Train'+side,-13*back+4*rise+3*gesture,0,sign*(2*rise+gesture));
        turn('TrainTip'+side,-6*back+2*sway);
        turn('Clavicle'+side,0,0,sign*(.55*breath+3*gesture));
        turn('AsterTie'+side,3*sway+7*release,0,sign*3*rise);
      }

      // The right hand carries the whole astrolabe subtree. Compensate the
      // shoulder/elbow arc at the wrist to keep its shaft clear of the floor.
      const liftArm=(magic?53:shot?13:9)*gather+(magic?67:strike?35:24)*release;
      if (magic) {
        // Aim the grip, then solve the elbow in shoulder space. At frame .54
        // the cast can wait indefinitely without drifting out of the hand.
        const upper=pos('ElbowR'), lower=pos('ForearmR').clone().add(pos('WristR').clone().applyQuaternion(base('ForearmR')));
        const arm=base('ArmR'), elbow=base('ElbowR');
        const shoulder=world('ClavicleR');
        const rest=upper.clone().add(lower.clone().applyQuaternion(elbow)).applyQuaternion(arm);
        const wrist=rest.clone().multiplyScalar(1-gesture)
          .addScaledVector(vec(-.245,heal ? .166 : .117,.196).applyQuaternion(shoulder.clone().invert()),gather)
          .addScaledVector(vec(-.143,heal ? .09 : -.016,.362).applyQuaternion(shoulder.clone().invert()),aim);
        const d=Math.min(wrist.length(),upper.length()+lower.length()-.001);
        const axis=wrist.normalize(), pole=vec(-.55,-1,-.38);
        pole.addScaledVector(axis,-pole.dot(axis)).normalize();
        const along=(upper.lengthSq()-lower.lengthSq()+d*d)/(2*d);
        const bend=axis.clone().multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,upper.lengthSq()-along*along)));
        const q=align(upper.clone().applyQuaternion(arm),bend).multiply(arm);
        const fore=axis.multiplyScalar(d).sub(bend).applyQuaternion(q.clone().invert());
        const r=align(lower.clone().applyQuaternion(elbow),fore).multiply(elbow);
        const weight=smooth(gesture,0,.36);
        set('ArmR',arm.clone().slerp(q,weight));
        set('ElbowR',elbow.clone().slerp(r,weight));
      } else {
        turn('ArmR',-4*lead-14*Number(walking)-liftArm,0,-3*rise-7*gather);
        turn('ElbowR',-2*rise-7*Number(walking)-12*gather+7*release);
      }
      const wand=magic?rotation(9*gather+(heal?28:51)*aim,0,-6*gather-13*aim)
        :rotation(2.4*sway-10*gather+(strike?55:34)*release,7*lead,-3*lead+7*gather+3*release);
      for(const id of ['ArmR','ElbowR','ForearmR','WristR']) wand.multiply(base(id));
      set('WristR',world('ForearmR').invert().multiply(wand));
      turn('CapeR',-3*lead-10*Number(walking)-liftArm*.8,0,-5*gather);
      const reach=magic?-8*gesture:(strike?14:24)*gather+(strike?8:58)*release;
      turn('ArmL',18*lead-reach,0,4*rise+(magic?3:12)*gesture);
      turn('CapeL',13*lead-reach*.82,0,3*rise+(magic?3:9)*gesture);
      turn('ElbowL',magic?-13*gather-6*aim:-5*rise-31*gather-12*release,0,-8*gather);
      turn('WristL',magic?3*gesture:-2*breath+9*gather-14*release,magic?0:12*gesture,6*release);
      turn('TrainBow',4*rise+3*gather,4*sway,2*lead);
      turn('Ribbon',-2*breath-3*rise,0,2*sway);
      turn('CapeBack',2*rise+4*release);
      turn('Hairpin',1.6*sway,0,1.5*lead-3*look);
      for(const side of ['L','R']) {
        turn('Eye'+side,0,3*look-2*gather);
        turn('BowTail'+side+'1',3*lead+4*release,0,2*sway);
      }
    }
    return new AnimationClip(name,duration,[...tracks].map(([id,values])=>{
      const Track=id.endsWith('quaternion')?QuaternionKeyframeTrack:id.endsWith('position')?VectorKeyframeTrack:NumberKeyframeTrack;
      return new Track(id,times,values);
    }));
  }
  const result=[clip('idle',5.6,120),clip('walk',period,40),clip('cast',1.56,50),
    clip('heal',1.9,56),clip('melee',.92,36),clip('ranged',1.15,40)];
  if (cache.size>=4) cache.clear();
  cache.set(period,result);
  return result;
}
