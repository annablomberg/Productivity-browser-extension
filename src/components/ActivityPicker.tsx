import { useEffect, useRef, useState, type CSSProperties, type Ref } from 'react'
import { activityKey, connectCalendar, eventColors, loadEventColors, type Activity, type CalendarColor } from '../calendar/calendar'
import { goalHint, parseGoalHours } from '../goalHours'
import type { useActivityTracker } from '../useActivityTracker'
import './ActivityPicker.css'

type Props = {
  tracker: ReturnType<typeof useActivityTracker>
  lockedActivity: Activity | null
  message: string
  onMessage: (message: string) => void
}

function formatTime(milliseconds: number) {
  const totalSeconds = Math.floor(milliseconds / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds / 60) % 60)
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':')
}

type ColorProps = {
  colors: CalendarColor[]
  value: string
  onChange: (id: string) => void
  disabled?: boolean
}

function ColorPicker({ colors, value, onChange, disabled }: ColorProps) {
  const selectedColor = colors.find((color) => color.id === value)
  return (
    <label className="field">
      Google Calendar color
      <span className="activity-picker__color">
        <select
          className="field__control"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
        >
          {colors.map((color) => (
            <option key={color.id} value={color.id} style={{ '--swatch': color.hex } as CSSProperties}>
              {color.name}
            </option>
          ))}
        </select>
        <span className="activity-picker__swatch" style={{ backgroundColor: selectedColor?.hex }} aria-hidden="true" />
      </span>
    </label>
  )
}

type AddProps = Pick<Props, 'tracker' | 'onMessage'> & { colors: CalendarColor[]; disabled: boolean; buttonRef: Ref<HTMLButtonElement> }

function AddActivity({ tracker, colors, disabled, onMessage, buttonRef }: AddProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const goalInput = useRef<HTMLInputElement>(null)
  const [colorId, setColorId] = useState('2')
  const [nameHint, setNameHint] = useState('')
  const [invalidGoal, setInvalidGoal] = useState(false)

  const addActivity = () => {
    if (disabled) return
    const name = nameInput.current?.value.trim() ?? ''
    const goalHours = parseGoalHours(goalInput.current?.value ?? '')
    const duplicate = tracker.activities.some((item) => activityKey(item.name) === activityKey(name))
    if (!name || duplicate) {
      setNameHint(duplicate ? 'Choose a different name.' : 'Give your activity a name.')
      nameInput.current?.focus()
      return
    }
    if (goalHours === null) {
      setInvalidGoal(true)
      goalInput.current?.focus()
      return
    }
    tracker.add({ name, colorId, goalHours })
    onMessage('')
    dialog.current?.close()
  }

  return (
    <>
      <button type="button" className="activity-picker__add" ref={buttonRef} aria-haspopup="dialog" disabled={disabled} onClick={() => {
        setNameHint('')
        setInvalidGoal(false)
        setColorId('2')
        if (nameInput.current) nameInput.current.value = ''
        if (goalInput.current) goalInput.current.value = ''
        dialog.current?.showModal()
      }}>
        <span aria-hidden="true">+</span> Add activity
      </button>
      <dialog className="activity-dialog" ref={dialog} aria-labelledby="add-activity-title">
        <form className="panel" noValidate onSubmit={(event) => { event.preventDefault(); addActivity() }}>
          <h2 id="add-activity-title">Add activity</h2>
          <div className="field">
            <label htmlFor="activity-name">Activity name</label>
            <input id="activity-name" className="field__control" ref={nameInput} onChange={() => setNameHint('')}
              aria-invalid={!!nameHint} aria-describedby={nameHint ? 'activity-name-hint' : undefined}
              placeholder="e.g. Programming" maxLength={80} required autoFocus />
            {nameHint && <span className="field__hint" id="activity-name-hint" role="status">{nameHint}</span>}
          </div>
          <ColorPicker colors={colors} value={colorId} onChange={setColorId} />
          <div className="field">
            <label htmlFor="activity-goal">Weekly goal (hours)</label>
            <input id="activity-goal" className="field__control" ref={goalInput} onChange={() => setInvalidGoal(false)}
              aria-invalid={invalidGoal} aria-describedby={invalidGoal ? 'activity-goal-hint' : undefined}
              inputMode="decimal" placeholder="Optional" />
            {invalidGoal && <span className="field__hint" id="activity-goal-hint" role="status">{goalHint}</span>}
          </div>
          <div className="control-row">
            <button type="button" className="secondary" onClick={() => dialog.current?.close()}>Cancel</button>
            <button type="submit" disabled={disabled}>Save activity</button>
          </div>
        </form>
      </dialog>
    </>
  )
}

