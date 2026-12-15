import * as T from 'three';
import {layer,polar,sheets,tau} from './vfx-traces.js';
import {assembly,relief} from './vfx-forms.js';
import {effigy,pinions} from './vfx-effigy.js';
import {arcColors,circle,embers,life,nFor,orb,pool,ripple,seal,shine,spirals} from './vfx-lit.js';
import {plume} from './vfx-matter.js';

function sentry(x){
  const {k,r,form}=x;
  const angel=form==='angel',guide=form==='guide';
  const unit=guide?.671:angel?.994:1.196;
  effigy(x,'sentinel-of-light',tools=>{
    const {gem,ball,cut,ring,box,rod}=tools;
    rod([0,.014,0],[0,.953,0],.364,.157,guide?6:1,0,undefined,16);
    for(let i=0;i<12;i++){
      const a=tau*i/12;
      rod(polar(a,.186,.83),polar(a,.364,.024),.027,.013,i%2?4:7);
    }
    rod([0,.772,0],[0,1.276,0],.191,.289,5);
    cut([0,1.171,.133],[.262,.265,.161],0);
    gem([0,1.178,.309],[.089,.146,.052],2);
    rod([0,.813,0],[0,.894,0],.224,.218,4);
    ball([0,1.521,0],[.182,.222,.164],7);
    cut([0,1.574,-.041],[.214,.229,.199],guide?1:4);
    ball([0,1.491,.112],[.151,.098,.083],3);
    for(let d of [-1,1]){
      gem([d*.067,1.503,.195],[.058,.016,.012],2,0,[0,0,d*.22]);
      cut([d*.297,1.291,0],[.21,.153,.23],guide?1:4);
      rod([d*.303,1.28,0],[d*.436,1.012,.055],.096,.078,5);
      rod([d*.436,1.012,.055],[d*.338,1.009,.301],.104,.065,4);
      ball([d*.338,1.009,.32],[.091,.079,.089],5);
      if(angel||guide)pinions(tools,[.16*d,1.216,-.146],d,guide?.76:1.11);
    }
    ring([0,1.884,0],[.259,.259,.231],2,0,[1.43,0,0]);
    if(guide){
      ball([0,1.002,.349],[.21,.21,.21],2);return;
    }
    rod([-.393,.94,.368],[-.393,1.231,.368],.037,.041,4);
    box([-.393,1.219,.368],[.44,.052,.079],4);
    gem([-.393,1.685,.368],[.091,.711,.059],7);
    gem([-.393,1.728,.422],[.037,.61,.027],2);
    if(!angel){
      cut([.365,.932,.441],[.399,.539,.149],4);
      cut([.365,.932,.51],[.346,.479,.131],5);
      gem([.365,.932,.649],[.061,.307,.041],2);
      gem([.365,.992,.649],[.218,.063,.041],2);
    }else rod([.32,.931,.387],[.32,1.372,.387],.027,.031,4);
  },{
    pose:`if(j==1.||j==2.){
        q-=pivot;
        q.xy=spin((j==1.?1.:-1.)*(-.96*(1.-alive)+.083*sin(t*3.)))*q.xy;
        q.xz=spin((j==1.?1.:-1.)*.26*cos(t*2.46))*q.xz;
        q+=pivot;
      }
      q.y+=${angel||guide?'.119+.076*sin(t*3.)':'0.'};
      q.y*=.31+.69*alive;`,
    surface:'a*=.84+.14*rim;if(ink==3.)c*=.21;',unit,yaw:-.226,opaqueParts:!guide
  });
  circle(x,r,angel?9:6,.131);
  spirals(x,{r:r*.68,n:10,span:.69,top:2.01});
  shine(x,[0,1.13*unit,.39],1.43,.56);
  if(guide)seal(x,'plus',{y:1.71,size:.27,head:false});
}

function lightshaft(x){
  const {k,g,c,r,form}=x;
  const dawn=form==='sunrise',word=form==='radiance';
  if(word){
    shine(x,[0,.91,.15],r*.921,.34);
    ripple(x,{r,n:28,h:.86,span:.37,at:.156});
    ripple(x,{r:r*.876,n:21,h:.39,span:.44,at:.219});
    spirals(x,{n:18,r:.37,base:.48,top:1.18,close:-4.29,turns:.029,span:.372});
    circle(x,r,12,.637);
    return;
  }
  const radius=dawn?r*.91:r*.37;
  const geo=sheets(19,9,6,(u,v,i)=>polar(tau*(i+v*1.4)/19,radius*(.53+.44*Math.cos(i*2.39)**2)*(1-.29*u),.031+u*(dawn?5.1:2.56)));
  const m=layer(k,g,'sunbeams',geo,c,`
    varying vec3 f;attribute float piece;
    void main(){
      vec3 q=position;
      f=vec3(uv,piece);
      float spread=smoothstep(.01,.62,age+.17*uv.x);
      q.xz*=.071+.93*spread;
      gl_Position=projectTrace(modelViewMatrix*vec4(q,1.));
    }`,`
    varying vec3 f;
    vec4 paint(){
      float p=f.x,w=f.y,i=f.z;
      float dust=texture2D(flowTex,vec2(w*.19+i,p*.58+.06*age)).r;
      float ray=pow(max(0.,sin(w*3.14159)),2.)*(.36+.54*dust+.17*cos(2.6*age+i));
      float hit=exp(-sq(11.*(p-.86+age*1.83)));
      return vec4(mix(tint,hot,.57+.27*dust),ray*(.64+hit)*(.47+.53*(1.-smoothstep(.46,1.46,age)))*(1.-smoothstep(.57,.996,p)));
    }`,2);
  life(k,m,.02,.23);
  if(!dawn){
    orb(x,[0,1.781,0],.317);
    shine(x,[0,1.784,0],2.29,.59);
    spirals(x,{r:r*.27,n:11,top:1.83,close:-.49});
  }else{
    shine(x,[0, .17,.03],r*.82,.49);
    ripple(x,{r,n:27,at:.403,h:.18,span:.437});
    circle(x,r,16);
  }
  pool(x,r,.77);
  embers(x,{count:84,up:2.819,spread:.61,radius:r*.81,speed:.14,gravity:1.03,span:.97});
}

