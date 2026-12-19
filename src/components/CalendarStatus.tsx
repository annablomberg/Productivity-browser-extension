import type { useActivityTracker } from '../useActivityTracker'
import './CalendarStatus.css'

const labels = {
  starting: 'Checking Google Calendar…',
  unlinked: 'Connect to log sessions and see your hours.',
  connecting: 'Connecting…',
  connectFailed: 'Google Calendar didn’t connect.',
  syncing: 'Syncing with Google Calendar…',
  connected: 'Google Calendar connected',
  offline: 'Offline',
  waiting: 'Sync delayed · Retrying automatically',
  auth: 'Google Calendar needs permission.',
  missing: 'Choose the account with your Activity Tracker calendar.',
  blocked: 'Calendar couldn’t sync all changes.',
  storage: 'Reopen the extension to load your calendar.',
}

export function CalendarStatus({ tracker }: { tracker: ReturnType<typeof useActivityTracker> }) {
  const { calendarId, status, lastSync, pendingCount } = tracker
  const busy = status === 'starting' || status === 'connecting' || status === 'syncing'
  const needsAuth = status === 'auth' || status === 'missing'
  const lastUpdated = lastSync ? new Date(lastSync).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : ''
  return (
    <div className="panel-section calendar-status" data-status={status}>
      <div role="status" aria-atomic="true">
        <span className="calendar-status__dot" aria-hidden="true" />
        {labels[status]}
        {pendingCount > 0 && (
          <span className="calendar-status__detail">{pendingCount} {pendingCount === 1 ? 'session' : 'sessions'} saved locally</span>
        )}
        {lastSync && !busy && status !== 'connected' && (
          <span className="calendar-status__detail">Last synced {lastUpdated}</span>
        )}
      </div>
      {(needsAuth || !calendarId) && status !== 'storage' && !busy ? (
        <button type="button" onClick={tracker.connect}>
          {calendarId ? 'Reconnect Google Calendar' : 'Connect Google Calendar'}
        </button>
      ) : calendarId && (
        <button type="button" className="secondary calendar-status__refresh" aria-label="Refresh Google Calendar"
          title={lastUpdated ? `Refresh · Last synced ${lastUpdated}` : 'Refresh Google Calendar'}
          disabled={busy || status === 'offline'} onClick={tracker.refresh}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 5v6h-6M4 19v-6h6M20 11a8 8 0 0 0-14-4M4 13a8 8 0 0 0 14 4" />
          </svg>
        </button>
      )}
    </div>
  )
}
