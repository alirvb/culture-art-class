import { supabase, SUPABASE_CONFIGURED, sha256Hex, makeTrackingCode } from './supabaseClient'
import {
  DEFAULT_TEXTS,
  type Assignment,
  type ClassRoster,
  type RecentTrackingItem,
  type SiteTexts,
  type Submission,
  type TeacherAuthStatus,
  type TeacherLoginResult,
} from './types'
import { compressArtworkImage } from './utils/imageCompressor'

// ---- Local fallback & browser-persisted studio helpers ----
const LS = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem('art-full-' + k)
      return v ? (JSON.parse(v) as T) : d
    } catch {
      return d
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem('art-full-' + k, JSON.stringify(v))
    } catch {
      /* ignore */
    }
  },
}

const DEFAULT_QUICK_CHIPS = [
  'ترکیب‌بندی عالی و چشم‌نواز است.',
  'رنگ‌آمیزی با ظرافت و هارمونی بسیار خوب انجام شده.',
  'خلاقیت و ایده نو در این اثر کاملاً مشهود است.',
  'سایه‌پردازی و حجم‌سازی دقیق و تمیز است.',
  'تلاش ارزشمندی داشتی؛ در اثر بعدی به کادربندی دقت بیشتری کن.',
]

const DEFAULT_ROSTERS: ClassRoster[] = [7, 8, 9].flatMap((grade) =>
  ['الف', 'ب', 'ج'].map((class_name) => ({
    id: `default-${grade}-${class_name}`,
    grade,
    class_name,
    students: [],
  }))
)

type LocalSecurityState = {
  texts: SiteTexts
  hash: string
  recoveryHash: string
  failedCount: number
  lockedUntil: string | null
  lastLoginAt: string | null
  sessionToken: string
}

function getLocalSecurity(): LocalSecurityState {
  return LS.get<LocalSecurityState>('settings', {
    texts: {},
    hash: '',
    recoveryHash: '',
    failedCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    sessionToken: '',
  })
}

function setLocalSecurity(next: LocalSecurityState) {
  LS.set('settings', next)
}

function generateLocalRecoveryCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => alphabet[b % 32]).join('')
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.onerror = () => rej(new Error('خواندن فایل ناموفق بود'))
    r.readAsDataURL(file)
  })
}

function safeStorageFileName(fileName: string): string {
  const parts = fileName.split('.')
  const ext = parts.length > 1 ? parts.pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'bin' : 'bin'
  const base = parts.join('.').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'file'
  return `${base}.${ext}`
}

function extractArtworkStoragePath(publicUrl: string | null | undefined): string | null {
  if (!publicUrl) return null
  const trimmed = publicUrl.trim()
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return null

  const match = /\/storage\/v1\/object\/(?:(?:public|sign|authenticated)\/)?artwork\/([^?#]+)/.exec(trimmed)
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1])
    } catch {
      return match[1]
    }
  }

  // Handle bare relative storage paths if ever stored directly, while ignoring external URLs
  if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
    return trimmed.split('?')[0]
  }
  return null
}

async function removeArtworkFromStorage(
  fileUrl: string | null | undefined,
  contextLabel = 'storage cleanup'
): Promise<void> {
  if (!SUPABASE_CONFIGURED || !supabase) return
  const path = extractArtworkStoragePath(fileUrl)
  if (!path) return
  try {
    const { error } = await supabase.storage.from('artwork').remove([path])
    if (error) {
      console.warn(
        `[artwork storage] Failed to delete "${path}" during ${contextLabel}: ${error.message}`
      )
    }
  } catch (err) {
    console.warn(`[artwork storage] Unexpected error deleting "${path}" during ${contextLabel}:`, err)
  }
}

export type LoadedData = {
  assignments: Assignment[]
  submissions: Submission[]
  rosters: ClassRoster[]
  texts: SiteTexts
  hasPassword: boolean
  authStatus: TeacherAuthStatus
  migrationNeeded: boolean
}

