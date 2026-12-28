import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { enabledOnTurn, keyOf, trait, traitsOf } from './class-features.js';
import { finishSmite, smiteProof } from './class-smite-spells.js';
import { checkRecipient } from './class-actions.js';
import { poseStamp } from './basic-attack.js';
import { inspire } from './class-inspiration.js';
import { conditionSource, conditionOf, concentrationOf, effectsOf, removeConditions } from './spell-effects.js';
import { magicalSleep } from './spell-sleep.js';
import { rollCheck, testLabel } from './combat-tests.js';
import { feet, unseen } from './basic-attack-rules.js';
import { pointDistance } from './continuous-range.js';
import { canSeeToken } from './combat-reach.js';
import { areaPoint } from './template-volume.js';
import { planeOf,wallShape } from './spell-barriers.js';
import { zoneShots,shotChoice,planShot } from './abilities/zone-shots.js';
import { fling,captureMove,carryZone } from './abilities/capturing-zones.js';
import { readSpell } from './spell-activity.js';
import { collisionPoint, spellBody, zonePoint } from './spell-volume.js';
import { contactFor, relation, spellTarget, targetingContext } from './spell-targets.js';
import { movingZoneEntry } from './spell-zones.js';
import { channelChoice,planChannel,controlChoice,planControl } from './abilities/turn-effects.js';
import { swimChoice,planSwim } from './abilities/whirlpool.js';
import { pillarUnder } from './abilities/pillar-support.js';
import { hasAcid,planWash } from './abilities/zone-afflictions.js';
import { ballPoint,visibleSpirit } from './abilities/mobile-zones.js';

import { mobileSpells as mobile } from './abilities/spells.js';

function mobileZone(ctx,turn,id,rule=mobile.get(id)) {
  const {combat,actor,source,scene}=turn;
  if (!rule || ctx.game.settings.get(ID,'spatialSpells')==='off') return;
  let found;
  for (const [cast,ref] of Object.entries(combat.flags?.[ID]?.areas??{})) {
    if (ref.source!==source.id || ref.actor!==actor.id || ref.scene!==scene.id ||
      !((rule.bonus?combat.round>=ref.round:combat.round>ref.round) && combat.round<ref.round+ref.rounds)) continue;
    const item=actor.items.get(ref.item),focus=actor.effects.get(ref.focus),tag=concentrationOf(focus);
    if (keyOf(item)!==id || item.type!=='spell' || tag?.cast!==cast || tag.combat!==combat.id ||
      focus.disabled || focus.isSuppressed || (item._stats?.modifiedTime??null)!==ref.revision) continue;
    const doc=scene.templates.get(ref.template), volume=doc?.flags?.[ID]?.volume;
    const origin=areaPoint(doc,scene.grid);
    if (!origin || volume.cast!==cast || volume.combat!==combat.id || typeof doc.update!=='function' ||
        ref.plane && ref.plane!==planeOf(doc)) continue;
    const activity=item.system.activities.get(ref.activity);
    try {
      const spell=readSpell(ctx,turn,activity,null,ref.level);
      if (spell.shape.wall) spell.shape=wallShape(spell,ref.span,scene.grid);
      if (!spell.concentration || spell.id!==id || rule.teleport && !spell.modern ||
        spell.modern && enabledOnTurn(turn,'surge') && ctx.game.settings.get('dnd5e','rulesVersion')==='modern' ||
        Object.keys(spell.shape).some(k=>volume.shape[k]!==spell.shape[k])) continue;
      if (found) return; // Multiple matching sources need an explicit picker.
      found={cast,doc,origin,spell,rule};
    } catch { /* Invalid or edited source. Never offer to move that template. */ }
  }
  return found;
}

