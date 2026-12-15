import {Float32BufferAttribute} from 'three';
import {layer,animate,fade,polar,tau,ground,flare,sparks,sheets,surfaceVertex} from './vfx-traces.js';

// Only shader clocks continue after the authored opening. The native lifetime
// adapter can seek straight to the quiet pose, including on a template move.
const hold=t=>fade(t,.07,.51,2.55,3.39);
export function weave(k,g,r){
  const silk=[0x7097bc,0xe3f7ff],strands=[];
  const hubs=[[0,0,.13,1.55],[-.57,.41,.28,.69],[.52,-.47,.41,.78]];
  for(const [index,[cx,cz,h,scale]] of hubs.entries()){
    const n=index?9:15,rows=index?5:9;
    const angles=Array.from({length:n},(_,j)=>(j+.23*k.rng())*tau/n+.65*index);
    const edge=angles.map(a=>polar(a,scale*(.83+.23*k.rng()),.18+.61*k.rng()));
    const point=(j,f)=>{
      const [x,y,z]=edge[j%n];
      return [(cx+x*f)*r,h+y*f*f,(cz+z*f)*r];
    };
    for(let j=0;j<n;j++){
      strands.push({a:point(j,0),b:point(j,1),radius:.012,at:.021*j,bow:.105});
      for(let i=1;i<=rows;i++){
        const f=(i+.21*Math.sin(2.4*j+i))/(rows+1);
        const next=(i+.21*Math.sin(2.4*((j+1)%n)+i))/(rows+1);
        strands.push({a:point(j,f),b:point(j+1,next),radius:.006+.005*k.rng(),at:.27+.45*f+.017*j,bow:.064*f});
      }
    }
  }
  const geo=sheets(strands.length,k.economy?4:8,1,(u,v,i)=>{
    const {a,b,bow}=strands[i],dip=bow*Math.sin(u*Math.PI);
    return [a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u-dip,a[2]+(b[2]-a[2])*u];
  });
  const data=[],tangent=[];
  for(let i=0;i<geo.attributes.piece.count;i++){
    const {a,b,radius,at}=strands[geo.attributes.piece.getX(i)];
    data.push(radius,at);tangent.push(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
  }
  geo.setAttribute('thread',new Float32BufferAttribute(data,2));geo.setAttribute('slope',new Float32BufferAttribute(tangent,3));
  const m=layer(k,g,'dew-laden-web',geo,silk,
    `attribute vec2 thread;attribute vec3 slope;attribute float piece;varying vec4 mark;
    void main(){
      vec4 mv=modelViewMatrix*vec4(position,1.);
      vec2 d=(modelViewMatrix*vec4(slope,0.)).xy;
      float f=(age-thread.y)*3.8-uv.x;
      float dew=pow(.5+.5*sin(piece*11.+uv.x*13.),32.);
      mv.xy+=vec2(-d.y,d.x)/max(.00001,length(d))*(2.*uv.y-1.)*thread.x*(1.+1.23*dew);
      mark=vec4(uv,piece,f);
      gl_Position=projectTrace(mv);
    }`,
    `varying vec4 mark;
    vec4 paint(){
      float dew=pow(.5+.5*sin(mark.z*11.+mark.x*13.),32.);
      float light=pow(.5+.5*cos(mark.z*2.4+mark.x*7.-age*2.),6.);
      float front=exp(-sq(mark.w*2.7));
      return vec4(mix(tint,hot,.46+.38*dew+.16*light),
        smoothstep(-.1,.09,mark.w)*(.32+.47*dew+.32*front+.24*light)*(1.-.25*smoothstep(.63,1.5,age)));
    }`);
  animate(k,m,hold);
  ground(k,g,silk,r*1.43,t=>hold(t)*.37,`vec4 paint(){
    float n=texture2D(flowTex,p*.38+age*.017).r;
    return vec4(tint,.16+.53*smoothstep(.37,.83,n));
  }`);
  sparks(k,g,silk,{count:81,start:.12,span:.87,radius:.1,y:.1,speed:r*1.32,up:.65,gravity:1});
}

// Each figure has a hood, mantle, trailing robe and two articulated fans
// of feathers. They all share one draw, including the orbital motion.
export function guardians(k,g,r){
  const n=k.economy?6:10,parts=2*n+5;
  const geo=sheets(parts*3,12,k.economy?5:8,(u,v,i)=>{
    const piece=i%parts,a=v*tau;
    if(piece===0)return polar(a,.065+.17*u+.031*Math.sin(a*6+u*4)*u,.92-.85*u);
    if(piece===1)return polar(a,.149*Math.sin(u*Math.PI),1.02+.183*Math.cos(u*Math.PI));
    if(piece===2)return polar(a,.109+.128*u,.96-.21*u+.06*Math.cos(a*2)*u);
    if(piece===3)return polar(tau*u,.19+.026*v,1.278+.048*Math.cos(u*tau));
    if(piece===4)return [.074*(v-.5),.41+.27*Math.sin(u*Math.PI),.12-1.23*u];
    const sign=piece<5+n?1:-1,f=((piece-5)%n)/(n-1),rib=Math.sin(u*Math.PI)*(v-.5);
    return [sign*(.09+u*(.91-.55*f)+.118*rib),.82+(.82-1.29*f)*u+.17*Math.sin(u*4.12)+.14*rib,
      -.1-u*.32-.15*f+.15*rib];
  });
  const m=layer(k,g,'procession-of-spirits',geo,[0x299aab,0xffdd91],
    `attribute float piece;uniform float radius;varying vec4 mark;
    void main(){
      float i=floor(piece/${parts}.),part=mod(piece,${parts}.);
      float t=age;
      float a=i*2.094395+t*.61+.34*smoothstep(0.,.97,t);
      vec3 q=position;
      if(part>=5.){
        q.y+=abs(q.x)*.25*sin(4.4*t+2.*i);
        q.z+=uv.x*.16*cos(4.4*t+2.*i);
      }else if(part<.5){q.z-=uv.x*uv.x*.49;q.x+=uv.x*.057*sin(5.*t+uv.x*3.);}
      q*=min(1.13,radius*.43);
      q.x+=radius*(.28+.36*smoothstep(.02,.79,t));
      q.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*q.xz;
      q.y+=.18+.11*sin(t*2.3+2.*i);
      mark=vec4(uv,part,i);
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,
    `varying vec4 mark;
    vec4 paint(){
      float u=mark.x,v=mark.y,part=mark.z;
      float rim=line(abs(v-.5)-.475,.01),n=texture2D(flowTex,vec2(u-age*.29,v)*.43).r;
      float gold=part==3.?1.:part>=5.?u*.6+.4*rim:part==2.?.64:.12;
      float a=part>=5.?(.22+.4*rim+.27*n+.38*line(v-.5,.021))*smoothstep(.08,.41,u):
        part==3.?.98:part==4.?.73*(1.-u):(.13+.27*n+.29*line(u-.13,.025));
      if(part==0.)a*=1.-smoothstep(.5,1.,u);
      return vec4(mix(tint,hot,gold)*1.64,a*(1.-.34*smoothstep(.87,1.62,age)));
    }`);
  m.material.uniforms.radius={value:r};
  animate(k,m,hold);
  ground(k,g,[0x28aaa1,0xfacd76],r,t=>hold(t)*.78,`
    vec4 paint(){
      float r=length(p),a=atan(p.y,p.x)-age*.61;
      float shroud=.5+.5*cos(3.*a);
      float orbit=line(r-.69,.003)*pow(shroud,3.)+.6*line(r-.95,.003);
      float ray=exp(-sq((r-.67)*8.));
      return vec4(mix(tint,hot,orbit),(.17+.19*shroud)*ray+.44*orbit);
    }`);
  sparks(k,g,[0x66bda8,0xffeea7],{count:104,start:.13,span:1.02,y:.31,speed:r*1.15,up:1.29,gravity:.89});
}

export function moonlight(k,g,r){
  const silver=[0x5457d8,0xc5f6ff];
  const veil=sheets(3,62,3,(u,v,i)=>polar(tau*u,r*(.49+.21*i+.05*v),.02+5.36*v));
  const m=layer(k,g,'lunar-curtains',veil,silver,surfaceVertex,`
    varying vec3 pos;
    vec4 paint(){
      float x=pos.x+pos.z*.01+age*.013,v=pos.y;
      vec2 dir=vec2(cos(6.283185*x),sin(6.283185*x));
      float n=texture2D(flowTex,dir*.73+vec2(.032*v,age*.035)).r;
      float ray=pow(.5+.5*sin(x*138.23+.7*v),13.);
      float flash=exp(-sq((age-.43)*4.));
      float a=(.028+.22*pow(n,3.)+.061*ray)*(.56+.44*flash);
      return vec4(mix(tint,hot,n),a*(1.-smoothstep(.54,1.,v))*smoothstep(.0,.74,age*2.1+v-.92));
    }`);
  animate(k,m,hold);
  const crescent=layer(k,g,'floating-crescent',sheets(1,52,4,(u,v)=>{
    const a=(u-.5)*4.04;
    return [.396*Math.sin(a),.396*(.43-Math.cos(a))+.196*v*Math.sin(u*Math.PI),.044*Math.sin(v*Math.PI)];
  }),silver,`varying vec2 edge;
    void main(){
      float a=.56+.09*sin(age*1.7);
      vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy;
      vec4 mv=modelViewMatrix*vec4(0.,1.99+.071*sin(age*1.83),0.,1.);
      mv.xy+=q;edge=uv;gl_Position=projectTrace(mv);
    }`,`varying vec2 edge;
    vec4 paint(){return vec4(mix(tint,hot,.61+.32*cos(edge.y*5.))*1.51,.92);}`,5);
  animate(k,crescent,hold);
  const motes=layer(k,g,'lunar-dust',sheets(k.economy?24:61,1,1,(u,v,i)=>polar(i*2.4,r*(.28+.65*(i*.61%1)),0)),silver,
    `attribute float piece;varying vec3 mark;
    void main(){
      float f=fract(piece*.618-age*.35);
      vec4 mv=modelViewMatrix*vec4(position+vec3(0.,2.97*f,0.),1.);
      vec2 q=uv*2.-1.;
      mv.xy+=q*vec2(.042,.071);
      mark=vec3(q,sin(f*3.141593));
      gl_Position=projectTrace(mv);
    }`,`varying vec3 mark;vec4 paint(){return vec4(hot,mark.z*max(0.,1.-abs(mark.x)-abs(mark.y)));}`,4);
  animate(k,motes,hold);
  ground(k,g,silver,r,hold,`vec4 paint(){
    float a=atan(p.y,p.x)-age*.27,r=length(p),n=texture2D(flowTex,p*.68+age*.024).r;
    float edge=line(r-.91,.009)+.72*line(r-.84,.006)*pow(abs(cos(a*13.)),3.);
    return vec4(mix(tint,hot,.31+.36*n),.13*(1.-r)+n*.17+edge*.48);
  }`);
  flare(k,g,silver,r*1.11,[0,.16,0],t=>fade(t,.2,.5,.61,1.19));
}
