import { useEffect, useState } from 'react'
import { activityKey, activityTotals, savedCalendarId, type Activity, type ActivityTotal } from './calendar/calendar'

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
  const [calendarId, setCalendarId] = useState<string | null>(null)
  const [totals, setTotals] = useState<Map<string, ActivityTotal> | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [request, setRequest] = useState({ interactive: false })

  useEffect(() => {
    let active = true
    Promise.all([loadLibrary(), savedCalendarId()]).then(([saved, id]) => {
      if (!active) return
      setLibrary(saved)
      setCalendarId(id)
      if (!id) setLoading(false)
    }).catch(() => {
      if (!active) return
      setError('Reopen the extension to load your activities.')
      setLoading(false)
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!calendarId) return
    let active = true
    activityTotals(calendarId, request.interactive).then((result) => {
      if (active) setTotals(result)
    }).catch(() => {
      if (active) setError('Refresh to try loading your hours again.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [calendarId, request])

  function refresh(interactive = false) {
    setLoading(true)
    setError('')
    setRequest({ interactive })
  }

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
    calendarId, connect: (id: string) => {
      setCalendarId(id)
      refresh()
    },
    totals, refresh, loading, error: saveError || error,
  }
}
