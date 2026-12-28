import { BufferGeometry, Line, LineBasicMaterial, Vector3 } from 'three';
import { poseStamp } from './basic-attack.js';
import { jumpArc } from './combat-motion.js';
import { previewHeadVisible } from './movement-preview.js';

export function pickJump(view,state,{current,sync,command,clear,onClose}) {
  const {turn,ctx}=state, {source}=turn, doc=source.document;
  const start=poseStamp(source), scene=view.key, f=view.snapshot.coordinateFrame;
  const line=new Line(new BufferGeometry(),new LineBasicMaterial({color:0xffd17e,transparent:true,opacity:.94,depthWrite:false}));
  line.frustumCulled=false;line.visible=false;line.raycast=()=>{};
  view.scene.add(line);
  const win=view.root.ownerDocument.defaultView;
  let point,layer=0,destination,frame,ended=false;
  const live=()=>!ended && !view.closed && !view.parked && view.key===scene && view.templatePlacement===session &&
    start===poseStamp(source) && current()?.turn?.stamp===turn.stamp && !ctx.game.paused;
  function finish(text) {
    if (ended) return;
    ended=true;
    if (frame) win.cancelAnimationFrame(frame);
    line.removeFromParent();line.geometry.dispose();line.material.dispose();
    view.clearTeleportPreview?.();
    if (view.templatePlacement===session) view.templatePlacement=null;
    view.stage.classList.remove('placing-template');
    view.cameraKeyboard?.clear();view.tap?.cancel();view.rightTap?.cancel();
    onClose();
    if (!view.closed) {view.refreshSelection();sync();view.actionNote.textContent=text;}
  }
  function draw() {
    frame=null;
    if (!live()) return finish('当前人物或回合已改变，已取消跳跃');
    line.visible=false;destination=null;
    view.clearTeleportPreview?.();
    if (!point) return;
    const layers=view.teleportPoint(point,ctx,{elevation:doc.elevation,layers:true}) ?? [];
    const p=layers[layer%layers.length];
    if (!p || !previewHeadVisible(view.snapshot,[(p.x-f.sceneX)/f.size,(p.y-f.sceneY)/f.size])) {
      view.actionNote.textContent='请选择视野内的落脚点';return;
    }
    const to={x:Math.round(p.x-doc.width*f.size/2),y:Math.round(p.y-doc.height*f.size/2),elevation:p.elevation};
    try {
      const arc=jumpArc(ctx,current().turn,to,false);
      if (view.snapshot.environment?.geometryAllowed && !view.snapshot.environment.geometryMasked) {
        const points=[doc._source??doc,...arc.path].map(a=>new Vector3((a.x-f.sceneX)/f.size+doc.width/2,
          (a.elevation-f.baseElevation)/f.distance+.1,(a.y-f.sceneY)/f.size+doc.height/2));
        line.geometry.dispose();line.geometry=new BufferGeometry().setFromPoints(points);line.visible=true;
      }
      destination=to;
      const message=(arc.vault?'跳跃术':arc.running?'助跑跳跃':'原地跳跃')+' · 预计消耗 '+Number(arc.cost.toFixed(2))+' '+f.units+
        ' · 左键确认，GM 复核路径与借机攻击 · Z 换层 · 右键取消';
      view.showTeleportPreview(p,{valid:true,message,token:state.selected});
    } catch (error) {view.showTeleportPreview(p,{valid:false,message:error.message,token:state.selected});}
  }
  function schedule(){if (!ended && !frame) frame=win.requestAnimationFrame(draw);}
  const session={
    move:p=>{point=p;layer=0;schedule();},lock(){},
    key:e=>{if (e.code!=='KeyZ') return false;layer++;schedule();return true;},
    cancel:()=>finish('已取消跳跃'),refresh:()=>{if (!live()) finish('已取消跳跃');},
    confirm:p=>{
      if (!live()) return;
      if (frame) {win.cancelAnimationFrame(frame);draw();}
      if (!destination) return;
      const goal=destination;
      finish('正在确认跳跃路线…');
      void command(async fresh=>{
        if (fresh.turn?.stamp!==turn.stamp || fresh.turn.source!==source) throw Error('回合已改变');
        await view.actions.settleMovement(doc);
        return ctx.attacks.submit({kind:'tactic',key:'jump',turn:turn.stamp,previous:turn.previous?.id??'',
          actor:start,position:start,destination:goal});
      });
    }
  };
  clear();view.pauseInteractions?.();view.cameraKeyboard?.clear();view.actions?.cancelTravel?.();
  view.templatePlacement=session;view.stage.classList.add('placing-template');
  view.refreshSelection();sync();view.stage.focus();
  view.actionNote.textContent='指向跳跃落点 · Z 切换楼层 · 右键或 Esc 取消';
  return session;
}
