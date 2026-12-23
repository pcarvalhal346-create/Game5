/** The sky lives in a panorama whose rows crowd toward the horizon, where the weather is. */
export const PANO = /* glsl */ `
#define EL0 .07
vec2 pano(vec3 d){ float e=asin(clamp(d.y,-1.,1.)); return vec2(atan(d.z,d.x)*.15915494+.5,pow(clamp((e+EL0)/(1.5707963+EL0),0.,1.),.625)); }
vec3 unpano(vec2 uv){ float e=pow(uv.y,1.6)*(1.5707963+EL0)-EL0, a=(uv.x-.5)*6.2831853; return vec3(cos(e)*cos(a),sin(e),cos(e)*sin(a)); }
`;
/** Clear air: gradient, warm side toward the sun, darker opposite. */
export const AIR = /* glsl */ `
uniform vec3 uSun,uMoon,uZenith,uHorizon,uGlow; uniform float uNight;
vec3 air(vec3 d){
  float y=max(d.y,0.), s=max(dot(d,uSun),0.), flat_=dot(normalize(d.xz+1e-5),normalize(uSun.xz+1e-5));
  vec3 c=mix(uHorizon,uZenith,1.-exp(-y*4.2));
  float low=exp(-y*7.);
  c+=uGlow*low*pow(max(flat_*.5+.5,0.),3.)*.55*exp(-max(-uSun.y,0.)*3.);
  c+=uGlow*(pow(s,9.)*.28+pow(s,90.)*.55);
  c*=mix(1.,.8,low*max(-flat_,0.));
  c+=vec3(.05,.07,.12)*uNight*pow(max(dot(d,uMoon),0.),24.)*.5;
  return c;
}
`;
export const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

/** One slice of a tiling volume: R billows, G medium bubbles, B fine bubbles, A smooth variation. */
export const NOISE = /* glsl */ `
varying vec2 vUv; uniform float slice;
vec3 h3(vec3 p){ p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))); return fract(sin(p)*43758.5453); }
float worley(vec3 p,float f){ p*=f; vec3 i=floor(p), q=fract(p); float m=1.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 o=vec3(x,y,z); vec3 r=o+h3(mod(i+o,f))-q; m=min(m,dot(r,r)); } return 1.-sqrt(m); }
float grad(vec3 p,float f){ p*=f; vec3 i=floor(p),q=fract(p),u=q*q*q*(q*(q*6.-15.)+10.); float r=0.;
  for(int x=0;x<2;x++)for(int y=0;y<2;y++)for(int z=0;z<2;z++){ vec3 o=vec3(x,y,z), g=h3(mod(i+o,f)+7.)*2.-1.; vec3 w=mix(1.-u,u,o); r+=dot(g,q-o)*w.x*w.y*w.z; } return r; }
float perlin(vec3 p,float f){ float a=1.,s=0.,n=0.; for(int i=0;i<4;i++){ s+=a*grad(p,f); n+=a; a*=.5; f*=2.; } return clamp(s/n*1.5+.5,0.,1.); }
void main(){
  vec3 p=vec3(vUv,slice);
  float w1=worley(p,4.)*.6+worley(p,8.)*.28+worley(p,16.)*.12, w2=worley(p,8.)*.6+worley(p,16.)*.4, w3=worley(p,16.);
  float pw=clamp((perlin(p,4.)-(1.-w1)*.55)/(1.-(1.-w1)*.55),0.,1.);
  gl_FragColor=vec4(pw,w1*.55+w2*.45,w3*.6+w2*.4,perlin(p+.37,3.));
}`;

