import { DoubleSide, Vector3 } from "three";
import { Course, arch, ivy } from "./land-walls.js";
import houses from "./data/market-houses.json" with { type: "json" };

// House centres and eaves come from scene-package.layout.cityHouses (cells).
// The church, stalls and garden use the authored metre coordinates of the board.
const { sin, cos, PI } = Math, sides = [-1, 1], cell = 1.524;
const trim = [.293,.247,.184];
const chalk = [1.95,1.81,1.54], bond = [.92,.35,.22], oak = [1.17,.94,.72];
const pale = [.49,.337,.173], brass = [.489,.24,.052], black = [.018,.012,.01];
const claret = [.165,.019,.017], teal = [.019,.093,.085], lapis = [.021,.047,.093];
const copper = [.066,.165,.154], glass = [.019,.032,.037], ochre = [.355,.121,.031];
const tone = (color, v) => color.map(k => k*v);

// Local axes are along the facade, vertical, and out towards the street.
function frame(x,z,a=0,side=1) {
  const c=cos(a), s=sin(a);
  function pt(u,y,d,glow=0) { return [x+u*c-d*s*side,y,z+u*s+d*c*side,0,glow]; }
  pt.box = (b,u,y,d,w,h,t,color) => {
    const [px,,pz] = pt(u,y,d);
    b.box(px,y,pz,w,h,t,color,-a);
  };
  pt.panel = (b,u,y,d,w,h,color,glow=0) =>
    b.face([pt(u-w/2,y,d,glow),pt(u+w/2,y,d,glow),pt(u+w/2,y+h,d,glow),pt(u-w/2,y+h,d,glow)],color);
  return pt;
}

function beam(b,p,q,width,color) {
  const axis=new Vector3().fromArray(q).sub(new Vector3().fromArray(p)).normalize();
  const cross=new Vector3(0,1,0);
  if (Math.abs(axis.y)>.95) cross.set(1,0,0);
  cross.cross(axis).normalize().multiplyScalar(width*.5);
  const up=new Vector3().crossVectors(axis,cross);
  const end=v=>[[-1,-1],[-1,1],[1,1],[1,-1]].map(([i,j])=>
    new Vector3().fromArray(v).addScaledVector(cross,i).addScaledVector(up,j).toArray());
  const l=end(p), r=end(q);
  for (let i=0;i<4;i++) { const j=(i+1)%4; b.face([l[i],l[j],r[j],r[i]],color); }
}

// A radial profile with independent slips, glaze bands, hoops and masonry beds.
function turned(b,pt,u,y,d,profile,n=12) {
  let previous;
  for (const [height,r,color] of profile) {
    const ring=Array.from({length:n},(_,i)=>pt(u+r*cos(i*2*PI/n),y+height,d+r*sin(i*2*PI/n)));
    if (previous) for (let i=0;i<n;i++) {
      const j=(i+1)%n;
      b.face([previous[i],previous[j],ring[j],ring[i]],tone(color,.94+.06*cos(7*i)));
    }
    previous=ring;
  }
  b.face(previous,black);
}

function lamp(b,p,u,y,d,hang=.115) {
  const at=(x,h,t)=>p(u+x,y+h,d+t);
  turned(b,at,0,0,0,[[0,.04],[.09,.146,brass],[.128,.14,black],[.41,.13,brass],[.54,.025,brass]],6);
  beam(b,p(u,y+.52,d),p(u,y+.52+hang,d),.024,black);
  for (let i=0;i<6;i++) {
    const corner=(k,h)=>p(u+.144*cos(k*PI/3),y+h,d+.144*sin(k*PI/3),.88);
    b.face([corner(i+.08,.14),corner(i+.92,.14),corner(i+.92,.39),corner(i+.08,.39)],[.83,.45,.15]);
  }
}

function lancet({stone,paint,detail},p,u,y,r,h,d,glow) {
  const cy=y+h, point=(x,v,t)=>p(x,v,d+t);
  p.panel(paint,u,y,d,r*2,h+.01,glass,glow);
  const fan=Array.from({length:13},(_,i)=>p(u+r*cos(i*PI/12),cy+r*sin(i*PI/12),d,glow*.67));
  paint.face(fan,glass);
  arch(stone,point,u,cy,r,r,.15,11,.16,-.025,true);
  for (const s of sides) {
    p.box(stone,u+s*(r+.073),y,d+.056,.156,h,.178,chalk);
    p.box(stone,u+s*(r+.073),cy-.12,d+.08,.244,.13,.23,chalk);
  }
  p.box(stone,u,y-.13,d+.09,2*r+.55,.14,.29,chalk);
  p.box(detail,u,y,d+.04,.065,h+r,.07,trim);
  for (const v of [cy,cy-h*.48]) p.box(detail,u,v,d+.035,2*r,.057,.08,trim);
  for (const s of sides) beam(detail,point(u,cy-r,.05),point(u+s*r,cy,.05),.047,trim);
}

