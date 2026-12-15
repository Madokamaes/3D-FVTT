import {Group,Mesh,MeshStandardMaterial,BoxGeometry,TorusGeometry} from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {MaterialBindings} from "./camera-occlusion-fade.js";
import {makeAir} from "./landmark-air.js";
import {landmarkUniforms,interiorFinish} from "./landmark-light.js";
import catalog from "./data/city-landmarks.json" with {type:"json"};

export function isLandmark(d){
  return !!(d?.revision==="landmark-1"&&d.cellCm===152.4&&catalog.sites?.some(item=>
    item.sha256===d.sha256&&d.packageId==="mirror-"+item.key));
}

const gateNames={
  archive:["archive-book"],clock:["clock-brake","clock-index"],
  cistern:["cistern-south","cistern-north"],crypt:["crypt-latch"]
};
const noop=()=>{};
function waterMaterial(bindings,m,clock,fall){
  bindings.add(m,"spillway-2-"+fall,s=>{
    Object.assign(s.uniforms,clock);
    s.vertexShader="uniform float lmTime; varying vec3 wavePoint;\n"+s.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      wavePoint=position;
      transformed.${fall?"z":"y"}+=.021*sin(position.x*8.+lmTime*2.3)*cos(position.z*4.5+lmTime*.875);`);
    s.fragmentShader="varying vec3 wavePoint; uniform float lmTime,lmCalm;uniform vec4 lmState;\n"+s.fragmentShader.replace("#include <opaque_fragment>",`
      vec3 q=wavePoint;
      float a=lmTime;
      float f=sin(q.x*7.+q.z*4.7+a)+cos(q.x*5.-q.z*6.7+a*1.29)+sin(q.z*6.+cos(a+q.x*5.));
      ${fall?`
        // The fall follows z(t) = z0 + v*t and y(t) = y0 - g*t²/2.
        // Carry both coarse flumes and fine rivulets over that same curve.
        float drop=clamp((q.z+14.637)/5.871,0.,1.);
        float across=(abs(q.x)-6.47+1.399*drop)/(3.61-.42*drop);
        float phase=drop*31.-a*17.3+sign(q.x)*2.6;
        float strip=across+.004*sin(phase+across*33.)+.003*cos(phase*1.43-across*52.);
        float foam=sin(strip*57.+1.1*cos(phase*.7+strip*19.))*.44
                 +sin(strip*153.+phase*.21+.6*sin(strip*27.+phase*.92))*.32
                 +sin(strip*321.+.49*cos(phase))*.18;
        float streaks=smoothstep(-.24,.811,foam+.157*sin(phase+strip*16.));
        float froth=(1.-smoothstep(.01,1.07,q.y+.79*lmState.x))*(.74+.22*cos(phase*.64+strip*59.));
        float highlight=.145+.233*streaks+.31*drop+.094*sin(strip*20.+2.1*drop);
        outgoingLight=mix(vec3(.013,.068,.086),vec3(.167,.474,.603),highlight);
        outgoingLight+=vec3(.62,.83,.91)*(streaks*streaks*.54+froth*.71);
        outgoingLight*=.81+.19*smoothstep(.0,.19,drop);
      `:`
        vec3 v=normalize(cameraPosition-q-vec3(24.,.189-.791*lmState.x,16.));
        vec2 splash=vec2(max(0.,abs(abs(q.x)-5.17)-1.065),q.z+9.351-.38*lmState.x);
        float rd=length(splash);
        float wave=.5+.5*cos(rd*16.7-a*4.37+f*.391);
        float froth=(.19+wave*.54+.177*f)*(1.-smoothstep(.17,1.746,rd));
        float ripples=pow(wave,5.)*exp(-rd*.594);
        vec2 hit=q.xz+(.39+.12*f)*v.xz/max(.14,v.y);
        vec2 d=vec2(abs(abs(hit.x)-9.5),abs(mod(hit.y,5.)-2.5));
        float glint=.049/(.048+abs(f));
        float lamp=.23/(.27+4.34*d.x*d.x+.416*d.y*d.y);
        outgoingLight=mix(vec3(.006,.042,.052),vec3(.056,.116,.183),pow(1.-abs(v.y),3.))+
          vec3(.024,.078,.094)*glint+lamp*vec3(1.4,.685,.157)+vec3(.317,.581,.649)*(max(froth,0.)+.322*ripples);
      `}
      #include <opaque_fragment>`);
  });
}

