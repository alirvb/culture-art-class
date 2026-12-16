import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  ImagePlus,
  KeyRound,
  Layers,
  ListChecks,
  Loader2,
  Lock,
  Palette,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import {
  ART_BADGES,
  DEFAULT_TEXTS,
  SITE_TEXT_LABELS,
  gradeLabel,
  isUngradedStatus,
  type Assignment,
  type ClassRoster,
  type SiteTexts,
  type Submission,
  type TeacherAuthStatus,
} from '../types'
import { exportSubmissionsCsv } from '../utils/csvExport'
import { formatCountdownMMSS, formatJalaliDate, formatJalaliDateTime, toPersianDigits } from '../utils/jalali'
import {
  changeTeacherPassword,
  createAssignment,
  deleteAssignment,
  deleteClassRoster,
  deleteSubmissionPermanently,
  generateTeacherRecoveryCode,
  getQuickFeedbackChips,
  recoverTeacherPassword,
  saveQuickFeedbackChips,
  saveTexts,
  setupTeacherPassword,
  updateAssignment,
  updateSubmission,
  uploadReferenceImage,
  upsertClassRoster,
  verifyTeacherLogin,
} from '../store'
import { AnnotatedArtwork } from './AnnotatedArtwork'
import { ArtBadgePill, DeadlineBadge, StatusBadge } from './GalleryFrame'

const PRESET_PALETTE_COLORS = [
  '#F97316',
  '#EF4444',
  '#EAB308',
  '#10B981',
  '#06B6D4',
  '#2563EB',
  '#7C3AED',
  '#EC4899',
  '#78350F',
  '#18181B',
]

