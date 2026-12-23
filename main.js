import {createIngredients,createBackdropIngredients} from './ingredients.js?v=17';
import * as THREE from './vendor/three/build/three.module.js';
import {createLookdev} from './studio-lookdev.js?v=14';
import { GLTFLoader } from './vendor/three/examples/jsm/loaders/GLTFLoader.js';
function studioEnvironment(renderer,scene){
 const studio=new THREE.Scene();studio.background=new THREE.Color(0x283832);const pmrem=new THREE.PMREMGenerator(renderer);
 const panel=(x,y,z,w,h,rgb)=>{
  const mat=new THREE.MeshBasicMaterial({color:new THREE.Color(...rgb),toneMapped:false,side:THREE.DoubleSide});
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),mat);m.position.set(x,y,z);m.lookAt(0,0,0);studio.add(m);
 };
 // Large photographic softboxes; a thin strip and smaller top card for crisp metal highlights.
 panel(-5,3,2.7,2.5,5.8,[4.3,4.1,3.8]);panel(4,3,-4,1.35,5.7,[4.2,4.5,5.0]);panel(1,5,1,2.8,1.9,[2.5,2.6,2.6]);
 panel(4.6,.8,4,.28,5.1,[5.2,5.0,4.7]);panel(-3,-1,-3,3,4,[.60,.68,.60]);panel(0,-4,1,6,5,[.15,.18,.15]);
 const target=pmrem.fromScene(studio,.015);scene.environment=target.texture;scene.environmentIntensity=.79;
 studio.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});pmrem.dispose();
}
const waterColors=[{value:new THREE.Color('#2bbc51')},{value:new THREE.Color('#107734')},{value:new THREE.Color('#064128')}];
const refractionTarget=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:true});
refractionTarget.texture.minFilter=THREE.LinearFilter;refractionTarget.texture.magFilter=THREE.LinearFilter;
const refractionResolution={value:new THREE.Vector2(1,1)};
function opticalWater(strength,opacity){
 return new THREE.ShaderMaterial({
  uniforms:{screenTexture:{value:refractionTarget.texture},resolution:refractionResolution,lightColor:waterColors[0],baseColor:waterColors[1],edgeColor:waterColors[2],strength:{value:strength},fade:{value:opacity}},
  transparent:true,depthWrite:false,side:THREE.DoubleSide,toneMapped:false,
  vertexShader:`
    varying vec3 vN;varying vec3 vV;
    void main(){vec4 p=vec4(position,1.0);vec3 n=normal;
      #ifdef USE_INSTANCING
      p=instanceMatrix*p;n=mat3(instanceMatrix)*n;
      #endif
      vec4 mv=modelViewMatrix*p;vN=normalize(normalMatrix*n);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}
  `,
  fragmentShader:`
    uniform sampler2D screenTexture;uniform vec2 resolution;uniform vec3 lightColor,baseColor,edgeColor;uniform float strength,fade;
    varying vec3 vN;varying vec3 vV;
    vec3 backdrop(vec2 uv){
      float t=clamp(dot(uv-vec2(.5),vec2(.866,-.5))+.5,0.,1.);
      vec3 b=mix(edgeColor,baseColor,smoothstep(0.,.67,t));b=mix(b,edgeColor,smoothstep(.67,1.,t));
      float spot=1.-smoothstep(0.,.89,length((uv-vec2(.73,.58))/vec2(.95,.83)));
      return mix(b,lightColor,spot);
    }
    void main(){
     vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;vec3 V=normalize(vV);
     float ndv=abs(dot(N,V));float F=pow(1.-ndv,3.);
     vec2 uv=gl_FragCoord.xy/resolution;
     vec2 refrUV=clamp(uv+N.xy*strength*(.55+.45*F),.001,.999);
     vec4 sampleColor=texture2D(screenTexture,refrUV);
     vec3 bg=backdrop(refrUV);
     vec3 through=mix(bg,sampleColor.rgb,clamp(sampleColor.a,0.,1.));
     // Contrasting, thin bright studio reflections and an optical dark edge.
     vec3 H1=normalize(vec3(-.65,.55,.9)+V),H2=normalize(vec3(.85,.13,.52)+V);
     float s1=pow(max(dot(N,H1),0.),100.),s2=pow(max(dot(N,H2),0.),180.);
     float spec=1.30*s1+1.10*s2;
     vec3 rgb=through*(.82+.16*ndv)+vec3(.92,.98,1.)*(spec+.28*pow(1.-ndv,5.));
     float alpha=fade*clamp(.30+.47*F+.38*sampleColor.a+.60*spec,.0,1.);
     gl_FragColor=vec4(rgb,alpha);
     #include <colorspace_fragment>
    }
  `
 });
}
const realWaterMaterial=opticalWater(.033,1.);
let lastRefractionP=-10,lastRefractionAt=-1000;function renderWithRefraction(scene,camera,renderer,p){
 const active=p>.524&&p<.87;
 const now=performance.now();if(active&&(Math.abs(p-lastRefractionP)>.0027||now-lastRefractionAt>150)&&now-lastRefractionAt>25){lastRefractionP=p;lastRefractionAt=now;
  const size=renderer.getDrawingBufferSize(new THREE.Vector2());refractionResolution.value.copy(size);
  const w=Math.max(2,Math.round(size.x*.82)),h=Math.max(2,Math.round(size.y*.82));
  if(refractionTarget.width!==w||refractionTarget.height!==h)refractionTarget.setSize(w,h);
  const hidden=[];scene.traverse(o=>{
   if(o.isMesh&&o.visible){
    const mats=Array.isArray(o.material)?o.material:[o.material];
    if(mats.some(m=>m===realWaterMaterial||m===watermat||m.transmission>0)){hidden.push(o);o.visible=false;}
   }
  });
  renderer.setRenderTarget(refractionTarget);renderer.clear();renderer.render(scene,camera);
  renderer.setRenderTarget(null);
  for(const o of hidden)o.visible=true;
 }
 renderer.render(scene,camera);
}
let physicalWater=null,waterFrames=[],waterReady=false,realTab=null,realFlap=null,realModel=null;
const tabAxis=new THREE.Vector3(.8314,0,-.5557).normalize();
function loadProduct(product,scene){
 const proxy=product.children.slice();
 new GLTFLoader().load('./assets/sprite-real.glb',gltf=>{
  realModel=gltf.scene;realModel.name='Source Blender product';
  realTab=realModel.getObjectByName('Can_Pull_Tab');realFlap=realModel.getObjectByName('Can_Lid_Flap_v007');
  realModel.traverse(o=>{
   if(!o.isMesh)return; o.castShadow=!o.name.startsWith('Drops_');o.receiveShadow=!o.name.startsWith('Drops_');
   const mats=Array.isArray(o.material)?o.material:[o.material];
   for(const m of mats){
    if(m.name.startsWith('Water |')){m.transmission=1;m.ior=1.333;m.thickness=.016;m.roughness=.026;m.envMapIntensity=1.02;m.clearcoat=.06;}
    if(m.name==='Sprite_Label'){m.envMap=scene.environment;m.envMapIntensity=.94;m.roughness=Math.max(.19,m.roughness);if(m.normalScale)m.normalScale.set(.72,.72)}
    if(m.name.includes('Aluminum')||m.name.includes('Alu_Cut')){m.envMap=scene.environment;m.envMapIntensity=1.15;}
   }
  });
  for(const o of proxy)o.visible=false;
  product.add(realModel);
  document.documentElement.dataset.model='real';
 },undefined,e=>{console.error('Real product unavailable',e);document.documentElement.dataset.model='proxy'});
 fetch('./assets/splash-physics.bin').then(r=>{if(!r.ok)throw new Error('Splash asset missing');return r.arrayBuffer()}).then(buffer=>{
  const v=new DataView(buffer);if(v.getUint32(0,false)!==0x53504c31)throw new Error('Invalid splash sequence');
  const count=v.getUint32(4,true);let offset=8;
  for(let i=0;i<count;i++){
   const frame=v.getUint32(offset,true),verts=v.getUint32(offset+4,true),n=v.getUint32(offset+8,true);offset+=12;
   const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(buffer,offset,verts*3),3));offset+=verts*12;
   geo.setIndex(new THREE.BufferAttribute(new Uint32Array(buffer,offset,n),1));offset+=n*4;geo.computeVertexNormals();geo.computeBoundingSphere();waterFrames.push({frame,geo});
  }
  physicalWater=new THREE.Mesh(waterFrames[0].geo,realWaterMaterial);physicalWater.visible=false;physicalWater.frustumCulled=false;scene.add(physicalWater);waterReady=true;
  document.documentElement.dataset.water='physical';
 }).catch(e=>console.error(e))
}
function updateActualProduct(p,pop){
 if(!realModel)return;
 // Original mechanical axis, lifted quickly and settling back after the snap.
 const tabAngle=tabMotion(p);
 if(realTab)realTab.quaternion.setFromAxisAngle(tabAxis,tabAngle);
 if(realFlap)realFlap.quaternion.setFromAxisAngle(tabAxis,-1.32645*pop);
}
function updateWater(p){
 if(!waterReady)return;
 physicalWater.visible=p>.528&&p<.865;realWaterMaterial.uniforms.fade.value=1-step(p,.70,.865);
 if(!physicalWater.visible)return;
 const f=waterMotion(p);
 let idx=0;while(idx<waterFrames.length-1&&waterFrames[idx+1].frame<=f)idx++;
 physicalWater.geometry=waterFrames[idx].geo;physicalWater.scale.set(1+.17*step(p,.58,.65),1.0,1+.08*step(p,.58,.65));
}