// A native wall is still responsible for picking and movement. The special
// leaves fit its exact width and height. Do not create a second door state.
export function landmarkDoor(id,length,height,open){
  const root=new Group(),shelf=id==="archive-book";
  const grate=id.startsWith("clock-")||id.startsWith("cistern-");
  const half=length/2,H=height/2;
  root.userData.landmarkGate={id,length,height,grate,travel:open?1:0};
  const palette=[0x513223,0xb58a46,0x873a2b,0x224368,0x64351b,0x25574e,0x524944,0xe4bc71];
  for(const s of [-1,1]){
    const leaf=new Group(),parts=palette.map(()=>[]);
    const box=(i,x,y,z,w,h,d,angle=0)=>parts[i].push(new BoxGeometry(w,h,d)
      .rotateZ(angle).translate(s*x,y,z));
    const rim=(x,y,z,r)=>parts[1].push(new TorusGeometry(r,.018,5,24).translate(s*x,y,z));
    box(1,half-.053,0,0,.098,height,.176);
    box(1,.042,0,0,.073,height,.158);
    if(grate){
      for(let i=1;i<6;i++){
        const x=half*i/6;
        box(6,x,0,0,.047,height-.046,.073);
        for(const j of [-1,1])box(7,x,j*height*.32,0,.076,.087,.171);
      }
      for(const j of [-1,1]){
        box(0,half/2,j*(H-.052),0,half,.103,.136);
        box(1,half/2,j*height*.32,0,half,.049,.128);
      }
      rim(half/2,0,.077,.203);
      box(1,half/2,0,.089,.235,.235,.043,Math.PI/4);
      box(3,half/2,0,.115,.13,.13,.041,Math.PI/4);
    }else{
      box(0,half/2,0,0,half-.061,height,.155);
      if(shelf){
        const pitch=(half-.124)/6;
        for(let j=0;j<7;j++){
          const y=j*height/7-H;
          box(1,half/2,y+.032,.113,half,.064,.312);
          for(let i=0;i<6;i++){
            const x=.062+(i+.5)*pitch,h=.298+.12*(.5+.5*Math.cos(j*13+i*7+s));
            box(2+((j*13+i*7+s+4)%4),x,y+.064+h/2,.144,pitch*.94,h,.19);
            for(const k of [.118,h+.003])box(7,x,y+k,.241,pitch*.91,.014,.013);
            box(1,x,y+.197,.241,pitch*.57,.046,.012);
          }
        }
      }else{
        for(let i=1;i<=3;i++)box(6,half*i/4,0,.082,.031,height,.031);
        for(const y of [-H+.166,0,H-.166])box(1,half/2,y,.091,half,.061,.066);
        for(const y of [-H*.518,H*.518]){
          box(1,half/2,y,.097,.484,.484,.051,Math.PI/4);
          box(5,half/2,y,.129,.424,.424,.033,Math.PI/4);
          rim(half/2,y,.154,.184);
          box(7,half/2,y,.158,.157,.157,.034,Math.PI/4);
        }
        rim(.192,-.084,.193,.098);
      }
    }
    for(const [i,pieces]of parts.entries())if(pieces.length){
      const metal=i===1||i===6||i===7;
      const m=new MeshStandardMaterial({color:palette[i],roughness:metal?.42:.71,metalness:metal?.46:.02});
      leaf.add(new Mesh(mergeGeometries(pieces),m));
      for(const g of pieces)g.dispose();
    }
    root.add(leaf);
  }
  moveLandmarkDoor(root,open,1);
  return root;
}

// This travel fraction only affects the leaves. The ray target, aperture,
// lock, movement and vision continue to come from the observed native wall.
export function moveLandmarkDoor(root,open,dt){
  const state=root.userData.landmarkGate;
  if(!state)return;
  const goal=Number(!!open),step=Math.max(0,dt)*1.36;
  const t=state.travel+=Math.max(-step,Math.min(step,goal-state.travel));
  const eased=t*t*(3-2*t);
  for(const [i,leaf] of root.children.entries()){
    if(state.grate){
      leaf.position.y=-eased*(state.height+.051);
      leaf.visible=t<.999;
    }else{
      const shift=Math.max(0,(eased-.189)/.811);
      leaf.position.x=(i?1:-1)*(state.length/2+.411)*shift;
      leaf.position.z=Math.min(1,eased/.189)*.489;
    }
  }
}

