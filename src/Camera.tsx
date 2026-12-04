import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { Camera as CameraIcon, CameraOff, Expand, RotateCcw, Scan } from 'lucide-react'
import type { GestureRecognizer } from '@mediapipe/tasks-vision'
import { GestureRecognizerStartupError, startGestureRecognizer } from './gestureRecognizer'

export type HandPose = { yaw: number; tilt: number }
type CameraProps = {
  requested: boolean
  onRequest: (requested: boolean)=>void
  gestureEnabled: boolean
  rotationEnabled: boolean
  pose: MutableRefObject<HandPose>
  onSpread: (spread: boolean)=>void
  onPinch: ()=>void
}
const gestureLabels = {
  loading: '正在加载手势模型…',
  waiting: '请将一只手完整伸入画面',
  tracking: '已识别到手 · 左右移动可转树',
  palm: '已识别张掌 · 左右移动可转树',
  fist: '已识别握拳 · 圣诞树聚合',
  pinch: '已识别捏合 · 切换照片',
}
type GestureStatus = keyof typeof gestureLabels

function explainCameraError(error: unknown) {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') return '摄像头权限未开启。请在浏览器中允许访问后重试。'
  if (name === 'NotFoundError') return '未检测到摄像头。连接设备后可重试。'
  return '无法读取摄像头。请检查连接或关闭占用摄像头的应用。'
}