export async function loadAll(): Promise<LoadedData> {
  const texts = { ...DEFAULT_TEXTS }
  if (SUPABASE_CONFIGURED && supabase) {
    let migrationNeeded = false

    const [aRes, sRes, stRes, rRes, authRes] = await Promise.all([
      supabase.from('assignments').select('*').order('created_at', { ascending: false }),
      supabase.from('submissions').select('*').order('created_at', { ascending: false }),
      supabase.from('settings').select('id, site_texts, updated_at').eq('id', 1).maybeSingle(),
      supabase.from('class_rosters').select('*').order('grade').order('class_name'),
      supabase.rpc('get_teacher_auth_status'),
    ])

    if (stRes.data?.site_texts) {
      Object.assign(texts, stRes.data.site_texts)
    }

    let rosters: ClassRoster[] = DEFAULT_ROSTERS
    if (!rRes.error && Array.isArray(rRes.data) && rRes.data.length > 0) {
      rosters = rRes.data as ClassRoster[]
    } else if (rRes.error) {
      migrationNeeded = true
    }

    let authStatus: TeacherAuthStatus = {
      has_password: false,
      has_recovery_code: false,
      locked_until: null,
      attempts_remaining: 4,
      last_login_at: null,
    }

    if (!authRes.error && authRes.data) {
      authStatus = authRes.data as TeacherAuthStatus
    } else {
      migrationNeeded = true
      // Fallback read for legacy schema before upgrade_v2.sql is executed
      const legacy = await supabase.from('settings').select('teacher_password_hash').eq('id', 1).maybeSingle()
      if (!legacy.error && legacy.data) {
        authStatus.has_password = Boolean((legacy.data as { teacher_password_hash?: string }).teacher_password_hash)
      }
    }

    const assignments = ((aRes.data ?? []) as Assignment[]).map((a) => ({
      ...a,
      color_palette: Array.isArray(a.color_palette) ? a.color_palette : [],
    }))

    const submissions = ((sRes.data ?? []) as Submission[]).map((s) => ({
      ...s,
      annotations: Array.isArray(s.annotations) ? s.annotations : [],
      art_badges: Array.isArray(s.art_badges) ? s.art_badges : [],
      frame_style: s.frame_style || 'بدون قاب',
    }))

    return {
      assignments,
      submissions,
      rosters,
      texts,
      hasPassword: authStatus.has_password,
      authStatus,
      migrationNeeded,
    }
  }

  const sec = getLocalSecurity()
  Object.assign(texts, sec.texts)
  const locked = sec.lockedUntil && new Date(sec.lockedUntil).getTime() > Date.now()
  const authStatus: TeacherAuthStatus = {
    has_password: Boolean(sec.hash),
    has_recovery_code: Boolean(sec.recoveryHash),
    locked_until: locked ? sec.lockedUntil : null,
    attempts_remaining: locked ? 0 : Math.max(0, 4 - (sec.failedCount || 0)),
    last_login_at: sec.lastLoginAt,
  }

  return {
    assignments: LS.get<Assignment[]>('assignments', []),
    submissions: LS.get<Submission[]>('submissions', []),
    rosters: LS.get<ClassRoster[]>('rosters', DEFAULT_ROSTERS),
    texts,
    hasPassword: authStatus.has_password,
    authStatus,
    migrationNeeded: false,
  }
}

export async function getTeacherAuthStatus(): Promise<TeacherAuthStatus> {
  if (SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase.rpc('get_teacher_auth_status')
    if (!error && data) return data as TeacherAuthStatus
  }
  const sec = getLocalSecurity()
  const locked = sec.lockedUntil && new Date(sec.lockedUntil).getTime() > Date.now()
  return {
    has_password: Boolean(sec.hash),
    has_recovery_code: Boolean(sec.recoveryHash),
    locked_until: locked ? sec.lockedUntil : null,
    attempts_remaining: locked ? 0 : Math.max(0, 4 - (sec.failedCount || 0)),
    last_login_at: sec.lastLoginAt,
  }
}

