import { describe, expect, it } from 'vitest'
import { createRng } from './rng'
import { WORK_SKILLS, AI_SKILLS } from './types'
import {
  buildTaskPreview,
  canExecuteAlone,
  estimateTaskHours,
  generateWeekTasks,
  jobCompletionSummary,
  overdueConsequences,
  resolveTaskExecution,
  taskFailChance,
  taskTokenCost,
} from './TaskEngine'
import type { Task, TaskContractInput, TaskMeatProxy } from './TaskTypes'

const CONTRACTS: TaskContractInput[] = [
  { id: 'c1', companyName: 'ООО «Рога и Промпты»', category: 'regular' },
  { id: 'c2', companyName: 'AI Native Corp', category: 'ai_native' },
  { id: 'c3', companyName: 'Шутейная контора', category: 'joke' },
]

const ANY_SKILL: readonly string[] = [...WORK_SKILLS, ...AI_SKILLS]

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't-test-1',
    contractId: 'contract-1',
    companyName: 'ООО «Рога и Промпты»',
    title: 'Тестовая задача',
    description: 'Описание тестовой задачи',
    category: 'regular',
    complexity: 1,
    requiredSkills: { programming: 2 },
    baseHours: 10,
    deadlineWeek: 5,
    importance: 'normal',
    failurePenalty: 'Штраф за провал.',
    status: 'new',
    ...overrides,
  }
}

describe('генерация задач (ТЗ 3.1)', () => {
  it('одинаковый seed даёт идентичные задачи и одинаковый rng.state', () => {
    const rngA = createRng(123)
    const rngB = createRng(123)
    const a = generateWeekTasks(rngA, CONTRACTS, 7)
    const b = generateWeekTasks(rngB, CONTRACTS, 7)
    expect(a).toEqual(b)
    expect(rngA.state).toBe(rngB.state)
    expect(a.length).toBeGreaterThan(0)
  })

  it('выдаёт от 1 до 3 задач на каждую работу независимо', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const tasks = generateWeekTasks(createRng(seed), CONTRACTS, 3)
      for (const contract of CONTRACTS) {
        const count = tasks.filter((task) => task.contractId === contract.id).length
        expect(count).toBeGreaterThanOrEqual(1)
        expect(count).toBeLessThanOrEqual(3)
      }
    }
  })

  it('поля задач в допустимых диапазонах', () => {
    const tasks = generateWeekTasks(createRng(42), CONTRACTS, 10)
    for (const task of tasks) {
      expect(task.complexity).toBeGreaterThanOrEqual(1)
      expect(task.complexity).toBeLessThanOrEqual(5)
      expect(task.baseHours).toBeGreaterThanOrEqual(4)
      expect(task.baseHours).toBeLessThanOrEqual(14)
      expect([10, 11]).toContain(task.deadlineWeek)
      expect(['normal', 'high', 'critical']).toContain(task.importance)
      expect(task.status).toBe('new')
      expect(task.failurePenalty.length).toBeGreaterThan(0)
      expect(task.title.length).toBeGreaterThan(0)
      expect(task.description.length).toBeGreaterThan(0)
      const entries = Object.entries(task.requiredSkills)
      expect(entries.length).toBeGreaterThanOrEqual(1)
      expect(entries.length).toBeLessThanOrEqual(3)
      for (const [skillId, level] of entries) {
        expect(ANY_SKILL).toContain(skillId)
        expect(level).toBeGreaterThanOrEqual(1)
        expect(level).toBeLessThanOrEqual(5)
      }
    }
  })

  it('у задач ai_native-работы всегда есть ИИ-навык', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      for (const task of generateWeekTasks(createRng(seed), CONTRACTS, 2)) {
        if (task.category !== 'ai_native') continue
        const hasAiSkill = Object.keys(task.requiredSkills).some((id) => (AI_SKILLS as readonly string[]).includes(id))
        expect(hasAiSkill).toBe(true)
      }
    }
  })
})

