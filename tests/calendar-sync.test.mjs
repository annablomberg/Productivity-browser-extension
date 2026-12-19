import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activityTotals, timeWindow } from '../src/calendar/calendar.ts'
import { CalendarSync } from '../src/calendar/sync.ts'

const key = 'heartbloomSync:calendar'
const now = +timeWindow().today + 3600000
const session = {
  id: 'abc', name: 'Math', colorId: '4', endTime: now, durationMs: 1200000,
  intervals: [{ start: now - 1800000, end: now - 1200000 }, { start: now - 600000, end: now }],
}

function setup(t) {
  const local = { heartbloomCalendarId: 'calendar' }
  const tokenCache = {}
  const events = new Map()
  const calls = []
  const auth = []
  const timers = new Map()
  const service = { authError: '', failure: 0, loseResponse: false, rejectStorage: false }
  const storage = (store) => ({
    get: async (key) => ({ [key]: structuredClone(store[key]) }),
    set: async items => {
      if (service.rejectStorage) throw new Error('Quota exceeded')
      Object.assign(store, structuredClone(items))
    },
    remove: async key => { delete store[key] },
  })
  const window = Object.assign(new EventTarget(), {
    setInterval(fn, delay) { timers.set(fn, delay); return fn },
    clearInterval(fn) { timers.delete(fn) },
    setTimeout(fn, delay) { timers.set(fn, delay); return fn },
    clearTimeout(fn) { timers.delete(fn) },
  })
  const chrome = {
    storage: { local: storage(local), session: storage(tokenCache) },
    runtime: { getURL: path => path },
    identity: {
      getRedirectURL: () => 'https://test.chromiumapp.org/oauth2',
      launchWebAuthFlow: async ({ url, interactive }) => {
        const params = new URL(url).searchParams
        auth.push({ prompt: params.get('prompt'), interactive })
        const result = new URLSearchParams({ state: params.get('state') })
        if (service.authError) result.set('error', service.authError)
        else {
          result.set('access_token', 'mock')
          result.set('token_type', 'bearer')
          result.set('expires_in', '3600')
        }
        return params.get('redirect_uri') + '#' + result
      },
    },
  }
  const fetch = async (url, options) => {
    if (url === 'google-auth.json') return Response.json({ web_client_id: 'test' })
    const path = new URL(url).pathname
    if (path.endsWith('/colors')) return Response.json({ event: { 4: { background: '#ff887c' } } })
    calls.push({ path, method: options.method ?? 'GET' })
    if (service.failure) {
      const status = service.failure
      service.failure = 0
      return Response.json({}, { status })
    }
    if (options.method === 'POST') {
      const event = JSON.parse(options.body)
      if (events.has(event.id)) return Response.json({}, { status: 409 })
      events.set(event.id, event)
      if (service.loseResponse) {
        service.loseResponse = false
        throw new TypeError('Connection lost after upload')
      }
      return Response.json(event)
    }
    if (path.endsWith('/events')) return Response.json({ items: [...events.values()] })
    return Response.json(events.get(path.split('/').pop()) ?? { id: 'calendar' })
  }
  const navigator = { onLine: true, locks: { request: async (_, task) => task() } }
  const cleanups = []
  t.after(() => cleanups.forEach(close => close()))
  for (const [name, value] of Object.entries({ window, document: new EventTarget(), chrome, navigator, fetch })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { value, configurable: true })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else delete globalThis[name]
    })
  }
  function open() {
    const sync = new CalendarSync()
    const close = sync.start()
    cleanups.push(close)
    return { sync, close }
  }
  return { local, window, navigator, calls, auth, service, events, open, timers }
}

async function until(sync, expected) {
  for (let count = 0; count < 30; count++) {
    await new Promise(resolve => setImmediate(resolve))
    if (sync.getSnapshot().status === expected) return sync.getSnapshot()
  }
  assert.fail(`Expected ${expected}, received ${sync.getSnapshot().status}`)
}

test('cached hours and pending sessions survive reopening offline and upload once on return', async t => {
  const { local, navigator, window, auth, events, open, calls } = setup(t)
  const first = open()
  await until(first.sync, 'connected')
  await first.sync.finish(session, { stopwatch: {} })
  await until(first.sync, 'connected')
  navigator.onLine = false
  await first.sync.finish({ ...session, id: 'def' }, { stopwatch: { startedAt: null } })
  assert.equal(local.stopwatch.startedAt, null)
  assert.equal(local[key].pending.length, 1)
  first.close()
  const { sync } = open()
  const offline = await until(sync, 'offline')
  assert.equal(offline.totals.get('math').todayMs, 2400000)
  navigator.onLine = true
  window.dispatchEvent(new Event('online'))
  const online = await until(sync, 'connected')
  assert.equal(online.pendingCount, 0)
  assert.equal(online.totals.get('math').weekMs, 2400000)
  assert.equal(events.size, 2)
  assert.equal(calls.filter(call => call.method === 'POST').length, 2)
  assert.deepEqual(auth, [{ interactive: false, prompt: 'none' }])
})

