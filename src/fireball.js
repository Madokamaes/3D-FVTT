import * as T from "three";
const clamp = v => Math.max(0, Math.min(1, v));

// The hot body reaches 96% of the rules radius while still opaque. The old
// effect reached that radius only at the end of its fade, looking much smaller.
export function fireballEnvelope(seconds) {
  const t = Math.max(0, seconds);
  return { radius: .12 + .88 * (1 - (1 - clamp(t / .25)) ** 3),
    fire: clamp(t / .035) * (1 - clamp((t - .65) / .85)),
    smoke: clamp((t - .38) / .55) * (1 - clamp((t - 1.6) / 1)),
    shock: 1 - clamp(t / .7), rise: clamp(t / 2.6) };
}

function flowTexture() {
  const size=128,data=new Uint8Array(size*size);
  // Tileable, band-limited noise generated once per pooled blast. Two filtered
  // texture reads replace 24 procedural hashes per overlapping fire fragment.
  const hash=(x,y)=>{let v=Math.imul(x+37,374761393)^Math.imul(y+71,668265263);v=Math.imul(v^(v>>>13),1274126177);return (v>>>0)/4294967296;};
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let value=0;
    for(let o=0;o<3;o++){
      const n=8*2**o,px=x/size*n,py=y/size*n,ix=Math.floor(px),iy=Math.floor(py);
      let u=px-ix,v=py-iy;u=u*u*(3-2*u);v=v*v*(3-2*v);
      const a=T.MathUtils.lerp(hash(ix,iy),hash((ix+1)%n,iy),u);
      const b=T.MathUtils.lerp(hash(ix,(iy+1)%n),hash((ix+1)%n,(iy+1)%n),u);
      value+=T.MathUtils.lerp(a,b,v)*[.6,.27,.13][o];
    }data[y*size+x]=Math.round(value*255);
  }
  const texture=new T.DataTexture(data,size,size,T.RedFormat);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearMipmapLinearFilter;texture.generateMipmaps=true;texture.needsUpdate=true;return texture;
}

