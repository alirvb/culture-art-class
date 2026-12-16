import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  Images,
  ImagePlus,
  Loader2,
  MessageSquareText,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react'
import {
  FRAME_STYLES,
  gradeLabel,
  isUngradedStatus,
  normalizeFrameStyle,
  type FrameStyle,
  type RecentTrackingItem,
  type Submission,
} from '../types'
import { compressArtworkImage, formatFileSizeFa, type CompressionResult } from '../utils/imageCompressor'
import { formatJalaliDateTime, toPersianDigits } from '../utils/jalali'
import { downloadReceiptPng } from '../utils/receiptGenerator'
import { replaceSubmissionArtwork, trackByCode } from '../store'
import { AnnotatedArtwork } from './AnnotatedArtwork'
import { ArtBadgePill, GalleryFrame, StatusBadge } from './GalleryFrame'

export function TrackView({
  initialCode,
  recentCodes,
  siteTitle,
  t,
  onSelectRecent,
  onRemoveRecent,
  onUpdatedRefresh,
}: {
  initialCode: string
  recentCodes: RecentTrackingItem[]
  siteTitle: string
  t: (k: string) => string
  onSelectRecent: (code: string) => void
  onRemoveRecent: (code: string) => void
  onUpdatedRefresh: () => Promise<void>
}) {
  const [codeInput, setCodeInput] = useState(initialCode)
  const [tracked, setTracked] = useState<Submission | null>(null)
  const [searched, setSearched] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // Replace artwork state (available while ungraded)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [newFileInfo, setNewFileInfo] = useState<CompressionResult | null>(null)
  const [newPreviewUrl, setNewPreviewUrl] = useState('')
  const [newFrameStyle, setNewFrameStyle] = useState<FrameStyle>('بدون قاب')
  const [compressing, setCompressing] = useState(false)
  const [replacing, setReplacing] = useState(false)
  const [replaceSuccess, setReplaceSuccess] = useState('')
  const replaceInputRef = useRef<HTMLInputElement>(null)

  const runSearch = async (targetCode: string) => {
    const clean = targetCode.trim().toUpperCase()
    if (!clean) {
      setErrorMsg('لطفاً کد پیگیری را وارد کنید.')
      return
    }
    setLoading(true)
    setErrorMsg('')
    setReplaceSuccess('')
    setReplaceOpen(false)
    setNewFileInfo(null)
    try {
      const res = await trackByCode(clean)
      setTracked(res)
      setSearched(true)
      if (res) {
        setNewFrameStyle(normalizeFrameStyle(res.frame_style))
      }
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'خطا در جستجوی کد پیگیری')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (initialCode) {
      setCodeInput(initialCode)
      void runSearch(initialCode)
    }
  }, [initialCode])

  useEffect(() => {
    return () => {
      if (newPreviewUrl) URL.revokeObjectURL(newPreviewUrl)
    }
  }, [newPreviewUrl])

  const handleChooseReplacement = async (file: File | undefined) => {
    if (!file) return
    setErrorMsg('')
    setCompressing(true)
    try {
      const res = await compressArtworkImage(file)
      setNewFileInfo(res)
      if (newPreviewUrl) URL.revokeObjectURL(newPreviewUrl)
      if (res.file.type.startsWith('image/')) {
        setNewPreviewUrl(URL.createObjectURL(res.file))
      } else {
        setNewPreviewUrl('')
      }
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'آماده‌سازی فایل جدید ناموفق بود')
    } finally {
      setCompressing(false)
    }
  }

  const handleConfirmReplace = async () => {
    if (!tracked || !newFileInfo) return
    setReplacing(true)
    setErrorMsg('')
    try {
      const updated = await replaceSubmissionArtwork({
        trackingCode: tracked.tracking_code,
        oldFileUrl: tracked.file_url,
        file: newFileInfo.file,
        frameStyle: newFrameStyle,
      })
      setTracked(updated)
      setReplaceOpen(false)
      setNewFileInfo(null)
      if (newPreviewUrl) URL.revokeObjectURL(newPreviewUrl)
      setNewPreviewUrl('')
      setReplaceSuccess('تصویر اثر شما با موفقیت جایگزین شد و فایل قبلی به‌طور کامل پاک گردید.')
      await onUpdatedRefresh()
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'جایگزینی تصویر ناموفق بود')
    } finally {
      setReplacing(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Search Card */}
      <div className="studio-card p-6 space-y-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-black m-0">{t('track_title')}</h2>
          <p className="text-xs sm:text-sm text-[var(--muted)] mt-1">{t('track_hint')}</p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            void runSearch(codeInput)
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            dir={codeInput ? 'ltr' : 'rtl'}
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            placeholder={'کد پیگیری را وارد کنید (مثلاً: \u2066AR-4829\u2069)'}
            className={`flex-1 px-4 py-3 text-sm sm:text-base tabular-nums ${
              codeInput
                ? 'font-extrabold tracking-widest uppercase text-center'
                : 'font-medium tracking-normal text-right'
            }`}
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-2xl bg-[var(--coral)] text-white font-extrabold text-sm hover:opacity-90 disabled:opacity-60 transition"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            <span>جستجوی وضعیت</span>
          </button>
        </form>

        {/* Quick-Tap Saved Codes from localStorage */}
        {recentCodes.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-[var(--border)]">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--muted)]">
              <Clock className="w-3.5 h-3.5" />
              <span>کدهای پیگیری اخیر من در این دستگاه:</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {recentCodes.map((item) => (
                <div
                  key={item.code}
                  className={`inline-flex items-center gap-1.5 pl-2 pr-3 py-1.5 rounded-full border text-xs transition ${
                    tracked?.tracking_code === item.code
                      ? 'bg-[var(--coral-soft)] border-[var(--coral)] text-[var(--coral)]'
                      : 'bg-[var(--surface-soft)] border-[var(--border-strong)] hover:border-[var(--coral)]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setCodeInput(item.code)
                      onSelectRecent(item.code)
                      void runSearch(item.code)
                    }}
                    className="inline-flex items-center gap-1.5 font-bold"
                  >
                    <span dir="ltr" className="font-black tracking-wider tabular-nums">
                      {item.code}
                    </span>
                    <span className="text-[var(--muted)] font-medium max-w-[140px] truncate">
                      ({item.assignmentTitle || item.studentName})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveRecent(item.code)}
                    className="p-0.5 rounded-full text-[var(--muted)] hover:text-red-500 hover:bg-red-500/10"
                    title="حذف از لیست سریع"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-2xl p-4 bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-300 text-sm font-semibold">
          {errorMsg}
        </div>
      )}

      {replaceSuccess && (
        <div className="rounded-2xl p-4 bg-[var(--emerald-soft)] border border-[var(--emerald)]/30 text-[var(--emerald)] text-sm font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{replaceSuccess}</span>
        </div>
      )}

      {searched && !loading && !tracked && (
        <div className="studio-card p-8 text-center space-y-2">
          <p className="font-extrabold text-base m-0">اثری با این کد پیگیری پیدا نشد.</p>
          <p className="text-xs text-[var(--muted)] m-0">
            لطفاً حروف انگلیسی و اعداد کد ۶ رقمی را دقیق بررسی کنید.
          </p>
        </div>
      )}

      {tracked && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="studio-card p-6 space-y-6"
        >
          {/* Header Metadata */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border)]">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg sm:text-xl font-black m-0">{tracked.student_name}</h3>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[var(--surface-soft)] border border-[var(--border)]">
                  پایه {gradeLabel(tracked.grade)} — کلاس {tracked.class_name}
                </span>
              </div>
              <p className="text-xs text-[var(--muted)] m-0">
                تکلیف: <b className="text-[var(--text)]">{tracked.assignment_title || '—'}</b> • کد:{' '}
                <span dir="ltr" className="font-extrabold tabular-nums">
                  {tracked.tracking_code}
                </span>{' '}
                • {formatJalaliDateTime(tracked.created_at)}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <StatusBadge status={tracked.status} />
              <button
                type="button"
                onClick={() =>
                  void downloadReceiptPng({
                    trackingCode: tracked.tracking_code,
                    studentName: tracked.student_name,
                    grade: tracked.grade,
                    className: tracked.class_name,
                    assignmentTitle: tracked.assignment_title,
                    createdAt: tracked.created_at,
                    siteTitle,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border border-[var(--border-strong)] hover:border-[var(--cobalt)] transition"
                title="دانلود تصویر رسید با کد QR"
              >
                <Download className="w-3.5 h-3.5 text-[var(--cobalt)]" />
                <span>رسید QR</span>
              </button>
            </div>
          </div>

          {/* Grade & Art Badges Row */}
          {(tracked.score != null || (tracked.art_badges && tracked.art_badges.length > 0) || tracked.featured) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {tracked.score != null && (
                <div className="rounded-2xl p-4 bg-[var(--emerald-soft)] border border-[var(--emerald)]/30 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-[var(--emerald)] block">نمره ثبت‌شده</span>
                    <span className="text-xs text-[var(--muted)]">از مجموع ۲۰ نمره</span>
                  </div>
                  <div className="text-3xl font-black text-[var(--emerald)] tabular-nums">
                    {toPersianDigits(tracked.score)}
                    <span className="text-sm font-bold text-[var(--muted)]"> / ۲۰</span>
                  </div>
                </div>
              )}

              {((tracked.art_badges && tracked.art_badges.length > 0) || tracked.featured) && (
                <div className="rounded-2xl p-4 studio-surface-soft space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--violet)]">
                    <Award className="w-4 h-4" />
                    <span>نشان‌ها و افتخارات این اثر</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {tracked.featured && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>برگزیده دیوار آثار</span>
                      </span>
                    )}
                    {(tracked.art_badges ?? []).map((b) => (
                      <ArtBadgePill key={b} badge={b} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Teacher Feedback */}
          {tracked.feedback && (
            <div className="rounded-2xl p-4 bg-[var(--cobalt-soft)]/50 border border-[var(--cobalt)]/20 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[var(--cobalt)]">
                <MessageSquareText className="w-4 h-4" />
                <span>نظر و بازخورد دبیر</span>
              </div>
              <p className="text-sm leading-relaxed m-0">{tracked.feedback}</p>
            </div>
          )}

          {/* Framed Artwork + Pulsing Interactive Pins */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--muted)]">
              <span>
                نمایش اثر در قاب: <b className="text-[var(--text)]">{normalizeFrameStyle(tracked.frame_style)}</b>
              </span>
              {tracked.annotations.length > 0 && (
                <span>برای خواندن یادداشت دبیر، روی دایره‌های شماره‌دار بزنید</span>
              )}
            </div>
            <AnnotatedArtwork sub={tracked} />
          </div>

          {/* Pre-Review Re-Upload Section (Only while ungraded) */}
          {isUngradedStatus(tracked.status) && (
            <div className="rounded-2xl p-4 border border-dashed border-[var(--coral)]/50 bg-[var(--coral-soft)]/30 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-sm font-extrabold m-0 flex items-center gap-1.5">
                    <RefreshCw className="w-4 h-4 text-[var(--coral)]" />
                    <span>جایگزینی تصویر پیش از بررسی دبیر</span>
                  </p>
                  <p className="text-xs text-[var(--muted)] m-0">
                    تا قبل از بررسی دبیر، اگر عکس بهتری گرفتی می‌توانی همین اثر را جایگزین کنی تا ارسال تکراری نسازی.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReplaceOpen((v) => !v)}
                  className="px-4 py-2 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-extrabold hover:border-[var(--coral)] transition shrink-0"
                >
                  {replaceOpen ? 'بستن' : 'تعویض تصویر / قاب'}
                </button>
              </div>

              {replaceOpen && (
                <div className="pt-3 border-t border-[var(--border)] space-y-4">
                  <input
                    ref={replaceInputRef}
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(e) => void handleChooseReplacement(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    onClick={() => replaceInputRef.current?.click()}
                    disabled={compressing}
                    className="w-full py-4 px-4 rounded-xl border-2 border-dashed border-[var(--border-strong)] bg-[var(--surface)] hover:border-[var(--coral)] text-xs font-bold flex items-center justify-center gap-2 transition"
                  >
                    {compressing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-[var(--coral)]" />
                        <span>در حال فشرده‌سازی تصویر جدید…</span>
                      </>
                    ) : (
                      <>
                        <ImagePlus className="w-4 h-4 text-[var(--coral)]" />
                        <span>
                          {newFileInfo
                            ? `فایل جدید انتخاب شد (${formatFileSizeFa(newFileInfo.compressedSize)}) — کلیک برای تغییر`
                            : 'انتخاب تصویر جدید جایگزین'}
                        </span>
                      </>
                    )}
                  </button>

                  {newFileInfo?.wasCompressed && (
                    <p className="text-xs font-bold text-[var(--emerald)] m-0">
                      فشرده‌سازی: {formatFileSizeFa(newFileInfo.originalSize)} ←{' '}
                      {formatFileSizeFa(newFileInfo.compressedSize)} ({toPersianDigits(newFileInfo.reductionPercent)}٪ کاهش)
                    </p>
                  )}

                  <div className="space-y-2">
                    <span className="text-xs font-bold flex items-center gap-1.5">
                      <Images className="w-3.5 h-3.5 text-[var(--violet)]" />
                      <span>انتخاب قاب جدید:</span>
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {FRAME_STYLES.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setNewFrameStyle(f.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                            newFrameStyle === f.id
                              ? 'bg-[var(--violet)] text-white border-[var(--violet)]'
                              : 'bg-[var(--surface)] border-[var(--border-strong)]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {newPreviewUrl && (
                    <div className="max-w-xs mx-auto">
                      <GalleryFrame frameStyle={newFrameStyle} compact>
                        <img src={newPreviewUrl} alt="پیش‌نمایش جایگزین" className="w-full h-auto block max-h-60 object-contain" />
                      </GalleryFrame>
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!newFileInfo || compressing || replacing}
                      onClick={() => void handleConfirmReplace()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--coral)] text-white text-xs font-extrabold hover:opacity-90 disabled:opacity-50 transition"
                    >
                      {replacing ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      <span>ثبت جایگزینی تصویر</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </motion.div>
      )}
    </div>
  )
}
