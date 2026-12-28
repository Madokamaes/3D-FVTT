import { compilePlans } from './combat-horizon-actions.js';
import { responseModel, accumulator } from './combat-horizon-sim.js';

const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const limits={
  scout:{samples:8,depth:2,forks:0},
  train:{samples:16,depth:3,forks:1},
  normal:{samples:48,depth:3,forks:2},
  long:{samples:192,depth:3,forks:2},
  deep:{samples:512,depth:4,forks:2}
};
export const searchModes=Object.freeze(['off',...Object.keys(limits)]);

// The reference receives a zero adjustment. A plan below it by more
// than its maximum allowed gain cannot win even a perfect simulation.
function maxGain(c,ref) {
  return c.kind==='position' || c.kind==='approach'?8:
    !!c.plan?.spell?.heal!==!!ref.plan?.spell?.heal?11:18;
}

function finalists(choices,width) {
  const sorted=choices.filter(c=>Number.isFinite(c.score) && (c.kind==='attack' && c.curve?.first ||
    c.kind==='spell' && c.rows?.length || c.chase || ['approach','position','blink'].includes(c.kind)))
    .sort((a,b)=>b.score-a.score);
  if (!sorted.length) return [];
  const selected=[],extra=[],seen=new Set();
  for (const c of sorted) {
    if (c.score+maxGain(c,sorted[0])<sorted[0].score) continue;
    const k=[c.kind,c.weapon?.key??c.plan?.spell?.id,c.chase?.target??c.enemy?.token.id??c.rows?.map(r=>r.token.id)].join('/');
    if (!seen.has(k)) {
      selected.push(c);seen.add(k);
      if (selected.length===width) break;
    } else extra.push(c);
  }
  return selected.concat(extra.slice(0,width-selected.length));
}

// Compare against the best legal shallow plan, not against doing nothing.
// Shorter predictions carry more weight. Paired differences keep a common
// lucky or unlucky exchange from dominating the decision. The noise floor
// is a search heuristic, not a confidence interval for winning a match.
function contrast(a,b) {
  const n=a.samples;
  let sum=0,squares=0;
  for (let i=0;i<n;i++) {
    const d=a.returns[i]-b.returns[i];
    sum+=d;squares+=d*d;
  }
  return {lead:sum/n,error:Math.sqrt(Math.max(0,squares-sum*sum/n)/(n*(n-1)))};
}
function evaluate(p,ref,weights,factor) {
  const {row,c}=p;
  const {lead,error}=contrast(p.data,ref.data);
  const risk=clamp(ref.row.selfDown-row.selfDown,-.65,.65);
  const disruption=clamp(row.concentration-ref.row.concentration,-1,1);
  const reliable=Math.sign(lead)*Math.max(0,Math.abs(lead)-.75*error);
  let shift=factor*(reliable*(.64+.58*weights.look)+risk*(4+weights.safety*12)+disruption*weights.break*7);
  const limit=maxGain(c,ref.c);
  if (shift>0 && row.net<=ref.row.net && row.cycle<=ref.row.cycle) shift=0;
  row.gain=lead;row.noise=error;
  row.shift=clamp(shift,-limit,limit);
  return c.score+row.shift;
}

// Commit a pass only after every contender received the
// same draws. On a deadline the most recent complete pass is still valid.
// A fixed node budget instead of a timer makes lab replays independent of
// machine load. Never read the lab's roll tape, generator or future state.
export function* deepen(ctx,turn,state,choices,decision,followups,
    {rank,weights,focusTarget,mode,until,lab,stats}) {
  const {units}=state.observation;
  if (turn.choice || units.length>16 || units.length<2 || !units.every(u=>u.threat) || mode==='off') return;
  const fixed=lab && Object.hasOwn(limits,mode);
  const preset=fixed?limits[mode]:rank>=5?limits.normal:rank===4?limits.train:limits.scout;
  const max=fixed?preset.samples:rank>=5?256:rank===4?128:64;
  const picked=finalists(choices,rank>=5?10:rank===4?7:5);
  if (picked.length<2) return;
  const compile=compilePlans(ctx,turn,state,decision,choices,followups);
  const model=responseModel(state,focusTarget,preset);
  const candidates=[];
  const factor=rank>=5?1:rank===4? .88:.68;
  for (const c of picked) {
    if (performance.now()>=until) {stats.cut=true;return;}
    const plan=compile(c);
    if (plan) candidates.push({c,plan,data:accumulator(max)});
    yield;
  }
  if (candidates.length<2 || candidates[0].c!==picked[0]) return;
  let complete,previous,steady=0,perSample=0;
  Object.assign(stats,{depth:preset.depth,paths:candidates.length,passes:0,samples:0});
  for (let n=8;;n=Math.min(max,n*2)) {
    const start=performance.now(),added=n-candidates[0].data.samples;
    // Avoid spending nearly a whole batch just to throw it away. After
    // a cold first pass, leave room for the JIT to improve throughput.
    if (complete && !lab && start+added*perSample*.88>=until) {stats.cut=true;break;}
    let cut=false;
    for (const {plan,data} of candidates) {
      for (let i=data.samples;i<n;i++) {
        if (!(i%4)) {
          yield;
          if (performance.now()>=until) {cut=true;break;}
        }
        model.simulate(plan,i,data);
      }
      if (cut) break;
    }
    if (cut) {stats.cut=true;break;}
    const ranked=candidates.map(p=>({...p,row:model.summary(p.data)}));
    const ref=ranked[0];
    for (const entry of ranked) entry.predicted=evaluate(entry,ref,weights,factor);
    ranked.sort((a,b)=>b.predicted-a.predicted);
    complete=ranked;
    stats.samples=n;stats.passes++;
    stats.leaves=candidates.reduce((a,b)=>a+b.data.leaves,0);
    stats.forks=candidates.reduce((a,b)=>a+b.data.forks,0);
    stats.steps=candidates.reduce((a,b)=>a+b.data.steps,0);
    perSample=(performance.now()-start)/added;
    const [a,b]=ranked;
    const lead=a.predicted-b.predicted;
    const uncertainty=contrast(a.data,b.data).error;
    steady=previous===a.c?steady+1:0;previous=a.c;
    if (n===max || !fixed && n>=32 && steady>=2 && lead>Math.max(5,2.2*uncertainty)) break;
  }
  if (!complete) return;
  // Preserve the scale at the top of this comparison group so an
  // unsearched movement variant cannot jump above the finalists, and
  // class setups still compete on the same scale as before the search.
  const anchor=picked[0].score-complete[0].predicted;
  for (const {c,row,predicted} of complete) {
    const delta=predicted+anchor-c.score;
    c.horizon=row;
    if (Math.abs(delta)>1e-7) {
      (c.factors??=[]).push({name:'多步应对与后续行动',value:delta});
      c.score+=delta;
    }
  }
  stats.changed=complete[0].c!==picked[0];
}
