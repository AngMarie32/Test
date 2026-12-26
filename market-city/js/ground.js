/* Streets drawn by the graphics card from their real geometry, so kerbs and cobbles stay sharp
   however close the camera comes. The painted map shows until the photographed surfaces load. */
const Ground = (() => {
  const LAYERS = { wizard: ['snow', 'cobble', 'ashlar'], spy: ['conc', 'road', 'pave'] };
  function make(theme, map) {
    const m = new THREE.MeshStandardMaterial({ map, roughness: .95 }), pack = 'tex-' + theme, spy = theme === 'spy';
    Promise.all(LAYERS[theme].map(k => Assets.maps(pack, k))).then(([a, b, c]) => {
      m.map = null; m.normalMap = null; m.userData.on = true;
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, { aC: { value: a.c }, aN: { value: a.n }, bC: { value: b.c }, bN: { value: b.n }, cC: { value: c.c }, cN: { value: c.n } });
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 gP;').replace('#include <begin_vertex>', '#include <begin_vertex>\ngP=(modelMatrix*vec4(position,1.)).xz;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec2 gP;uniform sampler2D aC,aN,bC,bN,cC,cN;
          float gh(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.5453);}
          float gn(vec2 v){vec2 i=floor(v),f=fract(v);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}
          float gW,gS,gL,gE;vec3 gNor;float gRough;
          /* distance from the middle of the nearest street; q is the position along it */
          float street(vec2 p,out vec2 q){float r=length(p),a=atan(p.y,p.x);float R=abs(r-18.)<abs(r-62.)?18.:abs(r-62.)<abs(r-88.)?62.:88.;float d=abs(r-R);q=vec2(r-R,a*R);
            float k=mod(a,.7853982)-.3926991,s=abs(r*sin(k));if(r>18.&&s<d){d=s;q=vec2(r*sin(k),r);}float e=abs(r-40.)+1.55;if(e<d){d=e;q=vec2(r-40.,a*40.);}return d;}`)
          .replace('#include <map_fragment>', `vec2 q;float d=street(gP,q),R=length(gP),n1=gn(gP*.55),n2=gn(gP*2.3);` + (spy ? `
            gW=1.-smoothstep(3.42,3.5,d);gS=smoothstep(3.5,3.56,d)*(1.-smoothstep(5.3,5.36,d));float kerb=smoothstep(3.46,3.52,d)*(1.-smoothstep(3.70,3.76,d));float plaza=1.-smoothstep(14.4,14.5,R);gS=max(gS*(1.-plaza),plaza);gW*=1.-plaza;
            vec3 lot=texture2D(aC,gP*.21).rgb*(.26+.20*n1)*vec3(.78,.88,1.),road=texture2D(bC,gP*.33).rgb*(.62+.5*n2*n1),pave=texture2D(cC,gP*.42).rgb*vec3(.44,.47,.52);
            float wear=gn(vec2(q.x*2.2,q.y*.12));road*=.82+.3*wear;float dash=step(.45,fract(q.y/4.4))*(1.-smoothstep(.055,.075,abs(q.x))),edge=smoothstep(3.02,3.04,d)*(1.-smoothstep(3.13,3.15,d));float paint=max(dash*.8,edge*.34)*(.45+.55*n2)*step(d,3.4);
            vec2 g=abs(fract(gP/6.)-.5)*6.;float line=(1.-smoothstep(.02,.05,3.-max(g.x,g.y)))*(1.-gW)*(1.-gS);
            vec3 col=mix(mix(lot,road,gW),pave,gS);col=mix(col,vec3(.62,.66,.70),paint*gW);col=mix(col,vec3(.24,.26,.30),kerb*(1.-plaza));diffuseColor.rgb*=col;
            float wet=smoothstep(.42,.66,gn(gP*.23)+.25*n2-.12);gRough=mix(mix(.92,.46,gW),.72,gS);gRough=mix(gRough,.09,wet*(gW*.95+gS*.55));gE=(smoothstep(3.70,3.72,d)*(1.-smoothstep(3.76,3.78,d))*(1.-plaza)+(1.-smoothstep(.02,.07,abs(R-13.8))))*.34+line*.05;
            vec3 na=texture2D(aN,gP*.21).xyz*2.-1.,nb=texture2D(bN,gP*.33).xyz*2.-1.,nc=texture2D(cN,gP*.42).xyz*2.-1.;gNor=normalize(mix(mix(na,nb,gW),nc,gS)*vec3(vec2(1.-wet*.85),1.));` : `
            float w=3.55+(n1-.5)*.9+(n2-.5)*.4;gW=1.-smoothstep(w-.25,w+.12,d);float plaza=1.-smoothstep(13.6,14.6,R+n2);gW=max(gW*(1.-plaza),plaza*.0);gS=plaza;
            float drift=smoothstep(.48,.74,n1*.62+n2*.38)*.9;gW*=1.-drift*.75;
            vec3 sn=mix(texture2D(aC,gP*.13).rgb,texture2D(aC,gP.yx*.047+.3).rgb,.5)*vec3(.80,.86,.97)*(.80+.24*n1),co=texture2D(bC,gP*.36).rgb*.92,as=texture2D(cC,gP*.36).rgb*.8;
            float rut=smoothstep(.55,.95,1.-abs(abs(q.x)-1.1)*1.4)*gW;co*=1.-.25*rut;vec3 col=mix(sn,co,gW);col=mix(col,mix(as,sn,drift*.6),gS);diffuseColor.rgb*=col;
            gRough=mix(.82,.55,gW);gE=0.;vec3 na=texture2D(aN,gP*.13).xyz*2.-1.,nb=texture2D(bN,gP*.36).xyz*2.-1.,nc=texture2D(cN,gP*.36).xyz*2.-1.;
            float bank=exp(-pow((d-w-.35)*2.2,2.));gNor=normalize(mix(mix(na*vec3(.55,.55,1.),nb*vec3(1.5,1.5,1.),gW),nc,gS*(1.-drift))+vec3((n2-.5)*bank*1.2,(n1-.5)*bank*1.2,0.));`))
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gRough;')
          .replace('#include <normal_fragment_maps>', 'normal=normalize((viewMatrix*vec4(gNor.x,gNor.z,-gNor.y,0.)).xyz);')
          .replace('#include <emissivemap_fragment>', spy ? 'totalEmissiveRadiance+=vec3(.05,.62,.80)*gE*1.1;' : '');
      }; m.customProgramCacheKey = () => 'ground-' + theme; m.needsUpdate = true;
    }).catch(() => { });
    return m;
  }
  return { make };
})();