describe('время (ТЗ 5.2, 5.8)', () => {
  const SPEC_HOURS = [10, 8, 6, 4, 2.5, 1.5]
  const task = makeTask()
  const ctx = { skillLevels: { programming: 2 } }

  it('точная таблица времени ТЗ: 10 ч → 10/8/6/4/2.5/1.5', () => {
    for (let mp = 0; mp <= 5; mp += 1) {
      const breakdown = estimateTaskHours(task, mp as TaskMeatProxy, ctx)
      expect(breakdown.timeMultiplier).toBe([1, 0.8, 0.6, 0.4, 0.25, 0.15][mp])
      expect(breakdown.difficultyFactor).toBe(1)
      expect(breakdown.skillFactor).toBe(1)
      expect(breakdown.coreHours).toBe(SPEC_HOURS[mp])
    }
  })

  it('при MP 0 итог ровно 10 ч; review/rework добавляются сверху с MP ≥ 1', () => {
    expect(estimateTaskHours(task, 0, ctx).totalHours).toBe(10)
    for (let mp = 1; mp <= 5; mp += 1) {
      const breakdown = estimateTaskHours(task, mp as TaskMeatProxy, ctx)
      const sum = breakdown.coreHours + breakdown.reviewHours + breakdown.reworkHours
      // totalHours округлён до 0.1 ч.
      expect(breakdown.totalHours).toBe(Math.round(sum * 10) / 10)
      expect(breakdown.reviewHours).toBeGreaterThanOrEqual(0.25)
    }
  })

  it('review растёт с MP и снижается от навыка evaluation', () => {
    const reviews = [0, 1, 2, 3, 4, 5].map((mp) => estimateTaskHours(task, mp as TaskMeatProxy, ctx).reviewHours)
    expect(reviews[0]).toBe(0)
    for (let i = 1; i < reviews.length; i += 1) {
      expect(reviews[i]).toBeGreaterThan(reviews[i - 1])
    }
    const withEvaluation = estimateTaskHours(task, 5, { skillLevels: { evaluation: 5 } }).reviewHours
    expect(withEvaluation).toBeLessThan(estimateTaskHours(task, 5, ctx).reviewHours)
  })

  it('rework растёт с MP и снижается от навыков проверки', () => {
    let previous = -1
    for (let mp = 0; mp <= 5; mp += 1) {
      const rework = estimateTaskHours(task, mp as TaskMeatProxy, ctx).reworkHours
      expect(rework).toBeGreaterThanOrEqual(previous)
      previous = rework
    }
    const checked = estimateTaskHours(task, 5, { skillLevels: { evaluation: 5, prompting: 5 } }).reworkHours
    expect(checked).toBeLessThan(estimateTaskHours(task, 5, ctx).reworkHours)
  })

  it('превышение требуемых навыков ускоряет работу', () => {
    const breakdown = estimateTaskHours(task, 0, { skillLevels: { programming: 5 } })
    expect(breakdown.skillFactor).toBeLessThan(1)
    expect(breakdown.coreHours).toBeLessThan(10)
  })
})

describe('токены (ТЗ 7.2, 7.4)', () => {
  const SPEC_TOKENS = [0, 500, 1200, 2500, 4500, 7000]
  const task = makeTask()

  it('точная таблица токенов ТЗ для задачи с базой 10 ч', () => {
    for (let mp = 0; mp <= 5; mp += 1) {
      expect(taskTokenCost(task, mp as TaskMeatProxy)).toBe(SPEC_TOKENS[mp])
    }
  })

  it('MP 0 бесплатен при любом объёме, качестве модели и повторных проверках', () => {
    expect(taskTokenCost(makeTask({ baseHours: 14 }), 0, 3, 5)).toBe(0)
  })

  it('расход масштабируется объёмом задачи и качеством модели', () => {
    expect(taskTokenCost(makeTask({ baseHours: 20 }), 3)).toBe(5000)
    expect(taskTokenCost(task, 3, 2)).toBe(5000)
  })

  it('повторные генерации/проверки добавляют расход (ТЗ 7.4)', () => {
    expect(taskTokenCost(task, 3, 1, 0)).toBe(2500)
    expect(taskTokenCost(task, 3, 1, 2)).toBe(3750)
    expect(taskTokenCost(task, 5, 1, 1)).toBe(8750)
  })
})

