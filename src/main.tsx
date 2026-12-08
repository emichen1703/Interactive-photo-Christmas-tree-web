import { Component, useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { CircleHelp, Eye, EyeOff, ImagePlus, Music2, Pause, Pencil, RotateCcw, Sparkles, X } from 'lucide-react'
import { Camera, type HandPose } from './Camera'
import { PhotoEditor, readPhotos } from './photos'
import { TreeScene } from './Tree'
import { assetUrl } from './assets'
import './style.css'

class SceneBoundary extends Component<{children: ReactNode}, {failed: boolean}> {
  state = {failed: false}
  static getDerivedStateFromError() { return {failed: true} }
  componentDidCatch(error: Error) { console.error(error) }
  render() {
    return this.state.failed ? <p className="webgl-fallback">无法加载 3D 场景，请检查浏览器是否支持 WebGL。</p> : this.props.children
  }
}

const shortcuts=[
  ['空格','聚合／散落'],['F','放大／收回照片'],['Esc','收回照片'],
  ['H','显示／隐藏照片'],['E','编辑照片'],['R','重置视角'],['C','开启／关闭摄像头'],['?','操作指南'],
]

function Guide({close}:{close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current?.showModal()},[])
  return <dialog ref={ref} className="dialog guide" onCancel={close} aria-labelledby="guide-title">
    <header><h1 id="guide-title">操作指南</h1><button aria-label="关闭操作指南" onClick={close}><X size={20}/></button></header>
    <h2>鼠标与触屏</h2>
    <p>拖动旋转，滚轮或双指控制缩放。双击或双点空白处切换聚合与散落，点击拍立得放大。右键或长按场景可打开菜单。</p>
    <h2>摄像头与隐私</h2>
    <p>开启摄像头后，让一只手完整入镜，掌心朝向镜头。五指张开让粒子散落，握拳让粒子归位。把手在画面中央左右移动即可转动树体，移出画面会停在当前位置。先分开拇指和食指，再用两指指尖捏合，放大金框标记的照片。再次捏合可收回。画面和手势识别都在当前浏览器处理。</p>
    <h2>电脑快捷键</h2>
    <dl>{shortcuts.map(([key,label])=><div key={key}><dt><kbd>{key}</kbd></dt><dd>{label}</dd></div>)}</dl>
  </dialog>
}

function ChristmasMusic({onUpload}: {onUpload?: ()=>void}) {
  const audio = useRef<HTMLAudioElement>(null)
  const musicButton = useRef<HTMLButtonElement>(null)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState(false)

  const play = useCallback(async () => {
    const player = audio.current
    if (!player) return
    try {
      await player.play()
      setError(false)
    } catch (cause) {
      if (cause instanceof DOMException && ['NotAllowedError', 'AbortError'].includes(cause.name)) return
      setError(true)
    }
  }, [])

  useEffect(() => {
    const player = audio.current!
    function playOnFirstClick(event: MouseEvent) {
      if (!event.isTrusted || musicButton.current?.contains(event.target as Node)) return
      if (player.paused) void play()
    }
    function stopWaiting() {
      window.removeEventListener('click', playOnFirstClick, true)
    }
    window.addEventListener('click', playOnFirstClick, true)
    player.addEventListener('playing', stopWaiting, {once:true})
    void play()
    return () => {
      stopWaiting()
      player.removeEventListener('playing', stopWaiting)
    }
  }, [play])

  return <div className="christmas-music">
    <audio ref={audio} src={assetUrl("audio/all-i-want-for-christmas-is-you.mp3")} loop preload="auto"
      onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)}
      onError={()=>{setPlaying(false);setError(true)}}/>
    {error && <span role="status">音乐加载失败，请重试。</span>}
    {onUpload && <button type="button" onClick={onUpload}><ImagePlus size={16}/> 上传照片</button>}
    <button type="button" ref={musicButton} title="All I Want for Christmas Is You"
      aria-label={playing?'暂停圣诞音乐':'播放圣诞音乐'} onClick={()=>{
        const player = audio.current
        if (!player) return
        if (!player.paused) player.pause()
        else {
          if (player.error) player.load()
          void play()
        }
      }}>{playing?<Pause size={16}/>:<Music2 size={16}/>} 圣诞音乐</button>
  </div>
}

