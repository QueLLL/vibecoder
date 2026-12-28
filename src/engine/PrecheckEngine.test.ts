import { describe, expect, it } from 'vitest'
import { checkActionPreconditions } from './PrecheckEngine'

describe('предпроверка действий (ТЗ §15)', () => {
  it('без полей все проверки пропускаются — действие разрешено', () => {
    const result = checkActionPreconditions({ action: 'Выполнить задачу' })
    expect(result.ok).toBe(true)
    expect(result.blockers).toEqual([])
  })

  it('все ресурсы в достатке — действие разрешено', () => {
    const result = checkActionPreconditions({
      action: 'Выполнить задачу',
      freeHours: 10,
      hoursRequired: 8,
      tokensAvailable: 3000,
      tokensRequired: 2500,
      cashCents: 2000,
      costCents: 1500,
      skillLevels: { programming: 3 },
      requiredSkills: { programming: 2 },
      aiPolicy: 'native',
      meatProxyLevel: 5,
    })
    expect(result.ok).toBe(true)
    expect(result.blockers).toEqual([])
  })

  it('ровно достаточное количество часов/токенов/денег/навыков проходит без строгости', () => {
    const result = checkActionPreconditions({
      action: 'Выполнить задачу',
      freeHours: 8,
      hoursRequired: 8,
      tokensAvailable: 2500,
      tokensRequired: 2500,
      cashCents: 1500,
      costCents: 1500,
      skillLevels: { programming: 2, prompting: 1 },
      requiredSkills: { programming: 2, prompting: 1 },
    })
    expect(result.ok).toBe(true)
    expect(result.blockers).toEqual([])
  })
})

describe('блокер времени (ТЗ §15.1, §11.2)', () => {
  it('не хватает часов — блокер с причиной и способом исправления', () => {
    const result = checkActionPreconditions({ action: 'Выполнить задачу', freeHours: 5, hoursRequired: 8 })
    expect(result.ok).toBe(false)
    expect(result.blockers).toHaveLength(1)
    const blocker = result.blockers[0]
    expect(blocker.type).toBe('time')
    expect(blocker.message).toBe('Не хватает 8 часов для: Выполнить задачу.')
    expect(blocker.fixHint).toBe('Сократи рабочую нагрузку, перенеси собеседование или уменьши время на SaaS.')
    expect(blocker.required).toBe(8)
    expect(blocker.current).toBe(5)
  })

  it('дробные часы показываются с одним знаком', () => {
    const result = checkActionPreconditions({ action: 'Пройти этап собеседования', freeHours: 2, hoursRequired: 2.5 })
    expect(result.blockers[0]?.message).toBe('Не хватает 2.5 часов для: Пройти этап собеседования.')
  })

  it('hoursRequired без freeHours — проверка пропускается', () => {
    expect(checkActionPreconditions({ action: 'Выполнить задачу', hoursRequired: 8 }).ok).toBe(true)
  })
})

describe('блокер токенов (ТЗ §15.2, §11.2)', () => {
  it('не хватает токенов — блокер с требуемым и доступным', () => {
    const result = checkActionPreconditions({ action: 'Выполнить задачу', tokensAvailable: 1000, tokensRequired: 2500 })
    expect(result.ok).toBe(false)
    expect(result.blockers).toHaveLength(1)
    const blocker = result.blockers[0]
    expect(blocker.type).toBe('tokens')
    expect(blocker.message).toBe('Недостаточно токенов для: Выполнить задачу. Требуется 2500, доступно 1000.')
    expect(blocker.fixHint).toBe('Выбери менее автоматизированный режим или оформи подписку модели в AI Market.')
    expect(blocker.required).toBe(2500)
    expect(blocker.current).toBe(1000)
  })

  it('tokensRequired без tokensAvailable — проверка пропускается', () => {
    expect(checkActionPreconditions({ action: 'Выполнить задачу', tokensRequired: 2500 }).ok).toBe(true)
  })
})

describe('блокер денег (ТЗ §15.3, §11.2)', () => {
  it('не хватает денег — центы форматируются в доллары', () => {
    const result = checkActionPreconditions({ action: 'Оформить подписку', cashCents: 500, costCents: 1250 })
    expect(result.ok).toBe(false)
    expect(result.blockers).toHaveLength(1)
    const blocker = result.blockers[0]
    expect(blocker.type).toBe('money')
    expect(blocker.message).toBe('Недостаточно денег для: Оформить подписку. Требуется $12.50, доступно $5.')
    expect(blocker.required).toBe(1250)
    expect(blocker.current).toBe(500)
  })

  it('целые доллары показываются без копеек', () => {
    const result = checkActionPreconditions({ action: 'Оформить подписку', cashCents: 0, costCents: 1000 })
    expect(result.blockers[0]?.message).toBe('Недостаточно денег для: Оформить подписку. Требуется $10, доступно $0.')
  })

  it('costCents без cashCents — проверка пропускается', () => {
    expect(checkActionPreconditions({ action: 'Оформить подписку', costCents: 1250 }).ok).toBe(true)
  })
})

