import { ammoRule } from './abilities/equipment.js';
import { ATTACK_MODULE as ID, attackBlock, attackIntent, attackNotes, attackTurn, bodyStamp, feetText,
  collisionTest, opposing, poseStamp, prepareAttack, turnWeapons, weaponChoices } from './basic-attack.js';
import { ammunitionFor, arrowChoices } from './combat-ammunition.js';
import { attackCover, attackRange } from './basic-attack-rules.js';
import { loadoutStamp, offhandBlock, readLoadout } from './combat-loadout.js';
import { correctResources, equipGroup, gearButtons } from './combat-loadout-ui.js';
import { planApproach } from './combat-path.js';
import { activeGM, tokenResources } from './combat-resources.js';
import { drawApproach, drawThreats } from './combat-route-ui.js';
import { readTokenMovementBudget } from './movement-budget.js';
import { installClassControls } from './class-ui.js';
import { installAdvice } from './combat-advice-ui.js';
import { installPilot } from './combat-pilot-ui.js';
import { combatFeedback } from './combat-feedback.js';
import { installSpellAim } from './spell-ui.js';

const stale = () => { throw Error('人物、目标或攻击条件已变化，请重新瞄准'); };
const stamp = p => JSON.stringify([p.intent,p.reason,p.formula,p.cover,p.chance,p.conditions?.mode,p.conditions?.criticalOnHit,
  p.route?.points.map(q=>[q.x,q.y,q.elevation,q.action]),p.route?.budget.cost,p.route?.budget.remaining,
  p.route?.risks.map(r=>[r.threat.token.id,r.i,r.t])]);
const display = n => Number(n.toFixed(2));

function estimate(plan) {
  if (plan.reason) return plan.reason;
  const p = plan.chance;
  if (p == null || plan.privacy === 'strict') return '可攻击';
  if (plan.privacy === 'band') return p >= .7 ? '命中率高' : p >= .4 ? '命中率中' : '命中率低';
  if (p > .999) return '>99.9%';
  if (p < .001) return '<0.1%';
  return Number((p * 100).toFixed(1)) + '%';
}

function distanceText(plan) {
  const r = plan.range;
  if (!r) return '';
  const type = r.ranged ? r.far && !r.outside ? '远距' : '远程' : '近战';
  const limit = r.ranged && r.max !== r.normal ? feetText(r.normal) + ' / ' + feetText(r.max) : feetText(r.max);
  return type + ' ' + feetText(r.distance) + ' · ' + (r.ranged ? '射程 ' : '触及 ') + limit;
}

// Preview only range and line of attack. Equipping may activate effects,
// so never advertise a hit percentage for the weapon still in the backpack.
function alternative(plan) {
  const {ctx,turn,target,weapon,range}=plan;
  if (!weapon || weapon.offhand || weapon.natural || !range || !(plan.approach || range.ranged && range.distance<=5)) return;
  const loadout=readLoadout(turn.actor), group=range.ranged?'melee':'ranged';
  const pair=loadout.slots[group], other=pair.main;
  if (!other || other.manual || loadout.conflict || loadout.data.active===group || attackBlock(ctx,turn,other)) return;
  if ((pair.off?.shield && pair.off.key || '')!==(loadout.off?.shield && loadout.off.key || '')) return;
  try {
    const alternate=attackRange(other,turn.source,target,turn.scene);
    if (!alternate.outside && attackCover(alternate,turn.scene.grid,collisionTest(ctx))!==Infinity)
      return { group, name:other.item.name, gear:plan.gear, key:plan.selected.key, target:plan.intent.target, turn:turn.stamp };
  } catch { /* Keep the selected attack if the other range is unsupported. */ }
}

