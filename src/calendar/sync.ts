import {
  activityTotals, CalendarRequestError, connectCalendar, eventColors, loadEventColors,
  savedCalendarId, saveSession, timeWindow, weeklySessions,
  type ActivityTotal, type CalendarColor, type LoggedSession,
} from './calendar.ts'
import { AuthorizationRequired } from './googleAuth.ts'

declare const chrome: {
  storage: { local: {
    get: (key: string) => Promise<Record<string, unknown>>
    set: (items: Record<string, unknown>) => Promise<void>
  } }
}

export type PendingSession = LoggedSession & { durationMs: number; endTime: number }

type CalendarData = {
  sessions: LoggedSession[]
  pending: PendingSession[]
  lastSync: number | null
}

type Status = 'starting' | 'unlinked' | 'connecting' | 'connectFailed' | 'syncing' | 'connected'
  | 'offline' | 'waiting' | 'auth' | 'missing' | 'blocked' | 'storage'

type Snapshot = {
  calendarId: string | null
  status: Status
  totals: Map<string, ActivityTotal> | null
  pendingCount: number
  lastSync: number | null
  colors: CalendarColor[]
}

const pollMs = 5 * 60_000
const retryDelays = [2_000, 8_000, 30_000]
const emptyData: CalendarData = { sessions: [], pending: [], lastSync: null }

function failureStatus(error: unknown): Status {
  if (!navigator.onLine) return 'offline'
  if (error instanceof RangeError) return 'blocked'
  if (error instanceof AuthorizationRequired) return 'auth'
  if (error instanceof CalendarRequestError) {
    if (error.status === 401) return 'auth'
    if (error.status === 404) return 'missing'
    if (error.status === 403 && !/limit|quota/i.test(error.reason ?? '')) return 'auth'
    if (error.status < 500 && ![403, 408, 412, 429].includes(error.status)) return 'blocked'
  }
  return 'waiting'
}

function withLocalSessions(remote: LoggedSession[], local: LoggedSession[]) {
  const ids = new Set(remote.map((session) => session.id))
  return [...remote, ...local.filter((session) => !ids.has(session.id))]
}

// One instance for the lifetime of the extension window, independent of routing.
export class CalendarSync {
  private snapshot: Snapshot = {
    calendarId: null, status: 'starting', totals: null, pendingCount: 0, lastSync: null, colors: eventColors,
  }
  private data = emptyData
  private listeners = new Set<() => void>()
  private running = false
  private queued = false
  private retry = 0
  private retryTimer?: number
  private lastAttempt = 0
  private active = false

