import {BufferGeometry,Color,DoubleSide,Float32BufferAttribute,Mesh,MeshBasicMaterial} from "three";
import {tau,noise} from "./city-craft.js";

// Paths in the same local grid as the table, waterline and brass meridian.
// The air layer turns each path into one camera-facing strip. The curves
// occlude each other naturally behind solid architecture, from any view.
const gold=0xffbd54,blue=0x62ceff,pearl=0xfff0c2,teal=0x54ffe7;
const {sin,cos}=Math;
const curve=(count,sample)=>Array.from({length:count+1},(_,i)=>sample(i/count));
const polar=(x,y,z,r,a)=>[x+r*sin(a),y,z+r*cos(a)];
const ring=(x,y,z,r,count=48,offset=0)=>curve(count,t=>polar(x,y,z,r,t*tau+offset));
const stepStar=(x,y,z,r,n,offset=0)=>curve(2*n,t=>polar(x,y,z,Math.round(t*2*n)%2?r*.58:r,t*tau+offset));
const towerAngle=tau/8-.415;
// Use the same lift and slow oscillation for the shell and its filigree.
export const mirrorMotion=`
  vec3 mirrorPoint(vec3 p){
    float a=.146*sin(.233*lmTime);
    p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
    p.y=p.y*.817+.057+.018*sin(.917*lmTime);
    return p;
  }
`;

