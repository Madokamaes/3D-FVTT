import {
  BufferAttribute, BufferGeometry, DoubleSide,
  Mesh, MeshStandardMaterial, Vector3
} from "three";

// Metres in the authored board, before placeSceneModel applies the FVTT origin.
// The base GLB, native doors, ladder bays and movement surfaces remain independent.
const { PI, sin, cos } = Math;
const sides = [-1, 1];
const lime = [1.62, 1.53, 1.26], marble = [2.12, 2.05, 1.78];
const brick = [.88, .358, .239], umber = [.38, .24, .17], shade = [.052, .046, .043];
const gold = [.68, .396, .099], madder = [.199, .018, .022];
const white = [1, 1, 1];
const tint = (c, f) => c.map(k => k * f);

// Pack flat normals and linear tints. Only material boundaries split a batch.
// The trim borrows the board's existing PBR maps, without copying their pixels.
export class Course {
  constructor(material, capacity=256, accents=false) {
    this.material = material;
    this.count=0;
    this.indices=[];
    this.positions=new Float32Array(capacity*3);
    this.normals=new Int16Array(capacity*3);
    this.colors=new Uint8Array(capacity*3);
    this.uv=accents ? null : new Float32Array(capacity*2);
    this.effects=accents ? new Int8Array(capacity*2) : null;
    this.n = new Vector3(); this.edge = new Vector3(); this.origin = new Vector3();
  }
  face(points, color, uv) {
    const { n, edge, origin } = this;
    origin.fromArray(points[0]);
    n.fromArray(points[1]).sub(origin).cross(edge.fromArray(points[2]).sub(origin)).normalize();
    if (!n.lengthSq()) return;
    const base=this.count;
    this.count+=points.length;
    if (this.count*3>this.positions.length) {
      for (const key of ["positions","normals","uv","colors","effects"]) {
        const values=this[key];
        if (!values) continue;
        const grown=new values.constructor(values.length*2);
        grown.set(values); this[key]=grown;
      }
    }
    const horizontal = Math.abs(n.y) > .72, alongZ = !horizontal && Math.abs(n.x) > Math.abs(n.z);
    for (let i = 0; i < points.length; i++) {
      const [x,y,z] = points[i];
      const j=(base+i)*3, k=(base+i)*2;
      this.positions[j]=x; this.positions[j+1]=y; this.positions[j+2]=z;
      this.normals[j]=Math.round(n.x*32767); this.normals[j+1]=Math.round(n.y*32767); this.normals[j+2]=Math.round(n.z*32767);
      for (let c=0;c<3;c++) this.colors[j+c]=Math.round(96*color[c]);
      if (this.effects) {
        this.effects[k]=Math.round(127*(points[i][3] ?? 0));
        this.effects[k+1]=Math.round(127*(points[i][4] ?? 0));
      } else {
        this.uv[k]=uv ? uv[i][0] : (alongZ ? z : x)*.183;
        this.uv[k+1]=uv ? uv[i][1] : (horizontal ? z : -y)*.183;
      }
      if (i >= 2) this.indices.push(base, base+i-1, base+i);
    }
  }
  box(x,y,z,w,h,d,color,angle=0) {
    const dx = cos(angle)*w/2, dz = -sin(angle)*w/2, sx = sin(angle)*d/2, sz = cos(angle)*d/2;
    const rim = [[x-dx-sx,y,z-dz-sz],[x-dx+sx,y,z-dz+sz],[x+dx+sx,y,z+dz+sz],[x+dx-sx,y,z+dz-sz]];
    const cap = rim.map(([u,v,t]) => [u,v+h,t]);
    this.face(cap,color);
    this.face([...rim].reverse(),tint(color,.67));
    for (let i=0;i<4;i++) {
      const j=(i+1)%4;
      this.face([rim[i],rim[j],cap[j],cap[i]],color);
    }
  }
  finish(root) {
    if (!this.indices.length) return;
    const g = new BufferGeometry();
    const attribute=(name,data,size,normalized=false)=>{
      if (!data) return;
      const end=size*this.count;
      // Avoid retaining oversized staging buffers for small district batches.
      const packed=end<data.length*.8 ? data.slice(0,end) : data.subarray(0,end);
      g.setAttribute(name,new BufferAttribute(packed,size,normalized));
    };
    attribute("position",this.positions,3);
    attribute("normal",this.normals,3,true);
    attribute("color",this.colors,3,true);
    attribute("uv",this.uv,2);
    attribute("wallEffect",this.effects,2,true);
    g.setIndex(this.indices);
    g.computeBoundingBox(); g.computeBoundingSphere();
    const mesh = new Mesh(g,this.material);
    mesh.name = "Garrison " + this.material.name;
    mesh.raycast = () => {};
    root.add(mesh); return mesh;
  }
}

