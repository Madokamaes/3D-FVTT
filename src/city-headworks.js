import { Carving, decoration, noise, tau } from "./city-craft.js";
import { Surface } from "./wonder-optics.js";

const z=371.74, joint=92.6, pitch=5.41, west=joint-30*pitch;
const bed=x=>19.615+.674*(joint-x)/(joint-west);
const ochre=0xc2994c,jade=0x386769,stone=0xd9bd93,dark=0x656052;
const ashlars=[0xd3c5ab,0xbfb3a1,0xd3b992,0xb69376,0xdaceb7,0xc7b497];
const pick=k=>ashlars[Math.floor(noise(k)*ashlars.length)];

// Outer voussoirs stand slightly proud of the spandrel. The sailing spans
// are elliptical so masts still pass under the centre of the channel.
function arch(m,x1,x2,base,top,rx,ry,band,depth,n) {
  const x=(x1+x2)*.5;
  const point=(i,w,d)=>[x+(rx+w)*Math.cos(i*Math.PI/n),
    base+(ry+w)*Math.sin(i*Math.PI/n),z+d];
  for(let j=0;j<n;j++){
    const h=band*(Math.abs(j-n/2)<1?1.18:1);
    const color=pick(x*12+j);
    for(const s of [-1,1]){
      const a=point(j,h,s*depth),b=point(j+1,h,s*depth);
      m.face(color,point(j,0,s*depth),a,b,point(j+1,0,s*depth));
      const p=point(j,band,s*(depth-.068)),q=point(j+1,band,s*(depth-.068));
      m.face(0xa4998a,p,[p[0],top,p[2]],[q[0],top,q[2]],q);
      m.face(0x97826a,a,b,q,p);
    }
    m.face(0x998367,point(j,0,-depth),point(j,0,depth),point(j+1,0,depth),point(j+1,0,-depth));
  }
}