function Greeting({onOpen}: {onOpen: (name: string)=>void}) {
  const [name,setName]=useState('')
  return <section className="greeting" lang="en" aria-labelledby="greeting-title">
    <div className="greeting-card">
      <Sparkles className="greeting-sparkle" size={34} strokeWidth={1.15} aria-hidden="true"/>
      <h1 id="greeting-title">Merry <em>Christmas</em></h1>
      <p>A little magic, wrapped in starlight.</p>
      <form onSubmit={event=>{
        event.preventDefault()
        const recipient=name.trim()
        if(recipient)onOpen(recipient)
      }}>
        <label htmlFor="recipient">Who is this card for?</label>
        <input id="recipient" value={name} onChange={event=>setName(event.target.value)}
          placeholder="Enter a name" maxLength={48} autoComplete="off" required/>
        <button type="submit" disabled={!name.trim()}>Open the Christmas card</button>
      </form>
    </div>
  </section>
}

function App() {
  const [recipient,setRecipient]=useState<string|null>(null)
  const treeHeading=useRef<HTMLHeadingElement>(null)
  const [photos,setPhotos]=useState(readPhotos)
  const [selected,setSelected]=useState<number|null>(null)
  const [photosVisible,setPhotosVisible]=useState(true)
  const [camera,setCamera]=useState(false)
  const [dispersed,setDispersed]=useState(false)
  const [reset,setReset]=useState(0)
  const [dialog,setDialog]=useState<'edit'|'guide'|null>(null)
  const [menu,setMenu]=useState<{x:number;y:number}|null>(null)
  const pose=useRef<HandPose>({yaw:0,tilt:0})
  const frontPhoto=useRef(0)
  const lastBlank=useRef<{time:number;x:number;y:number}|null>(null)
  const hold=useRef<{timer:number;x:number;y:number;pointer:number}|null>(null)
  const holdOpened=useRef(false)
  const menuRef=useRef<HTMLDivElement>(null)

  const onPhoto=useCallback((index:number)=>{
    if(!photosVisible || dialog || menu || holdOpened.current) return
    lastBlank.current=null
    setSelected(current=>current===null?index:null)
  },[dialog,menu,photosVisible])
  const toggleFront=useCallback(()=>{
    if(!photosVisible || dialog || menu) return
    lastBlank.current=null
    setSelected(current=>current===null?frontPhoto.current:null)
  },[dialog,menu,photosVisible])
  function togglePhotos(){
    setSelected(null)
    setPhotosVisible(value=>!value)
  }
  function resetView(){
    pose.current={yaw:0,tilt:0}
    setSelected(null)
    setReset(value=>value+1)
  }
  function openBlank(event:MouseEvent){
    if(menu || dialog || holdOpened.current || event.button!==0) return
    if(selected!==null) {setSelected(null);lastBlank.current=null;return}
    const time=performance.now()
    const previous=lastBlank.current
    if(previous && time-previous.time<405 && Math.hypot(event.clientX-previous.x,event.clientY-previous.y)<40){
      setDispersed(value=>!value)
      lastBlank.current=null
    } else {
      lastBlank.current={time,x:event.clientX,y:event.clientY}
    }
  }
  function cancelHold(){
    if(hold.current){window.clearTimeout(hold.current.timer);hold.current=null}
  }
  function startHold(event:PointerEvent<HTMLElement>){
    holdOpened.current=false
    cancelHold()
    if(event.pointerType!=='touch' || !event.isPrimary || dialog || menu) return
    const {clientX:x,clientY:y,pointerId:pointer}=event
    const timer=window.setTimeout(()=>{holdOpened.current=true;setMenu({x,y});hold.current=null},530)
    hold.current={timer,x,y,pointer}
  }
  function moveHold(event:PointerEvent<HTMLElement>){
    const touch=hold.current
    if(touch&&touch.pointer===event.pointerId&&Math.hypot(event.clientX-touch.x,event.clientY-touch.y)>10)cancelHold()
  }
  useEffect(()=>{if(recipient)treeHeading.current?.focus()},[recipient])
  useEffect(()=>{
    if(!menu) return
    menuRef.current?.querySelector('button')?.focus()
    function dismiss(event:globalThis.PointerEvent){
      if(!menuRef.current?.contains(event.target as Node))setMenu(null)
    }
    window.addEventListener('pointerdown',dismiss)
    return ()=>window.removeEventListener('pointerdown',dismiss)
  },[menu])
  useEffect(()=>{
    function keyDown(event:KeyboardEvent){
      if(event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.isComposing||dialog||!recipient) return
      const target=event.target as HTMLElement|null
      if(target?.matches('input,textarea,select,[contenteditable=true]'))return
      if(event.key===' '&&target?.matches('button'))return
      const key=event.shiftKey && event.code==='Slash' ? '?' : event.key.toLowerCase()
      switch(key){
        case ' ': setDispersed(value=>!value);break
        case 'f': toggleFront();break
        case 'escape': setSelected(null);setMenu(null);break
        case 'h': togglePhotos();break
        case 'e': setSelected(null);setMenu(null);setDialog('edit');break
        case 'r': resetView();break
        case 'c': setCamera(value=>!value);break
        case '?': setMenu(null);setDialog('guide');break
        default: return
      }
      event.preventDefault()
    }
    window.addEventListener('keydown',keyDown)
    return ()=>window.removeEventListener('keydown',keyDown)
  },[dialog,recipient,toggleFront])
  const menuItems=[
    {icon:Sparkles,label:dispersed?'聚合圣诞树':'散落粒子',action:()=>setDispersed(value=>!value)},
    {icon:Pencil,label:'编辑照片',action:()=>{setSelected(null);setDialog('edit')}},
    {icon:photosVisible?EyeOff:Eye,label:photosVisible?'隐藏照片':'显示照片',action:togglePhotos},
    {icon:RotateCcw,label:'重置视角',action:resetView},
    {icon:CircleHelp,label:'操作指南',action:()=>setDialog('guide')},
  ]
  return <main className={recipient?"studio":"welcome"}>
    {!recipient ? <Greeting onOpen={setRecipient}/> : <>
    <aside className="gesture-panel" aria-label="摄像头与手势指南">
      <Camera requested={camera} onRequest={setCamera} pose={pose} gestureEnabled={!dialog&&!menu} rotationEnabled={selected===null} onSpread={setDispersed} onPinch={toggleFront}/>
      <section className="gesture-guide" aria-labelledby="gesture-guide-title">
        <h2 id="gesture-guide-title">手势指南</h2>
        <p>开启摄像头，让一只手完整入镜。</p>
        <ul>
          <li><span aria-hidden="true">✋</span><span>张开手掌<span className="gesture-result">散开粒子</span></span></li>
          <li><span aria-hidden="true">✊</span><span>握拳<span className="gesture-result">聚回圣诞树</span></span></li>
          <li><span aria-hidden="true">↔</span><span>左右移手<span className="gesture-result">转动圣诞树</span></span></li>
          <li><span aria-hidden="true">🤏</span><span>拇指和食指捏合<span className="gesture-result">打开金框照片，再捏收回</span></span></li>
        </ul>
      </section>
    </aside>
    <div className="christmas-stage">
      <header className="christmas-heading" lang="en">
        <h1 ref={treeHeading} tabIndex={-1}>Merry <em>Christmas</em></h1>
        <p className="recipient">To {recipient}</p>
        <p className="christmas-wish">May the little things glow a little brighter tonight.</p>
      </header>
      <section className="scene" aria-label="互动 3D 圣诞树"
      onContextMenu={event=>{event.preventDefault();if(!holdOpened.current)setMenu({x:event.clientX,y:event.clientY})}}
      onPointerDownCapture={startHold} onPointerMoveCapture={moveHold} onPointerUpCapture={cancelHold} onPointerCancelCapture={cancelHold}>
      <SceneBoundary><TreeScene dispersed={dispersed} photos={photos} photosVisible={photosVisible}
        selected={selected} showTarget={camera} reset={reset} pose={pose} frontPhoto={frontPhoto} onPhoto={onPhoto} onBlank={openBlank}/></SceneBoundary>
      {camera && photosVisible && selected===null && <span className="photo-target-hint" lang="en">Turn the tree, then pinch to open the gold-framed photo.</span>}
      </section>
    </div>
    </>}
    <ChristmasMusic onUpload={recipient?()=>{setSelected(null);setDialog('edit')}:undefined}/>
    {menu&&<div ref={menuRef} className="context-menu" aria-label="场景操作" style={{
      left:Math.max(8,Math.min(menu.x,window.innerWidth-181)),
      top:Math.max(8,Math.min(menu.y,window.innerHeight-222)),
    }}>
      {menuItems.map(({icon:Icon,label,action})=><button key={label} onClick={()=>{setMenu(null);action()}}><Icon size={16}/>{label}</button>)}
    </div>}
    {dialog==='edit'&&<PhotoEditor photos={photos} onSave={items=>{setPhotos(items);setDialog(null)}} onClose={()=>setDialog(null)}/>}
    {dialog==='guide'&&<Guide close={()=>setDialog(null)}/>}
  </main>
}

createRoot(document.getElementById('root')!).render(<App/>)
