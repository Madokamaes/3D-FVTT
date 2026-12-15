import { Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh,
  Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3, Euler, MathUtils } from "three";
import { Carving, decoration, noise, tau } from "./city-craft.js";

const {sin,cos,abs,atan2,hypot}=Math;
const ease=(x,a=0,b=1)=>MathUtils.smoothstep(x,a,b);
const slate=0x626a77, pearl=0xb4bbc1, smoke=0x838b9a, ink=0x303440;
const sites=[[171.42,617.45],[172.28,618.32],[171.94,617.02],[173.15,617.71],
  [173.94,618.26],[172.78,616.89],[171.17,618.42],[172.61,617.58],[173.58,617.08]];

// Local +Z is the beak. Parts are weighted to the neck, feet, tail or one
// of the articulated wings. Contour feathers overlap the flight feathers.
function rockDove() {
  const bird=new Carving(),parts=[];
  let tag=0;
  const part=k=>{
    while(parts.length<bird.p.length/3)parts.push(tag);
    tag=k;
  };
  const oval=(tint,x,y,z,w,h,d,n=12,m=8)=>{
    bird.grid(n,m,tint,(u,v)=>{
      const a=tau*u,l=(v-.5)*Math.PI;
      return [x+w*cos(a)*cos(l),y+h*sin(l),z-d*sin(a)*cos(l)];
    });
  };
  // Rump, keel and crop. The neck is curved forward in the resting pose.
  const body=[[-.129,.095,.004,.003],[-.105,.094,.029,.023],[-.068,.089,.043,.038],
    [-.02,.085,.052,.05],[.028,.083,.054,.056],[.057,.088,.047,.054],
    [.079,.095,.034,.039],[.088,.099,.017,.019],[.091,.1,.001,.001]];
  bird.grid(16,body.length-1,(u,v)=>v>.59?slate:sin(tau*u)>.33?smoke:pearl,(u,v,i,j)=>{
    const [z,y,w,h]=body[j];
    return [w*cos(tau*u),y+h*sin(tau*u),z];
  });
  part(1);
  const neck=[[.08,.039,.044],[.104,.045,.043],[.123,.051,.036],[.137,.057,.031],
    [.153,.064,.024],[.172,.073,.026],[.181,.076,.021]];
  bird.grid(18,neck.length-1,(u,v,i,j)=>[slate,0x635269,0x445865,0x266361,0x543858,0x3d4753,slate][j],(u,v,i,j)=>{
    const [y,z,r]=neck[j];return [r*cos(u*tau),y,z-r*sin(u*tau)];
  });
  oval(0x414955,0,.177,.076,.0325,.032,.037,16,10);
  // Keratin beak with a pale cere, orange orbital skin and a corneal glint.
  bird.rod(0x343137,[0,.174,.099],[0,.166,.137],.011,9,.0017);
  bird.rod(0x252731,[0,.166,.102],[0,.165,.136],.0073,7,.0008);
  for(const s of [-1,1]){
    oval(0xd9cfc1,s*.0048,.179,.112,.005,.006,.009,8,5);
    oval(0x362d2b,s*.0305,.181,.084,.0047,.0094,.0092,10,6);
    oval(0xd99842,s*.0322,.181,.084,.0042,.0072,.0072,10,6);
    oval(0x170f12,s*.0343,.181,.084,.0032,.0049,.0047,10,6);
    oval(0xffeed4,s*.0373,.1827,.086,.001,.00141,.0014,6,4);
  }
  part(2);
  for(let i=-5;i<=5;i++){
    const a=i*.059;
    bird.grid(3,6,(u,v)=>v>.94?smoke:v>.65?ink:slate,(u,v)=>{
      const span=Math.pow(Math.max(.001,sin(Math.PI*v)),.27);
      return [(.087+.095*v)*sin(a)+.021*(u-.5)*span,.097+.008*sin(v*Math.PI)-.002*abs(i)-.018*v,
        -.073-(.115-.00091*i*i)*cos(a)*v];
    });
  }
  for(const s of [-1,1]){
    part(s*3);
    // Ten pointed outer primaries, nine rounder secondaries, two rows
    // of coverts. Two ink bars continue across the folded mantle.
    for(let row=0;row<3;row++){
      const count=[19,15,11][row];
      for(let i=0;i<count;i++){
        const f=i/(count-1),outer=ease(f,.39,.63),size=[1,.64,.36][row];
        const root=.016+.132*f,reach=(.02+outer*(.078+.032*f))*size;
        const front=.033+.021*sin(f*2.95),back=.129-.063*outer+.014*sin(Math.PI*f);
        const tint=(u,v)=>{
          if(v>.91)return row===0?0x676771:0xc3c6cb;
          if(row===0 && outer>.5)return i<14?0x494e59:ink;
          return (row===1 && (i===5||i===6||i===9||i===10)) ? ink : (i+row)%3===0?0x929ca9:0xa3abb6;
        };
        bird.grid(3,6,tint,(u,v)=>{
          const taper=Math.pow(Math.max(.002,sin(Math.PI*v)),row===0 ? .33:.41);
          const w=(u-.5)*taper*(.024+.009*row);
          const x=root+v*reach+w*(1-.37*outer);
          const h=.006+.012*sin(Math.PI*v)+.0034*row+.00061*i-.012*outer*v*v-.034*abs(w);
          return [s*x,.096+h,front-v*size*back+w*outer];
        });
      }
    }
    // Shoulder cap covers the seam at the leading edge.
    oval(smoke,s*.063,.111,.029,.056,.017,.029,11,6);
    part(s*4);
    const toe=0xb26359;
    bird.rod(toe,[s*.022,.052,-.009],[s*.022,.023,-.017],.0037,6,.0029);
    bird.rod(toe,[s*.022,.023,-.017],[s*.022,.004,.003],.0029,6,.0023);
    for(let t=-1;t<=2;t++){
      const dx=t===2 ? .001:.013*t,dz=t===2?-.016:.024-.005*abs(t);
      bird.rod(toe,[s*.022,.004,.003],[s*.022+dx,.002,dz],.0024,5,.0011);
      bird.rod(ink,[s*.022+dx,.002,dz],[s*.022+dx*1.15,.0012,dz*1.11],.0011,4,.0003);
    }
  }
  part(0);
  const mesh=bird.mesh("Gate rock doves",{roughness:.69});
  mesh.geometry.setAttribute("dovePart",new Float32BufferAttribute(parts,1));
  const mat=mesh.material;
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=`
      attribute vec4 doveFlight;
      attribute vec4 doveGait;
      attribute float dovePart;
      varying float doveGloss;
      mat2 doveTurn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
    `+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      float sideD=sign(dovePart);
      float member=abs(dovePart);
      float openWing=doveFlight.x;
      float beat=doveFlight.y;
      float peck=doveFlight.z;
      float climb=doveFlight.w;
      float gait=doveGait.x;
      doveGloss=0.;
      if(member==3.){
        doveGloss=-1.;
        vec3 q=vec3(abs(position.x)-.022,position.y-.102,position.z-.026);
        float bone=max(0.,q.x);
        float splay=smoothstep(.004,.068,bone);
        float wrist=max(0.,bone-.122);
        float a=beat*1.13+.19;
        float b=a-.14+.68*doveGait.z;
        vec2 first=doveTurn(a)*vec2(bone-wrist,q.y);
        vec2 second=doveTurn(b)*vec2(wrist,0.);
        vec3 spread=vec3(.03+first.x+second.x,.104+first.y+second.y,position.z-.018*splay*(1.-beat));
        float chord=clamp((.059-position.z)/.14,0.,1.);
        vec3 fold=vec3(.042+.015*sin(chord*3.14)+.18*q.y-.034*bone,
          .147-.073*chord-.126*bone+.22*q.y,.068-.78*bone-.036*chord);
        transformed=mix(fold,spread,openWing);
        transformed.x*=sideD;
      }else if(member==1.){
        float weight=smoothstep(.085,.146,position.y);
        vec3 rel=position-vec3(0.,.091,.047);
        rel.xz=doveTurn(doveGait.y*weight)*rel.xz;
        rel.yz=doveTurn((1.31*peck+.31*climb)*weight)*rel.yz;
        transformed=rel+vec3(0.,.091,.047+.012*weight*sin(gait));
        doveGloss=smoothstep(.098,.131,position.y)*(1.-smoothstep(.146,.16,position.y));
      }else if(member==2.){
        transformed.x*=1.+.61*openWing;
        transformed.y+=(-position.z-.084)*(.15*beat*openWing-.25*climb+.17*peck);
      }else if(member==4.){
        float d=sin(gait)*sideD;
        float lift=1.-smoothstep(.004,.048,position.y);
        transformed.y+=lift*max(0.,d)*.018*doveGait.w;
        transformed.z+=lift*cos(gait)*sideD*.022*doveGait.w;
        transformed.yz=vec2(.05,-.01)+doveTurn(climb*1.22)*(transformed.yz-vec2(.05,-.01));
      }
    `);
    shader.fragmentShader="varying float doveGloss;\n"+shader.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      float midnight=abs(dot(normalize(vViewPosition),normalize(vNormal)));
      diffuseColor.rgb+=max(doveGloss,0.)*mix(vec3(.079,.008,.091),vec3(.004,.117,.082),midnight);
    `).replace("#include <normal_fragment_begin>",`
      #include <normal_fragment_begin>
      vec3 quill=cross(dFdx(vViewPosition),dFdy(vViewPosition));
      if(doveGloss<0. && dot(quill,quill)>1.e-19)normal=normalize(quill);
    `);
  };
  return mesh;
}

