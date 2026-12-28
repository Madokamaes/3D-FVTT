import { Group, Mesh } from "three";
import { castBronze } from "./sophia-carvings.js";
import { mountCarvings } from "./city-exteriors.js";
import { Carving, decoration, noise, tau } from "./city-craft.js";
import { crossing, lead as sheetLead, plateWriter } from "./city-dome-finish.js";

// Cells relative to the crossing. The three recesses terminate behind the
// native doors. There is no second nave, set of galleries or lamp rig here.
const {sin,cos,PI}=Math;
const lime=0xeadbbe,stone=0xc9b69c,brick=0xa46752,rose=0xb58067,
  shade=0x543a31,lead=0x849190,dark=0x526165,gold=0xe4b155,bronze=0xab8457;

function stoneUV(geometry) {
  // Feed the scan and its normal map exactly the same projection. Pick
  // the major face of a drum rather than stretching the corner diagonals.
  const {position:p,normal:n,uv}=geometry.attributes;
  for(let i=0;i<p.count;i++){
    const top=Math.abs(n.getY(i))>.74;
    const u=top || Math.abs(n.getZ(i))>=Math.abs(n.getX(i))?p.getX(i):p.getZ(i);
    uv.setXY(i,u*.205,(top?p.getZ(i):-p.getY(i))*.205);
  }
}

// Repeat the existing city scans in metres across adjacent bays. The baked
// colours carry the broad changes in brick firing, limewash and water stains.
function masonry(draw,source,sky) {
  const mesh=draw.mesh("Sophia masonry",{roughness:.87});
  const firedBrick=source.getObjectByName("City_Vault_74")?.material;
  const brickMap=firedBrick?.map;
  const limeMap=source.getObjectByName("City_Vault_46")?.material?.map;
  if(!brickMap || !limeMap)return mesh;
  stoneUV(mesh.geometry);
  if(firedBrick.normalMap){
    mesh.material.normalMap=firedBrick.normalMap;
    mesh.material.normalScale.copy(firedBrick.normalScale).multiplyScalar(1.47);
  }
  mesh.material.onBeforeCompile=shader=>{
    shader.uniforms.apseNight=sky.lamps;
    Object.assign(shader.uniforms,{basilicaBrick:{value:brickMap},basilicaLime:{value:limeMap}});
    shader.vertexShader="varying vec3 ashlarPos; varying vec2 ashlarUV;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nashlarPos=position;ashlarUV=uv;");
    shader.fragmentShader=`varying vec3 ashlarPos; varying vec2 ashlarUV;
      uniform sampler2D basilicaBrick,basilicaLime;
      uniform float apseNight;
    `+shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
      vec3 p=ashlarPos;
      vec3 mortar=texture2D(basilicaBrick,ashlarUV).rgb;
      vec3 wash=texture2D(basilicaLime,ashlarUV*vec2(.454,.224)).rgb;
      // Irregular brick lifts separated by stretcher courses. Horizontal
      // joints use a constant world scale through the whole outer shell.
      float fired=smoothstep(.15,.225,vColor.r-vColor.g)*smoothstep(.09,.237,vColor.r);
      float pixel=max(.0001,fwidth(p.y));
      float detail=1.-smoothstep(.048,.245,pixel);
      vec2 stoneUV=vec2(ashlarUV.x*4.71,p.y);
      float row=floor(stoneUV.y*2.26);
      float bed=abs(fract(stoneUV.y*2.26+.5)-.5);
      float joint=abs(fract(stoneUV.x*.97+.5*mod(row,2.)+.07*sin(row*7.))-.5);
      float blockSeam=(1.-smoothstep(.006,.034+pixel*.82,min(joint*1.74,bed)))*detail;
      float blockShade=fract(sin(dot(floor(vec2(stoneUV.x*.97+.5*mod(row,2.)+.57, row)),
        vec2(23.17,51.74)))*317.62);
      float course=abs(fract((p.y+.144)*.72)-.5);
      float bond=1.-smoothstep(.048,.077+.45*pixel,course);
      float fillet=(1.-smoothstep(.005,.022+.45*pixel,abs(course-.093)))*detail;
      vec3 chalk=diffuseColor.rgb*(.651+wash*1.129);
      chalk*=.937+.103*blockShade*detail-.239*blockSeam;
      vec3 clay=diffuseColor.rgb*(.325+mortar*vec3(2.216,4.15,4.9));
      float lift=.13*floor(p.y*.72+.5);
      float age=.5+.28*sin(.813*stoneUV.x+lift*24.)+.22*sin(8.16*lift+stoneUV.x*.42);
      clay*=mix(vec3(.951,.783,.71),vec3(1.04,1.072,1.19),age);
      clay=mix(clay,vec3(.67,.483,.30)*(.855+.48*wash),.64*bond+.52*fillet);
      vec3 face=mix(chalk,clay,fired);
      float worn=smoothstep(.127,.514,wash.g)*fired;
      face=mix(face,vec3(.69,.503,.333),.229*worn);
      float runoff=texture2D(basilicaLime,ashlarUV*vec2(1.816,.09)).g;
      float rain=clamp(.75+.67*wash.r+.085*(runoff-.35),.68,1.19);
      float drip=p.y<3.72?3.72:p.y<7.74?7.74:p.y<8.36?8.36:p.y<10.39?10.39:
        p.y<14.09?14.09:p.y<18.53?18.53:23.39;
      float under=1.-smoothstep(.018,.44+runoff,drip-p.y);
      float damp=(1.-smoothstep(-.12,1.37+wash.g,p.y));
      float edge=1.-smoothstep(.05,.63,abs(p.y-8.49));
      diffuseColor.rgb=face*rain*(1.-.41*damp-.22*edge*fired)*(1.-.22*under);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.78,.824,.676),damp*runoff);
    `).replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
      float pores=1.-smoothstep(.027,.116,length(fwidth(ashlarPos)));
      normal=normalize(mix(nonPerturbedNormal,normal,.087+fired*(.34+.446*pores)));
      roughnessFactor=clamp(.69+.162*fired+.107*(wash.g-.28)-.156*bond*fired-.121*damp,.47,.95);
    `).replace("#include <aomap_fragment>",`#include <aomap_fragment>
      // Spill from the paired entry lamps and the vaulted vestibule.
      vec3 q=vec3(abs(p.x),p.y,p.z);
      float strength=0.;
      if(q.x<6. && q.z>20. && q.y<9.){
        vec3 delta=q-vec3(3.67,2.75,26.53);
        vec3 inner=q-vec3(1.46,2.68,22.23);
        strength=1.97/(.89+dot(delta,delta))+
            1.38/(.88+dot(inner,inner))*(1.-smoothstep(1.89,2.22,q.x));
      }else if(q.x>16. && q.x<23.5 && abs(q.z-8.5)<3.8 && q.y<5.4){
        vec3 delta=vec3(q.x-20.68,q.y-2.31,abs(q.z-8.5)-1.06);
        strength=.76/(1.06+dot(delta,delta));
      }
      totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.486,.137)*strength*(.172+.949*apseNight);
    `);
  };
  return mesh;
}

