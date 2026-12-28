import { describe, expect, it } from 'vitest'
import { runBalanceSimulation } from './BalanceSimulation'
import type { SimulationSummary } from './BalanceSimulation'
import {
  JOKE_SHARE_MAX,
  JOKE_SHARE_MIN,
  SIM_HORIZON_WEEKS,
  SIM_RUNS_PER_STRATEGY,
  START_CASH_CENTS,
  STRATEGY_IDS,
} from './config'

const NUMERIC_SUMMARY_FIELDS = [
  'runs',
  'victoryRate',
  'bankruptcyRate',
  'victories',
  'bankruptcies',
  'avgFinalNetWorthCents',
  'avgEndWeek',
  'minEndWeek',
  'maxEndWeek',
  'avgPeakStress',
  'avgBurnouts',
  'avgFirings',
  'avgMaxContracts',
  'avgSaasLaunched',
  'avgCashCents',
  'totalFinalNetWorthCents',
  'totalCashCents',
  'marketVacancies',
  'marketJokeVacancies',
  'invalidRuns',
] as const

describe('Балансная симуляция (раздел 16 ТЗ)', () => {
  it('1000 прогонов на стратегию: 10 метрик и 10 проверок баланса', () => {
    const startedAt = Date.now()
    const result = runBalanceSimulation()

    // 1. Все 8 стратегий присутствуют в результате.
    expect(Object.keys(result).sort()).toEqual([...STRATEGY_IDS].sort())
    for (const id of STRATEGY_IDS) {
      expect(result[id].runs, `у ${id} ровно ${SIM_RUNS_PER_STRATEGY} прогонов`).toBe(SIM_RUNS_PER_STRATEGY)
    }

    // 2. Ни в одном прогоне нет NaN/Infinity ни в одной метрике.
    for (const id of STRATEGY_IDS) {
      const summary: SimulationSummary = result[id]
      expect(summary.invalidRuns, `у ${id} нет прогонов с невалидными метриками`).toBe(0)
      for (const field of NUMERIC_SUMMARY_FIELDS) {
        expect(Number.isFinite(summary[field]), `${id}.${field} — конечное число`).toBe(true)
      }
    }

    // 3. Деньги целые: копейки суммируются целочисленно.
    for (const id of STRATEGY_IDS) {
      expect(Number.isInteger(result[id].totalFinalNetWorthCents), `${id}: итоговый netWorth — целое`).toBe(true)
      expect(Number.isInteger(result[id].totalCashCents), `${id}: сумма cash — целое`).toBe(true)
    }

    // 4. Игра выигрываема.
    expect(
      STRATEGY_IDS.some((id) => result[id].victoryRate > 0),
      'хотя бы одна стратегия имеет victoryRate > 0',
    ).toBe(true)

    // 5. Бездействие не выигрывает.
    expect(result.idle.victoryRate, 'idle не выигрывает').toBe(0)

    // 6. Кампания может закончиться: банкротства или прогоны короче горизонта.
    const campaignEnds =
      STRATEGY_IDS.some((id) => result[id].bankruptcyRate > 0) ||
      STRATEGY_IDS.some((id) => result[id].minEndWeek < SIM_HORIZON_WEEKS)
    expect(campaignEnds, 'есть банкротство или прогон короче горизонта').toBe(true)

    // 7. Доля шуточных вакансий в рынке ~15–20% (допуск ±0.03).
    let totalVacancies = 0
    let totalJokeVacancies = 0
    for (const id of STRATEGY_IDS) {
      totalVacancies += result[id].marketVacancies
      totalJokeVacancies += result[id].marketJokeVacancies
    }
    const jokeShare = totalJokeVacancies / totalVacancies
    expect(jokeShare, `доля шуточных вакансий не ниже ${JOKE_SHARE_MIN - 0.03}`).toBeGreaterThanOrEqual(
      JOKE_SHARE_MIN - 0.03,
    )
    expect(jokeShare, `доля шуточных вакансий не выше ${JOKE_SHARE_MAX + 0.03}`).toBeLessThanOrEqual(
      JOKE_SHARE_MAX + 0.03,
    )

    // 8. Движок вообще зарабатывает: средний netWorth выше стартовых $2000.
    expect(
      STRATEGY_IDS.some((id) => result[id].avgFinalNetWorthCents > START_CASH_CENTS),
      'хотя бы одна стратегия имеет средний netWorth выше стартового',
    ).toBe(true)

    // 9. Переработки и риск ощущаются у рисковых стратегий.
    const risky =
      result.overwork.avgBurnouts > 0 ||
      result.overwork.avgFirings > 0 ||
      result.meat_proxy_max.avgBurnouts > 0 ||
      result.meat_proxy_max.avgFirings > 0
    expect(risky, 'overwork или meat_proxy_max имеют выгорания или увольнения').toBe(true)

    // 10. Детерминизм по seed и устойчивость victoryRate между seed.
    const repeat = runBalanceSimulation()
    expect(repeat, 'тот же baseSeed даёт идентичные summary').toEqual(result)
    const otherSeed = runBalanceSimulation(150, SIM_HORIZON_WEEKS, 2)
    for (const id of STRATEGY_IDS) {
      const drift = Math.abs(otherSeed[id].victoryRate - result[id].victoryRate)
      expect(drift, `victoryRate ${id} между seed отличается не более чем на 0.15`).toBeLessThanOrEqual(0.15)
    }

    const elapsedMs = Date.now() - startedAt
    const dollars = (cents: number) => `$${Math.round(cents / 100).toLocaleString('en-US')}`
    const table = STRATEGY_IDS.map((id) => {
      const s = result[id]
      return (
        `${id.padEnd(15)} victory ${(s.victoryRate * 100).toFixed(1).padStart(5)}%` +
        `  bankruptcy ${(s.bankruptcyRate * 100).toFixed(1).padStart(5)}%` +
        `  avg netWorth ${dollars(s.avgFinalNetWorthCents).padStart(10)}` +
        `  burnouts ${s.avgBurnouts.toFixed(1)}  firings ${s.avgFirings.toFixed(1)}`
      )
    }).join('\n')
    console.log(
      `Баланс: ${SIM_RUNS_PER_STRATEGY} прогонов × ${STRATEGY_IDS.length} стратегий за ${elapsedMs} мс,` +
        ` доля шуточных вакансий ${(jokeShare * 100).toFixed(1)}%\n${table}`,
    )
  }, 600_000) // симуляция идёт ~3 минуты, дефолтный таймаут vitest 180 с её сбрасывает при загрузке машины
})