describe('навыки (ТЗ 6.1–6.3)', () => {
  const task = makeTask({ requiredSkills: { programming: 3, evaluation: 2 } })

  it('MP 0: блокирует при нехватке навыков с корректным missing', () => {
    const result = canExecuteAlone(task, { programming: 2, evaluation: 2 })
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual([{ skillId: 'programming', required: 3, current: 2 }])
  })

  it('MP 0: без уровней перечисляет все недостающие навыки', () => {
    const result = canExecuteAlone(task, {})
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual([
      { skillId: 'programming', required: 3, current: 0 },
      { skillId: 'evaluation', required: 2, current: 0 },
    ])
  })

  it('при достаточных навыках самостоятельное выполнение разрешено', () => {
    expect(canExecuteAlone(task, { programming: 3, evaluation: 4 }).ok).toBe(true)
  })
})

describe('предпросмотр (ТЗ 13.2–13.3)', () => {
  const task = makeTask()
  const ctx = { skillLevels: { programming: 2 } }

  it('MP 0: точные часы, риск отсутствует, токены 0, навыки показаны', () => {
    const preview = buildTaskPreview(task, 0, ctx)
    expect(preview.exactHours).toBe(10)
    expect(preview.hoursRange).toBeNull()
    expect(preview.hoursLabel).toBe('10 ч')
    expect(preview.aiErrorRisk).toBe('none')
    expect(preview.tokens).toBe(0)
    expect(preview.warnings).toEqual([])
    expect(preview.requiredSkills).toEqual([{ skillId: 'programming', level: 2 }])
  })

  it('MP 3: риск средний и требуется проверка — как в примере ТЗ 13.2', () => {
    const preview = buildTaskPreview(task, 3, ctx)
    expect(preview.aiErrorRisk).toBe('medium')
    expect(preview.tokens).toBe(2500)
    expect(preview.warnings).toContain('Проверка результата обязательна.')
  })

  it('MP 5: диапазон часов вместо гарантии, риск high, предупреждение Workslop', () => {
    const preview = buildTaskPreview(task, 5, ctx)
    expect(preview.exactHours).toBeNull()
    expect(preview.hoursRange).not.toBeNull()
    const [low, high] = preview.hoursRange ?? [0, 0]
    expect(low).toBeLessThan(high)
    expect(preview.hoursLabel).toContain('–')
    expect(preview.aiErrorRisk).toBe('high')
    expect(preview.tokens).toBe(7000)
    expect(preview.warnings.some((warning) => warning.includes('Workslop'))).toBe(true)
  })

  it('AI Strict при высоком MP предупреждает об увольнении', () => {
    const preview = buildTaskPreview(task, 3, { ...ctx, aiPolicy: 'strict' })
    expect(preview.warnings.some((warning) => warning.includes('AI Strict') && warning.includes('увольнен'))).toBe(true)
  })

  it('предупреждает о нехватке навыков для самостоятельной работы', () => {
    const preview = buildTaskPreview(task, 0, { skillLevels: {} })
    expect(preview.warnings.some((warning) => warning.includes('Навыков не хватает'))).toBe(true)
  })
})

