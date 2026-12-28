import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { activeGM } from './combat-resources.js';
import { stopMovement } from './spell-effects.js';
import { rollCheck } from './combat-tests.js';
import { moveBody,planAttraction } from './combat-motion.js';
import { spellBody } from './spell-volume.js';
import { samePosition } from './combat-reach.js';
import { selectWarp } from './spell-warp.js';
import { gameRules } from './combat-rulings.js';
import { isScripted } from './combat-compat.js';

const bindings=new WeakMap(),gear=new WeakMap(),running=new Set();
const dialogs=()=>globalThis.foundry?.applications?.api?.DialogV2;
const check=v=>{if (!v) throw Error('不动物件的装备、时长或授权状态不明，请 GM 核对');};
const marker=e=>e?.flags?.[ID]?.objectAnchor;
const anchors=a=>[...a.effects.values()].filter(e=>marker(e) && !e.disabled && !e.isSuppressed);
const title=s=>String(s).replace(/[&<>@"'\[\]]/g,c=>'&#'+c.charCodeAt(0)+';');
function eligible(actor,item) {
  const s=item.system,weight=s.weight;
  const lbs=({lb:1,lbs:1,kg:2.20462262185})[weight?.units]*weight?.value;
  return item.actor===actor && actor.items.get(item.id)===item && ['weapon','equipment'].includes(item.type) &&
    item.uuid && s.equipped===true && s.quantity===1 && lbs>0 && lbs<=10 && !gear.has(item);
}
export async function chooseAnchor(ctx,cast,entry) {
  const {actor}=entry,list=[...actor.items.values()].filter(i=>eligible(actor,i));
  if (!list.length || anchors(actor).length) throw Error('需要一件已装备、单件并可确认不超过 10 磅的物品，且未绑定其他不动物件');
  const self=actor===cast.turn.actor;
  if (gameRules(ctx)) {
    const item=list.find(i=>i.type==='equipment' && !isScripted(i) && i.system.identified!==false &&
      ['light','medium','heavy','clothing','boots','belt','bracers','gloves'].includes(i.system.type?.value));
    if (!item) throw Error('未找到单件不超过 10 磅的已穿戴衣物或护具，未消耗动作或环位');
    return {item,version:item._stats?.modifiedTime,authorized:self,word:false};
  }
  const selected=await dialogs().prompt({window:{title:'不动物件 · GM 确认触及、固定与口令'},
    content:'<p>仅在装备无法随手放下、固定后确实阻止穿戴者移动时使用。可放下的武器和散落物请由 GM 处理。施法者始终有移动权限。</p>'+
      '<select name="item">'+list.map((i,j)=>'<option value="'+j+'">'+title(i.name)+'</option>').join('')+'</select>'+
      '<label><input type="checkbox" name="authorized" '+(self?'checked disabled':'')+'>穿戴者获得移动权限</label>'+
      '<label><input type="checkbox" name="word">设有口令（不在系统存储口令）</label>',
    rejectClose:false,ok:{label:'确认固定',callback:(_,b)=>{
      const f=b.form.elements;
      return {index:Number(f.item.value),authorized:f.authorized.checked,word:f.word.checked};
    }}});
  check(Number.isSafeInteger(selected?.index) && list[selected.index] &&
    typeof selected.word==='boolean' && typeof selected.authorized==='boolean');
  const item=list[selected.index];
  return {item,version:item._stats?.modifiedTime,authorized:self || selected.authorized,word:selected.word};
}
export function verifyAnchor(ctx,entry,r) {
  check(activeGM(ctx.game) && Number.isFinite(ctx.game.time?.worldTime) && !anchors(entry.actor).length &&
    eligible(entry.actor,r.item) && r.version===r.item._stats?.modifiedTime);
}
export async function fixAnchor(ctx,cast,r,guard) {
  const {spell,exercise:{entry},turn}=cast, actor=entry.actor,level=spell.cost.level;
  const tier=level>=6?2:level>=4?1:0,seconds=[3600,86400,null][tier],load=[4000,8000,20000][tier];
  const now=ctx.game.time.worldTime, dc=spell.save.dc+5*tier;
  guard();
  verifyAnchor(ctx,entry,r);
  check(Number.isSafeInteger(dc) && dc>0);
  const m={item:r.item.id,cast:cast.id,dc,load,authorized:r.authorized,word:r.word,expiry:seconds?now+seconds:null};
  const [e]=await actor.createEmbeddedDocuments('ActiveEffect',[{name:'不动物件 · '+r.item.name,img:r.item.img,
    origin:spell.item.uuid,transfer:false,disabled:false,statuses:[],changes:r.authorized?[]:stopMovement(),
    duration:seconds?{seconds,startTime:now}:{},flags:{[ID]:{objectAnchor:m}}}]);
  guard();
  check(e && actor.effects.get(e.id)===e && e.parent===actor && marker(e)?.cast===cast.id);
  const rec={actor,item:r.item,gm:ctx.game.user,e,spell:spell.item,caster:turn.actor,revision:e._stats?.modifiedTime,
    snapshot:JSON.stringify(marker(e))};
  bindings.set(e,rec);
  gear.set(r.item,rec);
  running.add(rec);
  return ['固定物件 · '+load+' 磅承重 · '+(seconds?seconds/3600+' 小时':'直至解除'),
    r.authorized?'穿戴者可移动':'移动速度为零'];
}
function live(ctx,r) {
  return r && activeGM(ctx.game) && ctx.game.user===r.gm && r.actor.effects.get(r.e.id)===r.e &&
    !r.e.disabled && !r.e.isSuppressed && bindings.get(r.e)===r && gear.get(r.item)===r &&
    r.e._stats?.modifiedTime===r.revision && r.snapshot===JSON.stringify(marker(r.e));
}
function release(r) {
  if (!r) return;
  bindings.delete(r.e);
  if (gear.get(r.item)===r) gear.delete(r.item);
  running.delete(r);
}
async function update(r,data) {
  await r.e.update(data);
  check(r.actor.effects.get(r.e.id)===r.e);
  r.snapshot=JSON.stringify(marker(r.e));
  r.revision=r.e._stats?.modifiedTime;
}
export function installAnchors(env) {
  const refresh=async r=>{
    const ctx=env.getContext();
    if (r?.pending) {r.dirty=true;return;}
    if (!live(ctx,r)) return;
    const m=marker(r.e),now=ctx.game.time?.worldTime;
    if (!Number.isFinite(now)) return;
    r.pending=true;
    try {
      if (r.actor.items.get(r.item.id)!==r.item || !r.item.system.equipped || m.expiry!=null && now>=m.expiry) {
        await r.e.delete();
        release(r);
      } else if (m.resume && now>=m.resume) {
        await update(r,{changes:stopMovement(),['flags.'+ID+'.objectAnchor.resume']:0});
      }
    } catch {env.warn('未确认不动物件解除或生效，请 GM 核对');}
    finally {
      r.pending=false;
      if (r.dirty) {r.dirty=false;void refresh(r);}
    }
  };
  for (const hook of ['updateItem','deleteItem']) env.hooks.on(hook,item=>{void refresh(gear.get(item));});
  env.hooks.on('deleteActiveEffect',e=>{release(bindings.get(e));});
  env.hooks.on('updateWorldTime',()=>{for(const r of running) void refresh(r);});
}
export function anchorActions(ctx,turn) {
  const list=anchors(turn.actor);
  if (list.length!==1) return [];
  const [e]=list,m=marker(e),item=turn.actor.items.get(m.item);
  if (!item?.system.equipped || m.authorized || m.resume || ctx.game.user.isGM && !live(ctx,bindings.get(e))) return [];
  const common={item,anchor:e,target:'self'};
  const out=[{...common,key:'move-fixed-object',title:'移动固定物件',price:'action',
    detail:'力量检定成功后 GM 可选择同层 10 尺内落点',disabled:turn.action?'已使用动作':''}];
  if (m.word) out.push({...common,key:'fixed-object-word',title:'说出不动物件口令',price:'free',detail:'GM 确认后压制 1 分钟'});
  return out;
}
export function planAnchor(ctx,turn,action,target) {
  const e=action.anchor,m=marker(e),r=bindings.get(e),word=action.key==='fixed-object-word',actor=turn.actor;
  return {action,target,patch:word?{}:{action:'other'},async run(env,guard) {
    const verify=()=>{
      guard();
      check(live(ctx,r) && !r.pending && r.actor===actor && r.item.system.equipped && actor.items.get(r.item.id)===r.item &&
        (m.expiry==null || m.expiry>ctx.game.time.worldTime) && !m.resume && !m.authorized);
    };
    verify();
    const effects=[],rolls=[];
    if (word) {
      const ok=!ctx.offlineCombat && await dialogs()?.confirm?.({window:{title:'不动物件 · 核对口令'},
        content:'<p>穿戴者能说话且已在物件旁说出正确口令？</p>',defaultYes:false,rejectClose:false});
      verify();
      if (ok===true) {
        await update(r,{changes:[],['flags.'+ID+'.objectAnchor.resume']:ctx.game.time.worldTime+60});
        effects.push('不动物件压制 1 分钟');
      } else effects.push('未确认口令，未压制');
    } else {
      const roll=await rollCheck(ctx,actor,{ability:'str',target:m.dc,source:turn.source,check:verify});
      rolls.push(roll);
      verify();
      if (roll.total<m.dc) effects.push('力量检定失败');
      else {
        let dest;
        try {
          const p=await selectWarp(ctx,env,turn,{actor,token:target},10,action.title,{distance:10,follow:true});
          dest=planAttraction(ctx,target,spellBody(target,turn.scene.grid),p.point,new Set(),env.gravity.canStay(target));
          if (!dest || !samePosition(dest,p.dest)) dest=null;
        } catch {env.warn('力量检定已成功，落点未确认，请 GM 核对 10 尺位移');}
        verify();
        const moved=dest && await moveBody(env,target,[dest],verify);
        if (moved) env.gravity.queue(target);
        effects.push(moved?'已移动，物件在新位置固定':'力量检定成功，未移动');
      }
    }
    return {rolls,hits:[{token:target,row:{effects}}]};
  }};
}
