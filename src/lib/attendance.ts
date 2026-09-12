import { format, parseISO, getDaysInMonth, startOfWeek, endOfWeek } from 'date-fns'
import { UserSettings, AttendanceRecord } from '@/types'

export function getTodayString(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

export function getCurrentTime(): string {
  return format(new Date(), 'HH:mm')
}

export function formatTime(time: string): string {
  if (!time) return '—'
  const [h, m] = time.split(':').map(Number)
  const ampm = h >= 12 ? 'PM' : 'AM'
  const hour = h % 12 || 12
  return `${hour}:${m.toString().padStart(2, '0')} ${ampm}`
}

export function formatCurrency(amount: number, currency: string = '₱'): string {
  return `${currency}${amount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function maskCurrency(formatted: string): string {
  // Matches digits but preserves everything else like ₱ , .
  return formatted.replace(/\d/g, '-')
}

export function isRestDay(date: string, settings: UserSettings): boolean {
  if (!settings.fixedRestDays) return false
  const d = parseISO(date)
  return settings.restDays?.includes(d.getDay()) || false
}

export function isHoliday(date: string, settings: UserSettings): boolean {
  return settings.holidays?.includes(date) || false
}

export function getWorkingDaysInMonth(year: number, month: number, settings: UserSettings): string[] {
  const days: string[] = []
  const total = getDaysInMonth(new Date(year, month))
  for (let d = 1; d <= total; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    if (!isRestDay(dateStr, settings) && !isHoliday(dateStr, settings)) {
      days.push(dateStr)
    }
  }
  return days
}

/**
 * Weekday-pattern rest-day match — deliberately independent of the `fixedRestDays` toggle.
 * That toggle only controls whether the calendar auto-shades rest days without a record; RDOT
 * detection needs to honor a configured weekly pattern (Settings > Rest Days) even if someone
 * has that toggle set to "Flexible / Manual", since the pattern itself (e.g. "always Fri & Sun")
 * is what tells us a given date is meant to be a day off.
 */
function matchesRestDayPattern(date: string, settings: UserSettings): boolean {
  if (!settings.restDays || settings.restDays.length === 0) return false
  const d = parseISO(date)
  return settings.restDays.includes(d.getDay())
}

/** How many days per week this account is expected to work (used to auto-detect RDOT overflow days). */
export function getWorkDaysPerWeek(settings: UserSettings): number {
  if (settings.restDays && settings.restDays.length > 0) return 7 - settings.restDays.length
  return settings.workDaysPerWeek ?? 5
}

/**
 * Counts "regular" worked days in the same Mon–Sun week as `date` (excluding `date` itself) —
 * i.e. days that count toward the weekly work-days quota. Days matching the rest-day weekday
 * pattern, manually-marked rest days, and holidays never count toward the quota, since they're
 * not part of the normal work week to begin with.
 * When `onlyBefore` is true, only counts days chronologically earlier than `date` in that week
 * (used when there's no known weekly pattern at all — this singles out only the day(s) that come
 * after the quota was already met, instead of flagging every day once the week's total crosses
 * the threshold).
 */
export function countRegularWorkDaysInWeek(date: string, records: AttendanceRecord[], settings: UserSettings, onlyBefore: boolean = false): number {
  const target = parseISO(date)
  const weekStart = startOfWeek(target, { weekStartsOn: 1 })
  const weekEnd = endOfWeek(target, { weekStartsOn: 1 })
  return records.filter((r) => {
    if (r.date === date || !r.timeIn || r.isRestDay || r.isHoliday) return false
    if (matchesRestDayPattern(r.date, settings)) return false
    const d = parseISO(r.date)
    if (d < weekStart || d > weekEnd) return false
    if (onlyBefore && d >= target) return false
    return true
  }).length
}

/**
 * Whether working `date` should be treated as RDOT (rest day overtime) — an extra day worked
 * beyond the account's normal weekly quota.
 * - With a configured Rest Days pattern (Settings > Rest Days has at least one day checked):
 *   only the date(s) matching that pattern qualify, and only once the other regular days that
 *   week already meet the weekly quota (so it's a true bonus day). This applies the pattern
 *   regardless of the Fixed/Flexible toggle — see `matchesRestDayPattern`.
 * - With no pattern configured at all: no day is predetermined as "off", so any day worked
 *   after the quota is already met earlier that week (chronologically) qualifies.
 */
export function isRestDayOvertime(date: string, records: AttendanceRecord[], settings: UserSettings): boolean {
  const workDaysPerWeek = getWorkDaysPerWeek(settings)
  const hasPattern = !!settings.restDays && settings.restDays.length > 0
  if (hasPattern) {
    if (!matchesRestDayPattern(date, settings)) return false
    return countRegularWorkDaysInWeek(date, records, settings) >= workDaysPerWeek
  }
  return countRegularWorkDaysInWeek(date, records, settings, true) >= workDaysPerWeek
}

export function formatDuration(hours: number): string {
  if (hours <= 0) return '0mns'
  const h = Math.floor(hours)
  const m = Math.round((hours - h) * 60)
  
  if (h === 0) return `${m}mns`
  if (m === 0) return `${h}hr`
  return `${h}hr ${m}mns`
}
