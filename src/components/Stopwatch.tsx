import { useEffect, useState } from 'react'
import type { ActiveInterval, Activity } from '../calendar/calendar'
import type { PendingSession } from '../calendar/sync'
import { SevenSegmentTime } from './SevenSegmentTime'

type TimerState = {
  accumulatedMs: number
  startedAt: number | null
  activity: Activity | null
  sessionId: string | null
  intervals: ActiveInterval[] | null
}

type Props = {
  activity: Activity
  calendarId: string | null
  onSessionChange: (activity: Activity | null) => void
  onRunningChange: (isRunning: boolean) => void
  onFinish: (session: PendingSession, reset: Record<string, unknown>) => Promise<void>
  onMessage: (message: string) => void
}

type StorageChange = { newValue?: unknown }

declare const chrome: {
  storage: {
    local: {
      get: (key: string) => Promise<Record<string, unknown>>
      set: (items: Record<string, unknown>) => Promise<void>
    }
    onChanged: {
      addListener: (listener: (changes: Record<string, StorageChange>, area: string) => void) => void
      removeListener: (listener: (changes: Record<string, StorageChange>, area: string) => void) => void
    }
  }
}

const storageKey = 'stopwatch'
const initialState: TimerState = { accumulatedMs: 0, startedAt: null, activity: null, sessionId: null, intervals: [] }

function isTimerState(value: unknown): value is TimerState {
  if (typeof value !== 'object' || value === null) return false
  const timer = value as Partial<TimerState>
  return typeof timer.accumulatedMs === 'number' && Number.isFinite(timer.accumulatedMs) &&
    (timer.startedAt === null || (typeof timer.startedAt === 'number' && Number.isFinite(timer.startedAt)))
}

function normalizeTimer(value: TimerState): TimerState {
  return {
    accumulatedMs: value.accumulatedMs,
    startedAt: value.startedAt,
    activity: value.activity && typeof value.activity.name === 'string' && typeof value.activity.colorId === 'string' ? value.activity : null,
    sessionId: typeof value.sessionId === 'string' ? value.sessionId : null,
    intervals: Array.isArray(value.intervals) ? value.intervals.filter((interval) =>
      typeof interval.start === 'number' && Number.isFinite(interval.start) &&
      typeof interval.end === 'number' && Number.isFinite(interval.end) && interval.end > interval.start,
    ) : null,
  }
}

function elapsedTime(timer: TimerState, now: number) {
  return timer.accumulatedMs + (timer.startedAt === null ? 0 : Math.max(0, now - timer.startedAt))
}

function formatTime(milliseconds: number) {
  const totalSeconds = Math.floor(milliseconds / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds / 60) % 60)
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':')
}

export function Stopwatch({ activity, calendarId, onSessionChange, onRunningChange, onFinish, onMessage }: Props) {
  const extensionStorage = typeof chrome !== 'undefined' ? chrome.storage : undefined
  const [timer, setTimer] = useState<TimerState>(initialState)
  const [ready, setReady] = useState(!extensionStorage)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    if (!extensionStorage) return
    let active = true
    const onChanged = (changes: Record<string, StorageChange>, area: string) => {
      if (area === 'local' && isTimerState(changes[storageKey]?.newValue)) {
        const next = normalizeTimer(changes[storageKey].newValue)
        setTimer(next)
        onSessionChange(next.activity)
        setNow(Date.now())
      }
    }
    extensionStorage.onChanged.addListener(onChanged)
    extensionStorage.local.get(storageKey).then((items) => {
      if (active && isTimerState(items[storageKey])) {
        const next = normalizeTimer(items[storageKey])
        setTimer(next)
        onSessionChange(next.activity)
      }
    }).catch(() => { if (active) onMessage('Reopen the timer to restore your session.') }).finally(() => {
      if (active) setReady(true)
    })
    return () => {
      active = false
      extensionStorage.onChanged.removeListener(onChanged)
    }
  }, [extensionStorage, onSessionChange, onMessage])

  useEffect(() => {
    if (timer.startedAt === null) return
    const interval = window.setInterval(() => setNow(Date.now()), 250)
    return () => window.clearInterval(interval)
  }, [timer.startedAt])

  useEffect(() => {
    if (ready) onRunningChange(timer.startedAt !== null)
  }, [ready, timer.startedAt, onRunningChange])

  const save = async (next: TimerState) => {
    await extensionStorage?.local.set({ [storageKey]: next })
    setTimer(next)
    onSessionChange(next.activity)
    setNow(Date.now())
  }

  const start = async () => {
    if (!ready || busy || timer.startedAt !== null) return
    if (!calendarId) return
    const selected = timer.activity ?? { name: activity.name.trim(), colorId: activity.colorId }
    if (!selected.name) return
    onMessage('')
    try {
      await save({ ...timer, activity: selected, sessionId: timer.sessionId ?? crypto.randomUUID().replaceAll('-', ''), startedAt: Date.now() })
    } catch { onMessage('Try starting the timer again.') }
  }

  const pause = async () => {
    if (!ready || busy || timer.startedAt === null) return
    try {
      const pausedAt = Date.now()
      await save({
        ...timer,
        accumulatedMs: elapsedTime(timer, pausedAt),
        startedAt: null,
        intervals: timer.intervals && timer.startedAt !== null
          ? [...timer.intervals, { start: timer.startedAt, end: pausedAt }]
          : timer.intervals,
      })
    } catch { onMessage('The timer is still running. Try pausing again.') }
  }

  const stop = async () => {
    if (!ready || busy) return
    const endTime = Date.now()
    const durationMs = elapsedTime(timer, endTime)
    if (durationMs < 1000) {
      await save(initialState).catch(() => onMessage('Try stopping the timer again.'))
      return
    }
    const selectedActivity = timer.activity ?? { name: activity.name.trim(), colorId: activity.colorId }
    if (!calendarId || !selectedActivity.name) { onMessage('Connect Google Calendar and select an activity before stopping.'); return }
    setBusy(true)
    onMessage('')
    const intervals = [...(timer.intervals ?? [])]
    if (timer.intervals && timer.startedAt !== null) intervals.push({ start: timer.startedAt, end: endTime })
    if (!intervals.length) intervals.push({ start: endTime - durationMs, end: endTime })
    const session = {
      ...selectedActivity,
      id: timer.sessionId ?? crypto.randomUUID().replaceAll('-', ''),
      endTime, durationMs, intervals,
    }
    try {
      await onFinish(session, { [storageKey]: initialState })
      setTimer(initialState)
      onSessionChange(null)
      setNow(endTime)
    } catch {
      const stopped = { accumulatedMs: durationMs, startedAt: null, activity: selectedActivity, sessionId: session.id, intervals }
      setTimer(stopped)
      onSessionChange(selectedActivity)
      await extensionStorage?.local.set({ [storageKey]: stopped }).catch(() => undefined)
      onMessage('Couldn’t save locally. Keep this window open and try Stop and save again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel" aria-label="Activity timer">
      <SevenSegmentTime value={formatTime(elapsedTime(timer, now))} label="Elapsed time" />
      <div className="control-row">
        <button type="button" onClick={() => void start()} disabled={!ready || busy || timer.startedAt !== null || !calendarId || !(timer.activity ?? activity).name}>Start</button>
        <button type="button" onClick={() => void pause()} disabled={!ready || busy || timer.startedAt === null}>Pause</button>
        <button type="button" onClick={() => void stop()} disabled={!ready || busy || elapsedTime(timer, now) === 0}>Stop and save</button>
      </div>
    </section>
  )
}

export default Stopwatch