export async function setupTeacherPassword(newPassword: string): Promise<{
  success: boolean
  recovery_code?: string
  last_login_at?: string | null
  session_token?: string
  error?: string
}> {
  if (SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase.rpc('setup_teacher_password', { new_password: newPassword })
    if (error) throw new Error(error.message)
    return data as {
      success: boolean
      recovery_code?: string
      last_login_at?: string | null
      session_token?: string
      error?: string
    }
  }

  const sec = getLocalSecurity()
  if (sec.hash) return { success: false, error: 'already_configured' }
  const hash = await sha256Hex(newPassword)
  const recovery = generateLocalRecoveryCode()
  const recoveryHash = await sha256Hex(recovery)
  const now = new Date().toISOString()
  const sessionToken = crypto.randomUUID()
  setLocalSecurity({
    ...sec,
    hash,
    recoveryHash,
    failedCount: 0,
    lockedUntil: null,
    lastLoginAt: now,
    sessionToken,
  })
  return { success: true, recovery_code: recovery, last_login_at: now, session_token: sessionToken }
}

export async function verifyTeacherLogin(inputPassword: string): Promise<TeacherLoginResult> {
  if (SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase.rpc('verify_teacher_login', { input_password: inputPassword })
    if (error) {
      throw new Error(
        error.message.includes('verify_teacher_login')
          ? 'فایل مهاجرت upgrade_v2.sql هنوز در Supabase اجرا نشده است.'
          : error.message
      )
    }
    return data as TeacherLoginResult
  }

  const sec = getLocalSecurity()
  const nowMs = Date.now()
  if (sec.lockedUntil && new Date(sec.lockedUntil).getTime() > nowMs) {
    return {
      success: false,
      locked_until: sec.lockedUntil,
      attempts_remaining: 0,
      last_login_at: sec.lastLoginAt,
    }
  }

  const cleanSec =
    sec.lockedUntil && new Date(sec.lockedUntil).getTime() <= nowMs
      ? { ...sec, failedCount: 0, lockedUntil: null }
      : { ...sec }

  if (!cleanSec.hash) {
    return {
      success: false,
      locked_until: null,
      attempts_remaining: 4,
      last_login_at: null,
      error: 'not_configured',
    }
  }

  const inputHash = await sha256Hex(inputPassword)
  if (inputHash === cleanSec.hash) {
    const prev = cleanSec.lastLoginAt
    const now = new Date().toISOString()
    const sessionToken = crypto.randomUUID()
    setLocalSecurity({
      ...cleanSec,
      failedCount: 0,
      lockedUntil: null,
      lastLoginAt: now,
      sessionToken,
    })
    return {
      success: true,
      locked_until: null,
      attempts_remaining: 4,
      last_login_at: now,
      previous_login_at: prev,
      session_token: sessionToken,
      has_recovery_code: Boolean(cleanSec.recoveryHash),
    }
  }

  const failedCount = (cleanSec.failedCount || 0) + 1
  const lockedUntil = failedCount >= 4 ? new Date(nowMs + 10 * 60 * 1000).toISOString() : null
  const attemptsRemaining = failedCount >= 4 ? 0 : 4 - failedCount
  setLocalSecurity({
    ...cleanSec,
    failedCount,
    lockedUntil,
  })
  return {
    success: false,
    locked_until: lockedUntil,
    attempts_remaining: attemptsRemaining,
    last_login_at: cleanSec.lastLoginAt,
  }
}