function zoneDestination(ctx,turn,target,zone) {
  const {source,scene,combat}=turn, grid=scene.grid;
  if (!zone || (zone.rule.bonus?turn.bonus:turn.action) || combat.turns.length>512 || ctx.canvas.tokens.placeables.length>512)
    throw Error('持续区域已改变或对应动作已用');
  const {spell,origin,rule}=zone,body=spellBody(target,grid);
  if (rule.capture) return captureMove(ctx,turn,zone,target);
  if (rule.ram || rule.dust) return ballPoint(ctx,targetingContext(ctx,source,spell,origin),target);
  if (rule.rotate) {
    const dx=body.x-origin.x,dy=body.y-origin.y;
    const direction=(Math.atan2(dy,dx)*180/Math.PI+360)%360;
    if (!Math.hypot(dx,dy) || Math.abs(direction-origin.direction)<1e-6 ||
        !contactFor(targetingContext(ctx,source,spell,{...origin,direction}),body)?.hit)
      throw Error('请在水平风道范围内选择一个不同方向的目标');
    return {...origin,direction};
  }
  if (rule.near && pointDistance(spellBody(source,grid),origin,grid)*feet(grid.units)>rule.near+.0001)
    throw Error('施法者距离区域中心过远');
  const point={...origin,...zonePoint(spell.shape,{...body,direction:origin.direction},grid),elevation:body.elevation};
  const from=targetingContext(ctx,source,spell,origin), to=targetingContext(ctx,source,spell,point);
  if (rule.spirit && !visibleSpirit(ctx,from,target)) throw Error('治愈之魂需要施法者可见的目标位置');
  if (pointDistance(origin,point,grid)<.0001) throw Error('区域中心未移动');
  if (pointDistance(origin,point,grid)*feet(grid.units)>rule.limit+.0001 ||
    !rule.teleport && to.collision(collisionPoint(origin),collisionPoint(point)) || !rule.bonus && contactFor(from,body)?.hit ||
    !contactFor(to,body)?.hit) throw Error('目标已在区域内、路径受阻或超过 '+rule.limit+' 尺');
  if (rule.bonus) return point;
  const permitted=new Set(combat.turns.filter(c=>!c.hidden && !c.defeated && (!c.sceneId || c.sceneId===scene.id)).map(c=>c.tokenId));
  for (const t of ctx.canvas.tokens.placeables) {
    if (t.isPreview || t.document.parent!==scene || !t.document.actor) continue;
    const hit=spellTarget(to,t,spellBody(t,grid));
    if ((!hit || hit.reason) && !(!rule.teleport && spell.modern && movingZoneEntry(to,from,t))) continue;
    if (relation(source,t)!=='敌方' || !canSeeToken(t) || !permitted.has(t.id) ||
      ['pending','paused'].includes(t.document.movement?.state)) throw Error('区域可能波及其他人');
  }
  return point;
}

function moveZone(ctx,turn,target,id) {
  const zone=mobileZone(ctx,turn,id), {scene}=turn, grid=scene.grid;
  const point=zoneDestination(ctx,turn,target,zone), {origin,doc,rule}=zone;
  return {async run(env,guard) {
    guard();
    const live=mobileZone(ctx,turn,id);
    if (!live || live.cast!==zone.cast || live.doc!==doc || live.origin.direction!==origin.direction ||
      rule.rotate && zoneDestination(ctx,turn,target,live).direction!==point.direction ||
      pointDistance(origin,live.origin,grid)>.0001 ||
      pointDistance(point,zoneDestination(ctx,turn,target,live),grid)>.0001) throw Error('区域位置或施法来源已变化');
    // Translate the stored native anchor by the change in centre. A ray's
    // anchor differs from its cube centre by half the edge along its axis.
    const x=Math.round(doc.x+point.x-origin.x), y=Math.round(doc.y+point.y-origin.y);
    if (rule.capture) {
      const fresh=zoneDestination(ctx,turn,target,live);
      if (fresh.carried.length!==point.carried.length || fresh.carried.some(({token},i)=>point.carried[i].token!==token))
        throw Error('受困人物已变化');
      await carryZone(env,zone.cast,fresh,guard);
      guard();
    }
    await env.areas.move(zone.cast,doc,{x,y,elevation:point.elevation,...(rule.rotate?{direction:point.direction}:{})},rule.ram?target:null);
    guard();
    const after=areaPoint(doc,grid);
    if (scene.templates.get(doc.id)!==doc || !after || pointDistance(after,point,grid)>.0001 ||
        rule.rotate && after.direction!==point.direction)
      throw Error('未确认持续区域的新位置');
    return {rolls:[],hits:[{token:target,row:{effects:[rule.title]}}]};
  }};
}

