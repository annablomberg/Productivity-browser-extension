import { accessToken, authorizeCalendar, invalidateAccessToken } from './googleAuth'

export type Activity = { name: string; colorId: string }
export type CalendarColor = { id: string; name: string; hex: string }
export type DailyTotal = { name: string; colorId: string; milliseconds: number }
export type ActiveInterval = { start: number; end: number }

export const eventColors: CalendarColor[] = [
  { id: '1', name: 'Lavender', hex: '#a4bdfc' },
  { id: '2', name: 'Sage', hex: '#7ae7bf' },
  { id: '3', name: 'Grape', hex: '#dbadff' },
  { id: '4', name: 'Flamingo', hex: '#ff887c' },
  { id: '5', name: 'Banana', hex: '#fbd75b' },
  { id: '6', name: 'Tangerine', hex: '#ffb878' },
  { id: '7', name: 'Peacock', hex: '#46d6db' },
  { id: '8', name: 'Graphite', hex: '#e1e1e1' },
  { id: '9', name: 'Blueberry', hex: '#5484ed' },
  { id: '10', name: 'Basil', hex: '#51b749' },
  { id: '11', name: 'Tomato', hex: '#dc2127' },
]

const calendarKey = 'heartbloomCalendarId'
const api = 'https://www.googleapis.com/calendar/v3'
const propertyValueLimit = 1024
const intervalDataLimit = 30_000

class CalendarRequestError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'CalendarRequestError'
    this.status = status
  }
}

declare const chrome: {
  storage: {
    local: {
      get: (key: string) => Promise<Record<string, unknown>>
      set: (items: Record<string, unknown>) => Promise<void>
    }
  }
}

