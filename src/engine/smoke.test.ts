import { describe, expect, it } from 'vitest'
import { advanceWeek, createInitialState, updatePlan } from './GameEngine'
import { netWorthCents } from './FinanceEngine'

describe('engine smoke', () => {
  it('runs 10 weeks without crashing and keeps money as integer cents', () => {
    let state = createInitialState(42)
    for (let week = 0; week < 10; week += 1) {
      state = updatePlan(state, {})
      const { state: next, report } = advanceWeek(state)
      state = next
      expect(Number.isInteger(state.cashCents)).toBe(true)
      expect(report.weekId).toBe(week + 1)
      expect(state.week).toBe(week + 2)
      expect(state.closedWeekId).toBe(week + 1)
    }
    expect(netWorthCents(state)).toBeLessThan(100_000_000)
  })

  it('is idempotent per weekId', () => {
    let state = createInitialState(7)
    state = updatePlan(state, {})
    const first = advanceWeek(state)
    const second = advanceWeek(first.state)
    expect(second.report.weekId).toBe(first.report.weekId + 1)
    expect(second.state.closedWeekId).toBe(first.state.closedWeekId + 1)
  })
})
