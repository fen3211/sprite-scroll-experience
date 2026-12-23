import * as THREE from './vendor/three/build/three.module.js';
import {GLTFLoader} from './vendor/three/examples/jsm/loaders/GLTFLoader.js';
const fruitInstances=[];
const photoTexture=new THREE.TextureLoader().load('./assets/mint-leaf-clean.png');photoTexture.colorSpace=THREE.SRGBColorSpace;photoTexture.anisotropy=8;
const photoBump=photoTexture.clone();photoBump.colorSpace=THREE.NoColorSpace;
photoTexture.onUpdate=()=>{if(photoTexture.image&&photoBump.image!==photoTexture.image){photoBump.image=photoTexture.image;photoBump.needsUpdate=true;}};
const realFruitLoader=new GLTFLoader();
realFruitLoader.load('./assets/real-ingredients-v3.glb',gltf=>{
 const world=gltf.scene;
 for(const item of fruitInstances){
  const {type,halves}=item;item.halfClones=[];
  function surface(o){
   if(!o.isMesh)return;
   o.castShadow=!item.background;o.receiveShadow=!item.background;
   let m=o.material.clone();o.material=m;
   let sc=item.root;while(sc.parent)sc=sc.parent;
   if(sc.environment)m.envMap=sc.environment;
   m.color.multiplyScalar(item.background?.83:1.01);m.metalness=0;
   if(m.name.includes('real_pulp')){
    m.roughness=m.roughnessMap?1:.44;m.envMapIntensity=.73;m.clearcoat=.17;m.clearcoatRoughness=.19;
    if(m.emissive&&m.map){m.emissiveMap=m.map;m.emissive.setHex(0xffffff);m.emissiveIntensity=.10;}
    if(m.normalScale)m.normalScale.set(.85,.85);
   }
   if(m.name.includes('photogrammetry')){
    m.envMapIntensity=.64;m.roughness=m.roughnessMap?1:.64;
    if(m.normalScale)m.normalScale.set(.96,.96);
    m.clearcoat=.08;m.clearcoatRoughness=.34;
   }
  }
  for(let i=0;i<halves.length;i++){
   const half=halves[i],name=type+(i===0?'_upper':'_lower'),source=world.getObjectByName(name);
   if(!source)continue;
   for(const child of [...half.children])half.remove(child);
   const clone=source.clone(true);half.add(clone);item.halfClones[i]=clone;
   clone.traverse(o=>{
    surface(o);if(!o.isMesh)return;
    const peel=o.material.name.includes('photogrammetry');
    const pulp=o.material.name.includes('real_pulp');
    if(!peel&&!pulp)return;
    const pos=o.geometry.attributes.position,norm=o.geometry.attributes.normal;
    half.updateWorldMatrix(true,true);
    const matrix=new THREE.Matrix4().copy(half.matrixWorld).invert().multiply(o.matrixWorld),normalMat=new THREE.Matrix3().getNormalMatrix(matrix);
    // Condensation stays on its original peel half before and after the cut.
    const count=peel?(item.background?15:43):(item.background?3:8);
    const used=[];
    for(let q=0;q<count;q++){
     const j=Math.floor(rnd()*pos.count),pt=new THREE.Vector3().fromBufferAttribute(pos,j).applyMatrix4(matrix),n=new THREE.Vector3().fromBufferAttribute(norm,j).applyMatrix3(normalMat).normalize();
     if(peel&&Math.abs(pt.y)<.030)continue;
     if(pulp&&Math.hypot(pt.x,pt.z)>.32)continue;
     const r=peel?(item.background?.010+.014*rnd():.010+Math.pow(rnd(),1.65)*.030):.007+.012*rnd();
     if(used.some(x=>x.distanceToSquared(pt)<.0016))continue;
     used.push(pt.clone());droplet(half,pt.addScaledVector(n,.004+r*.18),n,r);
    }
   });
  }
  // The original whole scan has no bisect plane at all. The hidden half meshes
  // keep their droplets in place, and swap in only when separation starts.
  if(!item.background){
   const wholeSource=world.getObjectByName(type+'_whole');
   if(wholeSource){item.whole=wholeSource.clone(true);item.whole.traverse(surface);item.root.add(item.whole);item.whole.visible=true;for(const o of item.halfClones)o.visible=false;}
  }
 }
 document.documentElement.dataset.ingredients='whole-to-cut-scan';
},undefined,e=>console.error('Photogrammetry assets',e));
let seed=95123;
const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const clamp=x=>Math.min(1,Math.max(0,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const progress=(p,a,b)=>smooth((p-a)/(b-a));
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return [c,c.getContext('2d')]}
function texture(c,color=true){const t=new THREE.CanvasTexture(c);if(color)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t}
function makeRind(type){
 const [c,g]=canvas(1024,512),[bc,b]=canvas(1024,512);
 const lemon=type==='lemon';g.fillStyle=lemon?'#e5be22':'#569b22';g.fillRect(0,0,1024,512);
 b.fillStyle='#888';b.fillRect(0,0,1024,512);
 // Uneven pigment, tiny oil glands, and dimpled peel.
 for(let i=0;i<10500;i++){
  const x=rnd()*1024,y=rnd()*512,r=.5+rnd()*3.1;
  const v=rnd();g.fillStyle=lemon?(v>.55?'rgba(255,239,104,.42)':'rgba(132,94,6,.20)'):(v>.54?'rgba(178,206,50,.32)':'rgba(23,76,15,.28)');
  g.beginPath();g.ellipse(x,y,r,r*.76,0,0,Math.PI*2);g.fill();
  b.fillStyle=v>.50?'#b3b3b3':'#535353';b.beginPath();b.ellipse(x,y,r,r*.76,0,0,Math.PI*2);b.fill();
 }
 return new THREE.MeshPhysicalMaterial({map:texture(c),bumpMap:texture(bc,false),bumpScale:.028,roughness:.69,metalness:0,clearcoat:.13,clearcoatRoughness:.38});
}
function makePulp(type){
 const [c,g]=canvas(768,768),lemon=type==='lemon',cx=384,R=367;
 g.fillStyle=lemon?'#d1a90d':'#668d1c';g.fillRect(0,0,768,768);
 const disc=(r,fill)=>{g.beginPath();g.arc(cx,cx,r,0,Math.PI*2);g.fillStyle=fill;g.fill()};
 disc(R-15,lemon?'#fff1b2':'#edf4b7');disc(R-37,lemon?'#ead06c':'#b2d85e');
 const segments=9, gap=.018;
 for(let n=0;n<segments;n++){
   const begin=2*Math.PI*n/segments+gap,end=2*Math.PI*(n+1)/segments-gap;
   g.save();g.beginPath();g.moveTo(cx,cx);g.arc(cx,cx,R-47,begin,end);g.closePath();g.clip();
   const gr=g.createRadialGradient(cx,cx,16,cx,cx,R-42);gr.addColorStop(0,lemon?'#ffed9c':'#e3f5b8');gr.addColorStop(.4,lemon?'#f1c44b':'#b3d963');gr.addColorStop(1,lemon?'#efcb65':'#a1bd42');g.fillStyle=gr;g.fillRect(0,0,768,768);
   for(let i=0;i<480;i++){
    const a=begin+rnd()*(end-begin),r=24+Math.sqrt(rnd())*(R-71),x=cx+Math.cos(a)*r,y=cx+Math.sin(a)*r;
    const len=3+rnd()*12;g.save();g.translate(x,y);g.rotate(a+(rnd()-.5)*.9);g.beginPath();g.ellipse(0,0,len,1.1+rnd()*2.4,0,0,Math.PI*2);
    g.fillStyle=rnd()>.46?(lemon?'rgba(255,252,184,.37)':'rgba(239,255,191,.40)'):(lemon?'rgba(172,106,17,.16)':'rgba(62,121,15,.17)');g.fill();g.restore();
   }
   g.restore();
 }
  for(let n=0;n<segments;n++){const a=2*Math.PI*n/segments;g.strokeStyle=lemon?'rgba(255,244,180,.86)':'rgba(230,247,181,.87)';g.lineWidth=3.4;g.beginPath();g.moveTo(cx+Math.cos(a)*15,cx+Math.sin(a)*15);g.lineTo(cx+Math.cos(a)*(R-39),cx+Math.sin(a)*(R-39));g.stroke();}
 disc(19,lemon?'#f9e6a0':'#eaf2be');
 return new THREE.MeshPhysicalMaterial({map:texture(c),bumpMap:texture(c,false),bumpScale:.009,roughness:.32,clearcoat:.45,clearcoatRoughness:.2,metalness:0});
}
const dropMat=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.024,metalness:0,transmission:1,ior:1.333,thickness:.020,clearcoat:.04,envMapIntensity:.98});
const dropBackdrop={value:new THREE.Color('#237b3a')};
const dropPalettes=[[0,'#0a5436'],[.24,'#258c83'],[.40,'#c4df42'],[.58,'#269441'],[.91,'#19733c']];
const da=new THREE.Color(),db=new THREE.Color();
function updateDropBackdrop(p){let i=0;while(i<dropPalettes.length-2&&p>dropPalettes[i+1][0])i++;let a=dropPalettes[i],b=dropPalettes[i+1],t=progress(p,b[0]-.065,b[0]);da.set(a[1]);db.set(b[1]);dropBackdrop.value.copy(da).lerp(db,t);}
dropMat.onBeforeCompile=shader=>{
 shader.uniforms.dropBackdrop=dropBackdrop;
 const chunk=THREE.ShaderChunk.transmission_pars_fragment.replace('return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );', 'vec4 dropPixel=textureBicubic(transmissionSamplerMap,fragCoord.xy,lod); float outside=clamp((1.0-dropPixel.a)*2.0,0.0,1.0); dropPixel.rgb=mix(dropPixel.rgb,dropBackdrop,outside); return dropPixel;');
 shader.fragmentShader=shader.fragmentShader.replace('#include <transmission_pars_fragment>','uniform vec3 dropBackdrop;\n'+chunk);
};
dropMat.customProgramCacheKey=()=> 'fruit-water-refract-v16';
const dropGeo=new THREE.SphereGeometry(1,16,12);const dropBatches=new WeakMap();
function droplet(parent,pos,normal,r){
 let batch=dropBatches.get(parent);
 if(!batch||batch.parent!==parent){batch=new THREE.InstancedMesh(dropGeo,dropMat,64);batch.count=0;batch.frustumCulled=false;parent.add(batch);dropBatches.set(parent,batch)}
 if(batch.count>=64)return;
 const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),normal.clone().normalize());
 const mat=new THREE.Matrix4().compose(pos,q,new THREE.Vector3(r,r*.65,r));batch.setMatrixAt(batch.count++,mat);batch.instanceMatrix.needsUpdate=true;
}function fruit(type){
 const lemon=type==='lemon',root=new THREE.Group(),rind=makeRind(type),pulp=makePulp(type),radius=lemon?.43:.39,stretch=lemon?1.30:1.07, halves=[];
 for(let side of [1,-1]){
   const half=new THREE.Group(),geo=new THREE.SphereGeometry(radius,56,32,0,Math.PI*2,side===1?0:Math.PI/2,Math.PI/2);
   const ps=geo.attributes.position;
   for(let i=0;i<ps.count;i++){
    const x=ps.getX(i),y=ps.getY(i),z=ps.getZ(i),pole=Math.abs(y)/radius;
    const ripple=1+.01*Math.sin(x*43+z*26)*Math.sin(y*37);
    ps.setXYZ(i,x*ripple,y*stretch+Math.sign(y)*Math.pow(pole,7)*(lemon?.055:.017),z*ripple);
   }
   geo.computeVertexNormals();half.add(new THREE.Mesh(geo,rind));
   const cut=new THREE.Mesh(new THREE.CircleGeometry(radius*.997,72),pulp);
   cut.rotation.x=side===1?Math.PI/2:-Math.PI/2;cut.position.y=side===1?-.0007:.0007;half.add(cut);
   for(let i=0;i<33;i++){
    const a=rnd()*Math.PI*2,yy=(.06+rnd()*.91)*side,rad=Math.sqrt(1-yy*yy),n=new THREE.Vector3(rad*Math.cos(a),yy,rad*Math.sin(a));
    const pt=new THREE.Vector3(n.x*radius,n.y*radius*stretch+Math.sign(yy)*Math.pow(Math.abs(yy),7)*(lemon?.055:.017),n.z*radius);
    droplet(half,pt.addScaledVector(n,.003),n,.008+rnd()*.016);
   }
   half.traverse(o=>{if(o.isMesh&&o.material!==dropMat){o.castShadow=true;o.receiveShadow=true}});root.add(half);halves.push(half)
 }
 const item={root,halves,type,background:false};fruitInstances.push(item);return item;
}
function mint(){
 const [c,g]=canvas(384,768);const gr=g.createLinearGradient(0,0,384,0);gr.addColorStop(0,'#1a692d');gr.addColorStop(.48,'#65ac40');gr.addColorStop(.52,'#8ec957');gr.addColorStop(1,'#20632b');g.fillStyle=gr;g.fillRect(0,0,384,768);
 for(let i=0;i<2500;i++){g.fillStyle=rnd()>.5?'rgba(214,245,151,.12)':'rgba(10,62,15,.14)';g.fillRect(rnd()*384,rnd()*768,1+rnd()*3,1+rnd()*6)}
 g.strokeStyle='#c2d887';g.lineWidth=3;g.beginPath();g.moveTo(192,768);g.quadraticCurveTo(187,384,192,0);g.stroke();
 for(let i=0;i<12;i++){const y=700-i*54,w=180*(1-i/16);for(let s of [-1,1]){g.strokeStyle='rgba(187,220,125,.48)';g.lineWidth=1.5;g.beginPath();g.moveTo(192,y);g.quadraticCurveTo(192+s*w*.52,y-28,192+s*w,y-102);g.stroke()}}
 const geo=new THREE.BufferGeometry(),verts=[],uv=[],indices=[],nx=18,ny=36;
 for(let j=0;j<=ny;j++){let t=j/ny;const width=.19;for(let i=0;i<=nx;i++){const x=2*i/nx-1;verts.push(x*width,(t-.5)*.69,.10*Math.sin(t*Math.PI)-.038*x*x*Math.sin(t*Math.PI)+.009*Math.sin(t*28+x*3)*Math.sin(t*Math.PI));uv.push(i/nx,t)}}
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+nx+1;indices.push(a,b,a+1,a+1,b,b+1)}
 geo.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();
 const mat=new THREE.MeshPhysicalMaterial({map:photoTexture,bumpMap:photoBump,bumpScale:.010,alphaTest:.48,side:THREE.DoubleSide,roughness:.55,clearcoat:.17,clearcoatRoughness:.40});
 const root=new THREE.Group();const leaf=new THREE.Mesh(geo,mat);leaf.castShadow=true;leaf.receiveShadow=true;root.add(leaf);
 for(let i=0;i<7;i++){const t=.18+rnd()*.65,x=(rnd()-.5)*.23*Math.sin(t*Math.PI);droplet(root,new THREE.Vector3(x,(t-.5)*.69,.10*Math.sin(t*Math.PI)+.009),new THREE.Vector3(0,0,1),.009+rnd()*.013)}
 return root;
}
export function createIngredients(scene){
 const root=new THREE.Group();scene.add(root);
 const lemon=fruit('lemon'),lime=fruit('lime');root.add(lemon.root,lime.root);
 const leaves=Array.from({length:4},()=>{const o=mint();root.add(o);return o});
 return p=>{
   updateDropBackdrop(p);root.visible=p>.508;
   if(!root.visible)return;
   // Fruit arrives in two arcs, cuts open on the splash accent and coasts into the hero.
   const arrive=progress(p,.515,.572),cut=progress(p,.58,.646),settle=progress(p,.67,.91);
   root.scale.setScalar(Math.max(.001,arrive));
   lemon.root.position.set(-2.38+1.02*arrive-.25*settle,-1.8+2.64*arrive-.38*settle,.28+.18*settle);
   lemon.root.rotation.set(.42-.28*arrive+.15*settle,-.55+.85*arrive,.52-.72*arrive);
   lime.root.position.set(2.5-.8*arrive+.16*settle,-1.15+1.1*arrive-.52*settle,.15+.32*settle);
   lime.root.rotation.set(-.55+.65*arrive+.13*settle,.4-.65*arrive,-.55+.77*arrive);
   for(const [f,amount] of [[lemon,.34],[lime,.29]]){ const split=cut>.003;if(f.whole){f.whole.visible=!split;for(const mesh of f.halfClones)mesh.visible=split;}
    f.halves.forEach((h,i)=>{const s=i===0?1:-1;h.position.set(s*.19*cut,s*(amount+.14)*cut,-.03*s*cut);h.rotation.set(-s*(1.20*cut+.13*settle)+.16*cut,s*.36*cut+.32*settle,s*.26*cut-.17*settle)})
   }
   for(let i=0;i<leaves.length;i++){
    const o=leaves[i],e=progress(p,.52+i*.022,.625+i*.022),a=i*2.3;
    o.position.set(Math.cos(a)*(2.5-.75*e+.15*settle),-1.8+e*(2.0+.51*(i%2))+.32*Math.sin(a),.42+Math.sin(a)*.38);
    o.scale.setScalar(Math.max(.001,e*(.70+.1*i)));o.rotation.set(.16+.24*Math.sin(a+e),.38*Math.cos(a+e),a+e*.9)
   }
 };
}
// A separate, time-driven backdrop. The camera framing moves with the shot,
// while each botanical object has independent low-amplitude motion.
export function createBackdropIngredients(scene){
 const group=new THREE.Group();scene.add(group);
 const entries=[];
 for(const type of ['lemon','lime']){
  const f=fruit(type),o=f.root;f.background=true;f.halves[0].visible=false;f.halves[1].rotation.x=1.45;group.add(o);
  o.traverse(c=>{if(c.isMesh&&c.material!==dropMat){c.castShadow=false;c.receiveShadow=false;c.material=c.material.clone();c.material.color.multiplyScalar(.52);c.material.roughness=Math.min(1,c.material.roughness+.14);c.material.envMapIntensity=.7}});
  entries.push(o)
 }
 for(let i=0;i<4;i++){const o=mint();group.add(o);o.traverse(c=>{if(c.isMesh&&c.material!==dropMat){c.castShadow=false;c.receiveShadow=false;c.material=c.material.clone();c.material.color.multiplyScalar(.46);c.material.roughness=.74}});entries.push(o)}
 const layout=[[-.96,.53,.90],[.91,-.64,1.07],[.89,.51,1.25],[-.92,-.51,.82],[.61,.68,.90],[-.72,.72,.75]];
 const local=new THREE.Vector3(),tmp=new THREE.Vector3();
 return (camera,dist,shift,time,p)=>{
  const depth=dist+5.0,hh=Math.tan(THREE.MathUtils.degToRad(camera.fov*.5))*depth,hw=hh*camera.aspect;
  const t=time*.001,amount=matchMedia('(prefers-reduced-motion: reduce)').matches?0:1;
  group.position.copy(camera.position);group.quaternion.copy(camera.quaternion);
  for(let i=0;i<entries.length;i++){
   const o=entries[i],l=layout[i],phase=i*1.7;
   // Projected near the outer frame rather than the can or headline center.
   o.position.set(hw*(l[0]-2*shift)+Math.sin(t*.66+phase)*.14*amount,hh*l[1]+Math.cos(t*.71+phase)*.11*amount,-depth-.35*i);
   o.scale.setScalar(l[2]*(1+.025*Math.sin(t*.6+phase)*amount));o.rotation.set(.45*Math.cos(phase)+.12*Math.sin(t*.46+phase)*amount,.45*Math.sin(phase)+.12*Math.sin(t*.38+phase)*amount,phase+.13*Math.sin(t*.54+phase)*amount)
  }
 }
}
