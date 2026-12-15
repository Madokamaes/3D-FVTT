import {Vector3} from 'three';
import {STAFF} from './alice-motion.js';
import {EXPRESSIONS,expressionId} from './expression-presets.js';

export function rosariumFace(root,digest) {
  if (digest !== STAFF) return null;
  const face=root.getObjectByName('Alice_Skin_Expressions'), staff=root.getObjectByName('Astrolabe');
  if (!face?.morphTargetDictionary || !face.morphTargetInfluences || !staff) return null;
  const channels=new Set(Object.values(EXPRESSIONS).flatMap(([, , weights])=>Object.keys(weights)));
  const bindings=Array.from(channels,key=>[key,face.morphTargetDictionary[key]]);
  if (bindings.some(([,index])=>!Number.isInteger(index))) return null;
  const values=face.morphTargetInfluences;
  // The character pool shares materials between Tokens. Only this instance's
  // blue orb charges up, without adding a dynamic light or cloning textures.
  const orb=root.getObjectByName('Staff_Crystal'), original=orb?.material;
  const charged=original?.emissive ? original.clone() : null;
  if (charged) {
    charged.emissive.setHex(0x50acff);
    charged.emissiveIntensity=0;
    orb.material=charged;
  }
  let last=null, settled=false;
  return {
    preview:null,
    dispose() {
      if (charged && orb.material===charged) orb.material=original;
      charged?.dispose();
    },
    // Center of Staff_Crystal in the authored Astrolabe bone's local space.
    crystal:()=>staff.localToWorld(new Vector3(-.047785,.14628,.287394)),
    update(preset,animator,dt) {
      const focused=animator?.isActing && (animator.current==='cast'||animator.current==='heal');
      if (charged) {
        const light=focused ? (animator.castingPhase==='release'?1.85:.86) : 0;
        charged.emissiveIntensity+=(light-charged.emissiveIntensity)*(1-Math.exp(-12*dt));
      }
      const id=focused?'resolve':expressionId(this.preview??preset);
      // The joy and relief shapes already close the eyelids.
      if (id==='joy'||id==='relief') values[face.morphTargetDictionary.Blink]=0;
      if (settled && last===id) return;
      const blend=last===null ? 1 : 1-Math.exp(-(focused?26:16)*Math.max(0,dt));
      last=id;
      settled=true;
      const weights=EXPRESSIONS[id][2];
      for (const [key,index] of bindings) {
        const goal=weights[key]??0;
        values[index]+=(goal-values[index])*blend;
        if (Math.abs(goal-values[index])<.001) values[index]=goal;
        else settled=false;
      }
    }
  };
}
