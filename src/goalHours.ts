export function parseGoalHours(text: string) {
  const value = text.trim()
  if (!value) return undefined
  const hours = Number(value.replace(',', '.'))
  if (!/^\d+(?:[.,]\d+)?$/.test(value) || !Number.isFinite(hours) || hours <= 0) return null
  return hours
}

export const goalHint = 'Use hours above 0, like 2.5.'
