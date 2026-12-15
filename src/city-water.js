// The upper canal runs east. A separate, shallow overflow at the last two
// arches feeds the cistern. Space is in five-foot cells, time in seconds.
// The waterline is also a skim limit, never a walkable surface.
export const cityBasin = {origin:[263.015,0,371.74], x:-.015, z:11.26, width:21.61, depth:28.61, height:2.536};
export const waterMotion={
  Runoff:`
    float f=uv.x-1.84*wTime;
    transformed.y+=(1.-uv.y*uv.y)*(.031*sin(f*2.3+uv.y*1.68)+.018*sin(f*5.3-uv.y*1.13));
    transformed.z+=normal.x*.059*sin(3.9*f+uv.y*2.7);`,
  Stream:`
    float w=uv.x-1.84*wTime;
    float edge=1.-.62*abs(uv.y);
    transformed.y+=normal.x*edge*(.048*sin(2.27*w+uv.y*1.6)+.024*sin(4.8*w-3.1*uv.y+.81*wTime));`,
  Cascade:`
    float f=uv.x;
    float t=f*8.7-wTime*3.38+normal.z;
    float v=uv.y;
    float head=normal.z<0.?wSluices.x:wSluices.y;
    transformed.x+=head*.26*v*f;
    transformed.z+=head*f*.61;
    transformed.x+=f*(.053*sin(t+v*8.7)+.053*sin(t*2.17+v*21.)+.047*sin(v*92.+t*3.));
    transformed.z+=f*(.117*cos(2.1*t+v*13.)+.064*sin(v*4.+t));
    transformed.y+=(1.-f)*.034*sin(3.1*t+v*9.);`,
  Basin:`
    vec2 p=position.xz;
    float head=p.x<0.?wSluices.x:wSluices.y;
    float r=length(vec2(abs(p.x)-5.41,p.y-2.74-.61*head));
    transformed.y+=.014*sin(p.y*2.1+wTime)+.018*sin(p.x*1.4-p.y*.75-1.7*wTime)
                  +(.042+.063*head)*sin(9.4*r-5.6*wTime)*exp(-.28*r);`,
  Spray:`
    float f=fract(wTime*normal.x+normal.y);
    float a=normal.z;
    float d=f*(.66+.8*abs(sin(a*3.71)));
    float head=position.x<0.?wSluices.x:wSluices.y;
    transformed.z+=head*.61;
    transformed.xz+=vec2(cos(a),sin(a))*d*(1.+head*.53);
    transformed.y+=f*(1.-f)*(1.24+4.21*abs(sin(6.9*a)))-.012;
    wCut.x=f;`
};

// No live camera textures or player data. The silhouettes in the basin are
// computed from the static arcade pitch and springing heights.
export const waterFunctions=`
vec3 wSky(vec3 r){
  float l=clamp(r.y,0.,1.);
  vec3 sky=mix(vec3(.59,.67,.69),vec3(.071,.22,.46),sqrt(l));
  float sun=clamp(dot(r,wSun.xyz),0.,1.);
  // Keep the water bed, foam and silhouettes intact. Soften the solar glint
  // more than the broad sky reflection, especially at grazing angles.
  return (.86*sky+vec3(1.,.84,.53)*wSun.w*(1.08*pow(sun,22.)+6.08*pow(sun,377.)))
    *mix(vec3(1.),vec3(.078,.117,.23),wDusk);
}
float wLace(vec2 p,float t){
  vec2 q=p+.39*sin(p.yx*1.52+vec2(t,-t*.81))+.19*cos(p.yx*2.3-t*.4);
  float a=sin(q.x+q.y*.61)+cos(q.y-q.x*.48)+.49*sin(2.02*q.y+q.x+.5*t);
  float aa=min(.82,fwidth(a));
  return (1.-aa)*pow(max(0.,1.-abs(a)*.69),9.);
}
vec2 wSlope(vec2 p,float t) {
  vec2 k=vec2(p.x*2.6-p.y*.81,p.y*4.17+p.x*1.31);
  float w=.69*sin(k.x+t*.77)+.61*sin(k.y-t*.83);
  float fade=1.-smoothstep(.17,.64,max(length(dFdx(p)),length(dFdy(p))));
  return vec2(.046*cos(k.x+t)+.026*cos(k.y-t*.91),.047*cos(k.y-t*.91)-.024*cos(k.x+t))
        +fade*(.037*sin(k.yx*2.62+w-t*1.57)+.021*cos(k*5.49+.74*w+t));
}
float wShimmer(vec2 p,float t){
  float slow=sin(1.11*p.x+.62*p.y-.33*t);
  return wLace(p*2.56+slow,t*.91)+.49*wLace(p*4.72+vec2(t*.6,0.),-t*.75);
}
`;

