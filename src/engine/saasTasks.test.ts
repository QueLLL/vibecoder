import { describe, expect, it } from 'vitest'
import { SAAS_MVP_HOURS, SAAS_MVP_TASK_COUNT, SAAS_MVP_TOKENS } from './config'
import {
  createInitialState,
  evaluateTaskExecution,
  runTaskExecution,
  setMeatProxy,
  startSaas,
  taskSkillLevels,
} from './GameEngine'
import { migrateSave } from '../persistence/save'
import {
  SAAS_CONTRACT_ID,
  SAAS_TASK_REF_MP,
  buildContractTaskQueue,
  generateSaasMvpTasks,
  openSaasTasks,
} from './SaasTasksEngine'
import { taskTokenCost } from './TaskEngine'
import { computeWeekBudget } from './TimeBudget'
import type { Task } from './TaskTypes'
import type { GameState, SaveBlob } from './types'

const MIGRATION_UI = { screen: 'work' as const, soundOn: true, reducedMotion: false }

/** Стартовый стейт с SaaS в разработке: на $2000 стартовых MVP за $1500 доступен. */
function stateWithSaas(): GameState {
  const state = startSaas(createInitialState(1))
  expect(state.saas).toHaveLength(1)
  return state
}

/** MP0 требует навыков — для детерминированного выполнения поднимаем программирование и промптинг. */
function readyForSolo(state: GameState): GameState {
  return { ...state, skills: { ...state.skills, programming: 60, prompting: 40 } }
}

describe('генерация задач MVP SaaS', () => {
  it('разбивает MVP на 4–6 задач, сумма часов ровно 40', () => {
    const tasks = generateSaasMvpTasks({ id: 'saas-1-0', name: 'ПромптБулка', startedWeek: 1 }, SAAS_MVP_HOURS)
    expect(tasks.length).toBeGreaterThanOrEqual(4)
    expect(tasks.length).toBeLessThanOrEqual(6)
    expect(SAAS_MVP_TASK_COUNT).toBe(tasks.length)
    const hours = tasks.reduce((sum, task) => sum + task.baseHours, 0)
    expect(hours).toBe(SAAS_MVP_HOURS)
  })

  it('плановая сумма токенов по таблице taskTokenCost сходится к 12000 ±5%', () => {
    const tasks = generateSaasMvpTasks({ id: 'saas-1-0', name: 'ПромптБулка', startedWeek: 1 }, SAAS_MVP_HOURS)
    const tokens = tasks.reduce((sum, task, index) => sum + taskTokenCost(task, SAAS_TASK_REF_MP[index]), 0)
    expect(tokens).toBeGreaterThanOrEqual(SAAS_MVP_TOKENS * 0.95)
    expect(tokens).toBeLessThanOrEqual(SAAS_MVP_TOKENS * 1.05)
  })

  it('генерация детерминирована по продукту', () => {
    const product = { id: 'saas-3-1', name: 'ДедлайнCRM', startedWeek: 3 }
    expect(generateSaasMvpTasks(product, 30)).toEqual(generateSaasMvpTasks(product, 30))
    expect(generateSaasMvpTasks(product, 30)).not.toEqual(generateSaasMvpTasks({ ...product, id: 'saas-3-2' }, 30))
  })

  it('задачи ссылаются на контракт saas и живут без недели в id', () => {
    const tasks = generateSaasMvpTasks({ id: 'saas-2-0', name: 'ТокенКасса', startedWeek: 2 }, SAAS_MVP_HOURS)
    for (const task of tasks) {
      expect(task.contractId).toBe(SAAS_CONTRACT_ID)
      expect(task.companyName).toBe('ТокенКасса')
      expect(task.id.startsWith('saas-2-0-mvp-')).toBe(true)
      expect(task.status).toBe('new')
    }
  })

  it('остаток часов раскладывается без потерь, пустой остаток не даёт задач', () => {
    const tasks = generateSaasMvpTasks({ id: 'p', name: 'n', startedWeek: 1 }, 13)
    expect(tasks.reduce((sum, task) => sum + task.baseHours, 0)).toBe(13)
    expect(generateSaasMvpTasks({ id: 'p', name: 'n', startedWeek: 1 }, 0)).toEqual([])
  })
})