async function request<T>(path: string, options: RequestInit = {}, interactive = false): Promise<T> {
  let credential = await accessToken(interactive)
  let response: Response
  const send = (credential: string) => fetch(`${api}${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json', ...options.headers },
  })
  response = await send(credential)
  if (response.status === 401) {
    await invalidateAccessToken(credential)
    credential = await accessToken(interactive)
    response = await send(credential)
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new CalendarRequestError(response.status, body?.error?.message ?? `Google Calendar request failed (${response.status}).`)
  }
  return response.json() as Promise<T>
}

export async function savedCalendarId(): Promise<string | null> {
  if (typeof chrome === 'undefined' || !chrome.storage) return null
  const stored = await chrome.storage.local.get(calendarKey)
  return typeof stored[calendarKey] === 'string' ? stored[calendarKey] : null
}

export async function connectCalendar(): Promise<string> {
  await authorizeCalendar()
  const existing = await savedCalendarId()
  if (existing) {
    try {
      await request(`/calendars/${encodeURIComponent(existing)}`, {}, true)
      return existing
    } catch (error) {
      if (!(error instanceof CalendarRequestError) || error.status !== 404) throw error
    }
  }
  const calendar = await request<{ id: string }>('/calendars', {
    method: 'POST',
    body: JSON.stringify({ summary: 'Heartbloom Activity Tracker', description: 'Focused activity sessions logged by Heartbloom.' }),
  }, true)
  await chrome.storage.local.set({ [calendarKey]: calendar.id })
  return calendar.id
}

export async function loadEventColors(): Promise<CalendarColor[]> {
  const palette = await request<{ event: Record<string, { background: string }> }>('/colors')
  return Object.entries(palette.event).map(([id, color]) => ({
    id,
    name: eventColors.find((known) => known.id === id)?.name ?? `Color ${id}`,
    hex: color.background,
  }))
}

export async function saveSession(
  calendarId: string,
  activity: Activity,
  endTime: number,
  durationMs: number,
  sessionId: string,
  intervals: ActiveInterval[] | null = null,
) {
  const spans = intervals?.filter(({ start, end }) => end > start) ?? []
  if (spans.length === 0) spans.push({ start: endTime - durationMs, end: endTime })
  const properties = serializeIntervals(spans)
  const start = Math.min(...spans.map((span) => span.start))
  const end = Math.max(...spans.map((span) => span.end))
  const summary = `${activity.name} · ${formatFocusedTime(durationMs)} focused`
  const eventsPath = `/calendars/${encodeURIComponent(calendarId)}/events`

  const sessionEvent = (title: string, span: ActiveInterval, milliseconds: number, extra?: Record<string, string>) => ({
    summary: title,
    start: { dateTime: new Date(span.start).toISOString() },
    end: { dateTime: new Date(span.end).toISOString() },
    extendedProperties: { private: {
      heartbloom: 'activity-session',
      activityType: activity.name,
      durationMs: String(milliseconds),
      ...extra,
    } },
  })

  const insert = async (id: string, event: ReturnType<typeof sessionEvent>) => {
    const body = JSON.stringify({ ...event, id, colorId: activity.colorId, reminders: { useDefault: false } })
    try {
      await request(eventsPath, { method: 'POST', body }, true)
      return true
    } catch (error) {
      if (error instanceof CalendarRequestError && error.status === 409) return false
      if (error instanceof CalendarRequestError && error.status === 404) {
        throw new Error('This Google calendar is no longer available. Click Reconnect to create a new one.', { cause: error })
      }
      throw error
    }
  }

  const event = sessionEvent(summary, { start, end }, durationMs, properties)
  const created = await insert(sessionId, event)
  if (created || spans.length === 1) return

  const eventPath = `${eventsPath}/${encodeURIComponent(sessionId)}`
  const existing = await request<CalendarEvent>(eventPath, {}, true)
  const savedProperties = existing.extendedProperties?.private
  if (savedProperties?.activeIntervals !== undefined) {
    // The timer may have resumed after Google saved an event but the save response was lost.
    if (Number(savedProperties.durationMs) < durationMs) {
      await request(eventPath, {
        method: 'PATCH',
        headers: existing.etag ? { 'If-Match': existing.etag } : undefined,
        body: JSON.stringify(event),
      }, true)
    }
    return
  }

  for (let index = 1; index < spans.length; index += 1) {
    const span = spans[index]
    await insert(`${sessionId}${index.toString(32)}`, sessionEvent(activity.name, span, span.end - span.start))
  }
}

function formatFocusedTime(milliseconds: number): string {
  const minutes = Math.floor(milliseconds / 60_000)
  return minutes === 0 ? '<1 min' : `${minutes} min`
}

function serializeIntervals(spans: ActiveInterval[]): Record<string, string> {
  const serialized = JSON.stringify(spans)
  if (serialized.length > intervalDataLimit) {
    throw new Error('This session has too many pauses for one Google Calendar event.')
  }
 
  const properties: Record<string, string> = {}
  for (let offset = 0; offset < serialized.length; offset += propertyValueLimit) {
    const index = offset / propertyValueLimit
    const key = index === 0 ? 'activeIntervals' : `activeIntervals${index}`
    properties[key] = serialized.slice(offset, offset + propertyValueLimit)
  }
  return properties
}

type CalendarEvent = {
  etag?: string
  summary?: string
  colorId?: string
  start?: { dateTime?: string }
  end?: { dateTime?: string }
  extendedProperties?: { private?: Record<string, string | undefined> }
}

async function sessionEvents(calendarId: string, start: Date, end: Date, interactive: boolean): Promise<CalendarEvent[]> {
  const events: CalendarEvent[] = []
  let pageToken: string | undefined
  do {
    const query = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', maxResults: '2500' })
    if (pageToken) query.set('pageToken', pageToken)
    const page = await request<{ items?: CalendarEvent[]; nextPageToken?: string }>(
      `/calendars/${encodeURIComponent(calendarId)}/events?${query}`,
      {},
      interactive,
    )
    events.push(...(page.items ?? []).filter((event) => event.extendedProperties?.private?.heartbloom === 'activity-session'))
    pageToken = page.nextPageToken
  } while (pageToken)
  return events
}

function overlapMilliseconds(event: CalendarEvent, start: Date, end: Date): number {
  const properties = event.extendedProperties?.private
  let serialized = properties?.activeIntervals
  if (serialized === undefined) {
    const eventStart = Date.parse(event.start?.dateTime ?? '')
    const eventEnd = Date.parse(event.end?.dateTime ?? '')
    if (!Number.isFinite(eventStart) || !Number.isFinite(eventEnd)) return 0
    return Math.max(0, Math.min(eventEnd, end.getTime()) - Math.max(eventStart, start.getTime()))
  }

  for (let index = 1; properties?.[`activeIntervals${index}`] !== undefined; index += 1) {
    serialized += properties[`activeIntervals${index}`]
  }
  const parsed: unknown = JSON.parse(serialized)
  if (!Array.isArray(parsed)) return 0
  const windowStart = start.getTime()
  const windowEnd = end.getTime()
  return parsed.reduce((total: number, span: Partial<ActiveInterval> | null) => {
    if (typeof span?.start !== 'number' || typeof span.end !== 'number') return total
    return total + Math.max(0, Math.min(span.end, windowEnd) - Math.max(span.start, windowStart))
  }, 0)
}

export async function weeklyTotal(calendarId: string, interactive = false): Promise<number> {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - (start.getDay() + 6) % 7)
  const end = new Date(start)
  end.setDate(end.getDate() + 7)
  const events = await sessionEvents(calendarId, start, end, interactive)
  return events.reduce((total, event) => total + overlapMilliseconds(event, start, end), 0)
}

export async function todayTotals(calendarId: string, interactive = false): Promise<DailyTotal[]> {
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  const totals = new Map<string, DailyTotal>()
  for (const event of await sessionEvents(calendarId, start, end, interactive)) {
    const duration = overlapMilliseconds(event, start, end)
    if (duration === 0) continue
    const name = event.extendedProperties?.private?.activityType ?? event.summary ?? 'Activity'
    const previous = totals.get(name)
    totals.set(name, { name, colorId: event.colorId ?? previous?.colorId ?? '1', milliseconds: (previous?.milliseconds ?? 0) + duration })
  }
  return [...totals.values()].sort((a, b) => b.milliseconds - a.milliseconds)
}
