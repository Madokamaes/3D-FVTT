import * as T from 'three';

// Presentation identities only. Native duration and public geometry are supplied
// by the existing bridge; these routes never inspect outcomes or Actor effects.
const ROUTES=Object.freeze({sleep:['charm','veil'],slow:['arcane','rune'],
  'charm-person':['charm','rune'],'charm-monster':['charm','rune'],confusion:['charm','rune'],
  'calm-emotions':['charm','veil'],fear:['fear','cone'],'cause-fear':['fear','veil']});
export const CONTROL_SPELL_IDS=Object.freeze(Object.keys(ROUTES));
export const CONTROL_AREA_IDS=Object.freeze(['sleep','slow','confusion','calm-emotions','fear']);
export const CONTROL_SOURCE_IDS=Object.freeze(['charm-person','charm-monster','cause-fear']);
export function controlSpellId(e){const r=typeof e?.spellId==='string'&&Object.hasOwn(ROUTES,e.spellId)&&ROUTES[e.spellId];return r&&e.effect===r[0]&&e.visualVariant===r[1]?e.spellId:null;}
export const controlFiniteSpell=e=>!!controlSpellId(e)&&(CONTROL_AREA_IDS.includes(e.spellId)?!e.templateId:!!e.area&&!e.templateId);
export function controlSpellRejected(e){
  if(!controlSpellId(e))return false;
  return e.lifecycle?.phase==='ending'||typeof e.sourceKey!=='string'||!e.sourceKey.trim()||e.spatial===false||e.geometryMasked===true
    || (e.templateId!=null&&(typeof e.templateId!=='string'||!e.templateId.trim()||e.area!==true||e.spatial!==true||e.motion!==null||!CONTROL_AREA_IDS.includes(e.spellId)))
    || (controlFiniteSpell(e)&&['sustain','ending'].includes(e.lifecycle?.phase));
}
// Cue-relative 10 ms centered RMS envelope peaks measured from the final CC0
// audio package. Only these local openings are tuned; the shared clock is intact.
export const CONTROL_PEAKS=Object.freeze({
  sleep:{source:.09140589569160998,area:.12705},slow:{source:.02562,area:.07336},
  'charm-person':{source:.100770975},'charm-monster':{source:.07617},
  confusion:{source:.05832,area:.09882},'calm-emotions':{source:.21333,area:.18374},
  fear:{source:.11392,area:.06420},'cause-fear':{source:.07585}
});
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
const batch=()=>({p:[],uv:[],center:[],piece:[],scale:[],yaw:[],phase:[],ix:[]});
// A genuine XZ cross-section is retained on every ribbon, including from directly
// overhead. Depth testing remains on; there are no billboards or occlusion bypasses.
function ribbon(b,path,width,n,j,c,scale){
  const first=b.p.length/3;
  for(let i=0;i<=n;i++){
    const t=i/n,p=path(t),a=path(Math.max(0,t-.002)),z=path(Math.min(1,t+.002));
    const dx=z[0]-a[0],dz=z[2]-a[2],length=Math.hypot(dx,dz)||1;
    for(let side=0;side<2;side++){
      const w=(side-.5)*width*2.2;
      b.p.push(c[0]+(p[0]-dz/length*w)*scale,c[1]+(p[1]+w*.32)*scale,c[2]+(p[2]+dx/length*w)*scale);
      b.uv.push(t,side);b.center.push(...c);b.piece.push(j);b.scale.push(scale);b.yaw.push(b.currentYaw);b.phase.push(b.currentPhase);
    }
    if(i){const q=first+i*2;b.ix.push(q-2,q-1,q,q,q-1,q+1);}
  }
}
function motif(b,id,c,scale,economy,yaw=0,phase=0,residue=false){
  b.currentYaw=yaw;b.currentPhase=phase;
  const n=economy?4:8;
  if(id==='sleep')for(let j=0;j<3;j++)ribbon(b,t=>[(t-.5)*.92,.25-j*.16+Math.sin(t*Math.PI)*.025,(j-1)*.17+Math.sin(t*Math.PI)*.06],.075,n,j,c,scale);
  else if(id==='slow')for(let j=0;j<5;j++)ribbon(b,t=>[(j-2)*.19+(t-.5)*.09,(j%2)*.06,(t-.5)*.29],.07,n,j,c,scale);
  else if(id==='charm-person')for(let j=0;j<2;j++)ribbon(b,t=>{const s=j?1:-1;return[(t-.5)*.86,s*Math.sin(t*Math.PI)*.1,s*Math.sin((t-.18)*Math.PI)*.24];},.07,n,j,c,scale);
  else if(id==='charm-monster')for(let j=0;j<3;j++)ribbon(b,t=>[(t-.5)*(.72-j*.14)+(j-1)*.15,Math.abs(t-.43)*.36+(j-1)*.11,(j-1)*.22+(t-.5)*.35],j===1?.15:.065,n,j,c,scale);
  else if(id==='confusion')for(let j=0;j<3;j++)ribbon(b,t=>{const a=t*2.8+j*1.4;return[Math.cos(a)*.22+(j-1)*.19,(j-1)*.07,Math.sin(a)*.22+(j%2)*.17];},.055,n,j,c,scale);
  else if(id==='calm-emotions')for(let j=0;j<4;j++)ribbon(b,t=>[(t-.5)*1.04,Math.sin(t*Math.PI*2+j)*.08,(j-1.5)*.16+Math.sin(t*Math.PI)*.08],.05,n,j,c,scale);
  else if(id==='fear')for(let j=0;j<2;j++)ribbon(b,t=>{const s=j?1:-1;return[s*(.12+t*.4),Math.abs(t-.5)*.28,(t-.5)*.61+s*.07];},.115,n,j,c,scale);
  else ribbon(b,t=>[(Math.abs(t-.5)*2-.5)*.48,(t-.5)*.18,(t-.5)*.72],residue?.065:.055,n,0,c,scale);
}
function geometry(b){const g=new T.BufferGeometry();for(const [name,a,size]of[['position',b.p,3],['controlUv',b.uv,2],['controlCenter',b.center,3],['controlPiece',b.piece,1],['controlScale',b.scale,1],['controlYaw',b.yaw,1],['controlPhase',b.phase,1]])g.setAttribute(name,new T.Float32BufferAttribute(a,size));g.setIndex(b.ix);g.computeVertexNormals();return g;}
// Triangulate the actual public polygon, then reject non-interior samples. The
// arithmetic/bounding-box center is never presumed to lie inside a concave area.
export function controlAreaSamples(k,count){
  const a=k.area,p=a.points.map(([x,z])=>new T.Vector2(x,z)),tri=T.ShapeUtils.triangulateShape(p,[]);
  const weights=tri.map(([i,j,l])=>Math.abs((p[j].x-p[i].x)*(p[l].y-p[i].y)-(p[j].y-p[i].y)*(p[l].x-p[i].x))/2);
  const total=weights.reduce((a,b)=>a+b,0),points=[];
  for(let j=0;j<count*8&&points.length<count&&total>0;j++){
    let w=k.rng()*total,i=0;while(i<weights.length-1&&(w-=weights[i])>0)i++;
    const [v,q,r]=tri[i].map(i=>p[i]),u=Math.sqrt(k.rng()),t=k.rng();
    // Float32 is the actual GPU coordinate precision: reject after conversion too.
    const x=Math.fround(v.x*(1-u)+q.x*u*(1-t)+r.x*u*t),z=Math.fround(v.y*(1-u)+q.y*u*(1-t)+r.y*u*t);
    if(a.contains(x,z))points.push([x,a.center.y,z]);
  }
  return {points,area:total};
}
// A genuinely narrow public Sleep polygon needs continuous coverage: shrinking
// every fold by its short axis can otherwise leave no fragment in ordinary views.
// Measure the complete validated polygon along edge normals, never a short edge
// or an assumed interior center. Reuse its actual triangulation and existing draw.
function narrowSleepTop(b,area){
  const p=area.points.map(([x,z])=>new T.Vector2(x,z));let width=Infinity,axis=null;
  for(let i=0;i<p.length;i++){
    const a=p[i],q=p[(i+1)%p.length],dx=q.x-a.x,dz=q.y-a.y,length=Math.hypot(dx,dz);if(!length)continue;
    const projections=p.map(v=>(-dz*(v.x-a.x)+dx*(v.y-a.y))/length),span=Math.max(...projections)-Math.min(...projections);
    if(span<width){width=span;axis=[dx/length,dz/length];}
  }
  if(!(width<.08)||!axis)return false;
  const along=p.map(v=>(v.x-p[0].x)*axis[0]+(v.y-p[0].y)*axis[1]),lo=Math.min(...along),span=Math.max(...along)-lo;
  for(const triangle of T.ShapeUtils.triangulateShape(p,[])){
    const vertices=triangle.map(i=>p[i]),x=vertices.reduce((s,v)=>s+v.x,0)/3,z=vertices.reduce((s,v)=>s+v.y,0)/3,first=b.p.length/3;
    for(const v of vertices){
      const q=[x+(v.x-x)*.999,area.center.y,z+(v.y-z)*.999];b.p.push(...q);b.center.push(...q);
      b.uv.push(((q[0]-p[0].x)*axis[0]+(q[2]-p[0].y)*axis[1]-lo)/(span||1),.5);
      // Zero displacement and scale anchor every vertex through motion/release.
      b.piece.push(0);b.scale.push(0);b.yaw.push(0);b.phase.push(0);
    }
    b.ix.push(first,first+1,first+2);
  }
  return true;
}
const MOTION=[
  'd.y-=s*(.10*(1.-exp(-t*1.4))+sin(t*.55+j)*.025);d.x*=1.+.12*sin(t*.6+j);',
  'd.x+=s*(j-2.)*.022*(1.-exp(-t*2.));d.z+=s*.045*sin(t*(.32+.03*j)+j*1.2);',
  'd.x+=s*(j<.5?1.:-1.)*.07*sin(t*1.15);d.z+=s*(j<.5?1.:-1.)*.04*cos(t*.8);',
  'float a=.18*sin(t*.75+j*2.);d.yz=mat2(cos(a),-sin(a),sin(a),cos(a))*d.yz;d.x*=.85+.15*exp(-t*.9);',
  'd.x+=s*.065*sin(t*.65+j*2.1);d.z+=s*.055*sin(t*.53+j*2.7);',
  'd.y*=.12+.88*exp(-t*2.);d.x+=s*(mod(j,2.)<.5?1.:-1.)*.05*sin(t*.45);d.z*=1.+.1*(1.-exp(-t));',
  'd.x+=s*(j<.5?-1.:1.)*.08*(1.-exp(-t*1.7));d.z+=s*.045*sin(t*.55+j*3.14);',
  'd.x*=.7+.3*exp(-t*2.);d.z+=s*.03*sin(t*.8);d.y+=s*.015*cos(t*.6);'
];
const RELEASE=[
  'd.y+=s*e*j*.025;d.z*=1.-e*.35;',
  'd.x+=s*e*(j-2.)*.04;d.z*=1.-e*.5;',
  'd.z+=s*e*(j<.5?-.12:.12);',
  'd.x+=s*e*(j-1.)*.10;d.y+=s*e*(j-1.)*.06;',
  'd.x+=s*e*cos(j*2.1)*.12;d.z+=s*e*sin(j*2.1)*.12;',
  'd.y*=1.-e*.7;',
  'd.x+=s*e*(j<.5?-.10:.10);d.z*=1.-e*.25;',
  'd.x*=1.+e*.6;d.z*=1.-e*.2;'
];
const COLORS=[0xaca8c9,0xa4b9ca,0xc7a3bc,0xa18bac,0xa79dc4,0x9abcb5,0x9b819f,0xa598ae];
function layer(k,b,id,name,area,residue=false){
  if(!b.ix.length)return;
  const code=CONTROL_SPELL_IDS.indexOf(id),start=area?.62:.1,peak=CONTROL_PEAKS[id][area?'area':'source'];
  const mesh=k.mesh(name,geometry(b),{style:'mist',color:COLORS[code],hot:0xe0dce6,clip:area}),m=mesh.material;
  m.vertexShader='attribute vec2 controlUv;attribute vec3 controlCenter;attribute float controlPiece;attribute float controlScale;attribute float controlYaw;attribute float controlPhase;varying vec2 foldUv;uniform float age;uniform float opacity;\n'+m.vertexShader.replace('void main(){vec4 q=vec4(position,1.);objectP=position;',`void main(){vec4 q=vec4(position,1.);objectP=position;foldUv=controlUv;
    float t=max(0.,age-${start.toFixed(2)})+controlPhase,j=controlPiece,s=controlScale;vec3 d=q.xyz-controlCenter;
    ${MOTION[code]}
    float e=1.-clamp(opacity/${(residue?.14:area?.20:.66).toFixed(3)},0.,1.);${RELEASE[code]}
    d.xz=mat2(cos(controlYaw),-sin(controlYaw),sin(controlYaw),cos(controlYaw))*d.xz;
    q.xyz=controlCenter+d;`);
  m.fragmentShader='varying vec2 foldUv;\n'+m.fragmentShader.slice(0,m.fragmentShader.indexOf('void main(){'))+`
void main(){if(!permitted(worldP))discard;
 float soft=.4+.6*sin(clamp(foldUv.x,0.,1.)*3.14159265);
 float rim=pow(abs(foldUv.y-.5)*2.,2.);float a=opacity*soft*(.75+.25*rim);
 if(a<.006)discard;gl_FragColor=vec4(mix(tint,hot,.20+.38*rim),a);
 #include <colorspace_fragment>
}`;
  m.depthTest=true;m.depthWrite=false;m.forceSinglePass=true;m.blending=T.NormalBlending;m.needsUpdate=true;mesh.frustumCulled=false;
  k.updates.push(age=>{const t=age-start,open=smooth(t/peak),fade=1-smooth((t-(area?2.2:1.05))/(area?.8:1));const strength=residue?.14:area?.20+.35*(1-smooth((t-.22)/.48)):.66;m.opacity=strength*open*fade;mesh.visible=m.opacity>.001;});
}
export function buildControlSpellVisual(k){
  const id=controlSpellId(k.event);if(!id)return false;
  const area=!!k.area,sourceResidue=CONTROL_SOURCE_IDS.includes(id)&&!k.event.area,opening=batch();
  if(area){
    const samples=controlAreaSamples(k,6);
    for(const c of samples.points){const scale=Math.min(1.45,Math.sqrt(samples.area)*.30,k.area.clearance(c[0],c[2])*1.25);if(scale>0)motif(opening,id,c,scale,k.economy,(k.rng()-.5)*.56,k.rng()*1.4);}
    if(id==='sleep'&&Array.isArray(k.event.shape?.points))narrowSleepTop(opening,k.area);
    layer(k,opening,id,'control-field-'+id,true);
    k.root.userData.controlFootprint={area:samples.area,count:samples.points.length,elevation:k.area.center.y};
  } else {
    // Finite attempts are never target status. Restoration omits them entirely.
    if(k.event.lifecycle?.phase!=='sustain'){
      motif(opening,id,[k.source.x-.85,k.source.y+.1,k.source.z],1.25,k.economy);
      const publicKeys=Array.isArray(k.event.targetKeys)?k.event.targetKeys:[];
      if(!k.event.area)for(let i=0;i<Math.min(k.targets.length,publicKeys.length);i++){
        if(typeof publicKeys[i]!=='string'||!publicKeys[i].trim())continue;
        const p=k.targets[i];motif(opening,id,[p.x-.70,p.y+.9,p.z],1.05,k.economy);
      }
      layer(k,opening,id,'source-casting-control-'+id,false);
    }
    if(sourceResidue){const body=batch();motif(body,id,[k.source.x-.80,k.source.y+.02,k.source.z+.12],.75,k.economy,0,0,true);layer(k,body,id,'control-source-residue-'+id,false,true);}
  }
  k.duration=area?3.8:2.4;k.root.userData.controlSpell=id;k.root.userData.controlMode=area?'public-area':sourceResidue?'source-neutral-residue':'finite-attempt';return true;
}
