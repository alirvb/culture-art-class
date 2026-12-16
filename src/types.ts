export type Annotation = {
  id: string
  x: number
  y: number
  note: string
}

export type FrameStyle =
  | 'بدون قاب'
  | 'قاب چوبی کلاسیک'
  | 'قاب مشکی مدرن'
  | 'پاسپارتو سفید گالری'

export const FRAME_STYLES: Array<{
  id: FrameStyle
  label: string
  subtitle: string
}> = [
  { id: 'بدون قاب', label: 'بدون قاب', subtitle: 'نمایش تمام‌صفحه و خام اثر' },
  { id: 'قاب چوبی کلاسیک', label: 'قاب چوبی کلاسیک', subtitle: 'چوب گرم کارگاهی با لبه کلاسیک' },
  { id: 'قاب مشکی مدرن', label: 'قاب مشکی مدرن', subtitle: 'قاب مینیمال و کنتراست بالا' },
  { id: 'پاسپارتو سفید گالری', label: 'پاسپارتو سفید گالری', subtitle: 'حاشیه موزه‌ای برای نمایشگاه' },
]

export const ART_BADGES = [
  'خلاقیت برتر',
  'رنگ‌آمیزی حرفه‌ای',
  'ظرافت اجرا',
  'ایده نو',
] as const

export type ArtBadge = (typeof ART_BADGES)[number]

export type Assignment = {
  id: string
  title: string
  description: string
  grade: number
  deadline: string | null
  reference_image_url?: string
  teacher_tips?: string
  color_palette?: string[]
  created_at: string
}

export type Submission = {
  id: string
  tracking_code: string
  student_name: string
  grade: number
  class_name: string
  assignment_id: string | null
  assignment_title: string
  file_url: string
  file_name: string
  file_mime: string
  description: string
  status: string
  score: number | null
  feedback: string
  annotations: Annotation[]
  art_badges?: string[]
  frame_style?: string
  featured: boolean
  archived: boolean
  created_at: string
}

export type ClassRoster = {
  id: string
  grade: number
  class_name: string
  students: string[]
  created_at?: string
}

export type TeacherAuthStatus = {
  has_password: boolean
  has_recovery_code: boolean
  locked_until: string | null
  attempts_remaining: number
  last_login_at: string | null
}

export type TeacherLoginResult = {
  success: boolean
  locked_until: string | null
  attempts_remaining: number
  last_login_at: string | null
  previous_login_at?: string | null
  session_token?: string
  has_recovery_code?: boolean
  error?: string
}

export type RecentTrackingItem = {
  code: string
  studentName: string
  assignmentTitle: string
  grade: number
  className: string
  createdAt: string
}

export type SiteTexts = Record<string, string>

export const DEFAULT_TEXTS: SiteTexts = {
  site_title: 'نگارخانه و کارگاه هنر',
  site_subtitle: 'کارگاه خلاقیت پایه‌های هفتم، هشتم و نهم',
  home_title: 'تکالیف و کارگاه درس فرهنگ و هنر',
  home_guide:
    'تکلیف‌های فعال کلاس در پایین همین صفحه قرار دارند. تکلیف خودت را انتخاب کن، عکس اثرت را بفرست و بعد از بررسی دبیر، نمره و بازخوردت را ببین.',
  home_submit_button: 'ارسال تکلیف جدید',
  home_wall_button: 'دیوار آثار منتخب',
  assignments_title: 'تکالیف فعال کارگاه',
  submit_title: 'ارسال گام‌به‌گام اثر هنری',
  submit_success: 'اثر هنری شما با موفقیت ثبت شد!',
  submit_success_hint:
    'کد پیگیری یا تصویر رسید QR را نگه دارید؛ با آن می‌توانید وضعیت بررسی، نمره، نشان‌های هنری و یادداشت‌های دبیر را ببینید.',
  wall_title: 'دیوار آثار منتخب',
  wall_text: 'آثار برگزیده هنرجویان در قاب‌های نمایشگاهی — الهام‌بخش کلاس فرهنگ و هنر.',
  track_title: 'پیگیری وضعیت اثر',
  track_hint: 'کد پیگیری را وارد کنید یا از کدهای اخیر خودتان یکی را انتخاب کنید.',
  footer_text: 'نگارخانه و کارگاه هنر — ویژه هنرجویان پایه‌های هفتم، هشتم و نهم',
}

export const SITE_TEXT_LABELS: Record<string, string> = {
  site_title: 'عنوان اصلی سایت در نوار بالا',
  site_subtitle: 'زیرعنوان سایت',
  home_title: 'تیتر بخش خوشامدگویی صفحه خانه',
  home_guide: 'توضیح راهنمای صفحه خانه',
  home_submit_button: 'متن دکمه ارسال تکلیف در خانه',
  home_wall_button: 'متن دکمه دیوار آثار در خانه',
  assignments_title: 'تیتر فهرست تکالیف فعال',
  submit_title: 'تیتر صفحه ارسال تکلیف',
  submit_success: 'پیام موفقیت بعد از ارسال اثر',
  submit_success_hint: 'راهنمای نگهداری کد پیگیری',
  wall_title: 'تیتر دیوار آثار منتخب',
  wall_text: 'توضیح کوتاه دیوار آثار منتخب',
  track_title: 'تیتر صفحه پیگیری اثر',
  track_hint: 'راهنمای صفحه پیگیری اثر',
  footer_text: 'متن پاورقی پایین صفحات',
}

export function normalizeFrameStyle(style?: string | null): FrameStyle {
  if (!style) return 'بدون قاب'
  if (style === 'قاب چوبی کلاسیک' || style === 'wood' || style === 'classic_wood') {
    return 'قاب چوبی کلاسیک'
  }
  if (style === 'قاب مشکی مدرن' || style === 'black' || style === 'modern_black') {
    return 'قاب مشکی مدرن'
  }
  if (style === 'پاسپارتو سفید گالری' || style === 'passepartout' || style === 'gallery_passepartout') {
    return 'پاسپارتو سفید گالری'
  }
  return 'بدون قاب'
}

export function gradeLabel(grade: number): string {
  if (grade === 7) return 'هفتم'
  if (grade === 8) return 'هشتم'
  if (grade === 9) return 'نهم'
  return String(grade)
}

export function isUngradedStatus(status?: string | null): boolean {
  return !status || status === 'بررسی نشده' || status === 'در انتظار بررسی'
}

export function statusDisplayLabel(status?: string | null): string {
  if (isUngradedStatus(status)) return 'در انتظار بررسی'
  return status || 'در انتظار بررسی'
}
