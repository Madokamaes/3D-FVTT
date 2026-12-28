import { templateVolume, VOLUME_FLAG, directionalVolume } from './template-volume.js';

// Placement and rendering must use the same native template plane. Picking the
// ground and drawing an elevated template moves its visible origin off the ray.
export function templateElevation(object, {distance=5,baseElevation=0}={}) {
  if(![distance,baseElevation].every(Number.isFinite)||distance<=0)return null;
  const elevation=object?.document?.elevation;
  return ((Number.isFinite(elevation)?elevation:baseElevation)-baseElevation)/distance;
}

const circle = Array.from({length:64},(_,i)=>[Math.cos(i*Math.PI/32),Math.sin(i*Math.PI/32)]);

// Project the native PIXI shape and any explicitly tagged volume. Display
// meshes never select targets; the volume bridge supplements native targeting.
export function templateFootprint(object, {sceneX=0,sceneY=0,size=100,distance=5,baseElevation=0}={}) {
  const d=object?.document,s=object?.shape;
  if(!d||!s||![d.x,d.y,sceneX,sceneY,size,distance,baseElevation].every(Number.isFinite)||size<=0||distance<=0)return null;
  let points;
  if(Array.isArray(s.points)&&s.points.length>=6&&s.points.length<=2048&&s.points.length%2===0) {
    points=Array.from({length:s.points.length/2},(_,i)=>[s.points[i*2],s.points[i*2+1]]);
  } else if([s.x,s.y,s.radius].every(Number.isFinite)&&s.radius>0) {
    points=circle.map(([x,y])=>[s.x+x*s.radius,s.y+y*s.radius]);
  } else if([s.x,s.y,s.width,s.height].every(Number.isFinite)&&s.width>0&&s.height>0) {
    points=[[s.x,s.y],[s.x+s.width,s.y],[s.x+s.width,s.y+s.height],[s.x,s.y+s.height]];
  } else return null;
  if(!points.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y)))return null;
  const volume=templateVolume(object,{sceneX,sceneY,size,distance,baseElevation});
  return {id:d.id??"preview",points:points.map(([x,y])=>[(d.x+x-sceneX)/size,(d.y+y-sceneY)/size]),
    elevation:templateElevation(object,{distance,baseElevation}),...(volume?{volume}:{})};
}

export function templateEvent(point={},extra={}) {
  return {stopPropagation(){},preventDefault(){},interactionData:{},button:0,
    data:{getLocalPosition:()=>({x:point.x,y:point.y})},getLocalPosition:()=>({x:point.x,y:point.y}),...extra};
}

// Drive the *existing* AbilityTemplate preview callbacks, including Midi's
// wrappers. No document creation, target or dice implementation lives here.
export function createTemplatePlacement({template,toPoint,isCurrent,onError=()=>{},
  canAdjustSpatialAim=()=>false,onSpatialAimChange=()=>{},validateSpatialAim=()=>{},
  delay=ms=>new Promise(resolve=>setTimeout(resolve,ms)),frame=()=>new Promise(resolve=>requestAnimationFrame(resolve))}) {
  let disposed=false,ending=false,confirming=false,lastPoint=null;
  // PIXI listens for pointermove on document in the capture phase, even when
  // the DOM target is our 3D canvas. Native drawPreview also listens on its 2D
  // stage, so that event would otherwise move this same template using 2D
  // coordinates and consume the native/Midi 20ms throttle before our raycast.
  // Install BEFORE drawPreview binds its callbacks. Only this instance/session
  // is gated; the original methods (including all Midi wrappers) still run.
  const events=new WeakSet(),restore=[];
  const eventFor=(point,extra)=>{const event=templateEvent(point,extra);events.add(event);return event;};
  try {
    for(const name of ["_onMovePlacement","_onConfirmPlacement","_onRotatePlacement","_onCancelPlacement"]) {
      const original=template[name];if(typeof original!=="function")continue;
      const descriptor=Object.getOwnPropertyDescriptor(template,name);
      const gated=function(event,...args){
        if(disposed)return;
        // Native cancellation (including external close/abort) remains valid.
        // Lock immediately: _finishPlacement can await a sheet animation, and a
        // 3D click during that wait must never confirm the cancelled template.
        if(name==="_onCancelPlacement") {
          if(ending)return;
          ending=true;
          return original.call(this,event,...args);
        }
        if(events.has(event))return original.call(this,event,...args);
      };
      Object.defineProperty(template,name,{configurable:true,writable:true,value:gated});
      restore.push(()=>{
        // Do not overwrite a replacement installed by another module later.
        if(Object.getOwnPropertyDescriptor(template,name)?.value!==gated)return;
        if(descriptor)Object.defineProperty(template,name,descriptor);else delete template[name];
      });
    }
  } catch(error) {for(const reset of restore.reverse())reset();throw error;}
  const valid=()=>!disposed&&!ending&&isCurrent();
  const move=screen=>{
    if(!valid()){if(!disposed&&!ending)void cancel();return false;}
    if(confirming)return false;
    const point=toPoint(screen);if(!point)return false;
    try{lastPoint=point;template._onMovePlacement(eventFor(point));return true;}
    catch(error){onError(error);void cancel();return false;}
  };
  const cancel=async()=>{
    if(disposed||ending)return;
    try{await template._onCancelPlacement(templateEvent(lastPoint??{x:0,y:0}));}catch(error){onError(error);}
  };
  const spatialAim=()=>{
    const d=template.document,p=d?.flags?.[VOLUME_FLAG]?.volume;
    if(p?.version!==1||p.invalidOrigin||!Number.isFinite(d.elevation))return null;
    return {elevation:d.elevation,pitch:p.pitch??0,canPitch:directionalVolume(p.kind),canElevate:template.activity?.range?.units!=='self'};
  };
  return {
    get spatialAim(){return spatialAim();},
    setSpatialAim({elevation,pitch}={}){
      if(!valid()||confirming||!canAdjustSpatialAim())return false;
      const aim=spatialAim();if(!aim)return false;
      elevation??=aim.elevation;pitch??=aim.pitch;
      if(!Number.isFinite(elevation)||Math.abs(elevation)>1e6||!Number.isFinite(pitch)
        ||Math.abs(pitch)>90||(!aim.canPitch&&pitch!==0)||(!aim.canElevate&&elevation!==aim.elevation))return false;
      try { if(elevation!==aim.elevation)validateSpatialAim({elevation,pitch}); }
      catch(error){onError(error);return false;}
      try{
        template.document.updateSource({elevation,[`flags.${VOLUME_FLAG}.volume.anchorElevation`]:elevation,
          [`flags.${VOLUME_FLAG}.volume.pitch`]:pitch,
          ...(elevation!==aim.elevation?{[`flags.${VOLUME_FLAG}.volume.spatialElevationAdjusted`]:true}:{})});
        template.renderFlags?.set?.({refreshPosition:true,refreshShape:true});
        template.refresh?.();onSpatialAimChange(spatialAim());return true;
      }catch(error){onError(error);void cancel();return false;}
    },
    move,
    async confirm(screen){
      if(!valid()){await cancel();return;}
      if(confirming)return;
      const point=toPoint(screen);if(!point)return;
      confirming=true;
      try {
        // The native system/Midi throttles movement at 20ms. Let the final
        // pointer position and native refresh/auto-target hooks settle first.
        await delay(25);if(!valid()){await cancel();return;}
        lastPoint=point;template._onMovePlacement(eventFor(point));
        await frame();await frame();if(!valid()){await cancel();return;}
        ending=true;
        await template._onConfirmPlacement(eventFor(point));
      } catch(error){ending=false;await cancel();onError(error);}
      finally{confirming=false;}
    },
    rotate(event){if(valid()&&!confirming)template._onRotatePlacement(eventFor(lastPoint??{},
      {deltaY:event.deltaY,shiftKey:event.shiftKey,ctrlKey:event.ctrlKey}));},
    cancel,
    dispose(){if(disposed)return;disposed=true;for(const reset of restore.reverse())reset();},
    get ending(){return ending;}
  };
}

