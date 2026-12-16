import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import QRCode from 'qrcode'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Images,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  Palette,
  Search,
  Sparkles,
  Upload,
  User,
  X,
} from 'lucide-react'
import {
  FRAME_STYLES,
  gradeLabel,
  type Assignment,
  type ClassRoster,
  type FrameStyle,
  type RecentTrackingItem,
} from '../types'
import { compressArtworkImage, formatFileSizeFa, type CompressionResult } from '../utils/imageCompressor'
import { formatJalaliDate, toPersianDigits } from '../utils/jalali'
import { downloadReceiptPng, getTrackUrl } from '../utils/receiptGenerator'
import { submitHomework } from '../store'
import { DeadlineBadge, GalleryFrame } from './GalleryFrame'

const GRADES = [7, 8, 9] as const

export function SubmitWizard({
  assignments,
  rosters,
  initialGrade,
  initialAssignmentId,
  siteTitle,
  t,
  onSuccessRecord,
  onGoTrack,
  onSubmittedRefresh,
}: {
  assignments: Assignment[]
  rosters: ClassRoster[]
  initialGrade?: number
  initialAssignmentId?: string
  siteTitle: string
  t: (k: string) => string
  onSuccessRecord: (item: RecentTrackingItem) => void
  onGoTrack: (code: string) => void
  onSubmittedRefresh: () => Promise<void>
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [grade, setGrade] = useState<number>(initialGrade || 7)
  const [className, setClassName] = useState<string>('الف')
  const [studentName, setStudentName] = useState<string>('')
  const [manualNameMode, setManualNameMode] = useState<boolean>(false)

  const [assignmentId, setAssignmentId] = useState<string>(initialAssignmentId || '')
  const [expandedTipsId, setExpandedTipsId] = useState<string | null>(initialAssignmentId || null)
  const [refLightboxUrl, setRefLightboxUrl] = useState<string | null>(null)

  const [fileInfo, setFileInfo] = useState<CompressionResult | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string>('')
  const [compressing, setCompressing] = useState(false)
  const [frameStyle, setFrameStyle] = useState<FrameStyle>('بدون قاب')
  const [description, setDescription] = useState<string>('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string>('')
  const [isDragging, setIsDragging] = useState(false)

  // Receipt state
  const [receipt, setReceipt] = useState<{
    code: string
    studentName: string
    grade: number
    className: string
    assignmentTitle: string
    createdAt: string
    qrDataUrl: string
  } | null>(null)
  const [copied, setCopied] = useState(false)
  const [downloadingReceipt, setDownloadingReceipt] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (initialGrade) setGrade(initialGrade)
    if (initialAssignmentId) {
      setAssignmentId(initialAssignmentId)
      setExpandedTipsId(initialAssignmentId)
    }
  }, [initialGrade, initialAssignmentId])

  // Clean up object URL on unmount / change
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const classesForGrade = useMemo(() => {
    const found = rosters.filter((r) => r.grade === grade).map((r) => r.class_name)
    return found.length > 0 ? found : ['الف', 'ب', 'ج']
  }, [rosters, grade])

  useEffect(() => {
    if (!classesForGrade.includes(className)) {
      setClassName(classesForGrade[0] || 'الف')
    }
  }, [classesForGrade, className])

  const rosterStudents = useMemo(() => {
    const match = rosters.find((r) => r.grade === grade && r.class_name === className)
    return match?.students ?? []
  }, [rosters, grade, className])

  const gradeAssignments = useMemo(
    () => assignments.filter((a) => a.grade === grade),
    [assignments, grade]
  )

  useEffect(() => {
    if (assignmentId && !gradeAssignments.some((a) => a.id === assignmentId)) {
      setAssignmentId('')
    }
  }, [gradeAssignments, assignmentId])

  const selectedAssignment = useMemo(
    () => gradeAssignments.find((a) => a.id === assignmentId) ?? null,
    [gradeAssignments, assignmentId]
  )

  const handleFileChosen = async (rawFile: File | undefined) => {
    if (!rawFile) return
    setErrorMsg('')
    setCompressing(true)
    try {
      const result = await compressArtworkImage(rawFile)
      setFileInfo(result)
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      if (result.file.type.startsWith('image/')) {
        setPreviewUrl(URL.createObjectURL(result.file))
      } else {
        setPreviewUrl('')
      }
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'خطا در آماده‌سازی فایل.')
    } finally {
      setCompressing(false)
    }
  }

  const goToStep = (target: 1 | 2 | 3) => {
    setErrorMsg('')
    if (target >= 2 && !studentName.trim()) {
      setErrorMsg('لطفاً نام و نام خانوادگی خودتان را انتخاب یا وارد کنید.')
      return
    }
    if (target === 3 && !assignmentId) {
      setErrorMsg('لطفاً یکی از تکالیف پایه خودتان را انتخاب کنید.')
      return
    }
    setStep(target)
  }

  const handleSubmit = async () => {
    setErrorMsg('')
    if (!studentName.trim()) return setErrorMsg('نام هنرجو وارد نشده است.')
    if (!assignmentId || !selectedAssignment) return setErrorMsg('تکلیف انتخاب نشده است.')
    if (!fileInfo) return setErrorMsg('لطفاً تصویر یا فایل PDF اثر خود را انتخاب کنید.')

    setSubmitting(true)
    try {
      const code = await submitHomework({
        student_name: studentName.trim(),
        grade,
        class_name: className,
        assignment_id: selectedAssignment.id,
        assignment_title: selectedAssignment.title,
        description: description.trim(),
        file: fileInfo.file,
        frame_style: frameStyle,
      })

      const createdAt = new Date().toISOString()
      const qrDataUrl = await QRCode.toDataURL(getTrackUrl(code), {
        width: 220,
        margin: 2,
        color: { dark: '#18181B', light: '#FFFFFF' },
      })

      onSuccessRecord({
        code,
        studentName: studentName.trim(),
        assignmentTitle: selectedAssignment.title,
        grade,
        className,
        createdAt,
      })

      setReceipt({
        code,
        studentName: studentName.trim(),
        grade,
        className,
        assignmentTitle: selectedAssignment.title,
        createdAt,
        qrDataUrl,
      })

      await onSubmittedRefresh()
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'ارسال تکلیف ناموفق بود.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
    } catch {
      const el = document.createElement('textarea')
      el.value = code
      document.body.appendChild(el)
      el.select()
      try {
        document.execCommand('copy')
      } catch {
        /* ignore */
      }
      el.remove()
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleDownloadReceipt = async () => {
    if (!receipt) return
    setDownloadingReceipt(true)
    try {
      await downloadReceiptPng({
        trackingCode: receipt.code,
        studentName: receipt.studentName,
        grade: receipt.grade,
        className: receipt.className,
        assignmentTitle: receipt.assignmentTitle,
        createdAt: receipt.createdAt,
        siteTitle,
      })
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'خطا در ساخت تصویر رسید')
    } finally {
      setDownloadingReceipt(false)
    }
  }

  const resetForAnother = () => {
    setReceipt(null)
    setStep(2)
    setFileInfo(null)
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl('')
    setDescription('')
    setFrameStyle('بدون قاب')
    setErrorMsg('')
  }

  // ---- Receipt Screen ----
  if (receipt) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.35 }}
        className="max-w-xl mx-auto studio-card p-6 sm:p-8 space-y-6 relative overflow-hidden"
      >
        <div className="absolute top-0 inset-x-0 h-2 bg-gradient-to-l from-[var(--coral)] via-[var(--violet)] to-[var(--cobalt)]" />

        <div className="text-center space-y-2 pt-2">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.1 }}
            className="w-16 h-16 rounded-2xl bg-[var(--emerald-soft)] text-[var(--emerald)] mx-auto grid place-items-center"
          >
            <CheckCircle2 className="w-9 h-9" />
          </motion.div>
          <h2 className="text-2xl font-black m-0">{t('submit_success')}</h2>
          <p className="text-sm text-[var(--muted)] leading-relaxed">{t('submit_success_hint')}</p>
        </div>

        <div className="rounded-2xl border-2 border-dashed border-[var(--coral)] bg-[var(--coral-soft)] p-5 text-center space-y-2">
          <span className="text-xs font-bold text-[var(--coral)]">کد پیگیری اختصاصی شما</span>
          <div
            dir="ltr"
            className="text-3xl sm:text-4xl font-black tracking-[0.2em] tabular-nums select-all"
          >
            {receipt.code}
          </div>
          <p className="text-xs text-[var(--muted)] m-0">
            این کد به‌طور خودکار در «کدهای پیگیری اخیر من» همین دستگاه ذخیره شد.
          </p>
        </div>

        <div className="studio-surface-soft rounded-2xl p-4 flex flex-col sm:flex-row items-center gap-5">
          <div className="bg-white p-2.5 rounded-2xl border border-black/10 shrink-0 shadow-sm">
            <img src={receipt.qrDataUrl} alt="کد QR پیگیری" className="w-32 h-32 block" />
          </div>
          <div className="space-y-2 text-sm flex-1 text-center sm:text-right">
            <p className="font-extrabold m-0">{receipt.studentName}</p>
            <p className="text-xs text-[var(--muted)] m-0">
              پایه {gradeLabel(receipt.grade)} — کلاس {receipt.className}
            </p>
            <p className="text-xs font-semibold text-[var(--cobalt)] m-0">{receipt.assignmentTitle}</p>
            <p className="text-[11px] text-[var(--muted)] m-0 tabular-nums">
              ثبت‌شده در {formatJalaliDate(receipt.createdAt)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void handleCopyCode(receipt.code)}
            className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[var(--surface-soft)] border border-[var(--border-strong)] font-bold text-sm hover:border-[var(--coral)] transition"
          >
            {copied ? <Check className="w-4 h-4 text-[var(--emerald)]" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'کد پیگیری کپی شد!' : 'کپی کد پیگیری'}</span>
          </button>

          <button
            type="button"
            disabled={downloadingReceipt}
            onClick={() => void handleDownloadReceipt()}
            className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl bg-[var(--cobalt)] text-white font-bold text-sm hover:opacity-90 disabled:opacity-60 transition"
          >
            {downloadingReceipt ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            <span>ذخیره تصویر رسید (PNG + QR)</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={() => onGoTrack(receipt.code)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--coral)] text-white font-extrabold text-sm hover:opacity-90 transition"
          >
            <Search className="w-4 h-4" />
            <span>پیگیری همین اثر</span>
          </button>

          <button
            type="button"
            onClick={resetForAnother}
            className="px-4 py-2.5 rounded-xl border border-[var(--border-strong)] text-sm font-bold hover:bg-[var(--surface-soft)] transition"
          >
            ارسال تکلیف دیگر
          </button>
        </div>
      </motion.div>
    )
  }

  const stepsMeta = [
    { num: 1 as const, label: 'مشخصات هنرجو', shortLabel: 'مشخصات', icon: User },
    { num: 2 as const, label: 'تکلیف و راهنما', shortLabel: 'تکلیف', icon: BookOpen },
    { num: 3 as const, label: 'آپلود و قاب مجازی', shortLabel: 'آپلود و قاب', icon: Images },
  ]

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Header & Stepper */}
      <div className="studio-card p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl sm:text-2xl font-black m-0">{t('submit_title')}</h2>
            <p className="text-xs text-[var(--muted)] mt-1">
              فقط در ۳ گام کوتاه، اثرتان را ارسال کنید.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[var(--coral-soft)] text-[var(--coral)] text-xs font-extrabold tabular-nums">
            گام {toPersianDigits(step)} از ۳
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {stepsMeta.map((s) => {
            const Icon = s.icon
            const active = step === s.num
            const done = step > s.num
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => {
                  if (s.num < step || (s.num === 2 && studentName.trim()) || (s.num === 3 && assignmentId)) {
                    goToStep(s.num)
                  }
                }}
                className={`flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-1 sm:gap-2 px-2 sm:px-3 py-2 sm:py-2.5 rounded-2xl border text-[11px] sm:text-sm font-bold transition ${
                  active
                    ? 'bg-orange-500 text-white border-orange-500 shadow-md shadow-orange-500/20'
                    : done
                      ? 'bg-[var(--emerald-soft)] text-[var(--emerald)] border-emerald-500/30'
                      : 'bg-[var(--surface-soft)] border-[var(--border)] text-[var(--muted)]'
                }`}
              >
                <span className="w-6 h-6 rounded-full bg-black/10 grid place-items-center shrink-0 tabular-nums">
                  {done ? <Check className="w-3.5 h-3.5" /> : <Icon className="w-3.5 h-3.5" />}
                </span>
                <span className="sm:hidden leading-tight text-center">{s.shortLabel}</span>
                <span className="hidden sm:inline truncate">{s.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl p-4 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 text-sm font-semibold">
          {errorMsg}
        </div>
      )}

      {/* Step Panels */}
      <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div
            key="step1"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="studio-card p-6 space-y-6"
          >
            {/* Grade */}
            <div className="space-y-2.5">
              <label className="text-sm font-extrabold block">۱. پایه تحصیلی را انتخاب کن</label>
              <div className="grid grid-cols-3 gap-3">
                {GRADES.map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGrade(g)}
                    className={`py-4 px-3 rounded-2xl border-2 text-center transition ${
                      grade === g
                        ? 'border-[var(--coral)] bg-[var(--coral-soft)] text-[var(--coral)] shadow-sm'
                        : 'border-[var(--border)] bg-[var(--surface-soft)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="text-lg font-black">پایه {gradeLabel(g)}</div>
                    <div className="text-[11px] text-[var(--muted)] mt-0.5">دوره اول متوسطه</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Class */}
            <div className="space-y-2.5">
              <label className="text-sm font-extrabold block">۲. کلاس را انتخاب کن</label>
              <div className="flex flex-wrap gap-2.5">
                {classesForGrade.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setClassName(c)}
                    className={`min-w-[74px] px-5 py-3 rounded-2xl border-2 font-extrabold text-sm transition ${
                      className === c
                        ? 'border-[var(--cobalt)] bg-[var(--cobalt-soft)] text-[var(--cobalt)]'
                        : 'border-[var(--border)] bg-[var(--surface-soft)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    کلاس {c}
                  </button>
                ))}
              </div>
            </div>

            {/* Student Name */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-sm font-extrabold block">۳. نام و نام خانوادگی</label>
                {rosterStudents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setManualNameMode((v) => !v)}
                    className="text-xs font-bold text-[var(--cobalt)] hover:underline"
                  >
                    {manualNameMode ? 'انتخاب از لیست کلاس' : 'نام من در لیست نیست (تایپ دستی)'}
                  </button>
                )}
              </div>

              {rosterStudents.length > 0 && !manualNameMode ? (
                <div className="space-y-2.5">
                  <select
                    value={rosterStudents.includes(studentName) ? studentName : ''}
                    onChange={(e) => setStudentName(e.target.value)}
                    className="w-full px-4 py-3 text-sm font-semibold"
                  >
                    <option value="">— نام خودت را از لیست کلاس {className} انتخاب کن —</option>
                    {rosterStudents.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1">
                    {rosterStudents.map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStudentName(st)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold border transition ${
                          studentName === st
                            ? 'bg-[var(--coral)] text-white border-[var(--coral)]'
                            : 'bg-[var(--surface-soft)] border-[var(--border)] hover:border-[var(--coral)]/50'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <input
                  value={studentName}
                  onChange={(e) => setStudentName(e.target.value)}
                  placeholder="مثلاً: سارا رضایی"
                  className="w-full px-4 py-3 text-sm"
                />
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[var(--coral)] text-white font-extrabold text-sm hover:opacity-90 transition"
              >
                <span>مرحله بعد: انتخاب تکلیف</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            key="step2"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="studio-card p-6 space-y-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold m-0">
                  تکالیف پایه {gradeLabel(grade)}
                </h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">
                  تکلیف مورد نظر را انتخاب کن و بخش «نکات و نمونه کار دبیر» را ببین.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs font-bold text-[var(--cobalt)] hover:underline"
              >
                تغییر پایه ({gradeLabel(grade)})
              </button>
            </div>

            {gradeAssignments.length === 0 ? (
              <div className="studio-surface-soft rounded-2xl p-6 text-center space-y-2">
                <p className="font-bold text-sm m-0">
                  هنوز تکلیفی برای پایه {gradeLabel(grade)} ثبت نشده است.
                </p>
                <p className="text-xs text-[var(--muted)] m-0">
                  از دبیر خود بخواهید تکلیف این پایه را در پنل دبیر ایجاد کند.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {gradeAssignments.map((a) => {
                  const selected = assignmentId === a.id
                  const expanded = expandedTipsId === a.id
                  const hasGuide = Boolean(
                    a.reference_image_url ||
                      a.teacher_tips ||
                      a.description ||
                      (a.color_palette && a.color_palette.length > 0)
                  )

                  return (
                    <div
                      key={a.id}
                      className={`rounded-2xl border-2 transition overflow-hidden ${
                        selected
                          ? 'border-[var(--coral)] bg-orange-500/10'
                          : 'border-[var(--border)] bg-[var(--surface-soft)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div
                        onClick={() => {
                          setAssignmentId(a.id)
                          if (!expandedTipsId) setExpandedTipsId(a.id)
                        }}
                        className="p-4 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3">
                          <div
                            className={`w-6 h-6 rounded-full border-2 grid place-items-center shrink-0 mt-0.5 ${
                              selected
                                ? 'border-[var(--coral)] bg-[var(--coral)] text-white'
                                : 'border-[var(--border-strong)] bg-[var(--surface)]'
                            }`}
                          >
                            {selected && <Check className="w-3.5 h-3.5" />}
                          </div>
                          <div>
                            <h4 className="font-extrabold text-sm sm:text-base m-0">{a.title}</h4>
                            <p className="text-xs text-[var(--muted)] mt-1 tabular-nums">
                              مهلت تحویل: {formatJalaliDate(a.deadline)}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <DeadlineBadge deadline={a.deadline} />
                          {hasGuide && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                setExpandedTipsId(expanded ? null : a.id)
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-bold hover:border-[var(--violet)] transition"
                            >
                              <Lightbulb className="w-3.5 h-3.5 text-[var(--violet)]" />
                              <span>نکات و نمونه کار دبیر</span>
                              {expanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      <AnimatePresence>
                        {expanded && hasGuide && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.2 }}
                            className="overflow-hidden border-t border-[var(--border)] bg-[var(--surface)]"
                          >
                            <div className="p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                              {a.reference_image_url && (
                                <div className="md:col-span-5">
                                  <button
                                    type="button"
                                    onClick={() => setRefLightboxUrl(a.reference_image_url || null)}
                                    className="group relative w-full rounded-xl overflow-hidden border border-[var(--border)] block"
                                  >
                                    <img
                                      src={a.reference_image_url}
                                      alt={`نمونه کار ${a.title}`}
                                      className="w-full max-h-52 object-cover group-hover:scale-[1.02] transition-transform"
                                    />
                                    <span className="absolute bottom-2 left-2 px-2 py-1 rounded-lg bg-black/65 text-white text-[11px] font-bold">
                                      بزرگنمایی نمونه کار
                                    </span>
                                  </button>
                                </div>
                              )}

                              <div className={`${a.reference_image_url ? 'md:col-span-7' : 'md:col-span-12'} space-y-3`}>
                                {(a.teacher_tips || a.description) && (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--violet)]">
                                      <Sparkles className="w-3.5 h-3.5" />
                                      <span>توضیحات و نکات اجرایی دبیر</span>
                                    </div>
                                    {a.description && (
                                      <p className="text-xs sm:text-sm leading-relaxed text-[var(--text)] m-0">
                                        {a.description}
                                      </p>
                                    )}
                                    {a.teacher_tips && (
                                      <div className="p-3 rounded-xl bg-[var(--violet-soft)] border border-violet-500/25 text-xs sm:text-sm leading-relaxed">
                                        {a.teacher_tips}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {a.color_palette && a.color_palette.length > 0 && (
                                  <div className="space-y-1.5">
                                    <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--muted)]">
                                      <Palette className="w-3.5 h-3.5" />
                                      <span>پالت رنگ پیشنهادی برای این اثر:</span>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                      {a.color_palette.map((hex, idx) => (
                                        <div
                                          key={`${hex}-${idx}`}
                                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--surface-soft)] border border-[var(--border)] text-[11px] font-bold"
                                        >
                                          <span
                                            style={{ backgroundColor: hex }}
                                            className="w-4 h-4 rounded-full border border-black/15"
                                          />
                                          <span dir="ltr" className="tabular-nums">
                                            {hex}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )
                })}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl border border-[var(--border-strong)] text-sm font-bold hover:bg-[var(--surface-soft)] transition"
              >
                <ArrowRight className="w-4 h-4" />
                <span>مرحله قبل</span>
              </button>

              <button
                type="button"
                onClick={() => goToStep(3)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[var(--coral)] text-white font-extrabold text-sm hover:opacity-90 transition"
              >
                <span>مرحله بعد: آپلود و قاب</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}

        {step === 3 && (
          <motion.div
            key="step3"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="studio-card p-6 space-y-6"
          >
            {/* Summary strip */}
            <div className="studio-surface-soft rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-extrabold">{studentName}</span>
                <span className="text-[var(--muted)]">
                  {' '}
                  — پایه {gradeLabel(grade)}، کلاس {className}
                </span>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-[var(--cobalt-soft)] text-[var(--cobalt)] font-bold">
                {selectedAssignment?.title}
              </span>
            </div>

            {/* File Dropzone */}
            <div className="space-y-3">
              <label className="text-sm font-extrabold block">۱. تصویر اثر هنری یا فایل PDF را انتخاب کن</label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf"
                className="hidden"
                onChange={(e) => void handleFileChosen(e.target.files?.[0])}
              />
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setIsDragging(false)
                  void handleFileChosen(e.dataTransfer.files?.[0])
                }}
                className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition ${
                  isDragging
                    ? 'border-[var(--coral)] bg-[var(--coral-soft)]'
                    : 'border-[var(--border-strong)] bg-[var(--surface-soft)] hover:border-[var(--coral)]'
                }`}
              >
                {compressing ? (
                  <div className="space-y-2 py-2">
                    <Loader2 className="w-8 h-8 mx-auto animate-spin text-[var(--coral)]" />
                    <p className="text-sm font-bold m-0">در حال بهینه‌سازی و فشرده‌سازی خودکار تصویر…</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="w-12 h-12 rounded-2xl bg-[var(--coral-soft)] text-[var(--coral)] mx-auto grid place-items-center">
                      <Upload className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-extrabold m-0">
                      {fileInfo ? 'تغییر فایل انتخاب‌شده' : 'برای انتخاب عکس از گوشی یا کشیدن فایل اینجا بزنید'}
                    </p>
                    <p className="text-xs text-[var(--muted)] m-0">
                      عکس‌های حجیم گوشی به‌طور خودکار با کیفیت بالا فشرده می‌شوند (کمتر از ۴۰۰ کیلوبایت)
                    </p>
                  </div>
                )}
              </div>

              {/* Compression Reduction Badge */}
              {fileInfo && (
                <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-2xl bg-[var(--emerald-soft)] border border-[var(--emerald)]/30 text-xs">
                  <div className="flex items-center gap-2 font-bold text-[var(--emerald)]">
                    <ImageIcon className="w-4 h-4 shrink-0" />
                    <span>
                      {fileInfo.wasCompressed
                        ? `فشرده‌سازی خودکار انجام شد: ${formatFileSizeFa(fileInfo.originalSize)} ← ${formatFileSizeFa(fileInfo.compressedSize)} (${toPersianDigits(fileInfo.reductionPercent)}٪ کاهش حجم)`
                        : `فایل آماده ارسال: ${fileInfo.file.name} (${formatFileSizeFa(fileInfo.compressedSize)})`}
                    </span>
                  </div>
                  {fileInfo.width > 0 && (
                    <span className="text-[var(--muted)] tabular-nums">
                      ابعاد: {toPersianDigits(fileInfo.width)}×{toPersianDigits(fileInfo.height)}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Virtual Gallery Frame Preview */}
            {fileInfo && (
              <div className="space-y-3">
                <label className="text-sm font-extrabold flex items-center gap-2">
                  <Images className="w-4 h-4 text-[var(--violet)]" />
                  <span>۲. پیش‌نمایش و انتخاب قاب نمایشگاهی برای اثر</span>
                </label>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {FRAME_STYLES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFrameStyle(f.id)}
                      className={`p-3 rounded-2xl border-2 text-right transition ${
                        frameStyle === f.id
                          ? 'border-[var(--violet)] bg-[var(--violet-soft)]'
                          : 'border-[var(--border)] bg-[var(--surface-soft)] hover:border-[var(--border-strong)]'
                      }`}
                    >
                      <div className="text-xs font-extrabold">{f.label}</div>
                      <div className="text-[11px] text-[var(--muted)] mt-0.5 leading-snug">{f.subtitle}</div>
                    </button>
                  ))}
                </div>

                {previewUrl ? (
                  <div className="p-4 sm:p-6 rounded-2xl studio-surface-soft flex justify-center">
                    <div className="w-full max-w-md">
                      <GalleryFrame frameStyle={frameStyle}>
                        <img
                          src={previewUrl}
                          alt="پیش‌نمایش اثر قاب‌شده"
                          className="w-full h-auto block object-contain max-h-96"
                        />
                      </GalleryFrame>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl studio-surface-soft flex items-center gap-3 text-sm">
                    <FileText className="w-6 h-6 text-[var(--cobalt)]" />
                    <span className="font-bold">{fileInfo.file.name}</span>
                  </div>
                )}
              </div>
            )}

            {/* Private Note */}
            <div className="space-y-2">
              <label className="text-sm font-extrabold block">
                ۳. توضیح کوتاه برای دبیر <span className="text-xs font-normal text-[var(--muted)]">(اختیاری — محرمانه و فقط قابل مشاهده برای دبیر)</span>
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="مثلاً: با آبرنگ و مداد رنگی روی مقوای گرم کشیدم..."
                className="w-full px-4 py-3 text-sm"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl border border-[var(--border-strong)] text-sm font-bold hover:bg-[var(--surface-soft)] transition"
              >
                <ArrowRight className="w-4 h-4" />
                <span>مرحله قبل</span>
              </button>

              <button
                type="button"
                disabled={submitting || compressing}
                onClick={() => void handleSubmit()}
                className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-[var(--emerald)] text-white font-extrabold text-sm shadow-lg shadow-emerald-500/20 hover:opacity-95 disabled:opacity-60 transition"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>در حال آپلود و ثبت…</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>ثبت نهایی و دریافت کد پیگیری</span>
                  </>
                )}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reference Image Modal */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {refLightboxUrl && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setRefLightboxUrl(null)}
                className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm p-4 grid place-items-center"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="relative max-w-3xl w-full bg-[var(--surface)] p-3 rounded-2xl"
                >
                  <button
                    type="button"
                    aria-label="بستن"
                    onClick={() => setRefLightboxUrl(null)}
                    className="absolute top-5 left-5 w-9 h-9 rounded-full bg-black/75 text-white grid place-items-center"
                  >
                    <X className="w-5 h-5" />
                  </button>
                  <img
                    src={refLightboxUrl}
                    alt="نمونه کار دبیر"
                    className="w-full max-h-[82vh] object-contain rounded-xl"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  )
}