function cupola({stone,paint,detail},x,z,y,r) {
  const p=frame(x,z);
  turned(stone,p,0,y,0,[[0,r],[.27,r,chalk],[.33,.94*r,bond],[1.12,.94*r,chalk],[1.19,r,bond],[1.3,r,chalk]],16);
  for (let i=0;i<16;i++) {
    const a=(i+.5)*PI/8, q=frame(x-r*.924*sin(a),z+r*.924*cos(a),a);
    q.panel(paint,0,y+.4,.011,.18*r,.62,glass,i%3===1 ? .21 : 0);
    q.box(stone,.16*r,y+.34,.029,.12,.78,.093,chalk);
  }
  const polar=(i,j)=>{
    const a=i*PI/16,t=j*PI/16, radius=r*cos(t)*(i%2 ? .968 : 1);
    return p(radius*cos(a),y+1.3+.96*r*sin(t),radius*sin(a));
  };
  for (let i=0;i<32;i++) for (let j=0;j<8;j++) {
    const a=polar(i,j), b=polar(i+1,j), c=polar(i,j+1);
    paint.face([a,b,polar(i+1,j+1),c],tone(copper,.82+.15*cos(17*i)+.18*j/8));
    if (!(i%2)) beam(detail,a,c,.045,[.24,.296,.198]);
  }
  turned(paint,p,0,y+1.3+.96*r-.085,0,[[0,.27],[.12,.22,brass],[.2,.09,brass]],12);
}

function basilica(b,source) {
  const {stone,paint,detail,middle}=b;
  // Keep the square roof as flashing under the drum and retain the old cross.
  const roof=source.getObjectByName("V4_Library__clay_roof_tiles_02_tinted")?.geometry;
  const pos=roof?.attributes.position;
  if (pos) {
    for (let i=0;i<pos.count;i++) if (Math.abs(pos.getY(i)-18.4)<.02) pos.setY(i,15.44);
    pos.needsUpdate=true;
    roof.computeVertexNormals(); roof.computeBoundingBox(); roof.computeBoundingSphere();
    cupola(b,39.5,-26.5,14.92,2.24);
  }
  for (let i=0;i<4;i++) {
    const a=i*PI/2, p=frame(39.5-2.4*sin(a),-26.5+2.4*cos(a),a);
    for (const y of [.58,1.05,4.79,5.45,9.94,10.87,14.12,14.37]) {
      p.box(stone,0,y,.036,4.94,.132,.127,bond);
    }
    for (const s of sides) {
      for (const [y,h] of [[.51,4.52],[5.36,5.08],[10.76,3.78]]) {
        p.box(stone,s*2.22,y,.066,.35,h,.22,chalk);
        p.box(stone,s*2.22,y+h-.27,.12,.47,.18,.29,bond);
      }
      if (i===1 || i===2) lancet(b,p,s*.95,11.25,.43,2.17,.027,0);
      else for (let j=0;j<4;j++) p.box(middle,s*.95,11.42+j*.4,.081,.86,.13,.085,black);
      if (i<2) lancet(b,p,s*.69,6.14,.404,1.94,.056,i===1 ? .22 : .1);
    }
    if (i<2) {
      arch(stone,p,0,7.96,1.47,1.47,.21,19,.136,.005,true);
      for (const s of sides) p.box(stone,s*1.565,5.67,.058,.21,2.29,.16,bond);
      for (let j=-4;j<=4;j++) p.box(middle,j*.494,9.71,.12,.23,.27,.215,trim);
      arch(stone,p,0,2.91,1.28,1.29,.26,17,.223,-.02,true);
      for (const s of sides) {
        p.box(stone,s*1.41,.51,.093,.26,2.4,.235,chalk);
        p.box(stone,s*1.41,2.72,.144,.42,.2,.32,chalk);
      }
      if (i===1) {
        // A wall fountain with a shallow stone basin under the west arch.
        p.box(stone,0,.04,.21,2.37,.56,.69,chalk);
        p.box(stone,0,.6,.27,2.53,.115,.75,chalk);
        p.panel(paint,0,.72,.018,2.09,1.99,teal);
        for (let k=-3;k<=3;k++) for (let j=0;j<6;j++) {
          const u=k*.282,y=.944+j*.287;
          middle.face([p(u-.135,y,.031),p(u,y+.138,.031),p(u+.135,y,.031),p(u,y-.138,.031)],(j+k)%2 ? pale : lapis);
        }
        p.box(paint,0,1.27,.161,.115,.105,.32,brass);
        p.panel(middle,0,.716,.285,.023,.56,[.283,.41,.42]);
      } else lancet(b,p,0,1.3,.46,1.39,.046,.14);
    }
    for (let j=-5;j<=5;j++) p.box(middle,j*.44,14.16,.135,.19,.41,.27,trim);
  }
  const front=frame(46.4,-24.6);
  arch(stone,front,0,3,1.64,1.64,.32,23,.322,.033,true);
  arch(stone,front,0,3,1.98,1.98,.11,27,.265,.03,false);
  for (const s of sides) {
    front.box(stone,s*1.83,.19,.148,.39,2.81,.37,chalk);
    for (const y of [.19,.44,2.69,2.9]) front.box(stone,s*1.83,y,.19,.54,.16,.51,bond);
    front.box(paint,s*2.32,2.81,.21,.08,.086,.48,black);
    lamp(detail,front,s*2.32,2.27,.424,.046);
    beam(stone,front(-.2,11.93,.19),front(-.2+s*5.66,8.46,.19),.226,bond);
    for (let j=0;j<7;j++) {
      const x=s*(1.65+j*.51)-.2;
      front.box(middle,x,8.22,.086,.214,2.32-j*.312,.132,trim);
    }
    for (let j=0;j<5;j++) front.box(middle,s*(.24+j*.218),.25,.083,.052,2.64,.052,black);
  }
  for (const side of sides) {
    const p=frame(side>0?52:40.4,-31.8,PI/2,-side);
    for (const v of [1.37,1.61,7.23,7.77,8.05]) p.box(stone,0,v,.037,14.4,.133,.125,bond);
    for (const u of [-4.8,-.5,3.8]) {
      if (side<0 && u<3) lancet(b,p,u,3.6,.627,2.475,.055,.29);
      arch(stone,p,u,6.04,.958,.94,.177,15,.146,.026,true);
    }
    for (let j=-15;j<=15;j++) p.box(middle,j*.47,7.86,.123,.19,.38,.285,trim);
  }
}

