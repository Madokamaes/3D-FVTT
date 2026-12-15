export const skyHash = `float hash(float p){p=fract(p*0.1031);p*=p+33.33;p*=p+p;return fract(p);}`;

export const cloudLayers = `
// Analytic derivatives make cloud edge/underside lighting one field
// evaluation, rather than extra finite-difference samples or raymarches.
vec3 cloudNoise(vec2 p){
  vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f),du=6.0*f*(1.0-f);
  float q=dot(i,vec2(1.0,157.0));
  float a=hash(q),b=hash(q+1.0),c=hash(q+157.0),d=hash(q+158.0);
  return vec3(mix(mix(a,b,u.x),mix(c,d,u.x),u.y),
    mix(b-a,d-c,u.y)*du.x,mix(c-a,d-b,u.x)*du.y);
}
vec3 cloudField(vec2 p,vec2 morph){
  vec3 n=cloudNoise(p),v=cloudNoise(p*2.02+vec2(17.0,9.0)+morph);
  vec3 field=n*.54+v*vec3(.27,.5454,.5454);
  if(cloudDetail>0.5){
    v=cloudNoise(p*4.07-vec2(5.0,13.0)-morph*.8);
    field+=v*vec3(.13,.5291,.5291);
    v=cloudNoise(p*8.13+vec2(23.0,31.0)+morph*1.3);
    field+=v*vec3(.06,.4878,.4878);
  }else{field/=.81;}
  if(cloudDetail>1.5){
    v=cloudNoise(p*16.31+vec2(29.0,11.0)-morph*1.7);
    field=field*.975+v*vec3(.025,.40775,.40775);
  }
  return field;
}
// Bounded projected sheet used by the economy and non-volumetric paths.
vec4 cloudLayer(vec3 ray,float scale,vec2 offset,float threshold,float strength){
  vec2 p=ray.xz/(max(ray.y,0.0)+.28)*scale+cloudMotion.xy+offset;
  // Slow differing octave offsets deform edges independently of wind.
  vec2 morph=cloudMotion.zw;
  vec3 field=cloudField(p,morph);
  float mass=field.x,clearDay=(1.0-night)*(1.0-overcast);
  float softness=mix(.115-.02*clearDay,.17,overcast);
  float density=smoothstep(threshold-softness,threshold+softness,mass);
  float coverage=density*strength*smoothstep(.015,.15,ray.y);
  vec2 lightAxis=normalize(sunDirection.xz+vec2(.0001));
  float slope=dot(field.yz,lightAxis);
  float roundness=clamp(.51+slope*.38+(mass-threshold)*1.15,0.0,1.0);
  float interior=smoothstep(threshold+.06,threshold+.27,mass);
  vec3 lit=mix(cloudShade,cloudLight,smoothstep(.05,.95,roundness));
  lit=mix(lit,cloudShade,interior*.30);
  float sunFacing=pow(max(0.0,dot(ray,sunDirection)),10.0);
  float rim=(1.0-smoothstep(.25,.70,density))*density*2.5;
  lit+=mix(vec3(.55,.34,.15),vec3(.24,.32,.48),night)*sunFacing*rim*(1.0-overcast*.72);
  if (harbourLight > .5 && night > 0.0) {
    float edge = smoothstep(.035,.35,density)*(1.0-smoothstep(.38,.92,density));
    float folds = clamp(.48 + slope*.52 - interior*.35, 0.0, 1.0);
    vec3 moonlit = mix(cloudShade*.72, cloudLight*.82, folds);
    moonlit += vec3(.23,.29,.38)*edge*(.12+sunFacing)*(.38+.62*roundness)*(1.0-overcast*.72);
    lit = mix(lit,moonlit,night);
    coverage *= mix(1.0,mix(.76,1.0,smoothstep(.25,.8,density)),night);
  }
  lit += vec3(.31,.093,.027)*dusk*(.36+.64*sunFacing)*(1.0-roundness*.65);
  // Horizon extinction keeps high-frequency detail out of the skyline.
  lit=mix(horizonColor,lit,smoothstep(.025,.35,ray.y));
  return vec4(lit,clamp(coverage,0.0,1.0));
}
`;

