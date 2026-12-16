import { toPersianDigits } from './jalali'

export type CompressionResult = {
  file: File
  originalSize: number
  compressedSize: number
  reductionPercent: number
  width: number
  height: number
  wasCompressed: boolean
}

const MAX_DIMENSION = 1600
const MAX_TARGET_BYTES = 395 * 1024 // strictly < 400KB

export function formatFileSizeFa(bytes: number): string {
  if (bytes < 1024) return `${toPersianDigits(bytes)} بایت`
  const kb = bytes / 1024
  if (kb < 1024) return `${toPersianDigits(Math.round(kb))} کیلوبایت`
  const mb = kb / 1024
  return `${toPersianDigits(mb.toFixed(1).replace('.', '٫'))} مگابایت`
}

function sanitizeBaseName(fileName: string): string {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '')
  const safe = withoutExt.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '')
  return safe || 'artwork'
}

async function decodeImage(file: File): Promise<{
  source: CanvasImageSource
  width: number
  height: number
  cleanup: () => void
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      }
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      })
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('تصویر انتخاب‌شده قابل خواندن نیست.'))
    }
    img.src = objectUrl
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality)
  })
}

async function supportsWebpEncode(): Promise<boolean> {
  const c = document.createElement('canvas')
  c.width = 2
  c.height = 2
  const blob = await canvasToBlob(c, 'image/webp', 0.8)
  return Boolean(blob && blob.type === 'image/webp')
}

export async function compressArtworkImage(file: File): Promise<CompressionResult> {
  if (!file.type.startsWith('image/')) {
    return {
      file,
      originalSize: file.size,
      compressedSize: file.size,
      reductionPercent: 0,
      width: 0,
      height: 0,
      wasCompressed: false,
    }
  }

  const decoded = await decodeImage(file)
  try {
    const origW = decoded.width
    const origH = decoded.height
    let targetW = origW
    let targetH = origH

    if (Math.max(origW, origH) > MAX_DIMENSION) {
      const scale = MAX_DIMENSION / Math.max(origW, origH)
      targetW = Math.max(1, Math.round(origW * scale))
      targetH = Math.max(1, Math.round(origH * scale))
    }

    const useWebp = await supportsWebpEncode()
    const targetMime = useWebp ? 'image/webp' : 'image/jpeg'
    const ext = useWebp ? 'webp' : 'jpg'

    let bestBlob: Blob | null = null
    let finalW = targetW
    let finalH = targetH

    // Try progressively lower quality, then smaller dimension if a very noisy photo exceeds 400KB
    const scaleSteps = [1, 0.82, 0.66, 0.5]
    const qualitySteps = [0.85, 0.76, 0.66, 0.56, 0.45]

    for (const dimScale of scaleSteps) {
      const w = Math.max(320, Math.round(targetW * dimScale))
      const h = Math.max(320, Math.round(targetH * dimScale))
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('مرورگر امکان پردازش تصویر را ندارد.')

      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, w, h)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(decoded.source, 0, 0, w, h)

      for (const q of qualitySteps) {
        const blob = await canvasToBlob(canvas, targetMime, q)
        if (!blob) continue
        bestBlob = blob
        finalW = w
        finalH = h
        if (blob.size <= MAX_TARGET_BYTES) {
          break
        }
      }
      if (bestBlob && bestBlob.size <= MAX_TARGET_BYTES) {
        break
      }
    }

    if (!bestBlob) {
      throw new Error('فشرده‌سازی تصویر ناموفق بود.')
    }

    // If original image was already smaller and <= MAX_DIMENSION & <= MAX_TARGET_BYTES, keep smaller one
    if (
      file.size <= MAX_TARGET_BYTES &&
      Math.max(origW, origH) <= MAX_DIMENSION &&
      file.size <= bestBlob.size &&
      (file.type === 'image/jpeg' || file.type === 'image/webp' || file.type === 'image/png')
    ) {
      return {
        file,
        originalSize: file.size,
        compressedSize: file.size,
        reductionPercent: 0,
        width: origW,
        height: origH,
        wasCompressed: false,
      }
    }

    const compressedFile = new File([bestBlob], `${sanitizeBaseName(file.name)}.${ext}`, {
      type: bestBlob.type || targetMime,
      lastModified: Date.now(),
    })

    const reductionPercent =
      file.size > compressedFile.size
        ? Math.max(1, Math.round(((file.size - compressedFile.size) / file.size) * 100))
        : 0

    return {
      file: compressedFile,
      originalSize: file.size,
      compressedSize: compressedFile.size,
      reductionPercent,
      width: finalW,
      height: finalH,
      wasCompressed: true,
    }
  } finally {
    decoded.cleanup()
  }
}
