/* Photographed materials and modelled people live in assets/*.js, one pack per theme, and load
   when a theme needs them. Until a pack arrives (or if it never does) the plain look stays up. */
const Assets = (() => {
  const data = {}, waits = {}, asked = {}, gates = {};
  /* packs are named thing-theme and are only fetched once that theme is chosen */
  const gate = t => gates[t] || (gates[t] = (() => { let f; const p = new Promise(r => f = r); p.open = f; return p; })()), open = t => gate(t).open();
  function load(name) { return asked[name] || (asked[name] = gate(name.split('-')[1]).then(() => fetchPack(name))); }
  function fetchPack(name) { return new Promise((ok, no) => { if (data[name]) return ok(data[name]); (waits[name] = waits[name] || []).push(ok); const s = document.createElement('script'); s.src = `assets/${name}.js`; s.onerror = () => no(new Error(name + ' did not load')); document.head.appendChild(s); }); }
  function add(name, pack) { data[name] = pack; (waits[name] || []).forEach(f => f(pack)); }
  const image = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
  async function texture(src, colour, anisotropy = 8) { const t = new THREE.Texture(await image(src)); if (colour) t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; t.needsUpdate = true; return t; }
  const sets = {}; // one loaded set of maps: colour, normal, glow, and occlusion/roughness/metal
  const maps = (pack, key) => sets[pack + key] || (sets[pack + key] = load(pack).then(async p => { const s = p[key], o = {}; await Promise.all(Object.keys(s).filter(k => 'cner'.includes(k)).map(async k => o[k] = await texture(s[k], k === 'c' || k === 'e'))); return o; }));

  /* Give a material its photographed surface once the pack is here.
     tri: metres per tile, laid on from three sides, for shapes that have no texture coordinates
     snow: how much settles on whatever faces up */
  function dress(m, pack, key, o = {}) {
    if (o.tri || o.snow) project(m, o);
    maps(pack, key).then(s => {
      const rep = t => { if (!t || !o.repeat) return t; const c = t.clone(); c.repeat.set(...o.repeat); c.needsUpdate = true; return c; };
      if (o.only !== 'n') m.map = rep(s.c); m.bumpMap = null; m.normalMap = rep(s.n) || null; m.normalScale.setScalar(o.bump || 1); if (s.r && o.only !== 'n') { m.roughnessMap = rep(s.r); m.roughness = o.rough || 1; if (!o.flat) { m.metalnessMap = m.roughnessMap; m.metalness = 1; } } if (s.e && o.glow !== false) m.emissiveMap = rep(s.e); if (o.tint) m.color.set(o.tint); if (m.userData.tri) m.userData.tri.value = 1; if (o.then) o.then(m); m.needsUpdate = true;
    }).catch(() => { });
    return m;
  }
  function project(m, o) {
    const on = m.userData.tri = { value: 0 }; m.customProgramCacheKey = () => 'tri' + !!o.tri + (o.snow || 0);
    m.onBeforeCompile = s => {
      s.uniforms.triOn = on; s.uniforms.triS = { value: 1 / (o.tri || 1) }; s.uniforms.snowA = { value: o.snow || 0 };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 tP,tN,tW;varying mat3 tM;').replace('#include <project_vertex>', `#include <project_vertex>
        { vec3 k=vec3(1.);mat3 im=mat3(1.);
        #ifdef USE_INSTANCING
          im=mat3(instanceMatrix);k=vec3(length(im[0]),length(im[1]),length(im[2]));im=mat3(im[0]/k.x,im[1]/k.y,im[2]/k.z);
        #endif
        tP=position*k;tN=normal/k;mat3 mm=mat3(modelMatrix)*im;tW=mm*tN;tM=mat3(viewMatrix)*mm; }`);
      let f = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 tP,tN,tW;varying mat3 tM;uniform float triOn,triS,snowA;
        vec3 tB(){vec3 b=pow(abs(normalize(tN)),vec3(6.));return b/(b.x+b.y+b.z);}
        vec4 tS(sampler2D t,vec3 b){vec3 p=tP*triS;vec4 c=vec4(0.);if(b.x>.02)c+=texture2D(t,p.zy)*b.x;if(b.y>.02)c+=texture2D(t,p.xz)*b.y;if(b.z>.02)c+=texture2D(t,p.xy)*b.z;return c/max(.001,step(.02,b.x)*b.x+step(.02,b.y)*b.y+step(.02,b.z)*b.z);}
        float tH(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
          #define H(o) fract(sin(dot(i+o,vec3(127.1,311.7,74.7)))*43758.5453)
          return mix(mix(mix(H(vec3(0,0,0)),H(vec3(1,0,0)),f.x),mix(H(vec3(0,1,0)),H(vec3(1,1,0)),f.x),f.y),mix(mix(H(vec3(0,0,1)),H(vec3(1,0,1)),f.x),mix(H(vec3(0,1,1)),H(vec3(1,1,1)),f.x),f.y),f.z);}
        float snowy;`);
      if (o.tri) f = f.replace('#include <map_fragment>', `#ifdef USE_MAP
          vec4 mc=tS(map,tB());diffuseColor*=mc;
        #endif`).replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness;
        #ifdef USE_ROUGHNESSMAP
          roughnessFactor*=tS(roughnessMap,tB()).g;
        #endif`).replace('#include <normal_fragment_maps>', `#ifdef USE_NORMALMAP
          {vec3 b=tB(),p=tP*triS,q=normalize(tN);vec3 x=texture2D(normalMap,p.zy).xyz*2.-1.,y=texture2D(normalMap,p.xz).xyz*2.-1.,z=texture2D(normalMap,p.xy).xyz*2.-1.;
          vec3 d=vec3(0.,x.y,x.x)*b.x+vec3(y.x,0.,y.y)*b.y+vec3(z.xy,0.)*b.z;normal=normalize(tM*(q+d*normalScale.x)*(gl_FrontFacing?1.:-1.));}
        #endif`);
      if (o.snow) f = f.replace('#include <color_fragment>', `#include <color_fragment>
          {vec3 w=normalize(tW)*(gl_FrontFacing?1.:-1.);float n=tH(tP*1.3)*.6+tH(tP*4.1)*.4;snowy=smoothstep(.42,.6,w.y*.62+n*.42*snowA+snowA*.12-.18)*smoothstep(.05,.3,w.y);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.84,.93),snowy);}`).replace('#include <normal_fragment_maps>', m => m).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance*=1.-snowy;');
      s.fragmentShader = f;
    };
  }
  return { open, load, add, maps, dress, texture };
})();