// Never toggle a global condition. An action frees one creature from one
// confirmed cast, leaving other sources and other recipients untouched.
function group(ctx,turn,actor,wake) {
  const {combat}=turn;
  const active=effectsOf(actor).filter(e=>{
    const tag=conditionOf(e);
    if (wake && tag?.sleep) return magicalSleep(e,actor,combat,ctx.game.user.isGM);
    const gaze=wake && tag?.eyeSleep && e.statuses?.size===3 &&
      ['sleeping','unconscious','incapacitated'].every(k=>e.statuses.has(k));
    if (tag?.combat!==combat.id || !tag.cast || e.disabled || e.isSuppressed || e.transfer ||
      (!gaze && e.statuses?.size!==1) || e.changes?.length) return false;
    if (!wake && tag.escape==='bones-of-the-earth' && actor===turn.actor && e.statuses.has('restrained')) {
      const proof=conditionSource(e);
      return !ctx.game.user.isGM || proof?.actor===actor && proof.spell===tag.escape && proof.target===turn.source &&
        proof.cast===tag.cast && proof.dc===tag.dc && proof.item.uuid===e.origin && proof.version===e._stats?.modifiedTime &&
        proof.cast===pillarUnder(ctx,turn.source);
    }
    if (ctx.game.user.isGM) {
      const focus=ctx.canvas.tokens.get(tag.source)?.document.actor?.effects.get(tag.focus);
      const ref=concentrationOf(focus);
      if (!ref || ref.cast!==tag.cast || ref.combat!==combat.id || focus.disabled || focus.isSuppressed ||
        e.origin!==focus.uuid) return false;
    }
    if (wake) return tag.wake===true && (e.statuses.has('charmed') || e.statuses.has('incapacitated'));
    const ref=combat.flags?.[ID]?.areas?.[tag.cast];
    return ['web','entangle','black-tentacles','ravenous-void','wrath-of-nature','whirlwind'].includes(tag.escape) && e.statuses.has('restrained') &&
      ref?.scene===turn.scene.id && ref.source===tag.source && ref.focus===tag.focus &&
      Number.isInteger(tag.dc) && tag.dc>0 && typeof tag.modern==='boolean';
  });
  const info=conditionOf(active[0]);
  if (!info || active.some(e=>conditionOf(e).cast!==info.cast)) return;
  const effects=active.filter(e=>conditionOf(e).cast===info.cast);
  return {info,effects};
}

function smiteTarget(ctx,turn,target,key) {
  const status=key==='wrathful-smite'?'frightened':key==='ensnaring-strike'?'restrained':null;
  const list=traitsOf(target.document.actor).filter(e=>{
    const info=trait(e);
    return info.combat===turn.combat.id && info.target===target.id &&
      info.key===key && (!status || e.statuses?.has(status) && target.document.actor.statuses?.has(status)) &&
      (!ctx.game.user.isGM || smiteProof(ctx,target,e));
  });
  if (list.length===1) return list[0];
}

function boundIce(ctx,turn,target) {
  const actor=target?.document.actor;
  const list=effectsOf(actor).filter(e=>{
    const info=conditionOf(e);
    if (!info?.boundIce || info.combat!==turn.combat.id || e.disabled || e.isSuppressed || e.transfer) return false;
    if (!ctx.game.user.isGM) return true;
    const ref=conditionSource(e);
    return ref?.target===target && ref.actor===actor && ref.combat===turn.combat && ref.cast===info.cast &&
      ref.spell==='rimes-binding-ice' && e.origin===ref.item.uuid && ref.revision===ref.item._stats?.modifiedTime;
  });
  if (list.length===1) return list[0];
}