describe('исполнение (ТЗ 3.3, 4.3–4.4, 5.6)', () => {
  const task = makeTask({ requiredSkills: { programming: 2 } })
  const ctx = { skillLevels: { programming: 2 }, aiPolicy: 'native' as const }

  it('детерминирован при одинаковом seed', () => {
    expect(resolveTaskExecution(createRng(77), task, 5, ctx)).toEqual(resolveTaskExecution(createRng(77), task, 5, ctx))
    expect(resolveTaskExecution(createRng(5), task, 2, ctx)).toEqual(resolveTaskExecution(createRng(5), task, 2, ctx))
  })

  it('MP 0: без нужных навыков выполнение запрещено (ТЗ 6.1)', () => {
    expect(() => resolveTaskExecution(createRng(1), task, 0, { skillLevels: {} })).toThrow(/навык/i)
  })

  it('MP 0: ровно 10 ч, ноль токенов, без Workslop, всегда done', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const result = resolveTaskExecution(createRng(seed), task, 0, ctx)
      expect(result.actualHours).toBe(10)
      expect(result.tokensSpent).toBe(0)
      expect(result.workslop).toBe(false)
      expect(result.status).toBe('done')
    }
  })

  it('MP 0: 300+ прогонов с разными seed, стрессом и AI Strict дают только done', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const result = resolveTaskExecution(createRng(seed), task, 0, {
        ...ctx,
        aiPolicy: 'strict',
        stress: (seed * 7) % 100,
      })
      expect(result.status).toBe('done')
      expect(result.workslop).toBe(false)
    }
  })

  it('MP 0: taskFailChance равна нулю — предупреждений о провале не будет', () => {
    expect(taskFailChance(task, 0, { ...ctx, aiPolicy: 'strict', stress: 100 })).toBe(0)
  })

  it('MP 0: предпросмотр при стрессе и AI Strict — без предупреждений о провале', () => {
    const preview = buildTaskPreview(task, 0, { ...ctx, aiPolicy: 'strict', stress: 100 })
    expect(preview.aiErrorRisk).toBe('none')
    expect(preview.warnings).toEqual([])
    expect(preview.hoursLabel).toBe('10 ч')
    expect(preview.tokens).toBe(0)
  })

  it('сценарий 10: высокий MP — существенно меньше часов, заметно больше токенов', () => {
    let manualHours = 0
    let autoHours = 0
    let autoTokens = 0
    let workslopCount = 0
    let failedCount = 0
    for (let seed = 1; seed <= 60; seed += 1) {
      manualHours += resolveTaskExecution(createRng(seed), task, 0, ctx).actualHours
      const auto = resolveTaskExecution(createRng(seed), task, 5, ctx)
      autoHours += auto.actualHours
      autoTokens += auto.tokensSpent
      if (auto.workslop) workslopCount += 1
      if (auto.status === 'failed') failedCount += 1
    }
    expect(manualHours).toBe(600)
    expect(autoHours).toBeLessThan(450)
    expect(autoTokens).toBeGreaterThanOrEqual(60 * 7000)
    expect(workslopCount).toBeGreaterThan(0)
    expect(failedCount).toBeGreaterThan(0)
  })

  it('AI Strict + высокий MP даёт больший шанс провала, чем AI Native (ТЗ 4.4)', () => {
    let strictFailed = 0
    let nativeFailed = 0
    for (let seed = 1; seed <= 80; seed += 1) {
      if (resolveTaskExecution(createRng(seed), task, 5, { ...ctx, aiPolicy: 'strict' }).status === 'failed') strictFailed += 1
      if (resolveTaskExecution(createRng(seed), task, 5, { ...ctx, aiPolicy: 'native' }).status === 'failed') nativeFailed += 1
    }
    expect(strictFailed).toBeGreaterThan(0)
    expect(strictFailed).toBeGreaterThan(nativeFailed)
  })

  it('стресс повышает риск провала', () => {
    let calmFailed = 0
    let stressedFailed = 0
    for (let seed = 1; seed <= 200; seed += 1) {
      if (resolveTaskExecution(createRng(seed), task, 5, ctx).status === 'failed') calmFailed += 1
      if (resolveTaskExecution(createRng(seed), task, 5, { ...ctx, stress: 100 }).status === 'failed') stressedFailed += 1
    }
    expect(stressedFailed).toBeGreaterThanOrEqual(calmFailed)
  })

  it('Workslop снижается от навыков проверки ИИ (ТЗ 6.4)', () => {
    let rawWorkslop = 0
    let checkedWorkslop = 0
    for (let seed = 1; seed <= 200; seed += 1) {
      if (resolveTaskExecution(createRng(seed), task, 5, ctx).workslop) rawWorkslop += 1
      if (
        resolveTaskExecution(createRng(seed), task, 5, {
          ...ctx,
          skillLevels: { programming: 2, evaluation: 5, prompting: 5, orchestration: 5 },
        }).workslop
      ) {
        checkedWorkslop += 1
      }
    }
    expect(checkedWorkslop).toBeLessThan(rawWorkslop)
  })
})

