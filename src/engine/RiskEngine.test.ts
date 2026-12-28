import { describe, expect, it } from 'vitest'
import {
  NEUTRAL_RISK_INPUT,
  RISK_BAND_BOUNDS,
  RISK_BAND_LABELS,
  bandForRisk,
  computeJobRisk,
  type RiskBand,
  type RiskInput,
} from './RiskEngine'

function input(overrides: Partial<RiskInput>): RiskInput {
  return { ...NEUTRAL_RISK_INPUT, ...overrides }
}

describe('RiskEngine: шкала бэндов (ТЗ 10.2)', () => {
  const cases: [number, RiskBand, string][] = [
    [0, 'excellent', 'Отлично'],
    [19, 'excellent', 'Отлично'],
    [20, 'stable', 'Стабильно'],
    [39, 'stable', 'Стабильно'],
    [40, 'questionable', 'Есть вопросы'],
    [59, 'questionable', 'Есть вопросы'],
    [60, 'threatened', 'Под угрозой'],
    [79, 'threatened', 'Под угрозой'],
    [80, 'critical', 'На грани увольнения'],
    [99, 'critical', 'На грани увольнения'],
    [100, 'fired', 'Уволен'],
  ]

  it.each(cases)('риск %i%% → бэнд %s «%s»', (percent, band, label) => {
    expect(bandForRisk(percent)).toBe(band)
    expect(RISK_BAND_LABELS[band]).toBe(label)
  })

  it('константы границ диапазонов точные', () => {
    expect(RISK_BAND_BOUNDS.excellent).toEqual({ min: 0, max: 19 })
    expect(RISK_BAND_BOUNDS.stable).toEqual({ min: 20, max: 39 })
    expect(RISK_BAND_BOUNDS.questionable).toEqual({ min: 40, max: 59 })
    expect(RISK_BAND_BOUNDS.threatened).toEqual({ min: 60, max: 79 })
    expect(RISK_BAND_BOUNDS.critical).toEqual({ min: 80, max: 99 })
    expect(RISK_BAND_BOUNDS.fired).toEqual({ min: 100, max: 100 })
  })

  it('каждый процент 0-100 попадает ровно в один бэнд', () => {
    const seen = new Set<RiskBand>()
    for (let percent = 0; percent <= 100; percent += 1) {
      seen.add(bandForRisk(percent))
    }
    expect(seen.size).toBe(6)
  })
})

describe('RiskEngine: нейтральный вход (ТЗ 10.2)', () => {
  it('нейтральные факторы → «Отлично», риск в пределах 0-5, без причин и советов', () => {
    const risk = computeJobRisk(NEUTRAL_RISK_INPUT)
    expect(risk.riskPercent).toBeGreaterThanOrEqual(0)
    expect(risk.riskPercent).toBeLessThanOrEqual(5)
    expect(risk.band).toBe('excellent')
    expect(risk.bandLabel).toBe('Отлично')
    expect(risk.reasons).toEqual([])
    expect(risk.tips).toEqual([])
  })
})

describe('RiskEngine: монотонность', () => {
  it('больше просроченных задач — риск не меньше', () => {
    let previous = -1
    for (let count = 0; count <= 6; count += 1) {
      const risk = computeJobRisk(input({ overdueTasks: count }))
      expect(risk.riskPercent).toBeGreaterThanOrEqual(previous)
      previous = risk.riskPercent
    }
  })

  it('невыполненные задачи поверх просрочек не снижают риск', () => {
    const base = computeJobRisk(input({ overdueTasks: 2 }))
    const worse = computeJobRisk(input({ overdueTasks: 2, failedTasks: 3 }))
    expect(worse.riskPercent).toBeGreaterThanOrEqual(base.riskPercent)
  })
})

describe('RiskEngine: независимость работ (ТЗ 10.5)', () => {
  it('два разных входа дают разные результаты, перекрёстного влияния нет', () => {
    const first = input({ contractId: 'job-1' })
    const second = input({ contractId: 'job-2', failedTasks: 3, conflicts: 1, managerRelation: 20 })
    const firstRisk = computeJobRisk(first)
    const secondRisk = computeJobRisk(second)
    expect(secondRisk.riskPercent).toBeGreaterThan(firstRisk.riskPercent)
    // Пересчёт после чужого расчёта не меняет результат: общего состояния нет.
    expect(computeJobRisk(first)).toEqual(firstRisk)
    expect(computeJobRisk(second)).toEqual(secondRisk)
    // Одинаковые факторы при другом contractId дают тот же риск.
    const same = input({ contractId: 'job-3', failedTasks: 3, conflicts: 1, managerRelation: 20 })
    expect(computeJobRisk(same)).toEqual(secondRisk)
  })
})

