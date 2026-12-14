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

const storageKey = 'youtubeShortsBlocked'

export function YouTubeShortsBlocker() {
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
        if (active) setError('Could not load the Shorts setting.')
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
      setError('Could not save the Shorts setting. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <BlockerSetting
      title="YouTube Shorts"
      description="Hide Shorts links on YouTube and redirect Shorts pages to the YouTube home page."
      label="Block YouTube Shorts"
      available={available}
      loading={loading}
      saving={saving}
      blocked={blocked}
      error={error}
      onChange={changeBlocked}
    />
  )
}
