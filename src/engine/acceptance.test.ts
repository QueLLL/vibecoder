import { describe, expect, it } from 'vitest'
import {
  acceptOffer,
  advanceWeek,
  applyToVacancy,
  createInitialState,
  evaluateTaskExecution,
  jobRiskInput,
  runInterviewStage,
  runTaskExecution,
  setMeatProxy,
  stagesForVacancy,
  updatePlan,
} from './GameEngine'
import { computeJobRisk } from './RiskEngine'
import { jobCompletionSummary } from './TaskEngine'
import { computeWeekBudget } from './TimeBudget'
import { migrateSave } from '../persistence/save'
import { ALL_SKILLS } from './types'
import type { Contract, GameState, MeatProxyLevel, Skills, SkillId, Vacancy } from './types'
import type { Task } from './TaskTypes'
import type { RiskInput } from './RiskEngine'
import type { TaskEvaluation } from './GameEngine'

/**
 * Приёмочные сценарии ТЗ §19 (этап 6, QA & Integration).
 * Игровая механика проверяется на движке напрямую: детерминированные seed,
 * состояние через createInitialState + действия движка.
 * §19.7 (событие применяется сразу и один раз) покрыт в events.integration.test.ts — не дублируется.
 * UI-сценарии (тур, шкала времени, модалки, живая миграция сейва) — в e2e/acceptance.spec.ts.
 */

const MAX_SKILLS: Skills = Object.fromEntries(ALL_SKILLS.map((id) => [id, 100])) as Record<SkillId, number>

const AI_ERROR_RISK_ORDER = ['none', 'low', 'medium', 'high']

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

function makeVacancy(id: string, overrides: Partial<Vacancy> = {}): Vacancy {
  return {
    id,
    companyId: 'company-qa',
    companyName: 'ООО «Шесть этапов»',
    title: 'Senior Prompt Engineer',
    category: 'ai_native',
    aiPolicy: 'native',
    hourModel: 'regular',
    salaryCents: 250_000_00,
    contractHours: 40,
    meetingsPerWeek: 2,
    requirements: { programming: 40 },
    interviewFormat: 'panel',
    blurb: 'Многоэтапный отбор для приёмочных тестов.',
    absurdity: 10,
    traitId: 'flat',
    ...overrides,
  }
}

function makeTask(overrides: Partial<Task> & Pick<Task, 'id'>): Task {
  return {
    contractId: 'contract-test',
    companyName: 'ООО «Рога и Промпты»',
    title: 'Тестовая задача',
    description: 'Задача для приёмочного сценария.',
    category: 'regular',
    complexity: 1,
    requiredSkills: { programming: 5 },
    baseHours: 10,
    deadlineWeek: 99,
    importance: 'normal',
    failurePenalty: 'Тестовый штраф.',
    status: 'new',
    ...overrides,
  }
}

/** Неделя 2 с задачами активных работ (задачи генерируются на закрытии недели 1). */
function stateWithContracts(seed: number, contracts: Contract[]): GameState {
  return advanceWeek({ ...createInitialState(seed), contracts }).state
}

function taskOf(state: GameState, taskId: string): Task {
  const task = state.weekTasks.find((item) => item.id === taskId)
  expect(task).toBeDefined()
  return task!
}