function windowBay(b,p,u,y,d,w,h,color,lit) {
  const {wood,paint,middle}=b;
  p.panel(paint,u,y,d,w,h,glass,lit);
  for (const s of sides) {
    p.box(wood,u+s*(w/2+.044),y-.09,d+.011,.095,h+.18,.11,oak);
    p.box(wood,u,y+(s>0?h:-.086),d+.032,w+.28,.096,.171,oak);
    const x=u+s*(w/2+.227);
    p.box(paint,x,y,d+.034,.26,h,.085,color);
    for (const v of [.13,h-.19]) p.panel(middle,x,y+v,d+.082,.258,.06,black);
  }
  p.box(middle,u,y,d+.035,.048,h,.045,pale);
  for (const v of [.36,.74]) p.box(middle,u,y+h*v,d+.038,w,.044,.055,pale);
}

function doorstep(b,p,w,h,index) {
  const {stone,wood,middle,paint}=b;
  // Place deep jambs over the two small older openings that overlap this door.
  for (const s of sides) {
    p.box(stone,s*.891,0,.15,.529,2.795,.244,[1.36,1.22,.99]);
    for (const y of [.0,.215,2.288,2.49]) p.box(stone,s*.891,y,.159,.608,.159,.365,y>2.4?bond:chalk);
    p.box(wood,s*.612,.089,.179,.117,2.224,.207,oak);
    p.box(wood,s*.287,.089,.163,.563,2.222,.081,[.566,.424,.321]);
    for (let j=0;j<3;j++) p.panel(middle,s*(.038+.184*j),.097,.211,.012,2.201,black);
    for (const y of [.431,1.787]) p.box(middle,s*.322,y,.227,.54,.077,.062,black);
    p.box(middle,s*.14,.96,.229,.066,.155,.077,brass);
    if (w>5.61) {
      p.panel(paint,s*2.4,h*.249,.135,.539,.862,glass,index%3 ? .14 : 0);
      for (const off of [-.255,0,.255]) p.box(middle,s*2.4+off,h*.249,.17,.048,.886,.047,trim);
    }
  }
  p.box(stone,0,2.662,.158,2.406,.189,.379,chalk);
  p.box(wood,0,2.307,.177,1.34,.338,.149,oak);
  p.box(stone,0,0,.201,1.555,.088,.47,[1.17,1.08,.92]);
  p.box(wood,0,2.885,.262,2.559,.105,.594,oak);
  for (let j=-4;j<=4;j++) p.box(middle,j*.258,2.758,.314,.11,.154,.177,trim);
  if (h>5.45 && index%3!==1) {
    p.box(wood,-1.427,2.608,.209,.084,.081,.486,oak);
    lamp(b.detail,p,-1.427,2.016,.408,.088);
  }
}

