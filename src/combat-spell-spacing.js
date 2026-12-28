import { feet } from './basic-attack-rules.js';
import { planAttraction, planPush } from './combat-motion.js';

const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const hp=u=>u.hp+u.temp;
const concealed=u=>u.conditions.includes('invisible');
const alive=u=>u.hp>0 && !u.locked && !u.threat?.skip;
const hiding=c=>['invisibility','greater-invisibility'].includes(c.plan?.spell?.id);
function add(c,name,value) {
  if (!Number.isFinite(value) || Math.abs(value)<.1) return;
  (c.factors??=[]).push({name,value});c.score+=value;
}

// Use only visible combatants and observed movement. A previous blink is
// evidence of a longer chase, never proof of an available slot or landing.
export function spacing(state) {
  const {self,line}=state;
  const threats=state.foes.filter(alive);
  const cache=new Map();
  function assess(p) {
    if (cache.has(p)) return cache.get(p);
    let gap=85,loss=0,melee=0,open=false;
    for (const e of threats) {
      const {distance:d,cover,vertical}=line(p,e),t=e.threat;
      if (!Number.isFinite(d)) continue;
      const clear=cover!==Infinity;
      if (clear && d<=90) open=true;
      const physical=t.attacks*t.damage;
      const walking=(vertical<.01 || e.flying) && d<=e.speed+e.reach+.51;
      const jump=t.blink && d<=e.speed+e.reach+30.51;
      const contact=walking?(clear?1:.23):jump && clear ? .54 : 0;
      const hit=clamp((21+t.hit-self.ac)/20,.1,.95)*(e.impaired ? .55 : 1);
      const ranged=clear && d<=e.range+.51?Math.max(t.bow?physical:0,t.cast?t.magic:0):0;
      loss+=Math.max(physical*contact,ranged)*hit;
      if (!t.bow || physical>ranged) {
        gap=Math.min(gap,d+(clear?0:9));
        melee+=physical*contact*hit;
      }
    }
    const result={gap,loss,melee,open};
    cache.set(p,result);return result;
  }
  const home=assess(self);
  const pressure=clamp(home.loss*1.5/hp(self)-.55,0,1);
  function gain(route) {
    const end=assess(state.project(route));
    return clamp(end.gap-home.gap,-38,34)*.84+clamp(home.melee-end.melee,-16,16)*.88+
      clamp(home.loss-end.loss,-14,14)*.5+(end.open?0:-5);
  }
  // Favour a safe firing origin when it reaches the same group. Do not
  // punish a necessary advance as strongly as entering a melee kill zone.
  function exposure(route) {
    const end=assess(state.project(route));
    return clamp((end.loss-home.loss)*.46+(end.melee-home.melee)*.38+
      (end.gap<=5.51 && home.gap>5.51?5:0),-5,13);
  }
  return {home,pressure,assess,gain,exposure};
}

// Project a *real* landing, not the radius of the template. The executor
// still resolves each save, collisions, forced movement and falling again.
function displace(c,state) {
  const {spell,ctx,point,grid,source}=c.plan;
  if (!spell.attract && spell.id!=='thunderwave') return;
  const {self}=state,at=state.project(c.route);
  const scale=grid.distance*feet(grid.units)/grid.size;
  const distance=(p,u)=>Math.hypot(p.x-u.x,p.y-u.y)*scale;
  let gain=0;
  for (const entry of c.plan.targets) {
    const {token,body}=entry;
    const enemy=state.foes.find(u=>u.id===token.id);
    if (entry.protected || !enemy || !alive(enemy) || enemy.flying) continue;
    try {
      const end=spell.attract?planAttraction(ctx,token,body,point,new Set(),false):
        planPush(ctx,source,token,10);
      if (!end || end.elevation!==enemy.elevation) continue;
      const away=distance(end,at)-distance(enemy,at);
      const near=state.line(at,enemy).distance<=enemy.reach+.51;
      const row=c.rows.find(r=>r.token===token);
      if (!row) continue;
      const p=row.chance*(1-.55*row.drop);
      // Compare space created for the caster with the risk of delivering
      // this opponent into another fragile teammate's reach.
      let value=clamp(away,-20,20)*(self.caster && self.ac<17?1.3:.48);
      if (near && away>5) value+=12;
      for (const a of state.friends) if (a!==self && alive(a) && (a.focus || a.ac<16)) {
        const reach=enemy.reach+5;
        if (distance(enemy,a)>reach && distance(end,a)<=reach) value-=15;
      }
      gain+=p*value;
    } catch { /* An unverified landing grants no benefit. */ }
  }
  add(c,'强制位移后的交战距离',clamp(gain,-30,32));
}