// The mirror has its own tiny, inverted skyline. Give the gilded linework
// an actual occluding surface so rear ribs do not cross the near windows.
// All profiles share the foundations, drums and finials used by the lines.
export function mirrorCity(uniforms){
  const points=[],colors=[],tone=new Color();
  const cobalt=0x132f59,iznik=0x055477,brass=0xc97918,light=0xffb837,night=0x09132d;
  const quad=(a,b,c,d,color)=>{
    tone.set(color);
    for(const v of [a,b,c,a,c,d]){
      points.push(...v);
      colors.push(tone.r,tone.g,tone.b);
    }
  };
  function turn(x,z,n,rows,offset=0){
    for(let j=1;j<rows.length;j++){
      const [y,r]=rows[j-1],[h,s,dye]=rows[j];
      for(let i=0;i<n;i++){
        const a=offset+i*tau/n,b=a+tau/n;
        quad(polar(x,y,z,r,a),polar(x,y,z,r,b),polar(x,h,z,s,b),polar(x,h,z,s,a),dye);
      }
    }
  }
  function windows(x,z,y,r,n,height,octagon=false){
    for(let i=0;i<n;i++){
      const dir=(i+.5)*tau/n;
      const sample=(u,v)=>{
        const a=dir+(u-.5)*tau*.415/n;
        const depth=octagon?r*cos(tau/16)/cos(a-Math.round(a*8/tau)*tau/8):r;
        return polar(x,y+height*v,z,depth,a);
      };
      for(let j=0;j<4;j++){
        const l=j/4,u=l+.25;
        quad(sample(l,.38*(1-sin(Math.PI*l))),sample(u,.38*(1-sin(Math.PI*u))),
          sample(u,1),sample(l,1),i%7===3?0x84edef:light);
      }
    }
  }
  function cupola(x,y,z,r,main=false){
    const shell=curve(main?10:6,t=>[y-r*.895*cos(t*tau/4),r*.989*sin(t*tau/4),main?iznik:cobalt]);
    const drum=main?.281:.189;
    turn(x,z,main?32:16,[...shell,[y+.044,1.014*r,brass],[y+.076,.927*r,light],
      [y+drum,.927*r,night],[y+drum+.033,1.035*r,brass],[3.207,.988*r,cobalt]]);
    const tip=y-.895*r;
    turn(x,z,8,[[tip-.181*r,0],[tip-.077*r,r*.098,light],[tip+.029*r,.169*r,brass]]);
    windows(x,z,y+.097,r*.94,main?26:12,drum-.108);
  }
  // Cut stone terraces viewed from below.
  turn(0,0,8,[[2.974,0],[2.974,1.358,night],[3.007,1.411,brass],
    [3.213,1.411,cobalt],[3.247,1.448,light],[3.292,1.448,night],[3.292,0,iznik]],tau/16);
  windows(0,0,3.036,1.418,56,.137,true);
  for(let j=0;j<16;j++){
    if(j%4===1)continue;
    const a=j*tau/16,[x,,z]=polar(0,0,0,1.192,a);
    const y=2.803-.123*noise(j+97);
    turn(x,z,10,[[y-.155,0],[y-.1,.096,brass],[y,.134,iznik],[y+.036,.143,light],
      [y+.055,.123,brass],[3.074,.123,night]]);
    windows(x,z,y+.076,.125,10,.092);
  }
  cupola(0,2.552,0,.671,true);
  for(let i=0;i<4;i++){
    const a=i*tau/4;
    cupola(.836*sin(a),2.794,.836*cos(a),.287);
    const [x,,z]=polar(0,0,0,1.154,a+towerAngle),tip=1.243+.21*(i%2);
    turn(x,z,12,[[tip,0],[tip+.106,.024,light],[tip+.377,.082,iznik],
      [tip+.411,.084,brass],[1.851,.067,cobalt],[1.855,.14,light],
      [1.891,.141,brass],[1.978,.078,iznik],[2.34,.082,cobalt],
      [2.35,.141,light],[2.407,.14,brass],[2.515,.093,iznik],
      [2.879,.106,cobalt],[2.934,.146,brass],[3.127,.145,night]]);
    windows(x,z,2.537,.107,9,.24);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(points,3));
  g.setAttribute("color",new Float32BufferAttribute(colors,3));
  g.computeVertexNormals();
  const mat=new MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:true,side:DoubleSide,
    polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:2,toneMapped:false});
  mat.forceSinglePass=true;
  mat.customProgramCacheKey=()=>"mirror-city-1";
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    const shared="uniform vec4 lmState; uniform float lmTime,lmCalm; varying vec3 enamelNormal,enamelPoint;\n";
    shader.vertexShader=shared+mirrorMotion+shader.vertexShader.replace("#include <begin_vertex>",`
      #include <begin_vertex>
      transformed=mirrorPoint(position);
      transformed.y=mix(.577,transformed.y,smoothstep(0.,1.,lmState.x));
      enamelPoint=position;
      enamelNormal=normalMatrix*normal;`);
    shader.fragmentShader=shared+shader.fragmentShader.replace("#include <opaque_fragment>",`
      float rise=smoothstep(.07,.92,lmState.x);
      if(rise<.01)discard;
      vec3 n=normalize(enamelNormal);
      float grazing=pow(1.-abs(n.z),2.);
      float leaf=smoothstep(.30,.86,outgoingLight.r);
      float side=.217+.722*max(0.,dot(n,normalize(vec3(-.68,.48,.61))));
      float ripple=.5+.5*cos(21.*enamelPoint.y-1.43*lmTime);
      // Gold scallops on the central dome, with a second ring of small stars.
      float a=atan(enamelPoint.x,enamelPoint.z),y=enamelPoint.y;
      float rim=2.318+.081*cos(16.*a);
      float gold=exp(-abs(y-rim)*109.)+.72*exp(-abs(y-rim-.053)*127.);
      gold+=.73*exp(-abs(y-2.147)*111.)*smoothstep(.63,.97,cos(16.*a));
      gold*=1.-smoothstep(.64,.72,length(enamelPoint.xz));
      float fleck=fract(sin(dot(floor(enamelPoint*87.),vec3(18.54,61.59,7.314)))*3957.221);
      float flare=smoothstep(.984,1.,fleck)*ripple;
      float edge=pow(.5+.5*cos(38.*y+2.*sin(8.*a)),7.);
      float shine=.5+.5*cos(8.*a-.73*lmTime+y*.375);
      outgoingLight*=side*.81+leaf*(.53+.48*ripple);
      outgoingLight+=vec3(.035,.176,.263)*shine*edge*(1.-leaf);
      outgoingLight+=vec3(.02,.263,.53)*grazing+vec3(.006,.021,.049)*ripple;
      outgoingLight+=vec3(1.5,.615,.122)*(gold+flare);
      diffuseColor.a=rise*min(.94,.52+.23*leaf+.17*grazing+.131*ripple+.063*shine);
      #include <opaque_fragment>`);
  };
  const mesh=new Mesh(g,mat);
  mesh.name="镜池 · 倒悬穹顶";
  mesh.renderOrder=1;mesh.raycast=()=>{};
  mesh.userData.sceneShadowCaster=false;
  mesh.userData.sceneShadowReceiver=false;
  return mesh;
}