// Extruded radial voussoirs, including the recessed intrados and the lime bed.
// A different rise lets the same tooling follow the shallow native gate vault.
export function arch(b,pt,x,y,rx,ry,width,count,projection,back,accent) {
  for (let i=0;i<count;i++) {
    const c = i===(count-1)/2, red = accent && i%3!==1;
    const color = tint(c ? marble : red ? brick : lime, .96+.085*sin(i*71));
    const a = PI*i/count, t = PI*(i+1)/count;
    const point = (angle,r,d) => pt(x+(rx+width*r)*cos(angle),y+(ry+width*r)*sin(angle),d);
    const depth = projection + (c ? .045 : .012*sin(i*11));
    const u = point(a,0,depth), v = point(t,0,depth), l = point(t,1,depth), r = point(a,1,depth);
    b.face([point(a,0,back),point(t,0,back),v,u],tint(color,.76));
    b.face([l,r,point(a,1,back),point(t,1,back)],color);
    b.face([u,v,l,r],color);
    b.face([u,r,point(a,1,back),point(a,0,back)],umber);
  }
}

// Draped standards with a woven ochre selvedge and an eight-pointed sun.
function standard(b,x,y,z,side,w,h) {
  const at = (u,v,d=0) => [x+u*w, y-h*v-.32*(1-2*Math.abs(u))*v**5,
    z+side*(.09+.052*sin(14*u+v)*(.4+v)+.036*cos(8*u-3*v)+d),side*v];
  const stops = [-.5,-.46,-.43,-.32,-.21,-.105,0,.105,.21,.32,.43,.46,.5];
  for (let i=1;i<stops.length;i++) {
    const a=stops[i-1], t=stops[i];
    let v=0;
    for (const k of [.04,.064,.25,.46,.66,.84,.94,.96,1]) {
      const edge = k===.064 || k===.96 || i===2 || i===stops.length-2;
      b.face([at(a,v),at(t,v),at(t,k),at(a,k)],edge ? gold : tint(madder,.92+.1*sin(i*4)));
      v=k;
    }
  }
  const polar = (a,r) => at(r*cos(a),.42+r*w/h*sin(a),.024);
  for (let i=0;i<32;i++) {
    const a=i*PI/16, t=(i+1)*PI/16;
    b.face([polar(a,.314),polar(t,.314),polar(t,.34),polar(a,.34)],gold);
    const radius = j => j%2 ? .114 : j%4 ? .206 : .286;
    b.face([polar(a,0),polar(a,radius(i)),polar(t,radius(i+1))],gold);
  }
  b.box(x,y,z+side*.09,w+.32,.067,.078,gold);
}

// The lower portal retains a full 6.096 m opening and the animated leaves.
// Pair a limestone reveal with a narrow brick relieving arch and stepped imposts.
function portal(b,cloth,z,side,outer) {
  const pt = (x,y,d) => [30.48+x,y,z+side*(2.49+d)];
  arch(b,pt,0,4.267,3.057,1.011,.56,19,.205,-.025,false);
  arch(b,pt,0,4.267,3.62,1.58,.17,43,.164,.005,true);
  for (const s of sides) {
    const x=30.48+s*3.39;
    for (let i=0;i<9;i++) {
      const h=i*.474;
      b.box(x,h,z+side*2.571,.64,.462,.275+.024*cos(i*7),tint(lime,.92+.09*sin(i*5)));
    }
    for (const [y,w,h,d,c] of [[0,.72,.37,.49,umber],[.37,.72,.11,.45,lime],
      [3.93,.71,.12,.43,brick],[4.05,.72,.15,.52,marble],[4.2,.72,.07,.57,lime]])
      b.box(x,y,z+side*2.55,w,h,d,c);
    if (!outer || side<0) {
      const pier=30.48+s*4.77;
      b.box(pier,.04,z+side*2.48,1.35,5.49,.36,white);
      for (const y of [.23,.49,4.54,5.31,5.55])
        b.box(pier,y,z+side*2.51,1.5,.145,.52,y===4.54?brick:lime);
      standard(cloth,pier,5.23,z+side*2.79,side,1.07,3.18);
    }
  }
  b.box(30.48,6.10,z+side*2.63,7.71,.115,.415,lime);
  b.box(30.48,6.215,z+side*2.64,7.84,.075,.51,marble);
}

