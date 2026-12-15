import kit from "./data/city-landmarks.json" with {type:"json"};
import city from "./data/constantinople-city.json" with {type:"json"};
import { PACKAGE_FLAG } from "./scene-package.js";

// An operation is either a group of native doors, or a purely scenic cue.
// Do not maintain parallel flags for a gate the GM can already operate in 2D.
export const controls={
  city:[
    ["watermirror","镜水前殿","唤醒水中倒城","平息水面"],
    ["lamps","千灯镜廊","开启北侧镜门","锁闭北侧镜门",["city-room-lamps-n"]],
    ["oracle","秘仪殿","点亮预兆星仪","熄灭预兆星仪"],
    ["divan","觐见殿","照亮御座与征服画","恢复觐见殿常光"],
    ["rector","校长星厅","投射子午线","收起子午线"],
    ["baths","六泉浴场","关闭泉水与蒸汽","恢复六泉"]
  ],
  archive:[["archive","星库","对准星轨并开启书柜","复位星轨并锁柜",["archive-book"]]],
  cistern:[["cistern","蓄水池","降下水位并打开双闸","关闭双闸并蓄水",["cistern-south","cistern-north"]]],
  clock:[["clock","倒悬钟楼","制动并开放机桥","锁桥并恢复运转",["clock-brake","clock-index"]]],
  crypt:[
    ["crypt","地库祭台","转动灯罩并开启东库","复位灯罩并上锁",["crypt-latch"]],
    ["crypt-west","西廊","开西廊侧门","锁西廊侧门",["crypt-west"]]
  ]
};

function identify(scene){
  const pkg=scene?.flags?.[PACKAGE_FLAG]?.scenePackage;
  if(!pkg)return;
  if(pkg.id==="constantinople-city"&&pkg.sha256===city.sha256&&pkg.revision===kit.revision)return "city";
  if(pkg.revision!=="landmark-1")return;
  return kit.sites?.find(r=>pkg.sha256===r.sha256&&pkg.id==="mirror-"+r.key)?.key;
}
function doorsOf(scene,keys){
  const pkg=scene.flags[PACKAGE_FLAG].scenePackage;
  return keys.map(id=>{
    const expected=pkg.walls.find(w=>w.id===id);
    const walls=Array.from(scene.walls).filter(w=>{
      const ref=w.flags?.[PACKAGE_FLAG]?.layout;
      return ref?.packageId===pkg.id && ref.id===id;
    });
    const w=walls[0];
    if(walls.length!==1||w.door!==1||expected?.door!==1||w.c.length!==4||w.c.some((v,i)=>v!==expected.c[i]))
      throw Error("场景门的位置或编号有改动，请先在二维地图上核对。");
    return w;
  });
}
function current(scene,[key,,,,ids]){
  return ids?doorsOf(scene,ids).every(w=>w.ds===1):scene.flags?.[PACKAGE_FLAG]?.landmarkCues?.[key]===true;
}
function refuseOccupied(scene,key,doors){
  const size=scene.grid.size;
  const obstacles=doors.map(w=>{
    const [x,z,u,v]=w.c.map(p=>p/size);
    return [Math.min(x,u),Math.min(z,v),Math.max(x,u),Math.max(z,v),w.flags?.["wall-height"]?.bottom??0];
  });
  if(key==="cistern")obstacles.push([23,6,25,26,0]);
  if(key==="clock")obstacles.push([10,8,12,13,25]);
  for(const t of scene.tokens){
    const x=t.x/size,z=t.y/size;
    if(obstacles.some(([l,n,r,s,h])=>Math.abs(t.elevation-h)<4.99 &&
        x<r-.001 && x+t.width>l+.001 && z<s-.001 && z+t.height>n+.001))
      throw Error("门缝或通道中还有棋子，请先移到安全的一侧。");
  }
}

// Only a GM may inspect all token positions. Do not expose occupied tiles
// through a player's ordinary native door interaction.
export function checkLandmarkClosure(scene,wall){
  const ref=wall.flags?.[PACKAGE_FLAG]?.layout;
  if(!ref || ref.packageId!==scene.flags?.[PACKAGE_FLAG]?.scenePackage?.id)return;
  const item=controls[identify(scene)]?.find(c=>c[4]?.includes(ref.id));
  if(item)refuseOccupied(scene,item[0],[wall]);
}

let writing=false;
export async function operateLandmark({game,canvas},key,enabled,expectedScene){
  const scene=canvas?.scene;
  if(!game?.ready||!game?.user?.isGM||!game?.socket?.connected||!canvas.ready||!scene||scene!==expectedScene)
    throw Error("需要已连接的 GM 和正在查看的地标场景。");
  if(writing)throw Error("上一项操作还在保存。");
  const control=controls[identify(scene)]?.find(c=>c[0]===key);
  if(!control||typeof enabled!=="boolean")throw Error("此处没有该机关。");
  const ids=control[4];
  writing=true;
  try{
    if(ids){
      const walls=doorsOf(scene,ids);
      if(!enabled)refuseOccupied(scene,key,walls);
      const ds=enabled?1:2;
      const patch=walls.filter(w=>w.ds!==ds).map(w=>({_id:w.id,ds}));
      if(patch.length)await scene.updateEmbeddedDocuments("Wall",patch);
    }else{
      await scene.setFlag(PACKAGE_FLAG,"landmarkCues."+key,enabled);
    }
    if(canvas.scene!==scene||current(scene,control)!==enabled)throw Error("场景已切换或机关状态尚未确认。");
    return enabled;
  }finally{writing=false;}
}

export function landmarkMenu(make,getContext){
  const box=make("details","fvtt3d-details"),head=make("summary","","场景机关");
  const body=make("div","fvtt3d-landmark-list"),status=make("span");
  box.append(head,body,status);
  box.hidden=true;
  let scene,rows=[];
  function refresh(){
    const {game,canvas}=getContext();
    const here=game?.user?.isGM&&canvas?.ready&&game.socket?.connected?canvas.scene:null;
    if(here!==scene){box.open=false;scene=here;status.textContent="";body.replaceChildren();rows=[];}
    box.hidden=!controls[identify(scene)];
    if(!box.hidden&&box.open&&!writing)for(const row of rows)row();
  }
  function fill(){
    refresh();
    if(!box.open||box.hidden)return;
    const target=scene;
    body.replaceChildren();
    rows=[];
    for(const item of controls[identify(scene)]){
      const [key,name,on,off]=item,button=make("button");
      button.type="button";
      let next,doors;
      try{if(item[4])doors=doorsOf(scene,item[4]);}
      catch(e){status.textContent=e.message;continue;}
      const redraw=()=>{
        // The embedded collection mutates its existing documents in place.
        // A replaced/deleted door requires a fresh, validated lookup.
        if(doors&&typeof scene.walls.get==="function"&&doors.some(w=>scene.walls.get(w.id)!==w)){
          button.disabled=true;
          button.textContent=name+" · 请重新核对场景门";
          return;
        }
        const requested=doors ? !doors.every(w=>w.ds===1) : !current(scene,item);
        if(next!==requested){
          next=requested;
          button.textContent=name+" · "+(next?on:off);
        }
      };
      rows.push(redraw);
      redraw();
      button.onclick=async()=>{
        button.disabled=true;
        try{
          if(target!==scene)return;
          if(next!==current(scene,item)){
            await operateLandmark(getContext(),key,next,target);
            if(scene===target)status.textContent=name+"已更新";
          }
        }catch(e){if(scene===target)status.textContent=e.message;}
        if(scene===target)fill();
      };
      body.append(button);
    }
  }
  box.ontoggle=fill;
  return {box,refresh};
}
