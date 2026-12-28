import { attackCover, feet, highGround, incapacitated } from './basic-attack-rules.js';
import { collisionTest, opposing } from './basic-attack.js';
import { canSeeToken, position, projectedToken } from './combat-reach.js';
import { combatantTokenIdInScene } from './combat-portraits.js';
import { measureAttackDistance } from './continuous-range.js';
import { groundHazards } from './combat-motion.js';
import { spellBody, volumeContact } from './spell-volume.js';
import { threatProfile } from './combat-intelligence.js';
import { deathState } from './combat-death.js';
import { gameRules } from './combat-rulings.js';

// These are estimates for the GM's planner. No inventory, remaining enemy
// slots, future rolls, hidden actors or document references in the observation.
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const number=(n,d)=>Number.isFinite(n)?n:d;
const ranged={actionType:'rwak'};
function unit(token,wait,enemy,grid) {
  const d=token.document,a=d.actor,p=position(token),s=a.system,h=s.attributes.hp;
  const {movement:m,ac,spellcasting}=s.attributes, scale=feet(m?.units??grid.units)||1;
  const focus=!!a.statuses?.has('concentrating') || !!a.concentration?.effects?.size;
  const locked=incapacitated(a.statuses) || h.value<=0;
  const bound=['restrained','grappled','petrified'].some(k=>a.statuses?.has(k));
  const flying=d.movementAction==='fly', walk=number(m?.walk,30/scale)*scale;
  const speed=bound||locked?0:flying?number(m?.fly,0)*scale:walk;
  const caster=!!spellcasting || focus;
  let reach=5,range=0;
  // Approximate the current weapon posture. Do not enumerate the target's
  // prepared spells, spell slots, unequipped weapons or recharge counters.
  for (const item of a.items?.values?.()??[]) {
    if (item.type!=='weapon' || !item.system.equipped) continue;
    const r=item.system.range, u=feet(r?.units??'ft');
    if (!(u>0)) continue;
    if (r?.reach>0) reach=Math.max(reach,r.reach*u);
    if (r?.value>0) range=Math.max(range,r.value*u);
  }
  const shooting=range>=30 || caster;
  const tier=clamp(number(s.attributes.prof,2),2,8);
  const power=(6+tier*2.6)*(caster?1.12:1)*(focus?1.1:1);
  return {id:token.id,enemy,wait,x:p.x,y:p.y,elevation:p.elevation,width:p.width,height:p.height,
    hp:h.value,temp:h.temp??0,max:h.effectiveMax??h.max,ac:number(ac?.value,14),
    conditions:[...a.statuses??[]].filter(k=>typeof k==='string').sort(),
    focus,locked,bound,flying,speed,reach,range:Math.max(range,caster?60:0),shooting,caster,
    impaired:['blinded','poisoned','restrained','prone'].some(k=>a.statuses?.has(k)),power,bonus:3+tier};
}

