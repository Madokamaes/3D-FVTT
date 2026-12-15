import * as T from 'three';

// Group by home and bound the full walk. Sample time directly so returning
// to a street or opening a second client needs no path replay.
const cell=24, viewMultiplier=5, bodyCenter=1.08, bodyRadius=1.53;
const levels={
  high:{limit:64,near:15,focusHeight:68,fps:30},
  balanced:{limit:40,near:11,focusHeight:51,fps:24},
  economy:{limit:22,near:7,focusHeight:35,fps:16}
};
const tau=Math.PI*2, clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>clamp(x)**2*(3-2*clamp(x));
const noop=()=>{};
function evaluate(p,time){
  const {phase,job}=p, clock=time+phase*91;
  let x=p.x,y=p.y,z=p.z,yaw=p.yaw;
  const rest=(clock/(3.1+phase*1.8))%1;
  let action='idle',u=rest,blend=1;
  if(p.dx!==undefined){
    const {duration,wait}=p, leg=duration+wait;
    const t=clock%(leg*2),back=t>=leg,k=t%leg;
    // Ramp speed over the first and last fraction of each leg. Travel and
    // stride use the same distance so feet slow down with the body.
    const ramp=.21,rem=Math.max(0,duration-k);
    const d=k<ramp?k*k/(2*ramp*(duration-ramp)):rem<ramp?1-rem*rem/(2*ramp*(duration-ramp)):(k-ramp*.5)/(duration-ramp);
    const v=back?1-d:d;
    x+=p.dx*v; z+=p.dz*v;
    if(p.levels){
      const a=(p.levels.length-1)*v,i=Math.min(Math.floor(a),p.levels.length-2);
      y=p.levels[i]+(a-i)*(p.levels[i+1]-p.levels[i]);
    }
    // Face the way back during the final half second of each stop.
    yaw+=(back?Math.PI:0)+Math.PI*smooth((k-leg+.66)/.66);
    if(k<duration){
      action='walk'; u=d*p.steps%1;blend=smooth(Math.min(k,rem)/ramp);
    }else{
      yaw+=.44*Math.sin((k-duration)/wait*tau);
      if(job==='local'&&phase>.64&&k<duration+2.1){action='greet';u=(k-duration)/2.1;}
    }
  }else{
    const chat=job==='chat'||job==='listen';
    // Both halves of each conversation have the same phase. The listener
    // nods while the other person speaks. No dialogue, audio or world hooks.
    const beat=(clock+(job==='listen'?5:0))%10;
    if(chat){
      if(beat<4.35){action='talk';u=beat/2.175%1;}
      else if(beat>7&&beat<8.44){action='bow';u=(beat-7)/1.44;}
      yaw+=.096*Math.sin(clock*1.3);
    }else if(job==='craft'||job==='trade'){
      const t=clock%12;
      if(t<6){action='work';u=t/3%1;blend=smooth(Math.min(t,6-t)/.38);}
      else if(job==='trade'&&t>7&&t<9.35){action='greet';u=(t-7)/2.35;}
      yaw+=.23*Math.sin(clock*.74);
    }else if(job==='sentry'||job==='attend'){
      yaw+=.46*Math.sin(clock*.53);
      if(job==='attend'&&beat<2.1){action='bow';u=beat/2.1;}
    }else if(job==='host'){
      const t=clock%13;
      if(t<3.4){action='talk';u=t/3.4;}
      else if(t>8&&t<10){action='bow';u=(t-8)/2;}
      yaw+=.16*Math.sin(clock*.47);
    }
  }
  if(action==='greet')blend=smooth(Math.min(u,1-u)*9);
  p.position.set(x,y,z);p.angle=yaw;p.action=action;p.u=u;p.blend=blend;p.rest=rest;
}

// These cues are display-only and deterministic. Sample directly so a
// culled walker never needs a mixer, an animation queue or a catch-up tick.
export function blinkAt(seconds,phase){
  const t=(seconds+phase*12.3)%(9.4+phase*2.6);
  const dt=t<3?t-.94:t<6?t-3.45-phase:t-7.74+phase*.46;
  return smooth(dt/.091)*smooth((.253-dt)/.132);
}
export function speechAt(u){
  const t=tau*u;
  return smooth(Math.min(u,1-u)*12)*smooth(.412+.33*Math.sin(t*6)+.19*Math.sin(t*9+.6)+.14*Math.sin(t*4));
}

