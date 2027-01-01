import type { DateValue, RuntimeValue } from './types.ts'

const DAY = 86_400_000

export function calendarDay(timestamp: number): number {
  const d = new Date(timestamp)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY
}

export function workdays(start: RuntimeValue, end: RuntimeValue, holidays: RuntimeValue[]): number {
  if (start.kind !== 'date' || end.kind !== 'date') throw new Error('workdays expects two dates')
  const a = calendarDay(start.timestamp)
  const b = calendarDay(end.timestamp)
  const first = Math.min(a, b)
  const last = Math.max(a, b)
  const weekday = (day: number) => ![0, 6].includes(new Date(day * DAY).getUTCDay())
  const weeks = Math.floor((last - first + 1) / 7)
  let count = weeks * 5
  for (let day = first + 7 * weeks; day <= last; day++) if (weekday(day)) count++
  const excluded = new Set(holidays.map(value => {
    if (value.kind !== 'date') throw new Error('Holidays must be dates')
    return calendarDay(value.timestamp)
  }))
  for (const day of excluded) if (day >= first && day <= last && weekday(day)) count--
  return a > b ? -count : count
}

const aliases: Record<string, string> = {
  berlin: 'Europe/Berlin', copenhagen: 'Europe/Copenhagen', london: 'Europe/London',
  tokyo: 'Asia/Tokyo', new_york: 'America/New_York', los_angeles: 'America/Los_Angeles',
  paris: 'Europe/Paris', sydney: 'Australia/Sydney', singapore: 'Asia/Singapore',
  zurich: 'Europe/Zurich', vienna: 'Europe/Vienna', dubai: 'Asia/Dubai', utc: 'UTC',
}
function clock(zone: string) {
  const name = Object.hasOwn(aliases, zone.toLowerCase()) ? aliases[zone.toLowerCase()] : zone
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: name, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  })
  return (time: number) => {
    const parts = Object.fromEntries(fmt.formatToParts(time).map(part => [part.type, part.value]))
    return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute
  }
}

// Resolve a wall clock against offsets on both sides of any DST transition.
export function convertClock(source: string, now: Date): RuntimeValue {
  const [, date, hour, minute, from, to] = source.match(/^(?:(\d{4}-\d\d-\d\d)[T ])?(\d{1,2}):(\d\d)\s+(\S+)\s+to\s+(\S+)$/i)!
  const local = clock(from!)
  const day = date ?? local(now.getTime()).slice(0, 10)
  const wall = day + 'T' + hour!.padStart(2, '0') + ':' + minute
  const nominal = Date.parse(wall + 'Z')
  if (!Number.isFinite(nominal)) throw new Error('Invalid date or time')
  const offsets = [-DAY, 0, DAY].map(delta => {
    const probe = nominal + delta
    return Date.parse(local(probe) + 'Z') - probe
  })
  const matches = [...new Set(offsets)].map(offset => nominal - offset)
    .filter(time => local(time) === wall)
  if (matches.length !== 1) throw new Error(matches.length ? 'Ambiguous local time' : 'Invalid or skipped local time')
  const result = clock(to!)(matches[0]!)
  const showDate = date || result.slice(0, 10) !== day
  return { kind: 'zoned', text: (showDate ? result.replace('T', ' ') : result.slice(11)) + ' ' + to }
}

export function shiftCalendar(date: Date, symbol: string, amount: number): void {
  if (symbol === 'day' || symbol === 'week') {
    date.setDate(date.getDate() + amount * (symbol === 'week' ? 7 : 1))
    return
  }
  const day = date.getDate()
  date.setDate(1)
  date.setMonth(date.getMonth() + amount * (symbol === 'year' ? 12 : 1))
  const last = new Date(date.getTime())
  last.setMonth(last.getMonth() + 1, 0)
  date.setDate(Math.min(day, last.getDate()))
}
