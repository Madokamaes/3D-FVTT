import * as T from 'three';
import {animate,fade,ground,layer,sheets,sparks,spectrum as ink,surfaceVertex,tau} from './vfx-traces.js';
import {assembly,relief,tubes} from './vfx-forms.js';
import {axisOf} from './vfx-weather.js';

// Build walls along the long axis of the public footprint. For a round
// template retain its boundary as a closed wall, never invent a straight line.
export function rampart(k,{g:base,r}){
  const id=k.event.spellId,axis=axisOf(k);
  const {g,l,w}=axis??{g:base,l:r*tau,w:.17};
  const arc=!axis;
  const along=(u,h,z)=>arc?[Math.cos(u*tau)*(r-.17+z),h,Math.sin(u*tau)*(r-.17+z)]:[u*l,h,z];
  const span=Math.max(.06,Math.min(.28,w*.85));
  if(id==='wall-of-stone'){
    const blocks=assembly(put=>{
      const n=Math.max(3,Math.min(30,Math.round(l/.85)));
      for(let j=0;j<5;j++)for(let i=0;i<n+(j%2&&!arc?1:0);i++){
        const left=Math.max(0,(i-(j%2)*.5)/n),right=Math.min(1,(i+1-(j%2)*.5)/n);
        const u=(left+right)/2,h=.214+j*.421;
        put(new T.BoxGeometry(1,1,1),along(u,h,0),[(right-left)*l*.98,.403,span*1.81],
          [0,(arc?-u*tau-Math.PI/2:0)+.059*(k.rng()-.5),.024*(k.rng()-.5)],j*.12+u*.28+k.rng()*.07);
      }
    });
    const wall=relief(k,g,'masonry',blocks,[0x78624a,0xffdfac],{
      motion:'float f=smoothstep(i,i+.34,t);q.y*=f;alpha=f;',
      paint:`float grit=texture2D(flowTex,local.xy*1.63+local.zz*.53).r;
        float grain=.64*hash+.36*grit;
        c=mix(tint*.42,hot*.71,.51*grain+.21*lit);
        c*=.47+lit*.6+grain*.47;
        c+=hot*.26*exp(-sq((t-i-.29)*9.));a=1.;`});
    animate(k,wall,t=>fade(t,.02,.25,2.28,2.94));
  }else if(id==='wall-of-fire'){
    const n=k.economy?3:5;
    const flames=sheets(n,Math.max(32,Math.min(118,Math.ceil(l*14))),15,(u,v,i)=>
      along(u,.008+v*2.46,span*(.64*Math.cos(i*2.39)+.16*Math.sin(u*35+i))));
    const m=layer(k,g,'flaming-rampart',flames,ink.fire,`
      attribute float piece;varying vec3 f;
      void main(){
        vec3 p=position;
        float a=smoothstep(.02,.53,age-.31*abs(uv.x-.5));
        p.y*=a*(.81+.12*sin(uv.x*23.+piece*2.43+age*4.7)+.08*cos(uv.x*41.+piece*2.1-age*6.2));
        p.x+=.107*uv.y*sin(age*6.+uv.x*21.+piece*5.);
        f=vec3(uv,piece);
        gl_Position=projectTrace(modelViewMatrix*vec4(p,1.));
      }`,`varying vec3 f;
      vec4 paint(){
        vec2 v=f.xy;
        v.x*=${l.toFixed(3)};
        v.x+=.13*sin(f.y*6.-age*7.1+f.z)+f.z*.77;
        float n=texture2D(flowTex,v*vec2(.61,.82)+vec2(0.,-age*.98)).r;
        float z=texture2D(flowTex,v*vec2(1.24,.92)+vec2(n*.34,-age*1.63)).r;
        float a=n*.76+z*.45+.19-.84*v.y;
        vec3 c=mix(vec3(.27,.006,.001),tint,smoothstep(.04,.47,a));
        c=mix(c,hot,smoothstep(.31,.74,a));
        return vec4(c,smoothstep(.06,.38,a)*(1.-smoothstep(.61,1.,v.y)));
      }`,3,true);
    animate(k,m,t=>fade(t,.01,.33,2.,2.93));
  }else{
    const panel=sheets(1,64,3,(u,v)=>along(u,.04+2.14*v,0));
    const m=layer(k,g,'force-lattice',panel,ink.silver,surfaceVertex,`varying vec3 pos;
      vec4 paint(){
        vec2 p=pos.xy*vec2(${l.toFixed(3)},2.14)*3.3;
        vec2 s=vec2(1.,1.73205),a=mod(p,s)-s*.5,b=mod(p+s*.5,s)-s*.5;
        vec2 q=abs(dot(a,a)<dot(b,b)?a:b);
        float d=max(q.x,dot(q,vec2(.5,.866025)));
        float edge=smoothstep(.46,.5,d);
        float x=pos.x,y=pos.y;
        float sheen=exp(-sq((mod(3.*x-y-age,5.)-1.)*5.));
        float border=line(y-.984,.009)+line(y-.023,.007);
        float reveal=smoothstep(-.14,.0,age*1.97-y);
        return vec4(mix(tint,hot,edge*.7+sheen*.21),reveal*(.098+.54*edge+.27*sheen+.83*border));
      }`);
    animate(k,m,t=>fade(t,.02,.37,2.23,2.82));
  }
  const colors=id==='wall-of-stone'?ink.earth:id==='wall-of-fire'?ink.fire:ink.silver;
  const foot=layer(k,g,'wall-foot',sheets(1,64,1,(u,v)=>along(u,.042,(2*v-1)*w)),colors,surfaceVertex,
    'varying vec3 pos;vec4 paint(){return vec4(tint,.71*(1.-abs(2.*pos.y-1.)));}');
  animate(k,foot,t=>fade(t,.01,.46,1.87,2.66));
}