export async function changeTeacherPassword(
  currentPassword: string,
  newPassword: string
): Promise<{
  success: boolean
  error?: string
  locked_until?: string | null
  attempts_remaining?: number
}> {
  if (SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase.rpc('change_teacher_password', {
      current_password: currentPassword,
      new_password: newPassword,
    })
    if (error) throw new Error(error.message)
    return data as {
      success: boolean
      error?: string
      locked_until?: string | null
      attempts_remaining?: number
    }
  }

  const sec = getLocalSecurity()
  const nowMs = Date.now()
  if (sec.lockedUntil && new Date(sec.lockedUntil).getTime() > nowMs) {
    return { success: false, error: 'locked', locked_until: sec.lockedUntil, attempts_remaining: 0 }
  }
  const curHash = await sha256Hex(currentPassword)
  if (curHash !== sec.hash) {
    const failedCount = (sec.failedCount || 0) + 1
    const lockedUntil = failedCount >= 4 ? new Date(nowMs + 10 * 60 * 1000).toISOString() : null
    setLocalSecurity({ ...sec, failedCount, lockedUntil })
    return {
      success: false,
      error: 'invalid_current_password',
      locked_until: lockedUntil,
      attempts_remaining: failedCount >= 4 ? 0 : 4 - failedCount,
    }
  }
  const newHash = await sha256Hex(newPassword)
  setLocalSecurity({ ...sec, hash: newHash, failedCount: 0, lockedUntil: null })
  return { success: true }
}

export async function generateTeacherRecoveryCode(currentPassword: string): Promise<{
  success: boolean
  recovery_code?: string
  error?: string
  locked_until?: string | null
  attempts_remaining?: number
}> {
  if (SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase.rpc('generate_teacher_recovery_code', {
      current_password: currentPassword,
    })
    if (error) throw new Error(error.message)
    return data as {
      success: boolean
      recovery_code?: string
      error?: string
      locked_until?: string | null
      attempts_remaining?: number
    }
  }

  const sec = getLocalSecurity()
  const nowMs = Date.now()
  if (sec.lockedUntil && new Date(sec.lockedUntil).getTime() > nowMs) {
    return { success: false, error: 'locked', locked_until: sec.lockedUntil, attempts_remaining: 0 }
  }
  const curHash = await sha256Hex(currentPassword)
  if (curHash !== sec.hash) {
    const failedCount = (sec.failedCount || 0) + 1
    const lockedUntil = failedCount >= 4 ? new Date(nowMs + 10 * 60 * 1000).toISOString() : null
    setLocalSecurity({ ...sec, failedCount, lockedUntil })
    return {
      success: false,
      error: 'invalid_password',
      locked_until: lockedUntil,
      attempts_remaining: failedCount >= 4 ? 0 : 4 - failedCount,
    }
  }
  const recovery = generateLocalRecoveryCode()
  const recoveryHash = await sha256Hex(recovery)
  setLocalSecurity({ ...sec, recoveryHash, failedCount: 0, lockedUntil: null })
  return { success: true, recovery_code: recovery }
}

