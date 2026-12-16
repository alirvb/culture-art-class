import React from 'react'
import { Award, Clock, Lightbulb, Palette, Sparkles, CheckCircle2, Eye, Hourglass } from 'lucide-react'
import {
  normalizeFrameStyle,
  statusDisplayLabel,
  isUngradedStatus,
  type FrameStyle,
} from '../types'
import { getDeadlineCountdown } from '../utils/jalali'

export function isImageFile(fileMime?: string | null, fileUrl?: string | null): boolean {
  if (fileMime && fileMime.startsWith('image/')) return true
  if (fileUrl && (fileUrl.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|bmp|svg)(\?.*)?$/i.test(fileUrl))) {
    return true
  }
  return false
}

export function GalleryFrame({
  frameStyle,
  children,
  className = '',
  compact = false,
}: {
  frameStyle?: string | null
  children: React.ReactNode
  className?: string
  compact?: boolean
}) {
  const style: FrameStyle = normalizeFrameStyle(frameStyle)

  if (style === 'قاب چوبی کلاسیک') {
    return (
      <div className={`gallery-frame-wood ${compact ? '!p-2.5' : ''} ${className}`}>
        <div className="gallery-frame-wood-inner">{children}</div>
      </div>
    )
  }

  if (style === 'قاب مشکی مدرن') {
    return (
      <div className={`gallery-frame-black ${compact ? '!p-2.5' : ''} ${className}`}>
        <div className="gallery-frame-black-inner">{children}</div>
      </div>
    )
  }

  if (style === 'پاسپارتو سفید گالری') {
    return (
      <div className={`gallery-frame-passepartout ${compact ? '!p-1.5' : ''} ${className}`}>
        <div className={`gallery-frame-passepartout-inner ${compact ? '!p-3' : ''}`}>
          <div className="gallery-frame-passepartout-cut">{children}</div>
        </div>
      </div>
    )
  }

  return <div className={`gallery-frame-none ${className}`}>{children}</div>
}

const BADGE_STYLE: Record<string, { bg: string; icon: React.ReactNode }> = {
  'خلاقیت برتر': {
    bg: 'bg-orange-500/15 text-orange-600 dark:text-orange-300 border-orange-500/30',
    icon: <Sparkles className="w-3.5 h-3.5" />,
  },
  'رنگ‌آمیزی حرفه‌ای': {
    bg: 'bg-blue-500/15 text-blue-600 dark:text-blue-300 border-blue-500/30',
    icon: <Palette className="w-3.5 h-3.5" />,
  },
  'ظرافت اجرا': {
    bg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30',
    icon: <Award className="w-3.5 h-3.5" />,
  },
  'ایده نو': {
    bg: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30',
    icon: <Lightbulb className="w-3.5 h-3.5" />,
  },
}

export function ArtBadgePill({ badge }: { badge: string }) {
  const cfg = BADGE_STYLE[badge] || {
    bg: 'bg-violet-500/15 text-violet-600 dark:text-violet-300 border-violet-500/30',
    icon: <Award className="w-3.5 h-3.5" />,
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${cfg.bg}`}
    >
      {cfg.icon}
      <span>{badge}</span>
    </span>
  )
}

export function DeadlineBadge({ deadline }: { deadline: string | null | undefined }) {
  const info = getDeadlineCountdown(deadline)
  if (info.state === 'none') return null

  const colorCls =
    info.state === 'green'
      ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
      : info.state === 'amber'
        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
        : 'bg-zinc-500/12 text-zinc-600 dark:text-zinc-400 border-zinc-500/20'

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border tabular-nums ${colorCls}`}
    >
      <Clock className="w-3.5 h-3.5 shrink-0" />
      <span>{info.label}</span>
    </span>
  )
}

export function StatusBadge({ status }: { status?: string | null }) {
  const label = statusDisplayLabel(status)
  if (status === 'نمره داده شده') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>{label}</span>
      </span>
    )
  }
  if (status === 'بررسی شده') {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
        <Eye className="w-3.5 h-3.5" />
        <span>{label}</span>
      </span>
    )
  }
  if (isUngradedStatus(status)) {
    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/30">
        <Hourglass className="w-3.5 h-3.5" />
        <span>{label}</span>
      </span>
    )
  }
  return <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border">{label}</span>
}
