import { BufferAttribute, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three";
import { MaterialBindings } from "./camera-occlusion-fade.js";

// Linear tint, degree of oxidation and change in roughness. The lead and
// copper panels use the same tooling, including on the smaller lanterns.
export const lead=[.232,.256,.268,.13,0], crossing=[.129,.171,.197,.31,0];
export const silver=[.254,.268,.269,.10,.01], verdigris=[.171,.232,.218,.86,.012],
  zinc=[.209,.249,.25,.44,.022], pewter=[.224,.221,.199,.085,.11],
  bronze=[.316,.191,.1,.19,-.047], midnight=[.076,.13,.168,.3,-.015],
  seaGreen=[.094,.175,.172,.64,.055];

// Fixed point in sheet units, 0..1 rise, then two 8-bit finish parameters.
// Zero marks an ordinary roof face. Keep the GLB UVs and all original indices.
export function plateWriter(geometry) {
  const {position,color}=geometry.attributes;
  const data=new Uint16Array(4*position.count);
  geometry.setAttribute("roofSheet",new BufferAttribute(data,4));
  return (i,u,v,height,tint)=>{
    const k=4*i;
    data[k]=Math.round(1024*u);
    data[k+1]=Math.round(1024*v);
    data[k+2]=Math.round(65535*height);
    data[k+3]=Math.round(255*tint[3])+256*Math.round(128+512*tint[4]);
    color.setXYZ(i,tint[0],tint[1],tint[2]);
  };
}

// Four related weathering fields, periodic at every octave. Generate once
// when the exterior is bound and release with its materials.
function rolledMetal() {
  const size=256, pixels=new Uint8Array(size*size*4);
  let seed=7293;
  const bands=[4,8,16,32,64,128].map(n=>{
    const field=Float32Array.from({length:n*n},()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5);
    return (x,y)=>{
      const u=x*n/size,v=y*n/size,i=u|0,j=v|0,fx=u-i,fy=v-j;
      const a=fx*fx*(3-2*fx),b=fy*fy*(3-2*fy);
      const k=(i+1)%n,l=(j+1)%n;
      return (field[i+n*j]*(1-a)+field[k+n*j]*a)*(1-b)+(field[i+n*l]*(1-a)+field[k+n*l]*a)*b;
    };
  });
  const byte=x=>Math.max(0,Math.min(255,Math.round((x+.5)*255)));
  const [low,mid,high,fine,grain,dust]=bands;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const a=low(x,y),b=mid(x,y),c=high(x,y),d=fine(x,y),e=grain(x,y),f=dust(x,y);
    const p=4*(y*size+x);
    pixels[p]=byte(.79*a+.44*b+.31*c+.22*d+.16*e+.12*f);
    pixels[p+1]=byte(.77*c+.39*d+.32*e+.19*f);
    pixels[p+2]=byte(.69*d+.56*e+.39*f);
    pixels[p+3]=byte(.61*b+.49*c+.35*d+.29*e+.19*f);
  }
  const map=new DataTexture(pixels,size,size);
  map.generateMipmaps=true;
  map.minFilter=LinearMipmapLinearFilter;
  map.magFilter=LinearFilter;
  map.wrapS=map.wrapT=RepeatWrapping;
  map.needsUpdate=true;
  return map;
}