function gallery(b,tile,z,outer) {
  // The native wall walks end at the portals. Keep the closed end walls.
  const span=2.54, spring=8.22, crown=9.61;
  for (const s of sides) {
    const pt = (x,y,d) => [30.48+x,y,z+s*(2.705+d)];
    for (let i=-1;i<=1;i++) {
      const mid=i*span;
      arch(b,pt,mid,spring,.935,.99,.25,17,.11,-.775,true);
      for (let k=0;k<16;k++) {
        const edge = j => [mid+1.179*cos(j*PI/16),spring+1.23*sin(j*PI/16)];
        const [x,h]=edge(k),[u,v]=edge(k+1);
        for (const d of [0,-.73])
          b.face([pt(x,h,d),pt(u,v,d),pt(u,crown,d),pt(x,crown,d)],white);
      }
      b.box(30.48+mid,6.41,z+s*2.345,span,.66,.72,white);
      b.box(30.48+mid,7.07,z+s*2.345,span,.125,.82,lime);
    }
    for (const i of [-1.5,-.5,.5,1.5]) {
      const x=30.48+i*span;
      b.box(x,6.29,z+s*2.33,.657,1.96,.765,lime);
      b.box(x,spring,z+s*2.33,.195,1.39,.75,white);
      for (const [y,w,h,c] of [[6.41,.91,.17,umber],[6.58,.905,.146,lime],[7.22,.79,.13,marble],
        [7.94,.77,.1,brick],[8.04,.84,.12,lime],[8.16,.94,.073,marble]])
        b.box(x,y,z+s*2.33,w,h,.96,c);
    }
    b.box(30.48,9.44,z+s*2.35,8.16,.16,.84,brick);
    b.box(30.48,9.60,z+s*2.35,8.61,.155,1.1,lime);
    for (let i=-9;i<=9;i++) b.box(30.48+i*.432,9.29,z+s*2.77,.19,.22,.25,lime);
  }
  for (const s of sides) {
    // Open timber screens terminate the two wall walks below the gallery.
    b.box(30.48+s*3.73,6.43,z,.32,.18,4.22,umber);
    b.box(30.48+s*3.73,8.96,z,.32,.23,4.22,umber);
    for (let j=-5;j<=5;j++) b.box(30.48+s*3.73,6.61,z+j*.312,.135,2.35,.11,umber);
    b.box(30.48+s*3.73,7.59,z,.22,.12,3.4,umber);
  }
  b.box(30.48,9.68,z,8.42,.21,5.56,umber);
  if (outer) {
    b.box(30.48,9.89,z,8.38,.41,5.55,white);
    b.box(30.48,10.30,z,8.59,.105,5.76,lime);
    for (const s of sides) {
      for (let i=-2;i<=2;i++) {
        b.box(30.48+i*1.84,10.405,z+s*2.34,.95,.77,.88,white);
        b.box(30.48+i*1.84,11.175,z+s*2.34,1.07,.11,.99,marble);
      }
      for (const d of [-1,1]) b.box(30.48+s*3.68,10.405,z+d*.83,.95,.78,.82,lime);
    }
    return;
  }
  // Red pantiles on a low hipped roof with a capped ridge and projecting eaves.
  b.box(30.48,9.89,z,9.34,.155,6.58,umber);
  for (const s of sides) {
    const a=[25.69,10.04,z+s*3.36], c=[35.27,10.04,z+s*3.36];
    const l=[29.05,11.92,z], r=[31.91,11.92,z];
    tile.face([a,c,r,l],white,[[0,1.8],[4.4,1.8],[2.86,0],[1.54,0]]);
    tile.face([[30.48+s*4.79,10.04,z-3.36],[30.48+s*4.79,10.04,z+3.36],
      s<0?l:r],white,[[0,1.8],[3.08,1.8],[1.54,0]]);
    for (let i=-8;i<=8;i++) b.box(30.48+.53*i,9.74,z+s*3.02,.16,.17,.46,umber);
  }
  for (let i=-4;i<=4;i++) tile.box(30.48+i*.36,11.84,z,.355,.21,.27,white);
}

