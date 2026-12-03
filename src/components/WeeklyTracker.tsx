import { useEffect, useRef, useState } from 'react'
import { savedCalendarId, weeklyTotal } from '../calendar/calendar'
import { CatAnimation } from './CatAnimation'
import { SevenSegmentTime } from './SevenSegmentTime'
import './WeeklyTracker.css'

const goalKey = 'heartbloomWeeklyGoalHours'

declare const chrome: {
  storage: { local: {
    get: (key: string) => Promise<Record<string, unknown>>
    set: (items: Record<string, unknown>) => Promise<void>
  } }
}

function formatHours(milliseconds: number): string {
  const minutes = Math.floor(milliseconds / 60_000)
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

export function WeeklyTracker() {
  const [calendarId, setCalendarId] = useState<string | null>(null)
  const [goalHours, setGoalHours] = useState<number | null>(null)
  const [goalError, setGoalError] = useState('')
  const goalRef = useRef<HTMLDivElement>(null)
  const [workedMs, setWorkedMs] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const [id, stored] = await Promise.all([
          savedCalendarId(),
          typeof chrome === 'undefined' || !chrome.storage?.local
            ? Promise.resolve({} as Record<string, unknown>)
            : chrome.storage.local.get(goalKey),
        ])
        if (!active) return
        setCalendarId(id)
        const savedGoal = stored[goalKey]
        if (typeof savedGoal === 'number' && Number.isFinite(savedGoal) && savedGoal > 0) {
          setGoalHours(savedGoal)
          if (goalRef.current && document.activeElement !== goalRef.current) goalRef.current.textContent = String(savedGoal)
        }
        if (id) {
          const milliseconds = await weeklyTotal(id)
          if (active) setWorkedMs(milliseconds)
        }
      } catch (cause) {
        if (active) setError(`Could not load weekly time: ${cause instanceof Error ? cause.message : String(cause)}`)
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [])

  const refresh = async () => {
    if (!calendarId) return
    setLoading(true)
    setError('')
    try {
      setWorkedMs(await weeklyTotal(calendarId, true))
    } catch (cause) {
      setError(`Could not refresh weekly time: ${cause instanceof Error ? cause.message : String(cause)}`)
    } finally {
      setLoading(false)
    }
  }

  const saveGoal = () => {
    const value = goalRef.current?.textContent?.trim() ?? ''
    const normalized = value.replace(',', '.')
    const hours = Number(normalized)
    if (value !== '' && (!/^\d+(?:[.,]\d+)?$/.test(value) || !Number.isFinite(hours) || hours <= 0)) {
      setGoalError('Enter a positive number of hours, such as 40 or 37.5.')
      return
    }
    setGoalError('')
    setGoalHours(value === '' ? null : hours)
    if (goalRef.current) goalRef.current.textContent = value === '' ? '' : String(hours)
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      void chrome.storage.local.set({ [goalKey]: value === '' ? null : hours })
        .catch((cause) => setError(`Could not save goal: ${cause instanceof Error ? cause.message : String(cause)}`))
    }
  }

  const percent = goalHours === null || workedMs === null
    ? null
    : Math.floor((workedMs / (goalHours * 3_600_000)) * 100)
  let catState: 'stress' | 'walk' | 'dance' = 'walk'
  if (percent !== null && percent < 50) catState = 'stress'
  if (percent !== null && percent >= 100) catState = 'dance'

  return (
    <>
      <CatAnimation state={catState} />
      <section className="weekly-tracker" aria-label="Weekly tracker">
        <div className="weekly-tracker__heading">
          <h2>This week · Mon–Sun</h2>
          <button type="button" onClick={() => void refresh()} disabled={!calendarId || loading}>Refresh</button>
        </div>
        <SevenSegmentTime value={formatHours(workedMs ?? 0)} label="Hours worked this week" />
        <span className="weekly-tracker__unit">hours : minutes worked</span>
        <div className="weekly-tracker__goal">
          <span id="weekly-goal-label">Weekly goal (hours)</span>
          <div
            ref={goalRef}
            className="weekly-tracker__goal-edit"
            role="textbox"
            aria-labelledby="weekly-goal-label"
            aria-invalid={goalError !== ''}
            aria-multiline="false"
            contentEditable="plaintext-only"
            suppressContentEditableWarning
            spellCheck={false}
            onInput={() => setGoalError('')}
            onBlur={saveGoal}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                event.currentTarget.blur()
              }
            }}
          />
        </div>
        {goalError && <p className="weekly-tracker__error" role="alert">{goalError}</p>}
        {percent !== null && <p className="weekly-tracker__progress">{percent}% of your weekly goal</p>}
        {!calendarId && !loading && <p className="weekly-tracker__note">Connect Google Calendar on the timer page to see your tracked hours.</p>}
        {loading && <p className="weekly-tracker__note" role="status">Loading tracked hours…</p>}
        {error && <p className="weekly-tracker__error" role="alert">{error}</p>}
      </section>
    </>
  )
}
