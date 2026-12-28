import { describe, expect, it } from 'vitest'
import { tokenShortageMessage } from './AIEngine'
import { advanceWeek, createInitialState, evaluateTaskExecution, runTaskExecution, setMeatProxy, taskModelQualityFactor } from './GameEngine'
import { generateWeekTasks, jobCompletionSummary, taskTokenCost } from './TaskEngine'
import { computeWeekBudget } from './TimeBudget'
import { createRng } from './rng'
import { migrateSave } from '../persistence/save'
import { ALL_SKILLS } from './types'
import type { CommittedTaskHour, Contract } from './types'
import type { TaskContractInput } from './TaskTypes'

function makeContract(overrides: Partial<Contract> = {}): Contract {
  return {
    id: 'contract-test',
    companyId: 'company-test',
    companyName: 'ООО «Рога и Промпты»',
    title: 'Младший разработчик',
    category: 'regular',
    aiPolicy: 'conditional',
    hourModel: 'regular',
    baseSalaryCents: 150_000_00,
    openingSalaryCents: 150_000_00,
    contractHours: 40,
    meetingsPerWeek: 2,
    meetingDurationHours: 1,
    earlyMeetings: false,
    requirements: { programming: 20 },
    bureaucracy: 10,
    managerStrictness: 10,
    managerRelation: 70,
    fireRisk: 0,
    financialHealth: 0.8,
    weeksEmployed: 0,
    probationWeeks: 0,
    traitId: 'flat',
    reviewMult: 1,
    weeklyFatigue: 2,
    weeklyEnergy: -2,
    coordinationExtra: 1,
    hourMult: 1,
    contextNote: 'Тестовый контракт',
    penaltyCents: 0,
    noShow: false,
    probationFailed: false,
    terminated: false,
    lastPerformance: 1,
    ...overrides,
  }
}

/** Стартовое состояние с контрактом и задачами недели 2 (задачи генерируются на закрытии недели 1).
 * fireRisk 0 и probationWeeks 0 — контракт детерминированно переживает закрытие недели (fireChance = 0). */
function stateWithContract(seed = 11): ReturnType<typeof createInitialState> {
  const base = createInitialState(seed)
  const { state } = advanceWeek({ ...base, contracts: [makeContract()] })
  return state
}

describe('Генерация задач недели (ТЗ 3.1)', () => {
  it('детерминирована по seed: одинаковым seed — одинаковые задачи', () => {
    const a = stateWithContract(7)
    const b = stateWithContract(7)
    expect(a.weekTasks.map((task) => task.id)).toEqual(b.weekTasks.map((task) => task.id))
    expect(a.weekTasks.map((task) => task.title)).toEqual(b.weekTasks.map((task) => task.title))
  })

  it('даёт 1–3 задачи на каждую работу', () => {
    const inputs: TaskContractInput[] = [
      { id: 'c1', companyName: 'А', category: 'regular' },
      { id: 'c2', companyName: 'Б', category: 'ai_native' },
      { id: 'c3', companyName: 'В', category: 'joke' },
    ]
    const tasks = generateWeekTasks(createRng(99), inputs, 2)
    for (const input of inputs) {
      const count = tasks.filter((task) => task.contractId === input.id).length
      expect(count).toBeGreaterThanOrEqual(1)
      expect(count).toBeLessThanOrEqual(3)
    }
    expect(tasks.every((task) => task.status === 'new')).toBe(true)
  })
})

