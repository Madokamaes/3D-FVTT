import * as T from 'three';
import { applyFabFlipbook } from './vfx-fab-flipbook.js';

// Explicit, presentation-only exceptions. A spell identity never grants access,
// targeting, a successful save, healing, resurrection, or a summoned position.
// Missing/unknown identities and manual profile overrides keep the legacy route.
const ROUTES = Object.freeze({
  'cure-wounds': ['heal', 'contact', 'touch'],
  'healing-word': ['heal', 'aura', 'word'],
  'mass-healing-word': ['heal', 'aura', 'word'],
  'mass-cure-wounds': ['heal', 'aura', 'chorus'],
  'prayer-of-healing': ['heal', 'aura', 'chorus'],
  'lesser-restoration': ['heal', 'contact', 'restore'],
  'greater-restoration': ['heal', 'contact', 'restore'],
  'revivify': ['heal', 'column', 'recall'],
  'raise-dead': ['heal', 'column', 'recall'],
  'wall-of-fire': ['wall', 'wall', 'fire-wall'],
  'wall-of-sand': ['wall', 'wall', 'sand-wall'],
  'wall-of-stone': ['wall', 'wall', 'stone-wall'],
  'wall-of-water': ['wall', 'wall', 'water-wall'],
  'wall-of-light': ['wall', 'wall', 'light-wall'],
  'command': ['charm', 'rune', 'command'],
  'hold-person': ['charm', 'rune', 'hold-attempt'],
  'hold-monster': ['charm', 'rune', 'hold-attempt'],
  'suggestion': ['charm', 'rune', 'suggestion'],
  'spiritual-weapon': ['force', 'weapon', 'spirit-strike']
});
export const AUTHORED_SPELL_IDS = Object.freeze(Object.keys(ROUTES));
const TAU = Math.PI * 2;
const clamp = v => Math.max(0, Math.min(1, v));
const smooth = v => { const u = clamp(v); return u * u * (3 - 2 * u); };
const count = (k, full, small) => k.economy ? small : full;
const at = p => p?.isVector3 ? p.clone() : new T.Vector3(...p);
function envelope(age, start, span, attack = .12) {
  const t = age - start;
  return t <= 0 || t >= span ? 0 : smooth(t / attack) * (1 - smooth((t - span * .66) / (span * .34)));
}
function animate(k, object, start, span, alpha, update = () => {}) {
  k.updates.push(age => {
    const e = envelope(age, start, span), u = clamp((age - start) / span);
    object.visible = e > .001; object.material.opacity = e * alpha;
    update(u, age, e);
  });
  return object;
}
function stripGeometry(points, widths, thickness = .008) {
  const vertices = [], indices = [];
  for (let i = 0; i < points.length; i++) {
    const p = at(points[i]), tangent = at(points[Math.min(i + 1, points.length - 1)]).sub(at(points[Math.max(0, i - 1)])).normalize();
    const side = new T.Vector3(0, 1, 0).cross(tangent).normalize();
    if (side.lengthSq() < .01) side.set(1, 0, 0);
    const normal = tangent.clone().cross(side).normalize(), w = typeof widths === 'number' ? widths : widths[i];
    for (const z of [-thickness, thickness]) for (const s of [-w, w]) {
      const v = p.clone().addScaledVector(side, s).addScaledVector(normal, z); vertices.push(v.x, v.y, v.z);
    }
    if (i) {
      const a = (i - 1) * 4, b = i * 4;
      indices.push(a,b,a+1,b,b+1,a+1,a+2,a+3,b+2,b+2,a+3,b+3,
        a,a+2,b,b,a+2,b+2,a+1,b+1,a+3,b+1,b+3,a+3);
    }
  }
  const end = (points.length - 1) * 4; indices.push(0,1,2,1,3,2,end,end+2,end+1,end+1,end+2,end+3);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3)); g.setIndex(indices); g.computeVertexNormals(); return g;
}
function instances(k, parent, name, geometry, cells, material, start, span, alpha, update) {
  const mesh = new T.InstancedMesh(geometry, k.material(material.style, material), cells.length);
  mesh.name = name; mesh.frustumCulled = false; parent.add(mesh);
  const dummy = new T.Object3D();
  animate(k, mesh, start, span, alpha, (u, age, e) => {
    for (const [i, cell] of cells.entries()) {
      dummy.position.set(0,0,0); dummy.rotation.set(0,0,0); dummy.scale.set(1,1,1);
      update(dummy, cell, i, u, age, e); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });
  return mesh;
}
function sites(k) {
  if (k.area) return [{ p: k.area.center, radius: Math.min(5, k.area.radius * .72), height: .8, clip: true }];
  if (k.event.templateId) return [];
  return k.targets.map(p => ({ p, radius: .55, height: 1.45, clip: false }));
}
function particles(k, parent, name, site, opts) {
  return k.particles(name, [0,.15,0], { parent, clip: site.clip, count: count(k, 28, 14), size: .018,
    spread: site.radius * .55, speed: .045, up: .3, color: 0x76b79a, hot: 0xefe7bb, start: .12, span: 2.15, ...opts });
}
function healing(k, route) {
  k.duration = 3.05;
  for (const site of sites(k)) {
    const g = k.group(`authored-heal-${route}`, site.p), r = site.radius, h = site.height, clip = site.clip;
    g.userData.presentationOnly = true;
    if (route === 'touch') {
      for (let i = 0; i < count(k, 3, 2); i++) {
        const points = Array.from({ length: 23 }, (_, j) => {
          const t = j / 22, a = i * TAU / 3 + t * 2.6, radius = r * (.42 - t * .18);
          return [Math.cos(a) * radius, .08 + t * h, Math.sin(a) * radius];
        });
        const mesh = k.mesh('healing-touch-knit-ribbon', stripGeometry(points, points.map((_, j) => .012 + Math.sin(j / 22 * Math.PI) * r * .16)),
          { parent: g, style: 'aurora', color: 0x578f77, hot: 0xffe9b0, clip });
        animate(k, mesh, .12 + i * .055, 2.45, .82, (u, age) => {
          mesh.scale.y = .08 + smooth((age - .12 - i * .055) / .55) * .92;
          mesh.rotation.y = (age - .12) * .20;
        });
      }
      particles(k, g, 'healing-touch-gathered-filaments', site, { speed: -.035, up: .42, span: 2.4 });
    } else if (route === 'word' || route === 'chorus') {
      const layers = route === 'chorus' ? 3 : 2;
      for (let i = 0; i < layers; i++) {
        const ring = k.mesh('healing-word-impact-wave', new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
          { parent: g, style: 'beam', color: 0xa59554, hot: 0xffeac0, clip });
        const start = .13 + i * .11;
        applyFabFlipbook(ring.material, 'ripple', { start, span: route === 'chorus' ? 1.1 : .8, intensity: 2.4 });
        animate(k, ring, start, route === 'chorus' ? 1.1 : .8, .9 - i * .1, (u, age) => {
          const growth = smooth((age - start) / .58), radius = r * (.12 + growth * 1.1);
          ring.scale.set(radius * 1.35, 1, radius * 1.35); ring.position.y = .045 + i * .016;
        });
      }
      const core = k.mesh('healing-word-resonant-seed', new T.CylinderGeometry(1, 1, 1, 32, 1, true),
        { parent: g, style: 'energy', color: 0x629b86, hot: 0xffe8b0, clip });
      applyFabFlipbook(core.material, 'aura', { start: .12, span: 1.75, intensity: .9 });
      animate(k, core, .12, 1.75, .30, (u, age) => {
        const height = h * (.28 + .62 * smooth((age - .12) / .5));
        const radius = r * (.6 + u * .25);
        core.position.y = height * .5 + .025; core.rotation.y = age * .18;
        core.scale.set(radius, height, radius);
      });
      particles(k, g, 'healing-word-answer-grains', site, { start: .3, span: 1.5, speed: .21, up: .2, size: .024 });
    } else if (route === 'restore') {
      const cells = Array.from({ length: count(k, 14, 7) }, (_, i) => ({ a: i / count(k,14,7) * TAU, y: .16 + k.rng() * h * .75, s: .75 + k.rng() * .7 }));
      instances(k, g, 'restoration-peeling-obscuration', new T.OctahedronGeometry(1, 0), cells,
        { style: 'ice', color: 0x565c78, hot: 0x90b8b5, clip }, .13, 1.65, .46,
        (d,c,i,u) => { const spread = r * (.28 + smooth(u) * .85); d.position.set(Math.cos(c.a)*spread,c.y + u*.22,Math.sin(c.a)*spread);
          d.rotation.set(c.a+u*2,c.a,u*.8); d.scale.set(.028*c.s*(1-u),.17*c.s*(1-u),.018*c.s*(1-u)); });
      for (let i = 0; i < 2; i++) {
        const points = Array.from({length:23},(_,j) => {const t=j/22,a=t*TAU*1.1+i*Math.PI;return [Math.cos(a)*r*.4,.05+t*h,Math.sin(a)*r*.4];});
        const ribbon = k.mesh('restoration-clear-outward-breath', stripGeometry(points, .03),
          { parent:g, style:'mist', color:0x598e94, hot:0xe0efdc, clip });
        animate(k,ribbon,.3,2.3,.46,(u,age) => {ribbon.rotation.y=-age*.5;ribbon.scale.set(1+u*.55,1,1+u*.55);});
      }
      particles(k,g,'restoration-settling-clear-motes',site,{start:.45,span:1.8,speed:.12,up:.14,color:0xb0d9c9,hot:0xf2f0d4});
    } else {
      // A converging invocation, not an assertion that the target is now alive.
      for (let i = 0; i < count(k,4,3); i++) {
        const a = i / 4 * TAU, points = Array.from({length:25},(_,j) => {
          const t=j/24, radius=r*(.24+Math.sin(t*Math.PI)*.7);return [Math.cos(a)*radius,.08+t*h*1.65,Math.sin(a)*radius];});
        const mesh=k.mesh('recall-invocation-gathering-column',stripGeometry(points,points.map((_,j)=>.008+Math.sin(j/24*Math.PI)*r*.22)),
          {parent:g,style:'aurora',color:0xab955a,hot:0xffe8bc,clip});
        animate(k,mesh,.15+i*.025,2.65,.8,(u,age)=>{const gather=smooth((age-.2)/.6),rise=smooth((age-.72)/1.2);
          mesh.scale.set(1.25-gather*.6, .55+rise*.45,1.25-gather*.6);mesh.position.y=rise*.32;});
      }
      const convergence=k.mesh('recall-invocation-inward-gathering-wave',new T.CylinderGeometry(1,1,.075,40,1,true),
        {parent:g,style:'beam',color:0xb6a15b,hot:0xffedc4,clip});
      animate(k,convergence,.14,.95,.62,(u)=>{const rr=r*(1.1-u*.91);convergence.scale.set(rr,1,rr);convergence.position.y=.12+u*.12;});
      for(let i=0;i<3;i++) {
        const core=k.mesh('recall-invocation-rising-inner-light',new T.CylinderGeometry(.014,.055,h*1.7,9,1,true),
          {parent:g,style:'beam',color:0xb5a268,hot:0xffe8b8,clip});
        const a=i/3*TAU;core.position.set(Math.cos(a)*r*.19,h*.85,Math.sin(a)*r*.19);
        animate(k,core,.64+i*.08,1.9,.42,(u,age)=>{const growth=smooth((age-.64-i*.08)/.75);core.scale.y=.01+growth*.99;core.position.y=h*.85*growth+u*.2;});
      }
      particles(k,g,'recall-invocation-ascending-dust',site,{start:.72,span:1.9,speed:-.02,up:.72,color:0xc4ba86,hot:0xffe8bf,count:count(k,42,18),size:.023});
    }
  }
}

function wallFrame(k) {
  const area=k.area, pair=area.spine(), a=pair[0].clone().sub(area.center), b=pair[1].clone().sub(area.center);
  const direction=b.clone().sub(a), length=direction.length(), side=new T.Vector3(-direction.z,0,direction.x).normalize();
  return { area,a,b,direction,side,length,height:Math.max(1.1,Math.min(3.1,length*.2+1.1)), yaw:Math.atan2(direction.x,direction.z) };
}
function curtain(frame, height, segments, offset=0, wave=.08, alternating=false) {
  const positions=[],indices=[];
  for(let i=0;i<=segments;i++) {
    const u=i/segments,p=frame.a.clone().lerp(frame.b,u).addScaledVector(frame.side,offset), top=height*(1+Math.sin(u*17)*wave);
    positions.push(p.x,0,p.z,p.x,top*.48,p.z,p.x,top,p.z);
    if(i && (!alternating || i%3!==0))for(let row=0;row<2;row++){
      const a=(i-1)*3+row,b=i*3+row;indices.push(a,b,a+1,b,b+1,a+1);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
function stoneGeometry() {
  const ring=[[-.5,-.32],[-.3,-.5],[.33,-.46],[.52,-.22],[.43,.38],[.2,.5],[-.37,.44],[-.53,.16]],p=[],idx=[];
  for(const y of [0,1])for(const [i,[x,z]] of ring.entries())p.push(x,y?(.88+(i%3)*.06):0,z);
  for(let i=0;i<8;i++){const j=(i+1)%8;idx.push(i,j,i+8,j,j+8,i+8);if(i>0&&i<7)idx.push(0,i+1,i,8,8+i,8+i+1);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
// A local shader for these new fire planes only. The shared kernel shader,
// resources, noise bytes and every legacy material remain untouched.
function flameSurface(material,width,height,irregularity) {
  material.uniforms.authoredSpan={value:new T.Vector2(width,height)};
  material.uniforms.authoredIrregularity={value:irregularity};
  material.fragmentShader=`uniform sampler2D flowTex;uniform float age,opacity,seed,flowRate,authoredIrregularity;
  uniform vec2 authoredSpan;uniform vec3 tint,hot;uniform int clipCount;uniform vec2 clipPoints[64];
  varying vec3 localP,objectP,worldP,normalV,viewV;
  bool permitted(vec3 world){if(clipCount<0)return false;if(clipCount==0)return true;bool yes=false;vec2 p=world.xz;vec2 b=clipPoints[clipCount-1];
    for(int i=0;i<64;i++){if(i>=clipCount)break;vec2 a=clipPoints[i];if((a.y>p.y)!=(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)yes=!yes;b=a;}return yes;}
  void main(){if(!permitted(worldP))discard;
    vec2 p=objectP.xy/authoredSpan;float y=p.y+.5;
    float n=texture2D(flowTex,vec2(p.x*1.7+seed+worldP.x*.21,y*1.2-age*.65*flowRate)).r;
    float fine=texture2D(flowTex,vec2(p.x*4.3+worldP.z*.31+seed,y*3.4-age*.92)).r;
    float sway=sin(y*6.-age*2.4+worldP.x*.8)*.10*y+sin(y*10.+age*1.4+seed)*.035;
    float width=(.5-y*.31)*(1.-authoredIrregularity*.5+n*authoredIrregularity);
    float sides=1.-smoothstep(width*.35,width,abs(p.x+sway));
    float upper=1.-smoothstep(.45+n*.5,1.,y);
    float density=smoothstep(.24,.65,n*.74+fine*.26);
    float a=opacity*sides*upper*smoothstep(0.,.075,y)*(.24+.76*density);
    float heat=clamp((1.-y)*.68+density*.4,0.,1.);
    vec3 c=mix(tint*.65,tint*1.18,heat);c=mix(c,hot,pow(heat,5.));
    if(a<.006)discard;gl_FragColor=vec4(c,a);
    #include <colorspace_fragment>
  }`;
  material.needsUpdate=true;
}

function authoredWall(k, route) {
  // Only a measured, public native footprint can place a wall. Selected tokens
  // and a spell name are not a wall placement or a source of rule geometry.
  if(!k.area)return;
  const f=wallFrame(k),g=k.group(`authored-${route}`,f.area.center),start=k.timing.impact,span=3.25;
  const clip=true,h=f.height, n=count(k,16,9);k.duration=4.05;
  g.userData.nativeFootprint=f.area.points.map(p=>[...p]);g.userData.presentationOnly=true;
  const grow=(mesh,alpha=.7,delay=0)=>animate(k,mesh,start+delay,span,alpha,(u,age)=>{mesh.scale.y=.015+smooth((age-start-delay)/.38)*.985;});
  if(route==='fire-wall') {
    const curtainBody=k.mesh('fire-wall-soft-continuous-updraft',new T.PlaneGeometry(f.length,h*.74,1,1),
      {parent:g,style:'flame',color:0xb72f0c,hot:0xffc66a,clip,flow:1.7});
    flameSurface(curtainBody.material,f.length,h*.74,.38);
    curtainBody.position.copy(f.a).lerp(f.b,.5);curtainBody.rotation.y=f.yaw-Math.PI/2;
    animate(k,curtainBody,start,span,.64,(u,age)=>{const growth=smooth((age-start)/.35);curtainBody.scale.y=.01+growth*.99;curtainBody.position.y=h*.37*growth;});
    const cells=Array.from({length:n},(_,i)=>({p:f.a.clone().lerp(f.b,(i+.25+k.rng()*.5)/n),height:h*(.57+k.rng()*.67),width:Math.max(.28,Math.min(1.3,f.length/n*2.25)),phase:k.rng()*TAU}));
    // Fixed instance bases plus time-varying soft shader contours also work in
    // the sustained snapshot without changing the legacy persistent renderer.
    const tongues=instances(k,g,'wall-rising-solid-slabs',new T.PlaneGeometry(1,1),cells,
      {style:'flame',color:0xdf3e0c,hot:0xffcb78,clip,flow:2},start+.025,span,.78,
      (d,c,i,u,age)=>{const growth=smooth((age-start-.025-i*.009)/.42);d.position.copy(c.p);d.position.y=c.height*growth*.5;
        d.rotation.y=f.yaw-Math.PI/2+Math.sin(c.phase)*.28;d.scale.set(c.width,c.height*growth,1);});
    flameSurface(tongues.material,1,1,.65);
    k.particles('fire-wall-upward-embers',[0,.15,0],{parent:g,clip,color:0xe9983e,hot:0xffd08a,count:count(k,65,26),spread:f.length*.4,speed:.03,up:.9,start:start+.08,span:2.9,size:.023});
  } else if(route==='stone-wall') {
    const columns=Math.max(3,Math.min(count(k,10,7),Math.ceil(f.length/1.05))),rows=3,cells=[];
    for(let row=0;row<rows;row++)for(let col=0;col<=columns;col++) {
      const u=(col+(row%2?.0:.5))/columns;
      cells.push({p:f.a.clone().lerp(f.b,u),base:row*h/rows,width:f.length/columns*.97,
        height:h/rows*(.91+k.rng()*.11),depth:Math.min(.78,Math.max(.3,f.length*.065))*(.8+k.rng()*.35),turn:(k.rng()-.5)*.06,row});
    }
    instances(k,g,'wall-rising-solid-slabs',stoneGeometry(),cells,{style:'ice',color:0x535962,hot:0x9a9e90,clip,flow:.05},start,span,.98,
      (d,c,i,u,age)=>{const growth=smooth((age-start-c.row*.045)/.38);d.position.copy(c.p);d.position.y=c.base*growth;
        d.rotation.y=f.yaw-Math.PI/2+c.turn;d.scale.set(c.width,c.height*growth,c.depth);});
    k.shards('stone-wall-foundation-chip-storm',[0,.08,0],{parent:g,clip,style:'ice',color:0x59605f,hot:0x878c7d,count:count(k,25,11),radius:f.length*.4,size:.075,start,span:1.1,gravity:2});
  } else if(route==='water-wall') {
    for(let i=0;i<2;i++) {
      const sheet=k.mesh('water-wall-layered-downpour',curtain(f,h*(.92+i*.08),count(k,24,14),(i?1:-1)*.07,.06),
        {parent:g,style:'liquid',color:i?0x286c82:0x24566c,hot:0x8dc7c9,clip,flow:1.9+i*.3});grow(sheet,i?.28:.52,i*.035);
    }
    const ridge=Array.from({length:31},(_,j)=>{const u=j/30,p=f.a.clone().lerp(f.b,u);return [p.x,h*(.87+Math.sin(u*13)*.06),p.z];});
    const rim=k.mesh('water-wall-breaking-upper-crest',stripGeometry(ridge,.055),{parent:g,style:'mist',color:0x5f9fae,hot:0xc6e3df,clip,flow:2});grow(rim,.6);
    const streams=Array.from({length:count(k,13,7)},(_,i)=>({u:(i+.5)/count(k,13,7),phase:k.rng()*TAU}));
    const streamPoints=Array.from({length:17},(_,j)=>{const u=j/16;return [Math.sin(u*9)*.012,u,0];});
    const rivulets=instances(k,g,'water-wall-vertical-rivulets',stripGeometry(streamPoints,.012),streams,
      {style:'beam',color:0x6fa8b1,hot:0xb7d9d9,clip},start+.06,span,.3,
      (d,c,i,u,age)=>{d.position.copy(f.a).lerp(f.b,c.u);d.position.addScaledVector(f.side,.09);d.rotation.y=f.yaw;d.scale.set(1,h*.86,1);});
    k.particles('water-wall-low-foam',[0,.12,0],{parent:g,clip,color:0x68a4b0,hot:0xbde7df,count:count(k,58,24),spread:f.length*.42,speed:.04,up:.1,start:start+.07,span:2.9,size:.032});
  } else if(route==='sand-wall') {
    for(let i=0;i<2;i++) {
      const sheet=k.mesh('sand-wall-shearing-dust-curtain',curtain(f,h*(.85+i*.08),count(k,20,12),(i?1:-1)*.08,.15),
        {parent:g,style:'smoke',color:0x6e5438,hot:0xb28b53,clip,flow:1.5+i*.4});grow(sheet,.68,i*.06);
    }
    const cells=Array.from({length:count(k,32,14)},()=>({u:k.rng(),y:k.rng(),s:.018+k.rng()*.025,phase:k.rng()*TAU}));
    instances(k,g,'sand-wall-windborne-granules',new T.IcosahedronGeometry(1,0),cells,{style:'ice',color:0x96724a,hot:0xd1aa73,clip},start,span,.65,
      (d,c,i,u,age)=>{d.position.copy(f.a).lerp(f.b,(c.u+(age-start)*.13)%1);d.position.y=.08+((c.y+(age-start)*.28)%1)*h*.85;d.rotation.set(age+c.phase,age*.7,0);d.scale.setScalar(c.s);});
  } else {
    for(let i=0;i<2;i++) {
      const sheet=k.mesh('light-wall-parted-luminous-veil',curtain(f,h,count(k,18,12),(i?1:-1)*.045,.025,true),
        {parent:g,style:'aurora',color:i?0xa88644:0x8d714a,hot:0xf5e4b9,clip,flow:.5});grow(sheet,i?.26:.48,i*.05);
    }
    k.particles('light-wall-slow-suspended-radiance',[0,.15,0],{parent:g,clip,color:0xc6ad67,hot:0xf5e7be,count:count(k,44,20),spread:f.length*.43,speed:.005,up:.3,start:start+.1,span:2.9,size:.017});
  }
}

function invocationFocus(k, color, hot) {
  // The sustained snapshot may retain this small caster-side invocation trace.
  // It never leaves a weapon at an attack target or says a saving throw failed.
  const p=k.area?.center ?? k.source,clip=Boolean(k.area);
  const g=k.group('authored-caster-invocation-trace',p);
  g.userData.presentationOnly=true;g.userData.noSummonedPosition=true;
  const mesh=k.mesh('authored-invocation-residual-spark',new T.OctahedronGeometry(.075,0),
    {parent:g,style:'energy',color,hot,clip,scale:[.65,1.2,.65]});
  animate(k,mesh,.12,2.05,.32,(u,age)=>{mesh.rotation.y=age*.6;mesh.position.y=Math.sin(age*1.7)*.035;});
}
function mentalInvocation(k, route) {
  k.duration=2.55;
  const color=route==='command'?0x997c51:route==='suggestion'?0x87649c:0x716da7,hot=0xe2d6e8;
  invocationFocus(k,color,hot);
  if(k.event.lifecycle?.phase==='sustain')return;
  for(const site of sites(k)) {
    // The entire target cue is deliberately one-shot even with a long native
    // duration. That duration alone is not proof this target failed its save.
    const g=k.group('mental-invocation-contact-fragments',site.p),r=site.radius,clip=site.clip;
    g.userData.saveOutcomeUnknown=true;g.userData.presentationOnly=true;
    if(route==='hold-attempt') {
      for(let i=0;i<count(k,4,3);i++) {
        const angle=i/4*TAU,points=Array.from({length:21},(_,j)=>{const u=j/20,a=angle+Math.sin(u*Math.PI)*.62;
          return [Math.cos(a)*r*(.85-u*.25),.14+u*site.height,Math.sin(a)*r*(.85-u*.25)];});
        const arc=k.mesh('hold-invocation-open-binding-arc',stripGeometry(points,points.map((_,j)=>.006+Math.sin(j/20*Math.PI)*.04)),
          {parent:g,style:'aurora',color,hot,clip});
        animate(k,arc,.18+i*.025,1.05,.54,(u,age)=>{const shrink=1.3-smooth((age-.18)/.42)*.5;arc.scale.set(shrink,1,shrink);arc.rotation.y=u*.18;});
      }
      particles(k,g,'hold-invocation-uncommitted-motes',site,{start:.23,span:1.0,count:count(k,22,10),speed:-.06,up:.2,color,hot});
    } else if(route==='command') {
      const points=[[-.32,1.35,0],[-.1,.98,0],[0,.62,0],[.17,.98,0],[.34,1.35,0]];
      const sign=k.mesh('command-invocation-closing-sigil',stripGeometry(points,[.01,.075,.028,.065,.01]),
        {parent:g,style:'slash',color,hot,clip});
      animate(k,sign,.15,.86,.6,(u,age)=>{const expand=smooth((age-.15)/.2);sign.scale.set(.15+expand*.85,1,.7);sign.rotation.y=-.3+u*.35;sign.position.y=u*.14;});
      const ray=k.mesh('command-invocation-silent-pulse',new T.CylinderGeometry(1,1,.08,32,1,true),
        {parent:g,style:'shield',color,hot,clip});
      animate(k,ray,.29,.64,.4,(u)=>{const rr=r*(.25+u*.8);ray.scale.set(rr,1,rr);ray.position.y=.75;});
    } else {
      const points=Array.from({length:31},(_,j)=>{const u=j/30,a=u*TAU*1.4;return [Math.cos(a)*r*(.95-u*.76),.3+u*.85,Math.sin(a)*r*(.95-u*.76)];});
      const whisper=k.mesh('suggestion-invocation-single-inward-whisper',stripGeometry(points,points.map((_,j)=>.004+Math.sin(j/30*Math.PI)*.037)),
        {parent:g,style:'mist',color,hot,clip});
      animate(k,whisper,.18,1.15,.53,(u,age)=>{whisper.rotation.y=-u*.7;whisper.scale.setScalar(1-u*.18);});
      particles(k,g,'suggestion-invocation-soft-flecks',site,{start:.2,span:1.08,count:count(k,18,9),speed:-.055,up:.12,color,hot,size:.016});
    }
  }
}
function spiritualStrike(k) {
  k.duration=2.45;
  const color=0x8a9fba,hot=0xd9e8ed,impact=k.timing.impact;
  invocationFocus(k,color,hot);
  if(k.event.templateId || k.event.lifecycle?.phase==='sustain')return; // No restored attack or invented summon.
  for(const p of k.targets) {
    const g=k.group('spiritual-strike-contact-fragments',p);
    g.userData.presentationOnly=true;g.userData.noSummonedPosition=true;
    const direction=k.source.clone().sub(p);g.rotation.y=Math.atan2(direction.x,direction.z);
    const pivot=k.group('spiritual-strike-temporary-blade',[0,.78,0],g);
    const blade=k.mesh('spiritual-strike-shaped-edge',stripGeometry([[0,-.13,0],[0,.28,0],[0,.72,0],[0,.96,0]],[.06,.13,.095,.001],.025),
      {parent:pivot,style:'ice',color,hot});
    const guard=k.mesh('spiritual-strike-crossguard',new T.BoxGeometry(.43,.055,.075),{parent:pivot,style:'energy',color,hot,position:[0,-.15,0]});
    const grip=k.mesh('spiritual-strike-grip',new T.CylinderGeometry(.035,.045,.28,8),{parent:pivot,style:'ice',color:0x667d96,hot,position:[0,-.31,0]});
    for(const mesh of [blade,guard,grip])animate(k,mesh,impact-.2,.69,.64);
    k.updates.push(age=>{const u=smooth((age-(impact-.2))/.5);pivot.position.set(-.48+u*.9,.9+Math.sin(u*Math.PI)*.16,0);pivot.rotation.z=.8-u*2.0;});
    const points=Array.from({length:24},(_,j)=>{const u=j/23,a=-.2+u*2.1;return [Math.cos(a)*.63,.6+Math.sin(a)*.52,.02];});
    const trail=k.mesh('spiritual-strike-contact-fragments-trail',stripGeometry(points,points.map((_,j)=>.004+Math.sin(j/23*Math.PI)*.065)),
      {parent:g,style:'slash',color:0x7f9ba9,hot});
    animate(k,trail,impact,.47,.45,(u)=>{trail.rotation.z=-u*.4;});
    k.particles('spiritual-strike-contact-fragments-sparks',[0,.7,0],{parent:g,color,hot,count:count(k,24,12),size:.021,spread:.045,speed:.52,up:.24,gravity:.7,start:impact,span:.65});
  }
}

export function buildAuthoredSpellVisual(k) {
  const route=Object.hasOwn(ROUTES,k.event.spellId ?? '')?ROUTES[k.event.spellId]:null;
  if(!route || route[0]!==k.event.effect || route[1]!==k.event.visualVariant)return false;
  k.root.userData.authoredSpell=k.event.spellId;
  k.root.userData.authoredRoute=route[2];
  if(route[2].endsWith('-wall'))authoredWall(k,route[2]);
  else if(['command','hold-attempt','suggestion'].includes(route[2]))mentalInvocation(k,route[2]);
  else if(route[2]==='spirit-strike')spiritualStrike(k);
  else healing(k,route[2]);
  return true;
}