function flight(b,t,p) {
  const a=b.angle+t*b.speed;
  const limit=b.radius;
  return p.set(172.6+limit*cos(a),6.7+1.23*sin(b.seed+t*.74)+b.height,631.6+.69*limit*sin(a));
}

function path(b,t,p) {
  if(b.mode==="rest"){
    const u=t*.64+b.seed,w=.073*sin(u);
    return p.copy(b.home).addScaledVector(b.forward,w*ease(t-(b.touch??-4),0,.76));
  }
  if(b.mode==="circle")return flight(b,t-b.start,p);
  const u=MathUtils.clamp((t-b.start)/b.duration,0,1),v=1-u;
  p.copy(b.from).multiplyScalar(v*v*v).addScaledVector(b.a,3*v*v*u)
    .addScaledVector(b.b,3*v*u*u).addScaledVector(b.to,u*u*u);
  if(b.mode==="lift")p.y+=.16*sin(Math.PI*ease(u,0,.12));
  return p;
}

function launch(b,t) {
  b.from.copy(b.position);
  b.departure=b.bearing??b.yaw;
  b.mode="lift";
  b.start=t;
  b.duration=2.65+.46*noise(b.seed);
  b.a.copy(b.from).add(new Vector3(1.38*sin(b.seed),1.48,2.86));
  flight(b,0,b.to);
  flight(b,-.83,b.b);
  b.b.y-=.43;
}
function land(b,t) {
  b.from.copy(b.position);
  b.a.copy(b.direction).multiplyScalar(4.8).add(b.from);
  b.a.y=Math.max(4,b.a.y-.82);
  b.b.copy(b.home).add(new Vector3(1.4*cos(b.seed),.18,5.22));
  b.to.copy(b.home);
  b.mode="land";
  b.start=t;
  b.duration=b.from.distanceTo(b.home)*.106+1.77;
}