export async function recoverTeacherPassword(
  recoveryCode: string,
  newPassword: string
): Promise<{
  success: boolean
  recovery_code?: string
  last_login_at?: string | null
  session_token?: string
  error?: string
  locked_until?: string | null
  attempts_remaining?: number
}> {
  if (SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase.rpc('recover_teacher_password', {
      recovery_code: recoveryCode,
      new_password: newPassword,
    })
    if (error) throw new Error(error.message)
    return data as {
      success: boolean
      recovery_code?: string
      last_login_at?: string | null
      session_token?: string
      error?: string
      locked_until?: string | null
      attempts_remaining?: number
    }
  }

  const sec = getLocalSecurity()
  const nowMs = Date.now()
  if (sec.lockedUntil && new Date(sec.lockedUntil).getTime() > nowMs) {
    return { success: false, error: 'locked', locked_until: sec.lockedUntil, attempts_remaining: 0 }
  }
  if (!sec.recoveryHash) return { success: false, error: 'no_recovery_code' }

  const clean = recoveryCode.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
  const codeHash = await sha256Hex(clean)
  if (codeHash !== sec.recoveryHash) {
    const failedCount = (sec.failedCount || 0) + 1
    const lockedUntil = failedCount >= 4 ? new Date(nowMs + 10 * 60 * 1000).toISOString() : null
    setLocalSecurity({ ...sec, failedCount, lockedUntil })
    return {
      success: false,
      error: 'invalid_recovery_code',
      locked_until: lockedUntil,
      attempts_remaining: failedCount >= 4 ? 0 : 4 - failedCount,
    }
  }

  const newHash = await sha256Hex(newPassword)
  const nextRecovery = generateLocalRecoveryCode()
  const nextRecoveryHash = await sha256Hex(nextRecovery)
  const now = new Date().toISOString()
  const sessionToken = crypto.randomUUID()
  setLocalSecurity({
    ...sec,
    hash: newHash,
    recoveryHash: nextRecoveryHash,
    failedCount: 0,
    lockedUntil: null,
    lastLoginAt: now,
    sessionToken,
  })
  return {
    success: true,
    recovery_code: nextRecovery,
    last_login_at: now,
    session_token: sessionToken,
  }
}

export async function revokeTeacherSession(sessionToken: string): Promise<void> {
  if (SUPABASE_CONFIGURED && supabase && sessionToken) {
    await supabase.rpc('revoke_teacher_session', { session_token: sessionToken })
  }
}

export async function saveTexts(texts: SiteTexts, sessionToken?: string): Promise<void> {
  if (SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase.rpc('save_site_texts', {
      session_token: sessionToken || '',
      new_texts: texts,
    })
    if (error) throw new Error(error.message)
    if (data && !(data as { success?: boolean }).success) {
      throw new Error('نشست دبیر منقضی شده است؛ لطفاً دوباره وارد شوید.')
    }
    return
  }
  const sec = getLocalSecurity()
  setLocalSecurity({ ...sec, texts })
}

export async function uploadReferenceImage(file: File): Promise<string> {
  const compressed = await compressArtworkImage(file)
  if (SUPABASE_CONFIGURED && supabase) {
    const path = `references/${Date.now()}-${safeStorageFileName(compressed.file.name)}`
    const { error } = await supabase.storage.from('artwork').upload(path, compressed.file)
    if (error) throw new Error('آپلود نمونه کار ناموفق بود: ' + error.message)
    return supabase.storage.from('artwork').getPublicUrl(path).data.publicUrl
  }
  return fileToDataUrl(compressed.file)
}

export async function createAssignment(input: {
  title: string
  description: string
  grade: number
  deadline: string
  reference_image_url?: string
  teacher_tips?: string
  color_palette?: string[]
}): Promise<Assignment> {
  if (SUPABASE_CONFIGURED && supabase) {
    const payload = {
      title: input.title,
      description: input.description,
      grade: input.grade,
      deadline: input.deadline || null,
      reference_image_url: input.reference_image_url || '',
      teacher_tips: input.teacher_tips || '',
      color_palette: input.color_palette ?? [],
    }
    const { data, error } = await supabase.from('assignments').insert(payload).select().single()
    if (error) throw new Error(error.message)
    return data as Assignment
  }

  const row: Assignment = {
    id: crypto.randomUUID(),
    title: input.title,
    description: input.description,
    grade: input.grade,
    deadline: input.deadline || null,
    reference_image_url: input.reference_image_url || '',
    teacher_tips: input.teacher_tips || '',
    color_palette: input.color_palette ?? [],
    created_at: new Date().toISOString(),
  }
  const list = LS.get<Assignment[]>('assignments', [])
  LS.set('assignments', [row, ...list])
  return row
}