export function assistanceChoices(ctx,turn) {
  const {actor}=turn, list=[];
  for (const [id,rule] of zoneShots) {
    const zone=mobileZone(ctx,turn,id,rule);
    if (zone) list.push(shotChoice(turn,zone));
  }
  const swim=swimChoice(ctx,turn);
  if (swim) list.push(swim);
  const channel=channelChoice(ctx,turn);
  if (channel) list.push(channel);
  const control=controlChoice(turn);
  if (control) list.push(control);
  const used=turn.action?'主动作已用':'';
  if (hasAcid(ctx,turn.source)) list.push({key:'wash-acid',title:'洗去附酸',price:'action',target:'self',
    disabled:used,detail:'洗去身上的塔莎酸蚀酿，停止后续伤害'});
  if (smiteTarget(ctx,turn,turn.source,'wrathful-smite'))
    list.push({key:'end-wrath',title:'重拾斗志',price:'action',target:'self',disabled:used,
      detail:'进行感知检定，成功则结束激愤斩造成的恐慌'});
  if (smiteTarget(ctx,turn,turn.source,'searing-smite'))
    list.push({key:'end-burning',title:'扑灭火焰',price:'action',target:'self',disabled:used,
      detail:'扑灭自己身上炽焰斩的火焰'});
  if (boundIce(ctx,turn,turn.source))
    list.push({key:'break-ice',title:'破冰',price:'action',target:'self',disabled:used,detail:'打碎身上的束缚冰霜'});
  const allyAffected=key=>ctx.canvas.tokens?.placeables?.some(t=>t!==turn.source && t.visible && t.isVisible && !t.isPreview &&
    t.document?.parent===turn.scene && !t.document.hidden && !t.document.isSecret && t.document.disposition!==-2 &&
    t.document.disposition===turn.source.document.disposition && t.document.actor && !unseen(t.document.actor.statuses) &&
    (key==='ice'?boundIce(ctx,turn,t):key==='acid'?hasAcid(ctx,t):smiteTarget(ctx,turn,t,key)));
  if (allyAffected('acid')) list.push({key:'wash-ally-acid',title:'为同伴洗去附酸',price:'action',target:'ally',
    range:5,disabled:used,detail:'洗去 5 尺内同伴身上的塔莎酸蚀酿'});
  if (allyAffected('ice'))
    list.push({key:'break-ally-ice',title:'为同伴破冰',price:'action',target:'ally',range:5,disabled:used,
      detail:'打碎 5 尺内同伴身上的束缚冰霜'});
  if (allyAffected('searing-smite'))
    list.push({key:'end-ally-burning',title:'为同伴灭火',price:'action',target:'ally',range:5,disabled:used,
      detail:'扑灭 5 尺内同伴身上炽焰斩的火焰'});
  const disabled=used || (typeof actor.rollAbilityCheck==='function'?'':'未取得原生属性检定');
  if (smiteTarget(ctx,turn,turn.source,'ensnaring-strike'))
    list.push({key:'end-ensnare',title:'挣脱藤蔓',price:'action',target:'self',disabled,
      detail:'进行力量检定，成功则解除诱捕打击的束缚'});
  if (allyAffected('ensnaring-strike'))
    list.push({key:'end-ally-ensnare',title:'解救同伴',price:'action',target:'ally',range:5,disabled,
      detail:'进行力量检定，成功则解除 5 尺内同伴身上诱捕打击的束缚'});
  for (const [id,rule] of mobile) {
    const zone=mobileZone(ctx,turn,id);
    if (zone) list.push({key:'move-'+id,title:rule.title,price:rule.bonus?'bonus':'action',target:rule.spirit?'ally':'enemy',
      range:rule.ram || rule.dust || rule.spirit || rule.capture?rule.limit+(rule.capture?10:5)+pointDistance(spellBody(turn.source,turn.scene.grid),zone.origin,turn.scene.grid)*feet(turn.scene.grid.units):
        rule.rotate?rule.limit:rule.near?rule.near+rule.limit:zone.spell.shape.range*feet(turn.scene.grid.units),disabled:rule.bonus?(turn.bonus?'附赠动作已用':''):used,
      detail:rule.ram?'沿平地直线移动最多 30 尺，撞击目标并停下':rule.spirit?'移至 30 尺内的可见同伴处，移动本身不触发治疗':
        rule.dust?'移向 30 尺内可见敌人并停在其身边，目标回合末判定':
        rule.capture?'沿平地推进至多 30 尺，带动受困者并在接触敌人时停下':
        rule.rotate?'将风道转向 60 尺内的可见敌人，保留原专注':'以可见敌人为落点，最多 '+rule.limit+' 尺，保留原专注'+(rule.teleport?'，途中不造成伤害':'')});
  }
  const escape=group(ctx,turn,actor,false);
  if (escape) {
    const {escape:id,modern,dc}=escape.info;
    const athletics=modern || id==='wrath-of-nature';
    const ready=athletics ? actor.system.skills?.ath && typeof actor.rollSkill==='function' : typeof actor.rollAbilityCheck==='function';
    const choice=['black-tentacles','whirlwind','bones-of-the-earth'].includes(id);
    const name={web:'蛛网','wrath-of-nature':'根须','ravenous-void':'饕餮虚空','black-tentacles':'黑触手',whirlwind:'旋风','bones-of-the-earth':'石柱'};
    for (const dex of choice?[false,true]:[false]) list.push({
      key:dex?(id==='whirlwind'?'escape-whirlwind-dex':id==='bones-of-the-earth'?'escape-pillar-dex':'escape-tentacles-dex'):'escape-spell',
      title:'挣脱'+(name[id]??'纠缠')+(choice?' · '+(dex?'敏捷':'力量'):''),price:'action',target:'self',
      detail:(athletics?'力量（运动）':dex?'敏捷':'力量')+'检定 DC '+dc+' · 成功解除这一次束缚',
      disabled:used || (!ready?'未取得原生属性检定':'')});
  }
  // Do not inspect a concealed creature or expose its conditions in a menu.
  if (ctx.canvas.tokens?.placeables?.some(t=>t!==turn.source && t.visible && t.isVisible && !t.isPreview &&
    t.document?.parent===turn.scene && !t.document.hidden && !t.document.isSecret && t.document.disposition!==-2 &&
    t.document.disposition===turn.source.document.disposition && group(ctx,turn,t.document.actor,false)?.info.escape==='ravenous-void'))
    list.push({key:'escape-ally-void',title:'拉出虚空束缚',price:'action',target:'ally',range:5,
      detail:'力量检定解除 5 尺内队友所受的本次虚空束缚',disabled:used});
  if (ctx.canvas.tokens?.placeables?.some(t=>t!==turn.source && t.visible && t.isVisible && !t.isPreview &&
    t.document?.parent===turn.scene && !t.document.hidden && !t.document.isSecret && t.document.disposition!==-2 &&
    t.document.disposition===turn.source.document.disposition && group(ctx,turn,t.document.actor,true)))
    list.push({key:'shake-awake',title:'唤醒同伴',price:'action',target:'ally',range:5,
      detail:'摇醒触及内受睡眠术或催眠图纹影响的队友',disabled:used});
  return list;
}