export function tacticalState(ctx,turn,all,budget,profile=false) {
  const {scene,combat,source,actor}=turn, grid=scene.grid,scale=feet(grid.units);
  const deathSaves=profile && gameRules(ctx);
  const units=[],tokens=new Map(),enemies=new Set(all.map(e=>e.token));
  for (let wait=0;wait<combat.turns.length;wait++) {
    const c=combat.turns[(combat.turn+wait)%combat.turns.length];
    if (c.hidden || c.defeated || c.isDefeated) continue;
    const id=combatantTokenIdInScene(c,{sceneId:scene.id,gm:true});
    const t=id && ctx.canvas.tokens.get(id),d=t?.document;
    if (!canSeeToken(t) || tokens.has(id) || d.parent!==scene || !(d.actor?.system?.attributes?.hp?.value>=0) ||
        deathState(d.actor).dead || ['hidden','hiding'].some(k=>d.actor.statuses?.has(k))) continue;
    // Downed opponents are separate from active threats and movement
    // goals. They may receive aid, or an independently validated hit.
    const down=deathSaves && d.actor.system.attributes.hp.value===0 && opposing(source,t) &&
      !d.actor.statuses?.has('invisible') && !['pending','paused'].includes(d.movement?.state) &&
      !(d.actorLink && source.document.actorLink && d.actorId===source.document.actorId);
    if (!down && !enemies.has(t) && d.disposition!==source.document.disposition) continue;
    const u=unit(t,wait,!!down || enemies.has(t),grid);
    if (u.hp===0) u.death=deathState(d.actor);
    if (profile) {
      u.threat=threatProfile(ctx,turn,c,t,u);
      if (u.hp===0 && !u.bound && !u.flying) {
        const m=d.actor.system.attributes.movement;
        u.threat.stand=number(m?.walk,0)*(feet(m?.units??grid.units)||1)*.5;
      }
      if (down) u.reserve=true;
    }
    units.push(u);tokens.set(id,t);
  }
  const self=units.find(u=>u.id===source.id);
  if (!self) return;
  const friends=units.filter(u=>!u.enemy),foes=units.filter(u=>u.enemy && !u.reserve);
  const objective=ctx.tacticalObjective;
  const point=objective && ['escape','capture'].includes(objective.kind) &&
    {x:objective.x*grid.size,y:objective.y*grid.size,elevation:objective.elevation??0};
  const mission=objective && (!objective.tokenId || tokens.has(objective.tokenId))?
    {kind:objective.kind,friendly:objective.side===source.document.disposition,tokenId:objective.tokenId,
      remaining:objective.rounds-combat.round+1,point:point||null,radius:(objective.radius??0)*grid.size}:null;
  const slots=Object.entries(actor.system.spells??{}).filter(([,s])=>s?.max>0).map(([k,s])=>[k,s.value,s.max]);
  const observation={version:2,round:combat.round,active:self.id,turnsLeft:combat.turns.length-combat.turn,deathSaves,
    grid:{size:grid.size,distance:grid.distance,units:grid.units},
    units,mission,economy:{action:turn.action??null,attacks:Math.max(0,turn.limit-turn.used),bonus:!!turn.bonus,
      attackLimit:turn.limit,used:turn.used,choice:turn.choice??null,slotSpent:!!turn.record?.slotTurn,
      reactionSpent:!!turn.reacted,speed:budget?.speed??0,remaining:budget?.remaining??0,slots}};
  // Geometry is expensive. Each ordered line is tested once per decision.
  // Projections share the same immutable rows and replace only the mover.
  const lines=new Map(),positions=new Map(),bodies=new Map();
  let collision,measuredLines=0;
  const volumes=groundHazards(ctx),hazards=volumes??[];
  function project(route) {
    if (!route) return self;
    const p=route.points.at(-1),key=[p.x,p.y,p.elevation,p.levelId].join('/');
    if (!positions.has(key)) positions.set(key,{...self,x:p.x,y:p.y,elevation:p.elevation,key});
    return positions.get(key);
  }
  function body(u) {
    if (!u.key) return tokens.get(u.id);
    if (!bodies.has(u)) bodies.set(u,projectedToken(source,u));
    return bodies.get(u);
  }
  function line(a,b) {
    let from=lines.get(a);
    if (!from) {from=new Map();lines.set(a,from);}
    const cached=from.get(b);
    if (cached) return cached;
    const measured=measureAttackDistance(ranged,body(a),body(b),scene);
    if (!measured) return {distance:Infinity,cover:Infinity,vertical:Infinity,high:0};
    const {origin,dest}=measured,distance=measured.distance*scale;
    const vertical=Math.max(0,origin.elevation-dest.top,dest.elevation-origin.top)*scale;
    const high=highGround((origin.elevation+origin.top-dest.elevation-dest.top)*scale/2,60).hit;
    const cover=attackCover(measured,grid,collision??=collisionTest(ctx));
    const result={distance,vertical,high,cover};
    from.set(b,result);
    measuredLines++;
    return result;
  }
  function danger(u) {
    if (!hazards.length) return false;
    const b=spellBody(body(u),grid);
    return hazards.some(v=>volumeContact(v,b,grid)?.hit);
  }
  function pathHazard(route,allowExit=false) {
    if (!route || !hazards.length) return 0;
    let prev=route.start;
    const b=spellBody(source,grid);
    const occupied=allowExit && hazards.map(v=>volumeContact(v,{...b,x:b.x+prev.x-self.x,y:b.y+prev.y-self.y,
      elevation:prev.elevation,top:b.top+prev.elevation-self.elevation},grid)?.hit);
    for (const p of route.points) {
      const n=Math.min(96,Math.ceil(4*Math.hypot((prev.x-p.x)/grid.size,(prev.y-p.y)/grid.size,
        (prev.elevation-p.elevation)/grid.distance)));
      for (let i=1;i<=n;i++) {
        const t=i/n,delta=prev.elevation+(p.elevation-prev.elevation)*t-self.elevation;
        const sample={...b,x:b.x+prev.x+(p.x-prev.x)*t-self.x,y:b.y+prev.y+(p.y-prev.y)*t-self.y,
          elevation:b.elevation+delta,top:b.top+delta};
        for (let j=0;j<hazards.length;j++) {
          const hit=volumeContact(hazards[j],sample,grid)?.hit;
          if (hit && !occupied?.[j]) return 1;
          if (occupied && !hit) occupied[j]=false;
        }
      }
      prev=p;
    }
    return 0;
  }
  function describe() {
    const sight=[];
    for (const a of units) for (const b of units) if (a.enemy!==b.enemy) {
      const {distance,vertical,high,cover}=line(a,b);
      sight.push({from:a.id,to:b.id,distance,vertical,high,cover:cover===Infinity?'total':cover});
    }
    return {...observation,sight,danger:units.filter(danger).map(u=>u.id)};
  }
  // Leaving one hazard never grants permission to enter the next. Check
  // the start of each edge separately, including during path smoothing.
  const escaping=hazards.length && danger(self);
  const safeEdge=hazards.length && (!escaping || profile)?
    (start,end)=>!pathHazard({start,points:[end]},escaping):undefined;
  return {observation,describe,self,friends,foes,mission,project,line,danger,pathHazard,safeEdge,unknownHazard:!volumes,
    stats:()=>({lines:measuredLines,positions:positions.size})};
}

