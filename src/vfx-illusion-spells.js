import * as T from 'three';

// Exact presentation routes. No rule outcome, model, Actor or hidden position is read.
const ROUTES = Object.freeze({darkness:'veil',silence:'veil',invisibility:'veil',
  'greater-invisibility':'veil',blur:'veil','mirror-image':'veil','disguise-self':'veil','hypnotic-pattern':'rune'});
export const ILLUSION_SPELL_IDS = Object.freeze(Object.keys(ROUTES));
export const ILLUSION_AREA_IDS = Object.freeze(['darkness','silence','hypnotic-pattern']);
export function illusionSpellId(e) {
  return typeof e?.spellId==='string' && Object.hasOwn(ROUTES,e.spellId)
    && e.effect==='illusion' && e.visualVariant===ROUTES[e.spellId] ? e.spellId : null;
}
export const illusionFiniteSpell = e => !!illusionSpellId(e) && (!ILLUSION_AREA_IDS.includes(e.spellId) || !e.templateId);
export function illusionSpellRejected(e) {
  if(!illusionSpellId(e))return false;
  // Refraction requires a validated library route. Missing or masked targets
  // must never fall through to the old decorative casting effect.
  if(e.spellId==='invisibility'||e.spellId==='greater-invisibility')return true;
  return typeof e.sourceKey!=='string'||!e.sourceKey.trim()||e.spatial===false||e.geometryMasked===true
    || (e.templateId!=null && (typeof e.templateId!=='string'||!e.templateId.trim()||e.area!==true||e.spatial!==true||e.motion!==null||!ILLUSION_AREA_IDS.includes(e.spellId)))
    || (illusionFiniteSpell(e)&&['sustain','ending'].includes(e.lifecycle?.phase));
}
const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const TAU=Math.PI*2;
const COLORS=[[0x353644,0xaaa6bc],[0x707f8a,0xccd8d6],[0x647b8a,0xd6dedf],[0x6b648d,0xd4c8e2],
  [0x69768d,0xc6cfdf],[0x7c7d91,0xd8d4e0],[0x807382,0xd2c5c9],[0x777897,0xd0c8df]];