function arcade(group,blocks) {
  const ash=new Carving(),alloy=new Carving(),tiles=new Carving();
  for(let i=0;i<30;i++){
    const l=west+i*pitch,x=l+pitch*.5,y=bed(x);
    ash.box(pick(i),x,y-.215,z,pitch+.002,.43,2.9);
    arch(ash,l,l+pitch,y-3.39,y-.36,2.23,2.23,.475,1.28,13);
    for(const s of [-1,1]){
      const edge=z+1.328*s;
      alloy.box(jade,x,y+.23,edge,pitch+.001,.48,.37);
      alloy.box(ochre,x,y+.506,edge,pitch+.003,.087,.48);
      for(let k=-4;k<=4;k++){
        const u=x+k*pitch/9,v=edge+s*.201;
        tiles.box(i%3?0x0b5a6b:0x1c5660,u,y+.208,v,.568,.407,.04);
        alloy.face(k%3?0xc9a455:0xf0bb5c,[u-.232,y+.21,v+s*.028],[u,y+.366,v+s*.028],
          [u+.232,y+.21,v+s*.028],[u,y+.045,v+s*.028]);
      }
      ash.box(stone,l,y-1.935,edge,.69,3.18,.46);
      alloy.box(jade,l,y-1.837,edge+s*.249,.45,2.76,.075);
      for(const h of [-3.46,-.53])alloy.box(ochre,l,y+h,edge,.87,.116,.62);
      if(i%6===0 || i===19){
        alloy.lathe(ochre,l,y,edge,[[-3.87,0],[-3.38,.45],[-.23,.46],[.12,.68],[.22,.62],[1.82,.19],[2.4,0]],10);
      }
    }
    ash.box(stone,l,y-3.655,z,1.54,.37,2.94);
    if(i>18 || i<4)alloy.lathe(jade,l,y,z,[[-5.8,.016],[-4.45,.54],[-4.2,.73],[-3.7,.61]],8);
  }
  // Two wide arches across the inlet. The east end rests on the actual
  // dock tower, leaving the workshop roofs and the walking lane clear.
  const piers=[west+4*pitch,west+11*pitch,west+17*pitch,30.5];
  for(let j=0;j<piers.length;j++){
    const x=piers[j],y=bed(x)-3.55,low=j===3?6.11:-4.45;
    if(j<3){
      const w=(piers[j+1]-x)*.5;
      arch(ash,x,piers[j+1],4.54,y-.89,w-1.17,Math.min(9.33,w-.94),1.12,1.147,27);
      for(let k=0;k<3;k++)ash.box(pick(k),x+w,y-.84+.27*k,z,w*2+.029,.28,2.44+.17*k);
    }
    for(let k=0;k<14;k++){
      const h=(y-low)/14,w=2.77-.034*k;
      ash.box(pick(k*8+j),x,low+(k+.5)*h,z,w,h+.006,w+.73);
    }
    for(const s of [-1,1]){
      ash.box(stone,x,(y+low)*.5,z+s*1.89,1.39,y-low,.83);
      alloy.box(jade,x,y-4.4,z+s*2.33,.59,7.34,.13);
      for(const h of [-8.3,-4.2,-.8])
        alloy.box(ochre,x,y+h,z+s*2.3,.93,.21,.32);
    }
    for(const h of [low+.41,y-.4,y-.92])ash.box(stone,x,h,z,3.45,.41,4.75);
    if(j!==3)ash.box(0x756858,x,-2.95,z,4.32,1.05,5.86);
  }
  // Water gate and inset bronze head-race, founded on the high bank.
  for(const s of [-1,1]){
    const p=z+s*2.47;
    ash.box(dark,west+.24,14,p,5.9,13,2.14);
    for(let k=0;k<13;k++)ash.box(pick(k+s*18),west,19.91+k*.43,p,4.7,.436,2.69);
    for(const h of [20.18,21,24.75,25.55])ash.box(stone,west,h,p,5.16,.29,3.12);
    alloy.lathe(jade,west,25.7,p,[[0,1.55],[.41,1.46],[1.13,1.21],[1.66,.57],[2,.07]],18);
    alloy.lathe(ochre,west,27.5,p,[[-.1,.27],[.35,.36],[.65,.19],[1.52,.01]],12);
    for(const q of [-1,1])alloy.box(ochre,west+q*2.41,22.96,p,.21,3.7,.75);
  }
  for(let i=0;i<2;i++){
    const a=west+2.2-4.4*i;
    for(let j=0;j<16;j++){
      const pt=(k,r,u)=>[a+u,21.35+r*Math.sin(k*Math.PI/16),z+r*Math.cos(k*Math.PI/16)];
      ash.face(pick(j),pt(j,1.29,.2),pt(j+1,1.29,.2),pt(j+1,2.24,.2),pt(j,2.24,.2));
      alloy.face(jade,pt(j,1.29,-.4),pt(j,1.29,.2),pt(j+1,1.29,.2),pt(j+1,1.29,-.4));
    }
  }
  const masonry=ash.mesh("Inlet limestone");
  if(blocks?.map)masonry.material.map=blocks.map;
  masonry.material.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec3 voussoir;\n"+shader.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvoussoir=position;");
    shader.fragmentShader="varying vec3 voussoir;\n"+shader.fragmentShader.replace("#include <map_fragment>",`
      #ifdef USE_MAP
        vec3 facing=abs(normalize(cross(dFdx(voussoir),dFdy(voussoir))));
        vec2 planar=vec2(facing.x>facing.z?voussoir.z:voussoir.x,-voussoir.y);
        vec3 patina=texture2D(map,(facing.y>.77?voussoir.xz:planar)*.39).rgb;
        diffuseColor.rgb*=.36+patina*1.54;
      #endif
      float worn=sin(dot(voussoir,vec3(.24,4.54,.69))+sin(voussoir.x*3.6+voussoir.z*4.31));
      diffuseColor.rgb*=mix(vec3(.29,.4,.33),vec3(1.),smoothstep(-3.1,-1.38,voussoir.y-.26*worn));`);
  };
  group.add(masonry,alloy.mesh("Inlet gilt bronze",{metalness:.78,roughness:.301}),tiles.mesh("Glazed aqueduct frieze",{roughness:.26}));
}