// Keep a few retreat-and-cast origins even if the spell already reaches.
// In particular, a cast can reveal the caster before a retreat is safe.
export function* castingLanes(env,turn,until) {
  const {field,candidates,task}=env;
  const {self}=field,plan=field.spacing;
  if (!plan || field.mission || task!=='pursue' || turn.action || self.bound || !self.caster) return [];
  const unseen=concealed(self);
  const vanish=candidates.find(c=>hiding(c) && c.rows.some(r=>r.token.id===self.id));
  if (!unseen && !(plan.pressure>.35 && vanish)) return [];
  const lanes=[];
  for (const route of yield* env.stations()) {
    if (performance.now()>=until) break;
    yield;
    const p=field.project(route);
    if (field.danger(p) || route.risks.length && !vanish) continue;
    const gain=plan.gain(route);
    if (gain>4) lanes.push({route,gain,p});
  }
  lanes.sort((a,b)=>b.gain-a.gain);
  // A self cast hides us before we move. Keep this as a forecast only,
  // then recompute available movement and reactions on the next decision.
  if (vanish && lanes[0] && !unseen) vanish.escape=lanes[0];
  return lanes.filter(l=>!l.route.risks.length && plan.assess(l.p).open).slice(0,2);
}

export function rateSpacing(state,choices,weights,until) {
  const {self,spacing:plan}=state;
  if (!plan || state.mission) return;
  const hidden=concealed(self);
  let best=0,drop=0;
  for (const c of choices) {
    if (performance.now()>=until) return;
    if (c.kind==='position' && !c.staging && !c.route.risks.length &&
        (hidden || self.caster && self.ac<17 && plan.home.melee>0)) {
      add(c,hidden?'隐形期间脱离近战':'施法后拉开距离',plan.gain(c.route)*(hidden?1.44:.82));
    }
    if (c.kind==='attack' && !c.enemy.down) {
      best=Math.max(best,c.score);drop=Math.max(drop,c.outlook?.burst?.drop??c.outlook?.drop??0);
    }
    if (c.kind!=='spell') continue;
    const s=c.plan.spell;
    displace(c,state);
    if (!s.damage && !c.rows.some(r=>r.denial)) continue;
    const hits=c.rows.filter(r=>state.foes.some(e=>e.id===r.token.id && alive(e)));
    if (!hits.length) continue;
    const kill=Math.max(...hits.map(r=>r.drop??0));
    if (kill>.96 && hits.length===1 && s.cost.slot && !s.bonus && !c.potential &&
        !(s.missile && state.foes.find(e=>e.id===hits[0].token.id)?.threat.shield))
      add(c,'以低环位可靠收尾',Math.max(0,5-s.cost.level)*(4.5-weights.resource*2));
    if (c.route && !c.route.risks.length) {
      if (hidden) add(c,'在现身前拉开距离',plan.gain(c.route)*(1+.25*weights.spacing));
      else if (self.ac<18 || self.focus || self.threat.bow)
        add(c,'施法落点的反击风险',-plan.exposure(c.route)*(1-.65*kill));
    }
    best=Math.max(best,c.score);
    drop=Math.max(drop,kill);
  }
  // Spending the whole action on concealment is worthwhile only under
  // credible lethal pressure, with room to get away and no easy finish.
  if (hidden || !best || drop>.8 || plan.pressure<.35) return;
  for (const c of choices) if (c.escape?.next) {
    const window=clamp(c.escape.gain/22,0,1)*plan.pressure;
    const follow=Math.min(150,best*.76,c.escape.next.score*1.7);
    const freeExit=c.escape.route.risks.length?13:0;
    const safeTurn=follow+freeExit+(45+weights.safety*18)*(1-drop*.75);
    add(c,'隐形脱身后保留下轮施法机会',window*safeTurn);
  }
}