// A projected hit, disable or heal changes at most one row per recipient.
// Fast branches never mutate documents or advance the random stream.
export function projectAction(choice) {
  if (choice.kind==='attack') return [{id:choice.enemy.token.id,damage:choice.outlook?.effective??0,
    drop:choice.outlook?.drop??0,control:0,heal:0}];
  if (choice.kind!=='spell') return [];
  const s=choice.plan.spell;
  return choice.rows.map(r=>({id:r.token.id,damage:s.damage && !choice.potential?r.gain:0,
    drop:r.drop??0,control:r.denial??0,heal:s.heal?r.gain:0}));
}

export function actionData(c,index) {
  const s=c.plan?.spell,route=c.route;
  const aim=c.intent?.aim;
  return {index,kind:c.kind,ability:s?.id??c.intent?.key??c.weapon?.key??null,
    label:c.title??c.weapon?.label,notes:c.reasons,element:s?.element,option:s?.option,magic:s?.meta,
    ...(c.staging?{staging:true}:{}),
    ...(c.plan?.power?{power:true}:{}),
    aim:aim && {x:aim.x,y:aim.y,elevation:aim.elevation,direction:aim.direction,pitch:aim.pitch,
      element:aim.element,command:aim.command,split:aim.split,pick:aim.pick,centers:aim.centers},
    shape:s?.shape?.kind,size:s?.shape?.size,chance:c.plan?.chance??c.rows?.map(r=>r.chance),
    burst:c.outlook?.burst,reply:c.reply,forecast:c.forecast,horizon:c.horizon,followUp:c.followUp,nextAction:c.nextAction,rider:c.rider,
    finish:c.enemy?.down?[{target:c.enemy.token.id,before:c.enemy.down.failure,failures:c.outlook?.failures,death:c.outlook?.death}]:
      c.rows?.some(r=>r.finisher)?c.rows.filter(r=>r.finisher).map(r=>({target:r.token.id,...r.finisher})):undefined,
    disengage:c.disengage?.key??!!c.disengage,destination:c.destination && [c.destination.x,c.destination.y,c.destination.elevation],
    targets:c.rows?.map(r=>r.token.id)??c.intent?.allies?.map(t=>t.token)??[c.enemy?.token.id??c.intent?.target].filter(Boolean),
    cost:{slot:s?.cost.slot??c.intent?.slot,level:s?.cost.level,uses:s?.cost.units,concentration:!!s?.concentration,
      bonus:!!(s?.bonus || c.patch?.bonus || c.weapon?.offhand || c.kind==='blink' || c.disengage?.kind==='technique'),
      movement:route?.budget.cost??0,risks:route?.risks.length??0},
    mode:route?.movementMode,path:route?.points.map(({x,y,elevation})=>[x,y,elevation]),changes:projectAction(c),
    score:c.score,factors:c.factors?.map(({name,value})=>({name,value}))};
}
