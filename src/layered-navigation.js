import { compileSwitchbacks, stairSupport, stairEdge, routeSwitchback, stairAt } from './switchback.js';
import { searchNavigationNodes } from './path-smoothing.js';
// Authored floor topology. A node is (levelId, x, y), never XY alone.
// Elevations remain native Scene units; neither a mesh nor a Token implies a floor.
const EPS = 1e-7;
const finite = value => typeof value === 'number' && Number.isFinite(value);
const same = (a, b) => Math.abs(a - b) <= EPS;
const fail = message => { throw new Error(message); };
const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const nodeKey = (levelId, [x, y]) => `${levelId}:${x},${y}`;
const edgeKey = (a, b) => `${nodeKey(a.levelId, a.cell)}>${nodeKey(b.levelId, b.cell)}`;

export function compileLayeredNavigation(value, grid, dimensions) {
  if (!Array.isArray(value.levels) || !value.levels.length || value.levels.length > 16
    || grid.columns * grid.rows * value.levels.length > 100000) fail('多层地图需要 1～16 个楼层，总格数不能超过 100000');
  const ids = new Set(), levels = [];
  for (const level of value.levels) {
    if (!validId(level?.id) || ids.has(level.id) || typeof level.label !== 'string' || !level.label.trim() || level.label.length > 80
      || !Array.isArray(level.heights) || level.heights.length !== grid.rows
      || level.heights.some(row => !Array.isArray(row) || row.length !== grid.columns
        || row.some(height => height !== null && (!finite(height) || Math.abs(height) > 1e6))))
      fail('楼层必须有唯一标识、名称及完整的高程网格');
    const heights = level.heights.map(row => Object.freeze([...row])), values = heights.flat().filter(finite);
    if (!values.length) fail('楼层必须至少有一个可站立格');
    const minElevation = values.reduce((a,b)=>Math.min(a,b)), maxElevation = values.reduce((a,b)=>Math.max(a,b));
    if (level.cutawayElevation !== undefined && (!finite(level.cutawayElevation) || level.cutawayElevation <= maxElevation + EPS))
      fail('楼层剖切高度必须高于本层站立面');
    const openings = (list = []) => {
      if (!Array.isArray(list) || list.length>grid.columns*grid.rows) fail('楼板开口清单无效');
      const seen=new Set();
      return Object.freeze(list.map(cell=>{
        if(!Array.isArray(cell)||cell.length!==2||!cell.every(Number.isInteger)||!finite(heights[cell[1]]?.[cell[0]])
          ||seen.has(cell.join(',')))fail('楼板开口必须是唯一的有效楼层格');
        seen.add(cell.join(','));return Object.freeze([...cell]);
      }));
    };
    let slab,ceiling;
    if(level.slab!==undefined){
      if(!finite(level.slab?.thickness)||level.slab.thickness<=0||level.slab.thickness>grid.distance)fail('楼板厚度必须为有效原生距离');
      slab=Object.freeze({thickness:level.slab.thickness,openings:openings(level.slab.openings)});
    }
    if(level.ceiling!==undefined){
      if(!finite(level.ceiling?.elevation)||level.ceiling.elevation<=maxElevation+EPS
        ||!finite(level.ceiling.thickness)||level.ceiling.thickness<=0||level.ceiling.thickness>grid.distance)fail('天花板高度或厚度无效');
      ceiling=Object.freeze({elevation:level.ceiling.elevation,thickness:level.ceiling.thickness,openings:openings(level.ceiling.openings)});
    }
    ids.add(level.id); levels.push(Object.freeze({ id: level.id, label: level.label.trim(),
      heights: Object.freeze(heights), minElevation, maxElevation,
      ...(slab?{slab}:{}),...(ceiling?{ceiling}:{}),
      ...(level.cutawayElevation === undefined ? {} : { cutawayElevation: level.cutawayElevation }) }));
  }
  for (let y = 0; y < grid.rows; y++) for (let x = 0; x < grid.columns; x++) {
    const heights = levels.map(level => level.heights[y][x]).filter(finite).sort((a,b)=>a-b);
    if (heights.some((height, i) => i && same(height, heights[i-1]))) fail('同一 XY 不能有重复高程的楼层，原生 elevation 必须能区分站立面');
  }
  if (!Array.isArray(value.links) || value.links.length > 10000) fail('楼梯或梯子连接数据无效');
  const links = new Map(), outgoing = new Map(), linkIds = new Set();
  const endpoint = point => point && ids.has(point.levelId) && Array.isArray(point.cell) && point.cell.length === 2
    && point.cell.every(Number.isInteger) && point.cell[0] >= 0 && point.cell[0] < grid.columns
    && point.cell[1] >= 0 && point.cell[1] < grid.rows;
  for (const link of value.links) {
    if (!validId(link?.id) || linkIds.has(link.id) || !['stairs','ladder','climb'].includes(link.kind)
      || typeof link.bidirectional !== 'boolean' || !endpoint(link.from) || !endpoint(link.to)
      || Math.abs(link.from.cell[0]-link.to.cell[0]) + Math.abs(link.from.cell[1]-link.to.cell[1]) > 1)
      fail('楼梯／梯子必须连接相同或正交相邻 XY 的明确楼层落脚点');
    const footprint = link.footprint ?? [1,1];
    if (!Array.isArray(footprint) || footprint.length !== 2 || !footprint.every(n=>Number.isInteger(n)&&n>0&&n<=16)
      || (link.kind !== 'stairs' && footprint.some(n=>n!==1))) fail('梯子只允许单格；宽楼梯必须明确标注足迹宽度');
    const landing = point => {
      const level = levels.find(level=>level.id===point.levelId);
      return layeredSurfaceSupport({ ...grid, levels }, { x:point.cell[0],y:point.cell[1],width:footprint[0],height:footprint[1],levelId:level.id });
    };
    if (same(landing(link.from).elevation, landing(link.to).elevation)) fail('楼梯／梯子两端必须有不同高程');
    const add = (from, to) => {
      const key = edgeKey(from,to);
      if (links.has(key)) fail('同一方向的楼层连接不能重复');
      const entry = Object.freeze({ id:link.id,kind:link.kind,from:Object.freeze({levelId:from.levelId,cell:Object.freeze([...from.cell])}),
        to:Object.freeze({levelId:to.levelId,cell:Object.freeze([...to.cell])}),footprint:Object.freeze([...footprint]) });
      links.set(key,entry);
      const fromKey = nodeKey(from.levelId,from.cell);
      outgoing.set(fromKey,[...(outgoing.get(fromKey)??[]),entry]);
    };
    add(link.from,link.to); if(link.bidirectional)add(link.to,link.from); linkIds.add(link.id);
  }
  return Object.freeze({ ...grid,version:2,x:dimensions.sceneX,y:dimensions.sceneY,levels:Object.freeze(levels),links,outgoing,
    stairs:compileSwitchbacks(value.stairs,{...grid,levels}) });
}