export function TeacherPanel({
  authed,
  sessionToken,
  lastLoginAt,
  authStatus,
  migrationNeeded,
  assignments,
  submissions,
  rosters,
  texts,
  onTextsChange,
  onLoginSuccess,
  onImmediateLock,
  onRefresh,
}: {
  authed: boolean
  sessionToken: string
  lastLoginAt: string | null
  authStatus: TeacherAuthStatus
  migrationNeeded: boolean
  assignments: Assignment[]
  submissions: Submission[]
  rosters: ClassRoster[]
  texts: SiteTexts
  onTextsChange: (next: SiteTexts) => void
  onLoginSuccess: (info: { sessionToken: string; lastLoginAt: string | null }) => void
  onImmediateLock: () => void
  onRefresh: () => Promise<void>
}) {
  // ---- Login / Lockout / Recovery state ----
  const [pw, setPw] = useState('')
  const [pwConfirm, setPwConfirm] = useState('')
  const [authLoading, setAuthLoading] = useState(false)
  const [authError, setAuthError] = useState('')
  const [lockedUntil, setLockedUntil] = useState<string | null>(authStatus.locked_until)
  const [attemptsRemaining, setAttemptsRemaining] = useState<number>(authStatus.attempts_remaining)
  const [lockSecondsLeft, setLockSecondsLeft] = useState(0)

  const [recoveryMode, setRecoveryMode] = useState(false)
  const [recoveryInput, setRecoveryInput] = useState('')
  const [recoveryNewPw, setRecoveryNewPw] = useState('')
  const [recoveryNewPw2, setRecoveryNewPw2] = useState('')

  // Shown once after setup, password recovery, or manual rotation
  const [revealedRecoveryCode, setRevealedRecoveryCode] = useState<string | null>(null)
  const [pendingSessionAfterReveal, setPendingSessionAfterReveal] = useState<{
    sessionToken: string
    lastLoginAt: string | null
  } | null>(null)
  const [copiedCode, setCopiedCode] = useState(false)

  // Security Modals inside Panel
  const [pwModalOpen, setPwModalOpen] = useState(false)
  const [curPwModal, setCurPwModal] = useState('')
  const [newPwModal, setNewPwModal] = useState('')
  const [newPwModal2, setNewPwModal2] = useState('')
  const [pwModalMsg, setPwModalMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const [recModalOpen, setRecModalOpen] = useState(false)
  const [recModalPw, setRecModalPw] = useState('')
  const [recModalResult, setRecModalResult] = useState<string | null>(null)
  const [recModalErr, setRecModalErr] = useState('')

  // ---- Workspace Tabs & Messaging ----
  const [teacherTab, setTeacherTab] = useState<'subs' | 'assign' | 'rosters' | 'texts'>('subs')
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text })
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
    }, 3500)
  }

  // ---- Submissions Filter & Review Queue ----
  const [fGrade, setFGrade] = useState('all')
  const [fClass, setFClass] = useState('all')
  const [fAssign, setFAssign] = useState('all')
  const [fStatus, setFStatus] = useState('all')
  const [search, setSearch] = useState('')

  const [selected, setSelected] = useState<Submission | null>(null)
  const [score, setScore] = useState('')
  const [feedback, setFeedback] = useState('')
  const [artBadges, setArtBadges] = useState<string[]>([])
  const [savingGrade, setSavingGrade] = useState(false)
  const [justSavedBtn, setJustSavedBtn] = useState<'save' | 'saveNext' | null>(null)
  const [gradeBanner, setGradeBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const savedBtnTimerRef = useRef<number | null>(null)
  const gradeBannerTimerRef = useRef<number | null>(null)

  const showGradeBanner = (type: 'ok' | 'err', text: string) => {
    setGradeBanner({ type, text })
    if (gradeBannerTimerRef.current) window.clearTimeout(gradeBannerTimerRef.current)
    gradeBannerTimerRef.current = window.setTimeout(() => {
      setGradeBanner(null)
    }, type === 'ok' ? 3000 : 4500)
  }

  const triggerSavedBtn = (which: 'save' | 'saveNext') => {
    setJustSavedBtn(which)
    if (savedBtnTimerRef.current) window.clearTimeout(savedBtnTimerRef.current)
    savedBtnTimerRef.current = window.setTimeout(() => {
      setJustSavedBtn(null)
    }, 2000)
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
      if (savedBtnTimerRef.current) window.clearTimeout(savedBtnTimerRef.current)
      if (gradeBannerTimerRef.current) window.clearTimeout(gradeBannerTimerRef.current)
    }
  }, [])

  // Sequential Review Queue
  const [queueIds, setQueueIds] = useState<string[]>([])
  const [queueIndex, setQueueIndex] = useState(0)

  // Customizable Quick Feedback Chips (localStorage)
  const [quickChips, setQuickChips] = useState<string[]>(() => getQuickFeedbackChips())
  const [newChipText, setNewChipText] = useState('')
  const [editingChips, setEditingChips] = useState(false)

  // ---- Assignments Create / Edit ----
  const [editingAssignId, setEditingAssignId] = useState<string | null>(null)
  const [editingAssignPrevRefUrl, setEditingAssignPrevRefUrl] = useState('')
  const [aTitle, setATitle] = useState('')
  const [aDesc, setADesc] = useState('')
  const [aTips, setATips] = useState('')
  const [aGrade, setAGrade] = useState(7)
  const [aDeadline, setADeadline] = useState('')
  const [aRefImgUrl, setARefImgUrl] = useState('')
  const [aPalette, setAPalette] = useState<string[]>([])
  const [customHex, setCustomHex] = useState('#F97316')
  const [uploadingRef, setUploadingRef] = useState(false)
  const [savingAssign, setSavingAssign] = useState(false)
  const refImgInputRef = useRef<HTMLInputElement>(null)

  // ---- Rosters Management ----
  const [rosterGrade, setRosterGrade] = useState(7)
  const [newClassName, setNewClassName] = useState('')
  const [selectedRosterKey, setSelectedRosterKey] = useState('')
  const [newStudentName, setNewStudentName] = useState('')
  const [bulkStudentsText, setBulkStudentsText] = useState('')
  const [savingRoster, setSavingRoster] = useState(false)

  // ---- Texts Saving ----
  const [savingTexts, setSavingTexts] = useState(false)

  // Sync authStatus changes from parent
  useEffect(() => {
    setLockedUntil(authStatus.locked_until)
    setAttemptsRemaining(authStatus.attempts_remaining)
  }, [authStatus])

  // Live 10-minute lockout countdown
  useEffect(() => {
    if (!lockedUntil) {
      setLockSecondsLeft(0)
      return
    }
    const tick = () => {
      const diff = Math.ceil((new Date(lockedUntil).getTime() - Date.now()) / 1000)
      if (diff <= 0) {
        setLockSecondsLeft(0)
        setLockedUntil(null)
        setAttemptsRemaining(4)
      } else {
        setLockSecondsLeft(diff)
      }
    }
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [lockedUntil])

  const activeSubs = useMemo(() => submissions.filter((s) => !s.archived), [submissions])

  const allAvailableClasses = useMemo(() => {
    const set = new Set<string>(['الف', 'ب', 'ج'])
    rosters.forEach((r) => set.add(r.class_name))
    activeSubs.forEach((s) => set.add(s.class_name))
    return Array.from(set)
  }, [rosters, activeSubs])

  const archivedSubs = useMemo(() => submissions.filter((s) => s.archived), [submissions])

  const filtered = useMemo(() => {
    const pool = fStatus === 'archived' ? archivedSubs : activeSubs
    return pool
      .filter((s) => fGrade === 'all' || s.grade === Number(fGrade))
      .filter((s) => fClass === 'all' || s.class_name === fClass)
      .filter((s) => fAssign === 'all' || s.assignment_id === fAssign)
      .filter((s) =>
        fStatus === 'all' || fStatus === 'archived'
          ? true
          : fStatus === 'بررسی نشده'
            ? isUngradedStatus(s.status)
            : s.status === fStatus
      )
      .filter(
        (s) =>
          !search.trim() ||
          s.student_name.includes(search.trim()) ||
          s.tracking_code.includes(search.trim().toUpperCase())
      )
  }, [activeSubs, archivedSubs, fGrade, fClass, fAssign, fStatus, search])

  const stats = useMemo(
    () => ({
      total: activeSubs.length,
      unreviewed: activeSubs.filter((s) => isUngradedStatus(s.status)).length,
      graded: activeSubs.filter((s) => s.status === 'نمره داده شده').length,
      featured: activeSubs.filter((s) => s.featured).length,
    }),
    [activeSubs]
  )

  // Keep selected submission synced with refreshed submissions list
  useEffect(() => {
    if (!selected) return
    const fresh = submissions.find((s) => s.id === selected.id)
    if (fresh) setSelected(fresh)
  }, [submissions])

  const openSubmission = (s: Submission, keepFeedbackBanner = false) => {
    setSelected(s)
    setScore(s.score == null ? '' : String(s.score))
    setFeedback(s.feedback || '')
    setArtBadges(Array.isArray(s.art_badges) ? s.art_badges : [])
    if (!keepFeedbackBanner) {
      setGradeBanner(null)
      setJustSavedBtn(null)
    }
  }

  const startReviewQueue = () => {
    const ungradedInFilter = filtered.filter((s) => isUngradedStatus(s.status))
    const targetList = ungradedInFilter.length > 0 ? ungradedInFilter : filtered
    if (targetList.length === 0) {
      showToast('err', 'اثری با فیلتر فعلی برای بررسی وجود ندارد.')
      return
    }
    const ids = targetList.map((s) => s.id)
    setQueueIds(ids)
    setQueueIndex(0)
    openSubmission(targetList[0])
    showToast(
      'ok',
      `صف بررسی شروع شد (${toPersianDigits(ids.length)} اثر${ungradedInFilter.length > 0 ? ' بررسی‌نشده' : ''}).`
    )
  }

  const saveCurrentGrade = async (advanceNext = false) => {
    if (!selected) return
    const savedStudentName = selected.student_name
    setSavingGrade(true)
    try {
      const parsedScore = score === '' ? null : Number(score)
      if (parsedScore !== null && (Number.isNaN(parsedScore) || parsedScore < 0 || parsedScore > 20)) {
        const msg = 'نمره باید عددی بین ۰ تا ۲۰ باشد.'
        showGradeBanner('err', msg)
        showToast('err', msg)
        setSavingGrade(false)
        return
      }
      const nextStatus = parsedScore !== null ? 'نمره داده شده' : 'بررسی شده'
      const patch: Partial<Submission> = {
        score: parsedScore,
        feedback,
        art_badges: artBadges,
        status: nextStatus,
      }
      await updateSubmission(selected.id, patch)
      await onRefresh()

      triggerSavedBtn(advanceNext ? 'saveNext' : 'save')
      const toastMsg = `نمره و بازخورد ${savedStudentName} با موفقیت ثبت شد ✓`
      const inlineMsg = '✓ تغییرات در دیتابیس ذخیره شد'

      if (advanceNext && queueIds.length > 0) {
        const nextIdx = queueIndex + 1
        if (nextIdx < queueIds.length) {
          const nextSub = submissions.find((s) => s.id === queueIds[nextIdx])
          setQueueIndex(nextIdx)
          if (nextSub) {
            openSubmission(nextSub, true)
          }
          showGradeBanner('ok', inlineMsg)
          showToast('ok', toastMsg)
        } else {
          setQueueIds([])
          setSelected({ ...selected, ...patch })
          showGradeBanner('ok', inlineMsg)
          showToast('ok', `${toastMsg} (تمام آثار صف بررسی شدند)`)
        }
      } else {
        setSelected({ ...selected, ...patch })
        showGradeBanner('ok', inlineMsg)
        showToast('ok', toastMsg)
      }
    } catch {
      const errMsg = 'خطا در ثبت نمره؛ لطفاً اتصال اینترنت را بررسی کنید'
      showGradeBanner('err', errMsg)
      showToast('err', errMsg)
    } finally {
      setSavingGrade(false)
    }
  }

  // ---- Auth Handlers ----
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    if (lockSecondsLeft > 0) return
    setAuthError('')
    setAuthLoading(true)
    try {
      const res = await verifyTeacherLogin(pw)
      if (res.success) {
        setPw('')
        setLockedUntil(null)
        setAttemptsRemaining(4)
        onLoginSuccess({
          sessionToken: res.session_token || '',
          lastLoginAt: res.last_login_at,
        })
      } else {
        setLockedUntil(res.locked_until)
        setAttemptsRemaining(res.attempts_remaining)
        if (res.locked_until && new Date(res.locked_until).getTime() > Date.now()) {
          setAuthError('به دلیل ۴ تلاش ناموفق، ورود به پنل به مدت ۱۰ دقیقه قفل شد.')
        } else {
          setAuthError(
            `رمز عبور اشتباه است. (${toPersianDigits(res.attempts_remaining)} تلاش دیگر تا قفل ۱۰ دقیقه‌ای باقی مانده)`
          )
        }
      }
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'خطا در بررسی رمز ورود')
    } finally {
      setAuthLoading(false)
    }
  }

  const handleFirstSetup = async (e: React.FormEvent) => {
    e.preventDefault()
    setAuthError('')
    if (pw.length < 4) return setAuthError('رمز عبور باید حداقل ۴ کاراکتر باشد.')
    if (pw !== pwConfirm) return setAuthError('تکرار رمز عبور مطابقت ندارد.')
    setAuthLoading(true)
    try {
      const res = await setupTeacherPassword(pw)
      if (!res.success) {
        setAuthError('تنظیم اولیه رمز انجام نشد؛ ممکن است رمز قبلاً ثبت شده باشد.')
      } else if (res.recovery_code) {
        setRevealedRecoveryCode(res.recovery_code)
        setPendingSessionAfterReveal({
          sessionToken: res.session_token || '',
          lastLoginAt: res.last_login_at ?? null,
        })
        setPw('')
        setPwConfirm('')
        await onRefresh()
      } else {
        onLoginSuccess({
          sessionToken: res.session_token || '',
          lastLoginAt: res.last_login_at ?? null,
        })
      }
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'خطا در تنظیم رمز عبور')
    } finally {
      setAuthLoading(false)
    }
  }

  const handleRecoverPassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (lockSecondsLeft > 0) return
    setAuthError('')
    if (!recoveryInput.trim()) return setAuthError('کد بازیابی ۸ کاراکتری را وارد کنید.')
    if (recoveryNewPw.length < 4) return setAuthError('رمز عبور جدید باید حداقل ۴ کاراکتر باشد.')
    if (recoveryNewPw !== recoveryNewPw2) return setAuthError('تکرار رمز جدید مطابقت ندارد.')

    setAuthLoading(true)
    try {
      const res = await recoverTeacherPassword(recoveryInput.trim(), recoveryNewPw)
      if (!res.success) {
        if (res.locked_until) setLockedUntil(res.locked_until)
        if (typeof res.attempts_remaining === 'number') setAttemptsRemaining(res.attempts_remaining)
        if (res.error === 'no_recovery_code') {
          setAuthError('هنوز کد بازیابی اضطراری برای این حساب تنظیم نشده است.')
        } else if (res.error === 'locked') {
          setAuthError('به دلیل تلاش‌های ناموفق، سیستم به مدت ۱۰ دقیقه قفل است.')
        } else {
          setAuthError(
            `کد بازیابی نامعتبر است.${typeof res.attempts_remaining === 'number' ? ` (${toPersianDigits(res.attempts_remaining)} تلاش باقی‌مانده)` : ''}`
          )
        }
      } else {
        setRecoveryMode(false)
        setRecoveryInput('')
        setRecoveryNewPw('')
        setRecoveryNewPw2('')
        if (res.recovery_code) {
          setRevealedRecoveryCode(res.recovery_code)
          setPendingSessionAfterReveal({
            sessionToken: res.session_token || '',
            lastLoginAt: res.last_login_at ?? null,
          })
        } else {
          onLoginSuccess({
            sessionToken: res.session_token || '',
            lastLoginAt: res.last_login_at ?? null,
          })
        }
      }
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'بازیابی رمز ناموفق بود.')
    } finally {
      setAuthLoading(false)
    }
  }

  // ---- Recovery Code Confirmation View (shown once on first setup / recovery) ----
  if (!authed && revealedRecoveryCode && pendingSessionAfterReveal) {
    return (
      <div className="max-w-lg mx-auto studio-card p-6 sm:p-8 space-y-5">
        <div className="w-14 h-14 rounded-2xl bg-[var(--emerald-soft)] text-[var(--emerald)] grid place-items-center mx-auto">
          <ShieldCheck className="w-8 h-8" />
        </div>
        <div className="text-center space-y-1.5">
          <h2 className="text-xl font-black m-0">کد بازیابی اضطراری شما آماده است</h2>
          <p className="text-xs sm:text-sm text-[var(--muted)] leading-relaxed">
            این کد ۸ کاراکتری فقط همین یک‌بار نمایش داده می‌شود. آن را در جای امنی یادداشت یا کپی کنید تا در صورت فراموشی رمز، دسترسی پنل را بازیابی کنید.
          </p>
        </div>

        <div className="rounded-2xl border-2 border-dashed border-[var(--violet)] bg-[var(--violet-soft)] p-5 text-center space-y-2">
          <div dir="ltr" className="text-3xl font-black tracking-[0.2em] tabular-nums select-all">
            {revealedRecoveryCode}
          </div>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(revealedRecoveryCode)
              setCopiedCode(true)
              setTimeout(() => setCopiedCode(false), 1800)
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-bold"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-[var(--emerald)]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedCode ? 'کپی شد!' : 'کپی کد بازیابی'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            const pending = pendingSessionAfterReveal
            setRevealedRecoveryCode(null)
            setPendingSessionAfterReveal(null)
            onLoginSuccess(pending)
          }}
          className="w-full py-3 rounded-2xl bg-[var(--coral)] text-white font-extrabold text-sm hover:opacity-90 transition inline-flex items-center justify-center gap-2"
        >
          <span>یادداشت کردم — ورود به پنل دبیر</span>
          <ArrowLeft className="w-4 h-4" />
        </button>
      </div>
    )
  }

  // ---- Unauthenticated Login / Setup / Recovery Screen ----
  if (!authed) {
    return (
      <div className="max-w-md mx-auto space-y-4">
        {migrationNeeded && (
          <div className="rounded-2xl p-4 bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs leading-relaxed flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <b>نیاز به اجرای فایل مهاجرت پایگاه داده:</b> برای فعال‌شدن قفل ضدنفوذ، کلاس‌ها و فیلدهای جدید، محتوای فایل{' '}
              <code dir="ltr" className="font-bold">supabase/upgrade_v2.sql</code> را در SQL Editor پروژه Supabase اجرا کنید.
            </div>
          </div>
        )}

        <div className="studio-card p-6 sm:p-8 space-y-5">
          <div className="flex flex-col items-center text-center space-y-3 pb-1">
            <div className="w-14 h-14 rounded-2xl bg-[var(--coral-soft)] text-[var(--coral)] grid place-items-center shadow-sm">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-black m-0 leading-snug">پنل امن دبیر</h2>
              <p className="text-xs text-[var(--muted)] m-0 leading-relaxed max-w-xs mx-auto">
                محافظت‌شده با احراز هویت سمت سرور و محدودیت ۴ تلاش ناموفق
              </p>
            </div>
          </div>

          {/* Lockout Countdown Banner */}
          {lockSecondsLeft > 0 && (
            <div className="rounded-2xl p-4 bg-red-500/15 border border-red-500/30 text-center space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-red-600 dark:text-red-300">
                <ShieldAlert className="w-4 h-4" />
                <span>قفل امنیتی موقت فعال است</span>
              </div>
              <div className="text-3xl font-black tabular-nums text-red-600 dark:text-red-300">
                {formatCountdownMMSS(lockSecondsLeft)}
              </div>
              <p className="text-[11px] text-[var(--muted)] m-0">
                تا پایان شمارش معکوس امکان تلاش مجدد وجود ندارد.
              </p>
            </div>
          )}

          {authError && (
            <div className="rounded-2xl p-3.5 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 text-xs font-bold leading-relaxed">
              {authError}
            </div>
          )}

          {!authStatus.has_password ? (
            <form onSubmit={handleFirstSetup} className="space-y-4">
              <p className="text-xs text-[var(--muted)] leading-relaxed m-0">
                برای اولین ورود، یک رمز عبور قوی برای پنل دبیر تعیین کنید. هش امن رمز در سرور ذخیره می‌شود و یک کد بازیابی اضطراری برایتان ساخته خواهد شد.
              </p>
              <div className="space-y-1.5">
                <label className="text-xs font-bold block">رمز عبور جدید</label>
                <input
                  type="password"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm"
                  placeholder="حداقل ۴ کاراکتر"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold block">تکرار رمز عبور</label>
                <input
                  type="password"
                  value={pwConfirm}
                  onChange={(e) => setPwConfirm(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 rounded-2xl bg-[var(--coral)] text-white font-extrabold text-sm hover:opacity-90 disabled:opacity-60 transition"
              >
                {authLoading ? 'در حال ثبت…' : 'تنظیم رمز و ورود به پنل'}
              </button>
            </form>
          ) : recoveryMode ? (
            <form onSubmit={handleRecoverPassword} className="space-y-4">
              <p className="text-xs text-[var(--muted)] leading-relaxed m-0">
                کد بازیابی ۸ کاراکتری خودتان را وارد کنید تا رمز عبور جدید تنظیم شود و کد بازیابی جدید صادر گردد.
              </p>
              <div className="space-y-1.5">
                <label className="text-xs font-bold block">کد بازیابی اضطراری (۸ کاراکتر)</label>
                <input
                  dir={recoveryInput ? 'ltr' : 'rtl'}
                  value={recoveryInput}
                  onChange={(e) => setRecoveryInput(e.target.value.toUpperCase())}
                  placeholder={'کد بازیابی ۸ کاراکتری (مثلاً: \u2066A7K9M2PQ\u2069)'}
                  className={`w-full px-4 py-2.5 text-sm tabular-nums ${
                    recoveryInput
                      ? 'font-extrabold tracking-widest uppercase text-center'
                      : 'font-medium tracking-normal text-right'
                  }`}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold block">رمز عبور جدید</label>
                <input
                  type="password"
                  value={recoveryNewPw}
                  onChange={(e) => setRecoveryNewPw(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold block">تکرار رمز عبور جدید</label>
                <input
                  type="password"
                  value={recoveryNewPw2}
                  onChange={(e) => setRecoveryNewPw2(e.target.value)}
                  className="w-full px-4 py-2.5 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={authLoading || lockSecondsLeft > 0}
                  className="flex-1 py-3 rounded-2xl bg-[var(--violet)] text-white font-extrabold text-sm hover:opacity-90 disabled:opacity-50 transition"
                >
                  {authLoading ? 'در حال بررسی…' : 'بازیابی و ورود'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode(false)
                    setAuthError('')
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl border border-[var(--border-strong)] text-xs font-bold"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>بازگشت</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold block">رمز ورود دبیر</label>
                <input
                  type="password"
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  disabled={lockSecondsLeft > 0}
                  placeholder="رمز پنل را وارد کنید"
                  className="w-full px-4 py-3 text-sm"
                />
              </div>

              {attemptsRemaining < 4 && lockSecondsLeft === 0 && (
                <p className="text-xs text-amber-600 dark:text-amber-300 font-bold m-0 tabular-nums">
                  هشدار امنیتی: {toPersianDigits(attemptsRemaining)} تلاش باقی‌مانده قبل از قفل ۱۰ دقیقه‌ای.
                </p>
              )}

              <button
                type="submit"
                disabled={authLoading || lockSecondsLeft > 0}
                className="w-full py-3 rounded-2xl bg-[var(--coral)] text-white font-extrabold text-sm hover:opacity-90 disabled:opacity-50 transition flex items-center justify-center gap-2"
              >
                {authLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                <span>ورود به پنل دبیر</span>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--border)] text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode(true)
                    setAuthError('')
                  }}
                  className="font-bold text-[var(--cobalt)] hover:underline"
                >
                  فراموشی رمز؟ بازیابی با کد اضطراری
                </button>
                {authStatus.last_login_at && (
                  <span className="text-[11px] text-[var(--muted)] tabular-nums">
                    آخرین ورود: {formatJalaliDateTime(authStatus.last_login_at)}
                  </span>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    )
  }

  // ---- Assignment Helpers ----
  const resetAssignmentForm = () => {
    setEditingAssignId(null)
    setEditingAssignPrevRefUrl('')
    setATitle('')
    setADesc('')
    setATips('')
    setAGrade(7)
    setADeadline('')
    setARefImgUrl('')
    setAPalette([])
  }

  const startEditAssignment = (a: Assignment) => {
    setEditingAssignId(a.id)
    setEditingAssignPrevRefUrl(a.reference_image_url || '')
    setATitle(a.title)
    setADesc(a.description || '')
    setATips(a.teacher_tips || '')
    setAGrade(a.grade)
    setADeadline(a.deadline || '')
    setARefImgUrl(a.reference_image_url || '')
    setAPalette(Array.isArray(a.color_palette) ? a.color_palette : [])
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleUploadRefImg = async (file: File | undefined) => {
    if (!file) return
    setUploadingRef(true)
    try {
      const url = await uploadReferenceImage(file)
      setARefImgUrl(url)
      showToast('ok', 'تصویر نمونه کار آپلود شد.')
    } catch (e: unknown) {
      showToast('err', e instanceof Error ? e.message : 'آپلود تصویر ناموفق بود.')
    } finally {
      setUploadingRef(false)
    }
  }

  const handleSaveAssignment = async () => {
    if (!aTitle.trim()) return showToast('err', 'عنوان تکلیف را وارد کنید.')
    setSavingAssign(true)
    try {
      if (editingAssignId) {
        await updateAssignment(
          editingAssignId,
          {
            title: aTitle.trim(),
            description: aDesc.trim(),
            teacher_tips: aTips.trim(),
            grade: aGrade,
            deadline: aDeadline || null,
            reference_image_url: aRefImgUrl,
            color_palette: aPalette,
          },
          editingAssignPrevRefUrl
        )
        showToast('ok', 'تکلیف با موفقیت ویرایش شد.')
      } else {
        await createAssignment({
          title: aTitle.trim(),
          description: aDesc.trim(),
          teacher_tips: aTips.trim(),
          grade: aGrade,
          deadline: aDeadline,
          reference_image_url: aRefImgUrl,
          color_palette: aPalette,
        })
        showToast('ok', 'تکلیف جدید ساخته شد.')
      }
      resetAssignmentForm()
      await onRefresh()
    } catch (e: unknown) {
      showToast('err', e instanceof Error ? e.message : 'ذخیره تکلیف ناموفق بود.')
    } finally {
      setSavingAssign(false)
    }
  }

  // ---- Roster Helpers ----
  const rostersForGrade = rosters.filter((r) => r.grade === rosterGrade)
  const activeRoster =
    rostersForGrade.find((r) => r.id === selectedRosterKey) || rostersForGrade[0] || null

  const handleAddClass = async () => {
    const clean = newClassName.trim()
    if (!clean) return showToast('err', 'نام کلاس را وارد کنید.')
    setSavingRoster(true)
    try {
      const created = await upsertClassRoster(rosterGrade, clean, [])
      setNewClassName('')
      setSelectedRosterKey(created.id)
      await onRefresh()
      showToast('ok', `کلاس ${clean} برای پایه ${gradeLabel(rosterGrade)} اضافه شد.`)
    } catch (e: unknown) {
      showToast('err', e instanceof Error ? e.message : 'افزودن کلاس ناموفق بود')
    } finally {
      setSavingRoster(false)
    }
  }

  const handleAddStudentToRoster = async () => {
    if (!activeRoster || !newStudentName.trim()) return
    setSavingRoster(true)
    try {
      await upsertClassRoster(activeRoster.grade, activeRoster.class_name, [
        ...activeRoster.students,
        newStudentName.trim(),
      ])
      setNewStudentName('')
      await onRefresh()
    } catch (e: unknown) {
      showToast('err', e instanceof Error ? e.message : 'خطا در افزودن نام هنرجو')
    } finally {
      setSavingRoster(false)
    }
  }

  const handleBulkAddStudents = async () => {
    if (!activeRoster || !bulkStudentsText.trim()) return
    const lines = bulkStudentsText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (lines.length === 0) return
    setSavingRoster(true)
    try {
      await upsertClassRoster(activeRoster.grade, activeRoster.class_name, [
        ...activeRoster.students,
        ...lines,
      ])
      setBulkStudentsText('')
      await onRefresh()
      showToast('ok', `${toPersianDigits(lines.length)} هنرجو به لیست اضافه شدند.`)
    } catch (e: unknown) {
      showToast('err', e instanceof Error ? e.message : 'خطا در ثبت گروهی هنرجویان')
    } finally {
      setSavingRoster(false)
    }
  }

  const handleRemoveStudent = async (nameToRemove: string) => {
    if (!activeRoster) return
    setSavingRoster(true)
    try {
      await upsertClassRoster(
        activeRoster.grade,
        activeRoster.class_name,
        activeRoster.students.filter((st) => st !== nameToRemove)
      )
      await onRefresh()
    } catch (e: unknown) {
      showToast('err', e instanceof Error ? e.message : 'حذف ناموفق بود')
    } finally {
      setSavingRoster(false)
    }
  }

  // ---- Main Authenticated Teacher Workspace ----
  return (
    <div className="space-y-5">
      {migrationNeeded && (
        <div className="rounded-2xl p-4 bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs leading-relaxed flex items-start gap-2.5">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            برای فعال شدن کامل امکانات نسخه جدید (تغییر رمز، کد بازیابی اضطراری و مدیریت کلاس‌ها)، فایل{' '}
            <code dir="ltr" className="font-bold">supabase/upgrade_v2.sql</code> را در داشبورد Supabase اجرا کنید.
          </div>
        </div>
      )}

      {/* Security Audit Bar + Header Controls */}
      <div className="studio-card p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--emerald-soft)] text-[var(--emerald)] text-xs font-extrabold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>پنل دبیر فعال</span>
            </span>
            <span className="text-xs text-[var(--muted)] tabular-nums">
              آخرین ورود موفق: <b className="text-[var(--text)]">{formatJalaliDateTime(lastLoginAt)}</b>
            </span>
          </div>
          <p className="text-[11px] text-[var(--muted)] m-0">
            قفل خودکار پس از ۳۰ دقیقه عدم فعالیت برای امنیت بیشتر
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPwModalMsg(null)
              setCurPwModal('')
              setNewPwModal('')
              setNewPwModal2('')
              setPwModalOpen(true)
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--surface-soft)] border border-[var(--border-strong)] text-xs font-bold hover:border-[var(--cobalt)] transition"
          >
            <KeyRound className="w-3.5 h-3.5 text-[var(--cobalt)]" />
            <span>تغییر رمز عبور</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRecModalErr('')
              setRecModalPw('')
              setRecModalResult(null)
              setRecModalOpen(true)
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--surface-soft)] border border-[var(--border-strong)] text-xs font-bold hover:border-[var(--violet)] transition"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[var(--violet)]" />
            <span>کد بازیابی اضطراری</span>
          </button>

          <button
            type="button"
            onClick={onImmediateLock}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-extrabold hover:bg-red-700 shadow-sm transition"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>قفل فوری پنل</span>
          </button>
        </div>
      </div>

      {/* Viewport-Fixed Floating Toast Portal (always pinned over visible viewport) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-[100] w-[min(92vw,540px)] pointer-events-none">
            <AnimatePresence>
              {toast && (
                <motion.div
                  initial={{ opacity: 0, y: 20, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 20, scale: 0.96 }}
                  transition={{ duration: 0.16 }}
                  role="status"
                  aria-live="polite"
                  className={`pointer-events-auto rounded-2xl px-5 py-3.5 text-xs sm:text-sm font-extrabold flex items-center justify-between gap-3 border shadow-2xl ${
                    toast.type === 'ok'
                      ? 'bg-emerald-600 text-white border-emerald-400/50 shadow-emerald-950/35'
                      : 'bg-red-600 text-white border-red-400/50 shadow-red-950/35'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {toast.type === 'ok' ? (
                      <CheckCircle2 className="w-5 h-5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-5 h-5 shrink-0" />
                    )}
                    <span>{toast.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setToast(null)}
                    className="p-1 rounded-lg hover:bg-white/15 transition shrink-0"
                    aria-label="بستن اعلان"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>,
          document.body
        )}

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'کل آثار فعال', value: stats.total, color: 'text-[var(--text)]', bg: 'bg-[var(--surface)]' },
          { label: 'در انتظار بررسی', value: stats.unreviewed, color: 'text-[var(--coral)]', bg: 'bg-[var(--coral-soft)]' },
          { label: 'نمره‌داده‌شده', value: stats.graded, color: 'text-[var(--emerald)]', bg: 'bg-[var(--emerald-soft)]' },
          { label: 'آثار منتخب دیوار', value: stats.featured, color: 'text-[var(--violet)]', bg: 'bg-[var(--violet-soft)]' },
        ].map((st) => (
          <div key={st.label} className={`rounded-2xl p-4 border border-[var(--border)] shadow-sm ${st.bg}`}>
            <span className="text-xs font-bold text-[var(--muted)] block">{st.label}</span>
            <b className={`text-2xl sm:text-3xl font-black tabular-nums mt-1 block ${st.color}`}>
              {toPersianDigits(st.value)}
            </b>
          </div>
        ))}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'subs' as const, label: 'بررسی و نمره‌دهی', icon: ListChecks },
          { id: 'assign' as const, label: 'مدیریت تکالیف', icon: BookOpen },
          { id: 'rosters' as const, label: 'کلاس‌ها و هنرجویان', icon: Users },
          { id: 'texts' as const, label: 'متن‌های سایت', icon: Layers },
        ].map((tabItem) => {
          const Icon = tabItem.icon
          const active = teacherTab === tabItem.id
          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setTeacherTab(tabItem.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold border transition ${
                active
                  ? 'bg-[var(--text)] text-[var(--bg)] border-transparent shadow-sm'
                  : 'bg-[var(--surface)] border-[var(--border-strong)] hover:border-[var(--coral)]/50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tabItem.label}</span>
            </button>
          )
        })}
      </div>

      {/* TAB 1: Submissions & High-Speed Grading */}
      {teacherTab === 'subs' && (
        <div className="space-y-4">
          {/* Filter & Action Toolbar */}
          <div className="studio-card p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <select value={fGrade} onChange={(e) => setFGrade(e.target.value)} className="px-3 py-2 text-xs font-bold">
                <option value="all">همه پایه‌ها</option>
                <option value="7">پایه هفتم</option>
                <option value="8">پایه هشتم</option>
                <option value="9">پایه نهم</option>
              </select>

              <select value={fClass} onChange={(e) => setFClass(e.target.value)} className="px-3 py-2 text-xs font-bold">
                <option value="all">همه کلاس‌ها</option>
                {allAvailableClasses.map((c) => (
                  <option key={c} value={c}>
                    کلاس {c}
                  </option>
                ))}
              </select>

              <select value={fAssign} onChange={(e) => setFAssign(e.target.value)} className="px-3 py-2 text-xs font-bold">
                <option value="all">همه تکالیف</option>
                {assignments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>

              <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className="px-3 py-2 text-xs font-bold">
                <option value="all">همه وضعیت‌های فعال</option>
                <option value="بررسی نشده">در انتظار بررسی</option>
                <option value="بررسی شده">بررسی شده</option>
                <option value="نمره داده شده">نمره داده شده</option>
                <option value="archived">آرشیوشده‌ها ({toPersianDigits(archivedSubs.length)})</option>
              </select>

              <div className="relative">
                <Search className="w-4 h-4 text-[var(--muted)] absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="نام یا کد پیگیری..."
                  className="w-full pr-9 pl-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={startReviewQueue}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--coral)] text-white text-xs font-extrabold hover:opacity-90 transition"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>نمره‌دهی پشت‌سرهم (شروع صف بررسی)</span>
                </button>

                <button
                  type="button"
                  onClick={() => exportSubmissionsCsv(filtered, 'art-class-grades')}
                  disabled={filtered.length === 0}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--emerald)] text-white text-xs font-extrabold hover:opacity-90 disabled:opacity-45 transition"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>خروجی اکسل (CSV)</span>
                </button>
              </div>

              <span className="text-xs text-[var(--muted)] tabular-nums">
                نمایش {toPersianDigits(filtered.length)} اثر
              </span>
            </div>
          </div>

          {/* Grading Workspace when an artwork is selected */}
          {selected && (
            <div className="studio-card p-5 sm:p-6 space-y-5 border-2 border-orange-500/40">
              {/* Sequential Queue Banner */}
              {queueIds.length > 0 && (
                <div className="rounded-2xl p-3 bg-[var(--coral-soft)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--coral)] tabular-nums">
                    <Sparkles className="w-4 h-4" />
                    <span>
                      حالت نمره‌دهی پشت‌سرهم — اثر {toPersianDigits(queueIndex + 1)} از {toPersianDigits(queueIds.length)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={queueIndex === 0}
                      onClick={() => {
                        const prevIdx = queueIndex - 1
                        const sub = submissions.find((s) => s.id === queueIds[prevIdx])
                        if (sub) {
                          setQueueIndex(prevIdx)
                          openSubmission(sub)
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-bold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                      <span>قبلی</span>
                    </button>
                    <button
                      type="button"
                      disabled={queueIndex >= queueIds.length - 1}
                      onClick={() => {
                        const nextIdx = queueIndex + 1
                        const sub = submissions.find((s) => s.id === queueIds[nextIdx])
                        if (sub) {
                          setQueueIndex(nextIdx)
                          openSubmission(sub)
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-bold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <span>بعدی</span>
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setQueueIds([])}
                      className="px-2.5 py-1 rounded-lg text-xs text-[var(--muted)] hover:text-[var(--text)]"
                    >
                      پایان صف
                    </button>
                  </div>
                </div>
              )}

              {/* Selected Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-lg font-black m-0">{selected.student_name}</h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--surface-soft)] text-xs font-bold">
                      پایه {gradeLabel(selected.grade)}، کلاس {selected.class_name}
                    </span>
                    <StatusBadge status={selected.status} />
                  </div>
                  <p className="text-xs text-[var(--muted)] mt-1 tabular-nums">
                    {selected.assignment_title} • کد:{' '}
                    <span dir="ltr" className="font-bold">
                      {selected.tracking_code}
                    </span>{' '}
                    • {formatJalaliDateTime(selected.created_at)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {selected.file_url && (
                    <a
                      href={selected.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border-strong)] text-xs font-bold hover:border-[var(--cobalt)]"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>فایل اصلی</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(null)
                      setQueueIds([])
                    }}
                    className="p-2 rounded-xl border border-[var(--border-strong)] hover:bg-[var(--surface-soft)]"
                    title="بستن پنل بررسی"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Private Student Note */}
              <div className="rounded-2xl p-3.5 studio-surface-soft text-xs sm:text-sm">
                <span className="font-extrabold text-[var(--cobalt)]">توضیح خصوصی هنرجو (فقط دبیر): </span>
                <span>{selected.description || 'توضیحی ثبت نشده است.'}</span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left/Top: Inspection Canvas + Pins */}
                <div className="lg:col-span-7">
                  <AnnotatedArtwork
                    sub={selected}
                    editable
                    useFrame={false}
                    onAdd={async (a) => {
                      const next = [...selected.annotations, a]
                      await updateSubmission(selected.id, { annotations: next })
                      setSelected({ ...selected, annotations: next })
                      await onRefresh()
                    }}
                    onRemove={async (pinId) => {
                      const next = selected.annotations.filter((x) => x.id !== pinId)
                      await updateSubmission(selected.id, { annotations: next })
                      setSelected({ ...selected, annotations: next })
                      await onRefresh()
                    }}
                  />
                </div>

                {/* Right/Bottom: Score, Art Badges, Quick Feedback Chips, Actions */}
                <div className="lg:col-span-5 space-y-4">
                  {/* Score */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold block">نمره (۰ تا ۲۰)</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={20}
                        step={0.5}
                        value={score}
                        onChange={(e) => setScore(e.target.value)}
                        placeholder="مثلاً ۱۹.۵"
                        className="flex-1 px-4 py-2.5 text-base font-black tabular-nums"
                      />
                      <div className="flex gap-1">
                        {[20, 19, 18, 17].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setScore(String(preset))}
                            className="px-2.5 py-2 rounded-xl bg-[var(--surface-soft)] border border-[var(--border-strong)] text-xs font-bold tabular-nums hover:border-[var(--emerald)]"
                          >
                            {toPersianDigits(preset)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* One-Click Art Badges */}
                  <div className="space-y-2">
                    <label className="text-xs font-extrabold flex items-center gap-1.5">
                      <Award className="w-4 h-4 text-[var(--violet)]" />
                      <span>اعطای نشان‌های هنری (یک کلیک)</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {ART_BADGES.map((badge) => {
                        const active = artBadges.includes(badge)
                        return (
                          <button
                            key={badge}
                            type="button"
                            onClick={() =>
                              setArtBadges((prev) =>
                                prev.includes(badge) ? prev.filter((x) => x !== badge) : [...prev, badge]
                              )
                            }
                            className={`rounded-full transition border-2 ${
                              active
                                ? 'border-[var(--violet)] scale-[1.03]'
                                : 'border-transparent opacity-60 hover:opacity-100'
                            }`}
                          >
                            <ArtBadgePill badge={badge} />
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  {/* Quick Feedback Chips */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-extrabold">عبارت‌های آماده بازخورد</label>
                      <button
                        type="button"
                        onClick={() => setEditingChips((v) => !v)}
                        className="text-[11px] font-bold text-[var(--cobalt)] hover:underline"
                      >
                        {editingChips ? 'پایان ویرایش' : 'مدیریت عبارت‌ها'}
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {quickChips.map((chip, cIdx) => (
                        <div key={`${chip}-${cIdx}`} className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setFeedback((prev) => (prev.trim() ? `${prev.trim()} ${chip}` : chip))
                            }
                            className="px-2.5 py-1 rounded-full bg-[var(--surface-soft)] border border-[var(--border-strong)] text-[11px] font-semibold hover:border-[var(--coral)] transition text-right"
                          >
                            + {chip}
                          </button>
                          {editingChips && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = quickChips.filter((_, i) => i !== cIdx)
                                setQuickChips(next)
                                saveQuickFeedbackChips(next)
                              }}
                              className="text-red-500 p-0.5"
                              title="حذف عبارت"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {editingChips && (
                      <div className="flex gap-1.5 pt-1">
                        <input
                          value={newChipText}
                          onChange={(e) => setNewChipText(e.target.value)}
                          placeholder="عبارت آماده جدید…"
                          className="flex-1 px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newChipText.trim()) return
                            const next = [...quickChips, newChipText.trim()]
                            setQuickChips(next)
                            saveQuickFeedbackChips(next)
                            setNewChipText('')
                          }}
                          className="px-3 py-1.5 rounded-xl bg-[var(--cobalt)] text-white text-xs font-bold"
                        >
                          افزودن
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Written Feedback */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-extrabold block">بازخورد متنی برای هنرجو</label>
                    <textarea
                      rows={3}
                      value={feedback}
                      onChange={(e) => setFeedback(e.target.value)}
                      placeholder="نظر خودتان را بنویسید یا از عبارت‌های آماده بالا انتخاب کنید..."
                      className="w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  {/* Primary Action Buttons */}
                  <div className="space-y-2.5 pt-2">
                    <div className="flex flex-wrap gap-2">
                      {queueIds.length > 0 && queueIndex < queueIds.length - 1 && (
                        <button
                          type="button"
                          disabled={savingGrade}
                          onClick={() => void saveCurrentGrade(true)}
                          className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-white text-xs sm:text-sm font-extrabold hover:opacity-95 disabled:opacity-60 transition-all ${
                            justSavedBtn === 'saveNext'
                              ? 'bg-emerald-600 ring-4 ring-emerald-500/30 shadow-lg shadow-emerald-500/25'
                              : 'bg-[var(--coral)]'
                          }`}
                        >
                          {savingGrade ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : justSavedBtn === 'saveNext' ? (
                            <CheckCircle2 className="w-4 h-4" />
                          ) : (
                            <Save className="w-4 h-4" />
                          )}
                          <span>
                            {justSavedBtn === 'saveNext' ? 'با موفقیت ثبت شد ✓' : 'ذخیره و اثر بعدی'}
                          </span>
                          {justSavedBtn !== 'saveNext' && !savingGrade && <ArrowLeft className="w-4 h-4" />}
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={savingGrade}
                        onClick={() => void saveCurrentGrade(false)}
                        className={`flex-1 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl text-white text-xs sm:text-sm font-extrabold hover:opacity-95 disabled:opacity-60 transition-all ${
                          justSavedBtn === 'save'
                            ? 'bg-emerald-600 ring-4 ring-emerald-500/30 shadow-lg shadow-emerald-500/25'
                            : 'bg-[var(--emerald)]'
                        }`}
                      >
                        {savingGrade ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                        <span>
                          {savingGrade
                            ? 'در حال ثبت…'
                            : justSavedBtn === 'save'
                              ? 'با موفقیت ثبت شد ✓'
                              : 'ذخیره نمره و بازخورد'}
                        </span>
                      </button>
                    </div>

                    {/* Inline Status Line Directly Below Save Buttons */}
                    <AnimatePresence>
                      {gradeBanner && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.18 }}
                          role="alert"
                          className={`rounded-xl px-3.5 py-2 text-xs font-extrabold flex items-center justify-between gap-2 border ${
                            gradeBanner.type === 'ok'
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
                              : 'bg-red-500/15 border-red-500/40 text-red-600 dark:text-red-300'
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            {gradeBanner.type === 'err' && <AlertTriangle className="w-4 h-4 shrink-0" />}
                            <span>{gradeBanner.text}</span>
                          </div>
                          <button type="button" aria-label="بستن" onClick={() => setGradeBanner(null)}>
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await updateSubmission(selected.id, {
                              status: 'بررسی شده',
                              art_badges: artBadges,
                              feedback,
                            })
                            await onRefresh()
                            const msg = `وضعیت اثر ${selected.student_name} به «بررسی شده» تغییر کرد ✓`
                            showGradeBanner('ok', msg)
                            showToast('ok', msg)
                          } catch {
                            const errMsg = 'خطا در ثبت نمره؛ لطفاً اتصال اینترنت را بررسی کنید'
                            showGradeBanner('err', errMsg)
                            showToast('err', errMsg)
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-bold hover:border-[var(--cobalt)]"
                      >
                        <Eye className="w-3.5 h-3.5 text-[var(--cobalt)]" />
                        <span>بررسی شده</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const nextVal = !selected.featured
                            await updateSubmission(selected.id, { featured: nextVal })
                            setSelected({ ...selected, featured: nextVal })
                            await onRefresh()
                            showToast('ok', nextVal ? 'به دیوار آثار منتخب اضافه شد ★' : 'از دیوار آثار برداشته شد.')
                          } catch {
                            const errMsg = 'خطا در ثبت تغییرات؛ لطفاً اتصال اینترنت را بررسی کنید'
                            showGradeBanner('err', errMsg)
                            showToast('err', errMsg)
                          }
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold transition ${
                          selected.featured
                            ? 'bg-amber-500 text-zinc-950 border-amber-500'
                            : 'border-[var(--border-strong)] hover:border-amber-500'
                        }`}
                      >
                        <Star className="w-3.5 h-3.5" />
                        <span>{selected.featured ? 'در دیوار منتخب ★' : 'افزودن به دیوار'}</span>
                      </button>

                      {selected.archived ? (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await updateSubmission(selected.id, { archived: false })
                              setSelected({ ...selected, archived: false })
                              await onRefresh()
                              showToast('ok', 'اثر از آرشیو بازگردانی شد.')
                            } catch {
                              showToast('err', 'خطا در بازگردانی اثر؛ لطفاً اتصال اینترنت را بررسی کنید')
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-bold hover:border-[var(--emerald)]"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-[var(--emerald)]" />
                          <span>بازگردانی از آرشیو</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            if (!confirm('این اثر موقتاً آرشیو شود؟ (فایل آن نگهداری می‌شود)')) return
                            try {
                              await updateSubmission(selected.id, { archived: true, featured: false })
                              setSelected(null)
                              setQueueIds((prev) => prev.filter((id) => id !== selected.id))
                              await onRefresh()
                              showToast('ok', 'اثر به آرشیو موقت منتقل شد.')
                            } catch {
                              showToast('err', 'خطا در آرشیو اثر؛ لطفاً اتصال اینترنت را بررسی کنید')
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-bold hover:border-amber-500"
                        >
                          <Archive className="w-3.5 h-3.5 text-amber-500" />
                          <span>آرشیو موقت</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={async () => {
                          if (
                            !confirm(
                              'آیا مطمئن هستید که این اثر و تصویر آن برای همیشه از پایگاه داده و فضای ذخیره‌سازی حذف شوند؟ این عمل قابل بازگشت نیست.'
                            )
                          ) {
                            return
                          }
                          try {
                            await deleteSubmissionPermanently(selected)
                            setSelected(null)
                            setQueueIds((prev) => prev.filter((id) => id !== selected.id))
                            await onRefresh()
                            showToast('ok', 'اثر و تصویر آن برای همیشه حذف شدند.')
                          } catch {
                            const errMsg = 'خطا در حذف دائمی اثر؛ لطفاً اتصال اینترنت را بررسی کنید'
                            showGradeBanner('err', errMsg)
                            showToast('err', errMsg)
                          }
                        }}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-red-500/35 text-red-600 dark:text-red-400 text-xs font-extrabold hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف دائمی</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Submissions Table / Cards */}
          {filtered.length === 0 ? (
            <div className="studio-card p-8 text-center text-sm text-[var(--muted)]">
              هیچ ارسالی با فیلترهای انتخاب‌شده پیدا نشد.
            </div>
          ) : (
            <div className="studio-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="bg-[var(--surface-soft)] text-xs text-[var(--muted)] border-b border-[var(--border)]">
                      <th className="p-3.5 font-extrabold">هنرجو و کد</th>
                      <th className="p-3.5 font-extrabold">تکلیف</th>
                      <th className="p-3.5 font-extrabold">وضعیت و نمره</th>
                      <th className="p-3.5 font-extrabold">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] text-xs sm:text-sm">
                    {filtered.map((s) => (
                      <tr
                        key={s.id}
                        className={`hover:bg-[var(--surface-soft)] transition ${
                          selected?.id === s.id ? 'bg-orange-500/10' : ''
                        }`}
                      >
                        <td className="p-3.5">
                          <div className="font-extrabold flex items-center gap-1.5">
                            <span>{s.student_name}</span>
                            {s.featured && (
                              <span title="اثر منتخب دیوار" className="text-amber-500">
                                ★
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--muted)] mt-0.5 tabular-nums">
                            پایه {gradeLabel(s.grade)}، کلاس {s.class_name} —{' '}
                            <span dir="ltr" className="font-bold">
                              {s.tracking_code}
                            </span>
                          </div>
                        </td>
                        <td className="p-3.5">
                          <div className="font-semibold">{s.assignment_title}</div>
                          <div className="text-[11px] text-[var(--muted)] mt-0.5 tabular-nums">
                            {formatJalaliDate(s.created_at)}
                          </div>
                        </td>
                        <td className="p-3.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge status={s.status} />
                            {s.score != null && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--surface-soft)] border border-[var(--border-strong)] text-xs font-black tabular-nums">
                                {toPersianDigits(s.score)}/۲۰
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3.5">
                          <button
                            type="button"
                            onClick={() => openSubmission(s)}
                            className="px-3.5 py-1.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--border-strong)] hover:border-[var(--coral)] text-xs font-extrabold transition"
                          >
                            باز کردن و بررسی
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Assignments Create & Edit */}
      {teacherTab === 'assign' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-6 studio-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black m-0">
                {editingAssignId ? 'ویرایش تکلیف' : 'ساخت تکلیف جدید'}
              </h3>
              {editingAssignId && (
                <button
                  type="button"
                  onClick={resetAssignmentForm}
                  className="text-xs font-bold text-[var(--coral)] hover:underline"
                >
                  انصراف از ویرایش
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold block">عنوان تکلیف</label>
              <input
                value={aTitle}
                onChange={(e) => setATitle(e.target.value)}
                placeholder="مثلاً: طراحی طبیعت بی‌جان با مداد رنگی"
                className="w-full px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold block">پایه تحصیلی</label>
                <select
                  value={aGrade}
                  onChange={(e) => setAGrade(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 text-sm font-bold"
                >
                  <option value={7}>پایه هفتم</option>
                  <option value={8}>پایه هشتم</option>
                  <option value={9}>پایه نهم</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold block">مهلت تحویل</label>
                <input
                  type="date"
                  value={aDeadline}
                  onChange={(e) => setADeadline(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm"
                />
                {aDeadline && (
                  <div className="flex items-center justify-between text-[11px] pt-0.5">
                    <span className="text-[var(--muted)] tabular-nums">
                      شمسی: <b className="text-[var(--text)]">{formatJalaliDate(aDeadline)}</b>
                    </span>
                    <DeadlineBadge deadline={aDeadline} />
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold block">توضیحات کلی تکلیف</label>
              <textarea
                rows={2}
                value={aDesc}
                onChange={(e) => setADesc(e.target.value)}
                placeholder="شرح کوتاه درباره موضوع و ابعاد کار..."
                className="w-full px-3.5 py-2 text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold block">نکات و راهنمای اجرایی دبیر (اختیاری)</label>
              <textarea
                rows={3}
                value={aTips}
                onChange={(e) => setATips(e.target.value)}
                placeholder="مثلاً: ابتدا طرح اولیه را کمرنگ بزنید و نورپردازی را از سمت چپ در نظر بگیرید..."
                className="w-full px-3.5 py-2 text-sm"
              />
            </div>

            {/* Reference Image Upload */}
            <div className="space-y-2">
              <label className="text-xs font-bold block">تصویر نمونه کار دبیر (اختیاری)</label>
              <input
                ref={refImgInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleUploadRefImg(e.target.files?.[0])}
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={uploadingRef}
                  onClick={() => refImgInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--surface-soft)] border border-[var(--border-strong)] text-xs font-bold hover:border-[var(--coral)]"
                >
                  {uploadingRef ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImagePlus className="w-3.5 h-3.5" />}
                  <span>{aRefImgUrl ? 'تغییر تصویر نمونه' : 'آپلود تصویر نمونه'}</span>
                </button>
                {aRefImgUrl && (
                  <button
                    type="button"
                    onClick={() => setARefImgUrl('')}
                    className="text-xs text-red-500 font-bold hover:underline"
                  >
                    حذف تصویر
                  </button>
                )}
              </div>
              {aRefImgUrl && (
                <img
                  src={aRefImgUrl}
                  alt="نمونه کار تکلیف"
                  className="w-full max-h-44 object-cover rounded-xl border border-[var(--border)]"
                />
              )}
            </div>

            {/* Color Palette Picker */}
            <div className="space-y-2">
              <label className="text-xs font-bold flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-[var(--violet)]" />
                <span>پالت رنگ پیشنهادی (اختیاری)</span>
              </label>

              <div className="flex flex-wrap items-center gap-1.5">
                {PRESET_PALETTE_COLORS.map((hex) => {
                  const chosen = aPalette.includes(hex)
                  return (
                    <button
                      key={hex}
                      type="button"
                      onClick={() =>
                        setAPalette((prev) =>
                          prev.includes(hex) ? prev.filter((x) => x !== hex) : [...prev, hex]
                        )
                      }
                      style={{ backgroundColor: hex }}
                      className={`w-7 h-7 rounded-full border-2 transition ${
                        chosen ? 'border-[var(--text)] scale-110 ring-2 ring-[var(--coral)]' : 'border-white/70'
                      }`}
                      title={hex}
                    />
                  )
                })}
                <div className="flex items-center gap-1 mr-2">
                  <input
                    type="color"
                    value={customHex}
                    onChange={(e) => setCustomHex(e.target.value)}
                    className="w-8 h-8 p-0.5 rounded-lg cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!aPalette.includes(customHex)) setAPalette([...aPalette, customHex])
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-[var(--surface-soft)] border border-[var(--border-strong)] text-xs font-bold"
                  >
                    + رنگ دلخواه
                  </button>
                </div>
              </div>

              {aPalette.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {aPalette.map((hex) => (
                    <span
                      key={hex}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--surface-soft)] border border-[var(--border)] text-[11px] font-bold"
                    >
                      <span style={{ backgroundColor: hex }} className="w-3.5 h-3.5 rounded-full" />
                      <span dir="ltr">{hex}</span>
                      <button
                        type="button"
                        onClick={() => setAPalette(aPalette.filter((x) => x !== hex))}
                        className="text-[var(--muted)] hover:text-red-500"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={savingAssign}
              onClick={() => void handleSaveAssignment()}
              className="w-full py-3 rounded-2xl bg-[var(--coral)] text-white font-extrabold text-sm hover:opacity-90 disabled:opacity-60 transition"
            >
              {savingAssign
                ? 'در حال ذخیره…'
                : editingAssignId
                  ? 'ذخیره تغییرات تکلیف'
                  : 'ساخت تکلیف جدید'}
            </button>
          </div>

          {/* Existing Assignments List */}
          <div className="lg:col-span-6 space-y-3">
            <h3 className="text-base font-black m-0">تکالیف ثبت‌شده ({toPersianDigits(assignments.length)})</h3>
            {assignments.length === 0 ? (
              <div className="studio-card p-6 text-sm text-[var(--muted)] text-center">
                هنوز تکلیفی ساخته نشده است.
              </div>
            ) : (
              assignments.map((a) => (
                <div key={a.id} className="studio-card p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-full bg-[var(--cobalt-soft)] text-[var(--cobalt)] text-[11px] font-extrabold">
                          پایه {gradeLabel(a.grade)}
                        </span>
                        <h4 className="font-extrabold text-sm m-0">{a.title}</h4>
                      </div>
                      <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                        <span className="text-xs text-[var(--muted)] tabular-nums">
                          مهلت: {formatJalaliDate(a.deadline)}
                        </span>
                        <DeadlineBadge deadline={a.deadline} />
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditAssignment(a)}
                        className="p-2 rounded-xl border border-[var(--border-strong)] hover:border-[var(--cobalt)] text-[var(--cobalt)]"
                        title="ویرایش تکلیف"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!confirm(`تکلیف «${a.title}» حذف شود؟`)) return
                          try {
                            await deleteAssignment(a.id, a.reference_image_url)
                            await onRefresh()
                            showToast('ok', 'تکلیف حذف شد.')
                          } catch {
                            showToast('err', 'خطا در حذف تکلیف؛ لطفاً اتصال اینترنت را بررسی کنید')
                          }
                        }}
                        className="p-2 rounded-xl border border-red-500/30 text-red-500 hover:bg-red-500/10"
                        title="حذف تکلیف"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {a.description && <p className="text-xs text-[var(--muted)] m-0">{a.description}</p>}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Class Rosters & Students */}
      {teacherTab === 'rosters' && (
        <div className="studio-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black m-0">مدیریت کلاس‌ها و لیست هنرجویان</h3>
              <p className="text-xs text-[var(--muted)] mt-1">
                اگر اسامی هنرجویان هر کلاس را وارد کنید، دانش‌آموزان هنگام ارسال تکلیف به‌راحتی اسم خودشان را انتخاب می‌کنند.
              </p>
            </div>

            <div className="flex gap-1.5">
              {[7, 8, 9].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    setRosterGrade(g)
                    setSelectedRosterKey('')
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                    rosterGrade === g
                      ? 'bg-[var(--coral)] text-white border-[var(--coral)]'
                      : 'bg-[var(--surface-soft)] border-[var(--border-strong)]'
                  }`}
                >
                  پایه {gradeLabel(g)}
                </button>
              ))}
            </div>
          </div>

          {/* Class selector + Add class */}
          <div className="flex flex-wrap items-center gap-2 pb-4 border-b border-[var(--border)]">
            {rostersForGrade.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRosterKey(r.id)}
                className={`px-4 py-2 rounded-xl text-xs font-extrabold border transition ${
                  activeRoster?.id === r.id
                    ? 'bg-[var(--cobalt)] text-white border-[var(--cobalt)]'
                    : 'bg-[var(--surface-soft)] border-[var(--border-strong)]'
                }`}
              >
                کلاس {r.class_name} ({toPersianDigits(r.students.length)})
              </button>
            ))}

            <div className="flex items-center gap-1.5 mr-auto">
              <input
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                placeholder="نام کلاس جدید (مثلاً د)"
                className="w-40 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={savingRoster}
                onClick={() => void handleAddClass()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--emerald)] text-white text-xs font-bold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن کلاس</span>
              </button>
            </div>
          </div>

          {activeRoster && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-extrabold m-0">
                    لیست هنرجویان پایه {gradeLabel(activeRoster.grade)} — کلاس {activeRoster.class_name}
                  </h4>
                  {rostersForGrade.length > 1 && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!confirm(`کلاس ${activeRoster.class_name} حذف شود؟`)) return
                        await deleteClassRoster(activeRoster.id)
                        setSelectedRosterKey('')
                        await onRefresh()
                        showToast('ok', 'کلاس حذف شد.')
                      }}
                      className="text-xs text-red-500 font-bold hover:underline"
                    >
                      حذف این کلاس
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    value={newStudentName}
                    onChange={(e) => setNewStudentName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        void handleAddStudentToRoster()
                      }
                    }}
                    placeholder="نام و نام خانوادگی هنرجو..."
                    className="flex-1 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={savingRoster}
                    onClick={() => void handleAddStudentToRoster()}
                    className="px-4 py-2 rounded-xl bg-[var(--coral)] text-white text-xs font-extrabold"
                  >
                    افزودن
                  </button>
                </div>

                {activeRoster.students.length === 0 ? (
                  <div className="studio-surface-soft rounded-2xl p-5 text-xs text-[var(--muted)] text-center">
                    هنوز هنرجویی برای این کلاس ثبت نشده است (دانش‌آموزان می‌توانند نامشان را دستی تایپ کنند).
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-64 overflow-y-auto p-1">
                    {activeRoster.students.map((st) => (
                      <span
                        key={st}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--surface-soft)] border border-[var(--border-strong)] text-xs font-bold"
                      >
                        <span>{st}</span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveStudent(st)}
                          className="text-[var(--muted)] hover:text-red-500"
                          title="حذف از لیست"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-6 space-y-2.5">
                <label className="text-xs font-extrabold block">افزودن گروهی (هر اسم در یک خط)</label>
                <textarea
                  rows={6}
                  value={bulkStudentsText}
                  onChange={(e) => setBulkStudentsText(e.target.value)}
                  placeholder={'سارا رضایی\nمریم احمدی\nزهرا محمدی'}
                  className="w-full px-3.5 py-2.5 text-xs leading-relaxed"
                />
                <button
                  type="button"
                  disabled={savingRoster || !bulkStudentsText.trim()}
                  onClick={() => void handleBulkAddStudents()}
                  className="px-4 py-2.5 rounded-xl bg-[var(--cobalt)] text-white text-xs font-extrabold disabled:opacity-50"
                >
                  افزودن گروهی به کلاس {activeRoster.class_name}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: Site Texts */}
      {teacherTab === 'texts' && (
        <div className="studio-card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-black m-0">ویرایش متن‌های سایت</h3>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                متن بخش‌های مختلف کارگاه را مطابق سلیقه خودتان شخصی‌سازی کنید.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onTextsChange({ ...DEFAULT_TEXTS })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-bold hover:bg-[var(--surface-soft)]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>بازگردانی به پیش‌فرض</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.keys(DEFAULT_TEXTS).map((k) => (
              <div key={k} className="space-y-1">
                <label className="text-xs font-extrabold block">
                  {SITE_TEXT_LABELS[k] || k}
                  <span dir="ltr" className="text-[10px] text-[var(--muted)] font-normal mr-1.5">
                    ({k})
                  </span>
                </label>
                <textarea
                  rows={2}
                  value={texts[k] ?? ''}
                  onChange={(e) => onTextsChange({ ...texts, [k]: e.target.value })}
                  className="w-full px-3 py-2 text-xs leading-relaxed"
                />
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={savingTexts}
              onClick={async () => {
                setSavingTexts(true)
                try {
                  await saveTexts(texts, sessionToken)
                  await onRefresh()
                  showToast('ok', 'متن‌های سایت با موفقیت ذخیره شدند.')
                } catch (e: unknown) {
                  showToast('err', e instanceof Error ? e.message : 'ذخیره متن‌ها ناموفق بود.')
                } finally {
                  setSavingTexts(false)
                }
              }}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[var(--emerald)] text-white text-sm font-extrabold hover:opacity-90 disabled:opacity-60 transition"
            >
              {savingTexts ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>ذخیره تغییرات متن‌ها</span>
            </button>
          </div>
        </div>
      )}

      {/* Password Rotation Modal (portaled to body for full viewport coverage) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {pwModalOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setPwModalOpen(false)}
                className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm p-4 grid place-items-center"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md studio-card p-6 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-black m-0">تغییر رمز عبور پنل دبیر</h3>
                    <button type="button" aria-label="بستن" onClick={() => setPwModalOpen(false)}>
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  {pwModalMsg && (
                    <div
                      className={`p-3 rounded-xl text-xs font-bold ${
                        pwModalMsg.type === 'ok'
                          ? 'bg-[var(--emerald-soft)] text-[var(--emerald)]'
                          : 'bg-red-500/15 text-red-600 dark:text-red-300'
                      }`}
                    >
                      {pwModalMsg.text}
                    </div>
                  )}

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold block">رمز عبور فعلی</label>
                  <input
                    type="password"
                    value={curPwModal}
                    onChange={(e) => setCurPwModal(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold block">رمز عبور جدید</label>
                  <input
                    type="password"
                    value={newPwModal}
                    onChange={(e) => setNewPwModal(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold block">تکرار رمز عبور جدید</label>
                  <input
                    type="password"
                    value={newPwModal2}
                    onChange={(e) => setNewPwModal2(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  setPwModalMsg(null)
                  if (newPwModal.length < 4) return setPwModalMsg({ type: 'err', text: 'رمز جدید حداقل ۴ کاراکتر باشد.' })
                  if (newPwModal !== newPwModal2) return setPwModalMsg({ type: 'err', text: 'تکرار رمز جدید مطابقت ندارد.' })
                  try {
                    const res = await changeTeacherPassword(curPwModal, newPwModal)
                    if (res.success) {
                      setPwModalMsg({ type: 'ok', text: 'رمز عبور با موفقیت تغییر یافت.' })
                      setCurPwModal('')
                      setNewPwModal('')
                      setNewPwModal2('')
                    } else {
                      setPwModalMsg({
                        type: 'err',
                        text:
                          res.error === 'locked'
                            ? 'حساب موقتاً قفل شده است.'
                            : 'رمز عبور فعلی اشتباه است.',
                      })
                    }
                  } catch (e: unknown) {
                    setPwModalMsg({ type: 'err', text: e instanceof Error ? e.message : 'خطا در تغییر رمز' })
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-[var(--coral)] text-white text-sm font-extrabold"
              >
                ثبت رمز جدید
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
          document.body
        )}

      {/* Emergency Recovery Code Generator Modal (portaled to body for full viewport coverage) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {recModalOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setRecModalOpen(false)}
                className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm p-4 grid place-items-center"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-md studio-card p-6 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-black m-0">تولید / بازنشانی کد بازیابی اضطراری</h3>
                    <button type="button" aria-label="بستن" onClick={() => setRecModalOpen(false)}>
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <p className="text-xs text-[var(--muted)] leading-relaxed m-0">
                    با تولید کد بازیابی ۸ کاراکتری جدید، کد قبلی باطل می‌شود. این کد برای بازیابی رمز پنل در مواقع اضطراری کاربرد دارد.
                  </p>

                  {recModalErr && (
                    <div className="p-3 rounded-xl bg-red-500/15 text-red-600 dark:text-red-300 text-xs font-bold">
                      {recModalErr}
                    </div>
                  )}

              {recModalResult ? (
                <div className="rounded-2xl border-2 border-dashed border-[var(--violet)] bg-[var(--violet-soft)] p-4 text-center space-y-2">
                  <span className="text-xs font-bold text-[var(--violet)] block">کد بازیابی جدید (فقط یک‌بار نمایش داده می‌شود):</span>
                  <div dir="ltr" className="text-2xl font-black tracking-[0.2em] tabular-nums select-all">
                    {recModalResult}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(recModalResult)
                      showToast('ok', 'کد بازیابی کپی شد.')
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-bold"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>کپی کد</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold block">برای تأیید هویت، رمز فعلی پنل را وارد کنید</label>
                    <input
                      type="password"
                      value={recModalPw}
                      onChange={(e) => setRecModalPw(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      setRecModalErr('')
                      try {
                        const res = await generateTeacherRecoveryCode(recModalPw)
                        if (res.success && res.recovery_code) {
                          setRecModalResult(res.recovery_code)
                          setRecModalPw('')
                          await onRefresh()
                        } else {
                          setRecModalErr(
                            res.error === 'locked'
                              ? 'حساب موقتاً قفل شده است.'
                              : 'رمز عبور واردشده اشتباه است.'
                          )
                        }
                      } catch (e: unknown) {
                        setRecModalErr(e instanceof Error ? e.message : 'خطا در تولید کد بازیابی')
                      }
                    }}
                    className="w-full py-2.5 rounded-xl bg-[var(--violet)] text-white text-sm font-extrabold"
                  >
                    ساخت کد ۸ کاراکتری جدید
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
          document.body
        )}
    </div>
  )
}
