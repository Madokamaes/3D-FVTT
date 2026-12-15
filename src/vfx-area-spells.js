import * as T from 'three';

// Presentation-only exceptions. A spell name establishes neither a footprint
// nor an outcome: only the already-authorized public native template does.
const ROUTES = Object.freeze({
  web: ['summon', 'vines'],
  'fog-cloud': ['cloud', 'swarm'],
  'insect-plague': ['cloud', 'swarm'],
  grease: ['mark', 'ground'],
  'black-tentacles': ['summon', 'vortex'],
  'stinking-cloud': ['summon', 'swarm'],
  cloudkill: ['cloud', 'swarm'],
  'sleet-storm': ['cloud', 'storm']
});
export const AREA_SPELL_IDS = Object.freeze(Object.keys(ROUTES));
const TAU = Math.PI * 2;
const clamp = v => Math.max(0, Math.min(1, v));
const smooth = v => { const x = clamp(v); return x * x * (3 - 2 * x); };
const count = (k, full, small) => k.economy ? small : full;

function show(k, mesh, alpha, start = .62) {
  k.updates.push(age => {
    const a = alpha * smooth((age - start) / .48) * (1 - smooth((age - 2.75) / .95));
    mesh.visible = a > .001; mesh.material.opacity = a;
  });
  return mesh;
}
function geometry(positions, indices = [], uvs = [], anchors = [], data = []) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  if (indices.length) g.setIndex(indices);
  g.setAttribute('areaUv', new T.Float32BufferAttribute(uvs.length ? uvs : new Array(positions.length / 3 * 2).fill(0), 2));
  if (anchors.length) g.setAttribute('areaAnchor', new T.Float32BufferAttribute(anchors, 3));
  if (data.length) g.setAttribute('areaData', new T.Float32BufferAttribute(data, 4));
  g.computeVertexNormals(); return g;
}
function merge(parts) {
  const p = [], n = [], uv = [], anchors = [], data = [];
  for (const part of parts) {
    const g = part.index ? part.toNonIndexed() : part;
    p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array);
    uv.push(...(g.attributes.areaUv?.array ?? new Array(g.attributes.position.count * 2).fill(0)));
    if (g.attributes.areaAnchor) anchors.push(...g.attributes.areaAnchor.array);
    if (g.attributes.areaData) data.push(...g.attributes.areaData.array);
    if (g !== part) g.dispose(); part.dispose();
  }
  const g = geometry(p, [], uv, anchors, data);
  g.setAttribute('normal', new T.Float32BufferAttribute(n, 3)); return g;
}
function surface(k, name, g, {color = 0x8e9293, hot = 0xbfc4c5, alpha = .6, fragment, motion = '', attributes = ''} = {}) {
  const mesh = k.mesh(name, g, {style: 'mist', color, hot, clip: true});
  const m = mesh.material;
  m.vertexShader = `attribute vec2 areaUv; varying vec2 areaV;\n${attributes}\n` + m.vertexShader
    .replace('void main(){vec4 q=vec4(position,1.);objectP=position;', `void main(){vec4 q=vec4(position,1.);objectP=position;areaV=areaUv;${motion}`);
  // Preserve the kernel's exact world-space polygon fragment test. Motion is
  // applied before worldP is computed, so flying/falling vertices are clipped too.
  m.fragmentShader = 'varying vec2 areaV;\n' + m.fragmentShader.slice(0, m.fragmentShader.indexOf('void main(){')) + `
void main(){if(!permitted(worldP))discard;
  vec3 c=tint; float a=opacity;
  ${fragment ?? 'c=mix(tint,hot,.25);'}
  if(a<.006)discard;gl_FragColor=vec4(c,a);
  #include <colorspace_fragment>
}`;
  m.blending = T.NormalBlending; m.needsUpdate = true;
  mesh.frustumCulled = false;
  return show(k, mesh, alpha);
}
// Deterministic triangle sampling avoids rejection starvation in a thin rotated
// ray and never uses the template anchor or a concave polygon's centroid as an
// assumed interior point. All coordinates come from the public footprint.
function footprint(k) {
  const a = k.area, points = a.points.map(([x, z]) => new T.Vector2(x, z));
  const triangles = T.ShapeUtils.triangulateShape(points, []);
  const weights = triangles.map(t => {
    const [p, q, r] = t.map(i => points[i]);
    return Math.abs((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)) / 2;
  });
  const total = weights.reduce((x, y) => x + y, 0);
  const width = a.bounds.maxX - a.bounds.minX, depth = a.bounds.maxZ - a.bounds.minZ;
  const size = Math.max(.05, Math.sqrt(total));
  function sample(n) {
    const out = [];
    for (let j = 0; j < n && total > 1e-8; j++) {
      let w = k.rng() * total, i = 0;
      while (i < weights.length - 1 && (w -= weights[i]) > 0) i++;
      const [p, q, r] = triangles[i].map(v => points[v]);
      const u = Math.sqrt(k.rng()), v = k.rng();
      const x = p.x * (1 - u) + q.x * u * (1 - v) + r.x * u * v;
      const z = p.y * (1 - u) + q.y * u * (1 - v) + r.y * u * v;
      if (a.contains(x, z)) out.push(new T.Vector3(x, a.center.y, z));
    }
    return out;
  }
  const info = {points, triangles, sample, size, width, depth, y: a.center.y, area: total};
  k.root.userData.areaFootprint = {pointCount: points.length, area: total, elevation: a.center.y};
  return info;
}
function polygon(f, lift = .02) {
  return geometry(f.points.flatMap(p => [p.x, f.y + lift, p.y]), f.triangles.flat(), f.points.flatMap(p => [p.x, p.y]));
}
function ribbon(points, width) {
  const p = [], uv = [], ix = [];
  points.forEach((a, i) => {
    const b = points[Math.min(points.length - 1, i + 1)], c = points[Math.max(0, i - 1)];
    const direction = b.clone().sub(c); direction.y = 0; direction.normalize();
    const side = new T.Vector3(-direction.z, 0, direction.x).multiplyScalar(width / 2);
    p.push(...a.clone().sub(side).toArray(), ...a.clone().add(side).toArray());
    uv.push(i / (points.length - 1), 0, i / (points.length - 1), 1);
    if (i) {const n = i * 2; ix.push(n - 2, n, n - 1, n, n + 1, n - 1);}
  });
  return geometry(p, ix, uv);
}
function web(k, f) {
  const candidates=f.sample(36), centers=[];
  if(!candidates.length)return;
  centers.push(candidates[0]);
  while(centers.length<count(k,3,2)) {
    const next=candidates.reduce((best,p)=>{
      const distance=Math.min(...centers.map(q=>p.distanceToSquared(q)));
      return distance>best.distance?{p,distance}:best;
    },{p:candidates[0],distance:-1});centers.push(next.p);
  }
  const strands=[],cross=[],knots=[],n=count(k,10,7);
  const thickness=Math.min(.032,Math.max(.015,f.size*.0046));
  // Ray-edge intersections keep each radial skeleton in its own connected
  // public polygon section, including the elbows of a concave footprint.
  function reach(p,angle) {
    const dx=Math.cos(angle),dz=Math.sin(angle);let nearest=Math.max(.05,f.size*.62);
    for(let i=0;i<f.points.length;i++) {
      const a=f.points[i],b=f.points[(i+1)%f.points.length],ex=b.x-a.x,ez=b.y-a.y;
      const denominator=dx*ez-dz*ex;if(Math.abs(denominator)<1e-10)continue;
      const ax=a.x-p.x,az=a.y-p.z,t=(ax*ez-az*ex)/denominator,u=(ax*dz-az*dx)/denominator;
      if(t>1e-6&&u>=0&&u<=1)nearest=Math.min(nearest,t);
    }
    return nearest*.91;
  }
  centers.forEach((center,cluster)=>{
    const hub=center.clone().add(new T.Vector3(0,.13+cluster*.045,0));
    const tips=Array.from({length:n},(_,i)=>{
      const angle=i/n*TAU+cluster*.63+(k.rng()-.5)*.13,r=reach(center,angle);
      return center.clone().add(new T.Vector3(Math.cos(angle)*r,.055+k.rng()*.17,Math.sin(angle)*r));
    });
    for(let i=0;i<n;i++) {
      const tip=tips[i];
      strands.push(ribbon(Array.from({length:7},(_,j)=>hub.clone().lerp(tip,j/6).add(new T.Vector3(0,-.045*Math.sin(j/6*Math.PI),0))),thickness));
      for(let ring=1;ring<=3;ring++) {
        if((i+ring+cluster)%7===0)continue;
        const t=ring/3.6,q=hub.clone().lerp(tip,t),r=hub.clone().lerp(tips[(i+1)%n],t);
        cross.push(ribbon(Array.from({length:5},(_,j)=>q.clone().lerp(r,j/4).add(new T.Vector3(0,-.022*Math.sin(j/4*Math.PI),0))),thickness*.59));
      }
      if(i%3===0)knots.push(new T.OctahedronGeometry(thickness*.88,0).translate(tip.x,tip.y,tip.z));
    }
    if(cluster)cross.push(ribbon(Array.from({length:8},(_,j)=>hub.clone().lerp(centers[cluster-1].clone().add(new T.Vector3(0,.15,0)),j/7)
      .add(new T.Vector3(0,-.06*Math.sin(j/7*Math.PI),0))),thickness*.72));
  });
  const silk='float edge=1.-smoothstep(.32,.5,abs(areaV.y-.5));a*=edge;c=mix(tint,hot,.23+.13*sin(areaV.x*19.));';
  surface(k,'area-web-tensioned-main-fibers',merge(strands),{color:0xaeb0a5,hot:0xd3d5c9,alpha:.75,fragment:silk});
  surface(k,'area-web-cross-connecting-silk',merge(cross),{color:0xaeb0a5,hot:0xd3d5c9,alpha:.60,fragment:silk});
  surface(k,'area-web-fixed-fiber-junctions',merge(knots),{color:0xa8afa4,hot:0xd5d8c9,alpha:.58});
}
function sheet(center, length, width, height, yaw, segments = 8, rows = 4) {
  const p = [], uv = [], ix = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= segments; i++) {
    const u = i / segments, v = j / rows, x = (u - .5) * length, z = (v - .5) * width;
    p.push(center.x + x * Math.cos(yaw) - z * Math.sin(yaw), center.y + height * Math.sin(u * Math.PI) * Math.sin(v * Math.PI), center.z + x * Math.sin(yaw) + z * Math.cos(yaw));
    uv.push(u, v);
    if (j && i) {const n = j * (segments + 1) + i; ix.push(n - segments - 2, n - 1, n - segments - 1, n - 1, n, n - segments - 1);}
  }
  return geometry(p, ix, uv);
}
function fog(k, f) {
  const sites = f.sample(count(k, 16, 8));
  for (let layer = 0; layer < 2; layer++) {
    const parts = sites.filter((_, i) => i % 2 === layer).map((p, i) => {
      const center=p.clone().add(new T.Vector3(0,.25+layer*.48+(i%3)*.12,0));
      const g=sheet(center,Math.min(3.4,f.size*(.5+(i%3)*.1)),Math.min(2.7,f.size*.44),.24+layer*.16,.34+i*.9,count(k,8,6),4);
      if(i%3!==0)g.translate(-center.x,-center.y,-center.z).rotateX((i%2?.72:-.58)).rotateZ((i%3-1)*.3).translate(center.x,center.y,center.z);
      return g;
    });
    if (parts.length) surface(k, `area-fog-airy-crossing-bands-${layer}`, merge(parts), {color:0x929ba0, hot:0xd6dadd, alpha:layer ? .42 : .48,
      fragment:`vec2 uv=areaV*2.-1.;
        float n=texture2D(flowTex,worldP.xz*.42+worldP.yy*.19+vec2(age*.032,-age*.019)).r;
        float detail=texture2D(flowTex,worldP.xz*1.19+vec2(-age*.04,seed)).r;
        float edge=1.-smoothstep(.05,.96,dot(uv,uv)+(detail-.5)*.48);
        float density=smoothstep(.29,.72,n*.73+detail*.27);a*=edge*density*.9;c=mix(tint,hot,density*.67);`});
  }
}
function decorated(g, anchor, data, wing = false) {
  const p = g.attributes.position, anchors = [], values = [], uv = [];
  for (let i = 0; i < p.count; i++) {anchors.push(...anchor.toArray()); values.push(...data); uv.push(wing ? 1 : 0, 0);}
  g.setAttribute('areaAnchor', new T.Float32BufferAttribute(anchors, 3));
  g.setAttribute('areaData', new T.Float32BufferAttribute(values, 4));
  g.setAttribute('areaUv', new T.Float32BufferAttribute(uv, 2)); return g;
}
const flightAttributes = 'attribute vec3 areaAnchor; attribute vec4 areaData; uniform float age;';
const flight = `float phase=areaData.x;float heading=areaData.y+sin(age*.83+phase)*.7;
  q.y+=areaUv.x*abs(q.x)*sin(age*39.+phase)*.83;
  q.xz=mat2(cos(heading),sin(heading),-sin(heading),cos(heading))*q.xz;
  q.xyz+=areaAnchor+vec3(sin(age*1.7+phase)*areaData.z,sin(age*2.1+phase)*.085,cos(age*1.3+phase)*areaData.z);`;
