import {Vector3,Vector4} from "three";

// Light is evaluated in each room's own grid frame. A projection never
// reaches the adjacent exterior or an actor on the other side of a wall.
const moods={
  divan:1,salon:1,watermirror:2,lamps:2,oracle:2,tributes:1,seals:1,
  lecture:3,laboratory:3,rector:3,archive:3,basilica:4,diocese:4,
  baths:5,changing:5,furnace:6,inn:6,cistern:7,clock:8,crypt:9,icons:10
};

export function landmarkUniforms(){
  return {lmTime:{value:0},lmState:{value:new Vector4()},lmCalm:{value:0}};
}

const lighting=/* glsl */`
varying vec3 lmPosition, lmNormal, lmView;
varying vec4 ls;
uniform vec4 lmRoom, lmState;
uniform float lmTime, lmCalm;
uniform vec3 lmGrade;
float satL(float v){return clamp(v,0.,1.);}
float sqL(float a){return a*a;}
float irisL(vec2 p,float n){
  float a=atan(p.y,p.x)*n;
  return 1.-smoothstep(.75,.92,length(p)-.095*cos(a));
}
float latticeL(float p,float w){
  return smoothstep(w,w+.058+min(.17,fwidth(p)),abs(fract(p+.5)-.5));
}
float causticL(vec2 p,float t){
  float a=sin(3.512*p.x+1.617*p.y+t*.83)+sin(dot(p,vec2(-1.18,4.08))+1.12*t);
  float b=sin(2.36*p.y+2.11*p.x+.74*t+a)+sin(4.13*p.x-3.14*p.y+1.93*t);
  return .08/(.078+abs(a*.57-b));
}
vec3 localRadiance(vec3 lit,vec3 dye,vec2 uv){
  vec3 p=lmPosition,n=normalize(lmNormal),v=normalize(lmView);
  float mood=lmRoom.z,t=lmTime;
  vec2 extent=lmRoom.xy;
  vec2 edge=extent-abs(p.xz);
  float wall=min(edge.x,edge.y);
  float metal=ls.r,glow=ls.g;
  float ground=(1.-smoothstep(.17,.601,p.y))*smoothstep(.51,.89,abs(n.y));
  float isHall=step(0.,lmRoom.w);
  vec3 plan=vec3(1.,1.,0.);
  #ifdef USE_MAP
    if(isHall>.5 && ground>.0){
      vec2 f=clamp(p.xz/(extent*2.)+.5,0.,1.);
      vec2 cell=vec2(mod(lmRoom.w,8.),floor(lmRoom.w/8.));
      plan=textureLod(map,(vec2(2052.,2564.)+cell*vec2(256.,128.)+f*vec2(248.,120.))/vec2(4096.,3072.),0.).rgb;
    }
  #endif
  float windowZ=p.z-p.x*.3671;
  float windowH=p.y+p.x*.904;
  float tileZ=mod(windowZ+1.871,3.742)-1.871;
  float pane=(1.-smoothstep(.91,1.47,abs(tileZ)))*(.24+.76*latticeL(tileZ*1.91,.038)*latticeL(windowH*1.18,.042));
  float grazed=.28+.72*abs(dot(n,normalize(vec3(-1.,.904,-.3671))));
  float crossLight=exp(-sqL((windowH+extent.x*.252)/max(2.1,extent.x*.438)));
  float shafts=(.11+.89*pane)*crossLight*grazed*mix(1.,plan.g,ground);
  float low=1.-smoothstep(.08,1.64,wall);
  float lamps=max(plan.b,ls.a);
  float beat=1.+(.051*sin(t*4.016+p.z)+.021*sin(t*9.7+p.x*2.11))*(1.-lmCalm);
  float reach=exp(-sqL((p.z+extent.y*.732)/2.56)-sqL(p.x/3.41));
  float glowWall=exp(-sqL((p.y-2.4)/2.61))*low*(.444+.556*sqL(cos(p.z*1.21)+.17));
  vec3 pool=vec3(1.24,.608,.246)*beat;
  vec3 sky=vec3(.815,.87,.973),spec=vec3(0.);
  float sparkle=pow(satL(dot(normalize(vec3(-.61,.41,.761)),reflect(-v,n))),12.);
  float enamel=satL(.12+metal)*(.26+.74*pow(1.-abs(dot(n,v)),2.));
  float distanceFade=1.-smoothstep(.026,.176,length(fwidth(p)));
  if(mood==1.||mood==2.){
    sky=vec3(.29,.563,.956);
    shafts*=mood==2.?.47:.77;
    lamps+=glowWall*.42+.374*reach;
    if(mood==1.)lamps+=lmState.x*(.213+.777*reach);
    if(mood==2.){
      float radius=length(p.xz);
      float a=atan(p.z,p.x);
      float l=radius+.12*cos(a*8.+.37*t);
      float fire=exp(-sqL((l-1.384)*12.))+.66*exp(-sqL((l-1.61)*6.9));
      spec+=lmState.x*lmState.w*vec3(.105,.375,.723)*fire*exp(-sqL((p.y-.604)*11.51));
      lamps+=lmState.x*.147*exp(-radius*.294);
      // Project interlaced squares around the basin or the desk. Keep the
      // carpet pattern legible, including when the ceiling is cut away.
      if(lmState.x>.001&&ground>.01&&radius<3.3){
        float angle=a+t*.051;
        float edgeA=radius*max(abs(cos(angle)),abs(sin(angle)));
        float edgeB=radius*max(abs(cos(angle+.785398)),abs(sin(angle+.785398)));
        float line=exp(-sqL((edgeA-2.098)*44.))+exp(-sqL((edgeB-2.098)*44.));
        float rays=exp(-sqL((radius-2.371)*4.69))*(.41+.39*cos(16.*angle));
        spec+=vec3(.116,.372,.637)*lmState.x*ground*(line*.67+rays*.56);
      }
      if(ls.g>.48&&ls.g<.56){
        float wave=cos(radius*14.+t*3.);
        spec+=vec3(.142,.37,.693)*lmState.x*(.51+.37*wave)*exp(-radius*.521);
      }
    }
    // Facing the silvered side wall, one lantern becomes a long sequence.
    if(mood==2. && abs(metal-.41)<.01 && abs(glow-.22)<.01 && abs(n.x)>.92){
      // The silvered panels sit a grid square in front of the masonry.
      // Centres alternate between the three- and four-bay galleries.
      float f=mod(p.z+lmState.w,2.)-1.;
      vec2 shift=clamp(v.zy/max(.32,abs(v.x)),vec2(-.84),vec2(.84))*vec2(.45,.61);
      vec2 axis=vec2(f,p.y-1.874);
      float fade=1.-smoothstep(.693,.803,abs(f));
      for(int j=0;j<7;j++){
        float q=float(j),a=pow(.742,q);
        vec2 inside=axis+shift*(1.-a);
        vec2 lamp=vec2(abs(inside.x)-.616*a,inside.y-.656*a);
        float intensity=(.78+sin(t*.713-q*.7+abs(p.z))*.185)*(.79+lmState.x*1.021);
        float d=dot(lamp*vec2(1.,.602),lamp*vec2(1.,.602));
        float halo=a/(1.+d*133./a);
        float flame=exp(-d*874./a);
        float arc=abs(length(vec2(inside.x,max(0.,inside.y-.546*a)))-.687*a);
        float tracery=exp(-arc*141.)*smoothstep(-1.281*a,-1.076*a,inside.y);
        spec+=fade*intensity*(vec3(1.64,.659,.117)*halo+vec3(1.87,1.094,.293)*flame+
          vec3(.179,.368,.647)*a*tracery);
      }
    }
    if(mood==1.&&extent.x>11.&&p.x>3.36&&p.x<7.38&&p.z< -7.148&&p.y>.95&&p.y<6.26){
      float show=smoothstep(-1.9,4.,-lmView.z-p.z-6.);
      show=max(lmState.x,max(show,1.-smoothstep(4.,10.,length(lmView))));
      lamps+=lmState.x*.269;
      dye=mix(dye*.21+vec3(.006,.014,.031),dye,show);
      lit*=.07+.86*show;
      lamps+=.33*show;
    }
  }else if(mood==3.){
    sky=vec3(.359,.679,1.41);
    shafts*=1.16;
    lamps+=.428*reach;
    if(extent.y>12. && p.z< -8.){
      float lesson=exp(-sqL((p.z+10.364)*.356)-sqL((p.y-1.43)*.58)-sqL(p.x*.376));
      lamps+=.564*beat*lesson;
    }
    spec+=vec3(.123,.37,.783)*exp(-sqL(p.x*.589))*exp(-sqL(p.z*.21))*.551;
    if(lmState.x>.001&&abs(p.x)<.115&&p.y<.22)spec+=vec3(.42,.76,1.)*lmState.x;
  }else if(mood==4.||mood==9.){
    sky=mix(vec3(.39,.596,1.64),vec3(1.993,.142,.093),smoothstep(-.28,.32,sin(windowZ*1.91)));
    shafts*=.89+.21*cos(windowZ*5.15);
    lamps+=.14*glowWall+.179*reach;
    if(mood==9.){
      shafts*=.32;
      vec2 key=p.xy-vec2(0.,2.084);
      float u=atan(key.y,key.x)+lmState.x*1.89;
      float a=length(key)-1.07-.143*cos(u*8.);
      spec+=step(p.z,-7.97)*lmState.x*vec3(.823,.321,.072)*exp(-sqL(a*15.));
    }
  }else if(mood==5.||mood==7.){
    sky=vec3(.49,.86,1.18);
    float basin=1.-smoothstep(.5,mood==7.?7.1:4.5,p.y);
    float wave=causticL(p.xz+p.y*vec2(.43,.721),t*.61);
    float causeway=(1.-smoothstep(.86,1.013,abs(p.x)))*(1.-smoothstep(9.87,10.24,abs(p.z)))*ground;
    float drained=mood==7.?lmState.x*causeway:0.;
    spec+=basin*vec3(.081,.359,.354)*wave*(1.-lmState.y*.848)*(mood==7.?.758:.46)*(1.-drained);
    lamps+=.568*drained;
    if(mood==5.&&extent.x<8.){
      shafts*=.81;
      spec*=.27;
      lamps+=.313*exp(-sqL((abs(p.x)-2.83)*.72)-sqL((extent.y-abs(p.z)-1.)*.39));
    }else if(mood==5.){
      vec2 q=p.xz-vec2(.324,-.174)*(p.y-6.9);
      float r=length(q),a=atan(q.y,q.x);
      float spot=irisL(q/.85,8.);
      for(int i=0;i<2;i++){
        float n=i==0?8.:14.,offset=i==0?3.727:5.899;
        vec2 coord=vec2((fract(a*n/6.283185)-.5)*offset*6.283185/n,r-offset);
        spot+=irisL(coord/.57,8.);
      }
      shafts=shafts*.24+spot*(.386+1.046*ground);
    }else{
      shafts*=.42;
      spec+=vec3(.01,.091,.105)*(1.-smoothstep(0.,2.8,abs(p.y-.217+lmState.x*.86)))*(1.-drained);
    }
  }else if(mood==6.){
    if(extent.x>6.){
      float coals=exp(-sqL((p.x+4.86)*.39)-sqL((abs(p.z)-2.)*.59)-sqL((p.y-.87)*.478));
      spec+=vec3(1.21,.254,.057)*coals*beat*(.13+enamel);
      lamps+=coals*1.36;
    }
    lamps*=1.28;
    shafts*=.48;
  }else if(mood==8.){
    float eclipse=lmState.x;
    sky=mix(vec3(1.639,.907,.443),vec3(.194,.431,.91),eclipse);
    float a=atan(p.z,p.x)+lmState.z;
    shafts=(.11+.571*abs(cos(a*4.)))*(.26+.74*latticeL(a*4.456,.082))*mix(1.,.376,eclipse)*smoothstep(3.6,5.,p.y);
    spec+=vec3(.036,.175,.482)*exp(-sqL((length(p.xz)-1.4)*.63)-sqL((p.y-8.)*.587))*.46;
  }
  // The base map carries the actual tesserae. Only the gold chips catch
  // raking light. No emissive pulse is applied to sacred images.
  float foil=smoothstep(.07,.49,dye.r-dye.b)*smoothstep(.08,.44,dye.g)*step(.2,metal);
  float grain=fract(sin(dot(floor(uv*vec2(619.,461.)),vec2(41.961,23.157)))*876.318);
  spec+=vec3(1.,.748,.372)*distanceFade*(.038+.133*grain)*foil*(.196+sparkle);
  float rim=satL(.13+.84*abs(dot(n,normalize(vec3(.196,.682,.82)))));
  vec3 ambient=lmGrade*(.59+.45*rim);
  float front=exp(-sqL(p.x/3.62)-sqL((p.z-extent.y)*.487));
  vec3 L=ambient+sky*(shafts*.861+.122*front)+pool*lamps*.735;
  float contact=ls.b*mix(1.,.16+.84*plan.r,ground);
  vec3 result=(dye*L+lit*(.087+.113*rim)+dye*.11*reach)*contact;
  result+=spec*.602+vec3(.821,.61,.38)*enamel*(.081+.359*sparkle)*contact;
  result+=glow*dye*(glow>.81?vec3(4.1,3.54,2.71):vec3(1.34,1.323,1.282));
  if(mood==2.||mood==3.)result*=mix(vec3(1.),vec3(.54,.679,.927),lmState.x*(1.-glow)*(1.-ground*.637));
  if(mood==2.&&p.y>.551&&p.y<.706&&length(p.xz)<1.785)result+=dye*.51;
  if(mood==8.){
    result*=vec3(.736,.781,.782);
    result+=lmState.x*vec3(.034,.119,.268)*(.338+.662*satL(abs(n.y)))
      *(.31+.69*exp(-sqL((length(p.xz)-4.28)/2.681)))*contact;
    if(metal>.3)result+=vec3(.452,.242,.074)*sparkle*metal;
    if(length(p.xz)>16.)result=dye*(.53+.75*glow)*mix(vec3(.861,.893,1.),vec3(.45,.63,.878),lmState.x);
  }
  if(mood==7.)result*=vec3(.84,.893,.937);
  if(mood==10.)result=lit*.53+dye*.422+spec*.54+glow*dye;
  return mix(lit+glow*dye*2.8,result,isHall>.5?smoothstep(-.15,.106,wall):1.);
}
`;

