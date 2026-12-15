import * as T from 'three';

// Presentation-only exceptions. A public recipient is a location for a brief
// contact attempt, never evidence of a save, healing, detection or applied buff.
const ROUTES = Object.freeze({
  bless: ['bless', 'aura'], aid: ['heal', 'aura'], guidance: ['bless', 'aura'],
  heroism: ['bless', 'aura'], sanctuary: ['protection', 'aura'],
  'detect-magic': ['divination', 'rune'], haste: ['bless', 'aura'], bane: ['charm', 'aura']
});
export const SUPPORT_SPELL_IDS = Object.freeze(Object.keys(ROUTES));
export function supportSpellId(event) {
  const id = event?.spellId;
  const route = typeof id === 'string' && Object.hasOwn(ROUTES, id) ? ROUTES[id] : null;
  return route && route[0] === event.effect && route[1] === event.visualVariant ? id : null;
}
const clamp = n => Math.max(0, Math.min(1, n));
const smooth = n => { const u = clamp(n); return u * u * (3 - 2 * u); };
const DESIGNS = {
  bless: {color:0xc79745, hot:0xffedbb, contact:.24, span:1.15, alpha:.78},
  aid: {color:0x739b82, hot:0xe7d8a8, contact:.28, span:1.05, alpha:.55},
  guidance: {color:0xbab879, hot:0xfaf5cc, contact:.20, span:.92, alpha:.78},
  heroism: {color:0xd29053, hot:0xffdfad, contact:.30, span:1.32, alpha:.59},
  sanctuary: {color:0x87a6bd, hot:0xe5e6dd, contact:.26, span:1.26, alpha:.40},
  'detect-magic': {color:0x7d9fae, hot:0xd4e9e6, contact:.10, span:1.28, alpha:.74},
  haste: {color:0x78abb6, hot:0xd8f5ee, contact:.18, span:.82, alpha:.78},
  bane: {color:0x9f3a4c, hot:0xe7a48a, contact:.24, span:.94, alpha:.70}
};