test('lost upload response retries with the same event ID and excludes pauses', async t => {
  const { open, service, events, timers } = setup(t)
  const { sync } = open()
  await until(sync, 'connected')
  service.loseResponse = true
  await sync.finish(session, {})
  assert.equal((await until(sync, 'waiting')).pendingCount, 1)
  const [retry, delay] = [...timers].find(([, ms]) => ms < 300000)
  assert.ok(delay >= 2000 && delay < 2500)
  retry()
  const snapshot = await until(sync, 'connected')
  assert.equal(events.size, 1)
  assert.equal(snapshot.pendingCount, 0)
  assert.equal(snapshot.totals.get('math').weekMs, session.durationMs)
})

test('a rejected token is silently replaced, consent prompts only follow explicit reconnect', async t => {
  const { open, service, auth, local } = setup(t)
  service.failure = 401
  const { sync } = open()
  await until(sync, 'connected')
  assert.equal(auth.length, 2)
  service.failure = 401
  service.authError = 'consent_required'
  await sync.finish(session, {})
  await until(sync, 'auth')
  assert.equal(local[key].pending.length, 1)
  assert.ok(auth.every(call => !call.interactive && call.prompt === 'none'))
  service.authError = ''
  sync.connect()
  await until(sync, 'connected')
  assert.equal(auth.filter(call => call.interactive).length, 1)
  assert.equal(local[key].pending.length, 0)
})

test('storage failure keeps the running timer and sends nothing', async t => {
  const { open, local, service, events } = setup(t)
  const { sync } = open()
  await until(sync, 'connected')
  local.stopwatch = { startedAt: now }
  service.rejectStorage = true
  await assert.rejects(sync.finish(session, { stopwatch: {} }))
  assert.equal(local.stopwatch.startedAt, now)
  assert.equal(events.size, 0)
})

test('focus and manual refresh share one request, five-minute polling picks up deletions', async t => {
  const { open, calls, timers, window, events } = setup(t)
  const { sync } = open()
  await until(sync, 'connected')
  window.dispatchEvent(new Event('focus'))
  assert.equal(calls.length, 1)
  sync.refresh()
  sync.refresh()
  await until(sync, 'connected')
  assert.equal(calls.length, 2)
  await sync.finish(session, {})
  await until(sync, 'connected')
  events.clear()
  const [poll] = [...timers].find(([, ms]) => ms === 300000)
  poll()
  assert.equal((await until(sync, 'connected')).totals.size, 0)
})

test('local time windows clip intervals at midnight and the Monday boundary', () => {
  const monday = new Date(2026, 11, 14)
  const intervals = [{ start: +monday - 1000, end: +monday + 1500 }]
  const logged = [{ ...session, intervals }]
  const atStart = activityTotals(logged, monday).get('math')
  assert.equal(atStart.weekMs, 1500)
  assert.equal(atStart.todayMs, 1500)
  assert.equal(activityTotals(logged, new Date(2026, 11, 15)).get('math').todayMs, 0)
  assert.equal(activityTotals(logged, new Date(2026, 11, 21)).size, 0)
})

test('rate limits back off without prompting, inaccessible calendars keep their queue', async t => {
  const { open, service, local, calls, auth } = setup(t)
  const { sync } = open()
  await until(sync, 'connected')
  service.failure = 429
  await sync.finish(session, {})
  await until(sync, 'waiting')
  assert.equal(auth.length, 1)
  service.failure = 404
  sync.refresh()
  await until(sync, 'missing')
  service.failure = 404
  sync.connect()
  await until(sync, 'missing')
  assert.deepEqual(auth.at(-1), { interactive: true, prompt: 'select_account' })
  assert.equal(local[key].pending.length, 1)
  assert.equal(local.heartbloomCalendarId, 'calendar')
  assert.ok(!calls.some(call => call.method === 'POST' && call.path.endsWith('/calendars')))
  sync.connect()
  await until(sync, 'connected')
  assert.equal(local[key].pending.length, 0)
})

test('a session saved during a read is uploaded immediately after that read', async t => {
  const { open, events } = setup(t)
  const { sync } = open()
  await until(sync, 'connected')
  const fetch = globalThis.fetch
  const started = Promise.withResolvers()
  const resume = Promise.withResolvers()
  globalThis.fetch = async (...args) => {
    if (args[0].includes('/events?')) {
      started.resolve()
      await resume.promise
    }
    return fetch(...args)
  }
  sync.refresh()
  await started.promise
  await sync.finish(session, {})
  assert.equal(sync.getSnapshot().pendingCount, 1)
  resume.resolve()
  const snapshot = await until(sync, 'connected')
  assert.equal(snapshot.pendingCount, 0)
  assert.equal(events.size, 1)
  assert.equal(snapshot.totals.get('math').weekMs, session.durationMs)
})