describe('блокер навыков (ТЗ §15.4, §11.2)', () => {
  it('перечисляет все недостающие навыки с требуемым и текущим уровнем', () => {
    const result = checkActionPreconditions({
      action: 'Выполнить задачу',
      skillLevels: { programming: 2 },
      requiredSkills: { programming: 3, evaluation: 2 },
    })
    expect(result.ok).toBe(false)
    expect(result.blockers).toHaveLength(1)
    const blocker = result.blockers[0]
    expect(blocker.type).toBe('skills')
    expect(blocker.message).toBe(
      'Недостаточно навыков для: Выполнить задачу. programming: требуется 3, сейчас 2, evaluation: требуется 2, сейчас 0',
    )
    expect(blocker.fixHint).toBe('Прокачай навыки на экране Навыки.')
  })

  it('без skillLevels текущий уровень считается 0', () => {
    const result = checkActionPreconditions({ action: 'Выполнить задачу', requiredSkills: { programming: 1 } })
    expect(result.blockers[0]?.message).toBe('Недостаточно навыков для: Выполнить задачу. programming: требуется 1, сейчас 0')
  })

  it('достаточные навыки не блокируют', () => {
    const result = checkActionPreconditions({
      action: 'Выполнить задачу',
      skillLevels: { programming: 3, evaluation: 2 },
      requiredSkills: { programming: 3, evaluation: 2 },
    })
    expect(result.ok).toBe(true)
    expect(result.blockers).toEqual([])
  })
})

describe('блокер политики компании (ТЗ §15.5, §11.2)', () => {
  it('AI Strict при Meat Proxy 3 запрещает сильную автоматизацию', () => {
    const result = checkActionPreconditions({ action: 'Выполнить задачу', aiPolicy: 'strict', meatProxyLevel: 3 })
    expect(result.ok).toBe(false)
    expect(result.blockers).toHaveLength(1)
    const blocker = result.blockers[0]
    expect(blocker.type).toBe('policy')
    expect(blocker.message).toBe('Компания запрещает сильную автоматизацию ИИ для этой задачи.')
    expect(blocker.fixHint).toBe('Снизь Meat Proxy до 2 или выбери другую задачу.')
  })

  it('AI Strict при Meat Proxy 2 проходит', () => {
    const result = checkActionPreconditions({ action: 'Выполнить задачу', aiPolicy: 'strict', meatProxyLevel: 2 })
    expect(result.ok).toBe(true)
    expect(result.blockers).toEqual([])
  })

  it('Meat Proxy 5 при conditional и native не блокируется', () => {
    for (const aiPolicy of ['conditional', 'native'] as const) {
      const result = checkActionPreconditions({ action: 'Выполнить задачу', aiPolicy, meatProxyLevel: 5 })
      expect(result.ok).toBe(true)
    }
  })

  it('Meat Proxy 5 без aiPolicy — проверка политики пропускается', () => {
    expect(checkActionPreconditions({ action: 'Выполнить задачу', meatProxyLevel: 5 }).ok).toBe(true)
  })
})

describe('другие игровые ограничения (ТЗ §15.6)', () => {
  it('extraBlocker пробрасывается как type other с message и fixHint', () => {
    const result = checkActionPreconditions({
      action: 'Взять вторую работу',
      extraBlockers: [
        { code: 'job_limit', message: 'Можно совмещать не больше двух работ.', fixHint: 'Увольнение с одной из работ.' },
      ],
    })
    expect(result.ok).toBe(false)
    expect(result.blockers).toHaveLength(1)
    const blocker = result.blockers[0]
    expect(blocker.type).toBe('other')
    expect(blocker.message).toBe('Можно совмещать не больше двух работ.')
    expect(blocker.fixHint).toBe('Увольнение с одной из работ.')
  })

  it('extraBlocker без fixHint не получает поле fixHint', () => {
    const result = checkActionPreconditions({
      action: 'Взять вторую работу',
      extraBlockers: [{ code: 'job_limit', message: 'Можно совмещать не больше двух работ.' }],
    })
    expect(result.blockers[0]).toEqual({ type: 'other', message: 'Можно совмещать не больше двух работ.' })
  })
})

describe('несколько блокеров одновременно (ТЗ §15)', () => {
  it('собирает все шесть блокеров, не останавливаясь на первом', () => {
    const result = checkActionPreconditions({
      action: 'Выполнить задачу',
      freeHours: 1,
      hoursRequired: 8,
      tokensAvailable: 100,
      tokensRequired: 2500,
      cashCents: 0,
      costCents: 500,
      skillLevels: {},
      requiredSkills: { programming: 2 },
      aiPolicy: 'strict',
      meatProxyLevel: 4,
      extraBlockers: [{ code: 'blackout', message: 'Отключение электричества.' }],
    })
    expect(result.ok).toBe(false)
    expect(result.blockers).toHaveLength(6)
    expect(result.blockers.map((blocker) => blocker.type)).toEqual(['time', 'tokens', 'money', 'skills', 'policy', 'other'])
  })

  it('частично достаточные условия дают только соответствующие блокеры', () => {
    const result = checkActionPreconditions({
      action: 'Выполнить задачу',
      freeHours: 10,
      hoursRequired: 8,
      tokensAvailable: 10,
      tokensRequired: 2500,
    })
    expect(result.ok).toBe(false)
    expect(result.blockers.map((blocker) => blocker.type)).toEqual(['tokens'])
  })
})