function house(b,spec,index) {
  const [id,cx,cz,width,depth,height,degrees,roof]=spec;
  const x=cx*cell,z=cz*cell,w=width*cell,d=depth*cell,h=height*cell,a=degrees*PI/180;
  const {wood,stone,paint,middle,tiles}=b;
  const local=frame(x,z,a), dir=id.startsWith("w") ? 1 : -1;
  const dye=[teal,claret,lapis,[.119,.083,.035]][index%4];
  doorstep(b,frame(x-d*.5*sin(a),z+d*.5*cos(a),a),w,h,index);
  for (const s of sides) {
    local.box(wood,0,h-.138,s*(d/2+.128),w+.61,.16,.24,oak);
    local.box(wood,s*(w/2+.102),h-.164,0,.21,.178,d+.53,oak);
    local.box(wood,s*(w/2-.09),.53,-d/2,.174,h-.56,.157,oak);
    for (let i=-3;i<=3;i++) local.box(middle,w*i/7,h-.261,s*(d/2+.16),.105,.137,.371,[.079,.039,.017]);
    windowBay(b,frame(x+d/2*sin(a),z-d/2*cos(a),a,-1),s*w*.235,h*.56,.03,.66,1.1,dye,index%3 ? 0 : .29);
  }
  // Chimney throats and caps sit on the back slope, clear of existing stacks.
  if (index%3===1 || index===8) {
    const u=-dir*w*.313, v=-d*.24;
    local.box(stone,u,h-.04,v,.633,2.15,.612,chalk);
    for (const t of [1.54,1.803,2.089]) local.box(stone,u,h+t,v,.748,.102,.739,bond);
    local.box(paint,u,h+2.19,v,.39,.019,.38,black);
  }
  const shop=["w-near-4","e-near-1","w-far-4"].includes(id);
  for (const s of sides) {
    const p=frame(x+s*w/2*cos(a),z+s*w/2*sin(a),a+PI/2,-s);
    p.box(stone,0,0,.032,d,.478,.11,[1.18,1.12,1.04]);
    p.box(wood,0,h*.48,.044,d+.08,.132,.147,oak);
    if (roof==="gable") {
      for (const t of sides) beam(wood,p(0,h+1.86,.096),p(t*d*.51,h,.096),.154,oak);
      p.box(wood,0,h,.074,.147,1.84,.172,oak);
    }
    if (s===dir && shop) {
      shopHouse(b,p,h,d,id);
      continue;
    }
    for (const t of sides) {
      p.box(wood,t*(d/2-.133),.42,.039,.15,h-.45,.134,oak);
      windowBay(b,p,t*d*.222,h*.567,.028,.739,1.21,dye,t===1 && index%2 ? .39 : 0);
    }
    if (s===dir && h>5.5) {
      p.box(wood,0,h*.54-.16,.36,d*.755,.138,.83,oak);
      p.box(wood,0,h*.54+.67,.762,d*.755,.084,.1,oak);
      for (let j=-6;j<=6;j++) p.box(middle,d*.06*j,h*.54-.03,.757,.054,.718,.054,[.096,.049,.021]);
      for (const t of sides) beam(wood,p(t*d*.295,h*.54-.76,.03),p(t*d*.295,h*.54-.12,.72),.126,oak);
    }
  }
  // Segment the eaves on the south elevation without changing the doorway.
  if (index%3===2) planter(b,local,w*.28,h*.67-.775,d/2+.35,index);
  if (roof==="gable") local.box(tiles,0,h+1.887,0,w+.664,.17,.238,[1.01,.914,.86]);
}

function canopy(b,p,span,y,reach,drop,color,band,depth=.07) {
  const {paint,detail,wood}=b;
  const at=(i,v,offset=0)=>p((i/24-.5)*span,y-drop*v-.115*sin(v*PI)-.148*sin(i*PI/24)
    +.029*cos(i*PI/2)-offset,depth+reach*v);
  for (let i=0;i<24;i++) {
    const dye=(i%8===1 || i%8===2) ? band : tone(color,.94+.08*cos(i*1.57));
    for (let k=0;k<4;k++) paint.face([at(i,k/4),at(i+1,k/4),at(i+1,(k+1)/4),at(i,(k+1)/4)],dye);
    const hem=j=>.184+.11*sin(PI*(j%4)/4);
    paint.face([at(i,1),at(i+1,1),at(i+1,1,hem(i+1)),at(i,1,hem(i))],dye);
    detail.face([at(i,1,hem(i)),at(i+1,1,hem(i+1)),at(i+1,1,hem(i+1)+.03),at(i,1,hem(i)+.03)],brass);
  }
  for (const s of sides) {
    const u=s*(span/2-.12);
    beam(wood,p(u,y-.07,depth),p(u,y-drop-.07,depth+reach),.083,oak);
    beam(wood,p(u,y-drop-.8,depth),p(u,y-drop-.07,depth+reach),.095,oak);
  }
}

// Alternating weft, stepped lozenges and fringes on a slightly folded rug.
function rug(b,p,u,y,d,w,h,dye) {
  const point=(s,t,layer=0)=>p(u+w*s,y-h*t,d+.006*cos(s*19)+.004*sin(t*5+s*8)+layer);
  for (let i=-6;i<6;i++) {
    const x=i/12, r=(i+1)/12;
    for (const [a,z,col] of [[0,.048,brass],[.048,.089,lapis],[.089,.91,dye],[.91,.956,lapis],[.956,1,brass]]) {
      b.middle.face([point(x,a),point(r,a),point(r,z),point(x,z)],i===-6||i===5 ? pale : col);
    }
    b.detail.face([point(x,1),point(x+.043,1),point(x+.03,1.061)],pale);
  }
  for (let i=0;i<3;i++) {
    const t=.236+i*.261;
    for (const [r,col] of [[1,brass],[.79,lapis],[.5,pale],[.28,claret]]) {
      const pt=(x,v)=>p(u+w*x*r,y-h*(t+v*r),d+.037-.022*r);
      b.middle.face([pt(-.33,0),pt(0,.124),pt(.33,0),pt(0,-.124)],col);
    }
  }
}

