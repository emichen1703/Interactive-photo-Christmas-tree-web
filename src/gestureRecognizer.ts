import type { GestureRecognizer } from '@mediapipe/tasks-vision'
import { assetUrl } from './assets'

export class GestureRecognizerStartupError extends Error {}

const modelPath = assetUrl('models/gesture_recognizer.bin')
const wasmPath = assetUrl('vision')
let previousInitialization: Promise<unknown> = Promise.resolve()

export function startGestureRecognizer(signal: AbortSignal): Promise<GestureRecognizer> {
  // MediaPipe's JS loaders share a module factory. Keep initialization serial
  // when the camera is turned off and back on while a loader is still running.
  const initialization = previousInitialization.then(async () => {
    signal.throwIfAborted()
    if (typeof WebAssembly === 'undefined') {
      throw new GestureRecognizerStartupError('此浏览器不支持手势识别所需的 WebAssembly。')
    }
    const { FilesetResolver, GestureRecognizer } = await import('@mediapipe/tasks-vision')
    const response = await fetch(modelPath, { signal })
    if (response.status === 401 || response.status === 403) {
      throw new GestureRecognizerStartupError('手势模型需要预览访问权限。请在登录后的浏览器中打开预览。')
    }
    if (!response.ok || response.headers.get('Content-Type')?.includes('text/html')) {
      throw new GestureRecognizerStartupError('手势模型未能下载，请重试。')
    }
    const modelAssetBuffer = new Uint8Array(await response.arrayBuffer())
    const preferred = await FilesetResolver.forVisionTasks(wasmPath)
    const compatible = {
      wasmLoaderPath: `${wasmPath}/vision_wasm_nosimd_internal.js`,
      wasmBinaryPath: `${wasmPath}/vision_wasm_nosimd_internal.wasm`,
    }
    const candidates = preferred.wasmBinaryPath === compatible.wasmBinaryPath
      ? [compatible]
      : [preferred, compatible]
    for (const fileset of candidates) {
      signal.throwIfAborted()
      try {
        const detector = await GestureRecognizer.createFromOptions(fileset, {
          baseOptions: { modelAssetBuffer, delegate: 'CPU' },
          canvas: document.createElement('canvas'),
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: .45,
          minHandPresenceConfidence: .45,
          minTrackingConfidence: .45,
          cannedGesturesClassifierOptions: { maxResults: 1 },
        })
        if (signal.aborted) {
          detector.close()
          signal.throwIfAborted()
        }
        return detector
      } catch (error) {
        if (!signal.aborted) console.warn('MediaPipe initialization failed', fileset.wasmBinaryPath, error)
      }
    }
    signal.throwIfAborted()
    throw new GestureRecognizerStartupError('此浏览器未能启动手势识别。请重试，或在浏览器的新标签页打开预览。')
  })
  previousInitialization = initialization.catch(() => {})
  return initialization
}
