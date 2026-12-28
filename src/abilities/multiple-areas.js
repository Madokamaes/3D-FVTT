// A single cast may occupy several solids. Only the centers cross the wire.
// Rebuild every solid with the same visibility, range and collision rules, then
// choose the least obstructed exposure of each body before making any saves.
const clean=p=>({x:p?.x,y:p?.y,elevation:p?.elevation,direction:p?.direction??0});
const dist=(a,b,g)=>Math.hypot((a.x-b.x)/g.size,(a.y-b.y)/g.size,(a.elevation-b.elevation)/g.distance);
function neighbors(p,shape,grid) {
  const theta=p.direction*Math.PI/180,step=shape.size*grid.size/grid.distance;
  const rows=[];
  for (const sign of [-1,1]) {
    rows.push({...p,elevation:p.elevation+sign*shape.size});
    for (const angle of [theta,theta+Math.PI/2])
      rows.push({...p,x:p.x+sign*step*Math.cos(angle),y:p.y+sign*step*Math.sin(angle)});
  }
  return rows;
}
export function snapArea(aim,list,shape,grid) {
  if (!list.length) return;
  const candidates=list.flatMap(p=>neighbors(p,shape,grid))
    .filter(p=>!list.some(q=>dist(p,q,grid)<1e-5));
  const next=candidates.sort((a,b)=>dist(a,aim,grid)-dist(b,aim,grid))[0];
  Object.assign(aim,clean(next));
}

export function combineAreas(spell,aim,options,first,planAt) {
  const {limit,join,exact,separate}=spell.centers,prior=aim.centers??[],{grid}=first;
  if (!Array.isArray(prior) || prior.length>=limit || options.execute && exact && prior.length!==limit-1)
    throw Error('请为本次施法指定'+(exact?'恰好':'至多')+limit+' 个落点');
  const plans=[],points=[];
  for (let i=0;i<=prior.length;i++) {
    const plan=i===prior.length?first:planAt(clean(prior[i]));
    if (plan.reason) throw Error('第 '+(i+1)+' 个落点 · '+plan.reason);
    const p=clean(plan.point);
    if (!separate && points.some(q=>dist(p,q,grid)<1e-5)) throw Error('施法落点不能重合');
    if (join && points.length && !points.some(q=>p.direction===q.direction &&
        neighbors(q,spell.shape,grid).some(n=>dist(n,p,grid)<1e-5))) throw Error('相邻立方体需要完整共面');
    points.push(p);
    plans.push(plan);
  }
  const byToken=new Map();
  for (const plan of plans) for (const e of plan.entries) {
    const old=byToken.get(e.token);
    if (!old || !e.reason && (old.reason || e.cover<old.cover)) byToken.set(e.token,e);
  }
  const entries=[...byToken.values()], targets=entries.filter(e=>!e.reason);
  if (targets.length>64 || new Set(targets.map(e=>e.token.document.actorLink?e.token.document.actorId:e.token)).size!==targets.length)
    throw Error('合并范围中目标过多或有同一角色的多个关联棋子');
  // A separate explosion has its own cover, save and damage. The canonical
  // list still controls privacy, stale checks and shared actor validation.
  if (separate && plans.length>1) first.impacts=plans.map(p=>p.targets);
  Object.assign(first,{entries,targets,centers:points.slice(0,-1),volumes:plans.slice(0,-1).map(p=>p.volume)});
  if (exact && points.length!==limit) first.incomplete=true;
}