export function ActivityPicker({ tracker, lockedActivity, message, onMessage }: Props) {
  const { calendarId, activities, selected, totals } = tracker
  const value = lockedActivity ?? selected
  const disabled = !!lockedActivity || !tracker.ready
  const [colors, setColors] = useState<CalendarColor[]>(eventColors)
  const [connecting, setConnecting] = useState(false)
  const deleteDialog = useRef<HTMLDialogElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const today = activities.map((activity) => ({
    ...activity, milliseconds: totals?.get(activityKey(activity.name))?.todayMs ?? 0,
  })).filter((item) => item.milliseconds > 0).sort((a, b) => b.milliseconds - a.milliseconds)

  useEffect(() => {
    if (!calendarId) return
    let active = true
    void loadEventColors().then((result) => { if (active) setColors(result) }).catch(() => undefined)
    return () => { active = false }
  }, [calendarId])

  const connect = async () => {
    setConnecting(true)
    onMessage('')
    try {
      tracker.connect(await connectCalendar())
    } catch {
      onMessage('Calendar didn’t connect. Try again when you’re ready.')
    } finally {
      setConnecting(false)
    }
  }

  return (
    <section className="panel" aria-label="Activity and Google Calendar">
      <div className="activity-picker">
        <div className="activity-picker__fields">
          <label className="field">
            Activity
            <select
              className="field__control"
              value={value?.name ?? ''}
              onChange={(event) => {
                const name = event.currentTarget.value
                if (!name && selected) {
                  event.currentTarget.value = selected.name
                  deleteDialog.current?.showModal()
                  return
                }
                tracker.select(name)
                onMessage('')
              }}
              disabled={disabled || activities.length === 0}
            >
              {!value && <option value="" disabled>Select activity</option>}
              {lockedActivity && !activities.some((item) => item.name === lockedActivity.name) &&
                <option value={lockedActivity.name}>{lockedActivity.name}</option>}
              {activities.map(({ name }) => <option key={name} value={name}>{name}</option>)}
              {selected && !disabled && (
                <>
                  <hr />
                  <option className="activity-picker__delete" value="">Delete activity</option>
                </>
              )}
            </select>
          </label>
          {value && (
            <ColorPicker colors={colors} value={value.colorId} disabled={disabled}
              onChange={(id) => selected && tracker.update({ ...selected, colorId: id })} />
          )}
        </div>
        <AddActivity buttonRef={addButton} tracker={tracker} colors={colors} disabled={disabled} onMessage={onMessage} />
        <dialog className="activity-dialog" ref={deleteDialog} aria-labelledby="delete-title" aria-describedby="delete-description">
          <div className="panel">
            <h2 id="delete-title">Delete “{selected?.name}”?</h2>
            <p id="delete-description">This removes the goal and hides the activity’s stats. Calendar events and total weekly hours stay the same.</p>
            <div className="control-row">
              <button type="button" className="secondary" autoFocus onClick={() => deleteDialog.current?.close()}>Cancel</button>
              <button type="button" className="danger" disabled={disabled || !selected} onClick={() => {
                if (!selected) return
                deleteDialog.current?.close()
                tracker.remove(selected.name)
                onMessage('')
                if (activities.length === 1) addButton.current?.focus()
              }}>Delete activity</button>
            </div>
          </div>
        </dialog>
      </div>
      {lockedActivity && <p className="panel-note">Stop and save to change activities.</p>}
      <div className="panel-section activity-calendar">
        <span>{calendarId ? 'Google Calendar connected' : 'Connect Google Calendar to log sessions.'}</span>
        <button type="button" className={calendarId ? 'secondary' : undefined} onClick={() => void connect()} disabled={connecting}>
          {connecting ? 'Connecting…' : calendarId ? 'Reconnect' : 'Connect Google Calendar'}
        </button>
      </div>
      {message && <p className="panel-note" role="status">{message}</p>}
      {tracker.error && <p className="panel-note" role="status">{tracker.error}</p>}
      {calendarId && (
        <div className="panel-section activity-panel__totals">
          <div className="panel-heading">
            <h2>Today’s activities</h2>
            <button type="button" className="secondary" onClick={() => tracker.refresh(true)} disabled={tracker.loading}>Refresh</button>
          </div>
          {tracker.loading && <p role="status">Loading tracked hours…</p>}
          {totals && today.length === 0 && <p>No activity to show today.</p>}
          <ul>{today.map((total) => (
            <li key={total.name}>
              <span className="activity-picker__swatch" style={{ backgroundColor: colors.find((color) => color.id === total.colorId)?.hex }} aria-hidden="true" />
              <span>{total.name}</span>
              <strong>{formatTime(total.milliseconds)}</strong>
            </li>
          ))}</ul>
        </div>
      )}
    </section>
  )
}
