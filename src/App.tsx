import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  GalleryHorizontalEnd,
  Home,
  Loader2,
  Moon,
  Palette,
  Search,
  ShieldCheck,
  Sun,
  Upload,
} from 'lucide-react'
import { SUPABASE_CONFIGURED } from './supabaseClient'
import {
  getRecentTrackingCodes,
  loadAll,
  removeRecentTrackingCode,
  revokeTeacherSession,
  saveRecentTrackingCode,
  type LoadedData,
} from './store'
import { DEFAULT_TEXTS, type Assignment, type RecentTrackingItem, type SiteTexts } from './types'
import { HomeView } from './components/HomeView'
import { SubmitWizard } from './components/SubmitWizard'
import { TrackView } from './components/TrackView'

const GalleryWallView = lazy(() =>
  import('./components/GalleryWallView').then((m) => ({ default: m.GalleryWallView }))
)
const TeacherPanel = lazy(() =>
  import('./components/TeacherPanel').then((m) => ({ default: m.TeacherPanel }))
)

type Tab = 'home' | 'submit' | 'track' | 'wall' | 'teacher'

const SESSION_KEY = 'art-studio-teacher-session'
const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000

type StoredTeacherSession = {
  sessionToken: string
  lastLoginAt: string | null
  lastActivityAt: number
}

