// Stamped glass, enamel and chasing share the bronze surface.
export function castBronze(draw,night){
  const mesh=draw.mesh('Sophia bronze',{metalness:.54,roughness:.411});
  mesh.material.onBeforeCompile=shader=>{
    shader.uniforms.sophiaDusk=night;
    shader.vertexShader='varying vec2 stampUV; varying vec3 brassPoint;\n'+
      shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      stampUV=uv; brassPoint=position;`);
    shader.fragmentShader=`
      varying vec2 stampUV;
      varying vec3 brassPoint;
      uniform float sophiaDusk;
      float sunkLine(float f,float w,float px){
        return 1.-smoothstep(max(0.,w-px),w+px,abs(f));
      }
      float octagon(vec2 p) {
        p=abs(p);
        return max(max(p.x,p.y),.70710678*(p.x+p.y));
      }
    `+shader.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      vec2 st=stampUV;
      float die=floor(st.y*.5);
      vec2 span=fwidth(st);
      float px=max(.0002,.54*max(span.x,span.y));
      vec3 goldLeaf=vec3(.95,.557,.148), ink=vec3(.018,.048,.072);
      vec3 blue=vec3(.025,.229,.216);
      if(die<.5){
        float gilding=smoothstep(.26,.67,vColor.r-vColor.b);
        float fleck=sin(dot(brassPoint,vec3(12.4,5.1,6.16)));
        diffuseColor.rgb*=.91+.087*fleck;
        roughnessFactor=.466-.106*gilding+.035*fleck;
        totalEmissiveRadiance+=diffuseColor.rgb*(.097+.118*sophiaDusk)*gilding;
      }else{
        st.y-=die*2.;
        vec2 a=vec2(fract(st.x),st.y)-.5;
        float light=0., line=0.;
        vec3 base=ink;
        if(die<1.5){
          // Braided stems. Keep their mean reflectance in the skyline.
          float t=6.2831853*st.x;
          line=sunkLine(abs(a.y)-.389,.038,px);
          line+=sunkLine(abs(a.y)-.26*abs(sin(t)),.034,px*1.5);
          line+=sunkLine(abs(a.x)+abs(a.y)-.128,.026,px);
          base=mix(ink,blue,.255+step(.25,abs(a.x))*.31);
        }else if(die<2.5){
          float r=length(a);
          float wave=abs(cos(4.*atan(a.y,a.x+.00001)));
          float petal=.118+.237*pow(wave,1.43);
          base=mix(ink,blue,smoothstep(.04,.11,petal-r));
          base=mix(base,vec3(.44,.099,.036),1.-smoothstep(.079,.111,r));
          line=sunkLine(r-.447,.023,px)+sunkLine(r-.402,.009,px);
          line+=sunkLine(r-petal,.015,px*1.57)+sunkLine(r-.103,.012,px);
          line+=sunkLine(r-.272,.017,px)*step(.93,wave);
        }else if(die<3.5){
          // Glass tesserae and a blue border in the tympanum.
          vec2 g=vec2(a.x*2.,a.y);
          float distanceToArch=length(vec2(g.x,st.y));
          if(distanceToArch>1.)discard;
          vec2 u=fract(g*vec2(5.,4.5))-.5;
          float r=octagon(u);
          line=sunkLine(r-.392,.027,px*5.)+.61*sunkLine(abs(u.x)+abs(u.y)-.29,.032,px*5.);
          vec2 tileCell=floor(g*vec2(76.,69.));
          float tileSeed=fract(sin(dot(tileCell,vec2(12.71,78.119)))*2317.22);
          base=mix(ink,blue,smoothstep(.72,1.,distanceToArch))*(.76+.61*tileSeed);
          line=max(.64*line,sunkLine(distanceToArch-.939,.014,px));
        }else if(die<4.5){
          base=vec3(.93,.486,.096);
          light=.632+2.82*sophiaDusk;
        }else{
          // Pier lattice in staggered lozenges, with raised brass pins.
          vec2 face=vec2(st.x,st.y*4.);
          vec2 f=abs(fract(vec2(face.x+face.y,face.x-face.y))-.5);
          float gauge=px*2.16;
          line=.89*sunkLine(min(f.x,f.y),.039,gauge);
          line+=sunkLine(length(f)-.099,.032,gauge);
          float stud=1.-smoothstep(.048,.102+gauge,length(f));
          float margin=abs(st.y-.5);
          line=max(line,sunkLine(margin-.474,.009,px));
          base=mix(ink,blue,.17+.39*max(f.x,f.y));
          base=mix(base,vec3(.819,.278,.049),stud);
        }
        line=mix(clamp(line,0.,1.),.244,smoothstep(.051,.214,px));
        float enamel=sin(31.16*brassPoint.y+7.1*sin(8.5*brassPoint.x-4.3*brassPoint.z));
        float nick=(1.-smoothstep(.019,.064,px))*.068*enamel;
        base*=1.+nick;
        metalnessFactor=.084+.506*line;
        roughnessFactor=.437-.129*line;
        diffuseColor.rgb=mix(base,goldLeaf*(1.+nick),line);
        totalEmissiveRadiance+=diffuseColor.rgb*(.113+.13*sophiaDusk+light);
      }
      if(abs(brassPoint.x)<5. && brassPoint.z>20. && brassPoint.y<7.1){
        vec3 d=vec3(abs(brassPoint.x)-3.67,brassPoint.y-2.75,brassPoint.z-26.52);
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.52,.17)*(.26+1.13*sophiaDusk)/(.82+dot(d,d));
      }
    `);
  };
  return mesh;
}