// u counts standing seams, v counts staggered courses. Use a broad, brushed
// reflection with a narrower rolled edge. Integrate the joints as they become
// subpixel, instead of leaving a bright moire across the main dome.
function metal(draw,source,sky) {
  const mesh=draw.mesh("Sophia sheet lead",{metalness:.58,roughness:.49});
  const mark=plateWriter(mesh.geometry);
  for(const {first,n,steps,bays,rows,finish} of draw.caps){
    for(let j=0;j<=steps;j++)for(let i=0;i<=n;i++){
      const k=first+j*(n+1)+i;
      if(j===steps)mesh.geometry.attributes.normal.setXYZ(k,0,1,0);
      mark(k,i*bays/n,j*rows/steps,sin(j*PI/(2*steps)),finish);
    }
  }
  // The aisle and buttress covers have a straight fall line. Leave the
  // angular layout of the domes, turrets and their drums untouched.
  for(const [first,finish] of draw.sheets){
    const {position:p}=mesh.geometry.attributes;
    const slope=Math.abs(p.getY(first)-p.getY(first+2));
    const low=Math.min(p.getY(first),p.getY(first+2));
    for(let i=first;i<first+4;i++){
      const x=p.getX(i),z=p.getZ(i),h=p.getY(i)-low;
      const u=slope?(z+26)/.84:(x+26)/.81;
      const v=slope?(23-Math.abs(x)+.43*h)/1.33:(z+26)/1.61;
      mark(i,u,v,slope?.08+.61*h/slope:.44,finish);
    }
  }
  const scan=source.getObjectByName("City_Vault_79")?.material?.map;
  if(!scan)return mesh;
  mesh.material.onBeforeCompile=shader=>{
    shader.uniforms.leadScan={value:scan};
    shader.uniforms.roofDusk=sky;
    shader.uniforms.roofNight=sky.dark;
    shader.vertexShader="varying vec2 leadUV;varying vec3 roofPos;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nleadUV=uv;roofPos=position;");
    shader.fragmentShader=`varying vec2 leadUV;varying vec3 roofPos;uniform sampler2D leadScan;
      uniform float roofDusk,roofNight;
    `+shader.fragmentShader.replace("#include <metalnessmap_fragment>",`#include <metalnessmap_fragment>
      if(vRoofSheet.w<.5){
        vec2 u=leadUV;
        vec2 w=max(fwidth(u),vec2(.001));
        float bay=floor(u.x);
        float scale=mix(fract(sin(bay*13.741+1.86)*4754.21),.5,smoothstep(.18,.67,w.x));
        float seam=abs(fract(u.x+.5)-.5);
        float course=abs(fract(u.y+.5*mod(bay,2.))-.5);
        float edge=(1.-smoothstep(.0,.055+w.x*.55,seam))*(1.-smoothstep(.15,.78,w.x));
        float lap=(1.-smoothstep(.002,.023+w.y*.55,course))*(1.-smoothstep(.08,.38,w.y));
        vec3 stain=texture2D(leadScan,(roofPos.xz+roofPos.y*vec2(.31,-.45))*.12).rgb;
        float patina=clamp(.21+stain.g*.81+.17*scale,0.,1.);
        vec3 aged=diffuseColor.rgb*(.72+.28*scale+.4*stain);
        aged=mix(aged,vec3(.17,.304,.282),.27*patina);
        // Narrow contact shadows where a drum or crossing meets an aisle.
        vec2 at=abs(roofPos.xz);
        float foot=min(length(at-vec2(8.8,16.54))-4.,length(vec2(at.x,at.y-9.94))-9.23);
        foot=min(foot,max(at.x-10.42,at.y-10.25));
        float under=(1.-smoothstep(10.55,11.5,roofPos.y))*(1.-smoothstep(0.,2.36,foot));
        float ledge=1.-smoothstep(.03,.45,abs(roofPos.y-14.28));
        diffuseColor.rgb=aged*(1.-.17*lap-.27*edge)*(1.-.47*under-.16*ledge);
        metalnessFactor=.48+.13*edge;
        roughnessFactor=.35+.19*patina-.085*edge;
      }
    `).replace("#include <aomap_fragment>",`#include <aomap_fragment>
      vec3 skyFacing=inverseTransformDirection(normal,viewMatrix);
      vec3 skylight=mix(vec3(.21,.26,.29),vec3(.025,.046,.086),roofNight);
      vec3 candle=vec3(.22,.085,.021)*roofDusk*exp(-.39*abs(roofPos.y-23.8));
      reflectedLight.indirectSpecular+=diffuseColor.rgb*(skylight*(.17+.68*max(0.,skyFacing.y))+candle)
        *(vRoofSheet.w>.5?.81:1.);
    `);
  };
  return mesh;
}

