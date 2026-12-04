import { useEffect, useMemo, useRef, type ComponentRef, type MutableRefObject } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import type { HandPose } from './Camera'
import type { Photo } from './photos'
import { assetUrl } from './assets'

const TAU = Math.PI*2
const bottom=-1.92
const treeHeight=4.28
const center = new THREE.Vector3(0,.22,0)
const radius=(t:number)=>1.52*(1-t)**.86*(.88+.12*Math.cos(t*TAU*9))
function randomSequence(seed: number) {
  return () => {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
}
function spreadPosition(random:()=>number, targetRadius: number) {
  const u=random()*2-1
  const angle=random()*TAU
  const r=targetRadius*(.25+.75*random()**.38)
  return new THREE.Vector3(Math.sqrt(1-u*u)*Math.cos(angle)*r,u*r*.72,Math.sqrt(1-u*u)*Math.sin(angle)*r*.62)
}

const particleVertex = `
uniform float spread;
uniform float time;
uniform float density;
attribute vec3 scattered;
attribute float size;
varying vec3 tint;
void main() {
  tint=color;
  vec3 p=mix(position,scattered,spread);
  p.y+=spread*sin(time*.7+scattered.x*2.7)*.085;
  vec4 view=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*view;
  gl_PointSize=clamp(size*density/-view.z,1.,12.);
}`
const particleFragment = `
varying vec3 tint;
void main() {
  float r=length(gl_PointCoord-.5)*2.;
  if(r>1.) discard;
  float opacity=1.-smoothstep(.28,1.,r);
  gl_FragColor=vec4(tint,opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
function Particles({progress,kind}: {progress:MutableRefObject<number>;kind:'tree'|'spiral'|'dust'}) {
  const points=useRef<THREE.Points>(null)
  const shader=useRef<THREE.ShaderMaterial>(null)
  const data=useMemo(()=>{
    const random=randomSequence(kind==='dust'?218:42)
    const count=kind==='tree'?24000:kind==='spiral'?920:155
    const positions=new Float32Array(count*3)
    const scattered=new Float32Array(count*3)
    const colors=new Float32Array(count*3)
    const sizes=new Float32Array(count)
    const palette=['#0d6946','#138c5b','#25aa70','#49cd89','#f6db9a','#ffbd5a'].map(c=>new THREE.Color(c))
    for(let i=0;i<count;i++){
      const t=kind==='spiral'?.035+.90*i/(count-1):random()**1.38
      const angle=kind==='spiral'?t*TAU*6.5:random()*TAU
      const r=kind==='spiral'?1.53*(1-t)**.86+.055:radius(t)*(.12+.9*random()**.35)
      const position=kind==='dust'?spreadPosition(random,6):new THREE.Vector3(Math.cos(angle)*r,bottom+t*treeHeight,Math.sin(angle)*r)
      position.toArray(positions,i*3)
      const scatteredPoint=kind==='dust'?position.clone().multiplyScalar(.94):spreadPosition(random,4.25)
      scatteredPoint.toArray(scattered,i*3)
      const index=random()
      const color=kind==='spiral'?new THREE.Color().setRGB(3.9,2.2,.65).multiplyScalar(.7+.37*Math.sin(i*.68)**2):kind==='dust'?palette[4].clone().multiplyScalar(.5+random()*.48):palette[index<.83?Math.floor(index/.83*4):index<.94?4:5].clone()
      if(kind==='tree'&&index>.98) color.multiplyScalar(1.65)
      color.toArray(colors,i*3)
      sizes[i]=kind==='tree'?11+random()*14:kind==='dust'?8+random()*14:12+random()*8
    }
    return {positions,scattered,colors,sizes}
  },[kind])
  const uniforms=useMemo(()=>({spread:{value:0},time:{value:0},density:{value:1}}),[])
  useFrame(({clock,gl,size})=>{
    const activeUniforms=shader.current!.uniforms
    activeUniforms.spread.value=kind==='dust'?(.5+.5*Math.sin(clock.elapsedTime*.2)):progress.current
    activeUniforms.time.value=clock.elapsedTime
    activeUniforms.density.value=gl.getPixelRatio()*Math.min(1.5,Math.max(.85,size.height/670))
    if(kind==='dust')points.current!.rotation.y=clock.elapsedTime*.018
  })
  return <points ref={points} frustumCulled={false}>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[data.positions,3]}/>
      <bufferAttribute attach="attributes-scattered" args={[data.scattered,3]}/>
      <bufferAttribute attach="attributes-color" args={[data.colors,3]}/>
      <bufferAttribute attach="attributes-size" args={[data.sizes,1]}/>
    </bufferGeometry>
    <shaderMaterial ref={shader} vertexShader={particleVertex} fragmentShader={particleFragment} uniforms={uniforms} vertexColors transparent depthWrite={false} blending={kind==='tree'?THREE.NormalBlending:THREE.AdditiveBlending}/>
  </points>
}

function OrnamentSet({progress}:{progress:MutableRefObject<number>}) {
  const balls=useRef<THREE.InstancedMesh>(null)
  const star=useRef<THREE.Mesh>(null)
  const gifts=useRef<THREE.Group>(null)
  const ornaments=useMemo(()=>{
    const random=randomSequence(139)
    return Array.from({length:92},(_,i)=>{
      const t=.05+.87*(i+random())/92
      const a=i*2.399963
      const r=1.49*(1-t)**.86+.024
      return {origin:new THREE.Vector3(Math.cos(a)*r,bottom+t*treeHeight,Math.sin(a)*r),away:spreadPosition(random,3.6),size:(.046+random()*.052)*(1-.29*t),color:new THREE.Color(['#ffbe6e','#ab3126','#e9a961','#cbe7be','#1b9367'][i%5])}
    })
  },[])
  const outline=useMemo(()=>{
    const shape=new THREE.Shape()
    for(let i=0;i<10;i++) {
      const a=Math.PI/2+i*Math.PI/5
      const r=i%2?.133:.30
      if(i===0)shape.moveTo(Math.cos(a)*r,Math.sin(a)*r)
      else shape.lineTo(Math.cos(a)*r,Math.sin(a)*r)
    }
    shape.closePath()
    return shape
  },[])
  const transform=useMemo(()=>new THREE.Object3D(),[])
  useEffect(()=>{
    ornaments.forEach((ornament,i)=>balls.current!.setColorAt(i,ornament.color))
    if(balls.current?.instanceColor) balls.current.instanceColor.needsUpdate=true
  },[ornaments])
  useFrame(()=>{
    const p=progress.current
    ornaments.forEach(({origin,away,size},i)=>{
      transform.position.copy(origin).lerp(away,p)
      transform.scale.setScalar(size*(1-.38*p))
      transform.updateMatrix()
      balls.current!.setMatrixAt(i,transform.matrix)
    })
    balls.current!.instanceMatrix.needsUpdate=true
    star.current!.position.y=2.60+.43*p
    star.current!.rotation.y=.88*p
    star.current!.scale.setScalar(1-.36*p)
    gifts.current!.position.y=-.16*p
    gifts.current!.scale.setScalar(1-.2*p)
  })
  return <>
    <instancedMesh ref={balls} args={[undefined,undefined,ornaments.length]} frustumCulled={false}>
      <sphereGeometry args={[1,14,10]}/><meshStandardMaterial metalness={.59} roughness={.19} emissive="#402116" emissiveIntensity={.33}/>
    </instancedMesh>
    <mesh ref={star} position={[0,2.60,-.038]}>
      <extrudeGeometry args={[outline,{depth:.08,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.019,bevelThickness:.019}]}/>
      <meshStandardMaterial color="#ffe0a2" emissive="#ffa83a" emissiveIntensity={2.7} metalness={.38} roughness={.25}/>
    </mesh>
    <group ref={gifts}>
      {[
        [-1.12,.81,.45,.36,.45,.25,'#99382a'],
        [1.08,.72,.43,.33,.45,-.20,'#9c4231'],
        [.74,1.15,.31,.43,.31,.22,'#2c775d'],
        [-.66,1.24,.28,.23,.28,-.24,'#ad823f'],
        [.28,1.39,.33,.23,.29,.19,'#9b3830'],
      ].map(([x,z,w,h,d,angle,color])=>{
        const [width,height,depth]=[Number(w),Number(h),Number(d)]
        return <group key={x} position={[Number(x),-2.19+height/2,Number(z)]} rotation-y={Number(angle)}>
          <mesh><boxGeometry args={[width,height,depth]}/><meshStandardMaterial color={color} roughness={.4}/></mesh>
          <mesh><boxGeometry args={[width*.17,height+.012,depth+.012]}/><meshStandardMaterial color="#ebc071" metalness={.42}/></mesh>
          <mesh><boxGeometry args={[width+.012,height+.012,depth*.17]}/><meshStandardMaterial color="#ebc071" metalness={.42}/></mesh>
          {[-1,1].map(side=><mesh key={side} position={[side*width*.155,height/2+.03,0]} rotation-z={side*.59} scale={[1,.61,.77]}>
            <torusGeometry args={[width*.17,.014,6,14]}/><meshStandardMaterial color="#f3d391" metalness={.48}/>
          </mesh>)}
        </group>
      })}
    </group>
  </>
}

function PhotoCard({photo,index,selected,progress,onOpen,visible,frontPhoto}: {
  photo:Photo;index:number;selected:boolean;progress:MutableRefObject<number>;onOpen:(index:number)=>void;visible:boolean;frontPhoto?:MutableRefObject<number>
}) {
  const group=useRef<THREE.Group>(null)
  const goldFrame=useRef<THREE.Mesh>(null)
  const camera=useThree(state=>state.camera)
  const layout=useMemo(()=>{
    const angle=index*2.36+.13
    const t=.15+.113*index
    const r=1.53*(1-t)**.86+.26
    const origin=new THREE.Vector3(Math.sin(angle)*r,bottom+t*treeHeight,Math.cos(angle)*r)
    const orientation=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.08,angle,index%2?.11:-.12,'YXZ'))
    return {origin,orientation,away:origin.clone().multiply(new THREE.Vector3(1.58,1.23,1.58))}
  },[index])
  const texture=useMemo(()=>{
    const canvas=document.createElement('canvas')
    canvas.width=448
    canvas.height=544
    const texture=new THREE.CanvasTexture(canvas)
    texture.colorSpace=THREE.SRGBColorSpace
    texture.anisotropy=4
    return texture
  },[])
  useEffect(()=>()=>texture.dispose(),[texture])
  useEffect(()=>{
    const canvas=texture.image as HTMLCanvasElement
    const context=canvas.getContext('2d')!
    const render=(image?:HTMLImageElement)=>{
      context.fillStyle='#fbf0d8'
      context.fillRect(0,0,448,544)
      context.fillStyle='#334b39'
      context.fillRect(24,25,400,400)
      if(image){
        const side=Math.min(image.naturalWidth,image.naturalHeight)
        context.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,24,25,400,400)
      }
      context.fillStyle='#493b2e'
      context.font='24px "Songti SC","Noto Serif CJK SC",serif'
      context.textAlign='center'
      const characters=Array.from(photo.caption)
      context.fillText(characters.slice(0,14).join(''),224,characters.length>14?468:481,396)
      if(characters.length>14)context.fillText(characters.slice(14).join(''),224,500,396)
      texture.needsUpdate=true
    }
    render()
    const image=new Image()
    image.onload=()=>render(image)
    image.src=assetUrl(photo.image)
    return ()=>{image.onload=null}
  },[photo,texture])
  const transition=useRef(0)
  const temp=useMemo(()=>({position:new THREE.Vector3(),focusPosition:new THREE.Vector3(),focusQuaternion:new THREE.Quaternion(),parentQuaternion:new THREE.Quaternion()}),[])
  useFrame((_,dt)=>{
    const node=group.current!
    const parent=node.parent!
    transition.current=THREE.MathUtils.damp(transition.current,selected?1:0,8,dt)
    const blend=transition.current
    const p=progress.current
    temp.position.copy(layout.origin).lerp(layout.away,p)
    temp.focusPosition.set(0,0,-3.18).applyQuaternion(camera.quaternion).add(camera.position)
    parent.worldToLocal(temp.focusPosition)
    parent.getWorldQuaternion(temp.parentQuaternion)
    temp.focusQuaternion.copy(temp.parentQuaternion).invert().multiply(camera.quaternion)
    node.position.copy(temp.position).lerp(temp.focusPosition,blend)
    node.quaternion.copy(layout.orientation).slerp(temp.focusQuaternion,blend)
    const aspect=(camera as THREE.PerspectiveCamera).aspect
    const zoom=Math.min(1.79,Math.max(.36,aspect * 2.34))
    node.scale.setScalar(THREE.MathUtils.lerp(1-.22*p,zoom,blend))
    node.visible=visible || blend>.01
    goldFrame.current!.visible=visible && frontPhoto?.current===index
  })
  function open(event:ThreeEvent<MouseEvent>){
    event.stopPropagation()
    if(event.delta<9)onOpen(index)
  }
  return <group ref={group} position={layout.origin} quaternion={layout.orientation} onClick={visible||selected?open:undefined}>
    <mesh ref={goldFrame} position={[0,0,-.024]} visible={false}><planeGeometry args={[.744,.89]}/><meshBasicMaterial color="#ffcf75" toneMapped={false}/></mesh>
    <mesh><planeGeometry args={[.68,.826]}/><meshBasicMaterial map={texture} side={THREE.DoubleSide} toneMapped={false}/></mesh>
    <mesh position={[0,0,-.012]}><boxGeometry args={[.68,.826,.016]}/><meshStandardMaterial color="#e7d5ac" roughness={.9}/></mesh>
    <mesh position={[0,.423,.023]} rotation-z={-.10}><boxGeometry args={[.068,.17,.046]}/><meshStandardMaterial color="#ad7547" roughness={.79}/></mesh>
    <mesh position={[0,.436,.048]} rotation-z={-.10}><boxGeometry args={[.071,.023,.012]}/><meshStandardMaterial color="#d9a76b" metalness={.45} roughness={.44}/></mesh>
  </group>
}

type SceneProps={
  dispersed:boolean; photos:Photo[]; photosVisible:boolean; selected:number|null; showTarget:boolean; reset:number;
  pose:MutableRefObject<HandPose>; frontPhoto:MutableRefObject<number>; onPhoto:(index:number)=>void; onBlank:(event:MouseEvent)=>void;
}

function Scene({dispersed,photos,photosVisible,selected,showTarget,reset,pose,frontPhoto,onPhoto}:SceneProps){
  const tree=useRef<THREE.Group>(null)
  const controls=useRef<ComponentRef<typeof OrbitControls>>(null)
  const camera=useThree(state=>state.camera) as THREE.PerspectiveCamera
  const size=useThree(state=>state.size)
  const progress=useRef(0)
  const focalDirection=useMemo(()=>new THREE.Vector3(),[])
  useEffect(()=>{
    const aspect=size.width/Math.max(1,size.height)
    const distance=Math.max(9.35,7.05/Math.max(.13,aspect))
    camera.position.set(0,.69,distance)
    camera.updateProjectionMatrix()
    controls.current!.target.copy(center)
    controls.current!.update()
  },[camera,reset,size.width,size.height])
  useEffect(()=>{tree.current!.rotation.set(0,0,0)},[reset])
  useFrame((_,dt)=>{
    progress.current=THREE.MathUtils.damp(progress.current,dispersed?1:0,3.3,dt)
    const {yaw,tilt}=pose.current
    tree.current!.rotation.y=THREE.MathUtils.damp(tree.current!.rotation.y,yaw,8,dt)
    tree.current!.rotation.x=THREE.MathUtils.damp(tree.current!.rotation.x,selected===null?tilt:0,6,dt)
    const local=tree.current!.worldToLocal(focalDirection.copy(camera.position))
    const angle=Math.atan2(local.x,local.z)
    let candidate=frontPhoto.current
    let best=Math.cos(candidate*2.36+.13-angle)+.045
    for(let index=0;index<photos.length;index++){
      const score=Math.cos(index*2.36+.13-angle)
      if(score>best){best=score;candidate=index}
    }
    frontPhoto.current=candidate
  })
  const fit=Math.max(9.35,7.05/Math.max(.13,size.width/Math.max(1,size.height)))
  return <>
    <ambientLight intensity={1.05}/>
    <directionalLight position={[3,5,4]} color="#ffdfae" intensity={3.1}/>
    <directionalLight position={[-4,2,-3]} color="#75cab1" intensity={1.8}/>
    <Particles kind="dust" progress={progress}/>
    <group ref={tree}>
      <Particles kind="tree" progress={progress}/>
      <Particles kind="spiral" progress={progress}/>
      <OrnamentSet progress={progress}/>
      {photos.map((photo,index)=><PhotoCard key={index} photo={photo} index={index} selected={selected===index} visible={photosVisible} progress={progress} onOpen={onPhoto} frontPhoto={showTarget&&selected===null?frontPhoto:undefined}/>)}
    </group>
    <OrbitControls ref={controls} target={center} enablePan={false} enableRotate={selected===null} enableZoom={selected===null} minDistance={Math.min(6.7,fit*.8)} maxDistance={fit*1.85} minPolarAngle={.78} maxPolarAngle={1.73}/>
    <EffectComposer multisampling={0}><Bloom luminanceThreshold={1} intensity={.78} mipmapBlur/><Vignette offset={.18} darkness={.35}/></EffectComposer>
  </>
}

export function TreeScene(props:SceneProps){
  return <Canvas dpr={[1,1.65]} camera={{position:[0,.69,9.35],fov:37,near:.1,far:125}} onPointerMissed={props.onBlank}
    fallback={<p className="webgl-fallback">此浏览器无法启动 WebGL。</p>}>
    <Scene {...props}/>
  </Canvas>
}