export function Camera({requested,onRequest,gestureEnabled,rotationEnabled,pose,onSpread,onPinch}: CameraProps) {
  const video = useRef<HTMLVideoElement>(null)
  const callbacks = useRef({onSpread,onPinch,gestureEnabled,rotationEnabled})
  const [ready,setReady] = useState(false)
  const [fit,setFit] = useState(true)
  const [error,setError] = useState('')
  const [gestureError,setGestureError] = useState('')
  const [gestureStatus,setGestureStatus] = useState<GestureStatus>('loading')
  const [gestureRetry,setGestureRetry] = useState(0)
  const [retry,setRetry] = useState(0)
  const clearTilt = useCallback(() => { pose.current.tilt = 0 }, [pose])
  useEffect(() => {callbacks.current = {onSpread,onPinch,gestureEnabled,rotationEnabled}}, [gestureEnabled,rotationEnabled,onSpread,onPinch])
  useEffect(() => {
    if (!requested) return
    setError('')
    setReady(false)
    const element = video.current!
    let cancelled = false
    let stream: MediaStream | undefined
    const release = () => {
      stream?.getTracks().forEach(track=>track.stop())
      if (element.srcObject === stream) element.srcObject = null
    }
    async function connect() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setError('请使用 HTTPS 或 localhost 打开页面，再开启摄像头。')
          return
        }
        stream = await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:960},height:{ideal:720}}})
        if (cancelled) { release(); return }
        stream.getVideoTracks().forEach(track=>track.addEventListener('ended',()=>{
          if (cancelled) return
          release()
          setReady(false)
          setError('摄像头连接已中断，请重试。')
        },{once:true}))
        element.srcObject=stream
        await element.play()
        if (!cancelled && element.srcObject === stream) setReady(true)
      } catch (cause) {
        release()
        if (!cancelled) setError(explainCameraError(cause))
      }
    }
    void connect()
    return () => { cancelled = true; release() }
  }, [requested,retry])
  useEffect(() => {
    if (!ready || !requested) {
      clearTilt()
      return
    }
    const element = video.current!
    setGestureError('')
    setGestureStatus('loading')
    const controller = new AbortController()
    let detector: GestureRecognizer | undefined
    let cancelled = false
    let timer = 0
    let lastFrame = -1
    let lastFrameAt = 0
    let dragX: number | null = null
    let pinchArmed = false
    let pinchHeld = false
    let previous: 'palm' | 'fist' | null = null
    let stableFrames = 0
    let status: GestureStatus = 'loading'
    function report(next: GestureStatus) {
      if (next === status) return
      status = next
      setGestureStatus(next)
    }
    function stopRotation() {
      dragX = null
      clearTilt()
    }
    function rotateFromHand(x: number, y: number) {
      const delta = dragX === null ? 0 : x - dragX
      if (dragX === null || Math.abs(delta) > .20) {
        dragX = x
      } else if (Math.abs(delta) > .012) {
        pose.current.yaw += delta * 11
        dragX = x
      }
      pose.current.tilt = Math.max(-.16,Math.min(.16,(y-.5)*.42))
    }
    function resetTracking() {
      stopRotation()
      previous = null
      stableFrames = 0
      pinchArmed = false
      pinchHeld = false
    }
    function tick() {
      try {
        const now = performance.now()
        if (!callbacks.current.gestureEnabled) {
          resetTracking()
        } else if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && lastFrame !== element.currentTime) {
          lastFrame = element.currentTime
          lastFrameAt = now
          const result = detector!.recognizeForVideo(element, now)
          const hand = result.landmarks[0]
          if (!hand) {
            stopRotation()
            previous = null
            stableFrames = 0
            pinchArmed = false
            report('waiting')
          } else {
            const palm = hand[9]
            const category = result.gestures[0]?.[0]
            const gesture = category && category.score >= .55
              ? category.categoryName === 'Open_Palm' ? 'palm'
                : category.categoryName === 'Closed_Fist' ? 'fist' : null
              : null
            const aspect = element.videoWidth / element.videoHeight
            const wrist = hand[0]
            const thumb = hand[4]
            const index = hand[8]
            const scale = Math.max(.001, Math.hypot((palm.x-wrist.x)*aspect,palm.y-wrist.y))
            const gap = Math.hypot((thumb.x-index.x)*aspect,thumb.y-index.y) / scale
            if (gap > .48) {
              pinchArmed = true
              pinchHeld = false
            }
            if (gesture !== 'fist' && pinchArmed && gap < .27) {
              pinchArmed = false
              pinchHeld = true
              callbacks.current.onPinch()
            }
            if (callbacks.current.rotationEnabled && !pinchHeld && gesture !== 'fist') {
              rotateFromHand(1-palm.x,palm.y)
            } else {
              stopRotation()
            }
            if (pinchHeld && gesture !== 'fist') {
              previous = null
              stableFrames = 0
              report('pinch')
            } else {
              if (gesture !== previous) {
                previous = gesture
                stableFrames = 0
              }
              if (gesture && ++stableFrames >= 2) {
                if (stableFrames === 2) callbacks.current.onSpread(gesture === 'palm')
                report(gesture)
              } else {
                report('tracking')
              }
            }
          }
        } else if (now - lastFrameAt > 900) {
          resetTracking()
          report('waiting')
        }
        timer = window.setTimeout(tick,65)
      } catch (error) {
        console.warn('MediaPipe frame processing failed', error)
        clearTilt()
        setGestureError('手势识别已中断，请重试。')
        detector?.close()
        detector=undefined
      }
    }
    async function load() {
      try {
        const model=await startGestureRecognizer(controller.signal)
        if (cancelled) {model.close();return}
        detector=model
        report('waiting')
        tick()
      } catch (error) {
        if (cancelled) return
        console.warn('MediaPipe could not start', error)
        const message = error instanceof GestureRecognizerStartupError
          ? error.message : '手势识别资源加载失败，请重试。'
        setGestureError(message)
      }
    }
    void load()
    return () => {
      cancelled=true
      controller.abort()
      window.clearTimeout(timer)
      detector?.close()
      clearTilt()
    }
  },[clearTilt,gestureRetry,pose,ready,requested])

  const on = requested && ready
  const loading = requested && !ready && !error
  return <section className="camera" aria-label="实时摄像头">
    <video ref={video} className={`camera-video ${on?'active':''} ${fit?'fit':''}`} autoPlay playsInline muted aria-label="实时画面"/>
    {!on && <div className="camera-start">
      <button className="camera-start-button" disabled={loading} onClick={()=>{
        if(requested) {setError('');setRetry(value=>value+1)}
        else {setError('');onRequest(true)}
      }}><CameraIcon size={19} strokeWidth={1.6}/>{loading?'等待授权…':'开启摄像头'}</button>
      {requested && error && <p role="alert">{error}</p>}
    </div>}
    {on && !gestureError && gestureEnabled && <div className="gesture-status" role="status">
      <span aria-hidden="true" data-tracking={gestureStatus!=='loading'&&gestureStatus!=='waiting'}/>
      {gestureLabels[gestureStatus]}
    </div>}
    {on && <div className="camera-actions">
      {gestureEnabled && gestureError && <>
        <p role="status">{gestureError}</p>
        <button title="重试手势识别" aria-label="重试手势识别" onClick={()=>setGestureRetry(value=>value+1)}><RotateCcw size={19}/></button>
      </>}
      <button title={fit?'填满画幅':'显示完整画幅'} aria-label={fit?'填满画幅':'显示完整画幅'} aria-pressed={fit} onClick={()=>setFit(value=>!value)}>{fit?<Scan size={19}/>:<Expand size={19}/>}</button>
      <button title="关闭摄像头" aria-label="关闭摄像头" onClick={()=>{setReady(false);onRequest(false)}}><CameraOff size={20}/></button>
    </div>}
  </section>
}
