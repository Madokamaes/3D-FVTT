import { ATTACK_MODULE as ID } from '../combat-loadout.js';
import { feet } from '../basic-attack-rules.js';
import { spellSuppressed,globeBlocks } from '../spell-barriers.js';
import { spellFloor } from '../spell-aim.js';
import { readSurfaceNavigation } from '../surface-navigation.js';
import { check } from './directed-cards.js';
import { preparedPlacement } from './prepared-cards.js';

const side=41;
const growth=r=>r.flags?.[ID]?.plantGrowth;
const recorded=(combat,r)=>combat.flags?.[ID]?.plantGrowth?.[r.id]===growth(r)?.cast;
const behavior=r=>[...r.behaviors.values()].find(b=>b.type==='modifyMovementCost' && !b.disabled &&
  b.system?.difficulties?.walk===4);
const signature=r=>r && JSON.stringify([r.id,growth(r),r.elevation,r.shapes,r._stats?.modifiedTime]);

// Align all casts to the same five-foot lattice, independent of the display
// grid. Use one native Region per floor. The core multiplies distinct
// modifyMovementCost behaviors, so two overlapping Regions would cost 16x.
function layer(turn,z) {
  const {scene,combat}=turn,inset=.01*scene.grid.distance;
  const others=[...scene.regions.values()].filter(r=>growth(r) &&
    r.elevation.bottom<z+inset && r.elevation.top>z-inset);
  const r=others[0];
  check(!r || others.length===1 && growth(r).combat===combat.id && recorded(combat,r) &&
    growth(r).z===z && r.locked && behavior(r) && [...r.behaviors.values()].length===1 &&
    r.shapes.every(s=>s.type==='rectangle' && !s.hole && !s.rotation),'该层有未核对的植物滋长区域，请 GM 检查');
  return r;
}

function mask(ctx,turn,plan,subset) {
  const {point:p,grid:g}=plan,{scene}=turn,d=ctx.canvas.dimensions;
  const nav=readSurfaceNavigation(scene,d,ctx.geometryCache);
  const step=5*g.size/g.distance/feet(g.units),z=p.elevation,available=new Set();
  const corner=(x,x0)=>x0+(Math.floor((x-x0)/step)-20)*step;
  const left=corner(p.x,d.sceneX),top=corner(p.y,d.sceneY);
  const origin={x:p.x,y:p.y,z:z+.02*g.distance};
  const floor={sceneX:d.sceneX,sceneY:d.sceneY,size:g.size,baseElevation:scene.flags?.[ID]?.groundElevation??0};
  for (let n=0;n<side*side;n++) {
    if (subset && !subset.has(n)) continue;
    const x=left+(n%side+.5)*step,y=top+(Math.floor(n/side)+.5)*step;
    if (Math.hypot(x-p.x,y-p.y)>20*step+1e-6 || x-step/2<d.sceneX || y-step/2<d.sceneY ||
        x+step/2>d.sceneX+d.sceneWidth || y+step/2>d.sceneY+d.sceneHeight) continue;
    const cell={x,y,elevation:z,top:z},h=spellFloor(nav,floor,cell);
    if (!Number.isFinite(h) || Math.abs(h-z)>.01*g.distance || spellSuppressed(plan.fields,cell) ||
        globeBlocks(plan,cell) || plan.collision(origin,{x,y,z:origin.z})) continue;
    available.add(n);
  }
  return {left,top,step,available};
}

async function paint(ctx,layout) {
  const {left,top,step,available}=layout,chosen=new Set();
  const ok=await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
    window:{title:'植物滋长 · 标出普通植物'},position:{width:490},rejectClose:false,defaultYes:false,
    content:'<p>上方为地图北侧。每格 5 尺，十字为中心格，白点为棋子。深灰不可选。按住拖动涂绿或擦除，留空处不新增植物。</p>'+
      '<canvas data-growth width="410" height="410" style="width:100%;touch-action:none;cursor:crosshair"></canvas>'+
      '<div><button type="button" data-fill>全选可用格</button><button type="button" data-clear>全部留空</button></div>'+
      '<p data-count></p><p>仅标记有普通植物的平地。步行消耗四倍。同层重复施法只扩展范围。战斗结束时清除。</p>',
    yes:{label:'确认地面并施法'},no:{label:'取消'},render:(_,dialog)=>{
      const root=dialog.element,canvas=root.querySelector('[data-growth]'),c=canvas.getContext('2d');
      const draw=()=>{
        c.fillStyle='#1d252c';c.fillRect(0,0,410,410);
        for (const n of available) {
          c.fillStyle=chosen.has(n)?'#44913c':'#d5ceba';
          c.fillRect(n%side*10,Math.floor(n/side)*10,9,9);
        }
        c.fillStyle='#ef9221';c.fillRect(199,204,12,2);c.fillRect(204,199,2,12);
        for (const t of ctx.canvas.tokens.placeables) {
          if (t.isPreview || !t.document.actor) continue;
          const p=t.document.getCenterPoint();
          c.fillStyle='#ffffff';c.strokeStyle='#17241d';c.beginPath();
          c.arc((p.x-left)*10/step,(p.y-top)*10/step,3,0,Math.PI*2);c.fill();c.stroke();
        }
        root.querySelector('[data-count]').textContent='本次已选 '+chosen.size+' 格';
      };
      const cell=e=>{
        const box=canvas.getBoundingClientRect();
        const x=Math.floor((e.clientX-box.left)*side/box.width),y=Math.floor((e.clientY-box.top)*side/box.height);
        return x>=0 && x<side && y>=0 && y<side ? x+y*side:-1;
      };
      let add,last;
      canvas.onpointerdown=e=>{
        if (e.button!==0) return;
        add=!chosen.has(cell(e));last=null;canvas.setPointerCapture(e.pointerId);canvas.onpointermove(e);
      };
      canvas.onpointermove=e=>{
        if (!canvas.hasPointerCapture(e.pointerId)) return;
        const n=cell(e);
        if (n<0) {last=null;return;}
        if (n===last) return;
        const a=last??n,x=a%side,y=Math.floor(a/side),dx=n%side-x,dy=Math.floor(n/side)-y;
        const count=Math.max(1,Math.abs(dx),Math.abs(dy));
        for (let k=1;k<=count;k++) {
          const key=Math.round(x+dx*k/count)+side*Math.round(y+dy*k/count);
          if (!available.has(key)) continue;
          if (add) chosen.add(key);else chosen.delete(key);
        }
        last=n;draw();
      };
      root.querySelector('[data-fill]').onclick=()=>{for (const n of available) chosen.add(n);draw();};
      root.querySelector('[data-clear]').onclick=()=>{chosen.clear();draw();};
      draw();
    }
  });
  return ok===true && chosen.size ? chosen:null;
}