function readStoredTeacherSession(): StoredTeacherSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredTeacherSession
    if (!parsed || typeof parsed.lastActivityAt !== 'number') return null
    if (Date.now() - parsed.lastActivityAt >= INACTIVITY_TIMEOUT_MS) {
      sessionStorage.removeItem(SESSION_KEY)
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('art-full-theme')
    return saved === 'dark' ? 'dark' : 'light'
  })

  const initialUrlCode = useMemo(() => {
    if (typeof window === 'undefined') return ''
    const c = new URLSearchParams(window.location.search).get('code')
    return c ? c.trim().toUpperCase() : ''
  }, [])

  const [tab, setTab] = useState<Tab>(() => (initialUrlCode ? 'track' : 'home'))
  const [data, setData] = useState<LoadedData | null>(null)
  const [loading, setLoading] = useState(true)
  const [globalNotice, setGlobalNotice] = useState('')
  const [texts, setTexts] = useState<SiteTexts>(DEFAULT_TEXTS)

  // Pre-selected assignment for guided submission
  const [preselectedGrade, setPreselectedGrade] = useState<number | undefined>(undefined)
  const [preselectedAssignmentId, setPreselectedAssignmentId] = useState<string | undefined>(undefined)

  // Tracking state
  const [trackCode, setTrackCode] = useState<string>(initialUrlCode)
  const [recentCodes, setRecentCodes] = useState<RecentTrackingItem[]>(() => getRecentTrackingCodes())

  // Teacher Session State (sessionStorage + 30m inactivity timeout)
  const initialSession = useMemo(() => readStoredTeacherSession(), [])
  const [teacherAuthed, setTeacherAuthed] = useState<boolean>(Boolean(initialSession))
  const [teacherSessionToken, setTeacherSessionToken] = useState<string>(
    initialSession?.sessionToken || ''
  )
  const [teacherLastLoginAt, setTeacherLastLoginAt] = useState<string | null>(
    initialSession?.lastLoginAt ?? null
  )
  const lastActivityRef = useRef<number>(initialSession?.lastActivityAt || Date.now())

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('art-full-theme', theme)
  }, [theme])

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const d = await loadAll()
      setData(d)
      setTexts(d.texts)
    } catch (e: unknown) {
      setGlobalNotice('خطا در بارگذاری اطلاعات: ' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const lockTeacherPanel = useCallback(
    (reason?: string) => {
      const tokenToRevoke = teacherSessionToken
      setTeacherAuthed(false)
      setTeacherSessionToken('')
      try {
        sessionStorage.removeItem(SESSION_KEY)
      } catch {
        /* ignore */
      }
      if (tokenToRevoke) {
        void revokeTeacherSession(tokenToRevoke)
      }
      if (reason) setGlobalNotice(reason)
    },
    [teacherSessionToken]
  )

  // Track activity and enforce 30-minute inactivity timeout while teacher panel is unlocked
  useEffect(() => {
    if (!teacherAuthed) return

    const syncActivity = () => {
      const now = Date.now()
      if (now - lastActivityRef.current < 5000) return
      lastActivityRef.current = now
      try {
        sessionStorage.setItem(
          SESSION_KEY,
          JSON.stringify({
            sessionToken: teacherSessionToken,
            lastLoginAt: teacherLastLoginAt,
            lastActivityAt: now,
          } satisfies StoredTeacherSession)
        )
      } catch {
        /* ignore */
      }
    }

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const
    events.forEach((ev) => window.addEventListener(ev, syncActivity, { passive: true }))

    const checkInterval = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= INACTIVITY_TIMEOUT_MS) {
        lockTeacherPanel('نشست پنل دبیر به دلیل ۳۰ دقیقه عدم فعالیت به‌صورت خودکار قفل شد.')
      }
    }, 10000)

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, syncActivity))
      window.clearInterval(checkInterval)
    }
  }, [teacherAuthed, teacherSessionToken, teacherLastLoginAt, lockTeacherPanel])

  const handleTeacherLoginSuccess = (info: {
    sessionToken: string
    lastLoginAt: string | null
  }) => {
    const now = Date.now()
    lastActivityRef.current = now
    setTeacherAuthed(true)
    setTeacherSessionToken(info.sessionToken)
    setTeacherLastLoginAt(info.lastLoginAt)
    setGlobalNotice('')
    try {
      sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify({
          sessionToken: info.sessionToken,
          lastLoginAt: info.lastLoginAt,
          lastActivityAt: now,
        } satisfies StoredTeacherSession)
      )
    } catch {
      /* ignore */
    }
    void refresh()
  }

  const t = (k: string) => texts[k] || DEFAULT_TEXTS[k] || k
  const assignments = data?.assignments ?? []
  const submissions = data?.submissions ?? []
  const rosters = data?.rosters ?? []
  const featured = useMemo(
    () => submissions.filter((s) => s.featured && !s.archived),
    [submissions]
  )

  const handleStartSubmit = (assignment?: Assignment) => {
    if (assignment) {
      setPreselectedGrade(assignment.grade)
      setPreselectedAssignmentId(assignment.id)
    } else {
      setPreselectedGrade(undefined)
      setPreselectedAssignmentId(undefined)
    }
    setTab('submit')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const navItems: Array<{ id: Tab; label: string; icon: typeof Home; mobile: boolean }> = [
    { id: 'home', label: 'خانه', icon: Home, mobile: false },
    { id: 'submit', label: 'ارسال تکلیف', icon: Upload, mobile: true },
    { id: 'track', label: 'پیگیری اثر', icon: Search, mobile: true },
    { id: 'wall', label: 'دیوار آثار منتخب', icon: GalleryHorizontalEnd, mobile: true },
    { id: 'teacher', label: 'پنل دبیر', icon: ShieldCheck, mobile: true },
  ]

  return (
    <div className="min-h-screen flex flex-col">
      {/* Desktop & Mobile Top Header */}
      <header className="sticky top-0 z-40 backdrop-blur-md bg-[var(--bg)]/88 border-b border-[var(--border)]">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          {/* Studio Brand (clickable to return Home) */}
          <button
            type="button"
            onClick={() => setTab('home')}
            className="flex items-center gap-3 text-right group"
          >
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[var(--coral)] to-[var(--violet)] text-white grid place-items-center shadow-md shadow-orange-500/20 group-hover:scale-105 transition-transform shrink-0">
              <Palette className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-black m-0 leading-tight">{t('site_title')}</h1>
              <p className="text-[11px] sm:text-xs text-[var(--muted)] m-0">{t('site_subtitle')}</p>
            </div>
          </button>

          {/* Desktop Navigation Pills */}
          <nav className="hidden md:flex items-center gap-1.5 bg-[var(--surface)] border border-[var(--border)] p-1.5 rounded-full shadow-sm">
            {navItems.map((item) => {
              const Icon = item.icon
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-extrabold transition ${
                    active
                      ? 'bg-[var(--coral)] text-white shadow-sm'
                      : 'text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-soft)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </nav>

          {/* Right Controls: Home shortcut on mobile + Theme Toggle */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('home')}
              className={`md:hidden p-2.5 rounded-xl border transition ${
                tab === 'home'
                  ? 'bg-[var(--coral-soft)] border-[var(--coral)] text-[var(--coral)]'
                  : 'bg-[var(--surface)] border-[var(--border-strong)] text-[var(--muted)]'
              }`}
              aria-label="صفحه خانه"
            >
              <Home className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--surface)] border border-[var(--border-strong)] text-xs font-bold hover:border-[var(--coral)] transition"
              title={theme === 'dark' ? 'تغییر به تم روشن گالری' : 'تغییر به تم استودیو تاریک'}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span className="hidden sm:inline">گالری روشن</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-[var(--violet)]" />
                  <span className="hidden sm:inline">استودیو تاریک</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 pt-5 pb-28 md:pb-12 space-y-5">
        {!SUPABASE_CONFIGURED && (
          <div className="rounded-2xl p-4 bg-amber-500/12 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs sm:text-sm leading-relaxed">
            <b>حالت پیش‌نمایش محلی:</b> متغیرهای اتصال Supabase تنظیم نشده‌اند؛ داده‌ها موقتاً در همین مرورگر ذخیره می‌شوند. برای همگام‌سازی بین گوشی دانش‌آموز و پنل دبیر، کلیدهای{' '}
            <code dir="ltr" className="font-bold">VITE_SUPABASE_URL</code> و{' '}
            <code dir="ltr" className="font-bold">VITE_SUPABASE_ANON_KEY</code> را در تنظیمات میزبان قرار دهید.
          </div>
        )}

        {globalNotice && (
          <div
            role="status"
            className="rounded-2xl p-3.5 bg-[var(--cobalt-soft)] border border-[var(--cobalt)]/30 text-[var(--cobalt)] text-xs sm:text-sm font-bold flex items-center justify-between gap-2"
          >
            <span>{globalNotice}</span>
            <button
              type="button"
              onClick={() => setGlobalNotice('')}
              className="text-xs underline shrink-0"
            >
              بستن
            </button>
          </div>
        )}

        <AnimatePresence mode="wait">
          {tab === 'home' && (
            <motion.div
              key="tab-home"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <HomeView
                assignments={assignments}
                featuredCount={featured.length}
                loading={loading}
                t={t}
                onStartSubmit={handleStartSubmit}
                onOpenWall={() => setTab('wall')}
                onOpenTrack={() => setTab('track')}
              />
            </motion.div>
          )}

          {tab === 'submit' && (
            <motion.div
              key="tab-submit"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <SubmitWizard
                assignments={assignments}
                rosters={rosters}
                initialGrade={preselectedGrade}
                initialAssignmentId={preselectedAssignmentId}
                siteTitle={t('site_title')}
                t={t}
                onSuccessRecord={(item) => setRecentCodes(saveRecentTrackingCode(item))}
                onGoTrack={(code) => {
                  setTrackCode(code)
                  setTab('track')
                }}
                onSubmittedRefresh={refresh}
              />
            </motion.div>
          )}

          {tab === 'track' && (
            <motion.div
              key="tab-track"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <TrackView
                initialCode={trackCode}
                recentCodes={recentCodes}
                siteTitle={t('site_title')}
                t={t}
                onSelectRecent={(code) => setTrackCode(code)}
                onRemoveRecent={(code) => setRecentCodes(removeRecentTrackingCode(code))}
                onUpdatedRefresh={refresh}
              />
            </motion.div>
          )}

          {tab === 'wall' && (
            <motion.div
              key="tab-wall"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <Suspense
                fallback={
                  <div className="studio-card p-10 flex items-center justify-center gap-2 text-sm text-[var(--muted)]">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--violet)]" />
                    <span>در حال بارگذاری دیوار آثار منتخب…</span>
                  </div>
                }
              >
                <GalleryWallView featured={featured} assignments={assignments} t={t} />
              </Suspense>
            </motion.div>
          )}

          {tab === 'teacher' && (
            <motion.div
              key="tab-teacher"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
            >
              <Suspense
                fallback={
                  <div className="studio-card p-10 flex items-center justify-center gap-2 text-sm text-[var(--muted)]">
                    <Loader2 className="w-5 h-5 animate-spin text-[var(--coral)]" />
                    <span>در حال بارگذاری پنل دبیر…</span>
                  </div>
                }
              >
                <TeacherPanel
                  authed={teacherAuthed}
                  sessionToken={teacherSessionToken}
                  lastLoginAt={teacherLastLoginAt ?? data?.authStatus.last_login_at ?? null}
                  authStatus={
                    data?.authStatus ?? {
                      has_password: false,
                      has_recovery_code: false,
                      locked_until: null,
                      attempts_remaining: 4,
                      last_login_at: null,
                    }
                  }
                  migrationNeeded={Boolean(data?.migrationNeeded)}
                  assignments={assignments}
                  submissions={submissions}
                  rosters={rosters}
                  texts={texts}
                  onTextsChange={setTexts}
                  onLoginSuccess={handleTeacherLoginSuccess}
                  onImmediateLock={() => lockTeacherPanel('پنل دبیر با موفقیت قفل شد.')}
                  onRefresh={refresh}
                />
              </Suspense>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="hidden md:block border-t border-[var(--border)] py-6 text-center text-xs text-[var(--muted)]">
        {t('footer_text')}
      </footer>

      {/* Mobile Thumb-Friendly Fixed Bottom Navigation Bar */}
      <nav
        aria-label="منوی سریع موبایل"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--surface)]/95 backdrop-blur-md border-t border-[var(--border-strong)] px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
      >
        <div className="grid grid-cols-4 gap-1">
          {navItems
            .filter((item) => item.mobile)
            .map((item) => {
              const Icon = item.icon
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id)
                    window.scrollTo({ top: 0, behavior: 'smooth' })
                  }}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-2xl text-[11px] font-extrabold transition ${
                    active
                      ? 'bg-[var(--coral-soft)] text-[var(--coral)]'
                      : 'text-[var(--muted)]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span className="truncate max-w-full">{item.label}</span>
                </button>
              )
            })}
        </div>
      </nav>
    </div>
  )
}