  getSnapshot = () => this.snapshot

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private publish(changes: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...changes }
    for (const listener of this.listeners) listener()
  }

  private showData(data: CalendarData) {
    this.data = data
    const { lastSync, pending, sessions } = data
    const now = new Date()
    const { start, end } = timeWindow(now)
    const currentWeek = lastSync !== null && lastSync >= +start && lastSync < +end
    const totals = activityTotals(withLocalSessions(sessions, pending), now)
    this.publish({ lastSync, pendingCount: pending.length, totals: currentWeek || totals.size ? totals : null })
  }

  // Never hold the storage lock across a network request. A second stop can
  // append to the queue while an earlier batch is in flight.
  private async dataFor(id: string, update?: (data: CalendarData) => CalendarData, extra = {}) {
    const key = `heartbloomSync:${id}`
    return navigator.locks.request(key, async () => {
      const stored = await chrome.storage.local.get(key)
      const current = (stored[key] as CalendarData | undefined) ?? emptyData
      const next = update ? update(current) : current
      if (update) await chrome.storage.local.set({ ...extra, [key]: next })
      if (id === this.snapshot.calendarId) this.showData(next)
      return next
    })
  }

  finish = async (session: PendingSession, reset: Record<string, unknown>) => {
    const id = this.snapshot.calendarId
    if (!id) throw new Error('No calendar selected.')
    // Commit the stopped session and timer reset in the same local write.
    await this.dataFor(id, (data) => ({
      ...data, pending: [...data.pending.filter((item) => item.id !== session.id), session],
    }), reset)
    if (this.running) this.queued = true
    else this.refresh()
  }

  start = () => {
    this.active = true
    let disposed = false
    const restore = async () => {
      try {
        const id = await savedCalendarId()
        if (disposed) return
        if (!id) { this.publish({ status: 'unlinked' }); return }
        this.publish({ calendarId: id })
        await this.dataFor(id)
        if (!disposed) this.refresh()
      } catch {
        if (!disposed) this.publish({ status: 'storage' })
      }
    }
    void restore()
    const onReturn = () => {
      if (document.hidden || !this.snapshot.calendarId) return
      this.showData(this.data)
      if (Date.now() - this.lastAttempt >= 30_000) this.refresh()
    }
    const offline = () => {
      if (this.snapshot.calendarId) this.publish({ status: 'offline' })
    }
    const poll = window.setInterval(this.refresh, pollMs)
    window.addEventListener('focus', onReturn)
    window.addEventListener('online', this.refresh)
    window.addEventListener('offline', offline)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      disposed = true
      this.active = false
      window.clearInterval(poll)
      window.clearTimeout(this.retryTimer)
      window.removeEventListener('focus', onReturn)
      window.removeEventListener('online', this.refresh)
      window.removeEventListener('offline', offline)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }

  refresh = () => { void this.run(false) }
  connect = () => { void this.run(true) }

  private async run(interactive: boolean) {
    if (this.running || (!interactive && !this.snapshot.calendarId)) return
    window.clearTimeout(this.retryTimer)
    this.lastAttempt = Date.now()
    this.showData(this.data)
    if (!navigator.onLine) { this.publish({ status: 'offline' }); return }

    this.running = true
    try {
      let id = this.snapshot.calendarId
      if (interactive) {
        const chooseAccount = this.snapshot.status === 'missing'
        this.publish({ status: 'connecting' })
        id = await connectCalendar(chooseAccount)
        this.publish({ calendarId: id })
      }
      if (!id) return
      this.publish({ status: 'syncing' })
      await this.synchronize(id)
      this.retry = 0
      const status = this.data.pending.length && !this.queued ? 'blocked' : 'connected'
      this.publish({ status: navigator.onLine ? status : 'offline' })
      if (this.snapshot.colors === eventColors) {
        void loadEventColors().then((colors) => this.publish({ colors })).catch(() => undefined)
      }
    } catch (error) {
      let status = failureStatus(error)
      if (!this.snapshot.calendarId) status = 'connectFailed'
      else if (this.snapshot.status === 'connecting' && status === 'waiting'
        && !(error instanceof CalendarRequestError) && !(error instanceof TypeError)) {
        status = 'auth'
      }
      this.publish({ status })
      if (this.active && status === 'waiting' && this.retry < retryDelays.length) {
        const delay = retryDelays[this.retry++] * (1 + Math.random() * 0.25)
        this.retryTimer = window.setTimeout(this.refresh, delay)
      }
    } finally {
      this.running = false
      if (this.queued) {
        this.queued = false
        this.refresh()
      }
    }
  }

  private async synchronize(id: string) {
    const { pending } = await this.dataFor(id)
    const uploaded: PendingSession[] = []
    for (const session of pending) {
      try {
        await saveSession(id, session, session.endTime, session.durationMs, session.id, session.intervals)
      } catch (error) {
        // A bad event must not prevent other valid sessions from syncing.
        if (failureStatus(error) === 'blocked') continue
        throw error
      }
      uploaded.push(session)
      await this.dataFor(id, (data) => ({
        ...data,
        pending: data.pending.filter((item) => item.id !== session.id),
        sessions: withLocalSessions(data.sessions, [session]),
      }))
    }
    const range = timeWindow()
    const remote = await weeklySessions(id, range)
    await this.dataFor(id, (data) => ({
      ...data,
      sessions: withLocalSessions(remote, uploaded),
      lastSync: Date.now(),
    }))
  }
}

export const calendarSync = new CalendarSync()
