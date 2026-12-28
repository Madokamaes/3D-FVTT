import { weaveWard } from './class-abjuration.js';
import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { incapacitated } from './basic-attack-rules.js';
import { activeGM, recordFor, resourceUpdate, saveResources, silenced, spellLimit, spellPayment, tokenResources } from './combat-resources.js';
import { consumeSpell, reactionCost, reactionPayment } from './spell-activity.js';
import { formSpellBlock, keyOf, turningEffects } from './class-features.js';
import { reactionShape } from './spell-reaction-shape.js';
import { reactionPriority } from './combat-technique-advice.js';
import { canSeeToken } from './combat-reach.js';

const queryName = ID + '.reaction';
const fail = () => { throw Error('反应条件已经改变，请 GM 核对'); };
const canDecide = (turn, user) => user.active && !turn.reactionBlocked && !turningEffects(turn).length && (user.isGM ||
  user.viewedScene === turn.scene.id && turn.actor.testUserPermission?.(user,'OWNER') === true);
function controller(game, turn) {
  const owners = [...game.users.values()].filter(u => !u.isGM && canDecide(turn,u));
  return owners.find(u => u.character?.id === turn.actor.id) ?? owners[0] ?? game.users.activeGM;
}

const windowMs = 15000;
const now = game => Number.isFinite(game.time?.serverTime) ? game.time.serverTime : Date.now();
const prompts = {
  shield:['护盾术','AC +5，挡下本次命中，持续到自己下回合开始。'],
  absorb:['吸收元素','本次起获得对应抗性，下回合首次近战命中释放附伤。'],
  barbs:['银光锐语','让成功的敌人重掷 d20 并取低。可由 GM 指定另一生物获取优势。'],
  shunt:['时流刹转','敌人感知豁免失败会浪费触发攻击或法术，直至其下次回合开始暂离。'],
  soul:['灵魂牢笼','拘禁刚刚死亡的类人生物灵魂，至多八小时，可用六次。'],
  opportunity:['借机攻击','敌人即将离开触及范围，进行一次近战攻击。'],
  counterspell:['法术反制','尝试打断正在施放的法术，成功后后续反制不再扣费。'],
  rebuke:['炼狱叱喝','刚受到伤害，向可见的伤害来源施法。敏捷豁免成功则火焰伤害减半。'],
  feather:['羽落术','让范围内选中的坠落者安全落地。'],
  slowFall:['轻身坠','本次坠落减免武僧等级五倍的伤害。'],
  cutting:['语出惊人','消耗一次诗人激励，降低敌人的攻击检定。'],
  intercept:['拦截','保护 5 尺内的同伴，伤害减少 1d10 + 熟练加值。'],
  protection:['守护','使用盾牌，让对 5 尺内同伴的一次攻击具有劣势。'],
  genius:['灵光一闪','消耗一次特性，为自己或可见同伴的本次检定或豁免加上智力调整值。'],
  projectWard:['投射守御','用自己的奥术守御结界为 30 尺内的可见同伴抵挡本次伤害。'],
  artificerSoul:['奇械之魂','解除所列装备上的注法，改为保留 1 点生命。'],
  dodge:['直觉闪避','本次命中的伤害减半。'],
  parry:['格挡','消耗 1 枚卓越骰，减少卓越骰 + 敏捷调整值的近战攻击伤害。'],
  deflect:['拨挡','用武僧等级、敏捷与 1d10 减免本次伤害。']
};