export function earthquake(k,{g,r}){
  const points=k.area.sample(k.economy?36:84);
  const rocks=assembly(put=>{
    for(const [i,p] of points.entries()){
      const loc=p.clone().sub(g.position),d=loc.length()/r;
      const s=Math.min(.56,r*.227)*(.19+k.rng()*.75);
      put(new T.DodecahedronGeometry(s),loc.toArray(),[1,.74+1.29*k.rng(),.84],
        [.71*k.rng(),i*.13,k.rng()],.09+.29*d+k.rng()*.13);
    }
  });
  const m=relief(k,g,'upheaved-basalt',rocks,ink.earth,{motion:`
    float u=t-i,s=smoothstep(0.,.24,u);
    q.y+=.47*(s-.88)+(.74+.5*sin(i*366.))*sin(3.14159*clamp(u/.74,0.,1.));
    q.y-=(1.-s)*1.2+smoothstep(.93,1.4,u);
    alpha=s*(1.-smoothstep(1.,1.39,u));
  `,paint:`c=mix(tint*(.34+lit*.99),hot,hash*.14+.23*gleam+.44*exp(-sq((t-i-.18)*7.)));a=step(.04,local.y);`});
  animate(k,m,t=>fade(t,.08,.35,1.1,1.81));
  ground(k,g,ink.earth,r*1.32,t=>fade(t,.01,.39,.72,1.67),`vec4 paint(){
    float d=length(p),n=texture2D(flowTex,p).r;
    float fissure=line(n-.53,.023);
    return vec4(mix(tint,hot,fissure),(.26+.68*fissure)*exp(-sq((d-age+.28)*2.24)));
  }`);
  sparks(k,g,ink.earth,{start:.22,spread:.46,y:.24,up:3.3,speed:r*1.32,span:1.19,width:.028,count:166,gravity:5.39});
}

export function growth(k,{g,r}){
  const thorns=k.event.spellId==='spike-growth';
  const points=k.area.sample(k.economy?13:26).map(p=>p.clone().sub(g.position));
  const vines=points.map((p,i)=>({p,a:i*2.399,b:Math.min(k.rng()*.35+.31,k.area.clearance(p.x+g.position.x,p.z+g.position.z)*.83),h:thorns?.32+k.rng()*.25:.81+k.rng()*.87}));
  function sprout(u,i){
    const {p,a,b,h}=vines[i],f=a+u*(thorns?3.53:7.49),d=b*(1.-u*.58);
    return [p.x+Math.cos(f)*d,.025+u*h+.068*Math.sin(u*9)*u,p.z+Math.sin(f)*d];
  }
  const stems=tubes(vines.length,k.economy?16:29,5,(u,i)=>[...sprout(u,i),.073*(1.-u*.92)]);
  const unfold=`float f=smoothstep(.02,.53,t-.063*length(q.xz));q.y*=f;alpha=f;q.x+=q.y*.049*sin(t*2.+q.z);`;
  const color=thorns?[0x352813,0xbaad49]:ink.leaf;
  const ivy=relief(k,g,'twisting-roots',stems,color,{motion:unfold,paint:'c=mix(tint*.61,hot,.052+shine*.52);'});
  animate(k,ivy,t=>fade(t,.01,.32,2.05,2.92));
  const count=thorns?6:4;
  const tips=sheets(vines.length*count,6,4,(u,v,j)=>{
    const i=Math.floor(j/count),s=.13+.84*(j%count)/(count-1);
    const [x,y,z]=sprout(s,i),a=j*2.399,cs=Math.cos(a),sn=Math.sin(a);
    if(thorns){
      const radius=.069*(1.-u);
      return [x+.19*cs*u+Math.cos(v*tau)*radius,y+u*.49,z+.19*sn*u+Math.sin(v*tau)*radius];
    }
    const width=(v-.5)*.19*Math.sin(u*Math.PI);
    return [x+.34*cs*u-sn*width,y+.18*u+.067*Math.sin(u*Math.PI),z+.34*sn*u+cs*width];
  });
  const leaves=relief(k,g,thorns?'amber-spines':'unfurling-leaves',tips,color,{
    motion:unfold,paint:thorns?'c=mix(tint,hot,.23+shape.x*.7);':'c=mix(tint,hot,.06+shape.x*.31+.18*line(shape.y-.5,.045));'});
  animate(k,leaves,t=>fade(t,.19,.72,2.05,2.92));
  ground(k,g,color,r*1.36,t=>fade(t,.04,.62,1.71,2.63),`vec4 paint(){
    float n=texture2D(flowTex,p).r;
    return vec4(mix(tint,hot,.28),n*.38*(1.-smoothstep(.42,1.,length(p))));
  }`);
}