// Shared verbatim by sky and receivers. Positions enter in Three world units
// (board cells); the tangent sphere has its north pole at world (0,0,0).
const cloudCoverage = `
#ifndef FVTT_CLOUD_COVERAGE
#define FVTT_CLOUD_COVERAGE
uniform float cityClouds;
const float fvttCloudScale = 1.0/256.0;
const float fvttCloudRadius = 32.0;
const float fvttCloudBase = 1.35;
const float fvttCloudTop = 2.10;
#ifndef FVTT_CLOUD_FINE
#define FVTT_CLOUD_FINE true
#endif
vec3 fvttCloudOrigin(vec3 worldPos){
  return worldPos*fvttCloudScale + vec3(0.0,fvttCloudRadius,0.0);
}
// Far intersection of an upward ray from below (or within) a shell.
float fvttShellExit(vec3 origin,vec3 ray,float height){
  float b=dot(origin,ray), r=fvttCloudRadius+height;
  return max(0.0,sqrt(max(0.0,b*b+r*r-dot(origin,origin)))-b);
}
vec4 fvttCloudHash4(vec4 p){
  p=fract(p*.1031); p*=p+33.33; return fract(2.0*p*p);
}
float fvttWeatherNoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  vec4 h=fvttCloudHash4(dot(i,vec2(1,157))+vec4(0,1,157,158));
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
}
float fvttCloudCover(vec2 xz,vec4 motion,float cover,float darkness,float storm){
  vec2 p=xz*1.12+motion.xy+vec2(9,23);
  // Longer coastal fronts over the strait. This coordinate transform is
  // shared by the sky, cloud shadows, and the rough reflection on the sea.
  if(cityClouds>.5)p=vec2(.78*p.x+.18*p.y,-.33*p.x+1.04*p.y)+vec2(-2.29,3.92);
  float w0=fvttWeatherNoise(p);
  float w1=fvttWeatherNoise(2.11*p+motion.zw+7.1);
  float weather=.58*w0+.29*w1;
  if(FVTT_CLOUD_FINE) weather+=.13*fvttWeatherNoise(4.37*p-motion.zw*.7+19.3);
  else weather/=.87;
  float threshold=mix(.56+.04*darkness,.25-.11*storm,cover);
  if(cityClouds>.5){
    float front=fvttWeatherNoise(.49*p+vec2(-3.5,7.1)+motion.zw*.2);
    weather=.77*weather+.23*front;
    threshold-=.048-.014*darkness-.06*cover;
  }
  return smoothstep(threshold-.07,threshold+.16,weather);
}
#endif
`;

export const cloudShadowField = `${cloudCoverage}
float fvttSampleCloudShadow(vec3 worldPos,vec3 sunDir,vec4 cloudMotion,float overcast,float night,float storminess){
  vec3 origin=fvttCloudOrigin(worldPos);
  if(sunDir.y<=0.0 || length(origin)>=fvttCloudRadius+fvttCloudBase)return 0.0;
  vec3 ray=normalize(sunDir);
  vec2 foot=origin.xz+ray.xz*fvttShellExit(origin,ray,fvttCloudBase);
  float mass=fvttCloudCover(foot,cloudMotion,overcast,night,storminess);
  return mass*smoothstep(.0,.16,ray.y)*(.75-.54*overcast)*(1.0-.91*night)*(1.0-.65*storminess);
}
`;