function insects(k, f) {
  const bodies = [], wings = [], sites = f.sample(count(k, 64, 28));
  for (let i = 0; i < sites.length; i++) {
    const p = sites[i].clone().add(new T.Vector3(0, .22 + k.rng() * 1.55, 0));
    const size = .8 + k.rng() * .6, data = [k.rng() * TAU, k.rng() * TAU, Math.min(.22, k.area.clearance(p.x, p.z) * .55), size];
    bodies.push(decorated(new T.OctahedronGeometry(1, 0).scale(.021 * size, .02 * size, .052 * size), p, data));
    for (const sign of [-1, 1]) {
      const g = geometry([0,0,.025*size,sign*.079*size,.008*size,.003*size,sign*.052*size,0,-.039*size,0,0,-.025*size], [0,1,2,0,2,3]);
      wings.push(decorated(g, p, data, true));
    }
  }
  if (!bodies.length) return;
  surface(k, 'area-insects-discrete-tapered-bodies', merge(bodies), {color:0x262d22, hot:0x77775e, alpha:.97, attributes:flightAttributes, motion:flight,
    fragment:'float light=.25+.6*abs(dot(normalize(normalV),normalize(vec3(.3,.8,.4))));c=mix(tint,hot,light*.6);'});
  surface(k, 'area-insects-paired-fluttering-wings', merge(wings), {color:0x8b9177, hot:0xc5cbb0, alpha:.56, attributes:flightAttributes, motion:flight,
    fragment:'c=mix(tint,hot,.4);a*=.72+.2*sin(age*39.+seed);'});
}
function grease(k, f) {
  surface(k, 'area-grease-irregular-ground-film', polygon(f, .026), {color:0x242821, hot:0x6f7364, alpha:.79,
    fragment:`vec2 p=worldP.xz;float n=texture2D(flowTex,p*.71+seed).r;
      float pool=smoothstep(.31,.49,n);float striation=texture2D(flowTex,p*vec2(.38,1.7)+vec2(age*.006,0.)).r;
      float shine=pow(max(0.,1.-abs(striation-.52)*12.),7.);
      a*=pool*(.7+n*.25);c=mix(tint,hot,n*.24+shine*.6);`});
  const beads = f.sample(count(k, 18, 8)).map((p, i) => new T.SphereGeometry(1, count(k, 8, 6), 3)
    .scale(.036 + i % 3 * .014, .008, .024 + i % 4 * .014).rotateY(i * 2.4).translate(p.x, p.y + .035, p.z));
  if (beads.length) surface(k, 'area-grease-small-surface-beads', merge(beads), {color:0x282b26, hot:0x8a9380, alpha:.7,
    fragment:'float rim=pow(1.-abs(dot(normalize(normalV),normalize(viewV))),4.);c=mix(tint,hot,rim*.58);'});
}
function trace(k) {
  if (!k.event.motion || k.event.lifecycle?.phase === 'sustain') return;
  const mesh = k.mesh('source-casting-area-neutral-trace', new T.OctahedronGeometry(.045, 0),
    {position:k.source, style:'mist', color:0x828c8b, hot:0xb4bdb7, alpha:.2});
  k.updates.push(age => {mesh.material.opacity=.2*smooth(age/.12)*(1-smooth((age-.45)/.45));mesh.visible=mesh.material.opacity>.001;});
}
function taperedLimb(root, height, radius, bend, phase, segments, sides) {
  const p=[], uv=[], ix=[], anchors=[], data=[];
  const controls=[[0,0,0],[bend*.22,height*.2,0],[-bend*.45,height*.5,bend*.1],
    [bend*.32,height*.8,-bend*.1],[bend*.9,height,.06],[bend*1.3,height*.95,.12],[bend*1.14,height*.79,.16]]
    .map(([x,y,z])=>new T.Vector3(root.x+x*Math.cos(phase)-z*Math.sin(phase),root.y+y,root.z+x*Math.sin(phase)+z*Math.cos(phase)));
  const curve=new T.CatmullRomCurve3(controls);const path=t=>curve.getPoint(t);
  for(let j=0;j<=segments;j++) {
    const t=j/segments, point=path(t), tangent=path(Math.min(1,t+.015)).sub(path(Math.max(0,t-.015))).normalize();
    const side=new T.Vector3(0,0,1).cross(tangent).normalize(), across=tangent.clone().cross(side).normalize();
    const r=radius*Math.pow(1-t,1.1)*(1+.15*Math.sin(t*9.))+.006;
    for(let i=0;i<=sides;i++) {
      const a=i/sides*TAU, q=point.clone().addScaledVector(side,Math.cos(a)*r).addScaledVector(across,Math.sin(a)*r);
      p.push(...q.toArray());uv.push(t,i/sides);anchors.push(...root.toArray());data.push(phase,height,bend,0);
      if(j&&i){const n=j*(sides+1)+i;ix.push(n-sides-2,n-1,n-sides-1,n-1,n,n-sides-1);}
    }
  }
  return geometry(p,ix,uv,anchors,data);
}
function tentacles(k,f) {
  const sites=f.sample(count(k,7,4)), limbs=[], suckers=[];
  for(let i=0;i<sites.length;i++) {
    const p=sites[i].clone().add(new T.Vector3(0,.026,0)), h=.85+k.rng()*.95, radius=.115+k.rng()*.04;
    const phase=k.rng()*TAU, bend=Math.min(.5,Math.max(.12,k.area.clearance(p.x,p.z)*.6));
    limbs.push(taperedLimb(p,h,radius,bend,phase,count(k,14,10),count(k,7,5)));
    // Each root is a small irregular wet mound, never a portal or magic circle.
    suckers.push(new T.SphereGeometry(1,8,4).scale(radius*1.35,.035,radius*1.15).translate(p.x,p.y,p.z));
  }
  if(!limbs.length)return;
  const move=`float t=areaV.x;float phase=areaData.x;float grow=smoothstep(.62,1.1,age);
    q.y=areaAnchor.y+(q.y-areaAnchor.y)*grow;
    q.x+=sin(age*1.35+phase+t*2.4)*.17*t*t;
    q.z+=cos(age*1.12+phase+t*3.1)*.13*t*t;`;
  surface(k,'area-tentacles-curved-tapering-limbs',merge(limbs),{color:0x11171d,hot:0x53616b,alpha:.96,
    attributes:flightAttributes,motion:move,
    fragment:`float ridge=pow(.5+.5*sin(areaV.x*83.+areaV.y*9.),12.);
      float sheen=pow(1.-abs(dot(normalize(normalV),normalize(viewV))),3.);
      c=mix(tint,hot,.08+sheen*.46+ridge*.08);`});
  surface(k,'area-tentacles-rooted-wet-bases',merge(suckers),{color:0x172027,hot:0x55616a,alpha:.73,
    fragment:'c=mix(tint,hot,.15+pow(1.-abs(dot(normalize(normalV),normalize(viewV))),4.)*.3);'});
}
function stink(k,f) {
  const sites=f.sample(count(k,10,5));
  const lobes=sites.map((p,i)=>{
    const g=new T.SphereGeometry(1,count(k,12,8),6),positions=g.attributes.position;
    for(let j=0;j<positions.count;j++) {
      const x=positions.getX(j),y=positions.getY(j),z=positions.getZ(j),w=1+.12*Math.sin(x*6+z*4+i);
      positions.setXYZ(j,p.x+x*Math.min(1.35,f.size*.28)*w,p.y+.31+y*(.23+(i%3)*.06)*w,p.z+z*Math.min(.9,f.size*.21)*w);
    }
    g.computeVertexNormals();return g;
  });
  if(lobes.length)surface(k,'area-stink-low-wet-gas-pockets',merge(lobes),{color:0x676348,hot:0xa49e6d,alpha:.79,
    fragment:`float face=abs(dot(normalize(normalV),normalize(viewV)));
      float n=texture2D(flowTex,worldP.xz*.77+worldP.yy*.43+vec2(sin(age*.22)*.16,age*.025)).r;
      float detail=texture2D(flowTex,worldP.xy*1.4+vec2(age*.015,seed)).r;
      float thick=smoothstep(.28,.69,n*.7+detail*.3);a*=pow(face,1.5)*thick*.85;c=mix(tint,hot,thick*.50);`});
  const bubbles=sites.slice(0,count(k,6,3)).map((p,i)=>{
    const g=new T.SphereGeometry(1,8,4,0,TAU,0,Math.PI/2);
    const radius=.10+(i%3)*.06;g.scale(radius,radius*.7,radius).translate(p.x,p.y+.04,p.z);
    const uv=[];for(let j=0;j<g.attributes.position.count;j++)uv.push(i*.173,0);
    g.setAttribute('areaUv',new T.Float32BufferAttribute(uv,2));return g;
  });
  if(bubbles.length)surface(k,'area-stink-sparse-wet-bubble-caps',merge(bubbles),{color:0x746d46,hot:0xb4a878,alpha:.48,
    fragment:`float cycle=fract(age*.32+areaV.x);float rise=smoothstep(.0,.16,cycle)*(1.-smoothstep(.28,.48,cycle));
      float rim=pow(1.-abs(dot(normalize(normalV),normalize(viewV))),3.);a*=rise*(.13+rim*.87);c=mix(tint,hot,rim*.6);`});
  const curls=sites.slice(0,count(k,7,3)).map((p,i)=>sheet(p.clone().add(new T.Vector3(0,.17,0)),Math.min(2,f.size*.4),.35,.09,i*1.4,8,3));
  if(curls.length)surface(k,'area-stink-low-rolling-moist-curls',merge(curls),{color:0x77734e,hot:0xaca778,alpha:.23,
    fragment:`float edge=sin(areaV.x*3.14159)*sin(areaV.y*3.14159);
      float n=texture2D(flowTex,worldP.xz*.8+vec2(age*.03,-age*.025)).r;a*=edge*edge*n;c=mix(tint,hot,n*.4);`});
}
function toxic(k,f) {
  const sites=f.sample(count(k,10,5));
  const tongues=sites.map((p,i)=>sheet(p.clone().add(new T.Vector3(0,.12+(i%3)*.075,0)),Math.min(4.2,f.size*.87),Math.min(1.7,f.size*.31),.12+(i%3)*.035,.6+(i%2)*.45,count(k,10,6),4));
  if(tongues.length)surface(k,'area-toxic-dense-creeping-smoke-tongues',merge(tongues),{color:0x414c35,hot:0x8e955b,alpha:.9,
    fragment:`vec2 uv=areaV*2.-1.;float detail=texture2D(flowTex,worldP.xz*1.3+vec2(age*.02,seed)).r;
      float edge=1.-smoothstep(.04,.98,dot(uv,uv)+(detail-.5)*.62);
      float n=texture2D(flowTex,worldP.xz*vec2(.35,.9)+vec2(age*.047,-age*.018)).r;
      float thick=smoothstep(.16,.65,n);a*=edge*(.20+thick*.74);c=mix(tint,hot,thick*.34);`});
  const folds=sites.slice(0,count(k,6,3)).map((p,i)=>{
    const center=p.clone().add(new T.Vector3(0,.58+(i%3)*.15,0));
    const g=sheet(center,Math.min(2.7,f.size*.57),Math.min(.95,f.size*.22),.15,.9+i*.26,count(k,10,6),4);
    g.translate(-center.x,-center.y,-center.z).rotateX(i%2?.42:-.34).translate(center.x,center.y,center.z);return g;
  });
  if(folds.length)surface(k,'area-toxic-heavy-upright-smoke-folds',merge(folds),{color:0x4d573a,hot:0x8a8f5a,alpha:.39,
    fragment:`vec2 uv=areaV*2.-1.;float n=texture2D(flowTex,worldP.xz*.9+vec2(-age*.048,age*.018)).r;
      float edge=1.-smoothstep(.02,.92,dot(uv,uv)+(n-.5)*.7);
      a*=edge*smoothstep(.23,.62,n);c=mix(tint,hot,n*.47);`});
  const threads=f.sample(count(k,16,7)).map((p,i)=>ribbon(Array.from({length:6},(_,j)=>{
    const t=j/5;return p.clone().add(new T.Vector3(t*.36,.12+Math.sin(t*Math.PI)*.16,Math.sin(t*3+i)*.06));
  }),.014));
  if(threads.length)surface(k,'area-toxic-fine-dry-drifting-filaments',merge(threads),{color:0x797d4e,hot:0xb0af71,alpha:.25,
    fragment:'a*=sin(areaV.x*3.14159)*(.4+.3*sin(age*.7+worldP.x));c=mix(tint,hot,.2);'});
}
function sleet(k,f) {
  const sites=f.sample(count(k,96,40)), streaks=[], splashes=[];
  for(let i=0;i<sites.length;i++) {
    const p=sites[i].clone(), phase=k.rng(), top=2.25+k.rng()*.65;
    const g=geometry([-.006,.10,0,.006,.10,0,.039,-.13,.013,.027,-.13,.013],[0,1,2,0,2,3]);
    streaks.push(decorated(g,p,[phase,top,0,0]));
    if(i<count(k,24,10)) {
      const s=geometry([-.042,.024,0,0,.068,.006,.006,.022,0,0,.022,0,.04,.048,.023,.046,.019,.028],[0,1,2,3,4,5]);
      const uv=Array.from({length:s.attributes.position.count},()=>[phase,0]).flat();
      decorated(s,p,[phase,top,0,0]);s.setAttribute('areaUv',new T.Float32BufferAttribute(uv,2));splashes.push(s);
    }
  }
  if(streaks.length)surface(k,'area-sleet-slanting-fine-ice-rain',merge(streaks),{color:0x8eafb8,hot:0xd5e8e9,alpha:.71,
    attributes:flightAttributes,motion:`float fall=fract(age*1.72+areaData.x);q.xyz+=areaAnchor+vec3((fall-.5)*.27,areaData.y*(1.-fall)+.04,(fall-.5)*.07);`,
    fragment:'c=mix(tint,hot,.58);a*=.86;'});
  if(splashes.length)surface(k,'area-sleet-short-ground-ice-chips',merge(splashes),{color:0x9cbac0,hot:0xd8e4e4,alpha:.78,
    attributes:flightAttributes,motion:'q.xyz+=areaAnchor;',
    fragment:'float impact=fract(age*1.72+areaV.x);a*=1.-smoothstep(.015,.16,impact);c=mix(tint,hot,.55);'});
  const haze=f.sample(count(k,5,3)).map((p,i)=>sheet(p.clone().add(new T.Vector3(0,.16,0)),Math.min(3.2,f.size*.68),Math.min(2,f.size*.38),.20,i*.35,count(k,8,6),3));
  if(haze.length)surface(k,'area-sleet-light-ground-mist',merge(haze),{color:0x768e99,hot:0xb0c2c7,alpha:.22,
    fragment:`vec2 uv=areaV*2.-1.;float edge=1.-smoothstep(.1,1.,dot(uv,uv));
      float n=texture2D(flowTex,worldP.xz*.6+vec2(age*.043,0.)).r;a*=edge*n;c=mix(tint,hot,n*.6);`});
}
const BUILDERS = {web, 'fog-cloud':fog, 'insect-plague':insects, grease, 'black-tentacles':tentacles,
  'stinking-cloud':stink, cloudkill:toxic, 'sleet-storm':sleet};
export function buildAreaSpellVisual(k) {
  const id = k.event.spellId, route = typeof id === 'string' && Object.hasOwn(ROUTES, id) ? ROUTES[id] : null;
  if (!route || route[0] !== k.event.effect || route[1] !== k.event.visualVariant || !BUILDERS[id]) return false;
  k.root.userData.areaSpell = id; k.root.userData.presentationOnly = true; k.duration = 3.7;
  if (!k.area || k.event.spatial === false || k.event.geometryMasked === true) {trace(k); return true;}
  const f = footprint(k); BUILDERS[id](k, f); return true;
}