describe('Приёмочные сценарии ТЗ §19', () => {
  it('§19.1: план 175 ч не даёт закрыть неделю: перерасход 7 ч, источники с экранами, починка планом', () => {
    let state = createInitialState(11)
    state = updatePlan(state, { sleepHours: 80, restHours: 48, lifeHours: 47 })
    expect(computeWeekBudget(state).total).toBe(175)

    const first = advanceWeek(state)
    expect(first.state).toBe(state)
    const weekError = first.report.weekError
    expect(weekError).toBeDefined()
    expect(weekError?.overByHours).toBe(7)
    const labels = weekError?.sources.map((source) => source.label) ?? []
    expect(labels).toEqual(expect.arrayContaining(['Сон', 'Отдых', 'Быт']))
    for (const source of weekError?.sources ?? []) {
      expect(source.hours).toBeGreaterThan(0)
      expect(source.screen.length).toBeGreaterThan(0)
    }

    // Игрок срезает 7 ч — неделя закрывается штатно.
    const fixed = updatePlan(state, { lifeHours: 40 })
    const second = advanceWeek(fixed)
    expect(second.report.weekError).toBeUndefined()
    expect(second.state.week).toBe(state.week + 1)
  })

  it('§19.2: три работы — у каждой 1–3 задачи, исходы одной работы не трогают другие', () => {
    const contracts = [
      makeContract({ id: 'qa-jobs-a', companyName: 'Альфа' }),
      makeContract({ id: 'qa-jobs-b', companyName: 'Бета', category: 'ai_native' }),
      makeContract({ id: 'qa-jobs-c', companyName: 'Гамма', category: 'joke' }),
    ]
    const state = stateWithContracts(11, contracts)
    for (const contract of contracts) {
      const count = state.weekTasks.filter((task) => task.contractId === contract.id).length
      expect(count).toBeGreaterThanOrEqual(1)
      expect(count).toBeLessThanOrEqual(3)
    }

    // Выполняем задачи только Альфы (MP0, навыки в максимуме — детерминированный исход).
    let next = setMeatProxy(state, 0)
    next = { ...next, skills: MAX_SKILLS }
    const alphaIds = state.weekTasks.filter((task) => task.contractId === 'qa-jobs-a').map((task) => task.id)
    expect(alphaIds.length).toBeGreaterThanOrEqual(1)
    for (const taskId of alphaIds) next = runTaskExecution(next, taskId)

    const alphaAfter = next.weeklyTaskOutcomes['qa-jobs-a']
    expect(alphaAfter?.spentHours).toBeGreaterThan(0)
    expect(next.weeklyTaskOutcomes['qa-jobs-b']).toEqual(state.weeklyTaskOutcomes['qa-jobs-b'])
    expect(next.weeklyTaskOutcomes['qa-jobs-c']).toEqual(state.weeklyTaskOutcomes['qa-jobs-c'])
    expect(next.committedTaskHours.every((item) => item.contractId === 'qa-jobs-a')).toBe(true)
  })

  it('§19.3: ноль токенов при Meat Proxy 4 — блокировка с требуемой суммой и советами; бесплатный путь доступен', () => {
    let state = stateWithContracts(11, [makeContract()])
    state = setMeatProxy(state, 4)
    state = { ...state, tokenBalance: 0 }
    const task = state.weekTasks[0]

    const evaluation = evaluateTaskExecution(state, task.id)
    expect(evaluation?.precheck.ok).toBe(false)
    const blocker = evaluation?.precheck.blockers.find((item) => item.type === 'tokens')
    expect(blocker?.message).toMatch(/Требуется \d+, доступно 0/)
    expect(blocker?.required).toBe(evaluation?.tokensRequired)
    expect(blocker?.required).toBeGreaterThan(0)
    expect(blocker?.fixHint).toContain('подписку модели')

    const blocked = runTaskExecution(state, task.id)
    expect(blocked.tokenBalance).toBe(0)
    expect(taskOf(blocked, task.id).status).toBe('new')
    expect(blocked.committedTaskHours).toHaveLength(0)
    // ТЗ 7.3: blocking-note игроку с требуемой суммой и советами.
    const note = blocked.notifications[0]?.text ?? ''
    expect(note).toMatch(/требуется \d+ токенов/)
    expect(note).toContain('осталось 0')
    expect(note).toContain('Советы:')
    expect(note).toContain('бесплатную модель')

    // Бесплатный путь: Meat Proxy 0 и прокачанные навыки — выполнение без токенов.
    let free = setMeatProxy(state, 0)
    free = { ...free, skills: MAX_SKILLS }
    const freeEvaluation = evaluateTaskExecution(free, task.id)
    expect(freeEvaluation?.precheck.ok).toBe(true)
    expect(freeEvaluation?.preview.tokens).toBe(0)
    const done = runTaskExecution(free, task.id)
    expect(taskOf(done, task.id).status).toBe('done')
    expect(taskOf(done, task.id).tokensSpent).toBe(0)
    expect(done.tokenBalance).toBe(0)
  })

  it('§19.4: нехватка навыков в соло-режиме — блокер с перечнем и подсказкой «Прокачай навыки»', () => {
    let state = stateWithContracts(11, [makeContract()])
    state = setMeatProxy(state, 0)
    const task = state.weekTasks.find((item) => Object.keys(item.requiredSkills).length > 0)
    expect(task).toBeDefined()

    const evaluation = evaluateTaskExecution(state, task!.id)
    expect(evaluation?.soloMode).toBe(true)
    expect(evaluation?.precheck.ok).toBe(false)
    const blocker = evaluation?.precheck.blockers.find((item) => item.type === 'skills')
    expect(blocker?.message).toMatch(/Недостаточно навыков/)
    expect(blocker?.message).toMatch(/требуется \d+, сейчас \d+/)
    expect(blocker?.fixHint).toContain('Прокачай навыки')

    const blocked = runTaskExecution(state, task!.id)
    expect(blocked.committedTaskHours).toHaveLength(0)
    expect(taskOf(blocked, task!.id).status).toBe('new')
  })

  it('§19.5: шесть этапов собеседования: часы по этапам, нехватка часов переносит этап, прогресс живёт через недели, финал даёт оффер', () => {
    // Детерминированно ищем id вакансии с 6 этапами (воронка считается из id).
    let vacancyId = ''
    for (let index = 0; index < 500; index += 1) {
      const candidate = `vac-qa-${index}`
      if (stagesForVacancy(makeVacancy(candidate)).length === 6) {
        vacancyId = candidate
        break
      }
    }
    expect(vacancyId).not.toBe('')
    const vacancy = makeVacancy(vacancyId)

    // Свободных часов 10 (168 − 80 − 48 − 30): вмещаются ровно первые 5 этапов (1+2+3+3+1).
    function flow(seed: number): GameState {
      let state = { ...createInitialState(seed), market: [vacancy], skills: MAX_SKILLS }
      state = updatePlan(state, { sleepHours: 80, restHours: 48, lifeHours: 30 })
      state = applyToVacancy(state, vacancy.id)
      return state
    }
    function runFiveStages(state: GameState): GameState {
      const appId = state.applications[0]!.id
      for (let index = 0; index < 5; index += 1) {
        const next = runInterviewStage(state, appId)
        expect(next).not.toBe(state)
        state = next
      }
      return state
    }

    // Навыки в максимуме — каждый этап проходится детерминированно; ищем seed без обрыва заявки.
    let prepared: GameState | null = null
    let appId = ''
    for (let seed = 1; seed <= 80 && !prepared; seed += 1) {
      let state = runFiveStages(flow(seed))
      appId = state.applications[0]!.id
      expect(state.applications[0]!.stages.map((stage) => stage.hours)).toEqual([1, 2, 3, 3, 1, 1])
      // Часы пяти этапов уже в бюджете недели: слот «Собеседования» = 10 ч.
      expect(computeWeekBudget(state).sources.find((source) => source.key === 'interviews')?.hours).toBe(10)
      // Шестой этап не помещается: свободно 0 ч.
      const blocked = runInterviewStage(state, appId)
      expect(blocked.applications[0]!.currentStageIndex).toBe(5)
      expect(blocked.committedInterviewHours).toHaveLength(5)
      expect(blocked.notifications[0]?.text).toMatch(/требует 1 ч, свободно 0 ч/)
      const { state: closed } = advanceWeek(state)
      if (closed.applications.some((item) => item.id === appId && item.status === 'in_progress')) prepared = closed
    }
    expect(prepared).not.toBeNull()

    // Прогресс пережил закрытие недели: 5 этапов сдано, шестой ждёт.
    const week2 = prepared!
    const app2 = week2.applications.find((item) => item.id === appId)!
    expect(app2.currentStageIndex).toBe(5)
    expect(app2.stages.filter((stage) => stage.status === 'passed')).toHaveLength(5)
    expect(week2.committedInterviewHours.filter((item) => item.applicationId === appId)).toHaveLength(5)

    // Шестой этап проходит уже в новой неделе и создаёт оффер.
    const final = runInterviewStage(week2, appId)
    const appFinal = final.applications.find((item) => item.id === appId)!
    expect(appFinal.status).toBe('offered')
    expect(appFinal.stages[5]?.status).toBe('passed')
    expect(final.committedInterviewHours.some((item) => item.stageIndex === 5 && item.week === week2.week)).toBe(true)
    expect(final.offers.some((offer) => offer.id === `offer-${appId}`)).toBe(true)

    const hired = acceptOffer(final, `offer-${appId}`)
    expect(hired.contracts.some((contract) => contract.id === `contract-offer-${appId}`)).toBe(true)
  })

  it('§19.5: неделя может оборвать собеседование: заявка снята, игрок уведомлён', () => {
    const vacancy = makeVacancy('vac-qa-interrupt')
    let interrupted = false
    for (let seed = 1; seed <= 120 && !interrupted; seed += 1) {
      let state = { ...createInitialState(seed), market: [vacancy], skills: MAX_SKILLS }
      state = applyToVacancy(state, vacancy.id)
      const appId = state.applications[0]!.id
      state = runInterviewStage(state, appId)
      const app = state.applications.find((item) => item.id === appId)
      if (app?.status !== 'in_progress') continue
      const { state: closed } = advanceWeek(state)
      const note = closed.notifications.map((item) => item.text).find(
        (text) => text.includes('вакансию закрыли') || text.includes('выбрали другого'),
      )
      if (note) {
        interrupted = true
        expect(closed.applications.some((item) => item.id === appId)).toBe(false)
      }
    }
    expect(interrupted).toBe(true)
  })

  it('§19.6: провал задач бьёт по риску только этой работы с видимыми причинами; нарушение AI Policy даёт отдельную причину', () => {
    const alpha = makeContract({ id: 'qa-risk-a', companyName: 'Альфа', aiPolicy: 'strict' })
    const beta = makeContract({ id: 'qa-risk-b', companyName: 'Бета', aiPolicy: 'conditional' })
    let state = stateWithContracts(11, [alpha, beta])
    // У Альфы задачи критичные с дедлайном на этой неделе → провал при закрытии; у Беты дедлайны далеко.
    state = setMeatProxy(state, 5)
    state = {
      ...state,
      weekTasks: state.weekTasks.map((task) =>
        task.contractId === 'qa-risk-a'
          ? { ...task, importance: 'critical' as const, deadlineWeek: state.week }
          : { ...task, deadlineWeek: state.week + 5 },
      ),
    }

    const { state: closed, report } = advanceWeek(state)
    const outcomes = report.taskOutcomes ?? {}
    expect(outcomes['qa-risk-a']?.failedTasks).toBeGreaterThan(0)
    expect(outcomes['qa-risk-b']?.failedTasks ?? 0).toBe(0)
    expect(outcomes['qa-risk-b']?.overdueTasks ?? 0).toBe(0)

    // jobRiskInput читает weeklyTaskOutcomes; на вход RiskEngine подаются те же счётчики, что ушли в отчёт.
    const contractA = closed.contracts.find((item) => item.id === 'qa-risk-a')!
    const contractB = closed.contracts.find((item) => item.id === 'qa-risk-b')!
    const counters = { ...closed, weeklyTaskOutcomes: outcomes }
    const riskA = computeJobRisk(jobRiskInput(counters, contractA))
    const riskB = computeJobRisk(jobRiskInput(counters, contractB))
    expect(riskA.riskPercent).toBeGreaterThan(riskB.riskPercent)
    expect(riskA.reasons.join(' ')).toMatch(/не выполнен/)
    expect(riskA.reasons.join(' ')).toContain('Высокий Meat Proxy (5/5) при политике AI Strict')
    expect(riskB.reasons.join(' ')).not.toMatch(/не выполнен/)
    expect(riskB.reasons.join(' ')).not.toContain('Высокий Meat Proxy')

    // Нарушение политики ИИ — отдельная видимая причина (ТЗ 10.3).
    const withViolation: RiskInput = {
      ...jobRiskInput(counters, contractA),
      aiPolicyViolations: { level: 'serious', count: 2 },
    }
    const violationRisk = computeJobRisk(withViolation)
    expect(violationRisk.reasons.join(' ')).toContain('AI Policy')
    expect(violationRisk.riskPercent).toBeGreaterThan(riskA.riskPercent)
  })

  it('§19.8: Meat Proxy 0→5 пересчитывает предпросмотр; подтверждение списывает ровно показанные часы и токены', () => {
    let base = stateWithContracts(11, [makeContract()])
    base = { ...base, tokenBalance: 200_000 }
    const task = base.weekTasks[0]

    const evaluations: TaskEvaluation[] = []
    for (let level = 0; level <= 5; level += 1) {
      const state = setMeatProxy(base, level as MeatProxyLevel)
      const evaluation = evaluateTaskExecution(state, task.id)
      expect(evaluation).not.toBeNull()
      evaluations.push(evaluation!)
    }
    // MP0: точные часы и ноль токенов; MP≥1: диапазон часов и растущая цена.
    expect(evaluations[0].preview.exactHours).not.toBeNull()
    expect(evaluations[0].preview.tokens).toBe(0)
    for (let level = 1; level <= 5; level += 1) {
      expect(evaluations[level].preview.exactHours).toBeNull()
      expect(evaluations[level].preview.hoursRange).not.toBeNull()
      expect(evaluations[level].preview.tokens).toBeGreaterThan(evaluations[level - 1].preview.tokens)
      const risk = (evaluation: typeof evaluations[number]) =>
        AI_ERROR_RISK_ORDER.indexOf(evaluation.preview.aiErrorRisk)
      expect(risk(evaluations[level])).toBeGreaterThanOrEqual(risk(evaluations[level - 1]))
    }

    // Детерминированное списание: MP1 + навыки проверки 5 → повторных генераций нет,
    // фактические часы и токены совпадают с предпросмотром один в один.
    let deterministic = setMeatProxy(base, 1)
    deterministic = { ...deterministic, skills: MAX_SKILLS }
    const preview = evaluateTaskExecution(deterministic, task.id)!.preview
    expect(preview.hoursRange![0]).toBe(preview.hoursRange![1])
    const before = deterministic.tokenBalance
    const executed = runTaskExecution(deterministic, task.id)
    const after = taskOf(executed, task.id)
    expect(after.tokensSpent).toBe(preview.tokens)
    expect(executed.tokenBalance).toBe(before - preview.tokens)
    expect(after.actualHours).toBe(preview.hoursRange![0])
    expect(executed.committedTaskHours[0]?.hours).toBe(preview.hoursRange![0])
  })

  it('§19.9: сейв→рестарт: выполненные операции не повторяются, прогресс и часы на месте', () => {
    let state = stateWithContracts(11, [makeContract()])
    state = setMeatProxy(state, 0)
    state = { ...state, skills: MAX_SKILLS }
    const first = state.weekTasks[0]
    const second = state.weekTasks[1] ?? state.weekTasks[0]
    state = runTaskExecution(state, first.id)
    const before = taskOf(state, first.id)

    // Перезапуск: состояние прошло через JSON-сериализацию и migrateSave.
    const blob = {
      schemaVersion: 5,
      state: JSON.parse(JSON.stringify(state)) as GameState,
      ui: { screen: 'work' as const, soundOn: true, reducedMotion: false },
    }
    const migrated = migrateSave(blob)
    expect(migrated).not.toBeNull()
    const restored = migrated!.state
    expect(restored.schemaVersion).toBe(5)
    expect(restored.committedTaskHours).toEqual(state.committedTaskHours)
    expect(restored.processedOperationIds).toEqual(state.processedOperationIds)

    // Повторное выполнение той же операции — no-op, состояние не меняется.
    const repeated = runTaskExecution(restored, first.id)
    expect(repeated).toBe(restored)
    expect(taskOf(repeated, first.id)).toEqual(before)
    expect(repeated.committedTaskHours).toHaveLength(state.committedTaskHours.length)

    // Прогресс продолжается: следующая задача выполняется уже поверх восстановленного состояния.
    const continued = runTaskExecution(restored, second.id)
    expect(continued).not.toBe(restored)
    expect(taskOf(continued, second.id).status).toBe('done')
    expect(continued.committedTaskHours).toHaveLength(state.committedTaskHours.length + 1)
  })

  it('§19.10: три задачи по 10 ч ручками = 30 ч; свободно 54 ч; работа закрыта досрочно с экономией 10 ч', () => {
    let state = stateWithContracts(11, [makeContract({ meetingsPerWeek: 0 })])
    state = setMeatProxy(state, 0)
    state = { ...state, skills: MAX_SKILLS }
    const crafted = [0, 1, 2].map((index) =>
      makeTask({ id: `qa-manual-${index}`, title: `Ручная задача ${index + 1}`, baseHours: 10 }),
    )
    state = { ...state, weekTasks: crafted }

    for (const task of crafted) {
      const evaluation = evaluateTaskExecution(state, task.id)
      expect(evaluation?.soloMode).toBe(true)
      expect(evaluation?.preview.exactHours).toBe(10)
      expect(evaluation?.preview.tokens).toBe(0)
    }

    let next = state
    for (const task of crafted) next = runTaskExecution(next, task.id)

    const budget = computeWeekBudget(next)
    expect(budget.sources.find((source) => source.key === 'workTasks')?.hours).toBe(30)
    expect(budget.free).toBe(168 - 84 - 30)
    const summary = jobCompletionSummary(
      next.weekTasks.filter((task) => task.contractId === 'contract-test'),
      40,
    )
    expect(summary.allMandatoryDone).toBe(true)
    expect(summary.spentHours).toBe(30)
    expect(summary.savedHours).toBe(10)
    expect(next.weeklyTaskOutcomes['contract-test']?.completedEarly).toBe(true)
    expect(next.notifications.some((note) => note.text.includes('сэкономлено'))).toBe(true)
  })

  it('§19.11: две задачи по 4 ч закрыты за 8 ч при стандарте 40 — экономия 32 ч и выплата без штрафа', () => {
    let state = stateWithContracts(11, [makeContract({ meetingsPerWeek: 0 })])
    state = setMeatProxy(state, 0)
    state = { ...state, skills: MAX_SKILLS }
    const crafted = [0, 1].map((index) =>
      makeTask({ id: `qa-early-${index}`, title: `Быстрая задача ${index + 1}`, baseHours: 4 }),
    )
    state = { ...state, weekTasks: crafted }

    let next = state
    for (const task of crafted) next = runTaskExecution(next, task.id)

    const summary = jobCompletionSummary(
      next.weekTasks.filter((task) => task.contractId === 'contract-test'),
      40,
    )
    expect(summary.allMandatoryDone).toBe(true)
    expect(summary.spentHours).toBe(8)
    expect(summary.savedHours).toBe(32)
    expect(computeWeekBudget(next).sources.find((source) => source.key === 'workTasks')?.hours).toBe(8)

    // Досрочное завершение — хороший знак: причины «Производительность ниже плана» нет.
    const risk = computeJobRisk(jobRiskInput(next, next.contracts[0]))
    expect(risk.reasons.join(' ')).not.toContain('Производительность ниже плана')

    const { state: closed, report } = advanceWeek(next)
    const parts = report.byContract['contract-test']
    expect(parts?.grossCents).toBeGreaterThan(0)
    expect(parts?.netCents).toBeGreaterThan(0)
    expect(closed.contracts[0]?.terminated).toBe(false)
  })
})