// One control surface per owner, even for a GM running several combatants.
// The deadline is absolute, so neither rendering nor a slow query restarts it.
async function choose(ctx, packet) {
  const {game,canvas} = ctx, {choices,deadline} = packet ?? {};
  if (!Array.isArray(choices) || !choices.length || choices.length>128 || !Number.isFinite(deadline)
    || deadline<=now(game) || !game.socket.connected || game.paused) return [];
  const answer=choices.map(()=>false), manual=[], automatic=new Set();
  const stop=performance.now()+Math.min(windowMs,deadline-now(game));
  const live = d=>{
    if (!d || !Object.hasOwn(prompts,d.kind)) return;
    if (['rebuke','genius','projectWard','barbs','shunt','soul','protection'].includes(d.kind) && !canSeeToken(canvas.tokens.get(d.origin))) return;
    const t=tokenResources(ctx,canvas.tokens.get(d.token));
    return t && t.stamp===d.turn && canDecide(t,game.user) && !t.reacted && !t.reactionPending ? t : null;
  };
  for (const [i,d] of choices.entries()) {
    const turn=live(d);
    if (!turn) continue;
    const pref=game.settings.get(ID,d.kind+'Reaction');
    const proxy=['rebuke','genius','projectWard','artificerSoul','barbs','absorb','shunt','soul'].includes(d.kind) && game.user.isGM && (turn.actor.type==='character' || turn.actor.hasPlayerOwner);
    if (pref==='auto' && !proxy) {
      if (!automatic.has(d.token)) {answer[i]=true;automatic.add(d.token);}
    } else if (pref!=='off') manual.push({i,d,turn});
  }
  const rows=manual.filter(r=>!automatic.has(r.d.token));
  if (!rows.length) return answer;
  let timer, boxes=[], expired=false;
  try {
    const yes=await globalThis.foundry.applications.api.DialogV2.confirm({
      window:{title:'反应 · '+(rows.length===1?prompts[rows[0].d.kind][0]:'选择本次出手的人物')},
      content:'<section class="fvtt3d-reactions"></section><small></small>',
      yes:{label:rows.length===1?'使用反应':'确认勾选'},no:{label:'放弃'},defaultYes:false,rejectClose:false,
      render:(_,dialog)=>{
        const group=dialog.element.querySelector('.fvtt3d-reactions');
        group.replaceChildren();
        const doc=group.ownerDocument;
        boxes=rows.map(({d,turn},j)=>{
          const row=doc.createElement('label'), box=doc.createElement('input'), text=doc.createElement('span');
          box.type='checkbox';box.checked=box.hidden=rows.length===1;
          box.onchange=()=>{
            if (box.checked) for (const [i,other] of rows.entries()) {
              if (i!==j && other.d.token===d.token) boxes[i].checked=false;
            }
          };
          const item=turn.actor.items.get(d.item), [title,reason]=prompts[d.kind];
          const origin=['rebuke','genius','projectWard','barbs','shunt','soul'].includes(d.kind) && canvas.tokens.get(d.origin);
          text.textContent=[turn.source.document.name,title,d.kind==='absorb' && d.element,item?.name,Number.isInteger(d.level) &&
            (d.pact?'契约 ':'')+d.level+' 环',d.waiver==='class-spell-mastery'?'法术精通 · 不耗环位':
            d.waiver==='class-signature-spells'?'招牌法术 · 使用一次':'',reason,
            origin && canSeeToken(origin) && (game.user.isGM || [30,50].includes(origin.document.displayName)) &&
              (['genius','projectWard'].includes(d.kind)?'协助 ':'来源 ')+origin.document.name].filter(Boolean).join(' · ');
          row.append(box,text);group.append(row);return box;
        });
        clearInterval(timer);
        const tick=()=>{
          const left=Math.min(deadline-now(game),stop-performance.now());
          if (left<=(automatic.size?250:0) || game.paused || !game.socket.connected || !rows.some(r=>live(r.d))) {
            expired=true;clearInterval(timer);void dialog.close();return;
          }
          const clock=dialog.element.querySelector('small');
          if (clock) clock.textContent='剩余 '+Math.ceil(left/1000)+' 秒 · 每人一项，未确认视为放弃';
        };
        timer=setInterval(tick,125);tick();
      }
    });
    if (yes && !expired && now(game)<deadline) for (const [j,r] of rows.entries())
      answer[r.i]=!!boxes[j]?.checked && !!live(r.d);
  } finally {clearInterval(timer);}
  return answer;
}

function shieldSpell(actor,game) {
  const slots = actor.system.spells;
  if (!slots || [...(actor.effects?.values?.() ?? [])].some(e => !e.disabled && (e.flags?.[ID]?.shield
    || e.statuses?.has('shield') || e.origin && [...actor.items.values()].some(i => i.type === 'spell' && keyOf(i) === 'shield' && i.uuid === e.origin)))) return;
  for (const item of actor.items.values()) {
    const s = item.system;
    if (item.type !== 'spell' || keyOf(item) !== 'shield' || s.level !== 1 || !(s.prepared > 0)
      || s.properties?.has('vocal') && silenced(actor)
      || s.uses?.max || formSpellBlock(actor,item,game)) continue;
    for (const activity of s.activities.values()) {
      if (!reactionShape(game,activity,'shield')) continue;
      let cost;
      try {cost=reactionCost(activity,game);} catch {continue;}
      if ((cost.slot || cost.selection) && !cost.resource) return {item,activity,...cost};
    }
  }
}

