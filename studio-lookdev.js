import * as THREE from './vendor/three/build/three.module.js';

// Four calibrated photographic environments, generated once, then blended in the shader.
const setups=[
 {at:0,sky:'#133b2a',key:[4.4,4.25,3.9],rim:[3.2,3.9,3.55],bounce:[.65,.98,.74],keyColor:'#fff2d8',fillColor:'#c6ebd5',rimColor:'#d7ffe5',keyPower:2.35,fillPower:.48,ambient:.49,exposure:.98,envPower:.88},
 {at:.24,sky:'#354e50',key:[3.6,3.7,3.7],rim:[2.8,4.1,4.4],bounce:[.55,1.04,1.12],keyColor:'#fff8e8',fillColor:'#b9eff4',rimColor:'#9dedf7',keyPower:2.5,fillPower:.79,ambient:.68,exposure:1.03,envPower:1.0},
 {at:.40,sky:'#65725c',key:[3.4,3.4,3.15],rim:[3.4,3.8,2.9],bounce:[.94,1.19,.78],keyColor:'#fffdf1',fillColor:'#efffd5',rimColor:'#e5ffac',keyPower:2.5,fillPower:.92,ambient:.82,exposure:1.00,envPower:.93},
 {at:.58,sky:'#285c32',key:[4.0,3.9,3.65],rim:[3.7,4.5,2.2],bounce:[.62,1.16,.62],keyColor:'#fff4dc',fillColor:'#cfefd3',rimColor:'#d8ff99',keyPower:2.65,fillPower:.73,ambient:.64,exposure:1.02,envPower:1.03},
 {at:.91,sky:'#245d3b',key:[4.4,4.3,4.0],rim:[3.8,4.6,3.5],bounce:[.71,1.2,.77],keyColor:'#fff4df',fillColor:'#c7f1d4',rimColor:'#d9fbb9',keyPower:2.45,fillPower:.58,ambient:.54,exposure:1.00,envPower:.94}
];
const clamp=x=>Math.min(1,Math.max(0,x));const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
const mix=(a,b,t)=>a+(b-a)*t;
function makeEnv(pmrem,s){
 const env=new THREE.Scene();env.background=new THREE.Color(s.sky);
 const panel=(pos,w,h,rgb)=>{
   const o=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(...rgb),side:THREE.DoubleSide,toneMapped:false}));
   o.position.set(...pos);o.lookAt(0,0,0);env.add(o);
 };
 panel([-4.5,3.1,3.1],3.0,5.5,s.key);
 panel([4.2,3.2,-3.6],1.4,5.6,s.rim);
 panel([3.8,.8,4.3],.32,4.5,[4.0,4.15,4.0]);
 panel([0,5,1],3.0,2.2,[3.0,3.1,3.0]);
 panel([4.1,.8,4.6],4.0,4.8,s.bounce);
 panel([0,-4,1],6,5,s.bounce.map(x=>x*.24));
 const result=pmrem.fromScene(env,.012);
 env.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose()}});
 return result;
}
export function createLookdev(renderer,scene){
 const pmrem=new THREE.PMREMGenerator(renderer);
 const maps=setups.map(s=>makeEnv(pmrem,s));pmrem.dispose();
 const source=maps[0].texture;
 // Blend the already filtered environment atlas on one small offscreen quad.
 // Every PBR material keeps a single environment sampler; no fragment-level dual cubemap cost.
 const blendTarget=new THREE.WebGLRenderTarget(source.image.width,source.image.height,{
   type:source.type,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false,stencilBuffer:false
 });
 blendTarget.texture.mapping=THREE.CubeUVReflectionMapping;
 blendTarget.texture.colorSpace=source.colorSpace;
 blendTarget.texture.generateMipmaps=false;
 const mixScene=new THREE.Scene(),mixCam=new THREE.OrthographicCamera(-1,1,1,-1,0,2);
 mixCam.position.z=1;
 const mixMat=new THREE.ShaderMaterial({
   uniforms:{mapA:{value:source},mapB:{value:maps[1].texture},factor:{value:0}},
   vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
   fragmentShader:'uniform sampler2D mapA;uniform sampler2D mapB;uniform float factor;varying vec2 vUv;void main(){gl_FragColor=mix(texture2D(mapA,vUv),texture2D(mapB,vUv),factor);}',
   depthTest:false,depthWrite:false,toneMapped:false
 });
 const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mixMat);mixScene.add(quad);
 scene.environment=blendTarget.texture;scene.environmentIntensity=1;
 const patched=new WeakSet(),materials=new Set(),baseIntensity=new WeakMap();
 function bind(m){
  if(!m||(!m.isMeshStandardMaterial&&!m.isMeshPhysicalMaterial)||patched.has(m))return;
  patched.add(m);materials.add(m);baseIntensity.set(m,m.envMapIntensity??1);
  if(m.envMap!==blendTarget.texture){m.envMap=blendTarget.texture;m.needsUpdate=true}
 }
 let frame=0,lights,hemi,lastIndex=-1,lastBlend=-1;
 const tmp1=new THREE.Color(),tmp2=new THREE.Color();
 function tint(target,c0,c1,t){tmp1.set(c0);tmp2.set(c1);target.copy(tmp1).lerp(tmp2,t)}
 function blendEnvironment(i,t){
  if(i===lastIndex&&Math.abs(t-lastBlend)<.004)return;
  lastIndex=i;lastBlend=t;mixMat.uniforms.mapA.value=maps[i].texture;mixMat.uniforms.mapB.value=maps[i+1].texture;mixMat.uniforms.factor.value=t;
  const previous=renderer.getRenderTarget();
  renderer.setRenderTarget(blendTarget);renderer.render(mixScene,mixCam);renderer.setRenderTarget(previous);
 }
 return {update(p){
  if(!lights){lights=scene.children.filter(o=>o.isDirectionalLight).slice(0,4);hemi=scene.children.find(o=>o.isHemisphereLight)}
  if(frame++%18===0)scene.traverse(o=>{if(o.isMesh)(Array.isArray(o.material)?o.material:[o.material]).forEach(bind)});
  let i=0;while(i<setups.length-2&&p>setups[i+1].at)i++;
  const A=setups[i],B=setups[i+1],t=ease((p-(B.at-.065))/.065);blendEnvironment(i,t);
  renderer.toneMappingExposure=mix(A.exposure,B.exposure,t);
  const envPower=mix(A.envPower,B.envPower,t);
  for(const m of materials)m.envMapIntensity=(baseIntensity.get(m)??1)*envPower;
  if(hemi){hemi.intensity=mix(A.ambient,B.ambient,t);tint(hemi.color,A.fillColor,B.fillColor,t);hemi.groundColor.set('#68795b')}
  if(lights[0]){lights[0].intensity=mix(A.keyPower,B.keyPower,t);tint(lights[0].color,A.keyColor,B.keyColor,t)}
  if(lights[1]){lights[1].intensity=mix(A.keyPower,B.keyPower,t)*.54;tint(lights[1].color,A.rimColor,B.rimColor,t)}
  if(lights[2]){lights[2].intensity=mix(A.fillPower,B.fillPower,t)*.38;tint(lights[2].color,A.fillColor,B.fillColor,t)}
  if(lights[3]){lights[3].intensity=mix(A.fillPower,B.fillPower,t);tint(lights[3].color,A.fillColor,B.fillColor,t)}
  return mix(A.ambient,B.ambient,t);
 }};
}