describe('RiskEngine: причины (ТЗ 10.4)', () => {
  it('причины человекочитаемы, с числами, пустые факторы не попадают', () => {
    const risk = computeJobRisk(input({
      overdueTasks: 2,
      doneWithErrors: 1,
      missedMeetings: 2,
      aiPolicyViolations: { level: 'serious', count: 1 },
      managerRelation: 30,
    }))
    expect(risk.reasons).toContain('2 задачи просрочены')
    expect(risk.reasons).toContain('1 ошибка в результате ИИ')
    expect(risk.reasons).toContain('2 пропущенные встречи')
    expect(risk.reasons.some((reason) => reason.startsWith('Превышен допустимый уровень AI Policy'))).toBe(true)
    expect(risk.reasons.some((reason) => reason.startsWith('Менеджер недоволен'))).toBe(true)
    // Ровно пять негативных факторов — ровно пять причин.
    expect(risk.reasons).toHaveLength(5)
  })
})

describe('RiskEngine: политика компании (ТЗ 4.4)', () => {
  it('strict усиливает вклад нарушений ИИ относительно native', () => {
    const violations = { level: 'serious' as const, count: 1 }
    const strictRisk = computeJobRisk(input({ aiPolicy: 'strict', aiPolicyViolations: violations }))
    const nativeRisk = computeJobRisk(input({ aiPolicy: 'native', aiPolicyViolations: violations }))
    expect(strictRisk.riskPercent).toBeGreaterThan(nativeRisk.riskPercent)
    // Native тоже не прощает: нарушение остаётся в риске.
    expect(nativeRisk.riskPercent).toBeGreaterThan(0)
  })

  it('ошибки результата — ответственность игрока при любой политике', () => {
    const strictRisk = computeJobRisk(input({ aiPolicy: 'strict', doneWithErrors: 2 }))
    const nativeRisk = computeJobRisk(input({ aiPolicy: 'native', doneWithErrors: 2 }))
    expect(strictRisk.riskPercent).toBe(nativeRisk.riskPercent)
    expect(strictRisk.reasons).toEqual(nativeRisk.reasons)
  })
})

describe('RiskEngine: советы (ТЗ 10.4, 11.2)', () => {
  it('tips релевантны реальным причинам', () => {
    const risk = computeJobRisk(input({
      overdueTasks: 1,
      doneWithErrors: 1,
      missedMeetings: 1,
      aiPolicyViolations: { level: 'light', count: 1 },
    }))
    expect(risk.tips).toContain('Выполняй задачи в срок')
    expect(risk.tips).toContain('Проверяй результат ИИ')
    expect(risk.tips).toContain('Не пропускай встречи')
    expect(risk.tips).toContain('Соблюдай правила компании по ИИ')
    expect(risk.tips).toHaveLength(4)
  })

  it('без причин советов нет', () => {
    expect(computeJobRisk(NEUTRAL_RISK_INPUT).tips).toEqual([])
  })
})

describe('RiskEngine: производительность (ТЗ 10.3)', () => {
  it('досрочное завершение не повышает риск, перерасход времени — повышает', () => {
    const early = computeJobRisk(input({ productivityRatio: 0.8 }))
    expect(early.riskPercent).toBeLessThanOrEqual(5)
    const overrun = computeJobRisk(input({ productivityRatio: 1.6 }))
    expect(overrun.riskPercent).toBeGreaterThan(0)
    expect(overrun.reasons.some((reason) => reason.startsWith('Производительность ниже плана'))).toBe(true)
  })
})

describe('RiskEngine: крайние значения', () => {
  it('риск 100 достижим, когда плохи все факторы', () => {
    const worst = computeJobRisk(input({
      overdueTasks: 5,
      failedTasks: 5,
      doneWithErrors: 5,
      workslopCases: 5,
      aiPolicyViolations: { level: 'serious', count: 5 },
      missedMeetings: 5,
      lateMeetings: 5,
      conflicts: 3,
      managerRelation: 0,
      companyHealth: 0,
      productivityRatio: 2,
      aiPolicy: 'strict',
      aiUsageLevel: 5,
    }))
    expect(worst.riskPercent).toBe(100)
    expect(worst.band).toBe('fired')
    expect(worst.bandLabel).toBe('Уволен')
  })

  it('риск всегда целое число в диапазоне 0-100', () => {
    const samples: Partial<RiskInput>[] = [
      { overdueTasks: 3 },
      { failedTasks: 1, managerRelation: 55 },
      { workslopCases: 2, companyHealth: 40 },
      { conflicts: 1, missedMeetings: 1, lateMeetings: 1 },
      { aiPolicyViolations: { level: 'light', count: 2 }, aiPolicy: 'strict', aiUsageLevel: 4 },
    ]
    for (const overrides of samples) {
      const risk = computeJobRisk(input(overrides))
      expect(Number.isInteger(risk.riskPercent)).toBe(true)
      expect(risk.riskPercent).toBeGreaterThanOrEqual(0)
      expect(risk.riskPercent).toBeLessThanOrEqual(100)
    }
  })
})