export function spellMeasurement(doc) {
  const flags=doc?.flags, volume=flags?.[VOLUME_FLAG]?.volume;
  return !!(flags?.dnd5e?.origin || volume?.unified || volume?.cast);
}

export function installTemplateBridge({hooks,getView,getContext}) {
  // Only suppress the local PIXI drawing. Midi still needs visible, shape,
  // document and author, and an ongoing area may outlive the caster's turn.
  const muted=new WeakMap();
  function syncDrawing(object) {
    if (!object || object.isPreview || !object.document?.id) return;
    const canvas=getContext()?.canvas;
    if (object.document.parent!==canvas?.scene) return;
    const mute=spellMeasurement(object.document) && canvas.templates?.active!==true;
    for (const part of [object,canvas.interface?.grid?.getHighlightLayer?.(object.highlightId)]) {
      if (!part) continue;
      if (mute) {
        if (!muted.has(part)) muted.set(part,part.renderable);
        part.renderable=false;
      } else if (muted.has(part)) {
        part.renderable=muted.get(part);muted.delete(part);
      }
    }
  }
  const syncLayer=()=>{for (const object of getContext()?.canvas?.templates?.placeables??[]) syncDrawing(object);};
  const drawings=['refreshMeasuredTemplate','drawMeasuredTemplate','activateCanvasLayer','deactivateTemplateLayer','canvasReady']
    .map(name=>[name,hooks.on(name,name.endsWith('MeasuredTemplate')?syncDrawing:syncLayer)]);
  const patched=new WeakSet();
  const id=hooks.on("dnd5e.createActivityTemplate",(_activity,templates)=>{
    for(const template of templates??[]) {
      if(patched.has(template)||typeof template.drawPreview!=="function")continue;
      patched.add(template);const draw=template.drawPreview;
      template.drawPreview=function(...args){
        const view=getView(),ctx=getContext();
        if(!view||view.closed||view.failed||view.windowControls?.collapsed||!ctx.canvas?.ready
          ||ctx.canvas.scene!==this.document?.parent||!ctx.game?.user?.can?.("TEMPLATE_CREATE"))return draw.apply(this,args);
        return view.runTemplatePreview(this,()=>draw.apply(this,args),ctx);
      };
    }
  });
  return ()=>{
    hooks.off("dnd5e.createActivityTemplate",id);
    for(const [name,key] of drawings)hooks.off(name,key);
    const canvas=getContext()?.canvas;
    for(const t of canvas?.templates?.placeables??[])for(const part of [t,canvas.interface?.grid?.getHighlightLayer?.(t.highlightId)])
      if(muted.has(part))part.renderable=muted.get(part);
  };
}
