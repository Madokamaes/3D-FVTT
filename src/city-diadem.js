import { AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, Vector4 } from "three";
import { tau } from "./city-craft.js";

// The top of the outdoor basilica can be viewed at the exact height of the
// diadem. A horizontal plane has zero area in this view. Sweep a narrow
// luminous filament around the centreline in the plane normal to the eye.
// Integrate its energy over a pixel as it recedes into the distance.
export class Filigree {
  points=[];
  colors=[];
  curve=[];
  cadence=[];
  indices=[];

  strip(count,at,radius,color,alpha,cycles=0,rate=0,phase=0) {
    const path=Array.from({length:count+1},(_,i)=>at(i/count));
    const loop=path[0].every((v,j)=>Math.abs(v-path[count][j])<.0001);
    for(const [i,p] of path.entries()){
      const a=path[i?i-1:loop?count-1:0],b=path[i<count?i+1:loop?1:count];
      const radiusHere=typeof radius==="function"?radius(i/count):radius;
      const k=this.points.length/3;
      for(const side of [-1,1]){
        this.points.push(...p);
        this.colors.push(...color,alpha);
        this.curve.push(b[0]-a[0],b[1]-a[1],b[2]-a[2],side*radiusHere);
        this.cadence.push(phase+cycles*i/count,rate);
      }
      if(i)this.indices.push(k-2,k-1,k,k,k-1,k+1);
    }
  }

  mesh(time) {
    const g=new BufferGeometry(),screen={value:new Vector4(0,0,1,1080)};
    for(const [id,data,width] of [["position",this.points,3],["color",this.colors,4],["filament",this.curve,4],["cadence",this.cadence,2]])
      g.setAttribute(id,new Float32BufferAttribute(data,width));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    g.boundingSphere.radius+=1;
    const m=new MeshBasicMaterial({vertexColors:true,side:DoubleSide,transparent:true,
      forceSinglePass:true,depthWrite:false,fog:false,blending:AdditiveBlending});
    m.onBeforeCompile=shader=>{
      shader.uniforms.wonderTime=time;
      shader.uniforms.filamentScreen=screen;
      shader.vertexShader=`
        attribute vec4 filament;
        attribute vec2 cadence;
        uniform vec4 filamentScreen;
        uniform float wonderTime;
        varying vec2 ribbon;
      `+shader.vertexShader.replace("#include <project_vertex>",`#include <project_vertex>
        vec3 axis=mat3(modelViewMatrix)*filament.xyz;
        vec2 tangential=-mvPosition.z*axis.xy+mvPosition.xy*axis.z;
        vec2 perpendicular=vec2(-tangential.y,tangential.x);
        perpendicular*=inversesqrt(max(1.e-11,dot(perpendicular,perpendicular)));
        float span=abs(filament.w)*projectionMatrix[1][1]*filamentScreen.w*.5/max(.001,gl_Position.w);
        float offset=sign(filament.w)*max(1.55,span*1.32+.64);
        gl_Position.xy+=perpendicular*offset*gl_Position.w*2./filamentScreen.zw;
        ribbon=vec2(offset,span);
        float wave=.5+.5*cos(6.2831853*(cadence.x-wonderTime*cadence.y));
        if(cadence.y!=0.)vColor.a*=.26+.74*wave*wave*wave;
      `);
      shader.fragmentShader="varying vec2 ribbon;\n"+shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
        // Never extrapolate a negative alpha on an MSAA silhouette.
        float sigma=sqrt(.32+.216*ribbon.y*ribbon.y);
        float energy=.465*max(0.,ribbon.y)/sigma;
        float t=ribbon.x/sigma;
        diffuseColor.a=clamp(diffuseColor.a,0.,1.)*energy*exp(-.5*t*t);
      `);
    };
    const mesh=new Mesh(g,m);
    mesh.isFiligree=true;
    mesh.onBeforeRender=renderer=>{renderer.getCurrentViewport(screen.value);};
    return mesh;
  }
}
