import { useEffect, useState, useSyncExternalStore } from 'react'
import { activityKey, type Activity } from './calendar/calendar'
import { calendarSync } from './calendar/sync'

type Preset = Activity & { goalHours?: number }
type Library = { presets: Preset[]; selected: string; hidden: string[] }

const libraryKey = 'heartbloomActivities'
const draftKey = 'heartbloomActivityDraft'
const emptyLibrary: Library = { presets: [], selected: '', hidden: [] }

declare const chrome: {
  storage: { local: {
    get: (key: string) => Promise<Record<string, unknown>>
    set: (items: Record<string, unknown>) => Promise<void>
  } }
}

const storage = typeof chrome !== 'undefined' ? chrome.storage?.local : undefined

async function loadLibrary(): Promise<Library> {
  if (!storage) return JSON.parse(localStorage.getItem(libraryKey) ?? 'null') ?? emptyLibrary
  const saved = (await storage.get(libraryKey))[libraryKey] as Library | undefined
  if (saved) return saved

  const draft = (await storage.get(draftKey))[draftKey] as Partial<Activity> | undefined
  if (typeof draft?.name !== 'string' || !draft.name.trim()) return emptyLibrary
  const name = draft.name.trim()
  return { presets: [{ name, colorId: draft.colorId ?? '2' }], selected: name, hidden: [] }
}

export function useActivityTracker() {
  const [library, setLibrary] = useState<Library | null>(null)
  const sync = useSyncExternalStore(calendarSync.subscribe, calendarSync.getSnapshot)
  const { totals } = sync
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')

  useEffect(() => {
    let active = true
    loadLibrary().then((saved) => {
      if (active) setLibrary(saved)
    }).catch(() => {
      if (active) setError('Reopen the extension to load your activities.')
    })
    return () => { active = false }
  }, [])

  // Include older free-text sessions until the user explicitly removes them.
  const { presets, selected, hidden } = library ?? emptyLibrary
  const activities = [...presets]
  const known = new Set([...hidden, ...presets.map(({ name }) => activityKey(name))])
  for (const [key, { name, colorId }] of totals ?? []) {
    if (!known.has(key)) activities.push({ name, colorId })
  }

  async function save(next: Library) {
    if (!library) return
    setLibrary(next)
    setSaveError('')
    try {
      if (storage) await storage.set({ [libraryKey]: next })
      else localStorage.setItem(libraryKey, JSON.stringify(next))
    } catch {
      setLibrary((current) => current === next ? library : current)
      setSaveError('Your changes weren’t saved. Please try again.')
    }
  }

  function add(activity: Preset) {
    const key = activityKey(activity.name)
    void save({ presets: [...activities, activity], selected: activity.name, hidden: hidden.filter((item) => item !== key) })
  }

  function remove(name: string) {
    void save({
      presets: activities.filter((item) => item.name !== name),
      selected: selected === name ? '' : selected,
      hidden: [...hidden, activityKey(name)],
    })
  }

  function update(activity: Preset) {
    void save({ presets: activities.map((item) => item.name === activity.name ? activity : item), selected, hidden })
  }

  return {
    activities, selected: activities.find((item) => item.name === selected),
    ready: library !== null, add, remove, update,
    select: (name: string) => void save({ presets: activities, selected: name, hidden }),
    ...sync,
    loading: sync.status === 'starting' || sync.status === 'syncing',
    connect: calendarSync.connect,
    refresh: calendarSync.refresh,
    finish: calendarSync.finish,
    error: saveError || error,
  }
}