function invertedCity(line,star){
  const rim=3.224;
  // An octagonal island, seen from beneath. The silhouette is drawn by
  // bearings shared by drum, arches, half-domes and the four corner towers.
  line(ring(0,rim,0,1.42,8,tau/16),gold,.019,.63);
  line(ring(0,rim+.074,0,1.489,8,tau/16),blue,.013,.57);
  line(stepStar(0,rim+.087,0,1.483,8),gold,.009,.57);
  line(ring(0,.724,0,1.375,64),blue,.019,.72);
  line(stepStar(0,.746,0,1.531,8),gold,.014,.66);
  for(let i=0;i<8;i++){
    const a=i*tau/8;
    const [x,y,z]=polar(0,rim,0,1.303,a);
    star(x,y,z,.109,gold);
    line([polar(0,.753,0,1.352,a),[x,y,z]],blue,.006,.242);
    for(let k=0;k<3;k++){
      const start=a-tau/16+k*tau/24;
      const left=polar(0,rim,0,1.421,start),right=polar(0,rim,0,1.421,start+tau/24);
      line(curve(8,t=>[left[0]+(right[0]-left[0])*t,rim-.249+.188*sin(Math.PI*t),
        left[2]+(right[2]-left[2])*t]),gold,.008,.48);
      line([left,[left[0],rim-.247,left[2]]],pearl,.009,.68);
    }
  }
  function dome(x,y,z,r,major){
    line(ring(x,y,z,r),gold,.016,.86);
    line(ring(x,y+.087,z,r*1.046),blue,.009,.69);
    const n=major?16:7;
    for(let k=0;k<n;k++){
      const a=k*tau/n;
      line(curve(9,t=>polar(x,y-r*.909*sin(t*tau/4),z,r*cos(t*tau/4),a)),k%2?gold:pearl,major?.011:.008,.69);
      line([polar(x,y,z,r,a),polar(x,y+.279,z,r,a)],blue,.007,.41);
    }
    const end=y-.906*r;
    line([[x,end,z],[x,end-.281*r,z]],pearl,.012,.94);
    star(x,end-.281*r,z,major?.217:.064,pearl);
  }
  dome(0,2.552,0,.671,true);
  for(let k=0;k<4;k++){
    const a=k*tau/4;
    dome(.836*sin(a),2.794,.836*cos(a),.287,false);
    const [x,,z]=polar(0,0,0,1.154,a+towerAngle);
    const tip=1.243+.21*(k%2);
    line([[x,.886,z],[x,tip,z]],blue,.009,.53);
    line(ring(x,.887,z,.148,22),pearl,.006,.55);
    for(const y of [2.351,1.854]){
      line(ring(x,y,z,.143,12),gold,.009,.861);
      line(ring(x,y+.069,z,.091,12),blue,.008,.94);
    }
    for(const s of [-1,1])line([[x+.058*s,rim,z],[x+.049*s,tip+.397,z],[x,tip,z]],gold,.014,.81);
    line([[x,tip,z-.058],[x,tip+.421,z-.061],[x,rim,z-.061]],blue,.008,.57);
    star(x,tip,z,.162,pearl);
  }
  // An illuminated crescent hangs below the central dome.
  for(const arch of [.134,.101])line(curve(23,t=>{
    const a=(t-.5)*tau*.749;
    return [arch*cos(a)+(arch<.11?-.041:0),1.568+arch*sin(a),0];
  }),pearl,.016,.89);
  star(-.121,1.564,0,.133,gold);
}