const panels=`
uniform sampler2D rolledMetal;
uniform float roofQuality;
varying vec4 vRoofSheet;
varying vec3 vRoofPosition;
float sheetNoise(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
  q+=dot(q,q.yzx+19.19);
  return fract((q.x+q.y)*q.z);
}
void foldedRoof(inout vec3 col,inout float metal,inout float rough,inout vec3 n) {
  vec2 st=vRoofSheet.xy;
  vec2 sx=dFdx(st),sy=dFdy(st);
  vec2 span=max(abs(sx)+abs(sy),vec2(.0001));
  float resolution=max(span.x,span.y);
  float fade=(1.-smoothstep(.175,.62,resolution))*(1.-smoothstep(.945,1.,vRoofSheet.z));
  float gutter=1.-smoothstep(0.,.25,vRoofSheet.z);
  float patina=mod(vRoofSheet.w,256.)/255.;
  float matte=(floor(vRoofSheet.w/256.)-128.)/512.;
  vec3 oxide=vec3(.131,.254,.222);
  vec3 base=mix(col,oxide,patina);
  metal=.532-.17*patina;
  rough=.47+.13*patina+matte;
  col=base*(1.-.292*gutter);
  // Keep gradients outside the subpixel cutoff so adjacent fragments can
  // take different detail paths without changing the selected mip level.
  vec2 p=vRoofPosition.xz*.107+vRoofPosition.y*vec2(-.053,.043);
  vec2 px=dFdx(p),py=dFdy(p);
  if(fade<=.001)return;
  float bay=floor(st.x);
  if(roofQuality<.5){
    // One anisotropic weathering read keeps the broad planes, returns and
    // hips legible on low quality. Higher tiers separate rain and dents.
    vec2 scale=vec2(.29,.088);
    vec4 wear=textureGrad(rolledMetal,st*scale+p*.47,sx*scale+px*.47,sy*scale+py*.47);
    float wash=dot(wear.rgb,vec3(.57,.27,.16))-.5;
    float course=floor(st.y+.4*mod(bay,2.));
    float tint=sheetNoise(vec2(bay,course))-.5;
    float d=fract(st.x+.5)-.5;
    float ridge=1.-smoothstep(.006,.051+.38*span.x,abs(d));
    float seam=1.-smoothstep(.003,.037+.39*span.y,abs(fract(st.y+.4*mod(bay,2.)+.5)-.5));
    vec3 oxidation=mix(vec3(.94),vec3(.41,1.29,1.35),patina);
    col*=1.+fade*(oxidation*wash+.31*(wear.a-.5)+.19*tint-.27*ridge-.13*seam);
    rough=clamp(rough+(.12*tint+.18*wash-.067*ridge)*fade,.31,.79);
    vec3 tangent=cross(viewMatrix[1].xyz,n);
    n=normalize(n+fade*tangent*(.12*tint+.18*sign(d)*ridge+.081*(wear.g-.5)));
    return;
  }
  vec2 rainScale=vec2(.47,.082),dentScale=vec2(.163,.139);
  vec4 stain=textureGrad(rolledMetal,p,px,py);
  vec4 run=textureGrad(rolledMetal,st*rainScale+.061*stain.rg,sx*rainScale,sy*rainScale);
  vec4 dent=textureGrad(rolledMetal,st*dentScale,sx*dentScale,sy*dentScale);
  vec2 uv=st+vec2(0.,.06+.39*mod(bay,2.)+.13*sheetNoise(vec2(bay,12.)));
  float hand=sheetNoise(floor(uv)+vec2(6.,5.))-.5;
  float sheet=(sheetNoise(vec2(bay,6.))-.5)*.49+hand*.51;
  vec2 joint=fract(uv+.5)-.5;
  float u=abs(joint.x),v=abs(joint.y);
  float dull=.63*stain.r+.24*run.g+.13*stain.a;
  float wash=.54*run.r+.26*run.b+.20*dent.g-.5;
  float roll=1.-smoothstep(.008,.035+span.x*.51,u);
  float fold=1.-smoothstep(.001,.031+span.y*.36,v);
  float shade=1.-smoothstep(.02,.11+span.x*.45,u);
  float lap=1.-smoothstep(.008,.057+span.y*.39,v);
  float age=smoothstep(.24,.76,dull+.117*wash+.11*hand);
  vec3 tin=base*mix(vec3(.88,.91,.95),vec3(1.12,1.09,1.04),age);
  vec3 copper=mix(vec3(.132,.143,.126),vec3(.111,.283,.253),smoothstep(.17,.71,dull+.22*wash));
  copper=mix(copper,vec3(.278,.436,.381),.44*smoothstep(.60,.9,dull+.25*wash));
  vec3 alloy=tin+patina*(copper-oxide);
  float tarnish=.292*gutter+.134*shade+.11*lap+.079*roll;
  col=mix(col,alloy*(1.-tarnish)*(.99+.26*sheet+.24*wash+.15*(stain.b-.5)),fade);
  metal+=fade*(.17*roll-.17*(dull-.5));
  rough=clamp(rough+fade*(.154*(dull-.5)+.116*hand+.10*wash-.105*roll-.078*fold),.305,.79);

  vec3 N=normalize((vec4(n,0.)*viewMatrix).xyz);
  vec3 U=normalize(vec3(N.z,0.,-N.x)+vec3(.00001,0.,0.));
  vec3 V=cross(N,U);
  vec2 bow=sin(6.2831853*uv);
  float dx=.041*bow.x+.033*(dent.r-.5)+.052*(run.g-.5)+.065*hand+sign(joint.x)*roll*.30;
  float dy=.024*bow.y+.06*(dent.a-.5)+.035*(dent.b-.5)+.06*sheet+sign(joint.y)*fold*.20;
  n=normalize(n+mat3(viewMatrix)*(U*dx+V*dy)*fade);
}
`;

