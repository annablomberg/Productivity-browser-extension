import { accessToken, invalidateAccessToken } from './googleAuth.ts'

export type Activity = { name: string; colorId: string }
export type CalendarColor = { id: string; name: string; hex: string }
export type ActivityTotal = Activity & { weekMs: number; todayMs: number }

export function activityKey(name: string) {
  return name.trim().toLowerCase()
}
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

export class CalendarRequestError extends Error {
  status: number
  reason?: string

  constructor(status: number, message: string, reason?: string) {
    super(message)
    this.name = 'CalendarRequestError'
    this.status = status
    this.reason = reason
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

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let credential = await accessToken()
  let response: Response
  const send = (credential: string) => fetch(`${api}${path}`, {
    ...options,
    signal: AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${credential}`, 'Content-Type': 'application/json', ...options.headers },
  })
  response = await send(credential)
  if (response.status === 401) {
    await invalidateAccessToken(credential)
    credential = await accessToken()
    response = await send(credential)
    if (response.status === 401) await invalidateAccessToken(credential)
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string; errors?: { reason?: string }[] } } | null
    throw new CalendarRequestError(response.status, body?.error?.message ?? `Google Calendar request failed (${response.status}).`, body?.error?.errors?.[0]?.reason)
  }
  return response.json() as Promise<T>
}

export async function savedCalendarId(): Promise<string | null> {
  if (typeof chrome === 'undefined' || !chrome.storage) return null
  const stored = await chrome.storage.local.get(calendarKey)
  return typeof stored[calendarKey] === 'string' ? stored[calendarKey] : null
}

export async function connectCalendar(chooseAccount = false): Promise<string> {
  const existing = await savedCalendarId()
  await accessToken(true, chooseAccount || !existing)
  if (existing) {
    // A different Google account can also produce a 404. Never redirect queued
    // sessions to a new calendar just because the original is inaccessible.
    await request(`/calendars/${encodeURIComponent(existing)}`)
    return existing
  }
  const calendar = await request<{ id: string }>('/calendars', {
    method: 'POST',
    body: JSON.stringify({ summary: 'Heartbloom Activity Tracker', description: 'Focused activity sessions logged by Heartbloom.' }),
  })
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
      await request(eventsPath, { method: 'POST', body })
      return true
    } catch (error) {
      if (error instanceof CalendarRequestError && error.status === 409) return false
      throw error
    }
  }

  const event = sessionEvent(summary, { start, end }, durationMs, properties)
  const created = await insert(sessionId, event)
  if (created || spans.length === 1) return

  const eventPath = `${eventsPath}/${encodeURIComponent(sessionId)}`
  const existing = await request<CalendarEvent>(eventPath, {})
  const savedProperties = existing.extendedProperties?.private
  if (savedProperties?.activeIntervals !== undefined) {
    // The timer may have resumed after Google saved an event but the save response was lost.
    if (Number(savedProperties.durationMs) < durationMs) {
      await request(eventPath, {
        method: 'PATCH',
        headers: existing.etag ? { 'If-Match': existing.etag } : undefined,
        body: JSON.stringify(event),
      })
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
    throw new RangeError('This session has too many pauses for one Google Calendar event.')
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
  id?: string
  etag?: string
  summary?: string
  colorId?: string
  start?: { dateTime?: string }
  end?: { dateTime?: string }
  extendedProperties?: { private?: Record<string, string | undefined> }
}

async function sessionEvents(calendarId: string, start: Date, end: Date): Promise<CalendarEvent[]> {
  const events: CalendarEvent[] = []
  let pageToken: string | undefined
  do {
    const query = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', maxResults: '2500' })
    if (pageToken) query.set('pageToken', pageToken)
    const page = await request<{ items?: CalendarEvent[]; nextPageToken?: string }>(
      `/calendars/${encodeURIComponent(calendarId)}/events?${query}`,
    )
    events.push(...(page.items ?? []).filter((event) => event.extendedProperties?.private?.heartbloom === 'activity-session'))
    pageToken = page.nextPageToken
  } while (pageToken)
  return events
}

export type LoggedSession = Activity & { id: string; intervals: ActiveInterval[] }

function eventIntervals(event: CalendarEvent): ActiveInterval[] {
  const properties = event.extendedProperties?.private
  let serialized = properties?.activeIntervals
  if (serialized === undefined) {
    const start = Date.parse(event.start?.dateTime ?? '')
    const end = Date.parse(event.end?.dateTime ?? '')
    return end > start ? [{ start, end }] : []
  }
  for (let index = 1; properties?.[`activeIntervals${index}`] !== undefined; index += 1) {
    serialized += properties[`activeIntervals${index}`]
  }
  const parsed: unknown = JSON.parse(serialized)
  if (!Array.isArray(parsed)) return []
  return parsed.filter((span) => Number.isFinite(span?.start) && Number.isFinite(span?.end) && span.end > span.start)
}

export function timeWindow(now = new Date()) {
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(today.getDate() + 1)
  const start = new Date(today)
  start.setDate(start.getDate() - (start.getDay() + 6) % 7)
  const end = new Date(start)
  end.setDate(end.getDate() + 7)
  return { start, end, today, tomorrow }
}

export async function weeklySessions(calendarId: string, range: ReturnType<typeof timeWindow>): Promise<LoggedSession[]> {
  const events = await sessionEvents(calendarId, range.start, range.end)
  return events.map((event) => ({
    id: event.id ?? '',
    name: event.extendedProperties?.private?.activityType?.trim() || event.summary?.trim() || 'Activity',
    colorId: event.colorId ?? '1',
    intervals: eventIntervals(event),
  }))
}

export function activityTotals(sessions: LoggedSession[], now = new Date()) {
  const { start, end, today, tomorrow } = timeWindow(now)
  const totals = new Map<string, ActivityTotal>()
  for (const { name, colorId, intervals } of sessions) {
    const key = activityKey(name)
    const total = totals.get(key) ?? { name, colorId, weekMs: 0, todayMs: 0 }
    for (const span of intervals) {
      total.weekMs += Math.max(0, Math.min(span.end, +end) - Math.max(span.start, +start))
      total.todayMs += Math.max(0, Math.min(span.end, +tomorrow) - Math.max(span.start, +today))
    }
    if (total.weekMs > 0) totals.set(key, total)
  }
  return totals
}
