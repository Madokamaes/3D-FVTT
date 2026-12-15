import { DoubleSide, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, Vector3 } from "three";
import { Carving, decoration, tau } from "./city-craft.js";

// One draw for nearby brass spouts. Vertex x/y form the tube section and
// z is flight time. Water accelerates on the fall, then breaks into threads.
function spouts(time,rain,dusk) {
  const c=new Carving();
  c.grid(8,14,0xffffff,(u,v)=>[Math.cos(tau*u),Math.sin(tau*u),v]);
  const g=c.geometry();
  const mat=new MeshBasicMaterial({transparent:true,opacity:.53,side:DoubleSide,depthWrite:false,forceSinglePass:true});
  mat.onBeforeCompile=shader=>{
    const shared="uniform float gutterTime,gutterRain; varying vec3 gutterLayer;\n";
    shader.uniforms.gutterTime=time;
    shader.uniforms.gutterRain=rain;
    shader.uniforms.gutterDusk=dusk;
    shader.vertexShader=shared+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      float u=position.z;
      float tick=gutterTime*11.+dot(instanceMatrix[3].xz,vec2(6.271,.86))-u*4.6;
      float drip=sin(tick)+.67*cos(1.66*tick);
      float radius=(.013+.026*gutterRain)*(1.-.48*u+.16*drip);
      transformed=vec3(position.x*radius,-u*u+position.y*radius/length(instanceMatrix[1].xyz),u);
      transformed.x+=u*.005*sin(1.54*tick);
      gutterLayer=vec3(uv.x,u,tick);
    `);
    shader.fragmentShader=shared+"uniform float gutterDusk;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      vec3 s=gutterLayer;
      float f=sin(43.*s.x+.77*sin(s.z)+s.y*2.6);
      float ripple=sin(s.z+sin(s.y*8.4+13.*s.x))*.5+.5;
      float edge=pow(.5+.5*cos(s.x*18.85+f*.69),6.);
      float foam=smoothstep(.74,1.,s.y)*smoothstep(.15,.79,ripple);
      outgoingLight=(vec3(.047,.088,.106)+vec3(.57,.77,.91)*(edge*(.27+.65*ripple)+.20*foam))*mix(1.,.33,gutterDusk);
      diffuseColor.a*=smoothstep(.14,.83,.16+.6*gutterRain+ripple-.36*s.y);
      #include <opaque_fragment>
    `);
  };
  const jets=decoration(new InstancedMesh(g,mat,18),"Copper gutter runoff");
  jets.instanceMatrix.setUsage(DynamicDrawUsage);
  jets.frustumCulled=false;
  jets.visible=false;
  return jets;
}

export function bindDrains(frame,sky,time) {
  const drains=frame.parent.cityDrain;
  if(!drains)return;
  const {outlets,impacts}=drains;
  const rain=sky.precipitation={value:0}, jets=spouts(time,rain,sky);
  frame.add(jets);
  const stations=[],near=[],scale=new Vector3();
  for(let j=0;j<outlets.length;j+=6){
    const x=outlets[j],y=outlets[j+1],z=outlets[j+2],a=outlets[j+3],r=outlets[j+4],low=outlets[j+5];
    const position=new Vector3(x+Math.sin(a)*r,low,z+Math.cos(a)*r);
    const matrix=new Matrix4().makeRotationY(a).scale(scale.set(1,y-low,r)).setPosition(x,y,z);
    stations.push({matrix,position,d:0});
  }
  const previous=new Map();
  let frameNumber=0;
  return (t,dt,eye,people)=>{
    jets.visible=false;
    if(rain.value<.018){
      previous.clear();
      if(impacts.count.value){
        impacts.count.value=0;
        for(const a of impacts.points.value)a.set(0,0,0,0);
      }
      return;
    }
    const points=impacts.points.value;
    near.length=0;
    for(const s of stations){
      s.d=s.position.distanceToSquared(eye);
      if(s.d<25*25)near.push(s);
    }
    near.sort((a,b)=>a.d-b.d);
    jets.count=Math.min(near.length,jets.instanceMatrix.count);
    jets.visible=jets.count>0;
    if(jets.visible){
      for(let i=0;i<jets.count;i++)jets.setMatrixAt(i,near[i].matrix);
      jets.instanceMatrix.needsUpdate=true;
    }
    let n=0;
    for(let i=0;i<Math.min(near.length,4);i++){
      const p=near[i].position;
      points[n++].set(p.x,p.y,p.z,-1);
    }
    // Keep only the previous projected frame. Rotate the local normal on
    // a moving foot, discarding the source immediately when vision is lost.
    for(let i=0;i<people.length && n<points.length;i++){
      const p=people[i],last=previous.get(p.actor);
      if(last && p.distanceToSquared(eye)<28*28){
        const ds=p.distanceToSquared(last);
        if(ds>1.e-8 && ds<1.44 && Math.abs(p.y-last.y)<.26)
          points[n++].set(p.x,p.y,p.z,Math.min(1,Math.sqrt(ds)/Math.max(.01,dt)));
      }
    }
    frameNumber++;
    for(const p of people)if(p.actor!=null && p.distanceToSquared(eye)<28*28){
      let last=previous.get(p.actor);
      if(!last)previous.set(p.actor,last=new Vector3());
      last.copy(p).tick=frameNumber;
    }
    for(const [key,p] of previous)if(p.tick!==frameNumber)previous.delete(key);
    for(let i=n;i<impacts.count.value;i++)points[i].set(0,0,0,0);
    impacts.count.value=n;
  };
}
