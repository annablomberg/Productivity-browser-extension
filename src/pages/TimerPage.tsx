import { useState } from 'react'
import type { Activity } from '../calendar/calendar'
import { ActivityPicker } from '../components/ActivityPicker'
import { Plant } from '../components/Plant'
import Stopwatch from '../components/Stopwatch'
import { useActivityTracker } from '../useActivityTracker'

export function TimerPage() {
  const tracker = useActivityTracker()
  const [lockedActivity, setLockedActivity] = useState<Activity | null>(null)
  const [message, setMessage] = useState('')
  const [isRunning, setIsRunning] = useState<boolean | null>(null)

  return (
    <>
      <h1>Productivity timer</h1>
      <Plant isRunning={isRunning} />
      <Stopwatch
        activity={tracker.selected ?? { name: '', colorId: '2' }}
        calendarId={tracker.calendarId}
        onSessionChange={setLockedActivity}
        onRunningChange={setIsRunning}
        onSaved={() => tracker.refresh()}
        onMessage={setMessage}
      />
      <ActivityPicker
        tracker={tracker}
        lockedActivity={lockedActivity}
        message={message}
        onMessage={setMessage}
      />
    </>
  )
}