export function createFireballBlast(radius, economy = false, seed = 1) {
  const root = new T.Group(); root.name = "fireball-area"; root.userData.rulesRadius = radius;
  let state = seed >>> 0;
  const random = () => ((state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296);
  const texture=flowTexture();
  const age = { value: 0 }, size = { value: radius };
  const uniforms = { age, size, strength: { value: 0 }, flow: { value:texture } };
  // Match Three's inverse-scale compensation before transforming normals.
  // Both layers use the same pooled noise texture; no added emitter or asset.
  const volumeVertex = `uniform float size;varying vec3 p;varying vec3 n;varying vec3 v;
    void main(){vec3 world=(instanceMatrix*vec4(position,1.)).xyz;p=world/max(size,.001);
    vec4 mv=modelViewMatrix*vec4(world,1.);mat3 basis=mat3(instanceMatrix);
    vec3 localNormal=normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]));
    n=normalize(normalMatrix*basis*localNormal);v=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}`;
  const fireMaterial = new T.ShaderMaterial({ uniforms, transparent: true, depthWrite: false,
    blending:T.NormalBlending,toneMapped:false,
    vertexShader:volumeVertex,
    fragmentShader:`uniform float age,strength;uniform sampler2D flow;
      varying vec3 p,n,v;
      float noise(vec2 uv){return texture2D(flow,uv).r;}
      void main(){
        // Two rising, counter-rotating flows roll over the expansion front.
        vec2 uv=vec2(p.x+.62*p.z,p.y+.34*p.z-age*.46);
        vec2 curl=vec2(noise(uv*.42+age*.05),noise(uv.yx*.51-age*.12))-.5;
        vec2 q=uv+.34*curl;
        float field=.52*noise(q*.87)+.28*noise(q*1.91-age*.13)
          +.14*noise(q*4.2+age*.17)+.06*noise(q*9.3);
        float face=max(0.,dot(normalize(n),normalize(v)));
        float rise=smoothstep(.24,1.34,age);
        float heat=field*1.72+.36*face-.27*p.y-.48*rise-.33;
        float mass=smoothstep(.35,.64,field+.23*face-.10*rise);
        vec3 coal=vec3(.016,.007,.005);
        vec3 c=mix(coal,vec3(.49,.022,.0006),smoothstep(.02,.37,heat));
        c=mix(c,vec3(1.45,.18,.002),smoothstep(.33,.59,heat));
        c=mix(c,vec3(2.2,.92,.09),smoothstep(.60,.82,heat));
        c=mix(c,vec3(3.3,2.7,1.22),smoothstep(.81,1.10,heat));
        gl_FragColor=vec4(c,strength*mass*smoothstep(.0,.45,face)*.96);
        #include <colorspace_fragment>
      }` });
  const count = economy ? 11 : 19,outerCount=economy?8:12;
  const geometry = new T.SphereGeometry(1, economy ? 8 : 12, economy ? 6 : 8);
  const flames = new T.InstancedMesh(geometry, fireMaterial, count); flames.frustumCulled = false; flames.renderOrder=2; root.add(flames);
  const cells = [{ x: 0, y: .28, z: 0, size: .63, stretch: 1 }];
  for (let i = 1; i < count; i++) {
    const outer = i <= outerCount, a=outer?(i-1)/outerCount*Math.PI*2:i*Math.PI*(3-Math.sqrt(5));
    const distance = outer ? .73 : .51 * Math.sqrt(random());
    cells.push({ x: Math.cos(a) * distance, z: Math.sin(a) * distance, y: .17 + random() * (outer ? .18 : .55),
      size: outer ? .27 : .3 + random() * .17, stretch: .85 + random() * .88 });
  }
  const smokeUniforms = { age, size, strength: { value: 0 }, fire: { value: 0 }, smokeFlow: { value: texture } };
  const smokeMaterial = new T.ShaderMaterial({ uniforms: smokeUniforms, transparent: true, depthWrite: false,
    toneMapped: false, vertexShader: volumeVertex,
    fragmentShader: `uniform float age;uniform float strength;uniform float fire;uniform sampler2D smokeFlow;
      varying vec3 p;varying vec3 n;varying vec3 v;
      void main(){float curl=sin(p.y*3.-age*1.6)*.09;
      float f=.7*texture2D(smokeFlow,p.xy*.95+vec2(curl,-age*.15)).r
        +.3*texture2D(smokeFlow,p.zy*1.45+vec2(-curl,-age*.21)).r;
      float facing=max(0.,dot(normalize(n),normalize(v)));
      float soft=pow(facing,1.34)*smoothstep(.32,.71,f);
      float glow=fire*(1.-smoothstep(.25,1.25,p.y));
      vec3 c=mix(vec3(.016,.011,.009),vec3(.18,.15,.13),f);
      c+=vec3(.48,.105,.012)*glow;
      gl_FragColor=vec4(c,strength*soft*.78);
      #include <colorspace_fragment>
    }` });
  const smoke = new T.InstancedMesh(new T.SphereGeometry(1, 8, 6), smokeMaterial, economy ? 4 : 7);
  smoke.frustumCulled = false; root.add(smoke);
  smoke.renderOrder=3;
  const shockMaterial = new T.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{age,opacity:{value:1},dust:{value:texture}},
    vertexShader:`varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`uniform float age,opacity;uniform sampler2D dust;varying vec2 q;
      void main(){
        float f=texture2D(dust,q*1.14).r;
        float d=length(q)+.072*(f-.5)-.954;
        float front=exp(-abs(d)*73.)+.41*exp(-abs(d+.026)*37.);
        float rays=texture2D(dust,normalize(q+vec2(.00001))*.85).r;
        float tail=exp(-abs(d+.09)*7.)*smoothstep(.37,.73,rays)*f;
        gl_FragColor=vec4(mix(vec3(1.,.09,.001),vec3(1.8,.87,.25),front*.65),opacity*(front+tail));
        #include <colorspace_fragment>
      }`,
    blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2 });
  const shock = new T.Mesh(new T.RingGeometry(.25, 1.04, 96), shockMaterial);
  shock.rotation.x = -Math.PI / 2; shock.position.y = .04; root.add(shock);
  const dummy = new T.Object3D();
  let farView=false;
  return { root, setRadius(value){radius=value;size.value=value;root.userData.rulesRadius=value;},
    setDetail(pixels){farView=pixels<100;flames.count=farView?outerCount+1:count;smoke.count=farView?3:(economy?4:7);},
    dispose(){texture.dispose();},
    update(t) {
    const e = fireballEnvelope(t); uniforms.age.value = t; uniforms.strength.value = e.fire;
    flames.visible = e.fire > 0;
    for(let i=0;i<flames.count;i++){const c=cells[i];
      dummy.position.set(c.x * radius * e.radius, (c.y * .85 + e.rise * .43) * radius, c.z * radius * e.radius);
      dummy.scale.set(c.size * radius * e.radius, c.size * radius * (.86*c.stretch + e.rise*.63)*e.radius, c.size * radius * e.radius);
      dummy.rotation.set(0,0,0); dummy.updateMatrix(); flames.setMatrixAt(i, dummy.matrix);
    } flames.instanceMatrix.needsUpdate = true;
    smoke.visible = e.smoke > 0; smokeUniforms.strength.value = e.smoke; smokeUniforms.fire.value = e.fire;
    for (let i = 0; i < smoke.count; i++) {
      const a = i * 2.4, d = .16 + (i % 3) * .17;
      dummy.position.set(Math.cos(a) * d * radius, radius * (.32 + e.rise * (1.04 + (i % 3) * .12)), Math.sin(a) * d * radius);
      dummy.scale.set(radius * (.24 + e.rise * .22), radius * (.27 + e.rise * .3), radius * (.24 + e.rise * .22));
      dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); smoke.setMatrixAt(i, dummy.matrix);
    } smoke.instanceMatrix.needsUpdate = true;
    shock.scale.setScalar(radius * Math.min(1, .12 + t * 3.8)); shockMaterial.uniforms.opacity.value = e.shock;
    root.userData.envelope = e;
  } };
}