// A closed ring with sloping reveals, indexed per flat face for the stone joints.
function ring(b,x,z,y,r,h,top,c,steps=24) {
  for (let i=0;i<steps;i++) {
    const a=i*2*PI/steps, t=(i+1)*2*PI/steps;
    const point=(u,v,k)=>[x+sin(u)*k,v,z+cos(u)*k];
    const corners=[point(a,y,r),point(t,y,r),point(t,y+h,top)];
    if (top) corners.push(point(a,y+h,top));
    b.face(corners,tint(c,.96+.06*sin(i*47)));
  }
}

function watchTower(b,accents,x,z) {
  // The conical caps are raised intact. The old coping becomes a drip ledge.
  for (const [y,r,h,top,c] of [
    [7.39,2.27,.21,2.41,lime],[7.60,2.41,.14,2.405,marble],[7.74,2.405,.08,2.19,umber],
    [7.82,2.19,2.22,2.19,white],[7.94,2.205,.15,2.205,brick],
    [10.04,2.19,.24,2.43,lime],[10.28,2.43,.11,2.43,brick],[10.39,2.43,.22,2.52,umber],
    [1.87,2.18,.215,2.18,brick],[5.52,2.18,.23,2.18,brick]
  ]) ring(b,x,z,y,r,h,top,c);
  for (let i=0;i<12;i++) {
    const a=i*PI/6, s=sin(a), c=cos(a);
    const pt=(u,y,d)=>[x+u*c+(2.194+d)*s,y,z-u*s+(2.194+d)*c];
    const block=(u,y,d,w,h,r,color)=>b.box(...pt(u,y,d),w,h,r,color,a);
    if (i%2===0) {
      const pane = (u,y) => [...pt(u,y,.023),0,i===4||i===10 ? 0 : .64+.29*cos(x+i)];
      const glass = [.011,.016,.021];
      accents.face([pane(-.34,8.34),pane(.34,8.34),pane(.34,9.29),pane(-.34,9.29)],glass);
      for (let k=0;k<9;k++) {
        const f=j=>pane(.34*cos(j*PI/9),9.29+.39*sin(j*PI/9));
        accents.face([pane(0,9.29),f(k),f(k+1)],glass);
      }
      arch(b,pt,0,9.29,.34,.39,.154,9,.13,-.085,true);
      for (const side of sides) block(side*.415,8.34,.027,.15,.95,.202,lime);
      block(0,8.28,.045,1.096,.12,.275,marble);
      block(0,8.38,.058,.07,1.26,.087,umber);
      block(0,9.22,.061,.69,.064,.095,umber);
    }
    block(0,9.88,.06,.22,.29,.27,lime);
    block(0,10.08,.115,.33,.155,.35,marble);
  }
  ring(b,x,z,12.23,.32,.27,.14,umber,12);
  ring(b,x,z,12.50,.14,.58,0,brick,12);
}

