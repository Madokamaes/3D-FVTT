import { attackTurn, bodyStamp, prepareAttack, weaponChoices } from './basic-attack.js';
import { contactStops, consciousOfMover, crossings, exitTime, moveProhibited, position, samePosition,
  threatsFor } from './combat-reach.js';
import { activeGM, resourceUpdate, saveResources, tokenResources } from './combat-resources.js';
import { feat } from './class-features.js';
import { incapacitated, unseen } from './basic-attack-rules.js';

const fail = () => { throw Error('借机攻击或移动条件已经变化'); };
const point = p => ({ x:p.x, y:p.y, elevation:p.elevation });
const voluntary = p => ['walk','fly','climb','swim','crawl'].includes(p.action ?? 'walk');

export function installOpportunity({ getContext, reactions, strike, newId }) {
  // A ticket is scoped to this GM, this mover, this enemy, one edge and the
  // last legal pixel. The player cannot nominate a victim or a damage roll.
  const tickets = new Map();
  function mover(user,request,reserved = false,jumpId) {
    const ctx = getContext(), turn = attackTurn(ctx,user);
    if (!turn || user !== ctx.game.users.get(user.id) || !user.active || !activeGM(ctx.game)
      || !user.isGM && user.viewedScene !== turn.scene.id || ctx.game.paused || !ctx.allowMovement
      || turn.stamp !== request.turn || moveProhibited(turn) || (jumpId ?
        !turn.record?.pending || turn.record.id!==jumpId : turn.record?.pending) || !reserved && turn.reactionPending
      || !turn.source.document.canUserModify(user,'update')) fail();
    return turn;
  }
  function gates(user,request) {
    const ctx = getContext(), turn = mover(user,request);
    const { points, enemies } = request, start = position(turn.source);
    if (!Array.isArray(points) || !points.length || points.length>256 || !Array.isArray(enemies) || enemies.length>128
      || bodyStamp(turn.source)!==request.actor || points.some(p=>!p || !voluntary(p)
        || ![p.x,p.y,p.elevation].every(n=>Number.isFinite(n) && Math.abs(n)<1e7))) fail();
    const now = ctx.game.time.serverTime;
    for (const [id,t] of tickets) if (t.until < now || t.user === user) tickets.delete(id);
    const threats = threatsFor(ctx,turn).filter(t=>enemies.includes(t.token.id));
    const events = crossings(threats,start,points);
    if (events.length>24 || tickets.size+events.length>128) fail();
    const steps=[];
    for (const { threat, i, stop } of contactStops(events,start,points)) {
      let step=steps.at(-1);
      if (step?.i!==i || !samePosition(step,stop)) {
        step={id:newId(), i, ...point(stop)};
        steps.push(step);
        tickets.set(step.id,{user,until:now+120000,offers:[]});
      }
      tickets.get(step.id).offers.push({ user, actor:turn.actor, turn:turn.stamp, stop, next:points[i], token:threat.token,
        body:bodyStamp(threat.token), weapon:threat.weapon.key, until:now+120000 });
    }
    return steps;
  }
  async function opportunity(user,request) {
    const event = tickets.get(request.ticket);
    if (!event || event.user!==user || request.turn !== event.offers[0].turn) fail();
    tickets.delete(request.ticket);
    const order=getContext().game.combat?.turns ?? [];
    const offers=event.offers.map(t=>offer(user,request,t)).filter(Boolean)
      .sort((a,b)=>order.indexOf(a.turn.current)-order.indexOf(b.turn.current));
    const accepted=await reactions.askAll(offers);
    for (const [i,r] of offers.entries()) {
      if (accepted[i] && await r.fire()==='停止移动') {
        for (const [id,other] of tickets) if (other.user===user && other.offers[0]?.turn===request.turn) tickets.delete(id);
        return '停止移动';
      }
    }
    return '继续移动';
  }
  function offer(user,request,ticket) {
    const { token } = ticket;
    function read(reserved = false) {
      const ctx=getContext(),turn=ticket.retreat?ticket.retreat():mover(user,request,reserved,ticket.jumpId);
      if (ticket.until < ctx.game.time.serverTime || turn.actor !== ticket.actor
        || !samePosition(position(turn.source), ticket.stop) || ctx.canvas.tokens.get(token.id)!==token
        || ticket.body!==bodyStamp(token) || ['paused','pending'].includes(turn.source.document.movement?.state)) fail();
      const reaction = tokenResources(ctx,token);
      if (!reaction || reaction.current.defeated || reaction.actor.system.attributes.hp?.value <= 0
        || incapacitated(reaction.actor.statuses) || turn.action === 'disengage' || turn.record?.techniques?.includes('disengage') || unseen(turn.actor.statuses)
        || turn.actor.statuses?.has('disengage') || turn.actor.statuses?.has('disengaging')) fail();
      const casting=ticket.cast && token===ticket.cast.turn.source && reaction.record?.id===ticket.cast.id;
      if (reaction.reactionBlocked || !reserved && (reaction.reacted || reaction.reactionPending ||
          reaction.record?.pending && !casting)) return;
      const weapon = weaponChoices(reaction.actor).find(w=>w.key===ticket.weapon);
      if (!weapon || weapon.offhand || weapon.group !== 'melee') fail();
      if (!reserved) {
        const threat = threatsFor(ctx,turn,ticket.cast).find(t=>t.token===token && t.weapon.key===weapon.key);
        if (!threat || exitTime(threat.box,ticket.stop,ticket.next) === null) return;
      }
      const plan = prepareAttack(ctx,reaction,weapon,turn.source,{execute:true,user});
      if (plan.reason || !consciousOfMover(turn.scene,plan.range,reaction.actor,turn.actor)) return;
      return { turn:reaction, target:turn.source, plan, weapon, mover:turn };
    }
    const original = read();
    if (!original) return;
    return {turn:original.turn,kind:'opportunity',details:{item:original.weapon.item.id},
      fire:()=>fire(user,request,ticket,read,original)};
  }
  async function fire(user,request,ticket,read,original) {
    const current = read();
    if (!current || current.turn.previous?.id !== original.turn.previous?.id) return '继续移动';
    let result;
    const act=()=>reactions.spend(current.turn,async check => {
      const guard = () => {
        check();
        const live = read(true);
        if (!live || live.target !== current.target || live.plan.item !== current.plan.item
          || live.plan.formula !== current.plan.formula || live.plan.ac !== current.plan.ac
          || live.plan.conditions.mode !== current.plan.conditions.mode) fail();
      };
      guard();
      result = await strike(current,{ ...request, id:newId(), kind:'opportunity' },guard);
      return result.payment;
    });
    if (ticket.cast && current.turn.source===ticket.cast.turn.source) {
      if (current.turn.record?.id!==ticket.cast.id || !current.turn.record?.pending) fail();
      await reactions.duringLeap(current.turn,act);
      const paid=tokenResources(getContext(),current.turn.source);
      if (!paid?.reacted || paid.reactionPending || paid.record?.id!==ticket.cast.id) fail();
      ticket.cast.riderPayment={...ticket.cast.riderPayment,...result.payment,reaction:paid.cycle};
    } else await act();
    const ctx=getContext(),turn=ticket.retreat?ticket.retreat():attackTurn(ctx,user);
    if (!turn || turn.stamp!==request.turn || turn.actor!==ticket.actor || !activeGM(ctx.game)) fail();
    if (result.hit && feat(current.turn.actor,'sentinel')) {
      if (ticket.jumpId || ticket.retreat) return '哨兵';
      await saveResources(turn,resourceUpdate(turn,newId(),{stopped:true}));
      return '停止移动';
    }
    // A verified forced move invalidates this route and its remaining
    // tickets. Unlike Sentinel it does not set the mover's speed to zero.
    return result.displaced || moveProhibited(turn) || !samePosition(position(turn.source),ticket.stop)
      ? '停止移动' : '继续移动';
  }
  // The GM generated this arc. Moving beyond a reach boundary requires
  // settling the same opportunities as a normal walk, even in mid-air.
  async function leap(user,request,points,guard,write) {
    const ctx=getContext(), turn=attackTurn(ctx,user), jumpId=turn?.record?.id;
    if (!turn || !jumpId || !turn.record.pending) fail();
    const start=position(turn.source), groups=[];
    for (const {threat,i,stop} of contactStops(crossings(threatsFor(ctx,turn),start,points),start,points)) {
      if (groups.at(-1)?.i!==i || !samePosition(groups.at(-1).stop,stop)) groups.push({i,stop,offers:[]});
      groups.at(-1).offers.push({actor:turn.actor,turn:turn.stamp,stop,next:points[i],token:threat.token,
        body:bodyStamp(threat.token),weapon:threat.weapon.key,until:ctx.game.time.serverTime+180000,jumpId});
    }
    if (groups.length>24) fail();
    let cursor=0;
    for (const group of groups) {
      guard();
      if (!samePosition(position(turn.source),group.stop) &&
          !await write([...points.slice(cursor,group.i),group.stop])) return {stopped:true};
      cursor=group.i;
      const offers=group.offers.map(o=>offer(user,request,o)).filter(Boolean)
        .sort((a,b)=>turn.combat.turns.indexOf(a.turn.current)-turn.combat.turns.indexOf(b.turn.current));
      const accepted=await reactions.askAll(offers);
      for (const [i,r] of offers.entries()) {
        guard();
        if (!accepted[i]) continue;
        const result=await reactions.duringLeap(turn,()=>r.fire());
        if (result!=='继续移动') return {stopped:true,sentinel:result==='哨兵'};
      }
    }
    guard();
    return {stopped:!await write(points.slice(cursor))};
  }
  // Unlike movement submitted by a client, this path can only start from
  // an already paid spell and a reserved reaction of the failed recipient.
  async function retreat(cast,entry,end,guard,write) {
    const ctx=getContext(),user=ctx.game.user;
    const read=()=>{
      guard();
      const fresh=getContext(),turn=tokenResources(fresh,entry.token);
      if (!activeGM(fresh.game) || cast.spell.id!=='dissonant-whispers' || !turn?.reactionPending ||
          turn.actor!==entry.actor || !turn.reacted || turn.combat!==cast.turn.combat ||
          turn.scene!==cast.turn.scene || !fresh.allowMovement || fresh.game.paused) fail();
      return turn;
    };
    const turn=read(),from=position(entry.token),request={user:user.id,turn:turn.stamp,rollMode:'gmroll'};
    const groups=[];
    for (const {threat,stop} of contactStops(crossings(threatsFor(ctx,turn,cast),from,[end]),from,[end])) {
      if (!groups.length || !samePosition(groups.at(-1).stop,stop)) groups.push({stop,tickets:[]});
      groups.at(-1).tickets.push({actor:turn.actor,stop,next:end,token:threat.token,body:bodyStamp(threat.token),
        weapon:threat.weapon.key,until:ctx.game.time.serverTime+180000,retreat:read,cast});
    }
    if (groups.length>24) fail();
    for (const {stop,tickets} of groups) {
      if (moveProhibited(read())) return '移动中断';
      if (!samePosition(position(entry.token),stop) && !await write(stop)) return '移动受阻';
      const options=tickets.map(t=>offer(user,request,t)).filter(Boolean)
        .sort((a,b)=>turn.combat.turns.indexOf(a.turn.current)-turn.combat.turns.indexOf(b.turn.current));
      const accepted=await reactions.askAll(options);
      for (const [i,o] of options.entries()) if (accepted[i]) {
        const verdict=await o.fire();
        if (verdict!=='继续移动' || moveProhibited(read())) return '借机攻击 · 停止移动';
      }
    }
    guard();
    return await write(end)?'已远离施法者':'移动受阻';
  }
  return { gates, opportunity, leap, retreat };
}