function waterway(group,rows,{sky,time}) {
  const canal=new Surface("Stream",sky);
  const profile=[[-1.11,0],[-1.152,.39],[-1.081,.516],[-.63,.552],[0,.561],[.63,.552],[1.081,.516],[1.152,.39],[1.11,0],[-1.11,0]];
  canal.grid(540,profile.length-1,(u,v,i,j)=>{
    const x=west+(joint-west)*u,[k,y]=profile[j];
    return [[x,bed(x)+y,z+k],[x-263.015,k/1.152],[y/.561,0,0]];
  });
  const n=rows.length/4,stream=new Surface("Runoff",sky);
  const rocks=new Carving();
  const vertex=(i,f,dy=0)=>{
    const k=4*i;
    return [rows[k],rows[k+1]+dy,rows[k+2]+f*rows[k+3]];
  };
  const distance=new Float32Array(n);
  // Arclength (including height) keeps the motion down a near-vertical
  // drop in the same direction and scale as the channels above and below.
  for(let i=1;i<n;i++){
    const j=4*i;
    distance[i]=distance[i-1]+Math.hypot(rows[j]-rows[j-4],rows[j+1]-rows[j-3],rows[j+2]-rows[j-2]);
  }
  stream.grid(n-1,12,(u,v,i)=>{
    const side=v*2-1;
    const gradient=rows[Math.min(i+1,n-1)*4+1]-rows[Math.max(0,i-1)*4+1];
    const approach=rows[4*Math.min(i+8,n-1)+1]-rows[i*4+1];
    return [vertex(i,side,.043*(1-side*side)),[-distance[i],side],
      [Math.min(1,gradient),Math.min(1,.43*approach),u]];
  });
  for(const s of [-1,1]){
    // A damp shelf underneath the water connects both sides even at a steep
    // drop, where the lower-resolution hillside alone would leave a gap.
    rocks.grid(n-1,5,(u,v)=>[.109+.083*v,.101+.089*v,.078+.051*v],(u,v,i,j)=>{
      const pos=vertex(i,s*[0,.82,1.12,1.66,2.31,3.8][j],[-.65,-.31,.17,.44,.15,-3.1][j]);
      return pos;
    });
    for(let i=2;i<n;i+=2){
      const a=13*i+s;
      const drop=rows[4*i+1]-rows[4*Math.max(i-4,0)+1];
      const r=(.42+1.45*noise(a+1)**2)*(1-.21*Math.min(1,drop));
      const [x,y,p]=vertex(i,s*(1.07+noise(a)*.69),.023);
      const col=[0x796956,0x645e50,0x69665a,0x98846e,0x756751][i%5];
      // Sink a broad root into the lower ledge. Both poles close, even
      // when viewed from below a fall at the mouth of the gorge.
      rocks.grid(8,5,col,(u,v,k,j)=>{
        const t=tau*u+.19*j+a,w=r*[0,.91,1.04,.84,.46,0][j]*(.76+.33*noise(k%8+a));
        const base=y-.66-r*.46-drop*.54;
        const h=j<2 ? base : y+r*([0,0,-.089,.372,.619,.743][j]+.143*noise(a+(j===5?0:k%8)));
        return [x+Math.cos(t)*w*1.113-(1-v)*.22*r,h,p+w*Math.sin(t)*.83+s*r*.235*(1-v)];
      });
    }
  }
  for(const surface of [canal,stream]){
    const mesh=surface.mesh(time);
    mesh.material.fog=true;
    group.add(decoration(mesh,surface.name));
  }
  group.add(rocks.mesh("Stream banks"));
}

export function connectCanal(group,rows,lighting,blocks) {
  arcade(group,blocks);
  waterway(group,rows,lighting);
}