function vessel(b,p,u,y,d,size,glaze) {
  const at=(x,h,z)=>p(u+x*size,y+h*size,d+z*size);
  turned(b,at,0,0,0,[[0,.128],[.058,.145,glaze],[.353,.279,glaze],[.4,.278,pale],
    [.487,.252,glaze],[.524,.223,pale],[.632,.104,glaze],[.734,.098,glaze],[.768,.141,pale],[.81,.135,glaze],[.808,.095,pale]],10);
  for (const s of sides) {
    beam(b,at(.094*s,.707,0),at(.281*s,.661,0),.042*size,glaze);
    beam(b,at(.281*s,.661,0),at(.231*s,.471,0),.044*size,glaze);
  }
}

function sign(b,p,u,y,dye,pottery) {
  const {wood,middle,detail}=b;
  p.box(wood,u,y,.889,.099,.115,1.86,oak);
  beam(wood,p(u,y+.63,0),p(u,y+.11,.864),.086,oak);
  const pt=(x,r,t=0)=>p(u+t,y-.686+r,1.262+x);
  for (const s of sides) {
    p.box(middle,u,y-.44,1.262+s*.291,.032,.48,.035,black);
    const face=(x,r,d)=>pt(x,r,s*d);
    for (let j=0;j<16;j++) {
      const edge=(i,r,d)=>face(cos(i*PI/8)*r,sin(i*PI/8)*r,d);
      middle.face([edge(j,.49,.06),edge(j+1,.49,.06),edge(j+1,.49,0),edge(j,.49,0)],black);
      middle.face([edge(j,.49,.06),edge(j+1,.49,.06),edge(j+1,.431,.06),edge(j,.431,.06)],brass);
      middle.face([face(0,0,.06),edge(j,.431,.06),edge(j+1,.431,.06)],dye);
    }
    const icon=pts=>detail.face(pts.map(([x,r])=>face(x,r,.067)),pale);
    if (pottery) {
      icon([[-.085,-.28],[-.221,.036],[-.08,.135],[.08,.135],[.221,.036],[.085,-.28]]);
      icon([[-.08,.127],[-.14,.264],[.14,.264],[.08,.127]]);
    } else for (let i=-1;i<=1;i++) icon([[i*.187-.078,0],[i*.187,.283],[i*.187+.078,0],[i*.187,-.283]]);
  }
}

