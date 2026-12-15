import test from "node:test";
import assert from "node:assert/strict";
import {bindTargetKey} from "../src/target-key.js";
class Events {
 listeners=[];
 addEventListener(type,fn){this.listeners.push({type,fn});}
 removeEventListener(type,fn){this.listeners=this.listeners.filter(l=>l.type!==type||l.fn!==fn);}
 emit(type,props={}){const e={type,key:"t",code:"KeyT",clientX:20,clientY:40,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;},...props};for(const l of this.listeners)if(l.type===type)l.fn(e);return e;}
}
test("三维悬停 T/Shift+T、按住不重复、输入框与覆盖窗口不拦截",()=>{
 const win=new Events(),surface=new Events(),calls=[],body={},root={contains:e=>e===surface};
 let top=surface,enabled=true;const doc={body,activeElement:body,elementFromPoint:()=>top};
 const release=bindTargetKey(surface,root,p=>calls.push(p),{doc,win,enabled:()=>enabled});
 assert.equal(win.emit("keydown").stopped,undefined);
 surface.emit("pointermove");assert.equal(win.emit("keydown").stopped,true);
 win.emit("keydown",{repeat:true});win.emit("keyup");assert.equal(calls.length,1);
 win.emit("keydown",{shiftKey:true});assert.equal(calls[1].releaseOthers,false);
 assert.equal(calls[0].releaseOthers,true);
 for(const props of [{ctrlKey:true},{altKey:true},{metaKey:true},{isComposing:true},{target:{closest:()=>({})}}])
   assert.equal(win.emit("keydown",props).stopped,undefined);
 for(const name of [".fvtt3d-input-settings", ".fvtt3d-settings-content", ".fvtt3d-tool"]){
   const settingsTarget={closest:selector=>selector.includes(name)?{}:null};
   assert.equal(win.emit("keydown",{target:settingsTarget}).stopped,undefined);
 }
 top={};assert.equal(win.emit("keydown").stopped,undefined);top=surface;
 doc.activeElement={};assert.equal(win.emit("keydown").stopped,undefined);doc.activeElement=body;
 doc.activeElement={closest:()=>({})};assert.equal(win.emit("keydown").stopped,true);doc.activeElement=body;
 enabled=false;assert.equal(win.emit("keydown").stopped,undefined);enabled=true;
 surface.emit("pointerleave");assert.equal(win.emit("keydown").stopped,undefined);
 surface.emit("pointermove");win.emit("blur");assert.equal(win.emit("keydown").stopped,undefined);
 release();assert.equal(surface.listeners.length+win.listeners.length,0);
});