describe('досрочное завершение (ТЗ 5.4–5.5, сценарии 10–11)', () => {
  const execCtx = { skillLevels: { programming: 2 }, aiPolicy: 'native' as const }

  it('сценарий 10: три задачи по 10 ч ручками = 30 ч, автопилот экономит часы за токены', () => {
    const tasks = [1, 2, 3].map((index) => makeTask({ id: `t-${index}`, requiredSkills: { programming: 2 } }))
    const manualTasks = tasks.map((task) => {
      const result = resolveTaskExecution(createRng(11), task, 0, execCtx)
      return { ...task, status: result.status, actualHours: result.actualHours, tokensSpent: result.tokensSpent }
    })
    const manualSummary = jobCompletionSummary(manualTasks, 40)
    expect(manualSummary.spentHours).toBe(30)
    expect(manualSummary.savedHours).toBe(10)

    const autoTasks = tasks.map((task) => {
      const result = resolveTaskExecution(createRng(11), task, 5, execCtx)
      return { ...task, status: result.status, actualHours: result.actualHours, tokensSpent: result.tokensSpent }
    })
    const autoSummary = jobCompletionSummary(autoTasks, 40)
    expect(autoSummary.spentHours).toBeLessThan(20)
    const autoTokens = autoTasks.reduce((sum, task) => sum + (task.tokensSpent ?? 0), 0)
    expect(autoTokens).toBeGreaterThanOrEqual(3 * 7000)
  })

  it('сценарий 11: выполнено за 8 ч при стандарте 40 → экономия 32 ч', () => {
    const tasks = [
      makeTask({ id: 't-1', status: 'done', actualHours: 3 }),
      makeTask({ id: 't-2', status: 'done_with_errors', actualHours: 3 }),
      makeTask({ id: 't-3', status: 'done', actualHours: 2 }),
    ]
    const summary = jobCompletionSummary(tasks, 40)
    expect(summary.allMandatoryDone).toBe(true)
    expect(summary.spentHours).toBe(8)
    expect(summary.savedHours).toBe(32)
  })

  it('незакрытая задача отменяет досрочное завершение и экономию', () => {
    const tasks = [
      makeTask({ id: 't-1', status: 'done', actualHours: 4 }),
      makeTask({ id: 't-2', status: 'in_progress', actualHours: 4 }),
    ]
    const summary = jobCompletionSummary(tasks, 40)
    expect(summary.allMandatoryDone).toBe(false)
    expect(summary.savedHours).toBe(0)
  })

  it('перерасход не даёт отрицательной экономии', () => {
    const summary = jobCompletionSummary([makeTask({ status: 'done', actualHours: 45 })], 40)
    expect(summary.allMandatoryDone).toBe(true)
    expect(summary.savedHours).toBe(0)
  })
})

describe('последствия невыполнения (ТЗ 3.5)', () => {
  it('важности дают разные последствия', () => {
    const normal = overdueConsequences(makeTask({ importance: 'normal' }))
    const high = overdueConsequences(makeTask({ importance: 'high' }))
    const critical = overdueConsequences(makeTask({ importance: 'critical' }))
    expect(high.managerDelta).toBeLessThan(normal.managerDelta)
    expect(critical.managerDelta).toBeLessThan(high.managerDelta)
    expect(critical.firingRiskPoints).toBeGreaterThan(high.firingRiskPoints)
    expect(critical.firingRiskPoints).toBeGreaterThan(normal.firingRiskPoints)
    expect(normal.carryOver).toBe(true)
    expect(high.carryOver).toBe(true)
    expect(critical.carryOver).toBe(false)
  })

  it('категория работы масштабирует последствия', () => {
    const regular = overdueConsequences(makeTask({ importance: 'high' }))
    const joke = overdueConsequences(makeTask({ importance: 'high', category: 'joke' }))
    const aiNative = overdueConsequences(makeTask({ importance: 'high', category: 'ai_native' }))
    expect(joke.managerDelta).toBe(regular.managerDelta * 0.5)
    expect(Math.abs(joke.firingRiskPoints)).toBeLessThan(Math.abs(regular.firingRiskPoints))
    expect(aiNative.firingRiskPoints).toBeGreaterThan(regular.firingRiskPoints)
  })
})
