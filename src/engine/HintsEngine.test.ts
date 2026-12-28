import { describe, expect, it } from 'vitest'
import {
  ALMOST_ALL_TIME_RATIO,
  FAIL_WARN_THRESHOLD,
  RISK_HINT_THRESHOLD,
  computeContextHints,
  shouldWarnBeforeAction,
} from './HintsEngine'

describe('контекстные подсказки (ТЗ 11.2)', () => {
  it('нейтральное состояние — подсказок нет', () => {
    expect(computeContextHints({})).toEqual([])
    expect(computeContextHints({ meatProxy: 2, missingHours: 0, missingTokens: 0, maxJobRiskPercent: 30 })).toEqual([])
  })

  it('Meat Proxy 0 — подсказка про самостоятельную работу', () => {
    expect(computeContextHints({ meatProxy: 0 })).toEqual([
      {
        id: 'meat-proxy-0',
        text: 'Выполняешь задачу самостоятельно. ИИ не расходуется, но нужны подходящие навыки и больше времени',
        kind: 'info',
      },
    ])
  })

  it('Meat Proxy 5 — подсказка про максимальную автоматизацию', () => {
    expect(computeContextHints({ meatProxy: 5 })).toEqual([
      {
        id: 'meat-proxy-5',
        text: 'Максимальная автоматизация. Экономишь время, но расходуешь много токенов и увеличиваешь риск ошибок',
        kind: 'info',
      },
    ])
  })

  it('Meat Proxy 1–4 — подсказок про режим нет', () => {
    for (const meatProxy of [1, 2, 3, 4] as const) {
      expect(computeContextHints({ meatProxy })).toEqual([])
    }
  })

  it('нехватка часов — точный текст с подставленным числом', () => {
    expect(computeContextHints({ missingHours: 8 })).toEqual([
      {
        id: 'missing-hours',
        text: 'Не хватает 8 часов. Сократи рабочую нагрузку, перенеси собеседование или уменьши время на SaaS',
        kind: 'warning',
      },
    ])
  })

  it('нехватка часов 0 — подсказки нет', () => {
    expect(computeContextHints({ missingHours: 0 })).toEqual([])
  })

  it('нехватка токенов', () => {
    expect(computeContextHints({ missingTokens: 1500 })).toEqual([
      {
        id: 'missing-tokens',
        text: 'Недостаточно токенов. Выбери менее автоматизированный режим или пополни баланс',
        kind: 'warning',
      },
    ])
  })

  it('нехватка токенов 0 — подсказки нет', () => {
    expect(computeContextHints({ missingTokens: 0 })).toEqual([])
  })

  it('риск увольнения: 59 — нет, 60 — есть', () => {
    expect(computeContextHints({ maxJobRiskPercent: RISK_HINT_THRESHOLD - 1 })).toEqual([])
    expect(computeContextHints({ maxJobRiskPercent: RISK_HINT_THRESHOLD })).toEqual([
      {
        id: 'job-risk-high',
        text: 'Менеджер недоволен. Выполняй задачи в срок и соблюдай правила компании',
        kind: 'warning',
      },
    ])
  })

  it('сначала warning, потом info; среди равных — порядок объявлений', () => {
    const hints = computeContextHints({ meatProxy: 5, missingHours: 3, missingTokens: 100, maxJobRiskPercent: 80 })
    expect(hints.map((hint) => hint.id)).toEqual(['missing-hours', 'missing-tokens', 'job-risk-high', 'meat-proxy-5'])
    expect(hints.map((hint) => hint.kind)).toEqual(['warning', 'warning', 'warning', 'info'])
  })

  it('каждая подсказка встречается максимум один раз', () => {
    const hints = computeContextHints({ meatProxy: 0, missingHours: 2, missingTokens: 1, maxJobRiskPercent: 100 })
    const ids = hints.map((hint) => hint.id)
    expect(ids).toEqual(['missing-hours', 'missing-tokens', 'job-risk-high', 'meat-proxy-0'])
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('предупреждения перед действием (ТЗ 11.4)', () => {
  it('обычное действие — предупреждений нет', () => {
    expect(
      shouldWarnBeforeAction({
        action: 'Купить кофе',
        riskPercent: 10,
        tokensRequired: 100,
        tokensAvailable: 5000,
        hoursRequired: 2,
        freeHours: 40,
        failChancePercent: 5,
        policyViolation: false,
      }),
    ).toEqual([])
  })

  it('без полей проверки пропускаются', () => {
    expect(shouldWarnBeforeAction({ action: 'Открыть редактор' })).toEqual([])
  })

  it('флаг mayLeadToFiring', () => {
    expect(shouldWarnBeforeAction({ action: 'Сдать задачу', mayLeadToFiring: true })).toEqual([
      'Сдать задачу: Это действие может привести к увольнению.',
    ])
  })

  it('mayLeadToFiring: false и низкий риск — предупреждения нет', () => {
    expect(shouldWarnBeforeAction({ action: 'X', mayLeadToFiring: false, riskPercent: 30 })).toEqual([])
  })

  it('риск увольнения: граница 59/60', () => {
    expect(shouldWarnBeforeAction({ action: 'X', riskPercent: RISK_HINT_THRESHOLD - 1 })).toEqual([])
    expect(shouldWarnBeforeAction({ action: 'X', riskPercent: RISK_HINT_THRESHOLD })).toEqual([
      'X: Это действие может привести к увольнению.',
    ])
  })

  it('флаг и риск вместе дают одно предупреждение об увольнении', () => {
    expect(shouldWarnBeforeAction({ action: 'X', mayLeadToFiring: true, riskPercent: 90 })).toEqual([
      'X: Это действие может привести к увольнению.',
    ])
  })

  it('последние токены при равенстве required и available', () => {
    expect(shouldWarnBeforeAction({ action: 'Сгенерировать', tokensRequired: 1200, tokensAvailable: 1200 })).toEqual([
      'Сгенерировать: Действие потратит последние токены.',
    ])
  })

  it('токенов хватает с запасом — предупреждения нет', () => {
    expect(shouldWarnBeforeAction({ action: 'X', tokensRequired: 100, tokensAvailable: 101 })).toEqual([])
  })

  it('tokensAvailable = 0 — проверка токенов пропускается', () => {
    expect(shouldWarnBeforeAction({ action: 'X', tokensRequired: 100, tokensAvailable: 0 })).toEqual([])
  })

  it('почти всё время: 80% — предупреждение, 79% — нет', () => {
    expect(shouldWarnBeforeAction({ action: 'Взять задачу', hoursRequired: ALMOST_ALL_TIME_RATIO * 10, freeHours: 10 })).toEqual([
      'Взять задачу: Действие займёт почти всё оставшееся время (8 ч из 10 свободных).',
    ])
    expect(shouldWarnBeforeAction({ action: 'Взять задачу', hoursRequired: 7.9, freeHours: 10 })).toEqual([])
  })

  it('дробные часы подставляются в текст', () => {
    expect(shouldWarnBeforeAction({ action: 'X', hoursRequired: 2.5, freeHours: 3 })).toEqual([
      'X: Действие займёт почти всё оставшееся время (2.5 ч из 3 свободных).',
    ])
  })

  it('риск провала: граница 19/20', () => {
    expect(shouldWarnBeforeAction({ action: 'X', failChancePercent: FAIL_WARN_THRESHOLD - 1 })).toEqual([])
    expect(shouldWarnBeforeAction({ action: 'X', failChancePercent: FAIL_WARN_THRESHOLD })).toEqual([
      'X: Есть заметный риск провала задачи (≈20%).',
    ])
  })

  it('нарушение правил компании', () => {
    expect(shouldWarnBeforeAction({ action: 'Залить код без ревью', policyViolation: true })).toEqual([
      'Залить код без ревью: Действие нарушает правила компании.',
    ])
  })

  it('все триггеры сразу — порядок: увольнение, токены, время, провал, политика', () => {
    expect(
      shouldWarnBeforeAction({
        action: 'Автопилот',
        mayLeadToFiring: true,
        tokensRequired: 7000,
        tokensAvailable: 7000,
        hoursRequired: 40,
        freeHours: 40,
        failChancePercent: 50,
        policyViolation: true,
      }),
    ).toEqual([
      'Автопилот: Это действие может привести к увольнению.',
      'Автопилот: Действие потратит последние токены.',
      'Автопилот: Действие займёт почти всё оставшееся время (40 ч из 40 свободных).',
      'Автопилот: Есть заметный риск провала задачи (≈50%).',
      'Автопилот: Действие нарушает правила компании.',
    ])
  })
})