export function bindLandmark(board,source){
  const {site:id,w,d,h,people,levels}=source.userData;
  if(!Object.hasOwn(gateNames,id))throw Error("内景与地图不符");
  const r={id,w,d,h},light=landmarkUniforms(),bindings=new MaterialBindings();
  const pieces=source.children.slice(),regular=pieces.find(o=>o.userData.motion!=="water"&&o.userData.motion!=="fall").material;
  for(const mesh of pieces){
    mesh.raycast=noop;
    mesh.userData.sceneShadowCaster=false;
    mesh.userData.sceneShadowReceiver=false;
    const {motion}=mesh.userData;
    if(motion==="water"||motion==="fall"){
      mesh.material=mesh.material.clone();
      waterMaterial(bindings,mesh.material,light,motion==="fall");
    }
  }
  interiorFinish(bindings,regular,r,-1,light);
  const frame=new Group();frame.scale.setScalar(1/board.scale.x);
  frame.position.copy(board.position).multiplyScalar(-frame.scale.x);board.add(frame);
  const air=makeAir(r,light);
  if(air){air.position.set(w/2,0,d/2);frame.add(air);}
  const residents=people.map((p,i)=>({...p,room:id,x:p.x+w/2,y:p.y+.021,z:p.z+d/2,phase:(.13+.389*i)%1,
    light:id==="archive"?[-p.x,6.12-p.y,-p.z,-.87]:id==="cistern"?[-p.x*.39,.8,2.13,-.68]:
      id==="clock"?[-p.x,3.61,-p.z,.88]:[-2,.42,1.87,.86]}));
  let last,amount=0,gearTime=0,ceiling=Infinity;
  const exposed=(_eye,_x,y)=>y<ceiling;
  const site={id,w,d,frame,residents,levels,show,exposed,air};
  function show(eye,target,quality,seconds,{open=()=>false,calm=false,active=true,cut=null,flat=false}={}){
    const x=eye.x-w/2,z=eye.z-d/2,top=flat||eye.y>=h-.81||eye.y-target.y>Math.min(w,d)*.592||cut!==null;
    const near=Math.abs(x)<w*.55&&Math.abs(z)<d*.55;
    const focus=cut!==null?cut:target.y+.057;
    const ground=levels.filter(([,y])=>y<=focus+.016).at(-1)?.[1]??0;
    ceiling=top?ground+2.2:Infinity;
    const dt=last===undefined?0:Math.min(.25,Math.max(0,seconds-last));
    // Unknown means outside this client's current vision. A visible open
    // spillway is sufficient unless another visible gate is still shut.
    let triggered=false;
    if(active)for(const key of gateNames[id]){
      const state=open(key);
      if(state===false){triggered=false;break;}
      if(state===true)triggered=true;
    }
    if(last===undefined||!active)amount=Number(triggered);
    else amount+=Math.min(1,dt*2.136)*(Number(triggered)-amount);
    if(Math.abs(amount-Number(triggered))<.001)amount=Number(triggered);
    if(last===undefined)gearTime=seconds%300;
    if(!calm)gearTime+=dt*(id==="clock"||id==="archive"?1.-amount:1);
    last=seconds;
    light.lmTime.value=seconds%4096;
    light.lmState.value.set(amount,0,gearTime*.07,0);
    light.lmCalm.value=calm||quality==="economy"?1:0;
    for(const obj of pieces){
      const {overhead,side,radial,floor,motion,angle,speed,backdrop}=obj.userData;
      obj.visible=!(overhead&&top)&&!(backdrop&&(top||!near));
      if(top&&floor!=null&&levels[floor][1]>ground+.1)obj.visible=false;
      if(obj.visible&&(top||!near)&&side){
        const u=side==="E"?x:side==="W"?-x:side==="N"?-z:z;
        obj.visible=u<=(side==="E"||side==="W"?w:d)*.44;
      }
      if((top||!near)&&radial!=null&&(x*Math.sin(radial)+z*Math.cos(radial))>w*.367)obj.visible=false;
      if(flat&&(radial!=null||overhead||backdrop))obj.visible=false;
      if(!obj.visible)continue;
      if(motion==="orbit"||motion==="gear"){
        // Align the orbital planes, so even rings with rotational symmetry
        // visibly converge. Keep the spin phase continuous when braking.
        const orbit=motion==="orbit";
        obj.rotation.set(orbit?angle*(1-amount)+.41*amount:angle,0,orbit?angle*.7*(1-amount):0,"ZXY");
        obj.rotateY(gearTime*speed);
      }
      if(motion==="pendulum")obj.rotation.z=.316*Math.sin(gearTime*1.14);
      if(motion==="turn")obj.rotation.y=amount*1.89;
      if(motion==="water")obj.position.y=(.189-.791*amount)*1.524;
    }
    if(air)air.visible=active&&!top&&quality!=="economy";
    return id;
  }
  return site;
}