export function gateDoves(parent) {
  const template=rockDove(),n=sites.length;
  const poses=new InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(DynamicDrawUsage);
  const turns=new InstancedBufferAttribute(new Float32Array(n*4),4).setUsage(DynamicDrawUsage);
  const geo=template.geometry;
  geo.setAttribute("doveFlight",poses);geo.setAttribute("doveGait",turns);
  const flock=decoration(new InstancedMesh(geo,template.material,n),"Gate rock doves");
  const shade=new MeshBasicMaterial({color:0x171108,depthWrite:false,transparent:true});
  shade.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec2 doveUV;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\ndoveUV=uv-.5;");
    shader.fragmentShader="varying vec2 doveUV;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",
      "diffuseColor.a*=.62*exp(-dot(doveUV,doveUV)*18.);\n#include <opaque_fragment>");
  };
  const contact=decoration(new InstancedMesh(new PlaneGeometry(.29,.49).rotateX(-Math.PI/2),shade,n),"Dove contact");
  flock.instanceMatrix.setUsage(DynamicDrawUsage);
  contact.instanceMatrix.setUsage(DynamicDrawUsage);
  parent.add(flock,contact);
  const color=new Color();
  const birds=sites.map(([x,z],i)=>{
    const seed=tau*noise(i+7),yaw=seed-Math.PI;
    const home=new Vector3(x,-.005,z);
    const tint=[0xbac8dc,0xf2eff0,0xb9a4a3,0x8b93a2,0xe1dacf][i%5];
    flock.setColorAt(i,color.set(tint).multiplyScalar(1.21));
    return {home,seed,yaw,mode:"rest",size:.96+.21*noise(i+11),delay:.13+.38*noise(i+2),
      position:home.clone(),forward:new Vector3(sin(yaw),0,cos(yaw)),
      from:new Vector3(),to:new Vector3(),a:new Vector3(),b:new Vector3(),direction:new Vector3(),
      height:1.87*noise(i*7),angle:-1.58+1.29*cos(seed),speed:.7+.156*noise(i*4),radius:7+3.1*noise(i+14)};
  });
  const pose=new Matrix4(),turn=new Quaternion(),scale=new Vector3(),angles=new Euler(0,0,0,"YXZ");
  const close=new Vector3(172,0,622);
  let alarm=null,empty=null,last=-1;
  function reset(){
    alarm=empty=null;
    for(const b of birds){b.mode="rest";b.touch=undefined;b.bearing=b.yaw;b.position.copy(b.home);}
  }
  return (t,eye,people,active)=>{
    if(!active || t<last){reset();flock.visible=contact.visible=false;last=-1;return;}
    last=t;
    let range=Infinity;
    for(const p of people){
      if(abs(p.y)>.66 || p.z<614 || p.x<165.5 || p.x>179)continue;
      range=Math.min(range,hypot(p.x-172.5,p.z-617.67));
    }
    if(range<3.65 && alarm===null){alarm=t;empty=null;}
    if(range>6.28)empty??=t;
    else empty=null;
    if(empty!==null && t-empty>2.63)alarm=null;
    const visible=eye.distanceToSquared(close)<95*95;
    flock.visible=visible;
    let spots=0;
    for(const [i,b] of birds.entries()){
      const seed=b.seed;
      if(alarm!==null && t>alarm+b.delay &&
        (b.mode==="rest" || (b.mode==="land" && t-b.start>b.duration*.66)))launch(b,t);
      if(b.mode==="lift" && t>=b.start+b.duration){b.start+=b.duration;b.mode="circle";}
      if(b.mode==="circle" && alarm===null && t-empty>2.7+2.21*b.delay)land(b,t);
      if(b.mode==="land" && t>=b.start+b.duration){b.mode="rest";b.touch=t;}
      path(b,t,b.position);
      if(!visible && b.mode==="rest")continue;
      const flying=b.mode!=="rest",dt=t-b.start;
      const settled=ease(t-(b.touch??-3),0,.87);
      let angle=Math.PI+MathUtils.euclideanModulo(b.yaw,tau)*settled-Math.PI*settled,pitch=0,roll=0,open=0,climb=0,peck=0;
      const flap=t*(36.8+seed*.57)+seed,walk=t*9.8+seed;
      const gait=abs(cos(t*.64+seed))*.67;
      if(flying){
        path(b,t+.025,b.direction).sub(b.position).normalize();
        if(b.direction.lengthSq()<.1)b.direction.set(0,-.06,-1);
        angle=atan2(b.direction.x,b.direction.z);
        pitch=-Math.asin(MathUtils.clamp(b.direction.y,-.64,.64));
        if(b.mode==="lift"){
          const change=angle-b.departure;
          angle=b.departure+atan2(sin(change),cos(change))*ease(dt,0,.21);
          open=ease(dt,0,.114);
          climb=ease(dt,.062,.33);
          roll=-.41*ease(dt,.8,b.duration);
          pitch-=.28*(1-ease(dt,0,.56));
        }else if(b.mode==="circle"){
          open=climb=1;roll=-.41+.081*sin(2*dt);
        }else{
          const remain=b.duration-dt;
          roll=-.41*(1-ease(dt,0,.66));
          climb=ease(remain,.21,.84);
          open=ease(remain,0,.21);
          pitch-=.58*(1-ease(remain,0,.47));
        }
      }else if(alarm===null){
        peck=(1-ease(abs(sin(2.8*t+seed)),.08,.71))*ease(sin(t*1.55+seed),-.51,.13)*settled;
        pitch=.129*peck;
        b.position.y+=.0027*gait*abs(sin(walk));
      }else{
        const change=atan2(1.38*sin(seed),2.86)-angle;
        angle+=atan2(sin(change),cos(change))*.67*ease(t-alarm,0,b.delay);
      }
      b.bearing=angle;
      if(!visible)continue;
      const glide=b.mode==="circle" ? .88*ease(sin(t*2.13+seed),.035,.6):0;
      const beat=(1-glide)*sin(flap)+glide*.09;
      poses.setXYZW(i,open,beat,peck,climb);
      turns.setXYZW(i,walk,(1-peck)*(.29*sin(2.2*t+seed)+.13*cos(t*5+seed)),cos(flap)*(1-glide),flying?0:gait);
      turn.setFromEuler(angles.set(pitch,angle,roll,"YXZ"));
      pose.compose(b.position,turn,scale.setScalar(b.size));
      flock.setMatrixAt(i,pose);
      if(b.position.y<.29){
        pose.makeRotationY(angle).scale(scale.setScalar(1+.95*Math.max(0,b.position.y)));
        pose.setPosition(b.position.x,-.002,b.position.z);
        contact.setMatrixAt(spots++,pose);
      }
    }
    contact.visible=visible && spots>0;
    if(!visible)return;
    contact.count=spots;
    poses.needsUpdate=turns.needsUpdate=true;
    for(const mesh of [flock,contact]){mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();if(mesh.boundingSphere)mesh.boundingSphere.radius+=.21;}
  };
}