// A few sheltered joints carry small fans of ivy. The paired broad leaves
// have real silhouettes and no alpha overdraw. Never cross a ladder or gate.
export function ivy(b,x,z,side,seed) {
  let state = seed;
  const random = () => ((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const length = 1.4+random()*2.1;
  for (let shoot=-2;shoot<=2;shoot++) {
    const h=length*(1-.28*Math.abs(shoot));
    const stem=t=>[x+shoot*(.065+t*.54)+.15*sin(t*9+seed),.025+h*t,
      z+side*(2.49+.154*(1-Math.min(1,Math.max(0,t*h-.52)*5))+.026*cos(8*t+shoot))];
    const steps=Math.ceil(h/.135);
    for (let i=0;i<steps;i++) {
      const [u,v,w]=stem(i/steps), tip=stem((i+1)/steps);
      b.face([[u-.014,v,w],[u+.014,v,w],[tip[0]+.01,tip[1],tip[2]],tip],[.073,.055,.024]);
      for (const sign of sides) {
        const r=.083+.101*random(), dy=r*(random()-.54), dx=r*sign;
        const leaf=tint([.079,.123,.023],.48+random()*.84+i/steps*.46);
        b.face([[u,v,w],[u+.25*dx,v+.47*r+dy,w+.06*side],
          [u+dx,v+dy,w+side*.114],[u+.56*dx,v-.61*r+dy,w+side*.078]],leaf);
      }
    }
  }
}


function curtain(b,cloth,z) {
  // Break the long cornice with consoles and small recessed brick arches.
  // The courtyard faces have ladder cutouts at cells 6 and 33.
  for (const side of sides) {
    const yard = side === (z ? -1 : 1);
    const joints = yard ? [-9.7,18.64,59.1] : [-.86,16.5,42.33,70.6];
    for (const x of joints) ivy(cloth,x,z,side,Math.round((x+z+side)*37));
    for (let cell=-8;cell<48;cell++) {
      if ((cell>=16 && cell<24) || (yard && (cell===6 || cell===33))) continue;
      const x=(cell+.5)*1.524, face=z+side*2.447;
      b.box(x,5.02,face,.292,.255,.305,white);
      b.box(x,5.275,face,.415,.154,.45,lime);
      if ((cell+8)%7!==3) continue;
      if (cell===-5 || cell===44) {
        standard(cloth,x,5.025,face+side*.127,side,1.26,2.63);
        continue;
      }
      const pt=(u,h,d)=>[x+u,h,face+side*d];
      arch(b,pt,0,4.12,.445,.492,.14,13,.115,-.05,true);
      b.box(x,3.89,face,.89,.345,.045,umber);
      for(let k=0;k<8;k++){
        const point=i=>pt(.445*cos(i*PI/8),4.12+.49*sin(i*PI/8),.03);
        b.face([pt(0,4.12,.03),point(k),point(k+1)],umber);
      }
      b.box(x,3.8,face+side*.052,.156,.71,.053,shade);
      b.box(x,3.73,face,1.24,.135,.36,lime);
      for (const s of sides) b.box(x+s*.51,3.86,face,.15,.26,.23,lime);
    }
  }
  for (const x of [-14.7828,75.7428]) {
    ring(b,x,z,6.77,2.44,.31,2.44,brick,16);
    ring(b,x,z,7.08,2.44,.18,2.51,lime,16);
    ring(b,x,z,7.26,2.51,0,2.21,lime,16);
    ring(b,x,z,7.82,2.31,.21,2.43,lime,16);
    ring(b,x,z,8.03,2.43,.05,2.18,lime,16);
    for (let i=0;i<16;i++) {
      const a=i*PI/8;
      b.box(x+2.37*sin(a),6.42,z+2.37*cos(a),.32,.37,.343,lime,a);
    }
  }
}

// The original hanging square intersects the shallow soffit. Replace it with a
// raised bronze sun on an round setting, entirely above the gate clearance.
function seal(b,z,side) {
  const radial=(a,r,d)=>[30.48+r*sin(a),6.58+r*cos(a),z+side*(2.87+d)];
  for (let i=0;i<32;i++) {
    const a=i*PI/16,t=(i+1)*PI/16;
    for (const [r,d,u,v,c] of [[.55,-.48,.55,0,umber],[.55,0,.48,.06,gold],[.48,.06,.41,.06,umber],
      [.41,.06,.38,.07,gold],[.38,.07,0,.07,madder]]) {
      const face=[radial(a,r,d),radial(t,r,d),radial(t,u,v)];
      if (u) face.push(radial(a,u,v));
      b.face(face,c);
    }
    const ray=j=>j%2 ? .114 : j%4 ? .24 : .346;
    b.face([radial(a,0,.092),radial(a,ray(i),.081),radial(t,ray(i+1),.081)],gold);
  }
}

function fitTowers(roof) {
  const p=roof.attributes.position;
  // Only the paired conical roofs are south of the outer curtain in batch-roof.
  for (let i=0;i<p.count;i++) if (p.getZ(i)>47 && p.getY(i)>7.4) p.setY(i,p.getY(i)+3.04);
  p.needsUpdate=true;
  roof.computeBoundingBox(); roof.computeBoundingSphere();
}

// The standard and the inlaid device carry the same hem weight. Poles, seals
// and tracery stay rigid. The city's existing visibility switch owns both effects.
function bindWallAccents(material,city) {
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,city);
    shader.vertexShader=`attribute vec2 wallEffect;
      uniform float uCityAllowed, uCityFieldPhase;
      varying vec3 vWallAccent;
    `+shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      float hem=abs(wallEffect.x);
      float gust=sin(position.x*3.1+position.y*2.75-uCityFieldPhase*13.0);
      transformed.z += uCityAllowed*wallEffect.x*hem*(.053+.046*gust);
      vWallAccent=vec3(position.xy,wallEffect.y);`);
    shader.fragmentShader=`varying vec3 vWallAccent;
      uniform float uCityGlow;
    `+shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
      vec2 warp=vWallAccent.xy*vec2(290.0,380.0);
      vec2 thread=sin(warp)*(1.0-smoothstep(vec2(.32),vec2(3.0),fwidth(warp)));
      diffuseColor.rgb *= .87+.07*(thread.x+thread.y)+.075*sin(vWallAccent.x*15.0+vWallAccent.y);
    `).replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
      totalEmissiveRadiance+=uCityGlow*vWallAccent.z*vec3(1.31,.52,.143);`);
  };
  material.customProgramCacheKey=()=>"garrison-standards-v1";
}

// Restore missing sections in the original brick bands without closing the
// recessed ladder openings. Reuse the same board-space projection as the GLB.
function repairBands(source) {
  const band=source.getObjectByName("Garrison_Land_walls__brick_and_lime_bonding_courses");
  if (!band) return;
  const course=new Course(band.material);
  for (const z of [0,45.72]) for (const side of sides) {
    for (const y of z ? [2.65] : [1.37,3.77]) {
      for (const [a,b] of y>3 ? [[3,5],[29,32]] : [[-3,-1],[9,12],[36,38]]) {
        const edge=z+side*2.456, upper=y+(z ? .18 : .26);
        const points=[[a*1.524,y,edge],[b*1.524,y,edge],[b*1.524,upper,edge],[a*1.524,upper,edge]];
        if (side<0) points.reverse();
        course.face(points,white,points.map(([x,h])=>[x*.62,h*.62]));
      }
    }
  }
  course.finish(source);
}

export function dressLandWalls(source,city) {
  const roof=source.getObjectByName("batch-roof");
  const masonry=source.getObjectByName("batch-stone")?.material;
  if (!roof?.material?.map || !masonry?.map) return;
  // The continuous land walls include their own gatehouses. Leave the
  // earlier overlays on the boards that still contain the camp walls.
  const rebuilt=source.userData?.landDecks;
  if (!rebuilt) {
    fitTowers(roof.geometry);
    repairBands(source);
  }
  function finish(base,name) {
    const material=base ? base.clone() : new MeshStandardMaterial({roughness:.87});
    material.name=name;
    material.vertexColors=true;
    material.color.setScalar(255/96);
    material.side=DoubleSide;
    return material;
  }
  const stone=finish(masonry,"Land wall cut limestone");
  stone.normalScale.multiplyScalar(.57);
  const tiles=finish(roof.material,"Gatehouse pantiles");
  const fabric=finish(null,"Gatehouse woven standards");
  if (city) bindWallAccents(fabric,city);
  if (rebuilt) return { stone, tiles, fabric };
  const base=new Course(stone,46080), banners=new Course(fabric,25600,true);
  for (const name of ["batch-cloth","batch-gold"]) {
    const old=source.getObjectByName(name);
    if (old) old.visible=false;
  }
  const tile=new Course(tiles);
  for (const z of [0,45.72]) {
    for (const side of sides) portal(base,banners,z,side,z>0);
    for (const side of sides) seal(banners,z,side);
    gallery(base,tile,z,z>0);
    curtain(base,banners,z);
  }
  for (const x of [24.6888,36.2712]) {
    watchTower(base,banners,x,50.3682);
    standard(banners,x,6.33,52.613,1,1.27,3.37);
  }
  base.finish(source); banners.finish(source); tile.finish(source);
  return { stone, tiles, fabric };
}
