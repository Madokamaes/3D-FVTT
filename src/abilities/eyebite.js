import { reviewed,cleanActivity,target } from './authored-activity.js';

// The split PHB cards and the later three-activity card are distinct. In the
// latter, a continuation may switch activities on the same paid spell.
const old={
  NorxvQaWwXQbwfIi:['panic','72e055cb'],
  xxroqGPJzLCCjaTP:['sick','368e52f9'],
  l9EEHPiaCErNZqSY:['sleep','68518c4a']
};
const eyes={
  bQFnuVqyHUWtqkmN:{mode:'sleep',effects:['cb4083c4'],count:null},
  iMbZp0L2GXGMzTH4:{mode:'sick',effects:['67a988b3'],count:1},
  EGCMNSztdW45N84l:{mode:'panic',effects:['d08749ad'],count:1}
};
const common={level:6,school:'nec',range:60,save:'wis',focus:true};
const link=a=>old[a.effects?.[0]?._id??[...a.effects??[]][0]?._id];
export function gazeActivity(ctx,a) {
  const row=Object.hasOwn(eyes,a.id)?eyes[a.id]:null,single=link(a);
  const source=row?{...common,...row,time:['spec',1],more:Object.keys(eyes).filter(id=>id!==a.id).map(id=>({id,...eyes[id]}))}
    :single?{...common,time:['minute',1],count:1,effects:[single[1]]}:null;
  if (!source || !reviewed(ctx,a,source)) return;
  return cleanActivity(a,{target:target(),'damage.onSave':'none'},{'system.duration.units':'minute'});
}
export function gazeRules(a,when,statuses) {
  const effect=Object.hasOwn(eyes,a.id)?eyes[a.id].mode:link(a)?.[0];
  if (!effect || when.rounds!==10 || statuses.length) throw Error('摄心目光模式或时间已改变');
  if (effect==='sleep') {
    when.wake=true;
    statuses.push({status:'unconscious'},{status:'prone'});
  } else if (effect==='panic') {
    when.panic=true;
    statuses.push({status:'frightened'});
  } else {
    when.repeat=true;
    statuses.push({status:'sickened'});
  }
}
export const gazeProfile={adapt:gazeActivity,visible:true,focus:true,save:'wis',damage:false,
  sustain:'再次施展摄心目光',later:true,help:'沉睡可唤醒或受伤解除，惊慌时疾走远离，患病时攻击和属性检定劣势。曾成功豁免者不能再选'};
const saved=new WeakMap();
export function gazeSaved(focus,actor) {
  if (!focus || !actor) return;
  if (!saved.has(focus)) saved.set(focus,new WeakSet());
  saved.get(focus).add(actor);
}
export function checkGazeTarget(spell,token) {
  if (saved.get(spell.cost.focus)?.has(token?.document.actor)) throw Error('该目标已通过本次摄心目光的豁免');
}