function shopHouse(b,p,h,d,id) {
  const {wood,stone,paint,middle,detail,tiles}=b;
  const pottery=id==="e-near-1", small=id==="w-far-4";
  const color=pottery?teal:small?ochre:claret, span=d-.21, sill=3.786;
  canopy(b,p,span,3.31,1.519,.527,color,pale);
  for (const s of sides) {
    p.box(wood,s*(d*.5-.139),.09,.065,.189,h-.16,.201,oak);
    p.box(stone,s*(d*.5-.139),0,.114,.279,.52,.294,chalk);
    p.box(wood,s*1.673,.903,.269,.088,1.85,.106,oak);
    p.box(wood,s*1.673,.018,.193,.137,.921,.178,oak);
  }
  p.box(wood,0,.045,.17,3.477,.783,.217,oak);
  for (const y of [.09,.827,1.506,2.08]) p.box(wood,0,y,.212,3.474,.081,.333,oak);
  for (const u of [-1.35,-.88,-.42,.063,.52,1,1.36]) {
    if (pottery) {
      vessel(detail,p,u,1.587,.212,.37+.17*cos(u*7),u>0?teal:ochre);
      vessel(detail,p,u,2.161,.211,.351,u<0?lapis:pale);
    } else {
      for (let k=0;k<3;k++) p.box(detail,u,1.59+.121*k,.207,.38,.113,.331,[lapis,teal,pale,claret][(k+(u>0?1:0))%4]);
    }
  }
  if (pottery) {
    for (let i=-2;i<=2;i++) vessel(middle,p,i*.531,.944,.471,.486+.12*cos(i*6.9),[lapis,ochre,teal,ochre,lapis][i+2]);
  } else {
    for (const s of sides) rug(b,p,s*.919,.962,.677,.783,.818,s===1 ? claret:teal);
  }
  for (const s of sides) lamp(detail,p,s*1.47,1.948,1.32);
  if (small) {
    windowBay(b,p,0,3.43,.033,.872,.8,claret,.25);
    return;
  }
  sign(b,p,d/2-.239,4.696,color,pottery);
  barrel(middle,p,1.958,0,.571,.302);
  p.box(wood,0,sill-.212,.411,3.695,.215,1.089,oak);
  for (let j=-2;j<=2;j++) beam(wood,p(j*.789,sill-.907,.019),p(j*.789,sill-.135,.913),.121,oak);
  if (!pottery) {
    // Enclosed projecting timber oriel, divided into three glazed bays.
    p.box(stone,0,sill,.39,3.231,2.661,.821,[1.98,1.54,1.16]);
    for (let j=-1;j<=1;j++) {
      const u=j*1.011;
      p.panel(paint,u,sill+.522,.82,.928,1.632,glass,j===1 ? .096 : .41);
      for (let k=-2;k<=2;k++) p.box(middle,u+k*.166,sill+.516,.866,.035,1.717,.042,pale);
      for (let k=0;k<3;k++) p.box(middle,u,sill+.901+k*.436,.868,.947,.052,.048,pale);
    }
    for (let j=-1.5;j<=1.5;j++) p.box(wood,j*1.011,sill,.841,.132,2.64,.149,oak);
    for (const y of [0,.424,2.125,2.518]) p.box(wood,0,sill+y,.84,3.372,.132,.166,oak);
    for (const u of [-1.39,1.39]) rug(b,p,u,sill+.469,.978,.484,.715,teal);
  } else {
    for (const u of [-1.53,0,1.53]) p.box(wood,u,sill,.879,.127,2.614,.146,oak);
    for (const s of sides) windowBay(b,p,s*.853,sill+.21,.048,.934,1.797,claret,.26);
    for (const y of [0,.73,2.42]) p.box(wood,0,sill+y,.894,3.333,.119,.152,oak);
    for (let i=-8;i<=8;i++) p.box(middle,i*.18,sill+.119,.908,.066,.639,.064,[.13,.068,.032]);
    rug(b,p,-.513,sill+.848,1.021,.886,1.305,claret);
    rug(b,p,.547,sill+.848,1.035,.774,.975,teal);
  }
  for (let i=-5;i<=5;i++) beam(wood,p(i*.335,sill+2.872,0),p(i*.335,sill+2.493,1.24),.11,oak);
  tiles.face([p(-1.985,6.753,0),p(1.985,6.753,0),p(1.985,6.366,1.274),p(-1.985,6.366,1.274)],[.97,.86,.77],
    [[0,0],[2,0],[2,.646],[0,.646]]);
  p.box(wood,0,6.221,1.201,3.989,.154,.122,oak);
  if (!pottery) planter(b,p,0,4.119,1.002,2);
}

function stalls(b) {
  const {wood,paint,middle,detail}=b;
  for (const [i,[x,z]] of [[8,-25],[13.3,-25],[18.6,-25],[22.3,-29.3]].entries()) {
    const p=frame(x,z), dye=[lapis,claret,teal,ochre][i];
    canopy(b,p,3.84,3.129,2.704,.309,dye,pale,-1.34);
    p.box(wood,0,2.832,-1.039,3.711,.14,.17,oak);
    for (const s of sides) {
      p.box(wood,s*1.7,0,1,.152,2.789,.168,oak);
      beam(wood,p(s*1.7,2.044,1),p(s*1.099,2.663,1),.093,oak);
      lamp(detail,p,s*1.409,1.999,1.044);
    }
    p.box(wood,0,1.124,.037,3.278,.082,1.425,oak);
    rug(b,p,.16,1.225,.744,1.636,1.044,dye);
    for (let j=-1;j<=1;j++) {
      const u=j*.85-.15, goods=[ochre,[.34,.052,.025],[.226,.282,.047]][(j+1+i)%3];
      p.box(middle,u,1.634,0,.704,.045,.756,[.134,.062,.03]);
      if (i===1) vessel(middle,p,u,1.678,0,.737,j===0?teal:ochre);
      else {
        for (let k=0;k<9;k++) {
          const r=k%3-1,s=Math.floor(k/3)-1, h=1.673+.07*cos(k*71);
          turned(detail,p,u+.194*r,h,s*.198,[[0,.081],[.096,.105,goods],[.18,.048,goods]],6);
        }
        p.box(paint,u,1.679,0,.521,.081,.586,goods);
      }
    }
  }
}

function gutters({stone,middle}) {
  for (const side of sides) {
    const edge=(z,w,y)=>[30.48-3.05*(z/42.672)**2+side*(2.84+w),y,z];
    for (let i=0;i<59;i++) {
      const z=-4-i*.639, end=z-.627+.009*sin(i*17);
      const h=.039+.012*sin(i*32), c=tone(chalk,.635+.176*cos(i*13));
      for (const [u,v] of [[-.196,-.07],[.083,.273]]) {
        stone.face([edge(z,u,h),edge(z,v,h),edge(end,v,h),edge(end,u,h)],c);
        for (const a of [u,v]) stone.face([edge(z,a,h),edge(end,a,h),edge(end,a,-.009),edge(z,a,-.009)],tone(c,.66));
      }
      middle.face([edge(z,-.07,.003),edge(z,.083,.003),edge(end,.083,.003),edge(end,-.07,.003)],[.066,.046,.026]);
      if (i%9===2) for (let j=0;j<7;j++) {
        const t=z-.09*j;
        middle.face([edge(t,-.099,.049),edge(t,.113,.049),edge(t-.043,.049,.049),edge(t-.043,-.099,.049)],black);
      }
    }
  }
}