function skinMaterial(mat,poses,columns,expressive){
  mat.name='Citizens / shared costume';
  const woven=!!mat.normalMap;
  if(woven){mat.map.anisotropy=4;mat.normalMap.anisotropy=2;}
  mat.customProgramCacheKey=()=>expressive?'city-residents/4':woven?'city-residents/3':'city-residents/1';
  mat.addEventListener('dispose',()=>poses.dispose());
  mat.onBeforeCompile=shader=>{
    shader.uniforms.cityJoints={value:poses};
    const cues=expressive?'attribute vec4 _motion; attribute vec4 expression;':'';
    shader.vertexShader=`
      ${cues}
      uniform highp sampler2D cityJoints;
      attribute vec4 _skin;
      attribute vec4 activity;
      attribute vec4 roomKey;
      varying vec4 citizenLight;
      varying float clasp;
      varying float finishKind;
      mat3x4 poseRows(int frame, int joint){
        ivec2 at=ivec2((frame % ${columns}) * 45 + 3*joint, frame / ${columns});
        return mat3x4(texelFetch(cityJoints,at,0),texelFetch(cityJoints,at+ivec2(1,0),0),texelFetch(cityJoints,at+ivec2(2,0),0));
      }
      mat3x4 limb(int joint){
        return poseRows(int(activity.x),joint)*(1.-activity.z)+poseRows(int(activity.y),joint)*activity.z;
      }
    `+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
        mat3x4 joints=limb(int(_skin.x));
        if(_skin.z<254.5){
          float share=_skin.z/255.;
          joints=joints*share+limb(int(_skin.y))*(1.-share);
        }
        vec3 objectNormal=normalize(vec4(normal,0.)*joints);
        citizenLight=roomKey;
        finishKind=_skin.w;
        clasp=step(200.,_skin.w);
        // Authored fabric bit excludes faces, hands, hair and metal.
        float fabric=step(100.,_skin.w)-clasp;
        vColor.rgb *= mix(vec3(1.),vec3(1.+activity.w,1.,1.-activity.w),fabric);
      `)
      .replace('#include <begin_vertex>',expressive?`
        vec4 delta=(_motion-128.)*.0001;
        vec3 localPoint=position;
        localPoint.yz+=expression.x*delta.xy+expression.y*delta.zw;
        vec3 transformed=vec4(localPoint,1.)*joints;
        #ifdef USE_MAP
          if(_skin.w==88.)vMapUv+=expression.zw;
        #endif`:'vec3 transformed=vec4(position,1.)*joints;');
    shader.fragmentShader='varying vec4 citizenLight;\nvarying float finishKind;\nvarying float clasp;\n'+shader.fragmentShader
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor = .49 * clasp;')
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor -= .29 * clasp;')
      .replace('#include <opaque_fragment>','outgoingLight+=diffuseColor.rgb*vec3(.12,.096,.081);\n#include <opaque_fragment>');
    if(woven)shader.fragmentShader=shader.fragmentShader
      .replace('roughnessFactor -= .29 * clasp;',`
        float silk=step(140.,finishKind)*(1.-clasp);
        float cheek=step(54.,finishKind)*(1.-step(80.,finishKind));
        float eye=step(80.,finishKind)*(1.-step(95.,finishKind));
        float fibre=step(27.,finishKind)*(1.-step(54.,finishKind));
        float braid=step(170.,finishKind)*(1.-clasp);
        float bright=smoothstep(.14,.6,dot(diffuseColor.rgb,vec3(.46,.44,.1)));
        roughnessFactor=clamp(.81-.29*silk-.19*fibre-.17*cheek-.52*eye-.44*clasp-.10*braid*bright,.26,.88);`)
      .replace('metalnessFactor = .49 * clasp;',`
        metalnessFactor=.53*clasp+.19*step(170.,finishKind)*(1.-clasp)*smoothstep(.1,.44,diffuseColor.r);`)
      .replace('outgoingLight+=diffuseColor.rgb*vec3(.12,.096,.081);',`
        float rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
        outgoingLight+=diffuseColor.rgb*(vec3(.097,.078,.069)+vec3(.13,.057,.04)*cheek
                                  +rim*(.14*silk+.09*cheek+.18*fibre));
        if(abs(citizenLight.w)>.001){
          vec3 k=mat3(viewMatrix)*normalize(citizenLight.xyz);
          vec3 b=mat3(viewMatrix)*normalize(vec3(-1.,.81,.39));
          vec3 hue=citizenLight.w<0.?vec3(.46,.74,1.):vec3(1.12,.614,.243);
          float lambert=smoothstep(-.38,.95,dot(normal,k));
          float sky=smoothstep(-.13,.94,dot(normal,b));
          vec3 reflection=reflect(-normalize(vViewPosition),normal);
          float glint=pow(max(0.,dot(k,reflection)),11.)*(clasp*.57+silk*.117);
          vec3 lit=hue*(.19+.83*lambert)*abs(citizenLight.w)+vec3(.194,.296,.42)*sky;
          outgoingLight=outgoingLight*.285+diffuseColor.rgb*(vec3(.15,.122,.125)+lit)+glint*hue;
          outgoingLight+=diffuseColor.rgb*cheek*vec3(.161,.128,.115);
        }`);
  };
}