// Each arched reveal has two lancets and an oculus. Signed distances
// and a footprint in pane units keep lead lines from breaking up on
// distant drums. All glass stays opaque, including the night lights.
function clerestory(draw,night) {
  const mesh=draw.mesh("Sophia clerestory");
  mesh.material.onBeforeCompile=shader=>{
    shader.uniforms.lampHour=night;
    shader.vertexShader="varying vec2 bayUV;\n"+shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\nbayUV=uv;");
    shader.fragmentShader=`varying vec2 bayUV;uniform float lampHour;
      float leadCame(float dist,float width,float px){
        return 1.-smoothstep(max(0.,width-px),width+px,abs(dist));
      }
    `+shader.fragmentShader.replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
      vec2 q=vec2((bayUV.x-.5)*2.,bayUV.y);
      float px=max(.001,length(fwidth(q))*.42);
      float edge=length(vec2(q.x,max(0.,(q.y-.705)*3.39)));
      if(edge>1.) discard;
      float pane=(1.-smoothstep(.752-px,.77+px,edge))*smoothstep(.04-px,.066+px,q.y);
      float reveal=smoothstep(.766,.91,edge);
      float grazing=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.);
      float seed=vColor.r;
      vec3 rim=mix(vec3(.062,.042,.028),vec3(.7,.526,.318),reveal);
      float bevel=leadCame(edge-.931,.026,px);
      rim+=vec3(.21,.16,.097)*bevel;
      vec3 glass=mix(vec3(.028,.099,.128),vec3(.139,.354,.419),q.y);
      float lit=.106+.894*smoothstep(.136,.87,seed);
      float bars=.72, brass=0., ivory=0., enamel=0.;
      if(px<.15){
        // Two independent arches carry an eight-leaf wheel. The lower
        // lozenges are set on the bias with alternating jewel tones.
        vec2 cell=vec2((abs(q.x)-.388)*3.14,q.y*5.85);
        vec2 uv=vec2(cell.x+cell.y,cell.x-cell.y);
        vec2 lattice=abs(fract(uv)-.5);
        float grate=leadCame(min(lattice.x,lattice.y),.044,px*3.);
        float mosaic=mod(floor(uv.x+.5)+floor(uv.y+.5),2.);
        float teal=mod(floor(uv.x+.5)+floor(uv.y+.5)*.5,3.);
        vec3 dye=mix(vec3(.024,.145,.214),vec3(.208,.409,.443),mosaic);
        dye=mix(dye,vec3(.063,.308,.276),.47*step(1.9,teal));
        float lower=1.-smoothstep(.25,.54,vColor.g);
        float drum=smoothstep(.57,.83,vColor.g);
        float amber=1.-smoothstep(.17,.23,abs(q.y-.308)+.28*abs(q.x));
        dye=mix(dye,vec3(.581,.278,.071),.84*lower*amber*(1.-mosaic));
        dye=mix(dye,vec3(.048,.161,.253),drum*(.22+.14*seed));
        dye*=.651+.627*q.y+.234*seed;
        // Uneven mouth-blown panes catch thin streaks of sky.
        float ripple=sin(19.*q.x+2.1*sin(17.*q.y+seed*7.9))*.48+.29*sin(44.*q.x-39.*q.y);
        dye*=1.+.149*ripple*(1.-smoothstep(.009,.036,px));
        float clarity=1.-smoothstep(.019,.11,px);
        glass=mix(glass,dye,clarity);
        float lancet=length(vec2(abs(q.x)-.393,max(0.,(q.y-.548)*3.28)));
        float arch=leadCame(lancet-.348,.04,px);
        float mullion=leadCame(q.x,.047,px)*(1.-smoothstep(.511,.58,q.y));
        vec2 hub=vec2(q.x,(q.y-.776)*3.39);
        float r=length(hub);
        float wheel=1.-smoothstep(.264-px,.283+px,r);
        float petal=abs(cos(4.*atan(hub.y,hub.x+.00001)));
        float star=leadCame(r-.085-.127*petal,.024,px);
        float lozenge=abs(abs(q.x)-.389)+1.62*abs(q.y-.331);
        float boss=leadCame(lozenge-.122,.019,px)*lower;
        brass=(arch+.65*leadCame(q.y-.233,.009,px)+leadCame(r-.288,.033,px)+star*wheel+boss)*clarity;
        ivory=clamp(mullion+arch,0.,1.)*clarity;
        enamel=wheel*clarity;
        glass=mix(glass,mix(vec3(.53,.104,.039),vec3(.025,.259,.359),petal),enamel);
        bars=mix(.72,1.-.77*grate,clarity*(1.-wheel));
      }
      float aperture=clamp(1.-.74*ivory-.44*brass,0.,1.);
      glass*=bars*(.81+.36*seed+.67*grazing);
      glass*=.6+.4*(1.-smoothstep(.55,.78,edge));
      vec3 metal=mix(vec3(.73,.399,.102),vec3(.924,.786,.58),ivory);
      glass=mix(glass,metal,clamp(brass*.75+ivory*.62,0.,1.));
      roughnessFactor=mix(.73,.207+.104*seed,pane);
      metalnessFactor=.052+.46*clamp(brass,0.,1.)*pane;
      diffuseColor.rgb=mix(rim,glass,pane);
      vec3 reflection=glass*(.173+.179*q.y+.342*grazing);
      vec3 candle=mix(vec3(1.76,.759,.196),vec3(.96,.496,.224),enamel);
      totalEmissiveRadiance+=pane*(reflection*(1.-.84*lampHour)
        +lampHour*candle*bars*lit*aperture*(1.-.45*q.y));
    `);
  };
  return mesh;
}

function envelope({wall,roof,panes,trim}) {
  roof.caps=[];
  roof.sheets=[];
  function cover(tone,...box) {
    roof.box(tone,...box);
    // The top of a Carving box is the penultimate quad.
    roof.sheets.push([roof.p.length/3-8,tone===lead?sheetLead:crossing]);
  }
  function window(x,y,z,w,h,a=0) {
    const u=cos(a)*w/2,v=-sin(a)*w/2,light=.055+.95*noise(x*27+z*17+y)**1.65;
    panes.face([light,y<3?.17:y>10?.91:.53,1],[x-u,y,z-v],[x+u,y,z+v],[x+u,y+h,z+v],[x-u,y+h,z-v]);
  }
  function aisleBay(x,y,z,w,h,a){
    window(x,y,z,w,h,a);
    const side=cos(a),forward=sin(a),rise=y+h*.705,r=w*.363;
    const column=(tone,u,v,offset,width,height,d)=>
      wall.box(tone,x+u*side+offset*forward,v,z-u*forward+offset*side,width,height,d,a);
    arch(x,rise,z,r,h*.212,.129,.176,a,9);
    for(const s of [-1,1]){
      column(stone,s*(r+.068),y+.367*h,.058,.138,.68*h,.237);
      column(lime,s*(r+.066),rise-.019,.094,.213,.11,.243);
      column(shade,s*(r-.014),y+.38*h,.023,.035,.67*h,.042);
    }
    column(lime,0,y+.032*h,.085,w+.11,.132,.403);
    column(stone,0,y-.048,.021,w-.04,.142,.29);
  }
  // A projecting archivolt with a shaded inner return. Each course remains
  // readable from the market even when the panes are only a few pixels tall.
  function arch(x,y,z,r,rise,band,depth,a=0,n=12) {
    const pt=(i,b,t)=>{
      const w=(r+b)*cos(i*PI/n);
      return [x+w*cos(a)+t*sin(a),y+(rise+b)*sin(i*PI/n),z-w*sin(a)+t*cos(a)];
    };
    for(let i=0;i<n;i++){
      wall.face(i%3?lime:rose,pt(i,0,depth),pt(i,band,depth),pt(i+1,band,depth),pt(i+1,0,depth));
      wall.face(shade,pt(i,0,0),pt(i,0,depth),pt(i+1,0,depth),pt(i+1,0,0));
      wall.face(stone,pt(i,band,0),pt(i,band,depth),pt(i+1,band,depth),pt(i+1,band,0));
    }
  }
  // A curved drum and its cap share the same angular bays. A half cap runs
  // away from the nave, leaving its straight edge embedded in the crossing.
  // Each meridian has its own UV at the crown. The final row has only
  // one real triangle per sector since the two upper corners coincide.
  function crown(n){
    const a=roof.indices,start=a.length-6*n;
    for(let k=0;k<n;k++)a.copyWithin(start+3*k,start+6*k,start+6*k+3);
    a.length-=3*n;
  }
  function dome(x,z,base,y,r,h,bays,half=0) {
    const start=half>0?PI:0,span=half?PI:tau;
    const n=bays*2,steps=r>6?12:8;
    const ring=(shape,tint,profile)=>shape.grid(n,profile.length-1,tint,(u,v,i,j)=>{
      const a=start+span*u,[height,radius]=profile[j];
      return [x+radius*cos(a),height,z-radius*sin(a)];
    });
    ring(wall,brick,[[base,r*.946],[y-.29,r*.946]]);
    ring(wall,lime,[[base+.09,r*.974],[base+.38,r*.974],[base+.47,r*.946]]);
    ring(wall,stone,[[y-.54,r*.946],[y-.36,r*.987],[y-.24,r*.987]]);
    ring(roof,dark,[[y-.26,r*.97],[y-.15,r*1.015],[y,r*1.015],[y,r]]);
    ring(trim,r>6?gold:bronze,[[y-.22,r*1.016],[y-.13,r*1.016]]);
    ring(trim,bronze,[[base+.402,.974*r],[base+.49,.961*r]]);
    ring(wall,lime,[[y-.637,.946*r],[y-.56,.974*r],[y-.523,.974*r]]);
    for(let i=0;i<bays;i++){
      const a=start+span*(i+.5)/bays;
      const radius=.951*r, w=Math.min(r*span/bays*.68,1.46);
      window(x+radius*cos(a),base+.53,z-radius*sin(a),w,y-base-1.09,a+PI/2);
      const t=start+span*i/bays;
      const post=(tint,v,offset,w,h,d)=>wall.box(tint,x+r*offset*cos(t),v,z-r*offset*sin(t),d,h,w,t);
      post(i%2?rose:stone,(y+base)*.5,.954,r<6?.281:.417,y-base-.39,r<6?.255:.423);
      post(lime,y-.743,.969,r<6?.364:.545,.219,r<6?.317:.459);
      if(r>6)post(stone,base+.621,.961,.506,.251,.425);
    }
    roof.caps.push({first:roof.p.length/3,n,steps,bays,rows:r>10?9.15:r>6?7.92:4.08,
      finish:r>10?crossing:sheetLead});
    roof.grid(n,steps,lead,(u,v)=>{
      const a=start+span*u,t=v*PI/2;
      return [x+r*cos(t)*cos(a),y+h*sin(t),z-r*cos(t)*sin(a)];
    });
    crown(n);
    // Elevate each rolled ridge past the cap's facets. Less gilding
    // on the subsidiary domes keeps the crossing legible at distance.
    for(let i=0;i<bays;i++){
      const a=start+span*i/bays,major=i%(r>10?5:r>6?3:7)===0;
      const width=major?(r>10?.121:r>6?.103:.067):r>6?.062:.042;
      const ridge=major?(r>10?gold:0xc99a54):r>10?0xb19d76:0x92a59e;
      trim.grid(2,steps,ridge,(u,v)=>{
        const t=v*1.49,d=(u*2-1)*width*(1-.38*v);
        const lip=(1-Math.abs(2*u-1))*width*(major?1.12:.75);
        const R=(r+.018+lip)*cos(t);
        return [x+R*cos(a)-d*sin(a),y+(h+.019+lip)*sin(t),z-R*sin(a)-d*cos(a)];
      });
    }
    if(!half){
      const scale=r>10?1:.47;
      trim.lathe(bronze,x,y+h-.135,z,[[0,1.322],[.149,.808],[.231,.551]].map(([h,r])=>[h*scale,r*scale]),bays);
      if(r>10)trim.torus(gold,x,y+h+.113,z,.659,.066,28,5);
      trim.lathe(gold,x,y+h-.11,z,[[0,.61],[.24,.27],[.53,.42],[.81,.18],[1.97,.035]].map(([h,r])=>[h*scale,r*scale]),12);
    }
  }

  function turret(x,y,z,profile) {
    roof.caps.push({first:roof.p.length/3,n:8,steps:profile.length-1,bays:16,rows:2.36,finish:sheetLead});
    roof.lathe(lead,x,y,z,profile,8);
    if(profile.at(-1)[1]===0)crown(8);
  }

  // The vestibule returns stop just beyond the landing. Door leaves remain
  // entirely under Foundry's control, including their open/closed state.
  for(const side of [-1,1]){
    const front=side===1,z=front?25:-23;
    const gap=front?2:0;
    for(const s of [-1,1])wall.box(rose,(10.5+gap/2)*s,4.28,z,21-gap,8.56,.64);
    if(front)wall.box(rose,0,6.19,z,4,4.78,.64);
    for(let i=-6;i<=6;i++){
      if(front && Math.abs(i)<2)continue;
      aisleBay(i*3,4.25,z+side*.36,1.75,3.18,front?0:PI);
      aisleBay(i*3,.65,z+side*.36,1.47,2.53,front?0:PI);
    }
    for(const y of [3.86,7.85,8.43])wall.box(lime,0,y,z,42.91,.18,1.09);
    for(let k=-7;k<=7;k++){
      if(front && Math.abs(k)<2)continue;
      const u=k*3-Math.sign(k)*1.5;
      wall.box(stone,u,3.94,z+side*.39,.43,7.88,.53);
      wall.box(lime,u,.54,z+side*.43,.65,1.08,.71);
    }
    const x=side*21;
    for(const [lo,hi] of [[-23,7],[10,25]])wall.box(rose,x,4.28,(lo+hi)/2,.64,8.56,hi-lo);
    wall.box(rose,x,5.78,8.5,.64,5.56,3);
    for(const y of [3.55,7.86,8.43])wall.box(lime,x,y,1,1,.17,48.7);
    for(const t of [-15,-12,-7,-4,-1,3,6,12,14,19,21])
      for(const y of [.66,4.15])aisleBay(side*21.37,y,t,1.49,2.83,side*PI/2);
    for(const t of [-18,-10,1,16,23]){
      wall.box(brick,side*22.02,4.5,t,1.96,9,2.06);
      wall.box(stone,side*22.02,.45,t,2.09,.9,2.18);
      wall.box(lime,side*22.02,8.98,t,2.17,.27,2.26);
      cover(dark,side*22.02,9.21,t,2.23,.21,2.31);
    }
    // Wide sloping aisle shields and the returns of the narthex.
    roof.sheets.push([roof.p.length/3,sheetLead]);
    roof.face(lead,[side*21.66,8.64,-23.6],[side*21.66,8.64,25.6],[side*9.85,10.42,25.6],[side*9.85,10.42,-23.6]);
    roof.box(dark,side*21.43,8.57,1,.49,.22,49.2);
    for(const t of [-23.55,25.55]){
      wall.face(brick,[side*21.64,8.49,t],[side*21.64,8.64,t],[side*9.85,10.42,t],[side*9.85,8.49,t]);
    }
    for(const t of [-23.6,25.6])trim.rod(dark,[side*21.68,8.67,t],[side*9.84,10.46,t],.078,5);
  }
  wall.box(brick,0,9.39,1,19.71,1.86,49.1);
  cover(lead,0,10.43,1,19.99,.24,49.23);
  // Framed imperial portal, upper triplet and low processional gallery.
  for(const side of [-1,1]){
    wall.box(rose,side*3.67,5.19,25.35,1.34,10.38,1.14);
    for(const y of [.49,3.92,7.77,10.27])wall.box(lime,side*3.67,y,25.51,1.59,.35,1.36);
    wall.box(stone,side*2.48,2.04,25.63,.53,4.08,.74);
    wall.box(lime,side*2.49,3.95,25.72,.91,.46,1.03);
    for(const z of [-10.2,10.21]) {
      // Cap the sloping returns and bring the four main piers down to
      // the outer aisle, where their load is legible from the harbour.
      wall.box(rose,side*20.13,9.75,z,2.11,2.41,4.37);
      wall.box(stone,side*20.13,10.67,z,2.55,.25,4.69);
      cover(dark,side*20.13,10.94,z,2.67,.36,4.87);
    }
    for(const z of [-18.1,16.1]){
      wall.box(rose,side*17.58,9.83,z,5.78,1.83,6.33);
      wall.box(lime,side*17.58,10.56,z,6.11,.28,6.67);
      turret(side*17.58,10.62,z,[[0,3.97],[.37,3.61],[1.04,2.14],[1.58,.42],[1.65,0]]);
      trim.lathe(gold,side*17.58,12.22,z,[[0,.21],[.84,.042]],8);
    }
    for(let i=-2;i<=2;i++){
      const t=i*3.09;
      arch(side*17.35,10.78,t,1.31,1.31,.26,.46,side*PI/2,8);
      window(side*17.39,9.74,t,2.23,2.19,side*PI/2);
    }
    wall.box(brick,side*15.96,10.54,0,2.8,3.51,15.6);
    wall.box(lime,side*15.99,12.37,0,3.27,.29,15.97);
    cover(dark,side*15.99,12.56,0,3.52,.26,16.2);
  }
  arch(0,4.11,25.5,2.29,2.08,.58,.66,0,15);
  wall.box(stone,0,7.11,25.59,8.17,.33,.81);
  wall.box(lime,0,10.39,25.71,8.68,.3,1.32);
  cover(dark,0,10.67,25.31,8.91,.29,2.74);
  for(const x of [-1.76,0,1.76])window(x,7.36,25.68,1.46,2.78);
  // Bronze sun disc on the recessed tympanum above the entrance lintel.
  for(let i=0;i<15;i++){
    const edge=j=>[2.3*cos(j*PI/15),4.085+2.1*sin(j*PI/15),25.59];
    wall.face(0x496260,[0,4.08,25.59],edge(i),edge(i+1));
  }
  for(let i=0;i<16;i++){
    const ray=(t,r)=>[r*cos(t*tau/16),5.03+r*sin(t*tau/16),25.79];
    trim.face(gold,ray(i-.5,.39),ray(i,.88),ray(i+.5,.39),[0,5.03,25.79]);
  }
  for(const [x,z,w,d,h] of [[0,21,4.17,.35,3.8],[19,8.5,.35,3.21,3],[-19,8.5,.35,3.21,3]]){
    wall.box(shade,x?x*17/19:0,h/2,z,w,h,d);
    const side=Math.sign(x);
    for(const s of [-1,1])wall.box(brick,x||s*2.06,h/2,z+(x?1.57*s:1.98),x?4.12:.18,h,x?.18:4.09);
    wall.box(stone,x,h,z+(side?0:2),4.21,.19,side?3.24:4.22);
    wall.box(stone,x,.02,z+(side?0:2),4.21,.05,side?3.24:4.22);
    for(const s of [-1,1])wall.box(lime,side?side*21.32:s*2.24,h*.52,side?8.5+s*1.74:25.32,.61,h*1.04,.69);
    wall.box(stone,side?side*21.38:0,h+.12,side?8.5:25.35,side?.86:5.31,.34,side?4.32:.93);
  }
  // Crossing, great lunettes, descending piers and four stair turrets.
  wall.box(brick,0,14.95,0,20.88,11.9,20.54);
  for(const s of [-1,1]){
    const x=s*10.565;
    for(let j=-4;j<=4;j++){
      window(x,11.32,j*1.9,1.24,3.82,s*PI/2);
      window(x,15.53,j*1.9,1.14,Math.sqrt(8.7**2-(j*1.9)**2)*.56,s*PI/2);
    }
    for(const y of [10.92,15.24])wall.box(lime,x,y,0,.7,.26,20.42);
    arch(x,14.56,0,9.3,5.91,.63,.49,s*PI/2,24);
    for(const t of [-1,1]){
      const z=t*10.21;
      wall.box(brick,x,15.48,z,3.63,13.62,3.71);
      for(const [y,w,h] of [[11,3.95,.31],[18.54,3.82,.26],[21.91,3.99,.39]])
        wall.box(lime,x,y,z,w,h,w);
      window(x,18.97,z+1.91*t,1.42,2.43);
      for(const side of [-1,1])wall.box(stone,x+side*1.42,16.66,z+t*1.89,.27,10.32,.31);
      turret(x,22.1,z,[[0,2.31],[.53,1.93],[1.02,.36],[1.12,0]]);
      window(s*12.43,19.13,z,1.19,2.39,s*PI/2);
      for(const [i,a,b,low,high] of [[0,12.2,16.71,14.4,18.53],[1,16.48,20.83,10.53,14.73]]){
        const half=i?1.84:2.13;
        wall.box(i?rose:brick,s*(a+b)/2,(9+low)/2,z,b-a,low-9,2*half);
        for(const edge of [z-half,z+half])wall.face(brick,[s*a,low,edge],[s*b,low,edge],[s*a,high,edge]);
        roof.sheets.push([roof.p.length/3,crossing]);
        roof.face(dark,[s*a,high,z-half],[s*b,low,z-half],[s*b,low,z+half],[s*a,high,z+half]);
        for(const edge of [z-half,z+half])trim.rod(dark,[s*a,high,edge],[s*b,low,edge],.072,5);
        wall.box(lime,s*(a+b)/2,low-.15,z,b-a+.2,.28,half*2+.29);
        wall.box(brick,s*b,(9+low)/2,z,.45,low-8.67,2*half+.22);
      }
    }
    dome(0,9.94*s,10.17,14.28,9.75,6.67,18,s);
    for(const side of [-1,1])dome(8.8*side,16.54*s,9.23,12.43,4.25,2.98,14);
  }
  dome(0,0,20.65,23.86,10.66,8.04,40);
  for(const s of [-1,1]){
    const x=s*24,z=-s*22;
    wall.box(stone,x,1.55,z,4,3.1,4);
    wall.lathe(lime,x,0,z,[[3.07,2],[5.49,1.27],[6.14,1.2],[21.73,.94],
      [22.28,1.25],[22.48,1.46],[22.84,1.59],[23.23,1.83],[23.38,1.83],[23.42,.86],[27.57,.78]],16);
    for(const [h,r] of [[5.5,1.33],[6.07,1.29],[21.55,1.07],[22.48,1.51],[23.39,1.84],[24.43,1.79],[27.29,.97]])
      wall.lathe(h>21.6?rose:brick,x,h,z,[[0,r],[.16,r],[.16,r-.17]],16);
    for(let i=0;i<16;i++){
      const a=i*tau/16;
      trim.box(bronze,x+1.68*cos(a),23.94,z+1.68*sin(a),.14,1.04,.14);
    }
    roof.lathe(dark,x,27.43,z,[[0,1.16],[.35,1.09],[5.42,.102]],16);
    trim.lathe(gold,x,32.79,z,[[0,.13],[.43,.24],[.77,.1],[1.55,.035]],8);
  }
}

export function buildSophia(frame,source,sky,parts) {
  if(!source)return;
  const wall=new Carving(),roof=new Carving(),panes=new Carving(),trim=new Carving();
  envelope({wall,roof,panes,trim});
  const exterior=new Group();
  exterior.name="Sophia exterior";
  exterior.position.set(172,0,449);
  const detail=mountCarvings(castBronze(trim,sky.lamps),parts?.bronze);
  const shell=masonry(wall,source,sky),caps=metal(roof,source,sky);
  shell.userData.sceneShadowReceiver=caps.userData.sceneShadowReceiver=true;
  exterior.add(shell,caps,clerestory(panes,sky.lamps),detail);
  // Only the load-bearing shell and roof fit the city's shadow map. The
  // relief shares the stone finish and receives that map as a backdrop.
  if(parts?.masonry){
    stoneUV(parts.masonry);
    exterior.add(decoration(new Mesh(parts.masonry,shell.material),"Sophia masonry relief"));
  }
  for(const mesh of exterior.children)mesh.userData.sealedExterior=true;
  frame.add(exterior);
  for(const mesh of source.children)if(/^City_(Nave|Vault)_/.test(mesh.name))mesh.visible=false;
  return (eye,camera,low)=>{
    const lens=(camera?.projectionMatrix.elements[5]??2.414)/2.414;
    const range=(low?116:232)*lens*(detail.visible?1.08:1);
    detail.visible=
      (eye.x-172)**2+(eye.y-17)**2+(eye.z-449)**2<range*range;
  };
}