export function interiorFinish(bindings,material,room,index,common,part){
  const mood=moods[room.id]??0;
  const tint=({1:[.139,.144,.205],2:[.073,.111,.186],3:[.132,.169,.26],4:[.181,.137,.184],
    5:[.181,.246,.303],6:[.209,.124,.079],7:[.071,.127,.172],8:[.131,.165,.222],9:[.122,.087,.114]})[mood]??[.248,.196,.18];
  bindings.add(material,"landmark-light-3",shader=>{
    Object.assign(shader.uniforms,common,{lmRoom:{value:new Vector4(room.w/2,room.d/2,mood,index)},lmGrade:{value:new Vector3(...tint)}});
    shader.vertexShader="attribute vec4 _finish; uniform vec4 lmRoom; uniform float lmTime,lmCalm; varying vec4 ls; varying vec3 lmPosition,lmNormal,lmView;\n"+shader.vertexShader
      .replace("#include <begin_vertex>",`
        #include <begin_vertex>
        ls=_finish;lmPosition=position;lmNormal=normal;
        if(ls.g>.895 && ls.g<.934 && lmRoom.w>=0.){
          float b=dot(position.xz,vec2(7.9,11.66));
          float tip=smoothstep(.49,1.32,position.y)*(1.-lmCalm);
          transformed.y+=.134*tip*sin(10.31*lmTime+b);
          transformed.xz+=.079*tip*vec2(cos(5.1*lmTime+b),sin(6.9*lmTime+b));
          ls.g+=.068*tip*sin(11.83*lmTime+b);
        }
        vec3 objWorld=(modelMatrix*vec4(position,1.)).xyz;
        lmView=cameraPosition-objWorld;
        if(lmRoom.w<0.){
          lmPosition=objWorld-vec3(lmRoom.x,0.,lmRoom.y);
          lmNormal=mat3(modelMatrix)*normal;
        }`);
    shader.fragmentShader=shader.fragmentShader.replace("void main() {",lighting+"\nvoid main() {")
      .replace("#include <map_fragment>",`
        #ifdef USE_MAP
          vec2 lmUV=vMapUv;
          if(lmRoom.z==2. && ls.g>.48 && ls.g<.56){
            float a=length(lmPosition.xz);
            lmUV+=vec2(.0009,.002)*sin(a*19.+lmTime*2.73)*(1.-lmCalm)*(.27+lmState.x*1.762);
          }
          vec4 sampledDiffuseColor=texture2D(map,lmUV);
          diffuseColor*=sampledDiffuseColor;
        #else
          vec2 lmUV=vec2(0.);
        #endif`)
      .replace("#include <metalnessmap_fragment>","#include <metalnessmap_fragment>\nmetalnessFactor=ls.r;")
      .replace("#include <roughnessmap_fragment>","#include <roughnessmap_fragment>\nroughnessFactor-=.39*ls.r;")
      .replace("#include <opaque_fragment>",`
        outgoingLight=localRadiance(outgoingLight,diffuseColor.rgb,lmUV);
        #include <opaque_fragment>`);
  });
}