// Retire only the superseded display triangles. The same GLB batches also
// include field tents, tower tiles and the original bolts on the counters.
function prepareShops(source,city,offset) {
  const treated=new Set();
  source.traverse(o=>{
    if (!o.isMesh) return;
    const m=o.material;
    if (m && !treated.has(m)) {
      treated.add(m);
      if (m.name==="Library ground transition atlas") streetLight(m,city,false,offset);
      if (/^Library \/(?:worn_mossy_plasterwall|plastered_stone_wall)/.test(m.name)) streetLight(m,city,true,offset);
    }
    if (/^V4_Library__rough_linen_tinted/.test(o.name)) o.visible=false;
    const canvas=/^Garrison_Library__rough_linen_tinted/.test(o.name);
    const jars=o.name==="Garrison_Library__clay_roof_tiles_02";
    const grass=o.name==="batch-grasses" || o.name==="Verge_sedge";
    if (!canvas && !jars && !grass) return;
    const g=o.geometry, p=g.attributes.position, idx=g.index;
    if (!idx) return;
    const keep=[];
    for (let i=0;i<idx.count;i+=3) {
      const v=idx.getX(i), x=p.getX(v), y=p.getY(v), z=p.getZ(v);
      if (grass) {
        if (z<0 && Math.abs(x-30.48+3.05*(z/42.672)**2)<3.11) continue;
      } else if (z<-10 && (canvas ? y>2.21 : x>35 && x<38 && y<1.3)) continue;
      keep.push(v,idx.getX(i+1),idx.getX(i+2));
    }
    g.setIndex(keep);
  });
}

// The light pool is a static attenuation mask on the actual plaster and
// pavement. No scene lights, shadow maps or unmasked screen sprites.
export const marketLight = /* glsl */ `
float marketLampFalloff(vec2 pos, vec2 center) {
  vec2 d=pos-center;
  float edge=max(0.,1.-dot(d,d)*.081);
  return edge*edge/(1.+dot(d,d)*.62);
}
float marketPool(vec3 p) {
  vec2 a=p.xz;
  vec2 stall=vec2(8.+5.3*clamp(floor((p.x-8.)/5.3+.5),0.,2.),-23.76);
  float glow=marketLampFalloff(a,stall)+marketLampFalloff(a,vec2(22.3,-28.22))
    +marketLampFalloff(a,vec2(26.,-35.1))+marketLampFalloff(a,vec2(46.4,-23.6));
  vec2 shop=vec2(p.x<30.?25.94:35.49, -15.42);
  shop.y+=clamp(p.z-shop.y,-1.33,1.33);
  return glow+marketLampFalloff(a,shop);
}
vec3 marketLime(vec3 c,vec3 p) {
  float wash=smoothstep(.1,2.35,p.y);
  float warmth=sin(p.x*.31+p.z*.22);
  vec3 plaster=vec3(.317,.246,.16)+vec3(.048,.024,-.026)*warmth;
  return mix(c,plaster,.31*wash)*mix(vec3(.62,.61,.56),vec3(1.),wash);
}
`;

