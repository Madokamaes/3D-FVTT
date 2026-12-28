import {sceneKey,tokenCapabilities} from './actions.js';


export function groupSelection(view){
  const doc=view.root.ownerDocument,box=doc.createElement('div'),bar=doc.createElement('div');
  box.className='fvtt3d-select-box';
  bar.className='fvtt3d-group-actions';
  box.hidden=bar.hidden=true;
  view.stage.append(box,bar);
  const count=doc.createElement('strong');
  bar.append(count);
  let start,busy=false,signature;
  function context(){
    const ctx=view.getContext?.();
    if(ctx?.game?.user?.isGM && !ctx.gmVisionPreview && ctx.canvas?.ready && ctx.game.socket?.connected &&
      view.key && view.key===sceneKey(ctx) && view.key===view.snapshot?.key && !view.cameraFollow && !view.watchKey && !view.followedItem &&
      !view.templatePlacement && !view.targetMode && !view.snapshot.targetSelectorActive && !view.moveMode &&
      !view.selectionRunning && !view.busy && !view.parked && !view.closed && !view.entryGate && !view.failed)return ctx;
  }
  function valid(ctx,t){
    const obj=ctx.canvas.tokens.get(t?.id);
    return t && ctx.canvas.scene.tokens.get(t.id)===t && obj?.document===t && tokenCapabilities(ctx,t,false).canControl;
  }
  function selected(ctx){
    if(!ctx)return [];
    const docs=ctx.canvas.tokens.controlled.map(o=>o.document);
    return docs.every(t=>valid(ctx,t)&&view.snapshot.tokens.some(v=>v.id===t.id&&v.actions?.canControl))?docs:[];
  }
  function button(callback){
    const el=doc.createElement('button');
    el.type='button';
    el.onclick=()=>void run(callback);
    bar.append(el);
    return el;
  }
  function state(ctx,docs){
    const combat=ctx?.game.combats?.viewed;
    return JSON.stringify([view.key,combat?.id,docs.map(t=>[t.id,t.hidden,t.inCombat])]);
  }
  function sync(){
    const ctx=context(),docs=selected(ctx);
    bar.hidden=!docs.length;
    if(bar.hidden){signature=null;return;}
    signature=state(ctx,docs);
    count.textContent='已选 '+docs.length;
    fight.textContent=docs.every(t=>t.inCombat)?'移出战斗':'加入战斗';
    hide.textContent=docs.every(t=>t.hidden)?'显示棋子':'隐藏棋子';
    for(const b of [fight,hide,clear])b.disabled=busy;
  }
  async function run(action){
    const ctx=context(),docs=selected(ctx);
    if(busy||!docs.length||signature!==state(ctx,docs))return sync();
    busy=true;
    sync();
    try{
      void view.nativeTokenHud?.close();
      await action(ctx,docs);
    }catch(e){globalThis.ui?.notifications?.warn(e.message);}
    finally{busy=false;sync();view.stage.focus();}
  }
  const fight=button(({game,canvas},docs)=>{
    const combat=game.combats.viewed,Token=CONFIG.Token.documentClass;
    if(combat?.scene && combat.scene!==canvas.scene)throw Error('请先在遭遇栏切换到当前场景。');
    if(!docs.every(t=>t.inCombat))return Token.createCombatants(docs.filter(t=>!t.inCombat),{combat});
    if(!combat||docs.some(t=>{
      const rows=combat.combatants.filter(c=>c.tokenId===t.id);
      return rows.length!==1 || rows[0].sceneId!==canvas.scene.id;
    }))throw Error('选中棋子不全属于当前遭遇，请核对遭遇栏。');
    return Token.deleteCombatants(docs,{combat});
  });
  const hide=button(({canvas},docs)=>{
    const hidden=!docs.every(t=>t.hidden);
    return canvas.scene.updateEmbeddedDocuments('Token',docs.filter(t=>t.hidden!==hidden).map(t=>({_id:t.id,hidden})));
  });
  const clear=button(({canvas})=>canvas.tokens.releaseAll());
  clear.textContent='取消选择';
  for(const name of ['pointerdown','click','contextmenu'])bar.addEventListener(name,e=>e.stopPropagation());
  function choose(ctx,tokens,append=false){
    void view.nativeTokenHud?.close();
    if(!append)ctx.canvas.tokens.releaseAll();
    for(const t of tokens)if(valid(ctx,t))ctx.canvas.tokens.get(t.id).control({releaseOthers:false});
    sync();
  }
  function move(e,threshold){
    if(!start)return false;
    const dx=e.clientX-start.x,dy=e.clientY-start.y;
    if(box.hidden&&Math.hypot(dx,dy)<=threshold)return false;
    const r=view.stage.getBoundingClientRect();
    Object.assign(box.style,{left:Math.min(start.x,e.clientX)-r.left+'px',top:Math.min(start.y,e.clientY)-r.top+'px',
      width:Math.abs(dx)+'px',height:Math.abs(dy)+'px'});
    box.hidden=false;
    return true;
  }
  function cancel(){start=null;box.hidden=true;}
  return {
    sync,cancel,release(){
      if(busy||!context()||bar.hidden)return false;
      clear.click();
      return true;
    },get active(){return !!start;},
    has(key){
      const docs=selected(context());
      return docs.length>1&&docs.some(d=>d.id===view.snapshot.tokens.find(t=>t.key===key)?.id);
    },
    begin(e){
      const ctx=context();
      if(!busy&&ctx)start={x:e.clientX,y:e.clientY,scene:ctx.canvas.scene,append:e.shiftKey};
    },
    move,
    end(e,threshold){
      const from=start,drag=move(e,threshold);
      cancel();
      if(!drag)return false;
      const ctx=context();
      if(!ctx || ctx.canvas.scene!==from.scene || e.button!==0 || e.buttons)return true;
      const r=view.renderer.domElement.getBoundingClientRect(),hits=[];
      for(const token of view.snapshot.tokens){
        const mesh=view.meshes.get(token.key)?.group;
        if(!mesh?.visible || !token.actions?.canControl)continue;
        const pos=mesh.position.clone();
        if(Number.isFinite(view.levelClipHeight)&&pos.y>=view.levelClipHeight)continue;
        pos.y+=.6;
        pos.project(view.camera);
        if(![pos.x,pos.y,pos.z].every(v=>Math.abs(v)<=1))continue;
        const x=r.left+(pos.x+1)*r.width/2,y=r.top+(1-pos.y)*r.height/2;
        if((x-from.x)*(x-e.clientX)<=0 && (y-from.y)*(y-e.clientY)<=0)hits.push(from.scene.tokens.get(token.id));
      }
      choose(ctx,hits,from.append);
      return true;
    },
    dispose(){cancel();box.remove();bar.remove();}
  };
}
