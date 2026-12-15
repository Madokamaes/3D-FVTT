import * as T from 'three';
import {animate,fade,flare,ground,layer,polar,sheets,smooth,sparks,spectrum as ink,strokes,tau} from './vfx-traces.js';
import {assembly,journey,relief} from './vfx-forms.js';

// Curling, layered vapor with a scalloped boundary and a translucent centre.
// Simpler, flatter low fog vs. discoloured, boiling poisonous clouds.
export function vapor(k,g,r,id){
  const poison=id==='cloudkill'||id==='poison-spray'||id==='ray-of-sickness';
  const fog=id==='fog-cloud',shadow=id==='darkness',tiny=!fog&&!shadow&&id!=='cloudkill';
  const c=shadow?ink.dusk:poison?ink.poison:[0x8499b7,0xe1f4ff];
  const n=k.economy?9:17,h=tiny?.81:shadow?1.36:fog?.96:1.35;
  const bank=sheets(n,22,6,(u,v,i)=>{
    const a=tau*i/n+u*1.68,d=r*(.34+.29*Math.sin(i*3.7)+v*.41);
    return polar(a,d,.025+h*(.17+.78*Math.sin(v*Math.PI))*(.74+.23*Math.sin(7*u+i)));
  });
  const m=layer(k,g,'rolling-vapor',bank,c,`
    attribute float piece;varying vec3 f;
    void main(){
      vec3 q=position;
      float a=age*.22+piece+.041*sin(age*2.+uv.x*6.);
      q.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*q.xz;
      q.xz*=.42+.58*smoothstep(.03,.72,age);
      q.y*=.91+.18*sin(age*2.5+piece);
      f=vec3(uv,piece);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`varying vec3 f;
    vec4 paint(){
      vec2 x=f.xy*vec2(.74,.4)+vec2(.21*f.z-age*.11,age*.04);
      float noise=texture2D(flowTex,x).r;
      float eddy=texture2D(flowTex,x*1.81+noise*.46+age*.1).r;
      float a=sin(f.x*3.14159)*sin(f.y*3.14159);
      float w=smoothstep(.21,.75,.61*noise+.45*eddy);
      vec3 c=mix(tint,hot,${shadow?'.18*w*w':poison?'w*.74':'w*.61'});
      return vec4(c,w*a*${shadow?'.97':tiny?'.74':'.62'});
    }`,2,true);
  animate(k,m,t=>tiny?fade(t,.31,.69,.86,1.61):fade(t,.02,.68,1.91,2.82));
  ground(k,g,c,r,t=>fade(t,.08,.46,tiny?.88:2.06,tiny?1.39:2.69),
    `vec4 paint(){
      float r=length(p),a=atan(p.y,p.x);
      float v=texture2D(flowTex,p*.75+age*.06).r;
      float w=exp(-sq((r-.88+v*.13)*9.));
      return vec4(mix(tint,hot,.16),.32*w+.11*v*(1.-smoothstep(.68,1.,r)));
    }`);
  if(shadow){
    const shade=relief(k,g,'eclipse-dome',new T.SphereGeometry(r,44,19,0,tau,0,Math.PI/2),c,{
      motion:'q.y*=.78;',paint:`c=mix(vec3(.002,.001,.009),hot*.41,rim*hash);a=.47+rim*.43;`});
    animate(k,shade,t=>{shade.scale.setScalar(.12+.88*smooth(t/.67));return fade(t,.02,.58,2.01,2.76);});
  }else if(poison&&!tiny)bubbles(k,g,c,r,1.74,true);
}

function bubbles(k,g,color,r,h,loop=false){
  const n=loop?44:22;
  const air=assembly(put=>{
    for(let i=0;i<(k.economy?n/2:n);i++){
      const s=(.036+.086*k.rng())*(loop?1:.76);
      put(new T.IcosahedronGeometry(s,1),polar(i*2.4,r*Math.sqrt(k.rng())*.94,.02),[1,1.1,1]);
    }
  });
  const m=relief(k,g,'effervescent-droplets',air,color,{
    motion:`float u=fract(t*(1.+.37*sin(i))+i*.618);
      float s=smoothstep(.0,.19,u)*(1.-smoothstep(.68,.96,u));
      q=pivot+(q-pivot)*s;
      q.y+=u*${h.toFixed(3)};
      alpha=s;`,
    paint:'c=mix(tint*.45,hot,.16+rim*.91+gleam*.57);a=.42+rim*.56;'});
  animate(k,m,t=>loop?fade(t,.05,.7,2.05,2.8):fade(t,.53,.69,1.07,1.65));
}

export function caustic(k,g,p,r){
  const id=k.event.spellId,splash=id==='acid-splash',arrow=id==='acid-arrow';
  const spray=id==='poison-spray',acid=splash||arrow,color=acid?ink.acid:ink.poison;
  const dest=p.clone();dest.y+=spray?.81:.68;
  const path=journey(k,dest,splash?.83:arrow?.18:.02);
  if(!k.area){
    const traces=[];
    for(let j=0;j<(spray?21:6);j++){
      const a=tau*j*.381,rad=(spray?.63:.133)*(.39+.59*k.rng());
      traces.push({path:u=>{
        const d=rad*(spray?u:Math.sin(u*Math.PI));
        return path(u,d*Math.sin(a+u*5.),d*Math.cos(a+u*5.));
      },start:.07+k.rng()*(spray?.31:.12),span:.46,width:spray?.12:.068,tail:spray?.66:.52});
    }
    strokes(k,k.root,'corrosive-filaments',color,traces);
    const head=k.group('corrosive-head');
    const axis=dest.clone().sub(k.source).normalize();
    head.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis);
    k.updates.push(t=>head.position.fromArray(path(smooth((t-.056)/.575))));
    if(arrow||splash){
      const m=relief(k,head,arrow?'caustic-barb':'acid-globule',arrow?new T.OctahedronGeometry(1):new T.IcosahedronGeometry(1,3),color,{
        paint:'c=mix(tint*.74,hot,.34+rim*.66+gleam*.3);'});
      m.scale.set(arrow?.105:.19,arrow?.59:.22,arrow?.105:.19);
      animate(k,m,t=>fade(t,.02,.15,.57,.69));
    }
    flare(k,head,color,arrow?.57:.73,[0,0,0],t=>fade(t,.03,.16,.53,.71));
  }
  if(!acid){
    vapor(k,g,r,id);
    sparks(k,g,color,{start:.46,span:.87,spread:.21,y:.63,up:1.4,speed:1.17,radius:.17,gravity:1.53,trail:.078});
    if(spray)return;
  }
  if(acid){
    const spatter=[];
    for(let j=0;j<17;j++){
      const a=j*2.4,h=k.rng()*.71+.25,d=r*(.36+k.rng()*.61);
      spatter.push({path:u=>polar(a,d*u,.34*(1-u)+4*h*u*(1-u)),
        start:.537+.11*k.rng(),span:.46,width:.053+.079*k.rng(),tail:.37,steps:19});
    }
    strokes(k,g,'acid-splatter',color,spatter);
  }
  ground(k,g,color,r,t=>fade(t,.46,.78,1.04,1.83),`vec4 paint(){
    float d=length(p);
    float n=texture2D(flowTex,p*.95+age*.02).r;
    float edge=d-.52-.35*n;
    float a=(1.-smoothstep(-.12,.012,edge));
    return vec4(mix(tint,hot,n*.55),.47*a+.52*line(edge,.009));
  }`);
  bubbles(k,g,color,r*.81,.63);
  const drops=assembly(put=>{
    for(let j=0;j<(k.economy?19:39);j++){
      const s=.014+.037*k.rng(),a=2.4*j;
      put(new T.IcosahedronGeometry(s,1),polar(a,r*(.28+.66*k.rng()),.04),[1,1.43,1]);
    }
  });
  const m=relief(k,g,'acid-splashback',drops,color,{motion:`
    float u=clamp((t-.51-.061*sin(i))*1.42,0.,1.);
    q-=pivot;
    q.y*=1.23+1.32*abs(2.*u-1.);
    q+=pivot*u;
    q.y+=.57*(1.-u)+u*(1.-u)*(2.06+1.24*cos(i));
    alpha=smoothstep(.0,.12,u)*(1.-smoothstep(.79,1.,u));`,
    paint:'c=mix(tint*.36,hot,.12+rim*.76+gleam*.56);a=.72+.22*rim;'});
  animate(k,m,t=>fade(t,.35,.64,1.09,1.43));
}
