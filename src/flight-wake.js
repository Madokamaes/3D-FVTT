import { Vector4 } from "three";

// One short piecewise-linear history per nearby flyer, in board cells.
// No heightmap probes, ray casts or changes to scene geometry are required.
export const wakeLimit = 5;
export function createFlightWake() {
  const rows = () => ({value:Array.from({length:wakeLimit}, () => new Vector4(0,0,0,0))});
  return {uFlightCount:{value:0}, uFlightTime:{value:0}, uFlightHead:rows(), uFlightBend:rows(), uFlightTail:rows()};
}

const wake = `
  uniform int uFlightCount;
  uniform vec4 uFlightHead[${wakeLimit}], uFlightBend[${wakeLimit}], uFlightTail[${wakeLimit}];
  // xyz = vector from the nearest part of the wake, w = its age in seconds.
  vec4 fvttAirSegment(vec3 p,vec4 a,vec4 b){
    vec2 d=b.xz-a.xz;
    float t=clamp(dot(p.xz-a.xz,d)/max(dot(d,d),.0001),0.,1.);
    vec4 r=mix(a,b,t);
    return vec4(p-r.xyz,r.w);
  }
  vec4 fvttAirPath(int i, vec3 p){
    vec4 a=fvttAirSegment(p,vec4(uFlightHead[i].xyz,0.),uFlightBend[i]);
    vec4 b=fvttAirSegment(p,uFlightBend[i],uFlightTail[i]);
    // Inside a bend, the two nearest points can have very different ages.
    // Blend there to avoid a crease in the reflected sky or a flip in a leaf.
    vec2 gap=a.xz-b.xz;
    float band=min(.38,.5*dot(gap,gap));
    if(band<.00001) return a;
    float delta=dot(a.xz,a.xz)-dot(b.xz,b.xz);
    return mix(a,b,smoothstep(-band,band,delta));
  }
`;

export const foliageWake = wake + `
  vec3 fvttDownwash(vec3 p) {
    vec3 total=vec3(0.);
    for(int i=0;i<${wakeLimit};i++){
      if(i>=uFlightCount) break;
      vec3 delta=p-uFlightHead[i].xyz;
      if(dot(delta,delta)>64.) continue;
      vec4 r=fvttAirPath(i,p);
      float d=length(r.xz), a=r.w;
      float envelope=(1.-smoothstep(.2,1.65+.75*a,d))*(1.-smoothstep(.22,1.72,abs(r.y-.44)));
      float gust=envelope*uFlightHead[i].w*(1.-smoothstep(.02,.64,a));
      // A brief reverse flex lets stems spring back after the body passes.
      vec2 push=r.xz/max(.18,d);
      vec2 flow=uFlightHead[i].xz-uFlightBend[i].xz;
      push=push*(1.-1.56*smoothstep(.19,.4,a))-.18*flow/max(.2,length(flow));
      total+=vec3(push.x,-.38,push.y)*gust;
    }
    return total/max(1.,length(total));
  }
`;

export const waterWake = wake + `
  uniform float uFlightTime;
  // Two expanding ridges and a depressed centre. Perturb the actual material
  // normal and foam, so the wake ends exactly at shorelines and stone edges.
  vec3 fvttWaterWake(vec3 p) {
    vec3 wave=vec3(0.);
    for(int i=0;i<${wakeLimit};i++){
      if(i>=uFlightCount) break;
      vec3 delta=p-uFlightHead[i].xyz;
      if(dot(delta,delta)>64.) continue;
      vec4 r=fvttAirPath(i,p);
      float d=length(r.xz), a=r.w;
      float strength=uFlightHead[i].w*(1.-smoothstep(.15,1.48,abs(r.y)))*(1.-smoothstep(.26,.65,a));
      if (strength<.001 || d>1.72) continue;
      float run=length(uFlightHead[i].xz-uFlightBend[i].xz);
      float moving=smoothstep(.07,.68,run);
      strength*=mix(1.,smoothstep(0.,.067,a),moving);
      float phase=dot(p.xz,vec2(5.1,-9.3))+uFlightTime*3.3;
      float eddy=sin(phase+sin(dot(p.xz,vec2(9.2,6.4))+uFlightTime*2.1));
      float mist=sin(dot(p.xz,vec2(26.,17.))+eddy*3.2-uFlightTime*4.5);
      float front=d-.165-a*1.77-.077*eddy-.021*mist;
      float crest=1.-smoothstep(.0,.146,abs(front));
      float ring=1.-smoothstep(0.,.13,abs(front+.235+.04*eddy));
      float slope=.36*crest*clamp(front*22.,-1.,1.)+.175*ring-.19*(1.-smoothstep(.0,.47,d));
      wave.xy+=r.xz/max(.09,d)*slope*strength;
      float froth=.25+.75*smoothstep(-.6,.95,.54*eddy+.73*mist);
      wave.z=max(wave.z,(.62*crest+.31*ring)*strength*froth);
    }
    return wave;
  }
`;
