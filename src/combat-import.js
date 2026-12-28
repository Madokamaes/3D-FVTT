import { activeGM } from './combat-resources.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';

const groups={ammunition:'特殊弹药',equipment:'装备与特性',monsters:'怪物'};
const key=d=>d.flags?.[ID]?.combatSource??d.flags?.[ID]?.bestiary?.key;
const label=d=>d.name+(d.type==='npc'?' · CR '+d.system.details.cr:'');
let pending;

function check(game,world) {
  if (!game.ready || !game.socket?.connected || !activeGM(game) || game.world?.id!==world ||
      game.system.id!=='dnd5e' || !game.modules.get(ID)?.active)
    throw Error('请在启用三维模组的 D&D5e 世界中用在线主 GM 导入。');
}

function inspect(item,source) {
  return item?.type===source.type && item.system.identifier===source.system.identifier &&
    Object.keys(source.system.activities??{}).every(id=>item.system.activities?.has(id)) &&
    (source.effects??[]).every(e=>item.effects?.has(e._id));
}
function valid(doc,source) {
  if (source.type!=='npc') return inspect(doc,source);
  return doc?.type==='npc' && !doc.hasPlayerOwner && doc.prototypeToken.actorLink===false &&
    doc.items.size===source.items.length && source.items.every(i=>inspect(doc.items.get(i._id),i));
}

async function choose(game,pack) {
  const rows=[];
  const content=Object.entries(groups).map(([group,title])=>{
    const actor=group==='monsters', docs=actor?game.actors:game.items;
    const choices=pack[group].map(source=>{
      const id=source._id;
      if (!/^[a-zA-Z0-9]{16}$/.test(id) || !source.flags?.[ID] ||
          (actor?source.type!=='npc'||!key(source):!['weapon','equipment','feat','consumable'].includes(source.type)))
        throw Error('卡包格式与三维模组不匹配。');
      if (!actor) source.flags[ID].combatSource=source.system.identifier;
      const exists=()=>docs.some(d=>key(d)===key(source));
      const existing=exists(),conflict=!existing && docs.has(id);
      const index=rows.push({actor,docs,source,exists})-1;
      const state=existing?' · 已有':conflict?' · 编号冲突':'';
      return '<label style="display:flex;align-items:center;gap:.4rem"><input type="checkbox" name="card" value="'+
        index+'"'+(state?' disabled':'')+'><span>'+foundry.utils.escapeHTML(label(source)+state)+'</span></label>';
    });
    return '<fieldset><legend>'+title+'</legend>'+choices.join('')+'</fieldset>';
  });
  return foundry.applications.api.DialogV2.prompt({
    window:{title:'3DFVTT · 导入战斗卡'},rejectClose:false,
    content:'<p>只在世界目录中新建勾选的卡。保留已有内容，不放置棋子，也不修改角色背包。重复导入会跳过已有卡。</p>'+
      '<div style="max-height:55vh;overflow:auto">'+content.join('')+'</div>',
    ok:{label:'导入选中项',callback:(_,button)=>Array.from(
      button.form.querySelectorAll('input[name=card]:checked:not(:disabled)'),i=>rows[Number(i.value)])}
  });
}

async function run(game) {
  const world=game.world?.id;
  check(game,world);
  const url=foundry.utils.getRoute('modules/'+ID+'/encounters/combat-cards.json');
  const response=await fetch(url,{cache:'no-store',mode:'same-origin',redirect:'error'});
  if (!response.ok) throw Error('未找到本版战斗卡包。');
  const pack=await response.json();
  check(game,world);
  const rows=await choose(game,pack);
  if (!rows?.length) return [];
  check(game,world);
  const batches=new Map(),created=[];
  for (const {source,actor,docs,exists} of rows) {
    if (exists()) continue;
    const type=actor?'Actor':'Item', C=CONFIG[type].documentClass;
    if (docs.has(source._id)) throw Error('文档编号已占用，请重开导入菜单。');
    source.ownership={default:0};
    if (!valid(new C(foundry.utils.deepClone(source),{strict:true}),source))
      throw Error(source.name+' 的类型、活动、效果或权限未能完整读取。');
    if (!batches.has(type)) batches.set(type,[]);
    batches.get(type).push(source);
  }
  for (const [type,list] of batches) {
    check(game,world);
    const folders=game.folders.filter(f=>f.type===type && f.flags?.[ID]?.combatKit===true);
    if (folders.length>1) throw Error('战斗卡文件夹标识重复，请先核对目录。');
    const folder=folders[0]??await Folder.create({name:'3DFVTT · 战斗卡',type,flags:{[ID]:{combatKit:true}}});
    check(game,world);
    if (!folder?.id) throw Error('未能确认战斗卡目录。');
    for (const d of list) d.folder=folder.id;
    const saved=await CONFIG[type].documentClass.createDocuments(list,{keepId:true,keepEmbeddedIds:true,renderSheet:false});
    if (saved.length!==list.length || list.some(d=>!valid(saved.find(s=>s.id===d._id && key(s)===key(d)),d)))
      throw Error('部分导入结果未能确认，请核对世界目录。再次导入只补缺失卡。');
    created.push(...saved);
  }
  ui.notifications.info('已新增 '+created.length+' 张战斗卡。可从世界目录拖入装备或放置 NPC。');
  return created;
}

export function importCombatCards(game) {
  return pending??=run(game).finally(()=>{pending=null;});
}

export function mountCombatImport(root,game) {
  if (!activeGM(game) || !root?.ownerDocument || root.querySelector('.fvtt3d-import-combat')) return;
  const b=root.ownerDocument.createElement('button');
  b.type='button';
  b.className='fvtt3d-import-combat';
  b.textContent='导入战斗卡';
  b.title='添加特殊弹药、装备、特性或 NPC 到世界目录';
  b.onclick=async()=>{
    b.disabled=true;
    try {await importCombatCards(game);}
    catch (error) {ui.notifications.error('导入未完成，请核对目录。'+error.message);}
    finally {b.disabled=false;}
  };
  root.append(b);
}
