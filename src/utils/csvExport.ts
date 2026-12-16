import { gradeLabel, statusDisplayLabel, type Submission } from '../types'
import { formatJalaliDate } from './jalali'

function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = raw == null ? '' : String(raw)
  const safe = /^[=+\-@\t\r]/.test(str) && typeof raw === 'string' ? `'${str}` : str
  const escaped = safe.replace(/"/g, '""')
  return `"${escaped}"`
}

export function exportSubmissionsCsv(submissions: Submission[], filenamePrefix = 'art-grades'): void {
  const headers = [
    'کد پیگیری',
    'نام هنرجو',
    'پایه',
    'کلاس',
    'عنوان تکلیف',
    'وضعیت',
    'نمره (از ۲۰)',
    'نشان‌های هنری',
    'بازخورد دبیر',
    'اثر منتخب دیوار',
    'قاب انتخابی',
    'تاریخ ارسال',
  ]

  const rows = submissions.map((s) => [
    s.tracking_code,
    s.student_name,
    gradeLabel(s.grade),
    s.class_name,
    s.assignment_title,
    statusDisplayLabel(s.status),
    s.score != null ? s.score : '',
    (s.art_badges ?? []).join(' | '),
    s.feedback || '',
    s.featured ? 'بله' : 'خیر',
    s.frame_style || 'بدون قاب',
    formatJalaliDate(s.created_at),
  ])

  const csvLines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','))
  // UTF-8 BOM guarantees clean Persian rendering in Microsoft Excel
  const csvContent = '\uFEFF' + csvLines.join('\r\n')
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')
  link.href = url
  const stamp = new Date().toISOString().slice(0, 10)
  link.download = `${filenamePrefix}-${stamp}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
