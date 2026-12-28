import * as T from 'three';
import {animate,fade,layer,spectrum} from './vfx-traces.js';

// The board supplies one resolved image of the already visible scene. A lens
// never renders a remote camera, and the low-cost variant omits the resolve.
export function lens(k,g,geometry,mode,life){
  if(k.economy){geometry.dispose();return;}
  const lens=layer(k,g,'spatial-refraction',geometry,spectrum.ice,`
    varying vec2 plane;
    void main(){plane=uv*2.-1.;gl_Position=projectTrace(modelViewMatrix*vec4(position,1.));}`,
    `varying vec2 plane;
    uniform sampler2D background;
    uniform vec2 viewport;
    vec4 paint(){
      vec2 p=plane,uv=gl_FragCoord.xy/viewport;
      float r=length(p),power=0.;
      vec2 bend=vec2(0.);
      ${mode==='wall'?`
        vec2 facet=floor(p*vec2(18.,9.));
        float wave=sin(21.*length(p*vec2(2.,1.))-age*16.);
        bend=vec2(sin(facet.y+age),cos(facet.x*.73-age))+wave*.34;
        power=.52*smoothstep(.0,.33,age)*smoothstep(p.y-.15,p.y,age*4.9-1.);
      `:mode==='door'?`
        power=exp(-sq((r-.76)*9.));
        bend=vec2(-p.y,p.x)*2.+.47*sin(p*28.+age*5.);
      `:`
        power=exp(-sq((r-.48)*4.1));
        bend=p*(4.2+.41*sin(36.*r-age*6.));
      `}
      vec3 base=texture2D(background,uv).rgb;
      vec3 bent=texture2D(background,clamp(uv+power*bend*8./viewport,.001,.999)).rgb;
      return vec4(bent,power*smoothstep(.008,.045,max(base.r,max(base.g,base.b))));
    }`, -1,true);
  // The capture is already in the destination colour space.
  const m=lens.material;
  m.fragmentShader=m.fragmentShader.replace('#include <colorspace_fragment>','');
  m.uniforms.background={value:null};m.uniforms.viewport={value:new T.Vector2(1,1)};
  const data=k.root.userData;
  let capture;
  m.onBeforeRender=renderer=>{
    const frame=capture;
    if(!frame)return;
    frame.capture(renderer);
    m.uniforms.background.value=frame.uniforms.background.value;
    m.uniforms.viewport.value.copy(frame.uniforms.size.value);
  };
  animate(k,lens,t=>life(t,lens));
  // Lens geometry is excluded from the static preview and is enabled only
  // by the main view when unrestricted public geometry is available.
  const previous=data.bindLens;
  const mask=lens.layers.mask;
  data.bindLens=frame=>{
    previous?.(frame);
    capture=frame;
    lens.layers.mask=frame?mask:0;
  };
  lens.layers.disableAll();
  return lens;
}

export function radialLens(k,g,r,mode,times){
  if(k.economy)return;
  const disk=lens(k,g,new T.PlaneGeometry(r*2,r*2),mode,t=>fade(t,...times));
  if(mode==='gravity'){
    const q=new T.Quaternion();
    // Face the active camera before Three builds the model-view transform.
    disk.onBeforeRender=(_renderer,_scene,camera)=>{
      g.getWorldQuaternion(q);
      disk.quaternion.copy(q.invert()).multiply(camera.quaternion);
      disk.updateMatrixWorld(true);
    };
  }
}
