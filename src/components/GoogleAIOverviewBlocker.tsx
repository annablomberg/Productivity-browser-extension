import { useEffect, useState } from 'react'
import { BlockerSetting } from './BlockerSetting'

declare const chrome: {
  storage: {
    local: {
      get: (key: string) => Promise<Record<string, unknown>>
      set: (items: Record<string, unknown>) => Promise<void>
    }
    onChanged: {
      addListener: (listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void) => void
      removeListener: (listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void) => void
    }
  }
}

const storageKey = 'googleAiOverviewsBlocked'

export function GoogleAIOverviewBlocker() {
  const [blocked, setBlocked] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const available = typeof chrome !== 'undefined' && !!chrome.storage?.local

  useEffect(() => {
    if (!available) return

    let active = true
    let changedSinceLoad = false
    const onStorageChanged = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area === 'local' && storageKey in changes) {
        changedSinceLoad = true
        setBlocked(changes[storageKey].newValue === true)
      }
    }

    chrome.storage.onChanged.addListener(onStorageChanged)
    void chrome.storage.local.get(storageKey)
      .then((items) => {
        if (active && !changedSinceLoad) setBlocked(items[storageKey] === true)
      })
      .catch(() => {
        if (active) setError('Could not load the AI Overview setting.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
      chrome.storage.onChanged.removeListener(onStorageChanged)
    }
  }, [available])

  const changeBlocked = async (next: boolean) => {
    setSaving(true)
    setError('')
    try {
      await chrome.storage.local.set({ [storageKey]: next })
      setBlocked(next)
    } catch {
      setError('Could not save the AI Overview setting. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <BlockerSetting
      title="Google AI Overviews"
      description="Hide AI Overview search results."
      label="Hide Google AI Overviews and maybe try using your brain?"
      available={available}
      loading={loading}
      saving={saving}
      blocked={blocked}
      error={error}
      onChange={changeBlocked}
    />
  )
}