export async function updateAssignment(
  id: string,
  patch: Partial<Assignment>,
  previousReferenceImageUrl?: string
): Promise<Assignment> {
  if (SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase
      .from('assignments')
      .update({
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
        ...(patch.grade !== undefined ? { grade: patch.grade } : {}),
        ...(patch.deadline !== undefined ? { deadline: patch.deadline || null } : {}),
        ...(patch.reference_image_url !== undefined ? { reference_image_url: patch.reference_image_url } : {}),
        ...(patch.teacher_tips !== undefined ? { teacher_tips: patch.teacher_tips } : {}),
        ...(patch.color_palette !== undefined ? { color_palette: patch.color_palette } : {}),
      })
      .eq('id', id)
      .select()
      .single()
    if (error) throw new Error(error.message)

    if (
      previousReferenceImageUrl &&
      patch.reference_image_url !== undefined &&
      previousReferenceImageUrl !== patch.reference_image_url
    ) {
      await removeArtworkFromStorage(previousReferenceImageUrl, 'assignment reference replace')
    }
    return data as Assignment
  }

  const list = LS.get<Assignment[]>('assignments', [])
  let updated: Assignment | null = null
  const next = list.map((a) => {
    if (a.id !== id) return a
    updated = { ...a, ...patch }
    return updated
  })
  LS.set('assignments', next)
  if (!updated) throw new Error('تکلیف پیدا نشد')
  return updated
}

export async function deleteAssignment(id: string, referenceImageUrl?: string): Promise<void> {
  if (SUPABASE_CONFIGURED && supabase) {
    let urlToDelete = referenceImageUrl
    if (urlToDelete === undefined) {
      const { data } = await supabase
        .from('assignments')
        .select('reference_image_url')
        .eq('id', id)
        .maybeSingle()
      urlToDelete = (data as { reference_image_url?: string } | null)?.reference_image_url
    }
    const { error } = await supabase.from('assignments').delete().eq('id', id)
    if (error) throw new Error(error.message)
    await removeArtworkFromStorage(urlToDelete, 'assignment delete')
    return
  }
  LS.set('assignments', LS.get<Assignment[]>('assignments', []).filter((a) => a.id !== id))
}

export async function upsertClassRoster(
  grade: number,
  className: string,
  students: string[]
): Promise<ClassRoster> {
  const cleanClass = className.trim()
  const cleanStudents = Array.from(new Set(students.map((s) => s.trim()).filter(Boolean)))
  if (SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase
      .from('class_rosters')
      .upsert(
        {
          grade,
          class_name: cleanClass,
          students: cleanStudents,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'grade,class_name' }
      )
      .select()
      .single()
    if (error) throw new Error(error.message)
    return data as ClassRoster
  }

  const rosters = LS.get<ClassRoster[]>('rosters', DEFAULT_ROSTERS)
  const existing = rosters.find((r) => r.grade === grade && r.class_name === cleanClass)
  const row: ClassRoster = existing
    ? { ...existing, students: cleanStudents }
    : { id: crypto.randomUUID(), grade, class_name: cleanClass, students: cleanStudents }
  const next = existing
    ? rosters.map((r) => (r.id === existing.id ? row : r))
    : [...rosters, row]
  LS.set('rosters', next)
  return row
}

export async function deleteClassRoster(id: string): Promise<void> {
  if (SUPABASE_CONFIGURED && supabase) {
    const { error } = await supabase.from('class_rosters').delete().eq('id', id)
    if (error) throw new Error(error.message)
    return
  }
  const rosters = LS.get<ClassRoster[]>('rosters', DEFAULT_ROSTERS)
  LS.set('rosters', rosters.filter((r) => r.id !== id))
}