const $=s=>document.querySelector(s), container=$('#scene');let renderer;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});}catch(e){$('#error').hidden=false;throw e;}
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.transmissionResolutionScale=.63;renderer.setPixelRatio(Math.min(devicePixelRatio,1.65));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.0;container.appendChild(renderer.domElement);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(40,1,.01,100);
const lookdev=createLookdev(renderer,scene);scene.add(new THREE.HemisphereLight(0xf0f5ff,0x343d33,.36));
function light(color,power,x,y,z){const l=new THREE.DirectionalLight(color,power);l.position.set(x,y,z);scene.add(l);return l}
const key=light(0xfff4db,2.65,-5.0,5.0,2.4);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.autoUpdate=false;key.shadow.needsUpdate=true;Object.assign(key.shadow.camera,{left:-4.2,right:4.2,top:4.2,bottom:-4.2,near:.2,far:22});key.shadow.normalBias=.016;key.shadow.bias=-.00018;key.shadow.radius=3;
light(0xd3e9ff,1.55,4.2,3.5,-5);light(0xe5f2ff,.28,-6,2,-3);light(0xffffff,.18,3,0,4);const fruitBounce=light(0xfff9e6,.58,0,-2.4,6.0);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(16,16),new THREE.ShadowMaterial({color:0x092b19,opacity:.22,depthWrite:false}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=256;const gc=shadowCanvas.getContext('2d');const rg=gc.createRadialGradient(128,128,3,128,128,127);rg.addColorStop(0,'rgba(7,33,18,.46)');rg.addColorStop(.40,'rgba(7,33,18,.24)');rg.addColorStop(1,'rgba(7,33,18,0)');gc.fillStyle=rg;gc.fillRect(0,0,256,256);const contactShadow=new THREE.Mesh(new THREE.PlaneGeometry(2.9,2.1),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,opacity:0,depthWrite:false}));contactShadow.rotation.x=-Math.PI/2;scene.add(contactShadow);
const mat=(color,rough=.46,metal=.14)=>new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal});
const silver=mat(0xb9c8b6,.28,.64), green=mat(0x29ad3d,.5,.12), dark=mat(0x081d13,.7,.1), lime=mat(0xb7e84d,.4,.1), watermat=opticalWater(.018,.92);
const product=new THREE.Group(), rig=new THREE.Group(), lid=new THREE.Group();scene.add(rig);rig.add(product);product.add(lid);
const cvs=document.createElement('canvas');cvs.width=1024;cvs.height=512;const g=cvs.getContext('2d');g.fillStyle='#209441';g.fillRect(0,0,1024,512);g.fillStyle='#e6ffe9';g.font='italic bold 142px Arial';g.textAlign='center';g.fillText('Sprite',512,255);g.font='36px Arial';g.fillStyle='#c3f35d';g.fillText('LEMON-LIME',512,322);
const tex=new THREE.CanvasTexture(cvs);tex.colorSpace=THREE.SRGBColorSpace;tex.wrapS=THREE.RepeatWrapping;tex.offset.x=.5;tex.anisotropy=renderer.capabilities.getMaxAnisotropy();const wrap=new THREE.MeshStandardMaterial({map:tex,roughness:.5,metalness:.1});
function mesh(geo,m,parent=product,x=0,y=0,z=0){const o=new THREE.Mesh(geo,m);o.position.set(x,y,z);parent.add(o);return o}
mesh(new THREE.CylinderGeometry(.75,.72,2.30,50,1,true),wrap);mesh(new THREE.CylinderGeometry(.75,.70,.13,50),green,product,1e-3,-1.14,0);
mesh(new THREE.CylinderGeometry(.70,.75,.13,50),green,product,0,1.15,0);
mesh(new THREE.CylinderGeometry(.66,.68,.065,48),silver,product,0,-1.235,0);
function rim(y,r=.705){let o=mesh(new THREE.TorusGeometry(r,.048,12,64),silver,product,0,y,0);o.rotation.x=Math.PI/2;}rim(1.252);rim(-1.205,.665);
mesh(new THREE.CylinderGeometry(.68,.68,.035,48),silver,lid,0,1.23,0);
const hole=mesh(new THREE.CircleGeometry(.32,36),dark,lid,0,1.251,.215);hole.scale.set(.86,1.02,1);hole.rotation.x=-Math.PI/2;hole.visible=false;
const flapPivot=new THREE.Group();flapPivot.position.set(0,1.26,-.12);lid.add(flapPivot);
const flap=mesh(new THREE.CircleGeometry(.32,36),silver,flapPivot,0,.002,.33);flap.rotation.x=-Math.PI/2;flap.scale.x=.86;flap.material=mat(0xa7b4a4,.33,.5);
const tabPivot=new THREE.Group();tabPivot.position.set(0,1.28,-.12);lid.add(tabPivot);
const tab=mesh(new THREE.TorusGeometry(.25,.075,12,36),silver,tabPivot,0,0,-.24);tab.scale.set(.84,1.35,1);tab.rotation.x=Math.PI/2;
mesh(new THREE.CylinderGeometry(.067,.067,.035,20),silver,lid,0,1.29,-.12);
const drops=new THREE.Group();product.add(drops);const dotGeo=new THREE.SphereGeometry(1,16,10);
let seed=127;function rnd(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296}
for(let i=0;i<52;i++){let a=rnd()*Math.PI*2,y=(rnd()-.5)*2.15,r=.021+rnd()*.038;let o=mesh(dotGeo,watermat,drops,.75*Math.cos(a),y,.75*Math.sin(a));o.scale.set(r,r*1.2,r)}
const splash=new THREE.Group();scene.add(splash);let particles=[];const particleBatch=new THREE.InstancedMesh(dotGeo,watermat,96);particleBatch.frustumCulled=false;splash.add(particleBatch);
for(let i=0;i<96;i++){const a=rnd()*Math.PI*2,b=(rnd()-.5)*1.8,r=.012+Math.pow(rnd(),2)*.050;let o=new THREE.Object3D();particles.push({o,a,b,r,index:i,offset:rnd()*.12,speed:.6+rnd()*1.8});}
const sheets=[];for(let side of [-1,1]){for(let wave=0;wave<3;wave++){let pts=[];for(let j=0;j<=18;j++){let t=j/18,ang=(side<0?Math.PI:0)+side*(.3+t*1.25);pts.push(new THREE.Vector3(Math.cos(ang)*(1.0+t*.8),-.4+Math.sin(t*Math.PI)*(.6+wave*.18),-.35+Math.sin(ang)*.75))}let curve=new THREE.CatmullRomCurve3(pts);let o=mesh(new THREE.TubeGeometry(curve,28,.033+wave*.01,6,false),watermat,splash);sheets.push(o)}}
const ringMat=new THREE.LineBasicMaterial({color:0xb1d998,transparent:true,opacity:.25});
const deck=new THREE.Group();scene.add(deck);for(let r of [1.25,1.65,2.1,2.7]){let arr=[];for(let i=0;i<=72;i++){let a=i*2*Math.PI/72;arr.push(new THREE.Vector3(r*Math.cos(a),-1.29,r*Math.sin(a)))}let line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(arr),ringMat);deck.add(line)}
const grid=new THREE.GridHelper(22,22,0x345a3b,0x193d29);grid.position.y=-1.44;grid.material.transparent=true;grid.material.opacity=.18;scene.add(grid);
const lightSweep=light(0xe6ffc4,1.7,4,1,6);
const ease=x=>x*x*(3-2*x), clamp=x=>Math.min(1,Math.max(0,x)),step=(p,a,b)=>ease(clamp((p-a)/(b-a)));
let mobile=false;
function resize(){const w=container.clientWidth,h=container.clientHeight;mobile=w<721;renderer.setSize(w,h,false);camera.aspect=w/h;camera.fov=mobile?54:40;camera.updateProjectionMatrix();}resize();addEventListener('resize',resize);