// PCM synchronization offsets are local to these motifs; shared timing is unchanged.
export const ILLUSION_PEAKS = Object.freeze({
  darkness:{source:.135986,area:.124830},silence:{source:.073356,area:.071882},
  invisibility:{source:.047256},'greater-invisibility':{source:.060045},blur:{source:.037914},
  'mirror-image':{source:.057483},'disguise-self':{source:.147075},'hypnotic-pattern':{source:.154671,area:.071338}
});
const batch=()=>({p:[],uv:[],center:[],piece:[],ix:[]});
function strip(b,path,width,steps,piece,center,scale=1,horizontal=false,tilt=0) {
  const first=b.p.length/3;
  for(let i=0;i<=steps;i++){
    const t=i/steps,p=path(t),w=typeof width==='function'?width(t):width;
    for(let j=0;j<2;j++){
      b.p.push(center[0]+p[0]*scale,center[1]+(p[1]+(horizontal?0:(j-.5)*w))*scale,center[2]+(p[2]+(j-.5)*w*(horizontal?1:tilt))*scale);
      b.uv.push(t,j);b.center.push(...center);b.piece.push(piece);
    }
    if(i){const a=first+i*2;b.ix.push(a-2,a-1,a,a,a-1,a+1);}
  }
}
function fold(b,points,piece,center,scale){
  const first=b.p.length/3;
  points.forEach((p,i)=>{b.p.push(...p.map((v,j)=>center[j]+v*scale));b.uv.push(i/(points.length-1),i%2);b.center.push(...center);b.piece.push(piece);});
  for(let i=1;i<points.length-1;i++)b.ix.push(first,first+i,first+i+1);
}
function motif(b,edge,id,c,scale,economy) {
  const n=economy?8:16;
  if(id==='darkness'){
    for(let j=0;j<3;j++){
      const path=t=>[(t-.5)*.95,.2+Math.sin(t*Math.PI)*.18,(j-1)*.19+Math.sin(t*Math.PI*3+j)*.08];
      // Tilt each curtain cross-section into XZ so overhead cameras retain
      // a real surface; preserve depth testing and final-world footprint clipping.
      strip(b,path,.32,n,j,c,scale,false,.45);
      strip(edge,t=>{const p=path(t);p[1]+=.16;p[2]+=.072;return p;},.018,n,j,c,scale,false,.45);
    }
  } else if(id==='silence'){
    for(let j=0;j<4;j++){
      const path=t=>[(t-.5)*1.3,.12+Math.sin(t*TAU*1.5+j*.8)*.14,(j-1.5)*.14];
      strip(b,path,.09,n,j,c,scale,true);strip(edge,t=>{const p=path(t);p[2]+=.044;return p;},.017,n,j,c,scale,true);
    }
  } else if(id==='blur'){
    for(let j=0;j<6;j++){
      const path=t=>[(t-.5)*1.2+(j%2)*.08,(j-2.5)*.085+Math.sin(t*Math.PI)*.06,(j%3-1)*.1];
      strip(b,path,.042,n,j,c,scale,false,1);if(j%2===0)strip(edge,path,.01,n,j,c,scale,false,1);
    }
  } else if(id==='mirror-image'){
    for(let j=0;j<2;j++){
      const s=j?1:-1;
      fold(b,[[s*.06,-.22,-.12],[s*.47,-.13,.04],[s*.38,.24,.13],[s*.08,.3,-.09]],j,c,scale);
      strip(edge,t=>[s*(.06+t*.41),-.22+t*.09,-.12+t*.16],.024,2,j,c,scale);
      strip(edge,t=>[s*(.08+t*.3),.3-t*.06,-.09+t*.22],.019,2,j,c,scale);
    }
  } else if(id==='disguise-self'){
    fold(b,[[-.5,-.13,-.04],[-.13,-.25,.15],[.04,.11,-.17],[.39,-.07,.13],[.29,.31,-.08],[-.22,.19,.12]],0,c,scale);
    strip(edge,t=>[-.5+t*.79,Math.sin(t*TAU)*.1+t*.25-.13,Math.sin(t*TAU*1.5)*.12],.024,n,0,c,scale);
  } else {
    // Horizontal incomplete tessellation and interlocked arcs, never a screen-filling flash.
    for(let j=0;j<4;j++){
      const x=(j%2-.5)*.42,z=(Math.floor(j/2)-.5)*.42;
      fold(b,[[x-.21,.04,z],[x,.055,z-.20],[x+.21,.07,z],[x,.055,z+.20]],j,c,scale);
      strip(edge,t=>{const a=t*Math.PI*1.55+j;return[x+Math.cos(a)*.29,.075,z+Math.sin(a)*.29];},.025,n,j,c,scale,true);
    }
  }
}
function geometry(b){
  const g=new T.BufferGeometry();
  for(const [name,data,size] of [['position',b.p,3],['illusionUv',b.uv,2],['illusionCenter',b.center,3],['illusionPiece',b.piece,1]])g.setAttribute(name,new T.Float32BufferAttribute(data,size));
  g.setIndex(b.ix);g.computeVertexNormals();return g;
}
// Weighted triangle sampling works for concavity and thin rotated native footprints.
export function illusionAreaSamples(k,n){
  const a=k.area,p=a.points.map(([x,z])=>new T.Vector2(x,z)),tri=T.ShapeUtils.triangulateShape(p,[]);
  const weights=tri.map(([i,j,l])=>Math.abs((p[j].x-p[i].x)*(p[l].y-p[i].y)-(p[j].y-p[i].y)*(p[l].x-p[i].x))/2);
  const total=weights.reduce((x,y)=>x+y,0),out=[];
  for(let j=0;j<n&&total>0;j++){
    let w=k.rng()*total,i=0;while(i<weights.length-1&&(w-=weights[i])>0)i++;
    const [v,q,r]=tri[i].map(t=>p[t]),u=Math.sqrt(k.rng()),t=k.rng();
    out.push([v.x*(1-u)+q.x*u*(1-t)+r.x*u*t,a.center.y,v.y*(1-u)+q.y*u*(1-t)+r.y*u*t]);
  }
  return {points:out,area:total};
}
function layer(k,b,id,name,edge,area,start){
  const code=ILLUSION_SPELL_IDS.indexOf(id),[color,hot]=COLORS[code];
  const mesh=k.mesh(name,geometry(b),{style:'mist',color,hot,clip:area}),m=mesh.material;
  m.vertexShader=`attribute vec2 illusionUv;attribute vec3 illusionCenter;attribute float illusionPiece;varying vec2 foldUv;uniform float age;\n`+m.vertexShader.replace('void main(){vec4 q=vec4(position,1.);objectP=position;',`void main(){vec4 q=vec4(position,1.);objectP=position;foldUv=illusionUv;
    float t=max(0.,age-${start.toFixed(3)});vec3 d=q.xyz-illusionCenter;float j=illusionPiece;
    ${code===0?'d.z+=sin(d.x*8.+j+t*.65)*.035;d.y*=.8+.2*cos(t*.6+j);':
      code===1?'d.y*=.18+.82*exp(-t*2.4);d.x*=1.+.06*sin(t*.5+j);':
      code===4?'d.x+=sin(t*2.1+j*1.1)*.085;d.z+=cos(t*1.3+j)*.025;':
      code===5?'float a=(j<.5?1.:-1.)*(.2+.55*sin(t*1.4));d.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*d.xz;':
      code===6?'d.z+=sin(d.x*7.+t*1.6)*.08;d.x*=1.-.32*smoothstep(0.,1.6,t);':
      'float a=sin(t*.6+j)*.12;d.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*d.xz;d.y+=sin(t*.7+j)*.008;'}
    q.xyz=illusionCenter+d;`);
  m.fragmentShader='varying vec2 foldUv;\n'+m.fragmentShader.slice(0,m.fragmentShader.indexOf('void main(){'))+`
void main(){if(!permitted(worldP))discard;
 float soft=sin(clamp(foldUv.x,0.,1.)*3.14159265);float seam=.72+.28*abs(foldUv.y-.5)*2.;
 float a=opacity*seam*(.38+.62*soft);vec3 c=mix(tint,hot,${edge?'.72':'.18'}+.09*sin(foldUv.x*6.+age*.5));
 if(a<.006)discard;gl_FragColor=vec4(c,a);
 #include <colorspace_fragment>
}`;
  m.blending=T.NormalBlending;m.needsUpdate=true;mesh.frustumCulled=false;
  const peak=ILLUSION_PEAKS[id][area?'area':'source'];
  k.updates.push(age=>{
    const t=age-start,open=smooth(t/Math.max(.025,peak)),fade=1-smooth((t-(area?2.15:.95))/(area?.9:1.1));
    m.opacity=(edge?.74:.42)*open*fade;mesh.visible=m.opacity>.001;
  });return mesh;
}
export function buildIllusionSpellVisual(k){
  const id=illusionSpellId(k.event);if(!id||id==='invisibility'||id==='greater-invisibility')return false;
  const area=!!k.area,body=batch(),edge=batch();
  if(area){
    const f=illusionAreaSamples(k,k.economy?7:12),bounds=k.area.bounds;
    const scale=Math.min(1.9,Math.max(.008,Math.sqrt(f.area)*.29));
    for(const c of f.points){
      const starts=[body.p.length,edge.p.length],yaw=(k.rng()-.5)*.56,phase=k.rng()*1.7,cos=Math.cos(yaw),sin=Math.sin(yaw);
      motif(body,edge,id,c,scale,k.economy);
      // Small seeded local rotations/phase offsets break repeated area stamps.
      // Final deformed world coordinates still pass the same polygon fragment clip.
      for(let j=0;j<2;j++){
        const b=j?edge:body;
        for(let i=starts[j];i<b.p.length;i+=3){const x=b.p[i]-c[0],z=b.p[i+2]-c[2];b.p[i]=c[0]+x*cos+z*sin;b.p[i+2]=c[2]+z*cos-x*sin;b.piece[i/3]+=phase;}
      }
    }
    k.root.userData.illusionFootprint={area:f.area,count:f.points.length,elevation:k.area.center.y,bounds:{...bounds}};
  } else {
    motif(body,edge,id,[k.source.x-.32,k.source.y+.80,k.source.z],1.15,k.economy);
  }
  const start=area?.62:.1,prefix=area?'illusion-field':'source-casting-illusion';
  layer(k,body,id,`${prefix}-${id}-folds`,false,area,start);
  layer(k,edge,id,`${prefix}-${id}-seams`,true,area,start);
  k.duration=area?3.85:2.4;k.root.userData.illusionSpell=id;k.root.userData.illusionMode=area?'public-area':'finite-attempt';
  return true;
}