export const volumeField = `${cloudCoverage}
float cloudValue3(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  vec4 q=dot(i,vec3(1,157,59))+vec4(0,1,157,158);
  vec4 h=mix(fvttCloudHash4(q),fvttCloudHash4(q+59.0),f.z);
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
}
// Rotate between noise octaves so the cloud surface has no common lattice axis.
const mat3 cloudTurn=mat3(.36,.48,-.8, -.8,.6,0.0, .48,.64,.6);
float cloudDensity(vec3 p,bool erode){
  float h=(length(p)-fvttCloudRadius-fvttCloudBase)/(fvttCloudTop-fvttCloudBase);
  if(h<=0.0 || h>=1.0)return 0.0;
  vec3 uv=vec3(p.x+cloudMotion.x/1.12,h*.75,p.z+cloudMotion.y/1.12);
  vec3 body=cloudTurn*uv*2.8+vec3(cloudMotion.z,6.2,cloudMotion.w);
  float billow=cloudValue3(body);
  vec2 curl=vec2(billow,cloudValue3(body+vec3(5.3,1.8,9.2)))-.5;
  float cover=fvttCloudCover(p.xz+curl*(.15+.48*h),cloudMotion,overcast,night,storminess);
  if(cover<=.01)return 0.0;
  vec3 lobe=cloudTurn*body*2.41+vec3(13.4,-5.2,7.1)+billow*.85;
  float folds=cloudValue3(lobe);
  float cap=.20+.44*cover+.29*billow+.16*folds;
  float base=.04+.18*(1.0-billow)+.10*(1.0-folds);
  if(cityClouds>.5){
    // A common condensation level under related lobes keeps the lower
    // boundary nearly flat, with sheared tops and heavier storm bases.
    base=.102+.065*(1.-billow)+.056*(1.-folds)-.073*storminess;
    cap=.18+.51*cover+.205*billow+.102*folds+.09*storminess;
  }
  float heightProfile=smoothstep(base-.07,base+.075,h)*(1.0-smoothstep(cap-.18,cap+.03,h));
  float mass=cover*.39+billow*.63+folds*.54+heightProfile*.32-1.02;
  if(cityClouds>.5)mass+=.13*(cover-.4)+.053*(1.-h)-.091*h+.04*storminess;
  if(erode && mass>-.235 && mass<.72){
    vec3 detail=cloudTurn*lobe*2.32+vec3(4.1,9.7,2.6);
    float fine=(cloudValue3(detail)-.5)*.34;
    fine+=(cloudValue3(cloudTurn*detail*2.13+11.7)-.5)*.13;
    mass+=fine*(1.0-smoothstep(.35,.72,mass))*(1.+.34*cityClouds);
  }
  return max(0.0,mass)*heightProfile*smoothstep(.01,.24,cover)*8.5;
}
float cloudPhase(float mu,float g){
  float denom=1.0+g*g-2.0*g*mu;
  return (1.0-g*g)/(4.0*3.14159265*denom*sqrt(denom));
}
vec4 cirrusCloudLayer(vec3 origin,vec3 ray){
  vec2 p=(origin.xz+ray.xz*fvttShellExit(origin,ray,4.3))*.64+cloudMotion.xy*.26;
  vec2 drift=vec2(fvttWeatherNoise(p*.77),fvttWeatherNoise(p*.69+17.3))-.5;
  vec2 plumeUv=mat2(.8,.6,-.6,.8)*(p+.55*drift);
  float plume=smoothstep(.46,.78,fvttWeatherNoise(plumeUv*.83+21.0));
  float wisps=.64*fvttWeatherNoise(plumeUv*vec2(1.7,2.9))
    +.36*fvttWeatherNoise(mat2(.6,-.8,.8,.6)*plumeUv*5.3+cloudMotion.zw*.23);
  float alpha=plume*smoothstep(.34,.80,wisps)*smoothstep(.06,.32,ray.y);
  vec3 tint=mix(cloudLight,vec3(1.0,.56,.26),dusk*.78);
  float veilWeight=alpha*.085*(1.0-.82*overcast);
  if(cityClouds>.5){
    // Feathered mare’s tails above the main deck. Wind shear displaces
    // their narrow tips faster than the broad, translucent veil.
    vec2 strand=plumeUv*vec2(1.19,2.1);
    strand.y+=1.14*drift.x+sin(plumeUv.x*1.26+plumeUv.y*.53)*.51;
    float fray=fvttWeatherNoise(plumeUv*8.6+drift*3.46);
    strand.y+=.165*fray+.052*fvttWeatherNoise(plumeUv*19.7);
    float fibres=.49*fvttWeatherNoise(strand*vec2(1.27,4.2))+
      .32*fvttWeatherNoise(strand*vec2(2.74,9.2)-cloudMotion.zw*.55)+
      .19*fvttWeatherNoise(strand*vec2(5.1,17.2)+cloudMotion.zw*.72);
    float veil=smoothstep(.33,.81,wisps*.48+plume*.36+.22*fray)*smoothstep(.04,.35,ray.y);
    float rim=pow(max(0.,dot(ray,sunDirection)),7.);
    tint=mix(tint,vec3(.95,.42,.18),.36*dusk);
    tint+=vec3(.34,.22,.11)*rim*(1.-night);
    alpha=.076*alpha+(.028+.13*smoothstep(.22,.79,fibres))*veil*(.71+.42*fray);
    veilWeight=alpha*(1.-.78*overcast)*(1.-.72*night);
  }
  return vec4(tint,veilWeight);
}
vec4 cumulusLayer(vec3 origin,vec3 ray,bool reflection){
  float entry=fvttShellExit(origin,ray,fvttCloudBase);
  float exitDist=fvttShellExit(origin,ray,fvttCloudTop);
  float endDist=min(exitDist,entry+4.0);
  if(endDist<=entry)return vec4(0);
  // Shell-relative steps project the same weather features at successive heights.
  // Anchor the intervals in ray distance and integrate partial end cells at their midpoints.
  float viewStride=cloudDetail>1.5?.045:.069;
  float boundary=floor(entry/viewStride)*viewStride;
  const int lightSteps=2;
  float mu=clamp(dot(ray,sunDirection),-1.0,1.0);
  float phase=clamp((.74*cloudPhase(mu,.66)+.26*cloudPhase(mu,-.25))*4.0,.18,2.6);
  vec3 direct=mix(mix(vec3(1.16,1.05,.90),vec3(1.28,.40,.13),dusk),vec3(.40,.54,.84),night);
  direct*=mix(1.0,.24,night)*(1.0-.70*overcast);
  vec3 lowerSky=cloudShade*mix(vec3(.76,.84,1.04),vec3(.89,.58,.67),dusk);
  vec3 upperSky=mix(cloudLight*1.12,vec3(1.18,.54,.26),dusk*.75);
  float forwardLobe=pow(max(0.0,mu),16.0);
  float lowSun=1.0-smoothstep(.08,.55,sunDirection.y);
  float flash=lightningFlash*pow(max(0.0,dot(ray,lightningDirection)),10.0);
  float T=1.0, extinction=3.8+1.8*rainIntensity;
  vec3 scattered=vec3(0);
  for(int i=0;i<90;++i){
    float cell=boundary+float(i)*viewStride;
    if(cell>=endDist || T<.018)break;
    float lo=max(entry,cell),hi=min(endDist,cell+viewStride);
    float ds=max(0.0,hi-lo);
    vec3 p=origin+ray*(.5*(lo+hi));
    float density=cloudDensity(p,!reflection);
    if(density>.001){
      float h=clamp((length(p)-fvttCloudRadius-fvttCloudBase)/(fvttCloudTop-fvttCloudBase),0.0,1.0);
      float stride=min(.38,fvttShellExit(p,sunDirection,fvttCloudTop)/float(lightSteps));
      float odLight=0.0;
      for(int j=0;j<lightSteps;++j){
        odLight+=cloudDensity(p+sunDirection*((float(j)+.5)*stride),false)*stride;
      }
      float od=odLight*extinction, beer=exp(-od);
      // A broader second scattering lobe fills dense interiors. Edge light
      // depends on optical depth toward the sun, not screen-space contrast.
      float soft=exp(-od*.26);
      float powder=1.0-exp(-density*.78);
      float rim=beer*(1.0-powder);
      vec3 belly=lowerSky*(.81+.19*soft-.30*rainIntensity*(1.0-beer)*(1.0-h));
      vec3 ambient=mix(belly,upperSky,smoothstep(.08,.85,h)*(.23+.77*soft));
      float scatter=beer*(.19+.35*powder+.30*phase)+.13*soft*(1.0-beer);
      scatter+=rim*forwardLobe*(.64+.48*lowSun);
      if(cityClouds>.5){
        float edge=smoothstep(.05,.88,1.-powder)*beer;
        vec3 undersky=mix(vec3(.70,.78,.89),vec3(.89,.64,.61),dusk);
        ambient*=mix(undersky,vec3(1.),smoothstep(.06,.56,h+.41*soft));
        scatter*=.74+.20*h+.17*soft;
        scatter+=edge*(.068+.15*forwardLobe+.11*lowSun);
      }
      vec3 source=ambient+direct*scatter;
      if(flash>.001){
        float pocket=cloudValue3(p*3.1+vec3(cloudMotion.x,0,cloudMotion.y));
        source+=vec3(.64,.74,1.0)*flash*(.18+1.85*(1.0-beer))*smoothstep(.16,.76,pocket);
      }
      float absorbed=1.0-exp(-density*ds*extinction);
      scattered+=T*absorbed*source;
      T*=1.0-absorbed;
    }
  }
  float haze=smoothstep(.02,.24,ray.y);
  float aerial=exp(-max(0.,entry-1.)*(.056+.11*rainIntensity));
  return vec4(mix(horizonColor,scattered/max(.0001,1.0-T),haze*aerial),(1.0-T)*haze);
}
`;