export async function submitHomework(input: {
  student_name: string
  grade: number
  class_name: string
  assignment_id: string
  assignment_title: string
  description: string
  file: File
  frame_style?: string
}): Promise<string> {
  const code = makeTrackingCode()
  let fileUrl = ''
  if (SUPABASE_CONFIGURED && supabase) {
    const path = `${code}/${Date.now()}-${safeStorageFileName(input.file.name)}`
    const { error } = await supabase.storage.from('artwork').upload(path, input.file)
    if (error) throw new Error('آپلود فایل ناموفق بود: ' + error.message)
    fileUrl = supabase.storage.from('artwork').getPublicUrl(path).data.publicUrl
  } else {
    fileUrl = input.file.type.startsWith('image/') ? await fileToDataUrl(input.file) : ''
  }

  const base = {
    tracking_code: code,
    student_name: input.student_name,
    grade: input.grade,
    class_name: input.class_name,
    assignment_id: input.assignment_id || null,
    assignment_title: input.assignment_title,
    file_url: fileUrl,
    file_name: input.file.name,
    file_mime: input.file.type,
    description: input.description,
    status: 'بررسی نشده',
    score: null,
    feedback: '',
    annotations: [],
    art_badges: [],
    frame_style: input.frame_style || 'بدون قاب',
    featured: false,
    archived: false,
  }

  if (SUPABASE_CONFIGURED && supabase) {
    const { error } = await supabase.from('submissions').insert(base)
    if (error) throw new Error(error.message)
    return code
  }

  const row: Submission = {
    id: crypto.randomUUID(),
    ...base,
    created_at: new Date().toISOString(),
  }
  LS.set('submissions', [row, ...LS.get<Submission[]>('submissions', [])])
  return code
}

export async function replaceSubmissionArtwork(input: {
  trackingCode: string
  oldFileUrl?: string
  file: File
  frameStyle?: string
}): Promise<Submission> {
  const code = input.trackingCode.trim().toUpperCase()
  let newFileUrl = ''

  if (SUPABASE_CONFIGURED && supabase) {
    let oldFileUrl = input.oldFileUrl
    if (!oldFileUrl) {
      const { data: existingSub } = await supabase
        .from('submissions')
        .select('file_url')
        .eq('tracking_code', code)
        .maybeSingle()
      oldFileUrl = (existingSub as { file_url?: string } | null)?.file_url
    }

    const path = `${code}/${Date.now()}-${safeStorageFileName(input.file.name)}`
    const { error: uploadErr } = await supabase.storage.from('artwork').upload(path, input.file)
    if (uploadErr) throw new Error('آپلود تصویر جدید ناموفق بود: ' + uploadErr.message)
    newFileUrl = supabase.storage.from('artwork').getPublicUrl(path).data.publicUrl

    const { data, error: rpcErr } = await supabase.rpc('replace_submission_artwork', {
      p_tracking_code: code,
      p_file_url: newFileUrl,
      p_file_name: input.file.name,
      p_file_mime: input.file.type,
      p_frame_style: input.frameStyle || null,
    })

    if (rpcErr || !data || !(data as { success?: boolean }).success) {
      // Roll back newly uploaded file if DB update failed
      await removeArtworkFromStorage(path, 'student re-upload rollback')
      const errCode = (data as { error?: string } | null)?.error
      if (errCode === 'already_reviewed') {
        throw new Error('این اثر قبلاً توسط دبیر بررسی شده و قابل جایگزینی نیست.')
      }
      throw new Error(rpcErr?.message || 'جایگزینی اثر ناموفق بود.')
    }

    const oldPath = extractArtworkStoragePath(oldFileUrl)
    if (oldPath && oldPath !== path) {
      await removeArtworkFromStorage(oldFileUrl, 'student pre-review re-upload cleanup')
    }

    const updated = (data as { submission: Submission }).submission
    return {
      ...updated,
      annotations: Array.isArray(updated.annotations) ? updated.annotations : [],
      art_badges: Array.isArray(updated.art_badges) ? updated.art_badges : [],
      frame_style: updated.frame_style || 'بدون قاب',
    }
  }

  newFileUrl = input.file.type.startsWith('image/') ? await fileToDataUrl(input.file) : ''
  const subs = LS.get<Submission[]>('submissions', [])
  let updatedRow: Submission | null = null
  const next = subs.map((s) => {
    if (s.tracking_code !== code) return s
    if (s.status !== 'بررسی نشده') {
      throw new Error('این اثر قبلاً توسط دبیر بررسی شده و قابل جایگزینی نیست.')
    }
    updatedRow = {
      ...s,
      file_url: newFileUrl,
      file_name: input.file.name,
      file_mime: input.file.type,
      frame_style: input.frameStyle || s.frame_style || 'بدون قاب',
    }
    return updatedRow
  })
  if (!updatedRow) throw new Error('کد پیگیری پیدا نشد.')
  LS.set('submissions', next)
  return updatedRow
}

