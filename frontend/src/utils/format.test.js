import { describe, expect, it } from 'vitest'
import { formatDate, formatRange, formatTime } from './format.js'

describe('date formatting', () => {
  it('formats a date for the Chinese interface', () => {
    expect(formatDate('2026-11-10T01:00:00.000Z')).toBe('2026年11月10日')
  })

  it('formats a time in the product timezone', () => {
    expect(formatTime('2026-11-10T01:00:00.000Z')).toBe('09:00')
  })

  it('joins a same-day range without repeating the date', () => {
    expect(formatRange('2026-11-10T01:00:00.000Z', '2026-11-10T03:30:00.000Z')).toBe('2026年11月10日 09:00–11:30')
  })
})