export const volumetricCloudLayers = `${volumeField}
float compositeClouds(inout vec3 color,vec3 worldOrigin,vec3 ray,bool reflection,float photo,float threshold){
  // In volume mode the static overcast photograph remains the far sky.
  // Moving foreground clouds still cross it (and their water reflection).
  if(cloudDetail>.5 && volumetricClouds>.5)photo*=.63;
  if(ray.y<=.015 || photo>=1.0)return 1.0;
  vec3 origin=fvttCloudOrigin(worldOrigin);
  float transmission=1.0;
  if(cloudDetail>.5 && !reflection){
    vec4 high=cirrusCloudLayer(origin,ray);
    transmission=1.0-high.a*(1.0-photo);
    color=mix(high.rgb,color,transmission);
  }
  vec4 low;
  if(reflection && cloudDetail>.5 && volumetricClouds>.5){
    // A single shell sample follows the visible weather field on water,
    // without repeating the sky raymarch for every shaded wave.
    float travel = fvttShellExit(origin,ray,mix(fvttCloudBase,fvttCloudTop,.38));
    vec3 samplePos = origin + ray*travel;
    // Average out the fine vertical density profile for a rough water reflection.
    // Sampling a sharp slice there draws the cloud boundaries across each swell.
    float cover = fvttCloudCover(samplePos.xz,cloudMotion,overcast,night,storminess);
    float billow = fvttWeatherNoise(samplePos.xz*1.9+cloudMotion.xy*.7);
    float density = cover*(.26+.43*billow);
    float path = min(3.0,1.0/max(.18,ray.y));
    float alpha = (1.0-exp(-density*path*(2.5+rainIntensity)))*smoothstep(.02,.21,ray.y);
    low = vec4(mix(cloudLight,cloudShade,.28+.52*density),alpha);
  }else if(cloudDetail<.5 || volumetricClouds<.5){
    low=cloudLayer(ray,3.6,vec2(9,23),threshold,mix(.94,1.0,overcast));
  }else{
    low=cumulusLayer(origin,ray,false);
  }
  float opacity=low.a*(1.0-photo);
  color=mix(color,low.rgb,opacity);
  return transmission*(1.0-opacity);
}
`;