export function installAttackControls(view, Vector3, queueHover) {
  if (!view.getContext?.()?.attacks) return;
  const doc = view.root.ownerDocument;
  function node(tag, className, text) {
    const el = doc.createElement(tag);
    el.className = className;
    if (text) el.textContent = text;
    return el;
  }
  const strip = node('div','fvtt3d-attack-strip'), select = node('select',''), count = node('span','fvtt3d-resources');
  select.setAttribute('aria-label', '当前普攻武器，选择后左键攻击敌人');
  select.title = '左键攻击敌人 · Alt＋左键只选择';
  const gear=gearButtons(node,pickHand);
  const edit=node('button','', '配置'), disengage=node('button','', '撤离'), adjust=node('button','', '校正');
  for (const b of [edit,disengage,adjust]) b.type='button';
  edit.title='准备近战、远程主副手和盾牌';
  disengage.title='消耗本回合动作，移动时避开普通借机攻击';
  adjust.title='GM 校正动作、攻击次数和反应，或解除未确认的结算';
  strip.append(gear.slots,select,edit,count,disengage,adjust);
  strip.hidden=true;
  view.actionNote.before(strip);

  const card=node('aside','fvtt3d-attack-preview'), title=node('span',''), odds=node('strong','');
  const range=node('span',''), cost=node('span','fvtt3d-attack-cost'), reason=node('span',''), help=node('small','');
  card.append(title,odds,range,cost,reason,help);
  card.hidden=true;
  view.stage.append(card);
  const point = new Vector3(), preferred = new Map();
  let disposed = false, focused, signature, lastTap = -Infinity, sending = false;
  let shown, pressed, search, operation, routeKey, started, drewRoute=false;
  const spells=installSpellAim(view,{node,current:()=>current(true),sync,clear,beforeOpen:()=>{pilot.cancel();classes.close();advice.close();}});
  const classes=installClassControls(view,{node,strip,current,command,clear,sync,beforeOpen:()=>{pilot.cancel();advice.close();}});
  const advice=installAdvice(view,{node,strip,current,clear,adopt:(...args)=>pilot.adopt(...args),focusTarget:turn=>pilot.focusTarget(turn),
    beforeOpen:()=>{pilot.cancel();classes.close();}});
  const pilot=installPilot(view,{node,strip,current,sync,options:advice.options,manualBusy:()=>sending,
    beforeRun:()=>{clear();advice.close();classes.close();}});
  const feedback=combatFeedback(view,Vector3);
  function clear() {
    advice.clearPath();
    search?.abort(); search=null;
    routeKey=null;
    focused=shown=null; card.hidden=true;
    delete gear.slots.dataset.suggested;
    if (drewRoute) { view.movementHud?.clearDragPreview(); view.setPreviewMovementCost?.(0); drewRoute=false; }
    view.movementHud?.setThreats?.();
  }
  const inactive = () => disposed || view.watchKey || view.closed || view.parked || view.failed || view.windowControls?.collapsed
    || view.templatePlacement || view.moveMode || view.targetMode || view.snapshot?.targetSelectorActive;
  function current(spellOnly=false) {
    const ctx=view.getContext(), selected=view.selectedToken?.();
    if (!selected?.controlled || !selected.owner || !ctx.attacks || !ctx.canvas.ready || !ctx.game.socket?.connected
      || view.snapshot?.vision?.ready !== true || view.snapshot.vision.withdrawing
      || !spellOnly && !['auto','confirm'].includes(ctx.game.settings.get(ID,'basicAttacks'))) return;
    const source=ctx.canvas.tokens.get(selected.id), controlled=ctx.canvas.tokens.controlled, actor=source?.document.actor;
    if (!actor || controlled?.length!==1 || controlled[0]!==source
      || !ctx.game.user.isGM && !actor.testUserPermission?.(ctx.game.user,'OWNER')) return;
    const active = attackTurn(ctx,ctx.game.user,{spellOnly});
    const turn=selected.active && source===active?.source ? active : null;
    const correcting=!turn && !spellOnly && activeGM(ctx.game) ? tokenResources(ctx,source) : null;
    if (ctx.game.combat?.started && !turn && !correcting && !spellOnly) return;
    return {ctx,turn,correcting,actor,selected,key:selected.key};
  }
  function refresh() {
    const state=!inactive() && current();
    if (!state) {
      strip.hidden=true; clear(); classes.refresh(null,true);
      spells.refresh();
      advice.refresh(null,true);pilot.refresh(null);return;
    }
    const {ctx,turn,correcting,actor,key,selected}=state, gm=activeGM(ctx.game);
    const loadout=readLoadout(actor), choices=arrowChoices(turn,turnWeapons(turn,loadout.attacks));
    const r=turn ?? correcting;
    strip.hidden=false;
    const locked=sending || view.busy || view.endingTurn || ctx.attacks.busy || !!r?.record?.pending || !!r?.reactionPending || !!correcting;
    spells.refresh();
    classes.refresh(state,locked);
    advice.refresh(state,locked);
    pilot.refresh(state);
    const sequence=turn?.record?.sequence;
    const list=JSON.stringify([key,!!turn,sequence,loadout.data,loadout.conflict,...choices.map(w=>[w.key,w.label])]);
    if (signature!==list) {
      signature=list;
      const first=node('option','',loadout.conflict?'请整理装备':choices.length?'仅选择棋子':'没有可用普攻');
      first.value=''; select.replaceChildren(first);
      for (const w of choices) {
        const option=node('option','',w.label);
        option.value=w.key; select.append(option);
        if (w.arrow) option.disabled=!w.arrow.system.quantity;
      }
      const primary=choices.filter(w=>!w.offhand && !w.hew && !w.arrow && !w.haste);
      select.value=sequence?.[0] ?? preferred.get(key) ?? (!ctx.game.user.isGM && primary.length===1 ? primary[0].key : '');
      if (!select.value) select.value='';
      preferred.set(key,select.value);
    }
    if (turn?.bonus && choices.some(w=>w.offhand && w.key===select.value)) {
      select.value=loadout.main?.key ?? '';
      preferred.set(key,select.value);
    }
    select.disabled=locked || !choices.length;
    select.hidden=!turn;
    gear.slots.hidden=edit.hidden=!!correcting;
    gear.update(loadout,select.value,locked);
    edit.textContent=loadout.conflict?'整理装备':'配置';
    edit.disabled=locked;
    adjust.hidden=!gm || !r;
    adjust.disabled=sending || view.busy || view.endingTurn || ctx.attacks.busy;
    disengage.hidden=!turn;
    disengage.disabled=locked || !!r?.action && !turn?.haste || r?.action==='disengage' ||
      !!r?.record?.techniques?.includes('disengage') || !!(turn && attackBlock(ctx,turn));
    disengage.title='消耗'+(turn?.haste?'加速':'本回合')+'动作，移动时避开普通借机攻击';
    count.hidden=!r;
    if (r) {
      const left=r.action && r.action!=='attack' ? 0 : Math.max(0,r.limit-r.used);
      const budget=readTokenMovementBudget(ctx,r.source.document,{movementMode:selected.airborne?'fly':'ground'});
      const label=r.commanded?'命令术 · 本回合禁止行动与移动':r.choice?'塔莎心灵鞭 · '+({open:'移动、动作、附赠三选一',action:'已选动作',bonus:'已选附赠',move:'已选移动'})[r.choice]:
        r.action==='disengage'?'已撤离':r.action?'动作已用':'动作';
      count.textContent=sending || ctx.attacks.busy ? '处理中…' : r.record?.pending || r.reactionPending ? '待 GM 核对'
        : [r.lethargic?'加速结束 · 虚弱':label, '攻击 '+left+'/'+r.limit, sequence?.length && '连击剩余 '+sequence.length,
          r.haste?'加速动作':r.record?.hasted?'加速已用':'',
          r.bonus?r.record?.bonus?'附赠已用':'附赠受限':choices.some(w=>w.hew)?'附赠 · 可选乘胜追击':'附赠',r.reactionBlocked?'反应受阻':r.reacted?'反应已用':'反应',
          r.record?.stopped?'已截停':budget?'移动 '+display(budget.remaining)+'/'+display(budget.speed)+' '+budget.units:''].filter(Boolean).join(' · ');
    }
    strip.dataset.armed=String(!!select.value && !!turn);
  }
  let lastRefreshFailure;
  function sync() {
    // A door, equipped effect or remaining action can change while the
    // renderer keeps the same snapshot object. Refresh the attack estimate.
    if (shown) shown.snapshot=null;
    try { refresh(); lastRefreshFailure=null; }
    catch (error) {
      strip.hidden=true; clear(); advice.close();
      const gm=activeGM(view.getContext().game);
      const reason=gm?'刷新战斗操作 · '+(error?.message??'未知异常'):undefined;
      if (gm && lastRefreshFailure!==reason) console.warn('[3DFVTT] 刷新战斗操作',error);
      lastRefreshFailure=reason;
      pilot.interrupt(reason);
    }
  }
  function arm(key) {
    const state=current();
    if (state) preferred.set(state.key,key);
    select.value=key; clear(); sync(); queueHover(); view.stage.focus();
  }
  async function command(run) {
    const state=current();
    if (sending || !state || state.ctx.attacks.busy || view.busy) return;
    pilot.cancel(); sending=true; clear(); sync();
    try {
      const message=await run(state);
      if (!disposed && message) view.actionNote.textContent=message;
    } catch (e) { if (!disposed) view.actionNote.textContent=e.message; }
    finally { sending=false; if (!disposed) { signature=null; sync(); queueHover(); view.stage.focus(); } }
  }
  async function configure(state,group,edit,hand='main') {
    const message=await equipGroup(state,group,current,edit);
    if (message) {
      const {main,attacks}=readLoadout(state.actor);
      const weapon=hand==='off' && attacks.find(w=>w.offhand) || main;
      preferred.set(state.key,weapon?.manual ? '' : weapon?.key ?? '');
    }
    return message;
  }
  function pickHand(group,hand) {
    const state=current();
    if (!state || sending || state.correcting) return;
    const loadout=readLoadout(state.actor);
    if (loadout.conflict || !loadout.slots[group][hand]) return command(s=>configure(s,group,true));
    if (loadout.data.active!==group) return command(s=>configure(s,group,false,hand));
    if (!state.turn) return command(s=>configure(s,group,true));
    const weapon=hand==='off' ? loadout.attacks.find(w=>w.offhand) : loadout.main;
    if (loadout.slots[group][hand]?.manual) { view.actionNote.textContent='这件武器的特殊活动请通过角色卡或 HUD 使用'; return; }
    if (!weapon) { view.actionNote.textContent=loadout.off?.shield?'盾牌已装备，AC 由角色卡计算':'这件副手不支持双持攻击'; return; }
    arm(select.value===weapon.key?'':weapon.key);
  }
  edit.onclick=()=>command(state=>configure(state,readLoadout(state.actor).data.active,true));
  select.onchange=()=>arm(select.value);
  adjust.onclick=()=>command(({ctx,turn,correcting})=>correctResources(turn??correcting,ctx.attacks));
  disengage.onclick=()=>command(async ({ctx,turn})=>{
    if (!turn || !await globalThis.foundry.applications.api.DialogV2.confirm({window:{title:'撤离'},
      content:'<p>消耗'+(turn.haste?'加速':'本回合')+'动作，避免本回合移动触发普通借机攻击？</p>',yes:{label:'撤离'},no:{label:'取消'}})) return;
    if (current()?.turn?.stamp!==turn.stamp) stale();
    return ctx.attacks.submit({kind:'disengage',turn:turn.stamp,previous:turn.previous?.id ?? ''});
  });

  function aim(key) {
    if (!key || inactive() || view.endingTurn || strip.hidden || !select.value) return;
    const state=current();
    if (!state?.turn || preferred.get(state.key)!==select.value) return;
    const { ctx,turn,selected }=state;
    const projected=view.snapshot.tokens.find(t=>t.key===key);
    const target=projected && ctx.canvas.tokens.get(projected.id);
    if (!target || !opposing(turn.source,target)) return;
    const weapon=arrowChoices(turn,turnWeapons(turn)).find(w=>w.key===select.value);
    if (!weapon) return {reason:'武器已改变，请重新选择'};
    const blocked=ctx.attacks.busy?'上一项战斗操作正在结算':attackBlock(ctx,turn,weapon);
    if (blocked) return {reason:blocked};
    const plan=prepareAttack(ctx,turn,weapon,target,{power:classes.power(turn),rider:classes.rider(turn),
      visible:weapon.arrow?new Set(view.snapshot.tokens.map(t=>t.id)):null});
    const approach=!plan.range.ranged && (plan.range.outside || plan.blockedPath);
    return { ...plan,approach,label:weapon.label,intent:attackIntent(turn,weapon,target,plan),
      ctx,turn,weapon,target,selected,gear:loadoutStamp(turn.actor),revision:ctx.geometryCache?.routeRevision };
  }
  function validate(plan) {
    const state=current(), {turn,target,weapon}=plan;
    if (!state?.turn || inactive() || view.endingTurn || state.turn.stamp!==turn.stamp
      || state.turn.actor!==turn.actor || state.turn.used!==turn.used || state.turn.action!==turn.action
      || state.turn.bonus!==turn.bonus || attackBlock(state.ctx,state.turn,weapon)
      || state.ctx.canvas.tokens.get(target.id)!==target || bodyStamp(target)!==plan.intent.target
      || !view.snapshot.tokens.some(t=>t.id===target.id) || target.document.hidden || target.document.isSecret
      || !state.ctx.game.user.isGM && (!target.isVisible || !target.visible)
      || select.value!==weapon.key || loadoutStamp(turn.actor)!==plan.gear
      || plan.ctx.geometryCache?.invalid || state.ctx.geometryCache?.routeRevision!==plan.revision) stale();
  }
  async function approach(plan,signal) {
    const check=()=>{signal.throwIfAborted(); validate(plan);};
    const hit=await planApproach(plan.ctx,plan.turn,plan.weapon,plan.target,{signal,check,
      flying:plan.selected.airborne===true});
    return { ...plan,reason:undefined,...hit };
  }
  function paint(token,plan,pending=false) {
    focused=token;
    const swap=!pending && alternative(plan);
    shown={key:token.key,snapshot:view.snapshot,stamp:stamp(plan),pending,swap};
    if (swap) gear.slots.dataset.suggested=swap.group;
    else delete gear.slots.dataset.suggested;
    title.textContent=[token.publicName,plan.label??'普通攻击'].filter(Boolean).join(' · ');
    odds.textContent=pending?'正在寻找站位…':(plan.privacy==='exact' && plan.chance!=null && !plan.reason?'预计命中 ':'')+estimate(plan);
    range.textContent=(plan.route?'到位后 · ':'')+distanceText(plan);
    const notes=attackNotes(plan);
    if (plan.ammo?.item) notes.push('弹药余 '+plan.ammo.quantity+' · 出手扣 1');
    const extra=ammoRule(plan.ammo?.kind)?.damage;
    if (extra) notes.push('命中追加 '+extra.dice+' '+extra.label);
    if (plan.fragments?.length) notes.push('命中后分射半伤 · '+plan.fragments.map(e=>
      view.snapshot.tokens.find(t=>t.id===e.target.id)?.publicName||'敌方').join('、')+' · 可用 T 指定');
    if (plan.range?.extension) notes.unshift('射程 +'+feetText(plan.range.extension));
    if (plan.range?.ranged && plan.range.outside) notes.push('还差 '+feetText(plan.range.distance-plan.range.max)+' · 不会自动移动');
    reason.textContent=notes.join(' · ');
    cost.textContent='';
    cost.dataset.danger='false';
    const route=plan.route;
    if (route) {
      const b=route.budget, risk=route.risks.length;
      cost.textContent=(route.full?'移动 ':'预计移动 ')+display(b.cost)+' '+b.units+' · 余 '+display(b.remainingAfter)
        +(risk?' · 可能触发借机攻击 ×'+risk:'')+(route.bounded?' · 有限搜索':'');
      cost.dataset.danger=String(!!risk);
      drawApproach(view,plan.selected,route); drewRoute=true;
    }
    if (plan.selected && !pending) drawThreats(view,plan.selected,token,route);
    const chain=plan.weapon && !plan.weapon.arrow && !plan.weapon.offhand && !plan.turn.bonus && plan.ctx.game.settings.get(ID,'chainOffhand')
      && weaponChoices(plan.turn.actor).some(w=>w.offhand && w.partner.key===plan.weapon.key
        && !offhandBlock({...plan.turn,record:{qualifier:plan.weapon.item.id}},w,plan.ctx.game.settings.get('dnd5e','rulesVersion')));
    help.textContent=pending?'等待路线确认':route?.budget.clamped && route.budget.path.length?'Shift＋左键仅接近 · 不攻击'
      :plan.reason?'Alt＋左键选择':(plan.weapon?.hew?'乘胜追击 · 使用附赠动作':route?'左键接近并攻击':plan.weapon?.offhand?'左键副手 · 使用附赠动作':'左键攻击')
        +(chain?' · 自动副手':'')+' · Alt＋左键选择';
    if (swap) help.textContent+=' · V 换用'+swap.name;
    card.dataset.kind=plan.reason || pending?'blocked':plan.conditions.mode>0?'good':plan.conditions.mode<0?'bad':'normal';
  }
  function hover(token) {
    if (sending || view.busy) { clear(); return false; }
    if (token?.key && focused?.key===token.key && shown?.snapshot===view.snapshot && !inactive()) return true;
    let plan;
    try { plan=aim(token?.key); } catch(e) { plan={reason:e.message}; }
    // A stream of unrelated scene refreshes must not starve a sliced
    // search. Only keep previews for the same visible positions and budget.
    // Clicking always computes a fresh route, even on a cache hit.
    let key;
    if (plan?.approach && plan.ctx.canvas.scene.tokenVision===false) {
      const b=readTokenMovementBudget(plan.ctx,plan.turn.source.document,{movementMode:plan.selected.airborne?'fly':'ground'});
      key=JSON.stringify([stamp(plan),plan.gear,plan.revision,b?.speed,b?.usedCost,plan.selected.airborne,
        plan.ctx.game.settings.get(ID,'chainOffhand'),view.snapshot.tokens.map(t=>[t.key,t.position,t.width,t.depth])]);
      if (plan.revision!=null && shown && key===routeKey && performance.now()-started<(shown.pending?1800:350)) {
        shown.snapshot=view.snapshot;
        focused=token;
        return true;
      }
    }
    clear();
    if (!plan) return false;
    routeKey=key; started=performance.now();
    paint(token,plan,plan.approach);
    if (plan.approach) {
      const task=search=new AbortController();
      void approach(plan,task.signal).then(result=>{
        if (!task.signal.aborted) paint(token,result);
      }).catch(e=>{
        if (!task.signal.aborted) paint(token,{...plan,reason:e.message});
      });
    }
    return true;
  }

  // Only project the already-computed label in the render loop.
  function project(width, height) {
    feedback.project(width,height);
    if (!focused) return;
    const item = view.meshes.get(focused.key);
    if (inactive() || !item?.group.visible || view.tokenHover?.tokenKey !== focused.key
      || view.snapshot.vision?.ready !== true || view.snapshot.vision?.withdrawing) return clear();
    point.copy(item.group.position);
    point.y += focused.model?.height ?? 1.6;
    point.project(view.camera);
    if (point.z < -1 || point.z > 1 || Math.abs(point.x) > 1 || Math.abs(point.y) > 1) { card.hidden = true; return; }
    const x = Math.max(0, Math.round((1 + point.x) * width * .5));
    const y = Math.max(0, Math.round((1 - point.y) * height * .5));
    const margin = Math.min(width / 2, 140);
    card.style.left = Math.max(margin, Math.min(x, width - margin)) + 'px';
    card.style.top = y + 'px';
    card.classList.toggle('below', y < 170 && y < height / 2);
    card.hidden = false;
  }

  async function submit(key,plan,before,moveOnly) {
    pilot.cancel(); sending=true;
    const task=operation=new AbortController(), scene=view.key;
    const note=text=>{ if (!disposed && view.key===scene) view.actionNote.textContent=text; };
    let locked=false;
    try {
      clear();
      note('正在确认攻击位置…');
      await view.actions.settleMovement(plan.turn.source.document);
      const start=aim(key);
      if (!start?.intent || stamp(start)!==stamp(plan) || before?.pending && before.stamp!==stamp(start)) stale();
      locked=view.busy=true;
      sync();
      const hit=start.approach ? await approach(start,task.signal) : start;
      if (before && !before.pending && before.stamp!==stamp(hit)) stale();
      if (hit.reason && !(moveOnly && hit.route?.budget.path.length)) throw Error(hit.reason);
      if (hit.route) {
        const {points,budget,movementMode}=hit.route;
        const path=moveOnly && budget.clamped ? [...budget.path.slice(0,-1),{...budget.path.at(-1),...budget.nativeEnd}] : points;
        const check=()=>{ task.signal.throwIfAborted(); validate(hit); };
        await view.actions.approach({sceneKey:scene,tokenId:hit.turn.source.id,points:path,movementMode,check,onStatus:note});
        check();
        if (moveOnly) { note('已按剩余移动力接近，未使用攻击'); return; }
      }
      task.signal.throwIfAborted();
      const live=aim(key);
      if (!live?.intent || live.reason || live.approach) throw Error(live?.reason || '没有抵达攻击位置，未出手');
      if (hit.route) {
        if (live.intent.target!==hit.intent.target || live.weapon.key!==hit.weapon.key || live.terrain!==hit.terrain
          || live.conditions.mode!==hit.conditions.mode || live.formula!==hit.formula || live.ac!==hit.ac) stale();
      } else if (stamp(live)!==stamp(hit)) stale();
      note('正在结算攻击与反应…');
      const targetPose=poseStamp(live.target);
      const clearTargets=live.ctx.targetPolicy?.trackTargets?.([live.target,...(live.fragments??[]).map(e=>e.target)]);
      const result=await live.ctx.attacks.submit(classes.next(live));
      clearTargets?.();
      note(result);
      if (live.weapon.arrow) {
        const main=live.weapon.key.split('/ammo/')[0];
        preferred.set(live.selected.key,main);
        if (current()?.key===live.selected.key) select.value=main;
        return true;
      }
      if (!live.weapon.offhand && !live.weapon.hew && !live.turn.record?.sequence?.length && !task.signal.aborted && !inactive() && live.ctx.game.settings.get(ID,'chainOffhand')) {
        const state=current(), turn=state?.turn;
        if (!turn || turn.record?.hew || turn.stamp!==live.turn.stamp || turn.actor!==live.turn.actor || turn.used!==live.turn.used+1
          || poseStamp(live.target)!==targetPose || state.ctx.canvas.tokens.get(live.target.id)!==live.target
          || live.gear!==loadoutStamp(turn.actor) || bodyStamp(turn.source)!==live.intent.actor
          || live.ctx.geometryCache?.invalid || state.ctx.geometryCache?.routeRevision!==live.revision
          || !view.snapshot.tokens.some(t=>t.id===live.target.id)) return true;
        const off=weaponChoices(turn.actor).find(w=>w.offhand && w.partner.key===live.weapon.key);
        if (!off || attackBlock(state.ctx,turn,off)) return true;
        const next=prepareAttack(state.ctx,turn,off,live.target);
        if (next.reason || next.privacy!=='strict' && live.target.document.actor?.system.attributes.hp?.value <= 0) return true;
        try { note(result+' · 副手 '+await state.ctx.attacks.submit({...attackIntent(turn,off,live.target,next),chain:true})); }
        catch (e) { note(result+' · 副手未确认，'+e.message); }
      }
      return true;
    } catch(e) { note(task.signal.aborted?'已取消后续攻击，已发生的移动和结算保留':e.message); return false; }
    finally {
      operation=null; sending=false;
      if (locked) view.busy=false;
      if (!disposed) { sync(); queueHover(); }
    }
  }
  // A trusted HUD/sheet click may request the very same action as a board
  // click. Never issue an Activity.use as well, or pay on an ambiguous grip.
  function useWeapon(activity,doc,usage={}) {
    if (activity?.type!=='attack' || !['weapon','feat'].includes(activity.item?.type) ||
        !['mwak','rwak'].includes(activity.actionType) || disposed || view.parked || view.closed ||
        view.failed || view.windowControls?.collapsed || view.windowControls?.suspended || view.watchKey) return;
    const state=current(),turn=state?.turn;
    if (!turn || turn.source.document!==doc || activity.actor!==turn.actor ||
        turn.actor.items.get(activity.item.id)?.system.activities?.get(activity.id)!==activity) return;
    const {ctx}=state, system=activity.item.system;
    if (ctx.game.settings.get(ID,'nativeCombatRolls')===false || ctx.game.settings.get('core','rollMode')==='selfroll' ||
        system.masteryOptions?.length || usage.mastery ||
        usage.attackMode!=null && (typeof usage.attackMode!=='string' || usage.attackMode.startsWith('thrown'))) return;
    const modes=arrowChoices(turn,turnWeapons(turn)).filter(w=>w.activity===activity && !w.manual && !w.hew && !w.haste &&
      (!w.arrow || w.arrow.id===usage.ammunition || usage.ammunition==null && select.value===w.key) &&
      (!usage.attackMode || w.attackMode===usage.attackMode));
    const w=modes.find(w=>w.arrow && w.arrow.id===usage.ammunition) ??
      (modes.length===1?modes[0]:modes.find(w=>w.key===select.value));
    if (!w) return;
    const ammo=ammunitionFor(ctx.game,turn,w);
    if (ammo?.manual || usage.ammunition && usage.ammunition!==ammo?.item?.id) return;
    const stop=reason=>{view.actionNote.textContent=reason;return Promise.resolve(false);};
    if (inactive() || sending || view.busy || view.endingTurn || ctx.attacks.busy)
      return stop('请先完成当前战斗操作');
    const blocked=attackBlock(ctx,turn,w);
    if (blocked) return stop(blocked);
    pilot.cancel();arm(w.key);
    const targets=[...ctx.game.user.targets??[]];
    const t=targets.length===1 && targets[0];
    const key=t && ctx.canvas.tokens.get(t.id)===t && view.snapshot.tokens.find(p=>p.id===t.id)?.key;
    if (!key || !opposing(turn.source,t)) return stop('已选用'+w.item.name+'，请在三维棋盘上单击一个敌人');
    try {
      const plan=aim(key);
      if (!plan?.intent || plan.reason || plan.approach)
        return stop(plan?.approach?'需要接近，请在棋盘上确认移动路线':plan?.reason??'请重新选择目标');
      return submit(key,plan);
    } catch (e) {return stop(e.message);}
  }
  function tap(key,event) {
    const before=pressed; pressed=null;
    if (event.altKey || event.ctrlKey || event.metaKey) return false;
    if (sending || view.busy) return true;
    let plan;
    try { plan=aim(key); }
    catch(e) { view.actionNote.textContent=e.message; return true; }
    if (!plan || event.shiftKey && !plan.approach) return false;
    if (plan.reason && !plan.approach) { view.actionNote.textContent=plan.reason; return true; }
    if (before && before.key!==key) { view.actionNote.textContent='目标已变化，请重新瞄准'; return true; }
    const now=performance.now();
    if (now-lastTap>350) { lastTap=now; void submit(key,plan,before,event.shiftKey); }
    return true;
  }
  return {sync,clear,hover,tap,project,feedback,useWeapon,aimSpell:spells.route,canAimSpell:spells.canAim,get previewing(){return !!shown;},press(){pressed=shown;},
    swap() {
      const swap=shown?.swap, state=current();
      if (!swap || !state?.turn || sending || inactive() || view.busy || view.endingTurn || card.hidden
        || state.ctx.game.paused || state.ctx.attacks.busy || state.turn.record?.pending || state.turn.reactionPending) return false;
      const target=state.ctx.canvas.tokens.get(focused.id);
      if (swap.key!==state.key || state.turn.stamp!==swap.turn || !target || bodyStamp(target)!==swap.target
        || swap.gear!==loadoutStamp(state.actor) || !target.visible || !target.isVisible) return false;
      void command(s=>configure(s,swap.group,false));
      return true;
    },
    autoReaction:pilot.autoReaction, pausePilot:pilot.interrupt,
    cancel(){ if (!operation) return pilot.cancel() || advice.cancel(); operation.abort(); return true; },
    dispose(){ disposed=true; operation?.abort(); pilot.dispose(); spells.dispose(); classes.dispose(); advice.dispose(); feedback.dispose(); clear(); strip.remove(); card.remove(); preferred.clear(); }};
}
