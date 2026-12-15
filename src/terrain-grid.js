// Optional surveyed terrain on a v1 board. Lattice knots and standing heights
// use the native scene distance unit. Each square has the same NE–SW diagonal
// as the clipped street triangles. Decks and no-walk cells override the field.
export function compileTerrain(terrain, grid) {
  if (terrain === undefined) return null;
  const {spacing:s,knots} = terrain ?? {};
  if (!Number.isInteger(s) || s<1 || s>32 || grid.columns%s || grid.rows%s ||
      !Array.isArray(knots) || knots.length!==grid.rows/s+1 ||
      knots.some(row=>!Array.isArray(row) || row.length!==grid.columns/s+1 ||
        row.some(h=>!Number.isFinite(h) || Math.abs(h)>1e6))) throw Error("坡面控制点与场景边界不一致");
  // Bound every triangle's grade, not just the difference at its endpoints.
  const limit=(s*grid.distance*.45)**2;
  for(let j=1;j<knots.length;j++)for(let i=1;i<knots[j].length;i++){
    const b=knots[j-1][i],c=knots[j][i-1];
    for(const h of [knots[j-1][i-1],knots[j][i]])
      if((b-h)**2+(c-h)**2>limit)throw Error("坡度超出步行地面的允许范围");
  }
  return Object.freeze({spacing:s,knots:Object.freeze(knots.map(r=>Object.freeze([...r])))});
}

export function terrainHeight({spacing:s,knots}, x,z) {
  const i=Math.floor(x/s),j=Math.floor(z/s),u=x/s-i,v=z/s-j;
  return u+v<=1
    ? knots[j][i]*(1-u-v)+knots[j][i+1]*u+knots[j+1][i]*v
    : knots[j+1][i+1]*(u+v-1)+knots[j][i+1]*(1-v)+knots[j+1][i]*(1-u);
}

export function onTerrain(nav,x,z) {
  const h=nav.heights[z]?.[x];
  return Number.isFinite(h) && Math.abs(h-terrainHeight(nav.terrain,x+.5,z+.5))<1e-7;
}

// A ray meets a planar facet at most once. Split at the three families of
// grid edges. A grazing ray can cross several hills before a visible landing.
export function pickTerrain(ray,nav) {
  const {origin:o,direction:d}=ray,{spacing:s}=nav.terrain;
  const cuts=[0];
  for(const [a,b,n] of [[o.x,d.x,nav.columns],[o.z,d.z,nav.rows],[o.x+o.z,d.x+d.z,nav.columns+nav.rows]]){
    if(Math.abs(b)<1e-12)continue;
    for(let k=0;k<=n;k+=s){
      const t=(k-a)/b;
      if(t>0)cuts.push(t);
    }
  }
  cuts.sort((a,b)=>a-b);
  cuts.push(Infinity);
  for(let i=1;i<cuts.length;i++){
    const a=cuts[i-1],b=cuts[i];
    if(b-a<1e-10)continue;
    const m=Number.isFinite(b)?(a+b)/2:a+1;
    const x=o.x+m*d.x,z=o.z+m*d.z;
    if(x<0 || x>=nav.columns || z<0 || z>=nav.rows)continue;
    const delta=t=>o.y+t*d.y-(terrainHeight(nav.terrain,o.x+t*d.x,o.z+t*d.z)-nav.baseElevation)/nav.distance;
    const h=delta(m),derivative=(delta((a+m)/2)-h)*2/(a-m);
    if(derivative>=-1e-10)continue;
    const t=m-h/derivative;
    if(t<a-1e-8 || t>b+1e-8 || t<0)continue;
    const u=o.x+t*d.x,v=o.z+t*d.z;
    if(onTerrain(nav,Math.floor(u),Math.floor(v)))return {travel:t,point:[u,v]};
  }
  return null;
}
