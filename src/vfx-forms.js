import * as T from 'three';
import {layer,animate,fade,sheets,tau} from './vfx-traces.js';

// Swept round cross sections with a transported normal. One indexed draw
// handles the entire set, including separate curves, branches and links.
export function tubes(count,segments,sides,spine){
  const rows=[];
  for(let i=0;i<count;i++){
    const points=Array.from({length:segments+1},(_,j)=>spine(j/segments,i));
    let n=new T.Vector3(0,1,0);
    for(let j=0;j<=segments;j++){
      const [x,y,z,r]=points[j],a=points[Math.max(0,j-1)],b=points[Math.min(segments,j+1)];
      const t=new T.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
      if(Math.abs(t.dot(n))>.999)n.set(1,0,0);
      const w=new T.Vector3().crossVectors(t,n).normalize();
      n=new T.Vector3().crossVectors(w,t).normalize();
      rows.push({x,y,z,n,w,r});
    }
  }
  return sheets(count,segments,sides,(u,v,i)=>{
    const {x,y,z,n,w,r}=rows[i*(segments+1)+Math.round(u*segments)];
    const c=Math.cos(v*tau)*r,s=Math.sin(v*tau)*r;
    return [x+c*n.x+s*w.x,y+c*n.y+s*w.y,z+c*n.z+s*w.z];
  });
}

// Batch separate closed pieces with a per-piece pivot. A single controller
// can animate every stone, joint, blade or shard in the vertex shader.
export function assembly(build){
  const pos=[],norm=[],uv=[],piece=[],centers=[],indices=[];
  let index=0;
  function put(geo,center,scale,rotation=[0,0,0],id=index++,pivot=center){
    const base=pos.length/3,[x,y,z]=center;
    geo.scale(...scale);
    if(rotation.isQuaternion)geo.applyQuaternion(rotation);
    else geo.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(...rotation)));
    const p=geo.attributes.position,n=geo.attributes.normal,q=geo.attributes.uv;
    for(let i=0;i<p.count;i++){
      pos.push(x+p.getX(i),y+p.getY(i),z+p.getZ(i));
      norm.push(n.getX(i),n.getY(i),n.getZ(i));uv.push(q.getX(i),q.getY(i));
      piece.push(id);centers.push(...pivot);
    }
    if(geo.index)for(const j of geo.index.array)indices.push(base+j);
    else for(let j=0;j<p.count;j++)indices.push(base+j);
    geo.dispose();
  }
  build(put);
  const g=new T.BufferGeometry();
  for(const [key,arr,size] of [['position',pos,3],['normal',norm,3],['uv',uv,2],['piece',piece,1],['pivot',centers,3]])
    g.setAttribute(key,new T.Float32BufferAttribute(arr,size));
  g.setIndex(indices);
  return g;
}

export const turn=`mat2 spin(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}`;
export function relief(k,g,name,geo,color,{motion='',paint='',order=3,normal=true}={}){
  if(!geo.attributes.normal)geo.computeVertexNormals();
  const m=layer(k,g,name,geo,color,`
    ${turn}
    attribute float piece;
    ${geo.attributes.pivot?'attribute vec3 pivot;':''}
    varying vec3 viewN,local;
    varying vec4 shape;
    void main(){
      float i=${geo.attributes.piece?'piece':'0.'},t=age,alpha=1.;
      vec3 q=position,n=normal;
      ${motion}
      local=q;
      shape=vec4(uv,i,alpha);
      viewN=normalMatrix*n;
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`
    varying vec3 viewN,local;varying vec4 shape;
    vec4 paint(){
      vec3 n=normalize(viewN);
      float i=shape.z,t=age;
      float rim=pow(max(0.,1.-abs(n.z)),2.);
      float lit=max(0.,dot(n,normalize(vec3(-.48,.74,.48))));
      float gleam=pow(max(0.,dot(n,normalize(vec3(-.22,.41,.88)))),14.);
      float hash=texture2D(flowTex,local.xy*.71+local.zz*.27+i*.13).r;
      float shine=clamp(.29*lit+.78*rim+.66*gleam,0.,1.);
      vec3 c=mix(tint*(.51+lit*.57),hot,shine);
      float a=.94;
      ${paint}
      return vec4(c,a*shape.w);
    }`,order,normal);
  return m;
}

// Simple camera-facing shorthand for a state. The animated volume below
// conveys the direction and extent of the spell on the board.
export function sign(k,g,name,color,size,y,paint,{at=.18,hold=1.86,end=2.44,drift=0,under=false}={}){
  const m=layer(k,g,name,new T.PlaneGeometry(2,2),color,`
    varying vec2 p;
    void main(){
      p=position.xy;
      vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
      mv.xy+=p*length(modelMatrix[0].xyz);
      mv.y+=.038*sin(age*3.)+${under?'0.':'.19'};
      gl_Position=projectTrace(mv);
    }`,`varying vec2 p;
    ${turn}
    float seg(vec2 x,vec2 a,vec2 b){
      vec2 v=b-a;return length(x-a-v*clamp(dot(x-a,v)/dot(v,v),0.,1.));
    }
    vec4 paint(){
      float d=2.,r=length(p);
      vec2 q=abs(p);
      ${paint}
      float aa=max(.009,fwidth(d));
      float ink=1.-smoothstep(-aa,aa,d);
      float bloom=exp(-max(0.,d)*11.)*(1.-smoothstep(.72,1.,r));
      return vec4(mix(tint,hot,ink*.84),ink+.58*bloom*(1.-ink));
    }`,6,true);
  if(!under&&y>=1.4)m.userData.headOffset=y-1.35;
  animate(k,m,t=>{
    const u=Math.max(0,t-at);
    m.position.y=y+drift*Math.min(1,u);
    const settle=k.root.userData.settleAt?1-.24*Math.min(1,Math.max(0,(t-.72)/.48)):1;
    m.scale.setScalar(size*(.42+.58*Math.min(1,u/.22))*settle);
    return fade(t,at,at+.22,hold,end);
  });
  return m;
}

export function circleFrame(k){
  const {minX,maxX,minZ,maxZ}=k.area.bounds;
  const point=[(minX+maxX)/2,k.area.center.y,(minZ+maxZ)/2];
  const r=Math.max(.1,(maxX-minX)/2,(maxZ-minZ)/2);
  return {g:k.group('field-'+(k.event.spellId??k.event.featureId),point),r,x:(maxX-minX)/2,z:(maxZ-minZ)/2};
}

export function journey(k,end,h=0,w=0,from=k.source){
  const dx=end.x-from.x,dz=end.z-from.z,len=Math.hypot(dx,dz)||1;
  return (u,side=0,up=0)=>{
    const a=Math.sin(u*Math.PI),v=side+a*w;
    return [from.x+dx*u-dz/len*v,from.y+(end.y-from.y)*u+a*h+up,from.z+dz*u+dx/len*v];
  };
}