/** Marches the cloud layer and the storm cells for one direction. rgb: light toward the eye, a: how much sky still shows. */
export const CLOUDS = /* glsl */ `
precision highp float; precision highp sampler3D;
varying vec2 vUv; uniform sampler3D tNoise; ${PANO} ${AIR}
uniform vec3 uKey,uKeyLight,uAmbient; uniform vec2 uDrift; uniform float uCover,uThick,uRain,uTime,uHazeDist;
uniform vec4 uCell[2]; uniform vec4 uCellB[2]; // x, z, radius, top | strength, wind x, wind z, spin
const float ER=150000.; // a small world, so clouds meet the horizon
uniform float uJitter;
float rise(float t,float s){ return t*s+t*t/(2.*ER); }
float reach(float h,float s){ return ER*(-s+sqrt(max(s*s+2.*h/ER,0.))); }
float remap(float v,float a,float b){ return clamp((v-a)/(b-a),0.,1.); }
float dither(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }

/** Storms drag a deck of low cloud around with them. */
float nearCell(vec2 p){ float v=0.; for(int i=0;i<2;i++) v=max(v,uCellB[i].x*smoothstep(2.3,.9,length(p-uCell[i].xy)/uCell[i].z)); return v; }
float layer(vec3 p,float base,float deep,bool fine){
  float k=(p.y-base)/deep; if(k<0.||k>1.) return 0.;
  vec2 q=p.xz-uDrift;
  float big=textureLod(tNoise,vec3(q/14000.,.21),0.).a, c=clamp(uCover*1.12+(big-.5)*1.1*(1.-uCover*.55)+nearCell(p.xz)*.34,0.,1.);
  float s=textureLod(tNoise,vec3(q.x/3400.,p.y/2600.,q.y/3400.),0.).r;
  float d=remap(s*smoothstep(0.,.18,k)*smoothstep(1.,.35,k*(1.1-uThick*.4)),.78-c*.72,1.); d=remap(d,.05,1.);
  if(fine&&d>0.){ vec3 e=textureLod(tNoise,vec3(q.x/760.,p.y/640.,q.y/760.)+vec3(uTime*.0015,0.,0.),0.).rgb; d=remap(d,(1.-e.b)*.34,1.); }
  return d;
}
float cell(vec3 p,int i,bool fine){
  vec4 A=uCell[i], B=uCellB[i]; float H=A.w, k=p.y/H; if(k<0.||k>1.) return 0.;
  vec2 wind=B.yz, q=p.xz-A.xy-wind*p.y*.16; float R=A.z, r=length(q);
  float base=430./H, spin=uTime*.012*B.w, cs=cos(spin), sn=sin(spin); vec2 w=mat2(cs,sn,-sn,cs)*q;
  float grow=B.x;
  float tower=mix(1.02,.6,smoothstep(base,.55,k))+.08*sin(k*15.+R)*smoothstep(base,.35,k);
  float an=smoothstep(.66,.88,k); vec2 aq=p.xz-A.xy-wind*(p.y*.16+an*R*.9);
  float body=1.-r/(R*tower), anvil=(1.-length(aq)/(R*mix(.55,2.5,an)))*step(.62,k)*smoothstep(1.,.95,k);
  float f=max(body*smoothstep(1.02,.86,k),anvil*.62);
  float under=1.-r/(R*.42), wall=smoothstep(base-.11,base-.03,k+under*.05)*under; // lowered base in the middle
  f=mix(f,max(f*step(base,k+.012*sin(atan(q.y,q.x)*3.+spin*4.)),wall*1.1),step(k,base+.012));
  f*=smoothstep(0.,.35,grow); f-=(1.-grow)*.35;
  if(f<=-.42) return 0.;
  float stretch=mix(1.,2.6,an);
  vec4 n=textureLod(tNoise,vec3(w.x/(1150.*stretch),p.y/1000.-uTime*.004,w.y/(1150.*stretch)),0.);
  float d=remap(f*1.7+n.r*1.05-.42,.42,1.05);
  if(fine&&d>0.){ vec3 e=textureLod(tNoise,vec3(w.x/330.,p.y/300.-uTime*.007,w.y/330.),0.).rgb; d=remap(d,(1.-mix(e.b,e.g,.4))*mix(.52,.3,an),1.); }
  return d;
}
/** Grey curtains below a cell. */
float shaft(vec3 p,int i){
  vec4 A=uCell[i], B=uCellB[i]; if(p.y>520.) return 0.;
  vec2 q=p.xz-A.xy-B.yz*A.z*.35; float r=length(q)/A.z;
  float s=textureLod(tNoise,vec3((q+B.yz*p.y*.5)/900.,p.y/9000.+uTime*.01),0.).a;
  return B.x*smoothstep(.98,.4,r)*(.35+1.3*s)*smoothstep(-60.,120.,p.y);
}
void main(){
  vec3 rd=unpano(vUv); float s=max(rd.y,.0005), j=fract(dither(gl_FragCoord.xy)+uJitter);
  float mu=dot(rd,uKey), phase=mix(.55+.5*pow(max(mu,0.),6.)*2.2+.3*pow(max(mu,0.),40.)*4.,1.,.25);
  vec3 col=vec3(0.); float T=1.;
  vec3 far=air(normalize(vec3(rd.x,.03,rd.z))); 
  vec3 top=uAmbient*1.25+uZenith*.6, low=uAmbient*.42;
  // storm cells, nearest first
  vec3 cc=vec3(0.); float ct=1., cd=1e6;
  for(int o=0;o<2;o++){
    int i=o; if(length(uCell[1].xy)<length(uCell[0].xy)) i=1-o;
    if(uCellB[i].x<.02) continue;
    vec2 rdh=rd.xz, m=uCell[i].xy+uCellB[i].yz*uCell[i].z*.9; float R=uCell[i].z*3.0, a=dot(rdh,rdh), b=dot(rdh,m), c=dot(m,m)-R*R, D=b*b-a*c; if(D<0.) continue;
    float q=sqrt(D), t0=max((b-q)/a,0.), t1=min((b+q)/a,reach(uCell[i].w,s)); if(t1<=t0) continue;
    float dt=(t1-t0)/float(CELL_STEPS), t=t0+dt*j; vec3 acc=vec3(0.); float tr=1., wsum=0., dsum=0.;
    for(int n=0;n<CELL_STEPS;n++){
      vec3 p=vec3(rd.x*t,rise(t,s)+2.,rd.z*t);
      float d=cell(p,i,true);
      if(d>.001){
        float od=0.,st=95.; vec3 lp=p; for(int l=0;l<LIGHT_STEPS;l++){ lp+=uKey*st; od+=cell(lp,i,false)*st; st*=1.9; }
        float k=p.y/uCell[i].w, sh=exp(-od*.0085)*.9+exp(-od*.0018)*.16; sh*=.62+.38*(1.-exp(-d*6.));
        vec3 L=uKeyLight*sh*phase*.62*smoothstep(.1,.5,k*1.2)+mix(low*.42,top*.8,smoothstep(.12,.9,k))*(1.-d*.45);
        L=mix(L*vec3(.72,1.,.95),L,smoothstep(.1,.42,k)); // greenish shade under the storm
        float e=1.-exp(-d*dt*.016); acc+=tr*e*L; wsum+=tr*e; dsum+=tr*e*t; tr*=1.-e;
      }
      float r=shaft(p,i); if(r>.001){ float e=1.-exp(-r*dt*.0019); acc+=tr*e*(low*.8+uHorizon*.12+uKeyLight*.008); wsum+=tr*e; dsum+=tr*e*t; tr*=1.-e; }
      if(tr<.01) break; t+=dt;
    }
    if(wsum>.001){ float dist=dsum/wsum, hz=1.-exp(-pow(dist/uHazeDist,1.4)); acc=mix(acc,far*(1.-tr),hz); cc+=ct*acc; ct*=tr; cd=min(cd,dist); }
  }
  // the layer over the whole region
  vec3 lc=vec3(0.); float lt=1., ld=1e6;
  { float base=640.-uThick*180., deep=260.+uThick*620., t0=reach(base,s), t1=min(reach(base+deep,s),t0+7000.), dt=(t1-t0)/float(LAYER_STEPS), t=t0+dt*j, wsum=0., dsum=0.;
    float fade=smoothstep(26000.,12000.,t0);
    for(int n=0;n<LAYER_STEPS;n++){
      vec3 p=vec3(rd.x*t,rise(t,s),rd.z*t); float d=layer(p,base,deep,t0<9000.)*fade;
      if(d>.001){
        float od=0.,st=70.; vec3 lp=p; for(int l=0;l<LIGHT_STEPS;l++){ lp+=uKey*st; od+=layer(lp,base,deep,false)*st; st*=2.; }
        float k=(p.y-base)/deep, sh=exp(-od*.0105)*.85+exp(-od*.002)*.2*(1.-uThick*.6); sh*=.6+.4*(1.-exp(-d*6.));
        vec3 L=uKeyLight*sh*phase*.6+mix(low,top,smoothstep(0.,.8,k))*mix(1.,.34,uThick*uCover)*(1.-d*mix(.45,.8,uThick));
        float nc=nearCell(p.xz); L*=1.-nc*.6; L=mix(L,L*(.3+1.5*smoothstep(.25,.75,textureLod(tNoise,vec3((p.xz-uDrift)/2300.,.63),0.).a)),max(uThick*uCover,nc*.6));
        float e=1.-exp(-d*dt*.013); lc+=lt*e*L; wsum+=lt*e; dsum+=lt*e*t; lt*=1.-e;
      }
      if(lt<.01) break; t+=dt;
    }
    if(wsum>.001){ ld=dsum/wsum; float hz=1.-exp(-pow(ld/uHazeDist,1.3)); lc=mix(lc,far*(1.-lt),hz); }
  }
  if(cd<ld){ col=cc+ct*lc; } else { col=lc+lt*cc; } T=ct*lt;
  // thin high streaks
  if(rd.y>.02){ vec2 q=rd.xz/(rd.y+.12); float ci=smoothstep(.5,.85,textureLod(tNoise,vec3(q.x*.05+uDrift.x*1e-5,q.y*.16,.6),0.).a)*smoothstep(.02,.25,rd.y)*(1.-uThick)*.45; col+=T*ci*(uKeyLight*.2*phase+top*.5); T*=1.-ci*.6; }
  // heavy rain or fog closes the horizon
  float shut=smoothstep(6000.,900.,uHazeDist)*exp(-max(rd.y,0.)*3.); col=mix(col,(far*.75+low*.5),shut); T*=1.-shut;
  gl_FragColor=vec4(max(col,0.),T);
}`;