// One immutable indexed geometry per layer, including all eight recipients.
// Authored phase/UV/anchor attributes allow local, absolute-age shader motion.
// No per-frame arrays, meshes, materials, instance matrices or CPU deformation.
function builder() { return {p:[], uv:[], part:[], anchor:[], indices:[]}; }
function vertex(b, p, uv, part, anchor) {
  b.p.push(...p); b.uv.push(...uv); b.part.push(part); b.anchor.push(...anchor);
}
function strip(b, path, width, steps, part, anchor, side = [1,0,0]) {
  const base = b.p.length / 3;
  for (let i=0;i<=steps;i++) {
    const t=i/steps, p=path(t), w=width*(.45+.55*Math.sin(t*Math.PI));
    vertex(b,[p[0]-side[0]*w/2,p[1]-side[1]*w/2,p[2]-side[2]*w/2],[t,0],part,anchor);
    vertex(b,[p[0]+side[0]*w/2,p[1]+side[1]*w/2,p[2]+side[2]*w/2],[t,1],part,anchor);
    if(i){const n=base+i*2;b.indices.push(n-2,n,n-1,n,n+1,n-1);}
  }
}
function stroke(b, points, width, steps, part, anchor) {
  // Interpolate within the supplied artistic path, never toward a world target.
  strip(b,t=>{const u=t*(points.length-1), i=Math.min(points.length-2,Math.floor(u)), v=u-i;
    return points[i].map((n,j)=>n+(points[i+1][j]-n)*v);},width,steps,part,anchor,[.45,1,.14]);
}
function geometry(b) {
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
  g.setAttribute('supportUv',new T.Float32BufferAttribute(b.uv,2));
  g.setAttribute('supportPart',new T.Float32BufferAttribute(b.part,1));
  g.setAttribute('supportAnchor',new T.Float32BufferAttribute(b.anchor,3));
  g.setIndex(b.indices);g.computeVertexNormals();return g;
}
function shape(b,id,anchor,small) {
  const n=small?8:18;
  if(id==='bless') {
    for(let p=0;p<2;p++) {
      const path=t=>{const s=p?1:-1;return[s*(.40*Math.sin(t*Math.PI*1.6)+.10),.12+t*1.36,.22+Math.sin(t*5+p*2.5)*.24];};
      strip(b,path,.080,n,p,anchor);
      if(!small)strip(b,path,.21,n,10+p,anchor);
    }
    for(let p=0;p<(small?3:7);p++) {
      const x=(p%2?1:-1)*(.33+(p%3)*.10),y=.64+p*.12,z=.25+(p%3)*.07;
      stroke(b,[[x-.035,y,z],[x+.035,y+.032,z+.02]],.024,1,2+p,anchor);
      if(!small)stroke(b,[[x+.020,y-.024,z],[x-.020,y+.054,z+.02]],.013,1,2+p,anchor);
    }
  } else if(id==='aid') {
    for(let p=0;p<3;p++) {
      const path=t=>{const bow=Math.sin(t*Math.PI);return[(t-.5)*(1.02-p*.09)+(p-1)*.13,.29+p*.24+bow*.075,.18+(p-1)*.13+bow*.24];};
      strip(b,path,.16,small?6:14,p,anchor,[0,1,.35]);
      if(!small)strip(b,path,.27,14,10+p,anchor,[0,1,.35]);
    }
  } else if(id==='guidance') {
    const path=[[-.61,.65,.34],[-.17,.97,.48],[.42,.86,.38]];
    stroke(b,path,.083,small?4:10,0,anchor);
    if(!small)stroke(b,path,.21,10,10,anchor);
    stroke(b,[[.49,1.04,.32],[.47,1.22,.36],[.24,1.20,.42]],.057,small?2:5,1,anchor);
    if(!small)stroke(b,[[-.21,1.14,.40],[-.10,1.24,.41]],.023,2,2,anchor);
  } else if(id==='heroism') {
    const crown=t=>{const a=(t-.5)*Math.PI*1.25;return[Math.sin(a)*.65,.88+Math.cos(a)*.35,.48*Math.cos(a)];};
    strip(b,crown,.20,n,0,anchor,[0,1,.10]);
    for(const edge of [-1,1])strip(b,t=>{const p=crown(t),half=.10*(.45+.55*Math.sin(t*Math.PI));return[p[0],p[1]+edge*half,p[2]+edge*half*.10+.004];},.027,n,20,anchor,[0,1,.10]);
    for(let p=1;p<=2;p++) {
      const tail=t=>[(p===1?-1:1)*(.47+.12*Math.sin(t*3)),.88-t*.64,.26+Math.sin(t*3)*.16];
      strip(b,tail,.15,small?5:12,p,anchor);
      for(const edge of (small?[p===1?-1:1]:[-1,1]))strip(b,t=>{const q=tail(t),half=.075*(.45+.55*Math.sin(t*Math.PI));return[q[0]+edge*half,q[1],q[2]+.004];},.024,small?5:12,20+p,anchor);
    }
  } else if(id==='sanctuary') {
    for(let p=0;p<2;p++)strip(b,t=>[(p?1:-1)*(.55+.035*Math.sin(t*5)),.12+t*1.48,.21+Math.cos(t*4+p)*.095],.34,n,p,anchor);
    if(!small)for(let p=0;p<2;p++)strip(b,t=>[(p?1:-1)*.68,.20+t*1.24,.19+Math.cos(t*4+p)*.095],.020,12,2+p,anchor);
  } else if(id==='detect-magic') {
    for(let p=0;p<3;p++) {
      const x=(p-1)*.43,y=.53+(p%2)*.33,z=.24+(p-1)*.19;
      const path=[[x-.15,y,z],[x-.065,y+.33,z+.10],[x+.17,y+.18,z+.17],[x+.075,y-.09,z+.03]];
      stroke(b,path,.065,small?4:12,p,anchor);
      if(!small)stroke(b,path,.18,12,10+p,anchor);
    }
    if(!small)stroke(b,[[-.27,.42,.24],[.25,.42,.24]],.024,4,3,anchor);
  } else if(id==='haste') {
    for(let p=0;p<(small?3:5);p++) {
      const y=.33+p*.23,z=.29+(p%2)*.19;
      const path=[[-.96+(p%2)*.14,y,z],[-.23,y+.045,z+.10],[.67-(p%2)*.11,y,z]];
      stroke(b,path,p%2?.044:.069,small?3:7,p,anchor);
      if(!small)stroke(b,path,.18,7,10+p,anchor);
    }
  } else if(id==='bane') {
    const paths=[[[ -.67,.36,.26],[-.08,.96,.44],[.27,1.28,.34]],[[.56,.32,.28],[.17,.81,.48],[-.38,1.06,.35]],[[.10,.70,.45],[.62,.92,.36]],[[.03,.92,.44],[.08,1.40,.30]],[[.15,.66,.45],[.62,.48,.30]]];
    for(let p=0;p<(small?3:5);p++) {
      stroke(b,paths[p],p<2?.105:.059,small?4:9,p,anchor);
      if(!small)stroke(b,paths[p],p<2?.25:.15,9,10+p,anchor);
    }
  }
}
const MOTION = {
  bless: 'q.x*=.35+.65*rise;q.y+=.12*(1.-rise);q.z+=sin(supportV.x*6.28+supportPiece*2.)*.07*sin(u*3.14159);',
  aid: 'float lock=smoothstep(supportPiece*.07,supportPiece*.07+.44,u);q.x+=(mod(supportPiece,2.)-.5)*.8*(1.-lock);q.y-=.12*(1.-lock);',
  guidance: 'q.x+=.035*sin(u*3.14159);q.y+=.025*rise;',
  heroism: 'q.x*=.18+.82*smoothstep(0.,.65,u);q.z*=.55+.45*rise;q.y+=.08*rise;',
  sanctuary: 'q.x+=sign(q.x)*.26*(1.-smoothstep(0.,.7,u));q.z+=sin(supportV.x*5.+u*3.+supportPiece)*.022*rise;',
  'detect-magic': 'float unfold=smoothstep(supportPiece*.055,.38+supportPiece*.055,u)*(1.-smoothstep(.62,1.,u));q.x*=.35+unfold*.8;q.z+=sin(supportPiece*1.8+u*3.)*.09*unfold;q.y+=unfold*.045;',
  haste: 'float dart=smoothstep(supportPiece*.045,.30+supportPiece*.045,u);q.x+=(1.-dart)*-.32;q.x*=1.-.40*smoothstep(.40,.95,u);',
  bane: 'float split=smoothstep(.38,.98,u);q.x+=sign(q.x)*split*.23;q.y-=split*.10;q.z+=sin(supportPiece*2.1)*split*.14;'
};
function surface(k,id,name,g,{start,span,alpha,position=[0,0,0],scale=1,neutral=false}={}) {
  const d=DESIGNS[id];
  const mesh=k.mesh(name,g,{style:'energy',color:d.color,hot:d.hot,alpha,position,scale});
  const m=mesh.material;m.forceSinglePass=true;
  // Instance-local shader additions, without changing shared kernel shaders.
  m.vertexShader='attribute vec2 supportUv;attribute float supportPart;attribute vec3 supportAnchor;\nvarying vec2 supportV;varying float supportPiece;varying float supportSoft;uniform float age;\n'+m.vertexShader
    .replace('void main(){','void main(){supportV=supportUv;supportPiece=mod(supportPart,10.);supportSoft=floor(supportPart/10.);')
    .replace('localP=q.xyz;',`float u=clamp((age-${start.toFixed(3)})/${span.toFixed(3)},0.,1.);float rise=smoothstep(0.,.54,u);${neutral?'':MOTION[id]}q.xyz+=supportAnchor;localP=q.xyz;`);
  const fragment=neutral
    ? 'a=opacity*(.62+.18*sin(age*.7+supportV.x*4.));c=mix(tint,hot,.40);'
    : `float u=clamp((age-${start.toFixed(3)})/${span.toFixed(3)},0.,1.);
      float edge=pow(max(0.,sin(supportV.y*3.14159)),.65);float ink=.30+.70*edge;
      float tip=smoothstep(0.,.12,supportV.x)*(1.-smoothstep(.85,1.,supportV.x));ink*=.38+.62*tip;
      if(supportSoft>.5&&supportSoft<1.5)ink*=edge*edge*.22;
      ${id==='guidance'||id==='bless'?'ink*=1.-smoothstep(u*1.7-.10,u*1.7+.08,supportV.x);':''}
      ${id==='haste'?'ink*=smoothstep(supportPiece*.045,supportPiece*.045+.07,u)*(1.-smoothstep(.32+supportPiece*.06,.59+supportPiece*.06,u));':''}
      ${id==='sanctuary'?'ink*=sin(supportV.x*3.14159)*(.20+.80*pow(.5+.5*sin(supportV.y*12.+supportV.x*2.),2.))*smoothstep(0.,.24,supportV.y)*(1.-smoothstep(.72,1.,supportV.y));':''}
      ${id==='heroism'?'ink*=supportSoft>1.5?1.25:.29;':''}
      ${id==='aid'?'ink*=.28+.50*edge*tip;':''}
      a=opacity*ink;c=mix(tint,hot,.20+edge*.55);if(supportSoft>1.5)c=hot*1.18;`;
  m.fragmentShader='varying vec2 supportV;varying float supportPiece;varying float supportSoft;\n'+m.fragmentShader.replace('if(a<.006)discard;',fragment+'if(a<.006)discard;');
  m.needsUpdate=true;mesh.frustumCulled=false;
  k.updates.push(age=>{
    const u=(age-start)/span;
    const e=smooth((age-start)/.075)*(1-smooth((u-.63)/.37));
    mesh.visible=e>.001;mesh.material.opacity=e*alpha;
  });
  return mesh;
}
function sourceTrace(k,id) {
  // The surviving body is a small, deliberately incomplete invocation mark at
  // the source. Immutable merged geometry avoids persistent snapshot drift.
  const traces={
    bless:[[[-.18,-.05,0],[-.03,.10,.02],[.14,.06,0]],[[.02,-.03,.01],[.16,.12,.03]]],
    aid:[[[-.19,-.06,0],[.03,-.03,.04]],[[ -.10,.045,.01],[.17,.07,.03]],[[.02,.13,.02],[.13,.14,.04]]],
    guidance:[[[-.18,-.06,.01],[-.015,.09,.03],[.16,.045,0]]],
    heroism:[[[-.18,-.05,0],[-.09,.08,.02],[.07,.11,.05],[.18,.04,.03]]],
    sanctuary:[[[-.13,-.09,0],[-.15,.12,.025]],[[.13,-.075,.015],[.14,.09,.04]]],
    'detect-magic':[[[-.17,-.05,0],[-.11,.12,.035],[.035,.07,.05]],[[.075,.09,.03],[.17,.025,.055]]],
    haste:[[[-.21,-.075,0],[.09,-.075,.02]],[[-.13,.025,.035],[.20,.025,.025]],[[-.07,.11,.02],[.13,.11,0]]],
    bane:[[[-.16,-.09,0],[.025,.12,.04]],[[.15,-.06,.02],[-.07,.055,.03]]]
  };
  const b=builder(),paths=traces[id];
  for(let i=0;i<paths.length;i++)stroke(b,paths[i],i?.018:.025,k.economy?paths[i].length-1:(paths[i].length-1)*2,i,[0,0,0]);
  surface(k,id,`support-${id}-source-invocation-residue`,geometry(b),{start:.10,span:2.50,alpha:.15,
    position:[k.source.x-.53,k.source.y+.02,k.source.z+.27],neutral:true});
}
export function buildSupportSpellVisual(k) {
  const id=supportSpellId(k.event);if(!id)return false;
  // The dispatcher rejects these cases before allocating a kit. Keep the
  // builder independently safe when exercised directly by another caller.
  if(k.event.area||k.event.templateId||k.event.spatial===false||k.event.geometryMasked===true)return true;
  const d=DESIGNS[id],resumed=['sustain','ending'].includes(k.event.lifecycle?.phase);
  k.root.userData.supportSpell=id;k.root.userData.presentationOnly=true;k.duration=2.60;
  sourceTrace(k,id);
  if(resumed)return true;
  const source=builder();shape(source,id,[0,0,0],k.economy);
  surface(k,id,`support-source-casting-${id}`,geometry(source),{start:.10,span:d.span,alpha:d.alpha*.66,
    position:[k.source.x-(id==='detect-magic'?.64:.38),k.source.y-.18,k.source.z+.16],scale:id==='detect-magic'?.92:.34});
  // No missing-target -> self fallback, no selected Token lookup, no scan of
  // Actors/Items/scene objects. Detection intentionally ignores even public targets.
  if(id==='detect-magic')return true;
  const b=builder();let recipients=0;
  for(let i=0;i<k.targets.length;i++) {
    if(typeof k.event.targetKeys?.[i]!=='string'||!k.event.targetKeys[i].length)continue;
    shape(b,id,k.targets[i].toArray(),k.economy);recipients++;
  }
  if(recipients) {
    const group=k.group(`support-${id}-contact-fragments`);group.userData.recipientCount=recipients;
    const mesh=surface(k,id,`support-${id}-brief-contact-strokes`,geometry(b),{start:d.contact,span:d.span,alpha:d.alpha});
    group.add(mesh);
  }
  return true;
}