// Each channel is an independent monotone cubic Hermite curve.
// Tangents are continuous between keys, with no overshoot on monotonic segments.
function curve(keys){
 const slopes=keys.slice(0,-1).map(([t,v],i)=>(keys[i+1][1]-v)/(keys[i+1][0]-t));
 const tangent=keys.map((_,i)=>i===0||i===keys.length-1?0:
   slopes[i-1]*slopes[i]<=0?0:2*slopes[i-1]*slopes[i]/(slopes[i-1]+slopes[i]));
 return p=>{
  if(p<=keys[0][0])return keys[0][1];if(p>=keys.at(-1)[0])return keys.at(-1)[1];
  let i=0;while(p>keys[i+1][0])i++;const [t0,v0]=keys[i],[t1,v1]=keys[i+1],h=t1-t0,x=(p-t0)/h,x2=x*x,x3=x2*x;
  return (2*x3-3*x2+1)*v0+(x3-2*x2+x)*h*tangent[i]+(-2*x3+3*x2)*v1+(x3-x2)*h*tangent[i+1];
 }
}
const channels={
 y:curve([[0,-.72],[.07,-.10],[.16,.07],[.24,0],[.78,0],[.9,.04],[1,.04]]),
 tilt:curve([[0,-.18],[.12,.07],[.25,-.02],[.34,.06],[.43,-.03],[.53,.04],[.75,.13],[.89,-.025],[1,0]]),
 yaw:curve([[0,-.32],[.12,.03],[.25,.32],[.34,.42],[.43,.46],[.55,.58],[.64,.8],[.70,1.06],[.75,2.5],[.79,5.2],[.86,6.2],[1,Math.PI*2]]),
 bank:curve([[0,-.12],[.14,.08],[.26,.03],[.34,-.03],[.42,.02],[.55,-.05],[.76,-.13],[.87,.02],[1,0]]),
 az:curve([[0,-.4],[.13,-.14],[.23,.32],[.31,.48],[.37,.38],[.43,.17],[.50,.12],[.58,-.07],[.68,-.24],[.77,-.04],[.88,.13],[1,.12]]),
 el:curve([[0,.1],[.14,.12],[.23,.19],[.27,.38],[.34,1.06],[.40,1.12],[.45,.88],[.52,.35],[.57,.12],[.67,.13],[.80,.09],[1,.13]]),
 dist:curve([[0,6.65],[.13,6.05],[.23,5.65],[.28,4.85],[.34,3.18],[.43,3.25],[.53,6.0],[.58,6.55],[.67,5.95],[.76,6.05],[.86,6.3],[1,5.55]]),
 fy:curve([[0,-.1],[.18,.03],[.26,.31],[.34,1.11],[.43,1.08],[.53,.1],[.68,.02],[1,.04]]),
 roll:curve([[0,-.05],[.17,.05],[.26,.13],[.35,.47],[.373,.42],[.415,-.38],[.46,-.15],[.56,0],[.7,-.07],[.81,.05],[.9,0],[1,0]]),
 shift:curve([[0,.15],[.23,.13],[.34,.23],[.44,.23],[.55,.15],[.7,.13],[.87,.12],[1,.14]]),
 open:curve([[0,0],[.365,0],[.38,.07],[.402,.95],[.42,1],[1,1]])
};
const chapters=[{at:0,title:'A burst of refreshment.',text:'Lemon. Lime. Nothing in between.'},{at:.25,title:'Made to stay cool.',text:'The anticipation is part of the taste.'},{at:.37,title:'That unmistakable snap.',text:'A little pressure. A lot of fizz.'},{at:.54,title:'Refreshment hits different.',text:'An ice-cold finish.'}];
const heads=[...document.querySelectorAll('.headline')], fill=$('#fill'), stage=$('#stage'), title=$('#chapterTitle'), desc=$('#chapterText'), num=$('#chapterNum');
let shadowProgress=-10;let curr=0,last=performance.now(),active=-1,wire=false;
$('#restart').onclick=(e)=>{e.preventDefault();scrollTo({top:0,behavior:'smooth'})};
$('.brand').onclick=e=>{e.preventDefault();scrollTo({top:0,behavior:'smooth'})};
$('#next').onclick=()=>scrollTo({top:Math.min(1,curr+.20)*(stageLength()),behavior:'smooth'});
const focus=new THREE.Vector3(), orbitVector=new THREE.Vector3();
const switches=[.245,.373,.533];
const spanNodes=heads.map(h=>[...h.querySelectorAll('.word')].map(word=>{
 const value=word.textContent;word.textContent='';return [...value].map(c=>{const s=document.createElement('span');s.className='letter';s.textContent=c;word.append(s);return s;});
}));
const stageLength=()=>Math.max(1,document.querySelector('#experience').offsetHeight-innerHeight);
const navButtons=[...document.querySelectorAll('.menu button')];
navButtons.forEach(b=>b.onclick=()=>scrollTo({top:Number(b.dataset.progress)*stageLength(),behavior:'smooth'}));
document.querySelector('.top-link').onclick=e=>{e.preventDefault();scrollTo({top:0,behavior:'smooth'})};
const palettes=[
 {at:0,colors:['#1aa451','#0a5436','#04251b','#f9f9df','#d9f68e']},
 {at:.24,colors:['#40b7ad','#1d817b','#0b5954','#f4ffec','#ccf6df']},
 {at:.40,colors:['#e1fa72','#c4df42','#a4c42c','#103d20','#154522']},
 {at:.58,colors:['#49b751','#168633','#07512a','#f7f7da','#dfff9a']},
 {at:.91,colors:['#37ae63','#126e3a','#074127','#f9f9df','#d9f68e']}
];
const cssColors=['--light','--base','--edge','--fg','--detail'];
function colorAt(p){
 let i=0;while(i<palettes.length-2&&p>palettes[i+1].at)i++;
 const a=palettes[i],b=palettes[i+1],t=step(p,b.at-.065,b.at);
 for(let j=0;j<cssColors.length;j++){
  const color=new THREE.Color(a.colors[j]).lerp(new THREE.Color(b.colors[j]),j>=3?(t>.54?1:0):t);
  stage.style.setProperty(cssColors[j],'#'+color.getHexString());if(j<3)waterColors[j].value.copy(color);
 }
}
const animateFruit=createIngredients(scene);const animateBackdrop=createBackdropIngredients(scene);loadProduct(product,scene);const tabMotion=curve([[0,0],[.37,0],[.385,-.20],[.402,-.75],[.435,-.66],[.49,-.25],[1,-.25]]);const waterMotion=curve([[.528,119],[.55,125],[.59,136],[.64,142],[.70,159],[.77,175]]);

