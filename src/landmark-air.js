import {AdditiveBlending,BufferGeometry,Color,DoubleSide,Float32BufferAttribute,Mesh,MeshBasicMaterial,Vector3} from "three";
import {noise,tau} from "./city-craft.js";
import {drawProjection,mirrorMotion} from "./landmark-projections.js";

// All the shafts, translucent spray and pin lights of one interior share a
// draw call. Polygonal tubes have real depth, so pillars and actors interrupt
// the illumination. Use the standard shaders for clipping and native fog.
const beamLight=0xffcf83,windowLight=0x8ad6ff;
export function makeAir(r,uniforms){
  const p=[],coords=[],tint=[],indices=[],radials=[],axis=new Vector3(),v=new Vector3(),u=new Vector3(),a=new Vector3(),b=new Vector3(),c=new Color();
  const tube=(from,to,base,end,color,strength,kind=0,seed=0)=>{
    a.fromArray(from);b.fromArray(to);
    axis.subVectors(b,a).normalize();
    u.set(1,0,0);
    if(Math.abs(axis.x)>.89)u.set(0,0,1);
    v.crossVectors(axis,u).normalize();u.crossVectors(v,axis);
    c.set(color);
    const n=kind===2?7:14;
    for(let i=0;i<=n;i++){
      const x=Math.cos(i*tau/n),z=Math.sin(i*tau/n),k=p.length/3;
      for(const t of [0,1]){
        const q=t?b:a,R=t?end:base;
        p.push(q.x+R*(u.x*x+v.x*z),q.y+R*(u.y*x+v.y*z),q.z+R*(u.z*x+v.z*z));
        radials.push(u.x*x+v.x*z,u.y*x+v.y*z,u.z*x+v.z*z);
        coords.push(i/n,t,kind,seed);tint.push(c.r,c.g,c.b,strength);
      }
      if(i)indices.push(k-2,k-1,k,k,k-1,k+1);
    }
  };
  const glow=(x,y,z,s=1,color=beamLight,power=.22,mode=1)=>{
    // Camera-facing soft discs stay circular even when viewed from above.
    // Discard the corners instead of showing the end cap of a short tube.
    const k=p.length/3;
    c.set(color);
    for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      p.push(x,y,z);radials.push(0,0,0);
      coords.push(a,b,mode,s*.681);tint.push(c.r,c.g,c.b,power);
    }
    indices.push(k,k+1,k+2,k,k+2,k+3);
  };
  const {id,h}=r;
  // Use a strip for the celestial linework. Its width is in the room's
  // grid units and survives both changes of camera angle and perspective.
  const line=(path,color,width,power)=>{
    c.set(color);
    const closed=path.length>3&&a.fromArray(path[0]).distanceToSquared(b.fromArray(path.at(-1)))<1e-7;
    for(let i=0;i<path.length;i++){
      const k=p.length/3;
      a.fromArray(path[i-1]??path[closed?path.length-2:0]);
      b.fromArray(path[i+1]??path[closed?1:i]);
      axis.subVectors(b,a).normalize();
      for(const side of [-1,1]){
        p.push(...path[i]);radials.push(axis.x,axis.y,axis.z);
        coords.push(side,i/(path.length-1),7,width);
        tint.push(c.r,c.g,c.b,power);
      }
      if(i)indices.push(k-2,k-1,k,k,k-1,k+1);
    }
  };
  drawProjection(id,line,(x,y,z,size,color)=>glow(x,y,z,size,color,1.47,8));
  if(["rector","divan","diocese","basilica","laboratory","lecture","oracle","changing","salon"].includes(id)){
    const high=h*.804;
    const windows=Math.max(2,Math.floor(r.d/3.713));
    for(let k=0;k<windows;k++){
      const z=(k-(windows-1)*.5)*r.d/windows;
      const x=-r.w*.5+.662;
      const color=id==="divan"?0xffbf74:id==="diocese"||id==="basilica"?(k%2?0xff685f:0x739eff):windowLight;
      tube([x,high,z],[x+high*1.106,.049,z+high*.406],.591,1.186,color,.061,0,k);
      glow(x+.121,high,z,1.84,color,.09);
    }
    if(id==="divan"||id==="basilica"||id==="rector"){
      for(const s of [-1,1])for(const z of [r.d*.282,-r.d*.238])for(let j=0;j<12;j++){
        const t=tau*j/12;
        glow(s*(id==="divan"?4.12:5.13)+1.175*Math.cos(t),4.912,z+1.175*Math.sin(t),.81);
      }
    }
    if(id==="divan")for(const s of [-1,1]){
      glow(2.314*s,3.907,-5.798,.95);
      glow(4.5*s,1.18,-5.5,.784);
    }
    if(id==="oracle"){
      for(let j=0;j<12;j++){
        const a=j*tau/12,x=1.862*Math.sin(a),z=1.862*Math.cos(a)-.773;
        tube([0,1.639,-.773],[x,3.891,z],.009,.018,0x71c6ff,.163,5,j);
      }
      tube([0,1.575,-.773],[0,5.57,-.773],.218,.043,0x73caff,.103,5);
    }
    if(id==="laboratory"){
      for(const side of [-1,1])for(const z of [-6.5,-1.5,4.5]){
        const x=side*3.265;
        tube([x,1.761,z],[x+.059,2.577,z+.084],.036,.194,0xffd399,.137,3,z);
        glow(x,1.207,z,.464,0x7ce5ff,.162);
      }
      glow(0,1.037,-11.738,1.983,0xff9431,.264);
    }
    if(id==="divan")tube([4.521,6.287,-4.929],[5.12,2.363,-7.21],.317,1.535,0xffdd99,.091,5);
    if(id==="rector")tube([0,.852,-3.5],[0,6.562,-8.24],.017,.35,0x69ccff,.148,5);
  }else if(id==="lamps"||id==="watermirror"){
    const n=id==="lamps"?4:3;
    for(const s of [-1,1])for(let j=0;j<n;j++)for(const k of [-1,1])
      glow(s*4.171,2.764,j*2-n+1+.735*k,.761);
    if(id==="watermirror")for(let j=0;j<5;j++)tube([-.56+j*.211,.61,.34],[0,1.836,.663],.082,.436,windowLight,.055,3,j*6);
    if(id==="watermirror")tube([0,.591,0],[0,3.242,0],1.071,.125,0x48aaff,.107,5);
  }else if(id==="baths"){
    for(const [radius,n] of [[0,1],[3.72,8],[5.879,14]])for(let i=0;i<n;i++){
      const angle=tau*(i+.5)/n,x=radius*Math.cos(angle),z=radius*Math.sin(angle),y=5.36+1.771*Math.sqrt(1-(radius/7.284)**2);
      tube([x,y,z],[x+2.194,.156,z-1.173],.164,.693,0xb8f8ff,.141,0,i);
      glow(x,y,z,.685,windowLight,.21);
    }
    for(let i=0;i<6;i++){
      const x=(i-2.5)*.895;
      tube([x,1.411,-7.278],[x,.4,-7.179],.039,.057,0xabe7f4,.49,4,i);
      tube([x,.444,-7.21],[x+.12,1.791,-6.698],.124,.348,0xf4f9ff,.127,3,i);
    }
    for(let i=0;i<16;i++){
      const x=(i%2?1:-1)*2.51,z=noise(3*i)*5.14-2.65;
      tube([x,.219,z],[x+.13,1.411+.636*noise(i),z+.17],.155,.479,windowLight,.065,3,i);
    }
  }else if(id==="furnace"){
    for(const z of [-2,2]){
      glow(-4.672,.861,z,2.117,0xff8d36,.34);
      for(let k=0;k<6;k++){
        tube([-4.771,.622,z-.676+.229*k],[-4.66,1.67,z-.631+.212*k],.087,.033,0xff5321,.177,3,k);
      }
      tube([5.768,3.667,z],[5.401,4.578,z+.454],.073,.383,0xffeac6,.076,3,z);
    }
  }else if(id==="archive"){
    glow(0,7.438,0,3.411,0x5acbff,.264);
    tube([0,7.38,0],[0,.18,0],.127,1.847,windowLight,.151);
    tube([0,7.38,0],[0,4.034,-7.768],.014,.057,windowLight,.248,5);
    tube([0,7.38,0],[0,4.034,-7.768],.091,.269,windowLight,.075,5);
    glow(0,4.034,-7.754,.624,windowLight,.504,8);
    for(let j=0;j<12;j++){
      const a=(j*2+1.5)*tau/24;
      glow(10.931*Math.sin(a),2.902,10.931*Math.cos(a),1.16);
      if(j%2===0)tube([11.51*Math.sin(a),8.15,11.51*Math.cos(a)],[2.9*Math.sin(a),.18,2.9*Math.cos(a)],.39,1.086,windowLight,.048,0,j);
    }
  }else if(id==="crypt"){
    for(const x of [-3.5,3.5])for(const z of [-6.5,-1.5,3.5,8.5])glow(x,1.346,z+.551,.898,0xff963e,.313);
    glow(0,2.28,-5.457,1.283,0xffb336);
    tube([0,2.348,-5.54],[0,1.768,-8.746],.18,1.107,0xffbd51,.283,5);
    for(const s of [-1,1])for(const z of [-7.776,-2.778,2.22])glow(6*s,1.463,z,1.241);
  }else if(id==="cistern"){
    for(const x of [-15.5,-9.5,-3.5,3.5,9.5,15.5])for(const z of [-12.5,-7.5,-2.5,2.5,7.5,12.5])glow(x,2.111,z+.754,1.102,0xffb35a,.36);
    for(const s of [-1,1]){
      for(let j=0;j<17;j++){
        const x=s*(3.818+noise(j)*2.89);
        tube([x,-.197,-9.322],[x+.233,1.266+noise(j*83)*.653,-8.456],.314,.632,0x96d3e9,.074,6,j);
        if(j%3===0)glow(x,.237,-9.3,1.266,0x6eb6db,.106);
      }
      for(const z of [-9,1,11])tube([s*4,9.361,z-2.949],[s*.78,.071,z],.834,2.114,0x6caada,.059,0,z);
    }
  }else if(id==="sophia"){
    for(const x of [9,55])for(const s of [-1,1]){
      for(let i=0;i<24;i+=6){
        const y=(i+1)*.1875+(s>0?4.5:0),z=71-s*((i+.5)*.25-3);
        glow(x+s*1.828,y+1.131,z,.827,0xffb04f,.243);
      }
      glow(x+s*1.476,5.996,75.43,1.241,0xffad4c,.267);
      for(const [a,y] of [[x-1,0],[x+1,9]])glow(a+.876*s,y+1.269,67.621,1.175,0xffaf4f,.31);
    }
  }else if(id==="clock"){
    for(const s of [-1,1]){
      tube([s*9.919,10.021,-3.876],[s*1.64,4.68,.57],1.297,2.438,0xffc97e,.086);
      glow(3.011*s,7.481,-4.611,.845,0xffbf61,.227);
    }
    glow(0,8.026,0,2.44,windowLight,.197);
  }else return null;
  const n=id==="sophia"?0:id==="archive"?148:76;
  for(let i=0;i<n;i++){
    const x=(noise(123*i)-.5)*r.w*.92,y=.66+noise(443*i)*h*.65,z=(noise(63*i)-.5)*r.d*.9;
    tube([x,y,z],[x,y+.039,z],.009,.009,id==="archive"?windowLight:beamLight,.744,2,i);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(p,3));g.setIndex(indices);
  g.setAttribute("airEdge",new Float32BufferAttribute(radials,3));
  g.setAttribute("airParams",new Float32BufferAttribute(coords,4));g.setAttribute("airTint",new Float32BufferAttribute(tint,4));
  const mat=new MeshBasicMaterial({transparent:true,depthWrite:false,depthTest:true,blending:AdditiveBlending,side:DoubleSide});
  mat.forceSinglePass=true;mat.toneMapped=false;
  mat.customProgramCacheKey=()=>"landmark-air-5";
  mat.onBeforeCompile=s=>{
    Object.assign(s.uniforms,uniforms);
    const shared="varying vec4 airCoord, airDye; varying float airGrazing; uniform float lmTime, lmCalm; uniform vec4 lmState;\n";
    s.vertexShader=shared+mirrorMotion+"attribute vec3 airEdge; attribute vec4 airParams,airTint;\n"+s.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      airCoord=airParams;
      airDye=airTint;
      float k=airParams.z,t=lmTime,b=airParams.w;
      if(k==7.||k==8.){
        float reveal=smoothstep(0.,1.,lmState.x);
        float origin=lmState.w>.5?.577:position.y;
        if(lmState.w>.5&&position.y>.8)transformed=mirrorPoint(position);
        transformed.y=mix(origin,transformed.y,reveal);
        airDye.a*=reveal*(k==8.?.782:.721);
      }
      if(k==1.||k==8.)transformed+=(vec3(airParams.xy*b,0.)*mat3(viewMatrix));
      vec3 airDelta=cameraPosition-(modelMatrix*vec4(transformed,1.)).xyz;
      if(k==7.){
        vec3 edge=cross(airEdge,normalize(airDelta));
        transformed+=edge*(airParams.x*b/max(.16,length(edge)));
      }
      airGrazing=dot(airEdge,normalize(airDelta));
      if(k==2.)transformed+=vec3(sin(b+t*.47),sin(b*11.+t*.46),cos(t*.26+b))*.27;
      if(k==6.)transformed.y-=.76*lmState.x;
      if(k==3.||k==6.)transformed.xz+=airParams.y*.19*vec2(cos(t*.48+b+position.y),sin(t*.87+b*.33));
    `);
    s.fragmentShader=shared+s.fragmentShader.replace("#include <opaque_fragment>",`
      float f=airCoord.y,mode=floor(airCoord.z+.5),phase=airCoord.w;
      float opacity=airDye.a;
      float along=abs(airGrazing);
      if(mode==1.||mode==8.){
        float q=dot(airCoord.xy,airCoord.xy);
        opacity*=(1.-smoothstep(.21,1.,q))*(.373*exp(-q*3.25)+1.531*exp(-q*24.))
          *(.952+.048*sin(lmTime*3.18+phase));
      }
      else if(mode==2.)opacity*=.629+.371*sin(phase+lmTime*1.07);
      else if(mode==3.||mode==6.)opacity*=smoothstep(0.,.81,along)*sin(f*3.14159)*(.57+.42*sin(f*7.-lmTime*1.33+phase));
      else if(mode==4.)opacity*=.66+.27*cos(lmTime*12.-f*14.);
      else if(mode==5.)opacity*=lmState.x*(.07+.93*smoothstep(0.,.887,along));
      else if(mode==7.)opacity*=(1.-.741*smoothstep(.26,1.,abs(airCoord.x)))*(.93+.07*cos(f*7.8-lmTime*1.8));
      else opacity*=(1.-f*.883)*(.764+.236*sin(airCoord.x*37.7+phase))*smoothstep(0.,.89,along);
      if(mode==3.||mode==4.)opacity*=1.-lmState.y*.979;
      if(mode!=4.)opacity*=1.-lmCalm*.732;
      outgoingLight=airDye.rgb; diffuseColor.a=opacity;
      #include <opaque_fragment>`);
  };
  const mesh=new Mesh(g,mat);
  mesh.frustumCulled=false;
  mesh.name="Window light · "+r.id;mesh.renderOrder=2;mesh.raycast=()=>{};
  mesh.userData.sceneShadowCaster=false;mesh.userData.sceneShadowReceiver=false;
  return mesh;
}
