// Only public, complete topology may drive local floor selection/cutaway.
// This never creates visibility, controls a Token or changes a native floor.
export function levelView(snapshot, choice = 'auto', token = null) {
  const environment = snapshot?.environment;
  if (environment?.geometryAllowed !== true || environment.geometryMasked
    || !['full','off'].includes(snapshot?.vision?.mode)) return null;
  const nav = environment.surfaceNavigation;
  if (nav?.version !== 2 || !Array.isArray(nav.levels) || !nav.levels.length) return null;
  const levels = nav.levels;
  choice = choice === 'all' || choice === 'auto' || levels.some(level=>level.id===choice) ? choice : 'auto';
  const current = levels.find(level=>level.id===token?.surfaceLevelId)
    ?? (Number.isFinite(token?.elevation) ? levels.find(level=>level.heights?.[Math.floor(token?.position?.[2])]?.[Math.floor(token?.position?.[0])] === token.elevation) : null);
  const level = levels.find(level=>level.id===choice) ?? current ?? [...levels].sort((a,b)=>a.minElevation-b.minElevation)[0];
  const ceiling = choice === 'all' || (choice === 'auto' && (!token || token.surfaceMovement !== true))
    ? null : level.cutawayElevation;
  return { levels, levelId:level.id, choice,
    // A ceiling/slab often starts exactly at the authored cut. Keep its bottom
    // face outside too, otherwise an opaque coplanar face still seals the room.
    clipHeight: Number.isFinite(ceiling) ? (ceiling-nav.baseElevation)/nav.distance - 1e-4 : null };
}

// Camera framing uses occupied floor bounds, not an imaginary full-map tower.
// The same complete-geometry gate applies before reading any height cells.
export function levelOverviewBounds(snapshot) {
  const state=levelView(snapshot,'all');
  if(!state)return null;
  const nav=snapshot.environment.surfaceNavigation,corners=[];
  for(const level of state.levels){
    let left=Infinity,right=-Infinity,near=Infinity,far=-Infinity;
    for(const [z,row] of level.heights.entries())for(const [x,height] of row.entries())if(Number.isFinite(height)){
      left=Math.min(left,x);right=Math.max(right,x+1);near=Math.min(near,z);far=Math.max(far,z+1);
    }
    const bottom=(level.minElevation-(level.slab?.thickness??0)-nav.baseElevation)/nav.distance;
    const top=((level.ceiling?level.ceiling.elevation+level.ceiling.thickness
      :level.cutawayElevation??level.maxElevation+nav.distance*1.5)-nav.baseElevation)/nav.distance;
    for(const x of [left,right])for(const y of [bottom,top])for(const z of [near,far])corners.push([x,y,z]);
  }
  return corners;
}