function streetLight(m,city,plaster,[dx,dz]=[0,0]) {
  if (!city?.uCityGlow) return;
  const previous=m.onBeforeCompile, key=m.customProgramCacheKey();
  m.onBeforeCompile=function(shader,renderer) {
    previous.call(this,shader,renderer);
    shader.uniforms.uMarketGlow=city.uCityGlow;
    shader.vertexShader="varying vec3 vMarket;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\nvMarket=((modelMatrix*vec4(position,1.)).xyz-vec3("+ (16+dx) +".,0.,"+ (28+dz) +".))*1.524;");
    shader.fragmentShader="varying vec3 vMarket; uniform float uMarketGlow;\n"+marketLight+
      shader.fragmentShader.replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
        if (uMarketGlow>0. && vMarket.z < -8.0) {
          totalEmissiveRadiance+=diffuseColor.rgb*vec3(.86,.347,.085)*marketPool(vMarket)
            *uMarketGlow*(1.-smoothstep(1.7,4.4,vMarket.y));
        }`);
    if (plaster) shader.fragmentShader=shader.fragmentShader.replace("#include <color_fragment>",
      "#include <color_fragment>\ndiffuseColor.rgb=marketLime(diffuseColor.rgb,vMarket);");
  };
  m.customProgramCacheKey=()=>key+"/market-light/"+plaster+"/"+dx+"/"+dz;
}

function barrel(b,p,u,y,d,r) {
  const stave=[.146,.065,.022], hoop=[.052,.054,.046];
  const at=(x,h,v)=>p(u+r*x,y+r*h,d+r*v);
  turned(b,at,0,0,0,[[0,.79],[.14,.85,stave],[.29,.89,hoop],[.96,1,stave],[1.13,1,hoop],
    [1.72,.91,stave],[1.88,.88,hoop],[2.06,.79,stave],[2.05,.714,hoop]],14);
  for (let j=-2;j<=2;j++) {
    const x=.272*j, t=Math.sqrt(.49-x*x)-.077;
    b.face([at(x-.127,2.065,-t),at(x+.127,2.065,-t),at(x+.127,2.065,t),at(x-.127,2.065,t)],tone(stave,.97+.26*sin(j*5)));
  }
}

function garden(b) {
  const p=frame(8.53,-38.47);
  for (const x of [6.47,10.78]) ivy(b.middle,x,-42.196,1,Math.round(x*11));
  for (let i=0;i<14;i++) {
    const a=i*PI/7;
    for (const [y,w,d,h] of [[0,.428,.27,.597],[.602,.469,.39,.14]]) {
      b.stone.box(1.01*sin(a)+8.53,y,1.01*cos(a)-38.47,w,h,d,tone(chalk,.72+.12*cos(32*i)),a);
    }
  }
  b.paint.face(Array.from({length:14},(_,j)=>p(.953*sin(j*PI/7),.379,.953*cos(j*PI/7))),[.025,.067,.073]);
  for (const s of sides) p.box(b.wood,s*1.02,.68,0,.152,1.67,.172,oak);
  p.box(b.wood,0,2.15,0,2.58,.196,.183,oak);
  p.box(b.middle,.123,1.11,0,.027,1.07,.027,pale);
  barrel(b.middle,p,.12,.861,0,.145);
  for (const [u,d,r] of [[2.35,-.86,.418],[2.41,.08,.343],[-2.265,-.64,.411]]) barrel(b.middle,p,u,0,d,r);
}

function planter(b,p,u,y,d,seed) {
  p.box(b.wood,u,y,d,1.258,.18,.296,oak);
  for (let i=0;i<54;i++) {
    const a=i*2.397+seed, x=u+.56*sin(a), z=d+.163+.116*cos(i*13);
    const h=y+.17+.213*sin(i*14)-.2*Math.max(0,cos(a*3));
    const r=.072+.029*sin(i*5);
    const green=tone([.066,.126,.021],.86+.28*sin(i*.771));
    b.middle.face([p(x-r,h,z),p(x,h+r*1.44,z-.048),p(x+r,h+.015,z),p(x+.034,h-.111,z+.054)],green);
    if (i%6===0) b.detail.face([p(x-.045,h,z+.044),p(x,h+.057,z+.04),p(x+.042,h,z+.046),p(x,h-.044,z+.057)],i%4 ? claret:pale);
  }
}

export async function dressMarket(source,finishes,city,signal,offset) {
  const timber=source.getObjectByName("batch-wood")?.material;
  if (!timber?.map) return;
  // Do not append an entire street to the same task as the GLB and tower
  // build. The scene stays detached until all batches are ready.
  const checkpoint=async()=>{
    await new Promise(resolve=>setTimeout(resolve,0));
    signal?.throwIfAborted();
  };
  await checkpoint();
  prepareShops(source,city,offset);
  const wood=timber.clone();
  wood.name="Shop timber"; wood.vertexColors=true; wood.side=DoubleSide;
  wood.color.multiplyScalar(255/96);
  const {stone,tiles,fabric}=finishes;
  const b={stone:new Course(stone,20000),tiles:new Course(tiles),wood:new Course(wood,18000),
    paint:new Course(fabric,10000,true)};

  function section(label,build) {
    // Both scales of joinery stay with the storefront as it recedes.
    // Batch by block for ordinary frustum culling.
    b.middle=b.detail=new Course(fabric,5120,true);
    build();
    const mesh=b.middle.finish(source);
    if(!mesh)return;
    mesh.name="Market "+label;
    mesh.userData.sceneShadowReceiver=false;
    mesh.userData.sceneShadowBackdropReceiver=true;
  }
  section("basilica",()=>{
    basilica(b,source);
    ivy(b.middle,42.74,-27.12,1,23);
    ivy(b.middle,50.94,-27.12,1,5);
    ivy(b.middle,37.58,-26.41,1,16);
  });
  await checkpoint();
  let start=performance.now();
  section("stalls",()=>{ stalls(b); garden(b); });
  section("avenue",()=>gutters(b));
  for (const zone of ["w-near","e-near","w-far","e-far"]) {
    if (performance.now()-start>7) {
      await checkpoint();
      start=performance.now();
    }
    section(zone,()=>{
      houses.forEach((houseSpec,i)=>{ if (houseSpec[0].startsWith(zone)) house(b,houseSpec,i); });
    });
  }
  for (const course of [b.stone,b.tiles,b.wood,b.paint]) {
    const mesh=course.finish(source);
    if (mesh) mesh.name="Garrison Market "+course.material.name;
  }
}
