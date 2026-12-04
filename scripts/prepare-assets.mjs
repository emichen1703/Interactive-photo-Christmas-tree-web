import { cp, mkdir } from 'node:fs/promises'
const publicDir = new URL('../public/vision/', import.meta.url)
await mkdir(publicDir, { recursive: true })
await cp(new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url), publicDir, { recursive: true })