// A User query can only ask for a yes/no preference. It never updates a
// document. Only the GM awaiting that precise choice can spend the resource.
export function installReactions({ hooks, getContext, newId, warn, decide, autoReaction }) {
  const config = getContext().CONFIG ?? globalThis.CONFIG;
  if (config?.queries) config.queries[queryName] = data => choose(getContext(),data);
  async function askAll(options) {
    const ctx=getContext(), { game }=ctx, deadline=now(game)+windowMs, groups=new Map();
    const accepted=options.map(()=>false), delegated=new Map();
    if (!activeGM(game) || game.paused || !game.socket.connected) return accepted;
    for (const [i,{turn,kind,details}] of options.entries()) {
      const user=controller(game,turn);
      if (!user || !canDecide(turn,user) || turn.reacted || turn.reactionPending) continue;
      // Split only GM-owned delegated choices out of a simultaneous window.
      // Other owners still receive their normal prompts and original deadline.
      if (user===game.user && autoReaction?.(turn,kind)===true &&
        game.settings.get(ID,kind+'Reaction')!=='off') {
        const priority=reactionPriority(options[i]),old=delegated.get(turn.source);
        if (!old || old.priority<priority) delegated.set(turn.source,{i,turn,kind,priority});
        continue;
      }
      const key=decide ? i : user.id;
      if (!groups.has(key)) groups.set(key,{user,entries:[]});
      groups.get(key).entries.push({i,turn,data:{...details,kind,turn:turn.stamp,token:turn.source.id}});
    }
    await Promise.all([...groups.values()].map(async ({user,entries})=>{
      entries=entries.filter(e=>!delegated.has(e.turn.source));
      if (!entries.length) return;
      const packet={deadline,choices:entries.map(e=>e.data)};
      let timer;
      try {
        const delay=Math.max(0,deadline-now(game));
        const response=decide ? Promise.resolve(decide(user,{...entries[0].data,deadline})).then(value=>[value])
          : user===game.user ? choose(ctx,packet) : user.query(queryName,packet,{timeout:delay});
        const reply=await Promise.race([response,new Promise(resolve=>{timer=setTimeout(()=>resolve([]),delay);})]);
        const answers=entries.length===1 && typeof reply==='boolean' ? [reply] : reply;
        if (now(game)>=deadline || !Array.isArray(answers)) return;
        for (const [j,{i,turn}] of entries.entries()) accepted[i]=answers[j]===true && controller(game,turn)===user
          && canDecide(turn,user) && tokenResources(getContext(),turn.source)?.stamp===turn.stamp;
      } catch {
        if (now(game)<deadline && game.socket.connected) warn('反应选择未确认，已放弃该控制者的本次反应');
      } finally {clearTimeout(timer);}
    }));
    if (!activeGM(game) || game.paused || !game.socket.connected) fail();
    const chosen=new Set();
    for (const [source,{i,turn,kind}] of delegated) {
      const fresh=tokenResources(getContext(),source);
      if (fresh?.stamp===turn.stamp && fresh.actor===turn.actor && !fresh.reacted && !fresh.reactionPending
        && controller(game,fresh)===game.user && canDecide(fresh,game.user)
        && game.settings.get(ID,kind+'Reaction')!=='off' && autoReaction(fresh,kind)===true) {
        accepted[i]=true;
        chosen.add(source);
      }
    }
    for (const {user,entries} of groups.values()) for (const {turn,i} of entries) {
      const fresh=tokenResources(getContext(),turn.source);
      if (fresh?.stamp!==turn.stamp || fresh.actor!==turn.actor || fresh.reacted || fresh.reactionPending
        || controller(game,fresh)!==user || !canDecide(fresh,user) || chosen.has(turn.source)) accepted[i]=false;
      if (accepted[i]) chosen.add(turn.source);
    }
    return accepted;
  }
  async function ask(turn,kind,details={}) {
    return (await askAll([{turn,kind,details}]))[0];
  }

  // Only the GM's currently executing leap can admit a defensive reaction
  // inside an action reservation. No request flag can unlock a pending turn.
  let jumping;
  async function duringLeap(turn,run) {
    if (jumping || !turn.record?.pending || !turn.record.id) fail();
    jumping=turn;
    try {return await run();} finally {jumping=null;}
  }
  const available=turn=>!turn.reactionBlocked && (!turn.record?.pending || jumping?.source===turn.source &&
    jumping.actor===turn.actor && jumping.stamp===turn.stamp && jumping.record.id===turn.record.id);

  async function spend(original, perform, spell, counter) {
    const ctx = getContext(), turn = tokenResources(ctx,original.source);
    if (!activeGM(ctx.game) || !turn || turningEffects(turn).length || turn.stamp !== original.stamp || turn.reacted || turn.reactionPending
      || !available(turn) && !counter?.(turn) || turn.actor!==original.actor ||
      turn.previous?.id !== original.previous?.id || incapacitated(turn.actor.statuses)) fail();
    const id = newId();
    if (spell && spellLimit(ctx.game,turn,spell,!spell.slotless)) fail();
    const base = turn.record?.pending ? turn.record : resourceUpdate(turn,id,{});
    const reserved = {...base,reaction:turn.cycle,reactionPending:id};
    const check = () => {
      const fresh = getContext(), state = recordFor(turn.combat,turn.current);
      if (!activeGM(fresh.game) || !fresh.game.socket.connected || fresh.game.paused || state?.id !== reserved.id
        || state.reactionPending !== id || tokenResources(fresh,turn.source)?.stamp !== turn.stamp) fail();
    };
    try {
      await saveResources(turn,reserved);
      check();
      const spent=await perform(check);
      check();
      await saveResources(turn,{...reserved,...(spell ? spellPayment(turn,spell,!spell.slotless && !spent?.preserveSlot) : {}),
        ...(spent?.colossusAt?{colossusAt:spent.colossusAt}:{}),
        ...(spent?.sneak?{sneak:spent.sneak}:{}),reactionPending:null});
    } catch (error) {
      warn('反应中断，请核对骰子、生命、法术位和效果，再校正反应');
      throw error;
    }
  }

  // Only this Counterspell adapter can re-enter the attacker's own paid
  // reservation. Never unlock other reactions, a second cast or a request
  // carrying a client-supplied "allow pending" bit.
  const nestedPayments=new WeakMap();
  function rebukeCounters(source,lock,deferred) {
    const nestedCounter=t=>!!lock && t.source===source.source && t.actor===source.actor &&
      t.stamp===source.stamp && t.combat===source.combat && t.current===source.current &&
      t.record?.id===lock && t.record.pending && !t.reactionBlocked &&
      !(getContext().game.settings.get('dnd5e','rulesVersion')==='modern'?deferred?.slotTurn:deferred?.bonusSpell);
    return {askAll,nestedCounter,async spend(turn,perform,spell) {
      if (!turn.record?.pending) return spend(turn,perform,spell);
      if (!nestedCounter(turn) || keyOf(spell?.item)!=='counterspell') fail();
      await spend(turn,perform,spell,nestedCounter);
      nestedPayments.set(turn.current,lock);
    }};
  }
  function counterPayment(turn,id) {
    if (!id || nestedPayments.get(turn.current)!==id) return;
    const r=recordFor(turn.combat,turn.current);
    if (r?.id!==id || !r.pending || r.reactionPending || r.reaction!==turn.cycle) fail();
    nestedPayments.delete(turn.current);
    return {reaction:r.reaction,slotTurn:r.slotTurn,leveled:r.leveled};
  }

  function shieldOffer(target) {
    const ctx = getContext(), turn = tokenResources(ctx,target);
    if (!turn || turn.current.defeated || turn.reacted || turn.reactionPending || !available(turn)
      || incapacitated(turn.actor.statuses) || turn.actor.statuses?.has('silenced') || !(turn.actor.system.attributes.hp.value > 0)) return false;
    const actor = turn.actor, armor = actor.system.attributes.ac;
    // An AC floor may absorb part of the bonus. Do not spend a slot on a
    // promised +5 that the prepared defense cannot actually provide.
    if (armor.calc !== 'flat' && armor.min > armor.base+armor.shield+armor.bonus+armor.cover) return false;
    const spell = shieldSpell(actor,ctx.game);
    if (!spell || typeof actor.createEmbeddedDocuments !== 'function') return false;
    const { item, activity, slot, value, level } = spell;
    const payment = reactionPayment(activity,spell);
    if (spellLimit(ctx.game,turn,payment,!!slot)) return false;
    return {turn,spell,payment,kind:'shield',details:{item:item.id,level,pact:slot==='pact',waiver:spell.selection}};
  }
  async function applyShield(offer,checkAttack) {
    const {turn,spell,payment}=offer, {item,activity,slot,value}=spell, actor=turn.actor;
    checkAttack();
    await spend(turn, async check => {
      checkAttack();
      const fresh = shieldSpell(actor,getContext().game), ac = actor.system.attributes.ac;
      if (fresh?.activity !== activity || fresh.slot !== slot || fresh.value !== value ||
        fresh.selection!==spell.selection || fresh.version!==spell.version || fresh.feature!==spell.feature) fail();
      const before = ac.value;
      // Consume via the native Activity, without Activity.use, Midi, or a
      // second post-use report. Do not fabricate an effect on a cancelled cast.
      await consumeSpell({activity,cost:spell},{game:getContext().game,check:()=>{checkAttack();check();}});
      check();
      const [effect] = await actor.createEmbeddedDocuments('ActiveEffect',[{
        name:'护盾术 · 三维反应', img:item.img, origin:item.uuid, transfer:false,
        changes:[{ key:ac.calc === 'flat' ? 'system.attributes.ac.flat' : 'system.attributes.ac.bonus',
          mode:2, value:'5', priority:20 }],
        flags:{[ID]:{shield:{combat:turn.combat.id, combatant:turn.current.id, cycle:turn.cycle}}}
      }]);
      // Unexpected AC changes require adjudication; never re-roll on failure.
      if (!effect?.id || actor.system.attributes.ac.value !== before+5) fail();
      await weaveWard(getContext(),actor,{item,cost:spell},check);
    },payment);
  }
  async function missileShields(targets,check) {
    const blocked=new Set(), offers=[];
    for (const token of targets) {
      const actor=token.document.actor;
      if ([...actor.effects.values()].some(e=>!e.disabled && !e.isSuppressed && (e.flags?.[ID]?.shield ||
        e.statuses?.has('shield') || e.origin && [...actor.items.values()].some(i=>i.type==='spell' &&
          keyOf(i)==='shield' && e.origin===i.uuid)))) blocked.add(token);
      else {
        const offer=shieldOffer(token);
        if (offer) offers.push(offer);
      }
    }
    const accepted=await askAll(offers);
    for (const [i,offer] of offers.entries()) if (accepted[i]) {
      const current=shieldOffer(offer.turn.source);
      if (current?.spell.activity!==offer.spell.activity || current.spell.value!==offer.spell.value ||
        current.spell.selection!==offer.spell.selection || current.spell.version!==offer.spell.version ||
        current.spell.slot!==offer.spell.slot || current.spell.feature!==offer.spell.feature ||
        current.turn.previous?.id!==offer.turn.previous?.id) continue;
      await applyShield(offer,check);
      blocked.add(offer.turn.source);
    }
    return blocked;
  }

  // Expire only our own flagged effect. Duplicated update hooks and a GM
  // change must not remove a different spell, or delete the same effect twice.
  const deleting = new WeakSet();
  function expire(combat, ended = false, only) {
    const ctx = getContext();
    if (!combat || !activeGM(ctx.game)) return;
    for (const c of only ? [only] : combat.turns ?? []) {
      const actor = c.actor ?? (c.sceneId && c.sceneId === ctx.canvas?.scene?.id ? ctx.canvas.tokens.get(c.tokenId)?.document?.actor : null);
      for (const effect of actor?.effects?.values?.() ?? []) {
        const shield = effect.flags?.[ID]?.shield;
        if (shield?.combat !== combat.id || shield.combatant !== c.id || deleting.has(effect)) continue;
        const index = combat.turns?.findIndex(t => t.id === c.id) ?? -1;
        if (!ended && combat.started && combat.round-Number(index>combat.turn) <= shield.cycle) continue;
        deleting.add(effect);
        Promise.resolve().then(() => effect.delete()).catch(() => warn('护盾术到期未确认，请 GM 核对效果'))
          .finally(() => deleting.delete(effect));
      }
    }
  }
  hooks.on('combatTurnChange', combat => expire(combat));
  hooks.on('updateCombat', (combat,change) => { if ('round' in change || 'turn' in change) expire(combat); });
  hooks.on('deleteCombat', combat => expire(combat,true));
  hooks.on('deleteCombatant', c => expire(c.parent,true,c));
  const resume = () => { const { game } = getContext(); for (const c of game.combats?.values?.() ?? []) expire(c); };
  for (const name of ['canvasReady','userConnected','reconnect']) hooks.on(name,resume);
  getContext().game.socket?.on?.('connect',resume);
  resume();
  return { ask, askAll, spend:(turn,perform,spell)=>spend(turn,perform,spell),
    controller:turn=>controller(getContext().game,turn), shieldOffer, applyShield, missileShields, available, duringLeap,
    rebukeCounters, counterPayment };
}