function moteField(x){
  const {k,g,r,c,form}=x;
  const dance=form==='lanterns',fireflies=form==='fireflies';
  const n=dance?4:fireflies?nFor(k,97):1;
  const colors=dance?arcColors.slice(2):[c];
  for(const [j,palette] of colors.entries()){
    const points=assembly(put=>{
      for(let i=0;i<(dance?1:n);i++){
        const p=fireflies?[(k.rng()-.5)*r*1.87,k.rng()*1.43+.123,(k.rng()-.5)*r*1.89]:
          dance?polar(j*tau/4,.723,.81+j*.17):[0,1.552,0];
        const r0=fireflies?.019+k.rng()*.036:.131;
        put(new T.SphereGeometry(r0,fireflies?5:16,fireflies?4:12),p,[1,1,1],[0,0,0],i+j,p);
        if(!fireflies)put(new T.SphereGeometry(r0*1.59,12,7),p,[1,1,1],[0,0,0],i+j+.5,p);
      }
    });
    life(k,relief(k,g,'waltzing-lights',points,palette,{
      motion:`float id=floor(i);
        q-=pivot;
        q*=.89+.27*sin(t*4.71+id*1.73);
        q+=pivot;
        q.y+=${fireflies?'.144':dance?'.193':'.047'}*sin(t*2.637+id);
        ${dance?'q.xz=spin(t*1.21)*q.xz;':fireflies?'q.z+=.18*sin(t*1.7+id);q.x+=.18*cos(t*2.3+id);':''}
        q.y*=smoothstep(0.,.58,t);`,
      paint:`c=mix(tint,hot,.51+.45*lit+.16*rim);a=fract(i)>.25?.22:.9;`,
      normal:false
    }));
  }
  if(!fireflies)shine(x,[0,dance?1.02:1.55,.04],dance?.99:1.68,.6);
  pool(x,r,.62);
  if(fireflies)embers(x,{count:87,radius:r*.76,up:1.94,gravity:1.46,speed:.37,spread:.97});
}

export function sanctity(x){
  const {k,g,c,r,form}=x;
  switch(form){
    case 'guide':case 'angel':case 'guardian':sentry(x);break;
    case 'daylight':case 'radiance':case 'sunrise':lightshaft(x);break;
    case 'lantern':case 'fireflies':case 'lanterns':moteField(x);break;
    case 'altar':case 'flame':{
      const flame=form==='flame';
      effigy(x,'votive-offering',({rod,ring,gem})=>{
        rod([0,.02,0],[0,.16,0],.379,.27,5);
        rod([0,.16,0],[0,.79,0],.161,.123,4);
        rod([0,.78,0],[0,.931,0],.202,.373,4);
        for(const y of [.19,.33,.71])ring([0,y,0],[.18,.18,.18],1,0,[Math.PI/2,0,0]);
        if(!flame)for(let d of [-1,1]){
          ring([d*.131,1.29,0],[.241,.241,.29],4,1,[0,d*.42,d*.13]);
          gem([d*.119,1.532,-d*.013],[.066,.073,.054],2,1);
        }
      },{pose:'q.y*=alive;if(j==1.){q.y+=.054*sin(t*2.1);q.xz=spin(.46*t)*q.xz;}'});
      if(flame){
        const bowl=k.group('eternal-coal',[0,.898,0],g);
        plume(k,bowl,c,.47,1.031,.29,1.99);
        shine(x,[0,1.178,0],1.03,.57);
      }else{
        circle(x,r,6);
        spirals(x,{up:true,r:.63,n:8,top:1.415,close:.64});
        shine(x,[0,1.29,.196],1.18,.62);
      }
      embers(x,{radius:.184,y:.9,count:24,gravity:.891,up:1.21});break;
    }
    case 'trap':{
      circle(x,r,3,.16,.92);
      circle(x,r*.736,6,-.284);
      const rune=assembly(put=>{
        for(let i=0;i<6;i++)put(new T.OctahedronGeometry(.089),polar(i*tau/6,.77*r,.152),[1,1.62,1]);
      });
      life(k,relief(k,g,'sentinel-runes',rune,c,{motion:'q.xz=spin(t*.23)*q.xz;q.y+=.057*sin(5.*t+i);'}));
      seal(x,x.mark,{y:.683,size:.41,head:false});
      shine(x,[0,.437,0],1.39,.44);break;
    }
    default:return false;
  }
  return true;
}
