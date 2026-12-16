import QRCode from 'qrcode'
import { gradeLabel } from '../types'
import { formatJalaliDateTime, toPersianDigits } from './jalali'

export function getTrackUrl(trackingCode: string): string {
  const clean = trackingCode.trim().toUpperCase()
  if (typeof window === 'undefined') return `?code=${encodeURIComponent(clean)}`
  const base = `${window.location.origin}${window.location.pathname}`
  return `${base}?code=${encodeURIComponent(clean)}`
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

export async function generateReceiptPngDataUrl(params: {
  trackingCode: string
  studentName: string
  grade: number
  className: string
  assignmentTitle: string
  createdAt?: string
  siteTitle?: string
}): Promise<string> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready
    } catch {
      // continue with available fonts
    }
  }

  const width = 900
  const height = 1180
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('مرورگر امکان ساخت تصویر رسید را ندارد.')

  // Outer warm gallery canvas
  ctx.fillStyle = '#FAF9F6'
  ctx.fillRect(0, 0, width, height)

  // Subtle decorative paint dots
  ctx.fillStyle = 'rgba(249, 115, 22, 0.08)'
  ctx.beginPath()
  ctx.arc(110, 120, 140, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = 'rgba(124, 58, 237, 0.07)'
  ctx.beginPath()
  ctx.arc(790, 1040, 160, 0, Math.PI * 2)
  ctx.fill()

  // Main white receipt card
  const cardX = 54
  const cardY = 54
  const cardW = width - 108
  const cardH = height - 108

  ctx.save()
  ctx.shadowColor = 'rgba(24, 24, 27, 0.08)'
  ctx.shadowBlur = 32
  ctx.shadowOffsetY = 12
  ctx.fillStyle = '#FFFFFF'
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32)
  ctx.fill()
  ctx.restore()

  ctx.strokeStyle = 'rgba(24, 24, 27, 0.09)'
  ctx.lineWidth = 2
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32)
  ctx.stroke()

  // Top gradient ribbon inside card
  ctx.save()
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32)
  ctx.clip()
  const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY)
  grad.addColorStop(0, '#F97316')
  grad.addColorStop(0.5, '#7C3AED')
  grad.addColorStop(1, '#2563EB')
  ctx.fillStyle = grad
  ctx.fillRect(cardX, cardY, cardW, 14)
  ctx.restore()

  // Header titles
  ctx.direction = 'rtl'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#18181B'
  ctx.font = '800 36px Vazirmatn, Tahoma, sans-serif'
  ctx.fillText(params.siteTitle || 'نگارخانه و کارگاه هنر', width / 2, 138)

  ctx.fillStyle = '#F97316'
  ctx.font = '700 22px Vazirmatn, Tahoma, sans-serif'
  ctx.fillText('رسید رسمی ثبت اثر هنری', width / 2, 182)

  // Divider
  ctx.strokeStyle = 'rgba(24, 24, 27, 0.08)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cardX + 44, 214)
  ctx.lineTo(cardX + cardW - 44, 214)
  ctx.stroke()

  // Metadata rows
  const rows: Array<[string, string]> = [
    ['نام هنرجو:', params.studentName],
    ['پایه و کلاس:', `پایه ${gradeLabel(params.grade)} — کلاس ${params.className}`],
    ['عنوان تکلیف:', params.assignmentTitle || 'تکلیف کارگاه'],
    ['زمان ثبت:', formatJalaliDateTime(params.createdAt || new Date().toISOString())],
  ]

  let rowY = 272
  const rightColX = cardX + cardW - 52
  const leftColX = cardX + 52

  for (const [label, value] of rows) {
    ctx.direction = 'rtl'
    ctx.textAlign = 'right'
    ctx.fillStyle = '#71717A'
    ctx.font = '600 22px Vazirmatn, Tahoma, sans-serif'
    ctx.fillText(label, rightColX, rowY)

    ctx.textAlign = 'left'
    ctx.fillStyle = '#18181B'
    ctx.font = '700 23px Vazirmatn, Tahoma, sans-serif'
    const truncated = value.length > 36 ? value.slice(0, 35) + '…' : value
    ctx.fillText(truncated, leftColX, rowY)
    rowY += 56
  }

  // Tracking Code Box
  const codeBoxX = cardX + 52
  const codeBoxY = 508
  const codeBoxW = cardW - 104
  const codeBoxH = 140

  ctx.fillStyle = '#FFF7ED'
  drawRoundedRect(ctx, codeBoxX, codeBoxY, codeBoxW, codeBoxH, 22)
  ctx.fill()

  ctx.save()
  ctx.setLineDash([10, 8])
  ctx.strokeStyle = '#F97316'
  ctx.lineWidth = 3
  drawRoundedRect(ctx, codeBoxX, codeBoxY, codeBoxW, codeBoxH, 22)
  ctx.stroke()
  ctx.restore()

  ctx.direction = 'rtl'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#9A3412'
  ctx.font = '700 20px Vazirmatn, Tahoma, sans-serif'
  ctx.fillText('کد پیگیری شما', width / 2, codeBoxY + 42)

  ctx.direction = 'ltr'
  ctx.fillStyle = '#18181B'
  ctx.font = '900 54px Vazirmatn, ui-monospace, monospace'
  ctx.fillText(params.trackingCode.toUpperCase(), width / 2, codeBoxY + 108)

  // QR Code container
  const qrCanvas = document.createElement('canvas')
  const trackUrl = getTrackUrl(params.trackingCode)
  await QRCode.toCanvas(qrCanvas, trackUrl, {
    width: 260,
    margin: 2,
    color: {
      dark: '#18181B',
      light: '#FFFFFF',
    },
  })

  const qrSize = 250
  const qrX = (width - qrSize) / 2
  const qrY = 692

  ctx.fillStyle = '#FFFFFF'
  drawRoundedRect(ctx, qrX - 16, qrY - 16, qrSize + 32, qrSize + 32, 24)
  ctx.fill()
  ctx.strokeStyle = 'rgba(24, 24, 27, 0.1)'
  ctx.lineWidth = 2
  drawRoundedRect(ctx, qrX - 16, qrY - 16, qrSize + 32, qrSize + 32, 24)
  ctx.stroke()

  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize)

  ctx.direction = 'rtl'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#52525B'
  ctx.font = '600 20px Vazirmatn, Tahoma, sans-serif'
  ctx.fillText('برای مشاهده وضعیت، نمره و بازخورد دبیر کد QR را اسکن کنید', width / 2, 1006)

  ctx.fillStyle = '#A1A1AA'
  ctx.font = '500 17px Vazirmatn, Tahoma, sans-serif'
  ctx.fillText(`تاریخ صدور رسید: ${toPersianDigits(formatJalaliDateTime(new Date().toISOString()))}`, width / 2, 1048)

  return canvas.toDataURL('image/png')
}

export async function downloadReceiptPng(params: {
  trackingCode: string
  studentName: string
  grade: number
  className: string
  assignmentTitle: string
  createdAt?: string
  siteTitle?: string
}): Promise<void> {
  const dataUrl = await generateReceiptPngDataUrl(params)
  const link = document.createElement('a')
  link.href = dataUrl
  link.download = `receipt-${params.trackingCode.toUpperCase()}.png`
  document.body.appendChild(link)
  link.click()
  link.remove()
}