describe('выполнение задач MVP через общий путь задач', () => {
  it('MP0: часы списываются идемпотентно, после последней задачи MVP запущен', () => {
    let state = readyForSolo(setMeatProxy(stateWithSaas(), 0))
    const tasks = state.saasTasks
    expect(openSaasTasks(tasks)).toHaveLength(tasks.length)

    let soloHours = 0
    for (const task of tasks) {
      const evaluation = evaluateTaskExecution(state, task.id)
      expect(evaluation?.executable).toBe(true)
      state = runTaskExecution(state, task.id)
      const done = state.saasTasks.find((item) => item.id === task.id)!
      expect(done.status).toBe('done')
      soloHours += done.actualHours ?? 0
      // Раздел 17.4 ТЗ: повторный вызов той же операции ничего не делает.
      expect(runTaskExecution(state, task.id)).toBe(state)
      expect(state.committedTaskHours.filter((item) => item.taskId === task.id)).toHaveLength(1)
    }

    const product = state.saas[0]
    expect(product.launched).toBe(true)
    // Часы и токены задач капают в продукт (ТЗ B.3).
    expect(product.hoursInvested).toBeCloseTo(soloHours, 5)
    expect(product.tokensSpent).toBe(0)
    expect(openSaasTasks(state.saasTasks)).toHaveLength(0)
    // Часы задач MVP живут в слоте SaaS, а не в «Рабочих задачах».
    const budget = computeWeekBudget(state)
    expect(budget.sources.find((item) => item.key === 'saas')?.hours).toBeCloseTo(soloHours, 5)
    expect(budget.sources.find((item) => item.key === 'workTasks')).toBeUndefined()
  })

  it('MP3: токены списываются один раз, часы уходят в слот SaaS', () => {
    let state = setMeatProxy({ ...stateWithSaas(), tokenBalance: 50_000 }, 3)
    const task = state.saasTasks[0]
    state = runTaskExecution(state, task.id)
    const done = state.saasTasks.find((item) => item.id === task.id)!
    expect(done.tokensSpent).toBeGreaterThan(0)
    expect(state.tokenBalance).toBe(50_000 - done.tokensSpent!)
    expect(state.committedTaskHours).toHaveLength(1)
    expect(state.committedTaskHours[0].contractId).toBe(SAAS_CONTRACT_ID)
    // Повторный клик не списывает токены и часы второй раз.
    const repeated = runTaskExecution(state, task.id)
    expect(repeated).toBe(state)
    expect(repeated.tokenBalance).toBe(state.tokenBalance)
  })
})