export async function updateSubmission(id: string, patch: Partial<Submission>): Promise<void> {
  if (SUPABASE_CONFIGURED && supabase) {
    const { error } = await supabase.from('submissions').update(patch).eq('id', id)
    if (error) throw new Error(error.message)
    return
  }
  LS.set(
    'submissions',
    LS.get<Submission[]>('submissions', []).map((s) => (s.id === id ? { ...s, ...patch } : s))
  )
}

export async function deleteSubmissionPermanently(
  sub: Pick<Submission, 'id' | 'file_url'>
): Promise<void> {
  if (SUPABASE_CONFIGURED && supabase) {
    let urlToDelete = sub.file_url
    if (!urlToDelete) {
      const { data } = await supabase
        .from('submissions')
        .select('file_url')
        .eq('id', sub.id)
        .maybeSingle()
      urlToDelete = (data as { file_url?: string } | null)?.file_url || ''
    }

    const { error } = await supabase.from('submissions').delete().eq('id', sub.id)
    if (error) throw new Error(error.message)

    await removeArtworkFromStorage(urlToDelete, 'permanent submission delete')
    return
  }

  LS.set(
    'submissions',
    LS.get<Submission[]>('submissions', []).filter((s) => s.id !== sub.id)
  )
}

export async function trackByCode(code: string): Promise<Submission | null> {
  const c = code.trim().toUpperCase()
  if (!c) return null
  if (SUPABASE_CONFIGURED && supabase) {
    const { data, error } = await supabase
      .from('submissions')
      .select('*')
      .eq('tracking_code', c)
      .eq('archived', false)
      .maybeSingle()
    if (error || !data) return null
    const sub = data as Submission
    return {
      ...sub,
      annotations: Array.isArray(sub.annotations) ? sub.annotations : [],
      art_badges: Array.isArray(sub.art_badges) ? sub.art_badges : [],
      frame_style: sub.frame_style || 'بدون قاب',
    }
  }
  return (
    LS.get<Submission[]>('submissions', []).find((s) => s.tracking_code === c && !s.archived) ?? null
  )
}

// ---- Recent Tracking Codes (Student Browser Convenience) ----
export function getRecentTrackingCodes(): RecentTrackingItem[] {
  return LS.get<RecentTrackingItem[]>('recent-codes', [])
}

export function saveRecentTrackingCode(item: RecentTrackingItem): RecentTrackingItem[] {
  const existing = getRecentTrackingCodes().filter((x) => x.code !== item.code)
  const next = [item, ...existing].slice(0, 8)
  LS.set('recent-codes', next)
  return next
}

export function removeRecentTrackingCode(code: string): RecentTrackingItem[] {
  const next = getRecentTrackingCodes().filter((x) => x.code !== code)
  LS.set('recent-codes', next)
  return next
}

// ---- Quick Feedback Chips (Teacher Browser Convenience) ----
export function getQuickFeedbackChips(): string[] {
  const saved = LS.get<string[] | null>('quick-feedback-chips', null)
  return saved && saved.length > 0 ? saved : DEFAULT_QUICK_CHIPS
}

export function saveQuickFeedbackChips(chips: string[]): void {
  LS.set('quick-feedback-chips', chips)
}
