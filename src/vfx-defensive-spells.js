import * as T from 'three';

// Exact presentation exceptions. Identity is never evidence of a successful
// save, an applied protection, an attack direction, or a changed world surface.
const ROUTES = Object.freeze({
  shield: ['shield', 'shield', 'pressure'],
  'mage-armor': ['shield', 'shield', 'armor'],
  'resilient-sphere': ['shield', 'shield', 'sphere'],
  'shield-of-faith': ['shield', 'shield', 'faith'],
  'blade-ward': ['protection', 'shield', 'ward'],
  stoneskin: ['protection', 'shield', 'stone'],
  'tidal-wave': ['force', 'ground', 'water'],
  'erupting-earth': ['force', 'ground', 'earth']
});
export const DEFENSIVE_SPELL_IDS = Object.freeze(Object.keys(ROUTES));
const TAU = Math.PI * 2;
const clamp = v => Math.max(0, Math.min(1, v));
const smooth = v => { const u = clamp(v); return u * u * (3 - 2 * u); };
const count = (k, full, small) => k.economy ? small : full;
const foot = k => new T.Vector3(...k.event.source);
function opacity(mesh, value) { mesh.visible = value > .001; mesh.material.opacity = clamp(value); }
function show(k, mesh, start, span, alpha, update = () => {}) {
  k.updates.push(age => {
    const u = clamp((age - start) / span);
    const e = smooth((age - start) / .15) * (1 - smooth((u - .64) / .36));
    opacity(mesh, e * alpha); update(u, age, e);
  });
  return mesh;
}
// Immutable merged vertices: the shared persistent adapter snapshots transforms,
// but deliberately does not snapshot arbitrary, deforming mesh attributes.
function merged(geometries) {
  const positions = [], normals = [], panelUvs = [];
  for (const source of geometries) {
    const g = source.index ? source.toNonIndexed() : source;
    positions.push(...g.attributes.position.array); normals.push(...g.attributes.normal.array);
    if(g.attributes.defensiveUv)panelUvs.push(...g.attributes.defensiveUv.array);
    if (g !== source) g.dispose(); source.dispose();
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  if(panelUvs.length===positions.length/3*2)geometry.setAttribute('defensiveUv',new T.Float32BufferAttribute(panelUvs,2));
  return geometry;
}
function panel(radius, bottom, height, arc, segments = 12) {
  const positions = [], indices = [], uvs = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments, a = (u - .5) * arc;
    const edge = Math.sin(u * Math.PI);
    positions.push(Math.sin(a) * radius, bottom + .07 * (1 - edge), Math.cos(a) * radius,
      Math.sin(a) * radius, bottom + height - .08 * (1 - edge), Math.cos(a) * radius);
    uvs.push(u,0,u,1);
    if (i) { const n = i * 2; indices.push(n - 2, n, n - 1, n, n + 1, n - 1); }
  }
  const geometry = new T.BufferGeometry(); geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('defensiveUv',new T.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices); geometry.computeVertexNormals(); return geometry;
}
function inscribedSurface(material, armor = false) {
  // An instance-local thin luminous boundary and small engraved rune. Preserve
  // the actual world-position clip test and all shared kernel resources.
  material.vertexShader='attribute vec2 defensiveUv;varying vec2 defensivePanelUv;\n'+material.vertexShader
    .replace('void main(){','void main(){defensivePanelUv=defensiveUv;');
  material.fragmentShader='varying vec2 defensivePanelUv;\n'+material.fragmentShader.replace('if(a<.006)discard;',`
    vec2 uv=defensivePanelUv;
    float border=1.-smoothstep(.012,${armor?'.068':'.047'},min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
    float spine=(1.-smoothstep(.008,.028,abs(uv.x-.5)))*smoothstep(.19,.27,uv.y)*(1.-smoothstep(.73,.81,uv.y));
    float diamond=1.-smoothstep(.012,.034,abs(abs(uv.x-.5)*1.6+abs(uv.y-.5)-.23));
    float etch=max(spine,diamond)*${armor?'.65':'.8'};
    float line=max(border,etch);
    float opening=1.-smoothstep(.28,.62,age);
    a=opacity*(${armor?'.16':'.045'}+border*.72+etch*.54+opening*.10);
    c=mix(tint*.8,hot*1.15,line);if(a<.006)discard;`);
  material.blending=T.AdditiveBlending;material.needsUpdate=true;
}
function sites(k) {
  if (k.area) return [{ p: k.area.sample(1)[0] ?? k.area.center, clip: true, self: false }];
  if (k.event.templateId || k.event.area || k.event.spatial === false) return [];
  if (k.event.selfTarget === true) return [{ p: foot(k), clip: false, self: true }];
  return k.targets.map((p, i) => ({ p, clip: false,
    self: typeof k.event.sourceKey === 'string' && k.event.targetKeys?.[i] === k.event.sourceKey }));
}
function trace(k, color = 0x759aac, hot = 0xd9e8e9) {
  const p = k.area ? k.area.sample(1)[0] ?? k.area.center : k.source;
  const mesh = k.mesh('defensive-invocation-trace', new T.OctahedronGeometry(.052, 0),
    { position: p, style: 'energy', color, hot, clip: !!k.area, scale: [.7, 1.25, .7] });
  show(k, mesh, .08, 2.5, .20, (_u, age) => { mesh.rotation.y = age * .3; });
}
function siteGroup(k, site, route, allowPersistent = true) {
  // Only explicit source-target identity supports a stable self-protection here.
  // A native duration alone never turns an unknown sphere save into confinement.
  const stable = site.self && allowPersistent;
  if (!stable && k.event.lifecycle?.phase === 'sustain') return null;
  const g = k.group(`defensive-${route}-${stable ? 'stable-body' : 'contact-fragments'}`, site.p);
  g.userData.presentationOnly = true; g.userData.selfTargetEvidence = stable;
  return g;
}
function motes(k, g, site, color, hot, n = 18, small = 9) {
  return k.particles('defensive-contact-fragments-motes', [0,.72,0], { parent:g, clip:site.clip,
    color, hot, count:count(k,n,small), size:.018, spread:.36, speed:.10, up:.14, start:.2, span:1.3 });
}
function pressure(k) {
  const color = 0x4c91b2, hot = 0xc9edf3;
  for (const site of sites(k)) {
    const g = siteGroup(k,site,'pressure'); if (!g) continue;
    const pieces = [], n = count(k,6,4);
    for (let i=0;i<n;i++) pieces.push(panel(.68,.42,.78,TAU/n*.66,count(k,12,8)).rotateY(i/n*TAU));
    const plates=k.mesh('defensive-pressure-open-panes',merged(pieces),{parent:g,style:'shield',color,hot,clip:site.clip});
    inscribedSurface(plates.material);
    show(k,plates,.08,2.55,.73,(_u,age)=>{const expand=smooth((age-.08)/.16),settle=smooth((age-.25)/.4);
      plates.scale.setScalar(.28+expand*.86-settle*.14);});
    motes(k,g,site,color,hot,20,10);
  }
}
function armor(k) {
  const color=0x4f8eb8,hot=0xc4eaff;
  for(const site of sites(k)) {
    const g=siteGroup(k,site,'armor');if(!g)continue;
    for(let row=0;row<3;row++) {
      const pieces=[],n=row===1?count(k,4,2):2,r=[.32,.31,.26][row],y=[1.0,.69,.40][row];
      for(let i=0;i<n;i++)pieces.push(panel(r,y,[.20,.31,.22][row],TAU/n*.65,count(k,10,7)).rotateY(i/n*TAU+(row===0?Math.PI/2:0)));
      const plate=k.mesh(`defensive-armor-fitted-row-${row}`,merged(pieces),{parent:g,style:'ice',color,hot,clip:site.clip});
      inscribedSurface(plate.material,true);
      const start=.18+row*.13;
      show(k,plate,start,2.45-start,.72,(_u,age)=>{const close=smooth((age-start)/.34);plate.scale.set(1.45-close*.45,1,1.45-close*.45);plate.position.y=(1-close)*.10;});
    }
    motes(k,g,site,color,hot,16,8);
  }
}
function sphere(k) {
  const color=0x639ba9,hot=0xd5f0f0;
  for(const site of sites(k)) {
    const g=siteGroup(k,site,'sphere',false);if(!g)continue;g.userData.saveOutcomeUnknown=true;
    const shell=k.mesh('defensive-sphere-attempt-membrane',new T.SphereGeometry(.81,count(k,28,18),count(k,18,12)),
      {parent:g,style:'shield',color,hot,clip:site.clip,position:[0,.84,0]});
    show(k,shell,.25,1.85,.62,(_u,age)=>{const expand=smooth((age-.25)/.55);shell.scale.setScalar(.15+expand*.85);});
    const ribs=[];
    for(let i=0;i<2;i++)ribs.push(new T.TorusGeometry(.82,.009,count(k,5,4),count(k,56,36)).rotateY(i*Math.PI/2).translate(0,.84,0));
    const seams=k.mesh('defensive-sphere-attempt-meridians',merged(ribs),{parent:g,style:'beam',color,hot,clip:site.clip});
    show(k,seams,.34,1.7,.46,(_u,age)=>{const expand=smooth((age-.25)/.55);seams.scale.setScalar(.15+expand*.85);seams.position.y=.84*(1-seams.scale.y);});
    const scan=k.mesh('defensive-sphere-attempt-latitude',new T.TorusGeometry(1,.013,5,count(k,56,32)),
      {parent:g,style:'beam',color,hot,clip:site.clip});scan.rotation.x=Math.PI/2;
    show(k,scan,.42,1.2,.62,(u)=>{const y=-.68+u*1.36,r=Math.sqrt(Math.max(.015,.81*.81-y*y));scan.scale.setScalar(r);scan.position.y=.84+y;});
  }
}
function crest() {
  const shape=new T.Shape();shape.moveTo(-.19,.25);shape.lineTo(.19,.25);shape.lineTo(.16,-.04);shape.lineTo(0,-.27);shape.lineTo(-.16,-.04);shape.closePath();
  const hole=new T.Path();hole.moveTo(-.11,.16);hole.lineTo(-.085,-.025);hole.lineTo(0,-.15);hole.lineTo(.085,-.025);hole.lineTo(.11,.16);hole.closePath();shape.holes.push(hole);
  const g=new T.ExtrudeGeometry(shape,{depth:.02,bevelEnabled:false,curveSegments:1});g.translate(0,0,-.01);return g;
}
function faith(k) {
  const color=0xb6944d,hot=0xffedbb;
  for(const site of sites(k)) {
    const g=siteGroup(k,site,'faith');if(!g)continue;
    const badges=[],n=count(k,3,2);
    for(let i=0;i<n;i++){const a=i/n*TAU;badges.push(crest().translate(0,.86,.57).rotateY(a));}
    const emblems=k.mesh('defensive-faith-open-heraldic-shields',merged(badges),{parent:g,style:'ice',color,hot,clip:site.clip});
    emblems.material.fragmentShader=emblems.material.fragmentShader.replace('if(a<.006)discard;',
      'float engraving=pow(.5+.5*sin(objectP.y*66.+objectP.x*11.+objectP.z*9.),12.);c=mix(tint,hot*1.25,.35+engraving*.5);a=opacity*(.38+engraving*.24);if(a<.006)discard;');
    emblems.material.blending=T.AdditiveBlending;
    show(k,emblems,.19,2.45,.56,(_u,age)=>{const open=smooth((age-.19)/.38);emblems.scale.y=.3+open*.7;emblems.position.y=.86*(1-emblems.scale.y);});
    const ring=k.mesh('defensive-faith-thin-corona',new T.TorusGeometry(.58,.012,5,count(k,48,28)),{parent:g,style:'beam',color,hot,clip:site.clip,position:[0,1.17,0]});ring.rotation.x=Math.PI/2;
    show(k,ring,.35,2.1,.35,(_u,age)=>{ring.scale.setScalar(.65+smooth((age-.35)/.4)*.35);});
    motes(k,g,site,color,hot,16,8);
  }
}
function ward(k) {
  const color=0x9ca59b,hot=0xeee4c8;
  for(const site of sites(k)) {
    const g=siteGroup(k,site,'ward');if(!g)continue;
    const ribbons=[],n=count(k,6,4),shape=new T.Shape();
    shape.moveTo(-.18,0);shape.lineTo(-.025,.046);shape.lineTo(.22,0);shape.lineTo(-.025,-.027);shape.closePath();
    for(let i=0;i<n;i++) {
      const a=i/n*TAU;
      ribbons.push(new T.ExtrudeGeometry(shape,{depth:.014,bevelEnabled:false,curveSegments:1})
        .rotateZ(i%2?.42:-.42).translate(0,.86,.55).rotateY(a));
      ribbons.push(new T.BoxGeometry(.018,.15,.018).rotateZ(.62).translate(0,.86,.55).rotateY(a));
      ribbons.push(new T.TorusGeometry(.56,.010,4,count(k,12,8),TAU/n*.54).rotateX(Math.PI/2).rotateY(a).translate(0,.78,0));
    }
    const arcs=k.mesh('defensive-ward-crossed-inscription',merged(ribbons),{parent:g,style:'beam',color,hot,clip:site.clip});
    show(k,arcs,.14,2.3,.63,(_u,age)=>{const draw=smooth((age-.14)/.43);arcs.rotation.y=-.52+draw*.52;arcs.scale.setScalar(.65+draw*.35);arcs.position.y=.88*(1-arcs.scale.y);});
    motes(k,g,site,color,hot,12,6);
  }
}
function mineral() {
  const shape=new T.Shape();shape.moveTo(-.5,-.25);shape.lineTo(-.22,-.49);shape.lineTo(.4,-.34);shape.lineTo(.51,.18);shape.lineTo(.14,.48);shape.lineTo(-.37,.35);shape.closePath();
  const g=new T.ExtrudeGeometry(shape,{depth:.06,bevelEnabled:false,curveSegments:1});g.translate(0,0,-.03);return g;
}
function stone(k) {
  const color=0x7e8479,hot=0xbfc2aa;
  for(const site of sites(k)) {
    const g=siteGroup(k,site,'stone');if(!g)continue;
    for(let row=0;row<2;row++) {
      const flakes=[],n=count(k,6,4);
      for(let i=0;i<n;i++) {const a=i/n*TAU+row*.38;
        flakes.push(mineral().scale(.24,.34,.6).rotateZ((i%3-1)*.14).translate(0,.59+row*.45,.34).rotateY(a));}
      const skin=k.mesh(`defensive-stone-layer-${row}`,merged(flakes),{parent:g,style:'ice',color,hot,clip:site.clip});
      skin.material.fragmentShader=skin.material.fragmentShader.replace('if(a<.006)discard;',
        'float vein=pow(abs(sin(objectP.y*37.+sin(objectP.x*31.+objectP.z*23.)*2.4)),28.);c=mix(tint*.65,hot,.28+skin*.2);c*=1.-vein*.48;a=opacity*(.8+.15*skin);if(a<.006)discard;');
      const start=.22+row*.17;
      show(k,skin,start,2.3,.52,(_u,age)=>{const knit=smooth((age-start)/.38);skin.scale.set(1.4-knit*.4,1,1.4-knit*.4);});
    }
    motes(k,g,site,color,hot,18,9);
  }
}
// Geometry orientation is an unsigned principal axis of the public footprint.
// It is not an attack, knockback or propagation direction inferred from tokens.
function areaFrame(area) {
  let x=0,z=0;for(const p of area.points){x+=p[0];z+=p[1];}x/=area.points.length;z/=area.points.length;
  let xx=0,xz=0,zz=0;for(const p of area.points){const dx=p[0]-x,dz=p[1]-z;xx+=dx*dx;xz+=dx*dz;zz+=dz*dz;}
  const a=.5*Math.atan2(2*xz,xx-zz),axis=new T.Vector3(Math.cos(a),0,Math.sin(a)),side=new T.Vector3(-axis.z,0,axis.x);
  const p=new T.Vector3(x,area.center.y,z),span=area.points.map(([u,v])=>new T.Vector3(u-x,0,v-z));
  const along=span.map(q=>q.dot(axis)),across=span.map(q=>q.dot(side));
  const lo=Math.min(...along),hi=Math.max(...along),left=Math.min(...across),right=Math.max(...across);
  p.addScaledVector(axis,(lo+hi)/2).addScaledVector(side,(left+right)/2);
  return {p,axis,side,length:hi-lo,width:right-left};
}
function planeStrip(frame,height,sideSign,segments) {
  const p=[],idx=[],uvs=[],rows=12;
  for(let i=0;i<=segments;i++)for(let j=0;j<=rows;j++) {
    const u=i/segments,t=j/rows,x=(u-.5)*frame.length;
    // Cross-section curls inward from both sides; no signed travel is depicted.
    const bend=Math.sin(t*Math.PI*.9),z=sideSign*(frame.width*.20+(t-.5)*frame.width*.48-bend*frame.width*.15);
    const y=.035+Math.sin(t*Math.PI*.83)*height*(.84+.16*Math.sin(u*11));
    const q=frame.axis.clone().multiplyScalar(x).addScaledVector(frame.side,z);p.push(q.x,y,q.z);
    uvs.push(u,t);
    if(i&&j){const a=i*(rows+1)+j,b=a-(rows+1);idx.push(b-1,a-1,b,a-1,a,b);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('defensiveUv',new T.Float32BufferAttribute(uvs,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
function batch(k,g,name,geometry,cells,options,update) {
  const m=new T.InstancedMesh(geometry,k.material(options.style,options),cells.length);m.name=name;m.frustumCulled=false;g.add(m);
  const d=new T.Object3D();
  show(k,m,.48,2.15,options.alpha??.7,(u,age)=>{
    for(let i=0;i<cells.length;i++){d.position.set(0,0,0);d.rotation.set(0,0,0);d.scale.set(1,1,1);update(d,cells[i],u,age,i);d.updateMatrix();m.setMatrixAt(i,d.matrix);}
    m.instanceMatrix.needsUpdate=true;
  });return m;
}
function water(k) {
  if(!k.area||k.event.lifecycle?.phase==='sustain')return;
  const frame=areaFrame(k.area),g=k.group('defensive-water-contact-fragments',frame.p),clip=true,color=0x387d98,hot=0xb9e7e5;
  const height=Math.min(1.15,Math.max(.35,frame.width*.45));
  const crests=k.mesh('defensive-water-opposed-curling-crests',merged([-1,1].map(sign=>planeStrip(frame,height,sign,count(k,28,16)))),
    {parent:g,style:'liquid',color,hot,clip});
  crests.material.vertexShader='attribute vec2 defensiveUv;varying vec2 defensivePanelUv;\n'+crests.material.vertexShader
    .replace('void main(){','void main(){defensivePanelUv=defensiveUv;');
  crests.material.fragmentShader='varying vec2 defensivePanelUv;\n'+crests.material.fragmentShader.replace('if(a<.006)discard;',`
    vec2 uv=defensivePanelUv;
    float rivulet=pow(.5+.5*sin(uv.x*83.+f*8.-age*2.5),9.);
    float foam=(1.-smoothstep(.014,.075,abs(uv.y-.60)))*(.45+.55*f);
    float lowerFoam=(1.-smoothstep(.02,.09,uv.y))*(.3+.7*f)*.28;
    c=mix(tint*.55,hot,rivulet*.22+foam*.95+lowerFoam);
    a=opacity*(.21+rivulet*.19+foam*.65+lowerFoam);if(a<.006)discard;`);
  show(k,crests,.46,2.05,.65,(_u,age)=>{const rise=smooth((age-.46)/.4),fall=smooth((age-1.25)/1.1);crests.scale.y=.04+rise*(1-fall*.95);});
  const bed=k.mesh('defensive-water-shallow-sheet',new T.PlaneGeometry(frame.length,frame.width,count(k,10,6),count(k,6,3)),
    {parent:g,style:'liquid',color:0x2f6f89,hot,clip,position:[0,.035,0]});
  bed.rotation.set(-Math.PI/2,0,-Math.atan2(frame.axis.z,frame.axis.x));show(k,bed,.52,2.08,.32);
  const cells=k.area.sample(count(k,48,24)).map(p=>({p:p.sub(frame.p),rise:.15+k.rng()*.50,phase:k.rng()}));
  batch(k,g,'defensive-water-foam-droplets',new T.OctahedronGeometry(1,0),cells,{style:'ice',color:0xa6d7df,hot,clip,alpha:.7},(d,c,_u,age)=>{
    const t=clamp((age-.62-c.phase*.15)/1.35);d.position.copy(c.p);d.position.y=.04+Math.sin(t*Math.PI)*c.rise;d.scale.set(.035,.024,.035);});
}
function earth(k) {
  if(!k.area||k.event.lifecycle?.phase==='sustain')return;
  const frame=areaFrame(k.area),g=k.group('defensive-earth-contact-fragments',frame.p),clip=true,color=0x817365,hot=0xb5a58b;
  const cells=k.area.sample(count(k,18,10)).map(p=>({p:p.sub(frame.p),s:.17+k.rng()*.2,h:.22+k.rng()*.44,a:k.rng()*TAU,delay:k.rng()*.16}));
  const rock=new T.CylinderGeometry(.38,.5,1,7,1,false);rock.translate(0,.5,0);
  const positions=rock.attributes.position;
  for(let i=0;i<positions.count;i++)if(positions.getY(i)>.5)positions.setY(i,.83+.14*Math.sin(positions.getX(i)*13+positions.getZ(i)*9));
  rock.computeVertexNormals();
  batch(k,g,'defensive-earth-tilting-rock-plates',rock,cells,{style:'ice',color,hot,clip,alpha:.88},(d,c,_u,age)=>{
    const rise=smooth((age-.56-c.delay)/.32),settle=smooth((age-1.1-c.delay)/1.1);d.position.copy(c.p);d.position.y=.015;d.rotation.set(.08*rise,c.a,.07*rise);d.scale.set(c.s*2,.02+c.h*rise*(1-settle),c.s*1.8);});
  const cracks=[];
  for(const c of cells){const a=c.a,points=[new T.Vector3(-.34,.024,0),new T.Vector3(-.09,.026,.07),new T.Vector3(.18,.025,-.035),new T.Vector3(.34,.024,.02)];
    const crack=new T.TubeGeometry(new T.CatmullRomCurve3(points),8,.012,3,false);crack.rotateY(a).translate(c.p.x,0,c.p.z);cracks.push(crack);}
  const fissures=k.mesh('defensive-earth-brief-ground-fissures',merged(cracks),{parent:g,style:'void',color:0x27251f,hot:0x827463,clip});
  show(k,fissures,.5,2.05,.7);
  k.cloud('defensive-earth-contact-fragments-dust',[0,.12,0],{parent:g,clip,style:'smoke',color:0x7d7164,hot:0xb1a38f,
    radius:Math.min(1.5,frame.width*.4),count:count(k,8,4),alpha:.24,start:.64,span:1.75,stretch:[1.6,.28,1.2]});
}
export function buildDefensiveSpellVisual(k) {
  const route=Object.hasOwn(ROUTES,k.event.spellId??'')?ROUTES[k.event.spellId]:null;
  if(!route||route[0]!==k.event.effect||route[1]!==k.event.visualVariant)return false;
  k.root.userData.defensiveSpell=k.event.spellId;k.root.userData.defensiveRoute=route[2];k.duration=2.8;
  trace(k);
  ({pressure,armor,sphere,faith,ward,stone,water,earth})[route[2]](k);
  return true;
}
