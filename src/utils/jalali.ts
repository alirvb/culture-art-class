const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']

export function toPersianDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d)
}

export function formatJalaliDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '—'
  try {
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
      ? new Date(`${dateStr}T12:00:00`)
      : new Date(dateStr)
    if (Number.isNaN(parsed.getTime())) return dateStr
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(parsed)
  } catch {
    return dateStr
  }
}

export function formatJalaliDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return 'ثبت نشده'
  try {
    const parsed = new Date(dateStr)
    if (Number.isNaN(parsed.getTime())) return dateStr
    return new Intl.DateTimeFormat('fa-IR', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(parsed)
  } catch {
    return dateStr
  }
}

export type DeadlineCountdown = {
  state: 'none' | 'green' | 'amber' | 'expired'
  label: string
  daysLeft: number
  hoursLeft: number
}

export function getDeadlineCountdown(deadline: string | null | undefined, nowMs = Date.now()): DeadlineCountdown {
  if (!deadline) {
    return { state: 'none', label: 'بدون مهلت مشخص', daysLeft: 0, hoursLeft: 0 }
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(deadline.trim())
  const target = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999)
    : new Date(deadline)

  if (Number.isNaN(target.getTime())) {
    return { state: 'none', label: deadline, daysLeft: 0, hoursLeft: 0 }
  }

  const diffMs = target.getTime() - nowMs
  if (diffMs <= 0) {
    return { state: 'expired', label: 'مهلت پایان یافته', daysLeft: 0, hoursLeft: 0 }
  }

  const hoursLeft = diffMs / (1000 * 60 * 60)
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24))

  if (hoursLeft <= 48) {
    return {
      state: 'amber',
      label: 'کمتر از ۴۸ ساعت مانده',
      daysLeft,
      hoursLeft: Math.ceil(hoursLeft),
    }
  }

  return {
    state: 'green',
    label: `${toPersianDigits(daysLeft)} روز مانده`,
    daysLeft,
    hoursLeft: Math.ceil(hoursLeft),
  }
}

export function formatCountdownMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return toPersianDigits(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`)
}