/** The finished sky for a direction: air, stars, sun, clouds and the glow of lightning. */
export const COMPOSE = /* glsl */ `
uniform sampler2D tPanoA,tPanoB; uniform float uFade; uniform vec4 uFlash; uniform vec3 uFlashTint;
uniform vec2 uTexel;
vec4 cloudsAt(vec3 d){ vec2 u=pano(d); return mix(texture2D(tPanoA,u),texture2D(tPanoB,u),uFade); }
vec4 cloudsSoft(vec3 d){ vec2 u=pano(d), e=uTexel; vec4 a=vec4(0.),b=a; // hides the grain of the march
  for(int i=0;i<4;i++){ vec2 q=u+e*vec2(i==0||i==3?-.6:.6,i<2?-.6:.6)+e*vec2(i==1?.4:0.,i==2?.4:0.); a+=texture2D(tPanoA,q); b+=texture2D(tPanoB,q); } return mix(a,b,uFade)*.25; }
vec3 skyWith(vec3 d,vec4 c){ vec3 o=air(d)*c.a+c.rgb;
  float g=.6*uFlash.w*exp(-pow(acos(clamp(dot(d,normalize(uFlash.xyz)),-1.,1.))*3.,2.)); float l=dot(c.rgb,vec3(.33));
  return o+uFlashTint*g*(1.-c.a)*(.25+l*2.2); }
vec3 skyAt(vec3 d){ return skyWith(d,cloudsAt(d)); }
`;