// The flat roofs share the weathering texture with the metal sheets.
function finishDecks(shader) {
  const vary="varying vec4 deckSize; varying vec2 deckPoint;\n";
  shader.vertexShader="attribute vec4 roofDeck;\n"+vary+shader.vertexShader
    .replace("#include <begin_vertex>",`#include <begin_vertex>
      deckSize=roofDeck;
      deckPoint=roofDeck.x>0.?(uv*2.-1.)*roofDeck.xy:uv;`);
  shader.fragmentShader=vary+shader.fragmentShader.replace("#include <normal_fragment_maps>",`
    #include <normal_fragment_maps>
    if(deckSize.x<0.){
      float v=deckPoint.y*deckSize.y;
      float dd=fwidth(v);
      float d=abs(v-deckSize.y+.024);
      float bead=1.-smoothstep(.002,.009+.58*dd,d);
      float dark=1.-smoothstep(.004,.024+.5*dd,d);
      float edge=1.-smoothstep(.005,.025+.5*dd,v);
      float seam=abs(fract(vRoofSheet.x+.5)-.5);
      float fold=1.-smoothstep(.004,.017+.43*fwidth(vRoofSheet.x),seam);
      float fade=1.-smoothstep(.021,.11,dd);
      diffuseColor.rgb*=1.+fade*(.63*bead-.27*dark-.23*edge-.27*fold);
      roughnessFactor-=.16*fade*bead;
    }else if(deckSize.x>0.){
      vec2 q=deckPoint;
      vec2 ground=vRoofPosition.xz;
      vec4 wear=texture2D(rolledMetal,ground*.113);
      vec2 along=deckSize.xy-abs(q);
      float edge=min(along.x,along.y);
      float foot=length(vec2(q.x,abs(q.y)-deckSize.w))-deckSize.z;
      float drum=step(.1,deckSize.z)*(1.-smoothstep(.0,1.02,foot));
      float gutter=1.-smoothstep(.0,.84,edge);
      float row=q.y/.71+wear.b*.028;
      float band=floor(row);
      float seed=sheetNoise(vec2(band,floor(vRoofPosition.y*9.)));
      float block=q.x/(.98+.56*seed)+.48*mod(band,2.)+.23*seed;
      vec2 st=vec2(block,row);
      vec2 span=max(fwidth(q),vec2(.0001));
      float fade=1.-smoothstep(.085,.42,max(span.x,span.y));
      float slab=sheetNoise(floor(st)+floor(vRoofPosition.y*19.))-.5;
      vec2 joint=fract(st+.5)-.5;
      vec2 cut=1.-smoothstep(vec2(.003),vec2(.017,.025)+span*.73,abs(joint));
      float seam=max(cut.x,cut.y);
      float stain=.52*wear.r+.36*wear.a+.12*wear.g-.5;
      float outlet=length(vec2(along.x-.96,q.y+deckSize.y)*vec2(2.3,1.));
      float dirt=.46*drum+.32*gutter+.22*(1.-smoothstep(.0,1.44,outlet));
      diffuseColor.rgb*=vec3(1.,.98,.96)+stain*vec3(.40,.47,.52);
      diffuseColor.rgb*=1.-dirt*(1.16-.48*wear.g)+fade*(.265*slab-.34*seam+.18*(wear.b-.5));
      roughnessFactor=.81+.16*stain+.07*slab*fade;
    }else if(deckPoint.x>1.5){
      float d=abs(fract(deckPoint.x+.5)-.5),span=fwidth(deckPoint.x);
      float cut=1.-smoothstep(.004,.019+.62*span,d);
      float tint=sheetNoise(vec2(floor(deckPoint.x),floor(vRoofPosition.y*2.)))-.5;
      float wear=texture2D(rolledMetal,vRoofPosition.xz*.26).a-.5;
      diffuseColor.rgb*=.95+.38*wear+(.21*tint-.36*cut)*(1.-smoothstep(.09,.35,span));
    }else if(deckPoint.x<-.5){
      vec4 dye=texture2D(rolledMetal,vRoofPosition.xz*.22);
      float u=deckPoint.x+.025*dye.g;
      float thread=1.-smoothstep(.003,.026+.57*fwidth(u),abs(fract(u+.5)-.5));
      float fade=1.-smoothstep(.07,.38,fwidth(u));
      diffuseColor.rgb*=.84+.39*(dye.a-.5)+.17*deckPoint.y
        +fade*(.2*(sheetNoise(vec2(floor(u),2.))-.5)+.085*sin(u*6.283)-.29*thread);
      roughnessFactor=.94;
    }else if(vRoofSheet.w<.5){
      vec2 st=vRoofPosition.xz+vec2(.29,-.57)*vRoofPosition.y;
      diffuseColor.rgb*=.96+.55*(texture2D(rolledMetal,st*.31).a-.5);
    }`);
}

export function bindDomeFinish(board,sky) {
  const bindings=new MaterialBindings();
  let texture;
  board.traverse(mesh=>{
    if(!mesh.geometry?.attributes.roofSheet || !mesh.material?.isMeshStandardMaterial)return;
    if(!texture){
      texture=rolledMetal();
      mesh.material.addEventListener("dispose",()=>texture.dispose());
    }
    const deck=!!mesh.geometry.attributes.roofDeck;
    bindings.add(mesh.material,deck?"rolled-metal/deck":"rolled-metal",shader=>{
      shader.uniforms.rolledMetal={value:texture};
      shader.uniforms.roofQuality=sky.detail;
      shader.vertexShader="attribute vec4 roofSheet; varying vec4 vRoofSheet; varying vec3 vRoofPosition;\n"
        +shader.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
          vRoofSheet=vec4(roofSheet.xy/1024.,roofSheet.z/65535.,roofSheet.w);
          vRoofPosition=position;`);
      if(deck)finishDecks(shader);
      shader.fragmentShader=panels+shader.fragmentShader.replace("#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if(vRoofSheet.w>.5){
          diffuseColor.rgb=vColor.rgb;
          foldedRoof(diffuseColor.rgb,metalnessFactor,roughnessFactor,normal);
        }`);
    });
  });
}
