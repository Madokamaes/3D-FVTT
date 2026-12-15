import {readSurfaceNavigation,SURFACE_FLAG} from './surface-navigation.js';

const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'
  ?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const equal=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const idFor=value=>{
  let hash=14695981039346656037n;
  for(const character of value)hash=BigInt.asUintN(64,(hash^BigInt(character.charCodeAt(0)))*1099511628211n);
  return hash.toString(16).padStart(16,'0');
};
const tileShape=tile=>({...Object.fromEntries(['x','y','width','height','elevation','rotation','alpha','hidden'].map(key=>[key,tile[key]])),
  texture:{src:tile.texture?.src,fit:tile.texture?.fit??'fill',...Object.fromEntries([['scaleX',1],['scaleY',1],['offsetX',0],['offsetY',0],['rotation',0],['anchorX',.5],['anchorY',.5]]
    .map(([key,value])=>[key,tile.texture?.[key]??value]))}});

// Merge only equal-height solid authored cells. Holes are never filled by a
// bounding rectangle, and texture transparency is never used to guess a hole.
export function levelFloorRectangles(level,grid,{ceiling=false}={}) {
  const config=ceiling?level.ceiling:level.slab;
  if(!config)throw new Error('需要明确标注楼板／天花板厚度与开口');
  const skipped=new Set(config.openings.map(cell=>cell.join(','))),used=new Set(),rectangles=[];
  const height=(x,y)=>{
    const h=level.heights[y]?.[x];
    return Number.isFinite(h)&&!skipped.has(`${x},${y}`)?(ceiling?config.elevation:h-config.thickness):null;
  };
  for(let y=0;y<grid.rows;y++)for(let x=0;x<grid.columns;x++) {
    const elevation=height(x,y);if(elevation===null||used.has(`${x},${y}`))continue;
    let width=1;while(x+width<grid.columns&&!used.has(`${x+width},${y}`)&&height(x+width,y)===elevation)width++;
    let depth=1;
    while(y+depth<grid.rows&&Array.from({length:width},(_,i)=>i).every(i=>!used.has(`${x+i},${y+depth}`)&&height(x+i,y+depth)===elevation))depth++;
    for(let yy=y;yy<y+depth;yy++)for(let xx=x;xx<x+width;xx++)used.add(`${xx},${yy}`);
    rectangles.push({x,y,width,depth,bottom:elevation,top:elevation+config.thickness});
  }
  return rectangles;
}

/** Pure GM preflight. Native Levels tiles provide horizontal collision planes;
 * this does not implement combat, bypass walls, activate modules or write data. */
export function planLevelFloors(scene,dimensions,{game}={}) {
  if(game?.user?.isGM!==true||scene?.canUserModify?.(game.user,'update')!==true)throw new Error('楼板规则预检需要 GM 场景修改权限');
  const nav=readSurfaceNavigation(scene,dimensions);
  if(nav?.version!==2)throw new Error('楼板规则需要已启用的多楼层导航数据');
  const fingerprint=idFor(JSON.stringify(canonical(scene.flags[SURFACE_FLAG].surfaceNavigation)));
  const marker={version:1,navigation:fingerprint};
  const plan={sceneId:scene.id??scene._id,creates:[],conflicts:[],sceneUpdate:{},canApply:false,
    requiredModules:['wall-height','levels'],requiredMidiSettings:{'optionalRules.wallsBlockRange':'centerLevels','optionalRules.distanceIncludesHeight':true}};
  const previous=scene.flags[SURFACE_FLAG].layeredFloors;
  if(previous&&!equal(previous,marker)){plan.conflicts.push('已应用的楼板来源与当前楼层数据不同，请连同原生楼板一起更新');return plan;}
  const nativeTiles=new Map([...(scene.tiles??[])].map(tile=>[tile.id??tile._id,tile])),expectedIds=new Set();
  for(const level of nav.levels)for(const ceiling of [false,true]) {
    if(ceiling&&!level.ceiling)continue;
    if(!ceiling&&!level.slab){plan.conflicts.push(`楼层 ${level.label} 缺少明确的楼板与开口数据`);continue;}
    for(const rect of levelFloorRectangles(level,nav,{ceiling})) {
      const id=idFor(`${scene.id??scene._id}/level-floor/${level.id}/${ceiling}/${JSON.stringify(rect)}`);
      expectedIds.add(id);
      if(expectedIds.size>1000)throw new Error('楼板原生矩形超过 1000 段，请先简化作者布局');
      const proposed={_id:id,x:nav.x+rect.x*nav.size,y:nav.y+rect.y*nav.size,width:rect.width*nav.size,height:rect.depth*nav.size,
        elevation:rect.bottom,rotation:0,alpha:0,hidden:false,texture:{src:'modules/fvtt-browser-3d/assets/rule-floor.svg'},
        flags:{levels:{rangeTop:rect.top,noCollision:false},[SURFACE_FLAG]:{levelFloor:{...marker,levelId:level.id,ceiling}}}};
      const live=nativeTiles.get(id);
      if(!live)plan.creates.push(proposed);
      else if(!equal(live.flags?.[SURFACE_FLAG]?.levelFloor,proposed.flags[SURFACE_FLAG].levelFloor)
        ||!equal(tileShape(live),tileShape(proposed))||live.flags?.levels?.rangeTop!==rect.top||live.flags?.levels?.noCollision!==false)
        plan.conflicts.push(`楼板标识被占用或已手动修改：${id}`);
    }
  }
  for(const [id,tile] of nativeTiles)if(tile.flags?.[SURFACE_FLAG]?.levelFloor&& !expectedIds.has(id))
    plan.conflicts.push('已有受管理楼板不在来源清单中，不能自动删除');
  const min=Math.min(...nav.levels.map(level=>level.minElevation));
  const background=scene.flags.levels?.backgroundElevation;
  if(background!==undefined&&background!==min)plan.conflicts.push('原生 Levels 背景高程已有不同设置');
  plan.sceneUpdate={[`flags.${SURFACE_FLAG}.layeredFloors`]:marker,'flags.wall-height.advancedVision':true,'flags.levels.backgroundElevation':min};
  plan.canApply=plan.conflicts.length===0;return plan;
}