describe('Выполнение задачи (ТЗ 5, 7, 17.4)', () => {
  it('списывает часы и токены, попадает в бюджет недели, повторный клик ничего не меняет', () => {
    let state = stateWithContract(11)
    state = setMeatProxy(state, 2)
    state = { ...state, tokenBalance: 50_000 }
    const task = state.weekTasks[0]
    const balanceBefore = state.tokenBalance
    const previewTokens = evaluateTaskExecution(state, task.id)?.tokensRequired ?? 0

    const executed = runTaskExecution(state, task.id)
    expect(executed).not.toBe(state)
    const after = executed.weekTasks.find((item) => item.id === task.id)
    expect(after?.status === 'done' || after?.status === 'done_with_errors' || after?.status === 'failed').toBe(true)
    expect(after?.actualHours).toBeGreaterThan(0)
    expect(after?.tokensSpent).toBeGreaterThanOrEqual(previewTokens)
    expect(executed.tokenBalance).toBe(balanceBefore - (after?.tokensSpent ?? 0))

    const workSlot = computeWeekBudget(executed).sources.find((source) => source.key === 'workTasks')
    expect(workSlot?.hours).toBe(after?.actualHours)
    expect(executed.committedTaskHours).toHaveLength(1)
    expect(executed.committedTaskHours[0]).toMatchObject({ taskId: task.id, week: executed.week })

    const repeated = runTaskExecution(executed, task.id)
    expect(repeated).toBe(executed)
    expect(repeated.committedTaskHours).toHaveLength(1)
  })

  it('MP0 без навыков блокирует выполнение с перечнем недостающих навыков', () => {
    let state = stateWithContract(11)
    state = setMeatProxy(state, 0)
    const task = state.weekTasks.find((item) => Object.keys(item.requiredSkills).length > 0)
    expect(task).toBeDefined()

    const evaluation = evaluateTaskExecution(state, task!.id)
    expect(evaluation?.soloMode).toBe(true)
    expect(evaluation?.precheck.ok).toBe(false)
    const skills = evaluation?.precheck.blockers.find((blocker) => blocker.type === 'skills')
    expect(skills?.message).toMatch(/требуется \d+, сейчас \d+/)

    const blocked = runTaskExecution(state, task!.id)
    expect(blocked.committedTaskHours).toHaveLength(0)
    expect(blocked.weekTasks.find((item) => item.id === task!.id)?.status).toBe('new')
    expect(blocked.notifications.some((note) => note.text.includes('Недостаточно навыков'))).toBe(true)
  })

  it('MP0 с достаточными навыками выполняется без токенов', () => {
    let state = stateWithContract(11)
    state = setMeatProxy(state, 0)
    const skills = { ...state.skills }
    for (const id of ALL_SKILLS) skills[id] = 100
    state = { ...state, skills }
    const task = state.weekTasks[0]
    const evaluation = evaluateTaskExecution(state, task.id)
    expect(evaluation?.precheck.ok).toBe(true)
    expect(evaluation?.preview.tokens).toBe(0)

    const executed = runTaskExecution(state, task.id)
    const after = executed.weekTasks.find((item) => item.id === task.id)
    expect(after?.status).toBe('done')
    expect(after?.tokensSpent).toBe(0)
    expect(executed.tokenBalance).toBe(state.tokenBalance)
    expect(executed.committedTaskHours).toHaveLength(1)
  })

  it('нехватка токенов блокирует выполнение: «Требуется N, доступно M»', () => {
    let state = stateWithContract(11)
    state = setMeatProxy(state, 2)
    state = { ...state, tokenBalance: 5 }
    const task = state.weekTasks[0]

    const evaluation = evaluateTaskExecution(state, task.id)
    expect(evaluation?.precheck.ok).toBe(false)
    const tokens = evaluation?.precheck.blockers.find((blocker) => blocker.type === 'tokens')
    expect(tokens?.message).toMatch(/Требуется \d+, доступно 5/)
    expect(tokens?.fixHint).toContain('подписку модели')

    const blocked = runTaskExecution(state, task.id)
    expect(blocked.tokenBalance).toBe(5)
    expect(blocked.committedTaskHours).toHaveLength(0)
    // ТЗ 7.3: blocking-note в формате «требуется N / осталось M» с советами, видна игроку.
    const required = evaluation?.tokensRequired ?? 0
    expect(blocked.notifications[0]?.text).toBe(tokenShortageMessage(`выполнения задачи «${task.title}»`, required, 5))
    expect(blocked.notifications[0]?.text).toContain('менее автоматизированный режим')
    expect(blocked.notifications[0]?.text).toContain('подписку на модель в AI Market')
    expect(blocked.notifications[0]?.text).toContain('бесплатную модель')
  })

  it('нехватка часов блокирует выполнение до списания', () => {
    let state = stateWithContract(11)
    state = setMeatProxy(state, 0)
    const skills = { ...state.skills }
    for (const id of ALL_SKILLS) skills[id] = 100
    state = { ...state, skills, weekPlan: { ...state.weekPlan, sleepHours: 100, restHours: 40, lifeHours: 14 } }
    const task = state.weekTasks[0]
    const evaluation = evaluateTaskExecution(state, task.id)
    expect(evaluation?.precheck.ok).toBe(false)
    expect(evaluation?.precheck.blockers.some((blocker) => blocker.type === 'time')).toBe(true)
    const blocked = runTaskExecution(state, task.id)
    expect(blocked.committedTaskHours).toHaveLength(0)
  })
})

