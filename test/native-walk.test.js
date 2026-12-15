import test from "node:test";
import assert from "node:assert/strict";
import {Group,Vector3} from "three";
import {projectSnapshot} from "../src/state.js";
import {projectMovement} from "../src/movement-visuals.js";
import {projectNativeWalk,NativeWalkPose} from "../src/native-walk.js";
import {ThreeView} from "../src/view.js";
import {createCharacterAnimator} from "../src/character-animation.js";

function fixture(){
  const walk={id:"move-1",method:"api",passed:{waypoints:[{action:"walk"}]}};
  const doc={id:"t",parent:{id:"s"},x:100,y:100,width:1,height:1,elevation:0,movement:walk};
  Object.defineProperty(doc,"_source",{get(){assert.fail("masked view must not read the committed destination");}});
  const point={visible:true,isVisible:true,movementAnimationName:"movement",movementAnimationPromise:Promise.resolve(),
    animationContexts:new Map([["movement",{duration:800,to:{x:900},chain:[]} ]])};
  const ctx={game:{world:{id:"w"},user:{id:"p",isGM:false},socket:{connected:true}},
    visionReader:{read:()=>({mode:"masked",ready:true}),clear(){}},canvas:{ready:true,scene:{id:"s",tokenVision:true,
      grid:{size:100,distance:5},tokens:[doc]},dimensions:{sceneWidth:1200,sceneHeight:1000},tokens:{get:()=>point}}};
  return {doc,point,ctx};
}

test("玩家可见原生移动只导出动作标记，仍拒绝完整路径；遮挡/隐藏/断线立即撤回",()=>{
  const f=fixture(),s=projectSnapshot(f.ctx);
  assert.equal(s.environment.geometryAllowed,false);assert.equal(s.environment.geometryMasked,true);
  assert.deepEqual(s.tokens[0].nativeWalk,{id:"move-1"});assert.deepEqual(s.tokens[0].position,[1.5,0,1.5]);
  assert.equal(projectMovement(f.doc,f.doc.movement,{},f.ctx,s),null);
  f.point.isVisible=false;assert.equal(projectSnapshot(f.ctx).tokens.length,0);
  f.point.isVisible=true;f.doc.hidden=true;assert.equal(projectSnapshot(f.ctx).tokens.length,0);
  f.doc.hidden=false;f.ctx.game.socket.connected=false;assert.equal(projectSnapshot(f.ctx).tokens.length,0);
});

test("旋转、瞬移、飞行、撤销、无原生动画不能误放行走，过渡等待也不投影后续路径",()=>{
  for(const change of [f=>f.doc.movement.method="undo",f=>f.doc.movement.passed.waypoints[0].action="teleport",
    f=>f.doc.movement.passed.waypoints[0].action="fly",f=>f.point.movementAnimationPromise=null,
    f=>f.point.animationContexts.get("movement").to={rotation:90},f=>f.doc.movement.updateOptions={animate:false}]){
    const f=fixture();change(f);assert.equal(projectNativeWalk(f.doc,f.point),null);
  }
  const f=fixture(),current=f.point.animationContexts.get("movement");
  Object.defineProperty(current.to,"x",{get(){assert.fail("must not read endpoint coordinates");}});
  Object.defineProperty(current,"chain",{get(){assert.fail("must not read future animation chain");}});
  assert.deepEqual(projectNativeWalk(f.doc,f.point),{id:"move-1"});
});



test("缺少后续帧会停止迈步；重复状态刷新不会在步行中间清除姿势",()=>{
  const pose=new NativeWalkPose(),walking={id:"a"};
  pose.observe([0,0,0],walking,0);pose.observe([.1,0,0],walking,20);
  pose.observe([.1,0,0],walking,21);assert.equal(pose.update(.02).done,false);
  assert.equal(pose.update(.2).done,true);assert.equal(pose.update(.02),null);
  pose.observe([20,0,0],walking,60);assert.equal(pose.active,false);
});
