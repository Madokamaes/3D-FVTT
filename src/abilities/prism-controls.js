import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { activeGM } from '../combat-resources.js';
import { planeOf } from '../spell-barriers.js';
import { prismColors } from './prismatic.js';

const requirements=['至少 25 点冷冻伤害','强风','至少 60 点力场伤害','穿墙术或同环及更高环的同类法术',
  '至少 25 点火焰伤害','昼明术或同环及更高环的类似亮光','解除魔法或同环及更高环的同类法术'];
const pending=new WeakSet();

function current(env,doc) {
  const {game,canvas}=env.getContext(),c=game.combat,scene=canvas?.scene,tag=doc?.flags?.[ID]?.volume;
  const ref=c?.flags?.[ID]?.areas?.[tag?.cast];
  if (!activeGM(game) || !c?.started || !ref || tag?.combat!==c.id || doc.parent!==scene ||
      scene.templates.get(doc.id)!==doc || ref.template!==doc.id || ref.scene!==scene.id ||
      ref.barrier!=='prism' || ref.plane!==planeOf(doc) || !Number.isInteger(ref.broken) ||
      ref.broken<0 || ref.broken>=7 || ref.exhausted || pending.has(doc)) return;
  return {combat:c,id:tag.cast,index:ref.broken};
}

export async function breakPrism(env,doc,index) {
  const state=current(env,doc);
  if (!state || state.index!==index || env.busy() || env.areas?.busy) throw Error('虹光法墙层数或结算状态已经改变');
  const {combat,id}=state;
  pending.add(doc);
  try {
    await combat.setFlag(ID,'areas.'+id+'.broken',index+1);
    if (combat.flags[ID].areas?.[id]?.broken!==index+1) throw Error('未确认层数变更，请 GM 核对');
    if (index===6) await doc.delete();
  } finally {pending.delete(doc);}
}

export function installPrismControls(env) {
  env.hooks.on('renderMeasuredTemplateConfig',(app,html)=>{
    const doc=app?.document,root=html?.querySelector?html:html?.[0];
    if (!doc || !root || !current(env,doc) || root.querySelector('[data-fvtt3d-prism]')) return;
    const button=root.ownerDocument.createElement('button');
    button.type='button';button.dataset.fvtt3dPrism='';button.textContent='逐层破除虹光 · GM';
    button.addEventListener('click',async()=>{
      const state=current(env,doc);
      if (!state) return;
      const {index}=state;
      const ok=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
        window:{title:'虹光法墙 · 破除第 '+(index+1)+' 层（'+prismColors[index]+'光）'},rejectClose:false,defaultYes:false,
        content:'<p>请确认满足破除条件，'+requirements[index]+'。'+(index===6?'此为最后一层，将撤去法墙。':'')+'</p>',
        yes:{label:'确认破除'},no:{label:'保留'}});
      if (!ok) return;
      try {await breakPrism(env,doc,index);}
      catch(error) {env.warn?.(error.message);}
    });
    (root.querySelector('footer')??root).append(button);
  });
}