function contacts(limit){
  const g=new T.PlaneGeometry(1,1);
  g.rotateX(-Math.PI/2);
  const mat=new T.MeshBasicMaterial({color:0x211614,transparent:true,opacity:.54,depthWrite:false});
  mat.onBeforeCompile=s=>{
    s.vertexShader='varying vec2 footprint;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfootprint=uv-.5;');
    s.fragmentShader='varying vec2 footprint;\n'+s.fragmentShader.replace('#include <opaque_fragment>',
      'diffuseColor.a*=pow(max(0.,1.-dot(footprint,footprint)*4.),2.);\n#include <opaque_fragment>');
  };
  return new T.InstancedMesh(g,mat,limit);
}

// Coarse draw culling only, independent of the native visibility check.
// The atlas contains the inset cores of permanently closed city buildings.
// Test above head height, skipping the immediate camera and subject areas.
function behindHouse(heights,eye,at){
  const dx=at.x-eye.x,dz=at.z-eye.z;
  const n=Math.ceil(Math.max(Math.abs(dx),Math.abs(dz)));
  if(n<9)return false;
  const dy=at.y+2.68-eye.y;
  const start=eye.y>32 && dy<0?Math.max(5,Math.floor(n*(eye.y-32)/-dy)):5;
  for(let i=start;i<n-1;i+=2){
    const t=i/n,x=Math.floor(eye.x+dx*t),z=Math.floor(eye.z+dz*t);
    if(x>=0 && x<400 && heights[x+z*400]>Math.max(0,(eye.y+dy*t)*8))return true;
  }
  return false;
}