export const waterSurfaces={
  Runoff:`
    float t=wTime;
    float edge=abs(wUV.y), rapid=wCut.x;
    vec2 p=vec2(wUV.x-1.84*t+.67*edge*edge,wUV.y);
    float variation=ripple(vec2(wUV.x*.85,t*.8));
    vec2 flow=p*vec2(.79,3.76)+.37*vec2(variation,sin(p.x*1.53+t*.59));
    vec2 slope=wSlope(flow,t)+wake.xy;
    vec3 n=normalize(N+vec3(slope.x,.018,slope.y)*(1.3+rapid));
    float grazing=.11+.81*pow(1.-clamp(abs(dot(n,V)),0.,1.),3.6);
    float footprint=max(length(dFdx(flow)),length(dFdy(flow)));
    float detail=1.-smoothstep(.11,.64,footprint);
    float turbulence=ripple(flow*vec2(1.23,2.49)+slope);
    float scour=ripple(flow*vec2(4.3,6.13)+.73*turbulence-t*.11);
    float rush=.56*ripple(flow*vec2(.57,5.2)+slope)+.31*wShimmer(flow,t*.91)
      +.26*turbulence+.18*mix(.5,scour,detail);
    float recovery=wCut.y*(1.-rapid);
    float foam=smoothstep(.64,1.15,rush+.351*rapid+.225*recovery+.26*smoothstep(.68,1.,edge));
    foam+=.21*detail*rapid*smoothstep(.63,.84,scour);
    n=normalize(n+vec3(.033,turbulence*.32-.17,scour*.17-.09)*rapid*detail);
    vec3 bottom=mix(vec3(.013,.084,.062),vec3(.032,.254,.197),variation+.14*rapid);
    vec3 c=mix(bottom*mix(vec3(1.),vec3(.19,.31,.46),wDusk),wSky(reflect(-V,n)),grazing);
    c=mix(c,vec3(.61,.78,.73)*mix(vec3(1.),vec3(.19,.28,.44),wDusk),
      min(1.,foam)*(.37+.55*rapid+.45*recovery)*(.59+.41*ripple(flow*3.1)));
    return vec4(c,1.);`,
  Stream:`
    vec2 p=wUV;
    float t=wTime,edge=abs(p.y),side=1.-wCut.x;
    vec2 flow=vec2(p.x-1.84*t,p.y);
    float drift=.14*sin(p.x*1.24+.9*t)+.061*sin(flow.x*3.15-p.y*1.6);
    vec2 shear=flow+vec2(.39*edge*edge,drift);
    vec2 slope=wSlope(shear*vec2(.77,1.56),t)+wake.xy;
    vec3 n=normalize(N+vec3(slope.x,slope.y*side,slope.y)*1.59);
    vec3 ray=reflect(-V,n);
    float fres=.047+.87*pow(1.-clamp(abs(dot(n,V)),0.,1.),4.);
    float foam=ripple(shear*vec2(1.63,9.1)+ripple(shear*3.71));
    float boundary=smoothstep(.68,1.,edge)*smoothstep(.29,.8,foam);
    float threads=ripple(shear*vec2(1.1,19.7));
    vec2 floorUV=p+vec2(.51,.36)*slope-.22*V.xz;
    float ribs=abs(fract(floorUV.x/1.353)-.5);
    float caustic=wShimmer(floorUV,t)*(.46+.54*threads);
    float gate=abs(mod(p.x+37.87+24.345,48.69)-24.345);
    float flying=1.-smoothstep(2.48,2.75,gate);
    vec3 bed=mix(vec3(.009,.062,.069),vec3(.012,.227,.187),.76-.45*edge+.29*threads);
    bed*=.81+.19*smoothstep(.004,.035,ribs);
    bed+=vec3(.085,.39,.35)*caustic*(.58+.81*flying);
    bed*=mix(vec3(1.),vec3(.19,.49,.67),wDusk);
    vec3 c=mix(bed,wSky(ray),fres*.81);
    c+=vec3(.016,.226,.29)*flying*(.41+threads+.42*caustic);
    c+=vec3(.24,.38,.42)*(boundary+.54*smoothstep(.76,.99,threads)*foam);
    c+=vec3(.22,.52,.57)*pow(max(0.,cos(2.01*flow.x+8.*p.y+drift*8.)),38.)*smoothstep(.7,.94,foam);
    return vec4(c,1.);`,
  Cascade:`
    // uv.x encodes time of flight. Uniform advection in this domain stretches
    // streaks downstream while the parabola accelerates the sheet in space.
    float f=wUV.x,d=wUV.y;
    float head=wCut.z<0.?wSluices.x:wSluices.y;
    float x=d*1.31+wCut.z;
    float t=6.6*f-wTime*2.57;
    float bend=ripple(vec2(x*3.2,t))-.5;
    float filament=x+.066*bend+.028*sin(14.*x+1.6*t);
    float g=ripple(vec2(filament*16.1,1.89*t));
    float h=ripple(vec2(filament*47.6,3.66*t+g));
    float mass=ripple(vec2(x*4.5,t*.84))+g*.32;
    float rim=abs(d)+(.085+.26*f)*bend+.17*(h-.5)*f;
    float breakup=smoothstep(.18,.93,f);
    float veil=(1.-smoothstep(.75+.16*head,1.,rim))*smoothstep(.27*breakup,.53*breakup+.08,mass+.04);
    float froth=smoothstep(.49,.99,.48*g+.37*h+.31*breakup+.46*smoothstep(.76,1.,rim));
    float streak=pow(max(.0,h*.53+g*.47),4.);
    vec3 sheet=mix(vec3(.009,.098,.115),vec3(.081,.338,.34),.32+.58*mass);
    vec3 white=mix(vec3(.78,.917,.88),vec3(.234,.492,.59),wDusk);
    vec3 c=mix(sheet,white,froth*.71+.16*breakup)+white*(1.23*streak+.46*smoothstep(.93,1.,f));
    c=mix(vec3(.018,.204,.19)+.3*sheet,c,smoothstep(.012,.21,f));
    c+=vec3(.046,.226,.281)*pow(max(0.,sin(7.7*x+.89*t+bend*1.9)),7.)*(1.-f);
    float alpha=clamp(.48+.39*g+.16*mass-.2*breakup,.28,.99)*veil;
    return vec4(c,alpha*wCut.y);`,
  Basin:`
    vec2 p=wUV;
    float head=p.x<0.?wSluices.x:wSluices.y;
    vec2 a=vec2(abs(p.x)-5.41,p.y-2.74-.61*head);
    float r=length(a);
    float t=wTime;
    vec2 slow=p*vec2(.71,.48)+vec2(.13*t,-.07*t);
    float wind=ripple(slow);
    float pulse=9.4*r-5.6*t+.95*wind;
    float rings=cos(pulse)*exp(-.33*r);
    float surface=1.-smoothstep(.03,.26,length(fwidth(p)));
    vec2 slope=wSlope(p*.82,t)*(.72+.68*wind)+wake.xy;
    slope+=a/max(r,.001)*vec2(sign(p.x),1.)*(.184*rings+.05*sin(1.66*pulse)*exp(-.28*r))*surface;
    vec3 n=normalize(vec3(slope.x,1.,slope.y));
    vec3 ray=reflect(-V,n);
    float fres=.041+.86*pow(1.-clamp(dot(n,V),0.,1.),4.);
    // Project a refracted ray onto the tiled floor and attenuate by its length.
    vec3 refr=refract(-V,n,.749);
    float depth=.84+.55*smoothstep(0.,4.,min(10.8-abs(p.x),14.3-abs(p.y-11.26)));
    float path=depth/max(.37,-refr.y);
    vec2 s=p+refr.xz*path;
    vec2 tile=abs(fract((s+vec2(0.,.52))*1.73)-.5);
    float joint=smoothstep(.445,.495,max(tile.x,tile.y));
    float glass=grain(floor((s+vec2(0.,.52))*1.73));
    vec2 centre=s-vec2(0.,11.26);
    float radius=length(centre),angle=atan(centre.y,centre.x);
    float seal=band(radius-3.13-.88*cos(8.*angle),.072)+band(radius-4.64,.09)+band(radius-4.97,.047);
    float braid=band(abs(centre.x)-9.81-.17*sin(centre.y*3.),.062);
    vec3 stone=mix(vec3(.026,.185,.153),vec3(.068,.277,.262),glass);
    stone=mix(stone,vec3(.63,.367,.097),clamp(seal+braid,0.,1.)*.81);
    float piers=length(vec2(abs(mod(p.x,5.41)-2.705),mod(p.y+2.81,5.62)-2.81));
    if(p.y< -2.81||p.y>25.29||(p.y>8.43&&p.x<0.))piers=9.;
    float nearWall=min(10.8-abs(p.x),14.3-abs(p.y-11.26));
    float shade=.47+.53*smoothstep(.43,1.73,min(piers,nearWall));
    float shafts=.47+.53*smoothstep(-.3,.66,cos(1.16*s.x+.31*sin(s.y*1.4)));
    float lace=wShimmer(s,t);
    vec3 bed=(stone*(1.-.41*joint*surface)+vec3(.16,.51,.31)*lace*shafts)*exp(-path*vec3(1.07,.49,.38));
    bed=(bed+vec3(.003,.023,.038))*shade*mix(vec3(1.),vec3(.16,.39,.51),wDusk);
    // Reflect the fixed masonry silhouettes without reading the frame buffer.
    vec2 q=p+ray.xz*(3.08/max(.087,ray.y));
    float col=abs(mod(q.x,5.41)-2.705);
    float crossbar=abs(mod(q.y+2.81,5.62)-2.81);
    float roof=1.-smoothstep(.47,.82,min(col,crossbar));
    roof*=1.-smoothstep(8.44,9.2,abs(q.x));
    roof*=1.-smoothstep(q.x<0.?6.:23.,q.x<0.?7.:24.,q.y);
    roof*=smoothstep(-1.,0.,q.y);
    vec3 reflection=mix(wSky(ray),vec3(.044,.065,.055)*(.28+.62*wind),roof);
    vec3 c=mix(bed,reflection,.68*fres+.062);
    float churn=ripple(p*4.18+slope*1.43+t*.52);
    float edgeFoam=1.-smoothstep(.48,.82+wind*.24,min(piers,nearWall+.29));
    float wheel=length((p-vec2(-7.22,16.83))*vec2(1.,.42));
    float whitewater=1.-smoothstep(.51+.65*head,2.05+.85*head,r+.76*(churn-.5));
    float whirl=exp(-.45*r)*smoothstep(.53,.96,.53+.35*sin(pulse)+.45*(churn-.48));
    float lather=(.3+.7*churn)*(whitewater+whirl+.37*edgeFoam+.51*(1.-smoothstep(.4,1.84,wheel)));
    c=mix(c,vec3(.64,.92,.92)*mix(1.,.48,wDusk),clamp(lather,0.,1.));
    c+=vec3(.039,.266,.32)*exp(-.68*r)*(.87+.58*rings);
    // The two feeds uncover the same eight-point crest laid into the floor.
    vec2 rotor=p-vec2(-7.215,16.83);
    float paddle=exp(-2.9*abs(abs(rotor.y)-3.21))*(1.-smoothstep(.75,1.46,abs(rotor.x)));
    c=mix(c,vec3(.58,.82,.81)*mix(1.,.34,wDusk),paddle*(.18+.58*churn));
    c+=vec3(.92,.46,.092)*min(wSluices.x,wSluices.y)*seal*(.72+.28*lace);
    return vec4(c,1.);`,
  Spray:`
    float q=dot(wUV,wUV);
    float weight=(1.-smoothstep(.11,1.,q))*sin(wCut.x*3.14159);
    return vec4(mix(vec3(.84,1.07,1.15),vec3(.27,.64,.81),wDusk),weight*.84);`
};
