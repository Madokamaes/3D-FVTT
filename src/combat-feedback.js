import { ATTACK_MODULE as ID } from './combat-loadout.js';
import { damageInk } from './combat-impact.js';

const allowed=(message,userId,{game,canvas})=>message.id && message.isContentVisible===true &&
  message.visible!==false && message.speaker?.scene===canvas.scene?.id && game.users.activeGM?.id===userId &&
  game.users.get(userId)?.isGM && (message.author?.id??message.author)===userId &&
  (!message.whisper?.length || message.whisper.includes(game.user.id));
const safe=(view,s)=>!view.closed && !view.parked && !view.failed && !view.windowControls?.collapsed &&
  !view.root?.ownerDocument?.hidden && s?.key===view.key && s.vision?.ready && !s.vision.withdrawing;

function groupImpacts(rows,snapshot) {
  const groups=new Map(), tokens=new Map(snapshot.tokens.map(t=>[t.id,t]));
  for (const r of rows.slice(0,128)) {
    const token=tokens.get(r?.token);
    if (!token || !Array.isArray(r?.parts) || !Array.isArray(r.notes)) continue;
    let g=groups.get(token.key);
    if (!g) groups.set(token.key,g={token,totals:new Map(),notes:new Set(),count:0});
    ++g.count;
    for (const p of r.parts.slice(0,16)) {
      const {type,value}=p ?? {};
      if (typeof type==='string' && Object.hasOwn(damageInk,type) && Number.isSafeInteger(value) && value>0 && value<1e9)
        g.totals.set(type,(g.totals.get(type)??0)+value);
    }
    for (const note of r.notes.slice(0,12)) if (typeof note==='string' && note.length>0 && note.length<=64)
      g.notes.add(note);
  }
  return groups;
}
const order=text=>text==='专注中断'?0:text==='重击'?1:['护盾术','豁免成功','豁免失败','未命中'].includes(text)?2:3;

// The message already carries the part breakdown the recipient may see.
// Only expand it on demand, without consulting any Actor's private traits.
export function renderImpactLog(message,html,getContext) {
  const rows=message.flags?.[ID]?.impacts;
  if (!message.author?.isGM || !message.isContentVisible || message.visible===false ||
    !Array.isArray(rows) || !rows.some(r=>r?.parts?.length || r?.notes?.length)) return;
  const content=html.querySelector('.message-content'),doc=html.ownerDocument;
  if (!content || content.querySelector('.fvtt3d-impact-log')) return;
  const detail=doc.createElement('details'), head=doc.createElement('summary');
  detail.className='fvtt3d-impact-log';head.textContent='查看分项结算';
  detail.append(head);content.append(detail);
  detail.ontoggle=()=>{
    while (detail.lastElementChild!==head && detail.lastElementChild) detail.lastElementChild.remove();
    if (!detail.open || !message.isContentVisible) return;
    const {game,canvas}=getContext();
    if (message.whisper?.length && !message.whisper.includes(game.user.id)) return;
    const ids=new Map();
    for (const r of rows.slice(0,128)) {
      if (!r?.token || !Array.isArray(r.parts) || !Array.isArray(r.notes)) continue;
      if (!ids.has(r.token)) ids.set(r.token,ids.size+1);
      const t=canvas.ready && message.speaker?.scene===canvas.scene?.id && canvas.tokens.get(r.token);
      const named=t && (game.user.isGM || t.visible && t.isVisible && !t.document.hidden && !t.document.isSecret &&
        (t.isOwner || [30,50].includes(t.document.displayName)));
      const line=doc.createElement('div'), name=doc.createElement('b');
      name.textContent=named?t.document.name:'目标 '+ids.get(r.token);
      line.append(name);
      for (const p of r.parts.slice(0,16)) {
        if (typeof p?.type!=='string' || !Object.hasOwn(damageInk,p.type) || !Number.isSafeInteger(p.value) || p.value<=0) continue;
        const span=doc.createElement('span'), [text,color]=damageInk[p.type];
        span.textContent=text+(['healing','temphp'].includes(p.type)?' +':' −')+p.value;
        span.style.color=color;line.append(span);
      }
      const note=r.notes.slice(0,12).filter(n=>typeof n==='string' && n.length<=64).join(' · ');
      if (note) line.append(doc.createTextNode(note));
      if (line.childNodes.length>1) detail.append(line);
    }
  };
}