describe('Досрочное завершение работы (ТЗ 5.4–5.5)', () => {
  it('все задачи закрыты → savedHours > 0, работа отмечена закрытой на этой неделе', () => {
    let state = stateWithContract(11)
    state = setMeatProxy(state, 1)
    const skills = { ...state.skills }
    for (const id of ALL_SKILLS) skills[id] = 100
    state = { ...state, skills, stress: 0, contracts: [makeContract({ contractHours: 80 })] }

    const taskIds = state.weekTasks.filter((task) => task.contractId === 'contract-test').map((task) => task.id)
    expect(taskIds.length).toBeGreaterThanOrEqual(1)
    let next = state
    for (const taskId of taskIds) {
      const evaluation = evaluateTaskExecution(next, taskId)
      expect(evaluation?.precheck.ok).toBe(true)
      next = runTaskExecution(next, taskId)
    }

    const tasksAfter = next.weekTasks.filter((task) => task.contractId === 'contract-test')
    const summary = jobCompletionSummary(tasksAfter, 80)
    expect(summary.allMandatoryDone).toBe(true)
    expect(summary.savedHours).toBeGreaterThan(0)
    expect(next.weeklyTaskOutcomes['contract-test']?.completedEarly).toBe(true)
    expect(next.notifications.some((note) => note.text.includes('сэкономлено'))).toBe(true)
    // Часы за недобор не начисляются: слот бюджета равен фактически потраченному.
    const workSlot = computeWeekBudget(next).sources.find((source) => source.key === 'workTasks')
    expect(workSlot?.hours).toBe(summary.spentHours)
  })
})

describe('Просрочка задач на закрытии недели (ТЗ 3.5)', () => {
  it('перенос (важность normal): статус Просрочена, дедлайн на следующую неделю, счётчики и последствия', () => {
    let state = stateWithContract(11)
    const task = state.weekTasks[0]
    state = {
      ...state,
      weekTasks: state.weekTasks.map((item) =>
        item.id === task.id ? { ...item, deadlineWeek: state.week, importance: 'normal' } : item,
      ),
    }
    const relationBefore = state.contracts[0].managerRelation

    const { state: closed, report } = advanceWeek(state)
    const after = closed.weekTasks.find((item) => item.id === task.id)
    expect(after?.status).toBe('overdue')
    expect(after?.deadlineWeek).toBe(closed.week)

    const counters = report.taskOutcomes?.['contract-test']
    expect(counters).toBeDefined()
    expect(counters?.overdueTasks).toBeGreaterThan(0)
    expect(closed.contracts.find((contract) => contract.id === 'contract-test')?.managerRelation).toBeLessThan(
      relationBefore,
    )
    expect(closed.notifications.some((note) => note.text.includes(task.title))).toBe(true)
  })

  it('провал (важность critical): статус Провалена, задача уходит с недели, счётчик failedTasks', () => {
    let state = stateWithContract(11)
    const task = state.weekTasks[0]
    state = {
      ...state,
      weekTasks: state.weekTasks.map((item) =>
        item.id === task.id ? { ...item, deadlineWeek: state.week, importance: 'critical' } : item,
      ),
    }
    const relationBefore = state.contracts[0].managerRelation

    const { state: closed, report } = advanceWeek(state)
    // Проваленная задача не переносится: статус failed, из weekTasks её убирает закрытие недели.
    expect(closed.weekTasks.find((item) => item.id === task.id)).toBeUndefined()
    expect(report.taskOutcomes?.['contract-test']?.failedTasks).toBeGreaterThan(0)
    expect(closed.contracts.find((contract) => contract.id === 'contract-test')?.managerRelation).toBeLessThan(
      relationBefore,
    )
    expect(closed.notifications.some((note) => note.text.includes(task.title))).toBe(true)
  })
})