export function layeredSurfaceSupport(nav, point, { below = false, placement = false } = {}) {
  if (!point || ![point.x,point.y,point.width,point.height].every(finite) || point.width<=0 || point.height<=0
    || point.x < -EPS || point.y < -EPS || point.x+point.width>nav.columns+EPS || point.y+point.height>nav.rows+EPS)
    fail('棋子必须完整落在实际地图边界内');
  const stair=stairSupport(nav,point,{below,placement});
  if(stair)return stair;
  const cells = [];
  for(let y=Math.floor(point.y+EPS);y<Math.ceil(point.y+point.height-EPS);y++)
    for(let x=Math.floor(point.x+EPS);x<Math.ceil(point.x+point.width-EPS);x++)cells.push([x,y]);
  if(!cells.length)fail('棋子尺寸无效');
  const supports = [];
  for(const level of nav.levels) {
    if(point.levelId!==undefined&&point.levelId!==level.id)continue;
    const heights=cells.map(([x,y])=>level.heights[y]?.[x]);
    if(heights.every(finite)&&heights.every(h=>same(h,heights[0])))supports.push({elevation:heights[0],cells,levelId:level.id});
  }
  if(point.levelId!==undefined) {
    if(supports.length!==1)fail('此楼层的棋子足迹覆盖了不可站立格或不同高度');
    return supports[0];
  }
  const exact=supports.find(s=>finite(point.elevation)&&same(s.elevation,point.elevation));
  if(exact)return exact;
  if(below&&finite(point.elevation)) {
    const candidates=supports.filter(s=>s.elevation<=point.elevation+EPS).sort((a,b)=>b.elevation-a.elevation);
    if(candidates.length)return candidates[0];
  }
  if(placement&&supports.length)return supports.sort((a,b)=>a.elevation-b.elevation)[0];
  fail('当前高程没有完整的站立面；请指定合法楼层或由 GM 重新放置');
}

function swept(a,b) {
  const times=new Set([0,1]);
  for(const [axis,size] of [['x','width'],['y','height']]) {
    const delta=b[axis]-a[axis];if(Math.abs(delta)<=EPS)continue;
    for(const offset of [0,a[size]]) {
      const lo=Math.min(a[axis]+offset,b[axis]+offset),hi=Math.max(a[axis]+offset,b[axis]+offset);
      for(let line=Math.ceil(lo);line<=Math.floor(hi);line++) {
        const t=(line-a[axis]-offset)/delta;if(t>EPS&&t<1-EPS)times.add(t);
      }
    }
  }
  const ordered=[...times].sort((a,b)=>a-b),samples=[...ordered];
  for(let i=1;i<ordered.length;i++)samples.push((ordered[i-1]+ordered[i])/2);
  return samples.map(t=>({...a,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}));
}