export function planAssistance(ctx,turn,action,target,request,user) {
  if (action.key.startsWith('shoot-')) {
    const id=action.key.slice(6),rule=zoneShots.get(id);
    return planShot(ctx,turn,target,request,user,()=>rule && mobileZone(ctx,turn,id,rule));
  }
  if (action.key==='wash-acid' || action.key==='wash-ally-acid') return planWash(ctx,turn,target,action,request,user);
  if (action.key==='swim-away') return planSwim(ctx,turn,action,target);
  if (action.key==='maintain-control') return planControl(ctx,turn,target);
  if (action.key==='maintain-channel') return planChannel(ctx,turn,target,request);
  if (action.key==='break-ice' || action.key==='break-ally-ice') {
    const e=boundIce(ctx,turn,target);
    if (!e || (action.key==='break-ice')!==(target===turn.source)) throw Error('无法核对冰霜来源或受术者');
    return {async run(env,guard) {
      await removeConditions(target.document.actor,[e],()=>{
        guard();
        checkRecipient(ctx,turn,target,action,user);
        if (boundIce(ctx,turn,target)!==e || poseStamp(target)!==request.position || poseStamp(turn.source)!==request.actor)
          throw Error('冰霜或受术者已改变');
      });
      return {rolls:[],hits:[{token:target,row:{effects:['已破冰']}}]};
    }};
  }
  if (['end-wrath','end-burning','end-ally-burning','end-ensnare','end-ally-ensnare'].includes(action.key)) {
    const fear=action.key==='end-wrath', snare=action.key.endsWith('ensnare');
    const key=snare?'ensnaring-strike':fear?'wrathful-smite':'searing-smite', e=smiteTarget(ctx,turn,target,key);
    if (!e || (target===turn.source)===action.key.startsWith('end-ally-')) throw Error('受术者已改变');
    return {async run(env,guard) {
      const proof=smiteProof(ctx,target,e);
      const check=()=>{
        guard();
        checkRecipient(ctx,turn,target,action,user);
        if (!proof || smiteProof(ctx,target,e)!==proof || smiteTarget(ctx,turn,target,key)!==e ||
            poseStamp(target)!==request.position || poseStamp(turn.source)!==request.actor)
          throw Error('无法核对原始专注或受术者，请 GM 处理');
      };
      check();
      const rolls=[], row={};
      let success=true;
      if (fear || snare) {
        const {dc}=proof, roll=await rollCheck(ctx,turn.actor,{ability:snare?'str':'wis',target:dc,source:turn.source,check});
        check();
        const bonus=await inspire(ctx,turn.actor,roll.total,dc,check);
        rolls.push(roll,...(bonus?[bonus]:[]));
        const total=roll.total+(bonus?.total??0);
        success=total>=dc;
        row.notes=[(snare?'力量':'感知')+'检定'+testLabel(roll)+' '+total+' / DC '+dc];
      }
      check();
      if (success) await finishSmite(proof,guard);
      row.effects=[snare?(success?'藤蔓消失':'束缚持续'):!fear?'火焰熄灭':success?'激愤斩已结束':'恐慌持续'];
      return {rolls,hits:[{token:target,row}]};
    }};
  }
  if (action.key.startsWith('move-')) return moveZone(ctx,turn,target,action.key.slice(5));
  const wake=action.key==='shake-awake', actor=target.document.actor;
  const cast=group(ctx,turn,actor,wake);
  const dex=action.key==='escape-tentacles-dex' && cast?.info.escape==='black-tentacles' ||
    action.key==='escape-pillar-dex' && cast?.info.escape==='bones-of-the-earth' ||
    action.key==='escape-whirlwind-dex' && cast?.info.escape==='whirlwind';
  const rescue=action.key==='escape-ally-void' && cast?.info.escape==='ravenous-void';
  if (!cast || turn.action || (wake || rescue)===(turn.source===target) || !wake && !dex && !rescue && action.key!=='escape-spell')
    throw Error('请选择受该法术影响的有效目标');
  const {info,effects}=cast;
  const {dc,modern}=info;
  return {async run(env,guard) {
    const check=()=>{
      guard();
      const live=group(ctx,turn,actor,wake);
      if (!live || live.info.cast!==info.cast || live.info.dc!==dc || live.info.modern!==modern ||
        live.effects.length!==effects.length || live.effects.some(e=>!effects.includes(e)))
        throw Error('法术来源或状态已改变');
    };
    check();
    const rolls=[], row={effects:[]};
    let success=true;
    if (!wake) {
      const roller=turn.actor;
      const athletics=modern || info.escape==='wrath-of-nature';
      const roll=await rollCheck(ctx,roller,{ability:dex?'dex':'str',target:dc,source:turn.source,skill:athletics?'ath':undefined,check});
      check();
      const bonus=await inspire(ctx,roller,roll.total,dc,check);
      rolls.push(roll,...(bonus?[bonus]:[]));
      const total=roll.total+(bonus?.total??0);
      success=total>=dc;
      row.notes=[(athletics?'运动':dex?'敏捷':'力量')+testLabel(roll)+' '+total+' / DC '+dc];
    }
    if (success) {
      check();
      await removeConditions(actor,effects,check);
      guard();
      if (info.escape==='whirlwind') await fling(ctx,env,target,row,rolls,guard);
      if (info.escape==='bones-of-the-earth') row.effects.push('须立即离开柱顶或坠落，请 GM 核对落点');
    }
    row.effects.push(wake?(info.eyeSleep?'从摄心目光中醒来':info.sleep?'解除睡眠术':'解除催眠图纹'):success?'挣脱成功':'挣脱失败');
    return {rolls,hits:[{token:target,row}]};
  }};
}
