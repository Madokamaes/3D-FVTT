import {compileLayeredNavigation, searchLayeredPath, planLayeredSegment} from './layered-navigation.js';
import {routeSwitchback, stairAt} from './switchback.js';

// Only the small multi-floor island is stored in a city height field.
// In particular, do not re-sample grades or allocate a multi-storey copy
// of every street. Sparse upper rows use the native city's XY addressing.
export function withDistrict(base, value, dimensions) {
  if (!value.district) return base;
  const {x,y,columns,rows,levels}=value.district;
  if (![x,y,columns,rows].every(Number.isInteger) || x<0 || y<0 || columns<1 || rows<1
    || columns+x>base.columns || rows+y>base.rows || levels?.length<2)
    throw Error('分区楼层超出主城范围');
  const grid={size:base.size,distance:base.distance,units:base.units,columns,rows};
  const local=compileLayeredNavigation({levels,stairs:value.stairs,links:[]},grid,dimensions);
  const court=local.levels[0];
  if (!local.stairs?.length || local.stairs.some(d=>!d.nodes || d.lower!==court.id ||
    base.heights[Math.floor(d.nodes[0].z)+y][Math.floor(d.nodes[0].x)+x]!==d.low))
    throw Error('分区楼梯必须与主城地面相接');
  const stairs=Object.freeze(local.stairs.map(d=>Object.freeze({...d,
    nodes:Object.freeze(d.nodes.map(p=>Object.freeze({...p,x:p.x+x,z:p.z+y})))
  })));
  const shifted=local.levels.map(f=>{
    const heights=new Array(base.rows);
    for(let j=0;j<rows;j++){
      const row=new Array(base.columns);
      for(let i=0;i<columns;i++)row[x+i]=f.heights[j][i];
      heights[y+j]=Object.freeze(row);
    }
    return Object.freeze({...f,heights:Object.freeze(heights)});
  });
  const footprint=Object.freeze({x,y,right:x+columns,bottom:y+rows});
  const annex=Object.freeze({...local,footprint,columns:base.columns,rows:base.rows,stairs,levels:Object.freeze(shifted)});
  return Object.freeze({...base,base,annex,stairs});
}

function raised(nav,p) {
  if(!Number.isFinite(p.elevation))return;
  const {levels,stairs}=nav.annex;
  const hit=stairAt(stairs,p);
  if(hit)return hit.levelId;
  return levels.find((l,i)=>i>0&&p.elevation>=l.minElevation&&p.elevation<=l.maxElevation&&
    l.heights[Math.floor(p.y)]?.[Math.floor(p.x)]===p.elevation)?.id;
}

export const onDistrict=(nav,p)=>nav.annex && raised(nav,p);
// An airborne token is not standing on a floor yet. Select the inset by
// footprint before asking which floor or stair lies below its feet.
export function overDistrict(nav,p){
  const b=nav.annex?.footprint;
  return b && p.x<b.right && p.x+p.width>b.x && p.y<b.bottom && p.y+p.height>b.y;
}

export function* districtPath(nav,start,end,opts,groundPath){
  const court=nav.annex.levels[0].id;
  const origin=raised(nav,start)??court;
  const target=raised(nav,end)??court;
  const floor=function*(a,b){
    if(!raised(nav,a)&&!raised(nav,b)){
      const street=({levelId,stairId,...p})=>p;
      return yield* groundPath(nav.base,street(a),street(b),opts);
    }
    if(opts.straightOnly)return [planLayeredSegment(nav.annex,a,b,opts)];
    return yield* searchLayeredPath({...nav.annex,stairs:undefined},a,b,opts);
  };
  return yield* routeSwitchback(nav.annex,start,{...end,levelId:target},opts,floor,origin);
}