describe('Перегруз недели из-за задач (раздел 1.3 ТЗ)', () => {
  it('advanceWeek возвращает тот же state и weekError с источником «Рабочие задачи»', () => {
    let state = stateWithContract(11)
    const filler: CommittedTaskHour = {
      operationId: `${state.week}:task:filler`,
      taskId: 'filler',
      taskTitle: 'Перенос легаси',
      contractId: 'contract-test',
      week: state.week,
      hours: 100,
    }
    state = { ...state, committedTaskHours: [...state.committedTaskHours, filler] }
    expect(computeWeekBudget(state).total).toBeGreaterThan(168)

    const { state: same, report } = advanceWeek(state)
    expect(same).toBe(state)
    expect(report.weekError).toBeDefined()
    const source = report.weekError?.sources.find((item) => item.label === 'Рабочие задачи')
    expect(source?.screen).toBe('work')
    expect(source?.hours).toBe(100)
  })
})

describe('Миграция сейвов на схему 3', () => {
  it('схема 2 → 3: новые поля получают значения по умолчанию', () => {
    const fresh = createInitialState(1)
    const legacy: Record<string, unknown> = { ...(fresh as unknown as Record<string, unknown>), schemaVersion: 2 }
    delete legacy.weekTasks
    delete legacy.committedTaskHours
    delete legacy.weeklyTaskOutcomes
    const blob = { schemaVersion: 2, state: legacy, ui: { screen: 'home', soundOn: true, reducedMotion: false } }
    const migrated = migrateSave(blob)
    expect(migrated).not.toBeNull()
    expect(migrated!.state.schemaVersion).toBe(5)
    expect(migrated!.state.weekTasks).toEqual([])
    expect(migrated!.state.committedTaskHours).toEqual([])
    expect(migrated!.state.weeklyTaskOutcomes).toEqual({})
  })

  it('цепочка 1 → 3: старый сейв открывается', () => {
    const fresh = createInitialState(1)
    const legacy: Record<string, unknown> = { ...(fresh as unknown as Record<string, unknown>), schemaVersion: 1 }
    delete legacy.processedOperationIds
    delete legacy.committedInterviewHours
    delete legacy.weekTasks
    delete legacy.committedTaskHours
    delete legacy.weeklyTaskOutcomes
    const blob = { schemaVersion: 1, state: legacy, ui: { screen: 'home', soundOn: true, reducedMotion: false } }
    const migrated = migrateSave(blob)
    expect(migrated).not.toBeNull()
    expect(migrated!.state.schemaVersion).toBe(5)
    expect(migrated!.state.processedOperationIds).toEqual([])
    expect(migrated!.state.committedInterviewHours).toEqual([])
    expect(migrated!.state.weekTasks).toEqual([])
    expect(migrated!.state.committedTaskHours).toEqual([])
    expect(migrated!.state.weeklyTaskOutcomes).toEqual({})
  })
})

describe('Модель и токены (ТЗ 7.2)', () => {
  it('бесплатная модель даёт множитель 1, платная — больше', () => {
    const fresh = createInitialState(1)
    expect(taskModelQualityFactor(fresh)).toBe(1)
    const paid = { ...fresh, modelId: 'opus-mamkin' }
    expect(taskModelQualityFactor(paid)).toBeGreaterThan(1)
  })

  it('taskTokenCost масштабируется объёмом задачи и Meat Proxy', () => {
    const state = stateWithContract(11)
    const task = state.weekTasks[0]
    const mp1 = taskTokenCost(task, 1, 1)
    const mp5 = taskTokenCost(task, 5, 1)
    expect(mp1).toBeGreaterThan(0)
    expect(mp5).toBeGreaterThan(mp1)
  })
})