export function planLayeredSegment(nav,start,destination,{action='walk'}={}) {
  if(!['walk','crawl','climb'].includes(action))fail('此动作不是地面导航动作');
  if(start.width!==destination.width||start.height!==destination.height)fail('地形移动不能同时改变体型');
  const origin=layeredSurfaceSupport(nav,start);
  if(!finite(start.elevation)||!same(start.elevation,origin.elevation))fail('当前棋子未站在已标注表面上');
  const stair=stairEdge(nav,start,destination,action);
  if(stair)return stair;
  const target=layeredSurfaceSupport(nav,{...destination,
    ...(destination.levelId!==undefined||destination.surfaceTarget===true?{}:{levelId:origin.levelId})});
  let link=null,movementAction=action;
  if(origin.levelId!==target.levelId||!same(origin.elevation,target.elevation)) {
    link=nav.links.get(edgeKey({levelId:origin.levelId,cell:origin.cells[0]},{levelId:target.levelId,cell:target.cells[0]}));
    if(!link)fail('换层或高差必须经过明确的楼梯／梯子，不能直接穿过楼板');
    if(start.width>link.footprint[0]+EPS||start.height>link.footprint[1]+EPS
      ||origin.cells[0][0]+link.footprint[0]<Math.ceil(start.x+start.width-EPS)
      ||origin.cells[0][1]+link.footprint[1]<Math.ceil(start.y+start.height-EPS)
      ||target.cells[0][0]+link.footprint[0]<Math.ceil(destination.x+destination.width-EPS)
      ||target.cells[0][1]+link.footprint[1]<Math.ceil(destination.y+destination.height-EPS))fail('棋子足迹超出楼梯／梯子标注宽度');
    movementAction=link.kind==='stairs'?(action==='crawl'?'crawl':'walk'):'climb';
  } else {
    for(const point of swept({...start,levelId:origin.levelId},destination)) {
      const support=layeredSurfaceSupport(nav,point);
      if(support.stairId||!same(support.elevation,origin.elevation))fail('路线经过本层孔洞或高度断层，不能改走另一层');
    }
  }
  return {...destination,elevation:target.elevation,levelId:target.levelId,action:movementAction,linkId:link?.id??null};
}

export function findLayeredPath(...args) {
  const search = searchLayeredPath(...args);
  let step;
  do { step = search.next(); } while (!step.done);
  return step.value;
}

export function* searchLayeredPath(nav,start,destination,{action='walk',canTraverse=()=>true,maxExpanded=8192,straightOnly=false}={}) {
  if(nav.stairs?.length){
    const origin=layeredSurfaceSupport(nav,start);
    const floor=function*(a,b){
      if(straightOnly)return [planLayeredSegment(nav,a,b,{action})];
      return yield* searchFloor(nav,a,b,action,canTraverse,maxExpanded);
    };
    if(!stairAt(nav.stairs,start)&&!stairAt(nav.stairs,destination)&&!destination.surfaceTarget&&!destination.levelId)
      return yield* floor(start,destination);
    return yield* routeSwitchback(nav,start,destination,{action,canTraverse,straightOnly},floor,origin.levelId);
  }
  return yield* searchFloor(nav,start,destination,action,canTraverse,maxExpanded);
}

function* searchFloor(nav,start,destination,action,canTraverse,maxExpanded) {
  if(!Number.isInteger(maxExpanded)||maxExpanded<=0||maxExpanded>65536)fail('楼层路径搜索上限无效');
  const origin=layeredSurfaceSupport(nav,start);
  const target=layeredSurfaceSupport(nav,{...destination,
    ...(destination.levelId!==undefined||destination.surfaceTarget===true?{}:{levelId:origin.levelId})});
  const finish={...destination,levelId:target.levelId,elevation:target.elevation};
  const direct=(a,b)=>{try{const p=planLayeredSegment(nav,a,b,{action});return canTraverse(a,p)?p:null;}catch{return null;}};
  const straight=direct(start,finish);if(straight)return [straight];
  return yield* searchNavigationNodes(nav,{...start,levelId:origin.levelId},finish,direct,layeredSurfaceSupport,maxExpanded);
}

// A deliberate command resolves only the occupied landing, with no hidden
// route search and no arbitrary choice among outgoing stair connections.
export function layeredLevelStep(nav,start,direction,{action='walk'}={}) {
  if(![1,-1].includes(direction))fail('上下楼方向无效');
  const origin=layeredSurfaceSupport(nav,start),candidates=[];
  for(const link of nav.outgoing.get(nodeKey(origin.levelId,origin.cells[0]))??[]) {
    try{
      const target={...start,levelId:link.to.levelId,x:link.to.cell[0]+start.x-origin.cells[0][0],y:link.to.cell[1]+start.y-origin.cells[0][1]};
      target.elevation=layeredSurfaceSupport(nav,target).elevation;
      if((target.elevation-start.elevation)*direction<=EPS)continue;
      candidates.push(planLayeredSegment(nav,start,{...target,surfaceTarget:true},{action}));
    }catch{/* An unusable landing is not an alternative route. */}
  }
  if(candidates.length!==1)fail('当前位置无法确认唯一的上下楼连接；请走到楼梯／梯子入口，或由 GM 指定落点');
  return candidates[0];
}