// Coalesce contiguous selected cells. Holes in the mask never subtract
// older growth, and disconnected patches need no persistent polygon meshes.
function rectangles({left,top,step},chosen) {
  const result=[];
  let previous=new Map();
  for (let j=0;j<side;j++) {
    const row=new Map();
    for (let i=0;i<side;) {
      if (!chosen.has(j*side+i)) {i++;continue;}
      const start=i;
      while (i<side && chosen.has(j*side+i)) i++;
      const key=start+'/'+i;
      let r=previous.get(key);
      if (r) r.height+=step;
      else {
        r={type:'rectangle',x:left+start*step,y:top+j*step,width:(i-start)*step,height:step,rotation:0};
        result.push(r);
      }
      row.set(key,r);
    }
    previous=row;
  }
  return result;
}

export function planGrowth(ctx,turn,card,request,user) {
  const {scene,combat}=turn;
  check(scene.regions && (ctx.CONFIG??globalThis.CONFIG).RegionBehavior?.dataModels?.modifyMovementCost,
    '未取得原生移动代价区域，请 GM 处理植物滋长');
  const place=preparedPlacement(ctx,turn,card,request,user);
  const z=place.plan.point.elevation,base=layer(turn,z),stamp=signature(base);
  let chosen,layout;
  const verify=()=>{
    const live=mask(ctx,turn,place.verify(),chosen);
    check(live.left===layout.left && live.top===layout.top && live.step===layout.step &&
      chosen?.size && [...chosen].every(n=>live.available.has(n)) && layer(turn,z)===base && signature(base)===stamp,
      '地形、阻挡或可用地格已改变，请重新施放');
  };
  return {verify,async approve(){
    layout=mask(ctx,turn,place.plan);
    if (!layout.available.size) return false;
    chosen=await paint(ctx,layout);return !!chosen;
  },
    async run(env,cast,guard,result) {
      guard();verify();
      const fresh=rectangles(layout,chosen);
      const key=r=>[r.x,r.y,r.width,r.height].join('/');
      const old=base?.shapes.map(s=>s.toObject?.()??s)??[],known=new Set(old.map(key));
      const shapes=old.concat(fresh.filter(s=>!known.has(key(s))));
      let r=base;
      if (base) {
        if (shapes.length!==old.length) await base.update({shapes});
      } else {
        const inset=.01*scene.grid.distance;
        [r]=await scene.createEmbeddedDocuments('Region',[{name:'植物滋长 · 地面移动四倍',color:'#448c40',locked:true,
          shapes,elevation:{bottom:z-inset,top:z+inset},flags:{[ID]:{plantGrowth:{cast:cast.id,combat:combat.id,z}}},
          behaviors:[{name:'植物滋长',type:'modifyMovementCost',system:{difficulties:{walk:4}}}]}]);
        try {
          guard();
          check(r?.id && scene.regions.get(r.id)===r && growth(r)?.cast===cast.id && behavior(r));
          await combat.setFlag(ID,'plantGrowth.'+r.id,cast.id);
          check(recorded(combat,r));
        } catch (error) {
          if (r?.id && scene.regions.get(r.id)===r && growth(r)?.cast===cast.id && !recorded(combat,r) &&
              env.getContext().game.users.activeGM===user) await r.delete();
          throw error;
        }
      }
      guard();
      check(layer(turn,z)===r && r.shapes.length===shapes.length && r.shapes.every((s,i)=>key(s)===key(shapes[i])),
        '未确认植物滋长区域，请 GM 核对原生地形');
      result.audit.push('植物滋长 · 本次指定 '+chosen.size+' 格，地面移动四倍，战斗结束清理');
      return result;
    }};
}

export async function clearGrowth(scene,combat,guard,all) {
  for (const [key,cast] of Object.entries(combat.flags?.[ID]?.plantGrowth??{})) {
    const r=scene.regions.get(key);
    if (r && growth(r)?.combat===combat.id && growth(r)?.cast===cast) {
      guard();await r.delete();guard();check(!scene.regions.has(key),'植物滋长区域仍在场景中，请 GM 清除');
    }
    if (!all) {guard();await combat.unsetFlag(ID,'plantGrowth.'+key);}
  }
}
