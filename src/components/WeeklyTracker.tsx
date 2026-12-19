import { useEffect, useId, useState } from 'react'
import { activityKey, eventColors } from '../calendar/calendar'
import { parseGoalHours, goalHint } from '../goalHours'
import { useActivityTracker } from '../useActivityTracker'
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

function goalPercent(workedMs?: number, goalHours?: number) {
  if (workedMs === undefined || !goalHours) return null
  return Math.floor((workedMs / (goalHours * 3_600_000)) * 100)
}

type GoalProps = {
  activity?: string
  hours?: number
  onSave: (hours?: number) => void
}

function GoalField({ activity, hours, onSave }: GoalProps) {
  const id = useId()
  const [invalid, setInvalid] = useState(false)
  return (
    <div className="field">
      <label htmlFor={id}>{activity ? 'Goal (hours)' : 'Weekly goal (hours)'}</label>
      <input
        id={id}
        aria-describedby={invalid ? `${id}-hint` : undefined}
        key={hours ?? 'empty'}
        className="field__control"
        aria-label={activity ? `Goal (hours) for ${activity}` : undefined}
        aria-invalid={invalid}
        inputMode="decimal"
        defaultValue={hours ?? ''}
        placeholder="Optional"
        onChange={() => setInvalid(false)}
        onBlur={(event) => {
          const value = parseGoalHours(event.target.value)
          setInvalid(value === null)
          if (value === null) return
          event.target.value = String(value ?? '')
          if (value !== hours) onSave(value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
      {invalid && <span className="field__hint" id={`${id}-hint`} role="status">{goalHint}</span>}
    </div>
  )
}

function WeeklyActivities({ tracker }: { tracker: ReturnType<typeof useActivityTracker> }) {
  const { activities, totals } = tracker
  return (
    <section className="panel" aria-labelledby="weekly-activities-title">
      <div className="panel-heading">
        <h2 id="weekly-activities-title">This week by activity</h2>
      </div>
      {tracker.ready && !tracker.loading && !activities.length && <p>Add an activity on the timer page to set its weekly goal.</p>}
      {activities.map((activity) => {
        const { name, colorId, goalHours } = activity
        const workedMs = totals ? totals.get(activityKey(name))?.weekMs ?? 0 : undefined
        const percent = goalPercent(workedMs, goalHours)
        return (
          <div className="panel-section weekly-activity" key={name}>
            <div className="weekly-activity__summary">
              <strong>
                <span className="weekly-activity__swatch" style={{ backgroundColor: eventColors.find((color) => color.id === colorId)?.hex }} />
                {name}
              </strong>
              <span>{workedMs === undefined ? '—' : `${formatHours(workedMs)} worked`}</span>
              {percent !== null && (
                <>
                  <progress aria-label={`Weekly progress for ${name}`} max={100} value={Math.min(percent, 100)} />
                  <span>{percent}% of goal</span>
                </>
              )}
            </div>
            <GoalField activity={name} hours={goalHours} onSave={(hours) => tracker.update({ ...activity, goalHours: hours })} />
          </div>
        )
      })}
    </section>
  )
}

export function WeeklyTracker() {
  const tracker = useActivityTracker()
  const { calendarId, loading, totals } = tracker
  const workedMs = totals ? [...totals.values()].reduce((sum, item) => sum + item.weekMs, 0) : undefined
  const [goalHours, setGoalHours] = useState<number>()
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return
    chrome.storage.local.get(goalKey).then((stored) => {
      const hours = stored[goalKey]
      if (active && typeof hours === 'number' && Number.isFinite(hours) && hours > 0) setGoalHours(hours)
    }).catch(() => { if (active) setError('Reopen the tracker to load your goal.') })
    return () => { active = false }
  }, [])

  const saveGoal = (hours?: number) => {
    setGoalHours(hours)
    setError('')
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      void chrome.storage.local.set({ [goalKey]: hours ?? null })
        .catch(() => {
          setGoalHours(goalHours)
          setError('Your goal wasn’t saved. Please try again.')
        })
    }
  }

  const percent = goalPercent(workedMs, goalHours)
  let catState: 'stress' | 'walk' | 'dance' = 'walk'
  if (percent !== null && percent < 50) catState = 'stress'
  if (percent !== null && percent >= 100) catState = 'dance'

  return (
    <>
      <CatAnimation state={catState} />
      <section className="panel" aria-label="Weekly tracker">
        <div className="panel-heading">
          <h2>This week · Mon–Sun</h2>
          <button type="button" className="secondary" onClick={() => tracker.refresh(true)} disabled={!calendarId || loading}>Refresh</button>
        </div>
        <SevenSegmentTime value={formatHours(workedMs ?? 0)} label="Hours worked this week" />
        <span>hours : minutes worked</span>
        <GoalField hours={goalHours} onSave={saveGoal} />
        {percent !== null && <p>{percent}% of your weekly goal</p>}
        {!calendarId && !loading && <p>Connect Google Calendar on the timer page to see your tracked hours.</p>}
        {loading && <p role="status">Loading tracked hours…</p>}
        {(tracker.error || error) && <p className="panel-note" role="status">{tracker.error || error}</p>}
      </section>
      <WeeklyActivities tracker={tracker} />
    </>
  )
}
