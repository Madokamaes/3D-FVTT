import { activeGM,spellRestriction } from '../combat-resources.js';
import { reviewed } from './authored-activity.js';
import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { feet } from '../basic-attack-rules.js';

const profiles={
  compulsion:{level:4,school:'enc',time:['minute',1],focus:true,range:30,save:'wis',effects:['d08749ad'],endSave:true},
  antipathysympathy:{level:8,school:'enc',time:['day',10],range:60,save:'wis',count:1,action:'hour'},
  'illusory-dragon':{level:8,school:'ill',time:['minute',1],focus:true,range:120,book:'XGE',save:'int',
    area:['cone',60],target:'',dice:[[7,6,'']]}
};
export const energies={acid:'强酸',cold:'寒冷',fire:'火焰',lightning:'闪电',necrotic:'黯蚀',poison:'毒素'};
export const attitudes={avoid:'嫌恶 · 远离',draw:'关怀 · 接近'};
export const check=(ok,msg='法术、位置或回合已变化，请主 GM 核对')=>{if (!ok) throw Error(msg);};
export const confirm=(title,text)=>globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
  window:{title},content:'<p>'+text+'</p>',defaultYes:false,rejectClose:false});

export function authority(ctx,turn,user=ctx.game.user) {
  check(activeGM(ctx.game) && user===ctx.game.user && user.isGM && !ctx.gmVisionPreview && ctx.game.socket?.connected &&
    !ctx.game.paused && ctx.game.combat===turn.combat && turn.combat.started && ctx.canvas?.ready &&
    ctx.canvas.scene===turn.scene && ctx.canvas.tokens.get(turn.source.id)===turn.source &&
    turn.source.document.actor===turn.actor && !spellRestriction(turn.actor,turn.combat,'sealed') &&
    !spellRestriction(turn.actor,turn.combat,'banished') &&
    ['auto','confirm'].includes(ctx.game.settings.get(ID,'spatialSpells')));
}

export function directedSpell(ctx,turn,a,ref) {
  const card=directedCard(ctx.game,a),{id,dc,variant}=ref.long;
  const dragon=id==='illusory-dragon',f=feet(turn.scene.grid.units);
  check(card && card.id===id && Object.hasOwn(dragon?energies:attitudes,variant) &&
    a.item===turn.actor.items.get(ref.item) && a.actor===turn.actor && Number.isInteger(dc) && dc>0 && dc<=60 &&
    [8,9].includes(ref.level) && (dragon || id==='antipathysympathy'));
  const size=(dragon?15:5)/f;
  return {item:a.item,activity:a,scaled:a,id,modern:false,concentration:dragon,cost:{base:8,level:ref.level},long:ref.long,
    shape:{kind:'cube',centered:true,size,width:size,depth:size,range:(dragon?120:60)/f},
    save:{ability:'wis',dc,onSave:'none'},statuses:[{status:variant==='draw'?'drawn':'frightened'}],
    when:{zone:true,surface:true,rounds:card.duration,pointFear:variant!=='draw',repeat:dragon}};
}

export function directedCard(game,a) {
  const s=a.item.system,id=s.identifier,r=profiles[id],p=s.properties;
  if (!Object.hasOwn(profiles,id) || !activeGM(game) || a.item.type!=='spell' || a.id!=='dnd5eactivity000' ||
      !reviewed({game},a,r) || !Number.isInteger(a.save.dc.value) || !p.has('somatic') ||
      p.has('vocal')===(id==='illusory-dragon') || p.has('material')!==(id==='antipathysympathy') ||
      p.has('concentration')!==!!r.focus || !!s.materials?.consumed || !!s.materials?.cost) return;
  const base={id,range:r.range,zone:true,self:true,focus:!!r.focus,rounds:1,duration:10,directed:true};
  if (id==='compulsion') return {...base,title:'强迫术',corrected:'先选可见且能听见的生物。附赠动作指定水平方向，安全移动后可重试感知豁免'};
  if (id==='illusory-dragon') return {...base,title:'幻影巨龙',points:[{name:'幻影巨龙',range:120}],variants:energies,
    corrected:'仅平地未占用的巨型占位。选定吐息类型，敌人见到巨龙时作感知豁免'};
  return {...base,title:'嫌恶术／关怀术',rounds:600,duration:144000,points:[{name:'固定结界',range:60}],variants:attitudes,
    corrected:'主 GM 核准一个固定区域与指定的智慧生物种类。本次战斗内管理触发，战斗外十天时限由 GM 维护'};
}