function draw(p,t){const lightBalance=lookdev.update(p);fruitBounce.intensity=.25+.62*lightBalance;
 const c=channels, pop=c.open(p);if(Math.abs(p-shadowProgress)>.0015){key.shadow.needsUpdate=true;shadowProgress=p;}
 rig.position.set(0,0,0);product.position.set(0,c.y(p),0);ground.position.y=c.y(p)-1.39;ground.material.opacity=.035*(1-step(p,.18,.30))+.035*step(p,.83,.95);ground.visible=ground.material.opacity>.003;contactShadow.position.set(.22,c.y(p)-1.36,-.13);contactShadow.material.opacity=.9*(1-step(p,.2,.3))+.85*step(p,.84,.96);contactShadow.visible=contactShadow.material.opacity>.01;product.rotation.set(c.tilt(p),c.yaw(p),c.bank(p));
 tabPivot.rotation.x=-1.02*pop;flapPivot.rotation.x=1.35*pop;hole.visible=pop>.21;updateActualProduct(p,pop);updateWater(p);
 const az=c.az(p),el=c.el(p),dist=c.dist(p);
 const impact=Math.sin((p-.397)*260)*Math.exp(-Math.pow((p-.405)/.008,2))*.018;
 focus.set(0,c.fy(p),0);orbitVector.set(Math.sin(az)*Math.cos(el)*dist,Math.sin(el)*dist,Math.cos(az)*Math.cos(el)*dist);
 camera.position.copy(focus).add(orbitVector);camera.lookAt(focus);camera.rotateZ(c.roll(p)+impact);
 const shift=mobile?0:c.shift(p),vertical=mobile?-.10:0;
 camera.setViewOffset(container.clientWidth,container.clientHeight,-container.clientWidth*shift,container.clientHeight*vertical,container.clientWidth,container.clientHeight);animateBackdrop(camera,dist,shift,t,p);
 deck.visible=false;grid.visible=false;
 const u=clamp((p-.53)/.27),fadeOut=1-step(p,.72,.87);
 splash.visible=p>.53&&p<.87;splash.position.copy(product.position);
 for(const d of particles){
  const q=clamp((u-d.offset)/(1-d.offset)),spread=1-Math.pow(1-q,3.5);
  const radius=.22+(d.speed+.38)*spread;
  d.o.position.set(Math.cos(d.a)*radius,d.b*.42+Math.sin(q*Math.PI)*(.65+d.r*5)-q*q*.65,-.38+Math.sin(d.a)*radius*.75);
  const r=d.r*step(u,d.offset,d.offset+.075)*fadeOut;d.o.scale.set(r*.79,r*(1.10+.5*(1-q)),r*.83);d.o.rotation.z=-Math.cos(d.a)*.7;d.o.rotation.x=Math.sin(d.a)*.55;d.o.updateMatrix();particleBatch.setMatrixAt(d.index,d.o.matrix);
 }
 particleBatch.instanceMatrix.needsUpdate=true;for(let i=0;i<sheets.length;i++){const o=sheets[i];o.visible=!waterReady;o.scale.setScalar(Math.max(.001,step(u,.015,.16)*fadeOut*(.68+.45*(1-Math.pow(1-u,3)))));o.rotation.y=(i%3-1)*.10+u*.26}
 lightSweep.position.set(Math.cos(az+1.7)*5,3,Math.sin(az+1.7)*5);lightSweep.intensity=.34+.53*step(p,.53,.62)-.17*step(p,.75,.9);
 for(let i=0;i<heads.length;i++){
  const st=i===0?-1:switches[i-1],ex=i===heads.length-1?2:switches[i];
  const enter=i===0?1:step(p,st-.027,st+.036);
  const exit=i===heads.length-1?0:step(p,ex-.028,ex+.028);
  heads[i].style.opacity=(enter*(1-exit)).toFixed(3);
  if(enter===0||exit===1){heads[i].style.visibility='hidden';continue}
  heads[i].style.visibility='visible';
  spanNodes[i].forEach((line,k)=>line.forEach((letter,j)=>{
   const lag=k*.009+j*.0018;
   const en=i===0?1:step(p,st-.031+lag,st+.026+lag);
   const out=i===heads.length-1?0:step(p,ex-.019+lag*.5,ex+.021+lag*.5);
   const y=(1-en)*105-out*107;
   letter.style.transform='translate3d(0,'+y+'%,0) rotate('+((1-en)*7-out*4)+'deg)';
  }));
 }
 animateFruit(p);
 colorAt(p);
 const idx=chapters.reduce((k,x,i)=>p>=x.at?i:k,0);
 if(idx!==active){active=idx;title.textContent=chapters[idx].title;desc.textContent=chapters[idx].text;num.textContent='0'+(idx+1)+' / 04'; navButtons.forEach((b,i)=>b.setAttribute('aria-current',String(i===idx))); document.querySelector('#chapterLabel').textContent=['Refresh','Chill','The pop','Splash'][idx];}
 fill.style.transform='scaleX('+p+')';
 
 renderWithRefraction(scene,camera,renderer,p);
}
let fpsStart=performance.now(),fpsCount=0;function tick(now){if(++fpsCount>=30){document.documentElement.dataset.fps=String(Math.round(1000*fpsCount/(now-fpsStart)));fpsStart=now;fpsCount=0;}
 const dt=Math.min(.06,(now-last)/1000);last=now;
 const target=clamp(scrollY/Math.max(1,stageLength()));
 curr=matchMedia('(prefers-reduced-motion:reduce)').matches?target:THREE.MathUtils.damp(curr,target,8.8,dt);
 if(Math.abs(curr-target)<.00005)curr=target;
 draw(curr,now);requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