describe('миграция схемы 4 → 5', () => {
  function legacyStateWithSaas(): GameState {
    const state = startSaas(createInitialState(1))
    const { saasTasks: _drop, ...rest } = state
    void _drop
    const legacy = { ...rest } as GameState
    legacy.schemaVersion = 4
    // Схема 4: часы MVP выработаны старым сливом частично, план-часы ещё стоят.
    legacy.saas = state.saas.map((item) => ({ ...item, hoursInvested: 25, tokensSpent: 3_000 }))
    legacy.weekPlan = { ...legacy.weekPlan, saasHours: { [state.saas[0].id]: 10 } }
    return legacy
  }

  it('сейву с SaaS в разработке генерирует задачи из оставшихся часов', () => {
    const migrated = migrateSave({ schemaVersion: 4, state: legacyStateWithSaas(), ui: MIGRATION_UI })
    expect(migrated).not.toBeNull()
    expect(migrated!.state.schemaVersion).toBe(5)
    const tasks = migrated!.state.saasTasks
    expect(tasks.length).toBeGreaterThanOrEqual(1)
    const hours = tasks.reduce((sum, task) => sum + task.baseHours, 0)
    expect(hours).toBe(SAAS_MVP_HOURS - 25)
    expect(tasks.every((task) => task.contractId === SAAS_CONTRACT_ID)).toBe(true)
    // Устаревшие план-часы MVP убраны: прогресс теперь только через задачи.
    expect(Object.keys(migrated!.state.weekPlan.saasHours)).toHaveLength(0)
  })

  it('сейву без SaaS оставляет пустую очередь, выработанный MVP запускает', () => {
    const plain = createInitialState(1)
    const migrated = migrateSave({ schemaVersion: 4, state: { ...plain, schemaVersion: 4 }, ui: MIGRATION_UI })
    expect(migrated!.state.saasTasks).toEqual([])

    const drained = legacyStateWithSaas()
    drained.saas = drained.saas.map((item) => ({ ...item, hoursInvested: SAAS_MVP_HOURS, tokensSpent: 4_000 }))
    const drainedMigrated = migrateSave({ schemaVersion: 4, state: drained, ui: MIGRATION_UI })
    // Часы выработаны, задач не осталось — по ТЗ B.4 MVP считается выполненным.
    expect(drainedMigrated!.state.saasTasks).toEqual([])
    expect(drainedMigrated!.state.saas[0].launched).toBe(true)
  })

  it('актуальный сейв возвращается как есть, неизвестная схема отклоняется', () => {
    const blob: SaveBlob = { schemaVersion: 5, state: stateWithSaas(), ui: MIGRATION_UI }
    expect(migrateSave(blob)).toBe(blob)
    expect(migrateSave({ ...blob, state: { ...blob.state, schemaVersion: 6 } })).toBeNull()
  })
})

describe('очередь задач по компаниям', () => {
  function task(partial: Partial<Task> & { id: string; contractId: string; companyName: string }): Task {
    return {
      title: partial.id,
      description: '',
      category: 'regular',
      complexity: 2,
      requiredSkills: {},
      baseHours: 6,
      deadlineWeek: 3,
      importance: 'normal',
      failurePenalty: '',
      status: 'new',
      ...partial,
    }
  }

  it('компания за компанией: порядок компаний по ближайшему дедлайну, внутри — по дедлайну', () => {
    const tasks: Task[] = [
      task({ id: 'a2', contractId: 'a', companyName: 'Альфа', deadlineWeek: 5 }),
      task({ id: 'b1', contractId: 'b', companyName: 'Бета', deadlineWeek: 2 }),
      task({ id: 'a1', contractId: 'a', companyName: 'Альфа', deadlineWeek: 3 }),
      task({ id: 'c-done', contractId: 'c', companyName: 'Гамма', deadlineWeek: 1, status: 'done' }),
    ]
    const queue = buildContractTaskQueue(tasks)
    expect(queue.map((group) => group.contractId)).toEqual(['b', 'a'])
    expect(queue[1].tasks.map((item) => item.id)).toEqual(['a1', 'a2'])
    expect(queue[0].openCount).toBe(1)
    // Выполненные задачи не попадают в очередь и не считаются в бейдже.
    expect(queue.find((group) => group.contractId === 'c')).toBeUndefined()
  })

  it('внутри компании при равном дедлайне важнее задача идёт первой', () => {
    const tasks: Task[] = [
      task({ id: 'n', contractId: 'a', companyName: 'Альфа', deadlineWeek: 3, importance: 'normal' }),
      task({ id: 'c', contractId: 'a', companyName: 'Альфа', deadlineWeek: 3, importance: 'critical' }),
    ]
    expect(buildContractTaskQueue(tasks)[0].tasks.map((item) => item.id)).toEqual(['c', 'n'])
  })

  it('startSaas создаёт очередь задач MVP', () => {
    const state = stateWithSaas()
    expect(state.saasTasks.length).toBeGreaterThanOrEqual(4)
    expect(state.saas.some((product) => !product.sold)).toBe(true)
    // Навыки уровня 0 не блокируют вайбкодинг: проверка навыков только при MP0.
    expect(taskSkillLevels(state.skills).programming).toBe(0)
  })
})
