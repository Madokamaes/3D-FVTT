import { cleanActivity, reviewed } from './abilities/authored-activity.js';
import { isScripted } from './combat-compat.js';

const objects=[
  ['微型','tiny',1,18,20,4,18,'+8，1d4+4'],
  ['小型','sm',1,16,25,6,14,'+6，1d8+2'],
  ['中型','med',2,13,40,10,12,'+5，2d6+1'],
  ['大型','lg',4,10,50,14,10,'+6，2d10+2'],
  ['巨型','huge',8,10,80,18,6,'+8，2d12+4']
];
const names=['诡诈','愤怒','欢欣'];
const scores=['str','dex','con','int','wis','cha'];
const escape=s=>String(s).replace(/[<>&@"'\[]/g,c=>'&#'+c.charCodeAt(0)+';');
const conflict=actor=>[...actor.items.values()].some(i=>isScripted(i) || i.flags?.dae?.macro?.command ||
  [...i.system.activities?.values?.()??[]].some(a=>isScripted(i,a))) ||
  [...actor.effects.values()].some(e=>isScripted(e) || e.flags?.dae?.macro?.command ||
    e.changes?.some(c=>/script|macro/i.test(c.key)));

// Neither legacy spell contains Actor UUIDs. A GM may supply an existing
// world NPC whose prepared statistics agree with the selected stat block.
// No permanent Actor, attack data, owner permissions or world items are made.
export function templateCard(game,a) {
  const id=a.item.system.identifier;
  if (id==='summon-fey-tce' && reviewed({game},a,{kind:'utility',book:'TCE',level:3,school:'con',range:90,
    target:'space',time:['hour',1],focus:true})) {
    const options=names.map((name,i)=>({id:'preparedMonster'+i,name,count:()=>1,fey:true,
      stats:n=>({size:'sm',type:'fey',ac:12+n,hp:10*n,values:[13,16,14,14,11,16]})}));
    return {id,title:'召唤精类灵魄',template:true,summon:true,focus:true,visible:true,range:90,rounds:1,duration:600,
      options,prompt:'需现有小型精类角色。核对短剑、情绪和精类步。先攻与命令由 GM 管理。'};
  }
  const d=a.item.system.duration;
  if (id==='animate-objects' && d?.units==='minute' && Number(d.value)===1 &&
    reviewed({game},a,{kind:'summon',level:5,school:'trs',range:120,target:'object',
    count:10,focus:true}) && !a.profiles?.length && !a.summon?.mode &&
    ![...a.creatureTypes??[]].length && !Object.values(a.bonuses??{}).some(Boolean)) {
    const options=objects.map(([name,size,cost,ac,hp,str,dex,attack],i)=>({id:'preparedMonster'+i,name,attack,
      count:n=>Math.floor(2*n/cost),stats:()=>({size,type:'construct',ac,hp,values:[str,dex,10,3,3,1]})}));
    return {id,title:'活化物件',template:true,summon:true,focus:true,range:120,rounds:1,duration:10,options,
      prompt:'需现有相同体型的构装体角色。旧活动误标瞬间，按原卡专注一分钟。只选未被持用或穿戴的非魔法物件。按原位放置，命令、复原及溢出由 GM 管理。'};
  }
}

export function preparedStats(actor,option,n) {
  const {size,type,ac,hp,values}=option.stats(n), s=actor?.system, attrs=s?.attributes;
  if (actor?.type!=='npc' || s.details?.type?.value!==type || s.traits?.size!==size || attrs?.ac?.value!==ac ||
    attrs.hp?.max!==hp || attrs.hp.value!==hp || attrs.hp.temp || attrs.hp.tempmax ||
    !scores.every((key,j)=>s.abilities?.[key]?.value===values[j])) return false;
  const {movement:m,senses:v}=attrs;
  if (!m || !v || (m.units||'ft')!=='ft' || (v.units||'ft')!=='ft') return false;
  if (option.fey) return m.walk===40 && v.darkvision===60 && s.traits.ci?.value?.has('charmed');
  return v.blindsight===30 && (m.walk===30 && !m.fly || !m.walk && (m.fly===30 && m.hover || !m.fly));
}

export function templateCopy(activity,card,n,selected) {
  const list=selected?[selected.option]:card.options;
  const profiles=list.map(o=>({_id:o.id,level:{min:n,max:n},count:String(selected?.count??o.count(n)),
    types:[],...(selected?{uuid:selected.actor.uuid}:{})}));
  return cleanActivity(activity,{type:'summon',profiles,summon:{mode:'',prompt:true},
    match:{disposition:true,proficiency:!!list[0].fey,attacks:!!list[0].fey}});
}

export async function selectTemplate(game,card,option,level) {
  const actors=[...game.actors?.values?.()??[]].filter(a=>!a.isToken && !a.pack && a.isOwner && a.prototypeToken?.actorLink===false &&
    !a.isPolymorphed && preparedStats(a,option,level) && !conflict(a));
  const {ac,hp}=option.stats(level), cap=option.count(level);
  if (!actors.length) {
    globalThis.ui?.notifications?.warn?.('没有可核对的 '+option.name+' NPC 模板，须为非关联棋子，AC '+ac+'，生命 '+hp+'。未扣费。');
    return;
  }
  const attack=option.fey?'短剑每轮 '+Math.floor(level/2)+' 次，1d6+'+(3+level)+' 穿刺和 1d6 力场':option.attack;
  const pick=await globalThis.foundry?.applications?.api?.DialogV2?.prompt?.({
    window:{title:card.title+' · 确认原生模板'},rejectClose:false,
    content:'<p>'+option.name+'，AC '+ac+'，生命 '+hp+'。核对攻击 '+attack+'。'+card.prompt+
      '确认后将消耗环位，取消放置时不返还。</p><label>世界角色<select name="templateIndex">'+
      actors.map((a,i)=>'<option value="'+i+'">'+escape(a.name)+'</option>').join('')+'</select></label>'+
      '<label>放置数量<input name="quantity" type="number" min="1" max="'+cap+'" value="'+cap+'"></label>',
    ok:{label:'确认并施法',callback:(_,b)=>({index:Number(b.form.elements.templateIndex.value),
      count:b.form.elements.quantity.valueAsNumber})}});
  const actor=actors[pick?.index], count=pick?.count;
  if (!actor || !Number.isInteger(count) || count<1 || count>cap) return;
  const revision=actor._stats?.modifiedTime;
  const valid=()=>game.actors.get(actor.id)===actor && actor.isOwner && actor._stats?.modifiedTime===revision &&
    actor.prototypeToken.actorLink===false && preparedStats(actor,option,level) && !conflict(actor);
  if (valid()) return {actor,option,count,valid};
}
