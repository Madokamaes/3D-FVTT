// A feature is measured in score points at coefficient 1. A coefficient
// of 0 removes just the correction, not the planner's underlying rule.
// Saved policies are plain numbers. Only the offline lab accepts overrides.
export const dimensions=Object.freeze([
  'harm','remove','deny','rescue','resource','finish','focus','urgency','support','exposure','trade','survival'
]);
const extended=Object.freeze([...dimensions,'look','safety','break','advance','guard','spacing','preventReturn','triage']);
export const fieldsFor=policy=>policy==='horizon'?extended:dimensions;
export function readWeights(source,policy) {
  const weights={};
  for (const key of fieldsFor(policy)) {
    const n=source?.[key]??0;
    if (!Number.isFinite(n) || Math.abs(n)>1) throw Error('评分系数不在允许范围内 · '+key);
    weights[key]=n;
  }
  return weights;
}

const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const hp=u=>u.hp+u.temp;
export function corrections(state,active,team,weights,focusTarget) {
  const {self,line,friends,foes}=state;
  const units=new Map([...friends,...foes].map(u=>[u.id,u]));
  const locations=new Map();
  function exposure(u) {
    if (!locations.has(u)) {
      let loss=0;
      for (const e of active) {
        const {distance,cover,vertical}=line(e,u);
        const mobile=e.speed>0 && (e.flying || vertical<.01);
        const shot=e.shooting && distance<=e.range && cover<Infinity;
        const near=distance<=e.reach+.51 && cover<Infinity;
        const attack=mobile && distance<=e.speed+e.reach+.51;
        loss+=(near?1:shot?1-.105*cover:attack?(cover<Infinity ? .8 : .25):0)*
          (e.impaired ? .52 : 1)*(1-.042*Math.min(9,e.wait));
      }
      locations.set(u,loss);
    }
    return locations.get(u);
  }
  const initial=exposure(self);
  return (c,mover,changes,add)=>{
    const score=(key,label,n)=>add(c,label,weights[key]*n);
    let harm=0,remove=0,deny=0,rescue=0,finish=0,focus=0,urgency=0,support=0,triage=0;
    for (const [id,r] of changes) {
      const u=units.get(id);
      if (!u) continue;
      if (!u.enemy) {
        if (r.heal>0) rescue+=Math.min(1.3,r.heal/14)*Math.min(1,hp(u)/Math.max(1,u.max)*2);
        if (r.heal>0 && u.death?.down) triage+=u.death.stable?10:25+10*u.death.failure;
        continue;
      }
      if (u.locked) continue;
      const hurt=r.damage/Math.max(1,hp(u)),neutral=r.drop+(1-r.drop)*r.control;
      const pressure=Math.min(1,Math.max(neutral,hurt*1.8));
      harm+=r.damage;
      remove+=r.drop;
      deny+=r.control*(1-r.drop);
      finish=Math.max(finish,Math.sqrt(hurt)*Math.max(.15,1-hp(u)/u.max));
      if (id===focusTarget) focus=pressure;
      urgency+=pressure*(1/(1+.22*u.wait))*(u.focus?1.3:1);
      if (r.damage>0 && team.length) {
        const partners=team.filter(a=>{
          const {distance,cover}=line(a,u);
          return cover<Infinity && distance<=Math.max(a.range,a.reach)+.51;
        });
        const following=partners.reduce((n,a)=>n+a.power*(a.wait<u.wait ? .56 : .24),0);
        support+=Math.min(1,following/Math.max(1,hp(u)-r.damage))*(1-r.drop);
      }
    }
    const cost=c.plan?.spell?.cost;
    score('harm','伤害权重',Math.min(32,harm*.93));
    score('remove','击倒权重',Math.min(2,remove)*24);
    score('deny','压制权重',Math.min(2,deny)*26);
    score('rescue','治疗取舍',Math.min(2,rescue)*28);
    if (weights.triage && triage) score('triage','抢救濒死同伴',Math.min(65,triage));
    if (weights.preventReturn) {
      const points=c.outlook?.points??c.rows?.reduce((n,r)=>n+(r.finisher?.points??0),0);
      if (points) score('preventReturn','阻断敌方救援',Math.min(56,points*.54));
    }
    if (cost?.slot) score('resource','法术位取舍',-(cost.level*2.4+(cost.value===1?3:0)));
    score('finish','集中消耗残敌',finish*32);
    score('focus','延续队友集火',focus*24);
    score('urgency','先攻与专注优先',Math.min(1.5,urgency)*21);
    score('support','队友接续火力',Math.min(1.5,support)*15);
    if (c.route && !state.mission)
      score('exposure','站位暴露权重',clamp((initial-exposure(mover))*(self.shooting?14:7),-21,22));
    if (c.forecast) {
      score('trade','后续交锋权重',clamp(c.forecast.gain*1.32,-35,35));
      score('survival','推演减员取舍',clamp((c.forecast.enemyDown-c.forecast.allyDown)*14-
        c.forecast.selfDown*15,-36,36));
    }
  };
}