// One transient group per recipient and message. No DOM work per die, no
// geometry reads on hidden tokens, and no animation loop outside the view.
export function combatFeedback(view,Vector3) {
  const doc=view.root.ownerDocument, origin=new Vector3(), live=[], seen=new Set();
  const layer=doc.createElement('div');
  layer.className='fvtt3d-combat-numbers';
  layer.setAttribute('aria-live','off');
  view.stage.append(layer);
  const reduce=doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const remove=i=>live.splice(i,1)[0].node.remove();
  function clear() {
    live.length=0;layer.replaceChildren();
  }
  function receive(message,userId,ctx,snapshot) {
    const data=message.flags?.[ID];
    if (!Array.isArray(data?.impacts) || !data.impacts.length || !safe(view,snapshot) || !allowed(message,userId,ctx)
      || seen.has(message.id)) return;
    seen.add(message.id);
    if (seen.size>256) seen.delete(seen.values().next().value);
    const groups=groupImpacts(data.impacts,snapshot);
    const eventId=data.spatialRelease?'spatial:'+data.spatialRelease.id:data.technique?'technique:'+data.technique.id:'message:'+message.id;
    for (const {token,totals,notes,count} of groups.values()) {
      if (!totals.size && !notes.size) continue;
      const node=doc.createElement('div');node.className='fvtt3d-combat-pop';node.hidden=true;
      const labels=[...notes].sort((a,b)=>order(a)-order(b));
      if (count>1) labels.unshift(count+' 段');
      if (labels.length) {
        const small=doc.createElement('small');
        small.textContent=labels.slice(0,3).join(' · ');
        node.append(small);
      }
      for (const [type,value] of totals) {
        const [label,color]=damageInk[type], span=doc.createElement('span'), name=doc.createElement('em');
        const heal=type==='healing' || type==='temphp';
        span.style.color=color;span.dataset.damage=type;
        span.textContent=(heal?'+':'−')+value;
        name.textContent=label;span.append(name);node.append(span);
      }
      if (notes.has('重击')) node.classList.add('critical');
      if (!totals.size) node.classList.add('verdict');
      const now=performance.now();
      while (live.length>=48) remove(0);
      const previous=live.filter(r=>r.key===token.key);
      if (previous.length>=3) remove(live.indexOf(previous[0]));
      for (const r of previous) r.offset+=26+Math.min(3,totals.size)*18;
      layer.append(node);
      live.push({node,key:token.key,tokenId:token.id,scene:snapshot.key,offset:0,now,eventId,
        height:token.model?.height??1.5,delay:data.attackResult?.target?440:data.spatialRelease?300:0});
    }
  }
  function project(width,height) {
    if (!live.length) return;
    const s=view.snapshot, now=performance.now();
    if (!safe(view,s)) return clear();
    for (let i=live.length-1;i>=0;i--) {
      const r=live[i], mesh=view.meshes.get(r.key);
      if (!mesh?.group.visible || s.key!==r.scene || !s.tokens.some(t=>t.key===r.key && t.id===r.tokenId) ||
        Number.isFinite(view.levelClipHeight) && mesh.group.position.y>view.levelClipHeight+.01) {remove(i);continue;}
      if (!r.scheduled) {
        const fx=view.combatEffects?.effects.find(e=>e.event.id===r.eventId);
        const exact=fx?.visual?.flight?.impact ?? fx?.group?.userData?.arrowImpact ??
          (fx?.event.effect==='fireball' ? .86 : fx?.cues?.find(c=>/hit|impact|strike/.test(c.name))?.at);
        if (Number.isFinite(exact)) r.delay=Math.min(1800,1000*exact);
        r.scheduled=true;
      }
      const elapsed=now-r.now-r.delay;
      if (elapsed<0) continue;
      if (elapsed>=1650) {remove(i);continue;}
      origin.copy(mesh.group.position);origin.y+=r.height;origin.project(view.camera);
      r.node.hidden=origin.z<-1 || origin.z>1 || Math.abs(origin.x)>1 || Math.abs(origin.y)>1;
      if (r.node.hidden) continue;
      const rise=reduce?0:Math.sqrt(elapsed/1650)*45;
      const x=Math.round((1+origin.x)*width*.5);
      const y=Math.round((1-origin.y)*height*.5-38-rise-r.offset);
      const scale=reduce?1:1+Math.sin(Math.min(1,elapsed/230)*Math.PI)*.17;
      r.node.style.transform='translate3d('+x+'px,'+Math.max(62,y)+'px,0) translate(-50%,-100%) scale('+scale.toFixed(3)+')';
      r.node.style.opacity=String(Math.min(1,(1650-elapsed)/430));
    }
  }
  return {receive,project,clear,dispose(){clear();seen.clear();layer.remove();}};
}
