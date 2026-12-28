// Narrow synchronous polygon-query adapter around an explicitly authorized
// token route. It preserves the native backend and does not alter live Tokens.
// Wall Height 7.0.8 otherwise reads the live document's elevation for every
// future waypoint. Its b/t writes land on a local facade in this adapter.
const installed=new WeakMap();
// Our own submission scope can open and close between planning slices.
// Only unwrap the exact live adapter. A foreign replacement revokes the edge.
export function watchAerialBackend(context){
  const get=ctx=>(ctx.CONFIG??globalThis.CONFIG)?.Canvas?.polygonBackends?.move;
  const backend=get(context), original=installed.get(backend)?.original??backend?.testCollision;
  return ctx=>get(ctx)===backend && typeof original==='function' &&
    (installed.has(backend) ? installed.get(backend).wrapper===backend.testCollision && installed.get(backend).original===original
      : backend.testCollision===original);
}
const onSegment=(point,a,b)=>{
  const v=[b.x-a.x,b.y-a.y,b.elevation-a.elevation],p=[point.x-a.x,point.y-a.y,point.elevation-a.elevation];
  const axis=v.reduce((best,n,i)=>Math.abs(n)>Math.abs(v[best])?i:best,0);
  const t=Math.abs(v[axis])>1e-8?p[axis]/v[axis]:0;
  return t>=-0.001&&t<=1.001&&p.every((n,i)=>Math.abs(n-v[i]*t)<=(i===2?0.01:2.1));
};
function facade(target,overrides,writable=new Set()){
  return new Proxy(target,{get(object,key){if(overrides.has(key))return overrides.get(key);const value=Reflect.get(object,key,object);return typeof value==='function'?value.bind(object):value;},
    set(object,key,value){if(!writable.has(key))return false;overrides.set(key,value);return true;},
    defineProperty(){return false;},deleteProperty(){return false;}});
}
export function authorizeAerialCollision(context,token,segments,bodyHeight,stillAllowed){
  const backend=(context.CONFIG??globalThis.CONFIG)?.Canvas?.polygonBackends?.move;
  if(!backend||typeof backend.testCollision!=='function')throw new Error('原生三维碰撞适配接口不可用');
  let state=installed.get(backend);
  if(!state){
    const descriptor=Object.getOwnPropertyDescriptor(backend,'testCollision'),original=backend.testCollision;
    if(descriptor?.configurable===false||(!descriptor&&!Object.isExtensible(backend)))throw new Error('原生碰撞接口被其他模组锁定');
    state={scopes:new Map(),original,descriptor,enabled:true};
    state.wrapper=function(origin,destination,config={}){
      const object=config.source?.object,scopes=state.scopes.get(object);
      const scope=config.type==='move'&&scopes?.find(s=>s.segments.some(([a,b])=>onSegment(origin,a,b)&&onSegment(destination,a,b)));
      if(!state.enabled||!scope)return original.call(this,origin,destination,config);
      if(scope.stillAllowed()!==true)throw new Error('飞行能力、场景或权限在移动过程中已变化');
      const bottom=Math.min(origin.elevation,destination.elevation),top=Math.max(origin.elevation,destination.elevation)+scope.bodyHeight;
      if(!Number.isFinite(bottom)||!Number.isFinite(top))throw new Error('原生三维路段高程无效');
      const local=facade(object,new Map([['b',bottom],['t',top]]),new Set(['b','t']));
      const source=facade(config.source,new Map([['object',local]]));
      return original.call(this,{...origin,b:bottom,t:top},destination,{...config,source,b:bottom,t:top});
    };
    Object.defineProperty(backend,'testCollision',{configurable:true,writable:true,value:state.wrapper});installed.set(backend,state);
  }
  const scope={segments:segments.map(pair=>pair.map(p=>({...p}))),bodyHeight,stillAllowed};
  const scopes=state.scopes.get(token)??[];scopes.push(scope);state.scopes.set(token,scopes);
  let released=false;
  return ()=>{
    if(released)return;released=true;const i=scopes.indexOf(scope);if(i>=0)scopes.splice(i,1);
    if(!scopes.length)state.scopes.delete(token);
    if(state.scopes.size)return;
    state.enabled=false;
    if(backend.testCollision===state.wrapper){if(state.descriptor)Object.defineProperty(backend,'testCollision',state.descriptor);else delete backend.testCollision;}
    installed.delete(backend);
  };
}
