import { useEffect, useRef, useState } from 'react'
import { ImagePlus, RotateCcw, X } from 'lucide-react'
import { assetUrl } from './assets'

export type Photo = { image: string; caption: string }
const storageKey = 'winter-studio-photos-v1'
export const samples: Photo[] = ['圣诞序曲', '暖灯时分', '节日松枝', '十二月来信', '冬日静谧', '雪山晨光']
  .map((caption, index) => ({ caption, image: `/photos/${index}.jpg` }))

export function readPhotos(): Photo[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (Array.isArray(stored) && stored.length === samples.length && stored.every(
      photo => photo && typeof photo.caption === 'string' && typeof photo.image === 'string'
        && (photo.image.startsWith('data:image/jpeg;base64,') || samples.some(sample => sample.image === photo.image))
    )) return stored.map(photo => ({image: photo.image, caption: photo.caption.slice(0, 28)}))
  } catch {
    return samples
  }
  return samples
}

async function resizePhoto(file: File) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(1, 800 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d', { alpha: false })!
    context.fillStyle = '#f7efdb'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', .8)
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function PhotoEditor({photos, onSave, onClose}: {photos:Photo[]; onSave:(photos: Photo[])=>void; onClose:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(photos)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(0)
  useEffect(() => { dialog.current?.showModal() }, [])
  async function replace(files: File[], startIndex: number) {
    if (!files.length) return
    const available = draft.length - startIndex
    setPending(count => count + 1)
    setError('')
    const images: (string | null)[] = []
    try {
      for (const file of files.slice(0, available)) {
        try {
          images.push(await resizePhoto(file))
        } catch {
          images.push(null)
        }
      }
      setDraft(current => current.map((photo, i) => {
        const image = images[i - startIndex]
        return image ? {...photo, image} : photo
      }))
      const notices = []
      if (files.length > available) notices.push(`最多选择 ${available} 张，超出的图片未载入。`)
      if (images.includes(null)) notices.push('部分图片无法读取，请试试 JPG、PNG 或 WebP。')
      setError(notices.join(' '))
    } finally {
      setPending(count => count - 1)
    }
  }
  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(draft))
      onSave(draft)
    } catch {
      setError('浏览器无法保存照片。请检查存储权限或空间后重试。')
    }
  }
  return <dialog className="dialog editor" ref={dialog} onCancel={onClose} aria-labelledby="editor-title">
    <header><div><h1 id="editor-title">编辑拍立得</h1><p>最多选择六张图片，也可以单独换图或修改说明。照片保存在当前浏览器。</p></div><button aria-label="关闭照片编辑器" onClick={onClose}><X size={20}/></button></header>
    <label className="batch-upload"><ImagePlus size={17}/> 选择图片
      <input type="file" accept="image/*" multiple disabled={pending>0} aria-label="选择最多六张图片" onChange={event=>{
        void replace(Array.from(event.currentTarget.files ?? []), 0)
        event.currentTarget.value=''
      }}/>
    </label>
    <div className="photo-grid">
      {draft.map((photo, i) => <div className="photo-edit" key={i}>
        <img src={assetUrl(photo.image)} alt={photo.caption || `拍立得 ${i+1}`} />
        <label className="upload"><ImagePlus size={16}/> 换图<input type="file" accept="image/*" aria-label={`替换照片 ${i+1}`} disabled={pending>0} onChange={event=>{void replace(Array.from(event.currentTarget.files ?? []),i); event.currentTarget.value=''}}/></label>
        <input className="caption" aria-label={`照片 ${i+1} 的说明`} value={photo.caption} maxLength={28} placeholder="照片说明" onChange={event=>{
          const caption=event.currentTarget.value
          setDraft(current => current.map((item,j)=>j===i?{...item,caption}:item))
        }}/>
      </div>)}
    </div>
    {error && <p className="dialog-error" role="alert">{error}</p>}
    <footer><button disabled={pending>0} onClick={()=>{setDraft(samples);setError('')}}><RotateCcw size={16}/> 恢复示例</button><button className="primary" disabled={pending>0} onClick={save}>保存照片</button></footer>
  </dialog>
}