export async function createResidents(gltf){
  const {residents,poses,cols,samples,actions,solids}=gltf.scene.userData;
  const [raw,mask]=await Promise.all([poses,solids].map(id=>gltf.parser.getDependency('bufferView',id)));
  const heights=new Uint8Array(mask);
  const width=cols*45;
  const atlas=new T.DataTexture(new Uint16Array(raw),width,raw.byteLength/(width*8),T.RGBAFormat,T.HalfFloatType);
  atlas.needsUpdate=true;
  const offsets=Object.fromEntries(actions.map((key,k)=>[key,k*samples]));
  const group=new T.Group(),types=new Map(),cells=new Map(),limit=levels.high.limit;
  group.name='Street life';
  const matrix=new T.Matrix4(),view=new T.Matrix4(),clip=new T.Frustum(),sphere=new T.Sphere();
  const contact=contacts(limit);
  const register=mesh=>{
    mesh.count=0;mesh.frustumCulled=false;mesh.visible=false;mesh.raycast=noop;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.userData.sceneShadowCaster=false;
    mesh.userData.sceneShadowReceiver=false;
    group.add(mesh);
  };
  register(contact);
  const shared=gltf.scene.children[0].material;
  const expressive=!!gltf.scene.children[0].geometry.getAttribute('_motion');
  skinMaterial(shared,atlas,cols,expressive);
  for(const {geometry,userData:data} of gltf.scene.children){
    const mesh=new T.InstancedMesh(geometry,shared,limit);
    const activity=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute('activity',activity);
    const light=shared.normalMap && new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage);
    if(light)geometry.setAttribute('roomKey',light);
    const expression=expressive && new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage);
    if(expression)geometry.setAttribute('expression',expression);
    register(mesh);
    mesh.name='Citizen '+data.look;
    const start=Math.floor(data.slot/cols)*actions.length*samples;
    types.set(data.look,{...data,start,lane:data.slot%cols,mesh,activity,light,expression});
  }
  const endpoint=new T.Vector3();
  for(const p of residents){
    const key=Math.floor(p.x/cell)+32*Math.floor(p.z/cell);
    if(!cells.has(key))cells.set(key,{bounds:new T.Box3(),people:[]});
    const {bounds,people}=cells.get(key);
    people.push(p);
    // Include the entire route and its terrain samples before culling a block.
    bounds.expandByPoint(endpoint.set(p.x,p.y+bodyCenter,p.z));
    p.type=types.get(p.id);p.position=new T.Vector3();
    p.dye=p.type.host?0:((p.phase+.37*p.x+.71*p.z)%1-.5)*.6;
    p.glance=Math.abs(p.phase*1.78+p.x*.31+p.z*.42)%1;
    if(p.dx!==undefined){
      bounds.expandByPoint(endpoint.set(p.x+p.dx,p.y+bodyCenter,p.z+p.dz));
      if(p.levels)for(const y of p.levels)bounds.expandByPoint(endpoint.setY(y+bodyCenter));
      const length=Math.hypot(p.dx,p.dz);
      p.steps=Math.max(2,Math.round(length/p.type.stride));
      p.duration=length/((p.job==='errand'?1.11:p.job==='watch'?.85:.63)+.2*p.phase);
      p.wait=p.job==='watch'?1.75+p.phase*2:2.93+p.phase*4.6;
    }
  }
  const blocks=[...cells.values()];
  for(const {bounds} of blocks)bounds.expandByScalar(bodyRadius);
  let last=-Infinity,previousSight,previousLevel,previousRoom;
  const center=new T.Vector3();
  const nearby=[],drawn=[],scale=new T.Vector3(),prior=new T.Vector3(Infinity,0,0);
  const order=(a,b)=>a.priority-b.priority;
  group.visible=false;
  // The caller supplies a bounded, native sight query. No private tokens,
  // raw documents, per-frame socket broadcasts or simulated game time.
  function update(seconds,camera,quality,{allowed,seen,occupants,room,sightKey,exposed,target}){
    if(!allowed){group.visible=false;last=-Infinity;return 0;}
    const level=levels[quality]??levels.balanced, eye=camera.position;
    // Keep the original transition to the board focus when zooming out.
    // Only the search radius grows. Detail still depends on eye distance.
    const lift=smooth(((eye.y-target.y)/level.focusHeight-.64)/.41);
    center.lerpVectors(eye,target,lift);
    if(seconds>=last && seconds-last<1/level.fps && previousSight===sightKey &&
       previousLevel===level && previousRoom===room && prior.distanceToSquared(center)<.75)return contact.count;
    previousSight=sightKey;previousLevel=level;previousRoom=room;
    prior.copy(center);last=seconds;
    clip.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    nearby.length=0;
    const range=level.focusHeight*viewMultiplier;
    for(const {bounds,people} of blocks){
      if(!clip.intersectsBox(bounds) || bounds.distanceToPoint(center)>range)continue;
      for(const p of people){
        if(p.room&&p.room!==room&&(p.x-eye.x)**2+(p.z-eye.z)**2>(28*viewMultiplier)**2)continue;
        if(exposed && p.dx===undefined && !exposed(eye,p.x,p.y,p.z,p.room))continue;
        evaluate(p,seconds);
        if(exposed && p.dx!==undefined && !exposed(eye,p.position.x,p.position.y,p.position.z,p.room))continue;
        const d=p.position.distanceToSquared(center);
        if(d>range*range)continue;
        sphere.center.copy(p.position);sphere.center.y+=bodyCenter;sphere.radius=bodyRadius;
        if(!clip.intersectsSphere(sphere))continue;
        p.d=lift?p.position.distanceToSquared(eye):d;
        p.priority=p.room===room&&room?d*.25:d;
        nearby.push(p);
      }
    }
    nearby.sort(order);
    for(const type of drawn){type.mesh.visible=false;type.mesh.count=0;}
    drawn.length=0;contact.count=0;
    let checked=0;
    for(const p of nearby){
      if(contact.count>=level.limit)break;
      const at=p.position;
      if(!p.room && behindHouse(heights,eye,at))continue;
      // Visible native actors always have priority on a host's mark.
      let occupied=false,guest,closest=25;
      for(const t of occupants){
        const a=t.position;
        if(Math.abs(a.y-at.y)>=1.85)continue;
        const d=(a.x-at.x)**2+(a.z-at.z)**2;
        if(d<Math.max(.73,.52*(t.width??1))**2){occupied=true;break;}
        if(t.controlled && p.room && d<closest){guest=a;closest=d;}
      }
      if(occupied)continue;
      if(guest && (p.job==='trade'||p.job==='host')){
        const yaw=Math.atan2(guest.x-at.x,guest.z-at.z)-p.angle;
        const turn=Math.atan2(Math.sin(yaw),Math.cos(yaw));
        p.angle+=Math.max(-1.18,Math.min(1.18,turn))*smooth((25-closest)/18);
      }
      if(seen){
        if(++checked>level.limit*2)break;
        if(!seen(at.x,at.y,at.z))continue;
      }
      const type=p.type;
      if(!type.mesh.count){drawn.push(type);type.d=p.d;}
      type.d=Math.min(type.d,p.d);
      const index=type.mesh.count++;
      if(type.light){
        if(p.light)type.light.setXYZW(index,...p.light);
        else type.light.setXYZW(index,0,0,0,0);
      }
      const size=type.scale, floor=at.y+(p.room?.078:.041);
      matrix.makeRotationY(p.angle).scale(scale.setScalar(size));
      type.mesh.setMatrixAt(index,matrix.setPosition(at.x,floor-type.bottom*size,at.z));
      const r=p.u*samples, f=Math.floor(r), start=type.start+offsets[p.action];
      // At an action boundary use the existing two palette reads to blend
      // toward the idle pose. No additional texture reads in the shader.
      const fading=p.blend<1;
      const a=fading?type.start+Math.round(p.rest*samples)%samples:start+f;
      const b=start+(fading?Math.round(r):f+1)%samples;
      type.activity.setXYZW(index,a*cols+type.lane,b*cols+type.lane,fading?p.blend:r-f,p.dye);
      if(type.expression && !type.host && p.d<level.near**2){
        const t=seconds+p.glance*25;
        // Both eyes shift together by at most a millimetre in the iris
        // tile. Keep their focus level while walking or talking.
        const x=Math.tanh(5*Math.sin(t*.94)+2*Math.sin(t*1.73));
        type.expression.setXYZW(index,blinkAt(seconds,p.glance),p.action==='talk'?speechAt(p.u):0,
          x*(p.action==='idle'?.00197:.00083),.00061*Math.sin(t*1.26));
      }else if(type.expression)type.expression.setXYZW(index,0,0,0,0);
      matrix.makeScale(1.33,1,1.01).setPosition(at.x,floor+.017,at.z);
      contact.setMatrixAt(contact.count++,matrix);
    }
    for(const type of drawn){
      const {mesh,activity,near,medium=0,far}=type;
      const detail=type.d<level.near**2 || (type.host && (!medium || type.d<26**2));
      const mid=medium && type.d<(level.near*2.9)**2;
      mesh.geometry.setDrawRange(detail?0:mid?near:near+medium,detail?near:mid?medium:far);
      mesh.visible=true;mesh.instanceMatrix.needsUpdate=true;activity.needsUpdate=true;
      if(type.light)type.light.needsUpdate=true;
      if(type.expression)type.expression.needsUpdate=true;
    }
    contact.visible=contact.count>0;contact.instanceMatrix.needsUpdate=true;
    group.visible=contact.visible;
    return contact.count;
  }
  return {group,update};
}
