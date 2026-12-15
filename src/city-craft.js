import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardMaterial,
  Vector3 } from "three";

export const tau = Math.PI*2;
export const spin = (x,z,a) => [x*Math.cos(a)+z*Math.sin(a),z*Math.cos(a)-x*Math.sin(a)];
export const noise = n => {const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
const pigment = new Color();

// Small reliefs and separate pieces of joinery share a draw call. Vertices
// across a smooth profile share normals, cut edges keep independent normals.
export class Carving {
  p=[]; c=[]; uv=[]; indices=[];
  vertex(v,tint,u=0,w=0) {
    this.p.push(...v);
    const color=Array.isArray(tint) ? tint : pigment.set(tint).toArray();
    this.c.push(...color);
    this.uv.push(u,w);
  }
  grid(nx,ny,color,point) {
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const u=i/nx,v=j/ny,k=this.p.length/3;
      this.vertex(point(u,v,i,j),typeof color==="function"?color(u,v,i,j):color,u,v);
      if(i && j)this.indices.push(k-nx-2,k-nx-1,k,k-nx-2,k,k-1);
    }
  }
  face(tint,a,b,c,d) {
    const k=this.p.length/3;
    this.vertex(a,tint);this.vertex(b,tint,1);this.vertex(c,tint,1,1);
    this.indices.push(k,k+1,k+2);
    if(d){this.vertex(d,tint,0,1);this.indices.push(k,k+2,k+3);}
  }
  box(tint,x,y,z,w,h,d,a=0) {
    const corner=(i,j,k)=>{
      const [u,v]=spin(i*w*.5,k*d*.5,a);
      return [x+u,y+j*h*.5,z+v];
    };
    const p=[corner(-1,-1,1),corner(1,-1,1),corner(1,1,1),corner(-1,1,1),
      corner(-1,-1,-1),corner(1,-1,-1),corner(1,1,-1),corner(-1,1,-1)];
    for(const face of [[0,1,2,3],[1,5,6,2],[5,4,7,6],[4,0,3,7],[3,2,6,7],[4,5,1,0]])
      this.face(tint,...face.map(i=>p[i]));
  }
  lathe(color,x,y,z,profile,n=16) {
    this.grid(n,profile.length-1,color,(u,v,i,j)=>{
      const [dy,r]=profile[j];
      return [x+Math.cos(u*tau)*r,y+dy,z-Math.sin(u*tau)*r];
    });
  }
  rod(tint,a,b,r,n=6,s=r) {
    const axis=new Vector3().fromArray(b).sub(new Vector3().fromArray(a)).normalize();
    const x=new Vector3(Math.abs(axis.y)>.96?1:0,Math.abs(axis.y)>.96?0:1,0).cross(axis).normalize();
    const z=axis.clone().cross(x);
    this.grid(n,1,tint,(u,v)=>{
      const point=v?b:a,c=Math.cos(u*tau)*(v?s:r),d=Math.sin(u*tau)*(v?s:r);
      return [point[0]+c*x.x+d*z.x,point[1]+c*x.y+d*z.y,point[2]+c*x.z+d*z.z];
    });
  }
  torus(tint,x,y,z,r,tube,n=40,m=7) {
    this.grid(n,m,tint,(u,v)=>{
      const radius=r+tube*Math.cos(v*tau);
      return [x+radius*Math.cos(u*tau),y+tube*Math.sin(v*tau),z-radius*Math.sin(u*tau)];
    });
  }
  geometry() {
    const g=new BufferGeometry();
    for(const [key,array,n] of [["position",this.p,3],["color",this.c,3],["uv",this.uv,2]])
      g.setAttribute(key,new Float32BufferAttribute(array,n));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    return g;
  }
  mesh(name,options={}) {
    const mat=new MeshStandardMaterial({name,vertexColors:true,side:DoubleSide,roughness:.83,...options});
    return decoration(new Mesh(this.geometry(),mat),name);
  }
}
export function decoration(mesh,name) {
  mesh.name=name;
  mesh.raycast=()=>{};
  mesh.userData.sceneShadowReceiver=false;
  mesh.userData.sceneShadowBackdropReceiver=true;
  return mesh;
}

export const gold=0xe9b65a, brass=0xb27c38, patina=0x32746b, ivory=0xf3e3bd, ink=0x192535;
export const walnut=0x522d21, oak=0xa86b3d, steel=0x454149, vermilion=0xbe3e2a;
export const radial=(a,r,h)=>[r*Math.cos(a),h,-r*Math.sin(a)];

// Local fittings share the same brass, dark chased recesses and enamel.
// Keep the cut edges polished, with a little oxidation in the recessed faces.
export function fitting(draw,name) {
  const mesh=draw.mesh(name,{metalness:.77,roughness:.34});
  mesh.material.userData.chased=true;
  mesh.material.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec3 chased;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nchased=position;");
    shader.fragmentShader="varying vec3 chased;\n"+shader.fragmentShader.replace("#include <metalnessmap_fragment>",`
      #include <metalnessmap_fragment>
      vec3 dye=diffuseColor.rgb;
      float edge=smoothstep(.14,.55,dye.r)*smoothstep(.09,.29,dye.g);
      float brass=edge*(1.-smoothstep(.24,.45,dye.b));
      float enamel=smoothstep(.017,.085,dye.g-dye.r);
      float age=.5+.25*sin(dot(chased,vec3(38.,98.,57.)))+.25*sin(dot(chased,vec3(-55.,14.,79.)));
      float closeUp=1.-smoothstep(.008,.074,length(fwidth(chased)));
      metalnessFactor*=.19+.81*brass;
      roughnessFactor+=.29*(1.-brass-enamel)+.14*(age-.5)*closeUp;
      diffuseColor.rgb=mix(dye,dye.bgr*vec3(.4,.6,.37),.22*brass*closeUp*smoothstep(.71,.95,age));
    `);
  };
  return mesh;
}

export function pinion(shape,radius,width,h,depth,teeth,tint=brass){
  shape.grid(4*teeth,4,(u,v,i,j)=>j===2?gold:tint,(u,v,i,j)=>{
    const r=radius+((i%4===1||i%4===2)?width*.31:0);
    return radial(u*tau,j===0||j>2?radius-width:r,h+(j===1||j===0||j===4?0:depth));
  });
}