function meridian(line,star){
  // A brass meridian projected into the volume above the inlaid floor.
  // All declination arcs share a centre and meet the pole star.
  const r=4.638,base=.171;
  const point=(angle,tilt)=>[r*cos(angle)*sin(tilt),base+r*sin(angle),r*cos(angle)*cos(tilt)];
  for(const angle of [-.87,-.44,0,.44,.87]){
    line(curve(62,t=>point(t*Math.PI,angle)),angle===0?pearl:blue,angle===0?.024:.014,angle===0?.757:.436);
    for(let k=1;k<12;k++){
      const bearing=k*Math.PI/12;
      const [x,y,z]=point(bearing,angle);
      if(angle===0||k%3===0)star(x,y,z,angle===0?.181:.091,angle===0?gold:blue);
      const length=k%3?.083:.227;
      line([[x,y,z],[x+length,y,z]],gold,.012,.649);
    }
  }
  for(const h of [.57,.919,1.274]){
    line(curve(26,t=>point(h,t*1.74-.87)),blue,.011,.463);
    line(curve(26,t=>point(Math.PI-h,t*1.74-.87)),blue,.011,.463);
  }
  // Visible without illegible text, even viewed obliquely across the room.
  const stars=[[-3.01,2.68,-1.183],[-2.369,3.06,-1.317],[-1.85,3.692,-1.55],
    [-.93,3.458,-1.484],[-.187,3.866,-1.153],[.226,3.29,-.819],[-.512,2.876,-.81],[-.93,3.458,-1.484]];
  line(stars,gold,.022,.921);
  for(const [x,y,z]of stars.slice(0,-1))star(x,y,z,.236,pearl);
}

function omens(line,star){
  const y=3.86,z=-.773;
  for(const r of [1.648,1.96])line(ring(0,y,z,r,64),r<1.8?blue:gold,.016,.74);
  for(let k=0;k<12;k++){
    const a=tau*k/12;
    const [x,,v]=polar(0,y,z,1.859,a);
    star(x,y,v,.215,gold);
    line([[x,y,v],[x,3.424,v]],gold,.009,.619);
    line(stepStar(x,3.424,v,.135,4).map(([u,,p])=>[u,3.424+p-v,v]),teal,.011,.693);
    line(curve(24,t=>polar(0,y+1.728*t,z,1.86*Math.sqrt(1-t*t),a)),blue,.011,.643);
    star(...polar(0,y+.965,z,1.53,a),.124,pearl);
  }
  star(0,5.586,z,.474,blue);
  line(stepStar(0,y,z,1.656,12),gold,.016,.82);
  for(let i=0;i<68;i++){
    const h=noise(i*71)*1.71,a=noise(i*31)*tau;
    star(...polar(0,y+h,z,1.788*Math.sqrt(1-(h/1.71)**2),a),.061+.062*noise(i*11),i%3?blue:pearl);
  }
}

function silverGallery(line,star){
  // Reflected light makes a row of pointed arches over the aisle. Their
  // springing line stays clear of the playable headroom below.
  for(const z of [-3,-1,1,3]){
    for(const sign of [-1,1]){
      line(curve(23,t=>[sign*4.112*(1-t*t),2.79+1.081*t-.28*sin(t*Math.PI),z]),gold,.012,.62);
      line(curve(16,t=>[sign*4.112*(1-t*t),2.783+.834*t-.21*sin(t*Math.PI),z]),teal,.008,.553);
      star(4.112*sign,2.79,z,.31,gold);
    }
    line([[0,3.864,z],[0,3.278,z]],gold,.014,.78);
    line(stepStar(0,3.084,z,.221,8).map(([x,,v])=>[x,3.084+v-z,z]),pearl,.011,.86);
    star(0,3.084,z,.253,pearl);
  }
}

export function drawProjection(id,line,star){
  if(id==="watermirror")invertedCity(line,star);
  if(id==="rector")meridian(line,star);
  if(id==="oracle")omens(line,star);
  if(id==="lamps")silverGallery(line,star);
}
