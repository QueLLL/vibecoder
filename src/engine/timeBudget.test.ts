import { describe, expect, it } from 'vitest'
import { computeWeekBudget } from './TimeBudget'
import { WEEK_HOURS } from './config'
import { migrateSave } from '../persistence/save'
import {
  advanceWeek,
  applyToVacancy,
  createInitialState,
  isOperationDone,
  runInterviewStage,
  setInterviewStrategy,
  stagesForVacancy,
  updatePlan,
} from './GameEngine'
import type { GameState } from './types'

/** Ищет детерминированный сценарий: заявка с ≥2 этапами и пройденным первым этапом. */
function setupMultiStage(seedLimit = 60): { state: GameState; applicationId: string } {
  for (let seed = 1; seed <= seedLimit; seed += 1) {
    const base = createInitialState(seed)
    const vacancy = base.market.find((item) => stagesForVacancy(item).length >= 2)
    if (!vacancy) continue
    let state = applyToVacancy(base, vacancy.id)
    const applicationId = state.applications[0].id
    state = setInterviewStrategy(state, applicationId, 'honest')
    state = runInterviewStage(state, applicationId)
    if (state.applications[0].status === 'in_progress') {
      return { state, applicationId }
    }
  }
  throw new Error('не нашли сценарий с незавершённым многоэтапным собеседованием')
}

describe('TimeBudget: единый сервис 168 часов', () => {
  it('считает план по умолчанию: 84 занято, 84 свободно, источники размечены экранами', () => {
    const state = createInitialState(1)
    const budget = computeWeekBudget(state)
    expect(budget.total).toBe(84)
    expect(budget.free).toBe(WEEK_HOURS - 84)
    expect(budget.percent).toBe(50)
    const byKey = new Map(budget.sources.map((item) => [item.key, item]))
    expect(byKey.get('sleep')?.screen).toBe('calendar')
    expect(byKey.get('rest')?.screen).toBe('calendar')
    expect(byKey.get('life')?.screen).toBe('calendar')
    // Пустые источники не попадают в разбивку.
    expect(byKey.has('training')).toBe(false)
    expect(byKey.has('saas')).toBe(false)
    expect(byKey.has('interviews')).toBe(false)
    const withTraining = updatePlan(state, { training: { programming: 4 } })
    expect(computeWeekBudget(withTraining).sources.find((item) => item.key === 'training')).toMatchObject({
      hours: 4,
      screen: 'skills',
    })
  })

  it('ровно 168 часов — неделю можно закрыть', () => {
    let state = createInitialState(1)
    state = updatePlan(state, { sleepHours: 100, restHours: 40, lifeHours: 14, training: { programming: 14 } })
    expect(computeWeekBudget(state).total).toBe(WEEK_HOURS)
    const { state: next, report } = advanceWeek(state)
    expect(report.weekError).toBeUndefined()
    expect(next.week).toBe(2)
    expect(next.closedWeekId).toBe(1)
  })

  it('переполненную неделю закрыть нельзя: state не меняется, weekError с источниками', () => {
    const state = createInitialState(1)
    const planned = updatePlan(state, { sleepHours: 100, restHours: 60, lifeHours: 14, training: { programming: 14 } })
    expect(computeWeekBudget(planned).total).toBe(WEEK_HOURS + 20)
    const { state: next, report } = advanceWeek(planned)
    expect(next).toBe(planned)
    expect(next.closedWeekId).toBe(0)
    expect(report.weekError).toBeDefined()
    expect(report.weekError?.overByHours).toBe(20)
    const total = report.weekError?.sources.reduce((sum, item) => sum + item.hours, 0) ?? 0
    expect(total).toBe(WEEK_HOURS + 20)
    const screens = report.weekError?.sources.map((item) => item.screen) ?? []
    expect(screens).toContain('calendar')
    expect(screens).toContain('skills')
  })

  it('часы этапа собеседования уходят в TimeBudget', () => {
    const { state, applicationId } = setupMultiStage()
    const application = state.applications.find((item) => item.id === applicationId)
    expect(application).toBeDefined()
    const spent = application!.stages.filter((item) => item.status === 'passed').reduce((sum, item) => sum + item.hours, 0)
    expect(spent).toBeGreaterThan(0)
    const budget = computeWeekBudget(state)
    expect(budget.sources.find((item) => item.key === 'interviews')?.hours).toBe(spent)
    expect(budget.total).toBe(84 + spent)
  })

  it('этап переносится на следующую неделю: прогресс в заявке, часы не утекают в новую неделю', () => {
    const { state, applicationId } = setupMultiStage()
    const before = state.applications.find((item) => item.id === applicationId)!
    expect(before.status).toBe('in_progress')
    expect(before.currentStageIndex).toBeGreaterThan(0)

    const { state: nextWeek } = advanceWeek(state)
    const carried = nextWeek.applications.find((item) => item.id === applicationId)
    expect(carried).toBeDefined()
    expect(carried!.status).toBe('in_progress')
    expect(carried!.currentStageIndex).toBe(before.currentStageIndex)
    expect(carried!.stages[before.currentStageIndex - 1].status).toBe('passed')
    // Часы первой недели не попадают в бюджет второй.
    const budget = computeWeekBudget(nextWeek)
    expect(budget.sources.find((item) => item.key === 'interviews')).toBeUndefined()
    // И этап продолжает разыгрываться в новой неделе.
    const afterStage = runInterviewStage(nextWeek, applicationId)
    expect(afterStage).not.toBe(nextWeek)
    expect(afterStage.committedInterviewHours.some((item) => item.week === nextWeek.week)).toBe(true)
  })

  it('повторный вызов выполненной операции ничего не делает: часы не списываются дважды', () => {
    const { state, applicationId } = setupMultiStage()
    const application = state.applications.find((item) => item.id === applicationId)!
    const lastDoneIndex = application.currentStageIndex - 1
    const operationId = `${state.week}:${applicationId}:${lastDoneIndex}`
    expect(isOperationDone(state, operationId)).toBe(true)
    expect(state.committedInterviewHours.filter((item) => item.operationId === operationId)).toHaveLength(1)

    // Повтор той же операции (stale-вызов с откатом currentStageIndex) — no-op без списания часов.
    const stale: GameState = {
      ...state,
      applications: state.applications.map((item) =>
        item.id === applicationId ? { ...item, currentStageIndex: lastDoneIndex } : item,
      ),
    }
    const repeated = runInterviewStage(stale, applicationId)
    expect(repeated).toBe(stale)
    expect(repeated.rngState).toBe(state.rngState)
    expect(repeated.committedInterviewHours.filter((item) => item.operationId === operationId)).toHaveLength(1)

    // Каждый operationId встречается не более одного раза.
    const ops = state.committedInterviewHours.map((item) => item.operationId)
    expect(new Set(ops).size).toBe(ops.length)
  })

  it('нехватка часов блокирует этап: заметка есть, часы не списаны, заявка не тронута', () => {
    const fresh = createInitialState(1)
    const vacancy = fresh.market.find((item) => stagesForVacancy(item).length >= 1)
    expect(vacancy).toBeDefined()
    let state = applyToVacancy(fresh, vacancy!.id)
    const applicationId = state.applications[0].id
    state = setInterviewStrategy(state, applicationId, 'honest')
    state = updatePlan(state, { sleepHours: 100, restHours: 40, lifeHours: 14, training: { programming: 14 } })
    expect(computeWeekBudget(state).free).toBe(0)

    const blocked = runInterviewStage(state, applicationId)
    expect(blocked).not.toBe(state)
    expect(blocked.committedInterviewHours).toHaveLength(0)
    expect(blocked.applications.find((item) => item.id === applicationId)?.status).toBe('applied')
    expect(blocked.notifications.some((item) => item.text.includes('свободно 0 ч'))).toBe(true)
  })
})

describe('Миграция сейвов (раздел 17.3 ТЗ)', () => {
  it('схема 1 получает этапы заявкам, processedOperationIds и committedInterviewHours', () => {
    const fresh = createInitialState(1)
    const legacyState: Record<string, unknown> = {
      ...(fresh as unknown as Record<string, unknown>),
      schemaVersion: 1,
      processedOperationIds: undefined,
      committedInterviewHours: undefined,
      applications: [
        {
          id: 'app-old-1',
          vacancy: fresh.market[0],
          strategy: 'honest',
          status: 'applied',
        },
        {
          id: 'app-old-2',
          vacancy: fresh.market[1],
          strategy: 'honest',
          status: 'offered',
          resolution: { passed: true, detected: false, verdict: 'Оффер', line: 'ок', explanation: 'ок', offer: true },
        },
        {
          id: 'app-old-3',
          vacancy: fresh.market[2],
          strategy: 'rely_on_ai',
          status: 'rejected',
          resolution: { passed: false, detected: true, verdict: 'Раскусили', line: 'ок', explanation: 'ок', offer: false },
        },
      ],
    }
    delete legacyState.processedOperationIds
    delete legacyState.committedInterviewHours
    const blob = { schemaVersion: 1, state: legacyState, ui: { screen: 'home', soundOn: true, reducedMotion: false } }
    const migrated = migrateSave(blob)
    expect(migrated).not.toBeNull()
    expect(migrated!.state.schemaVersion).toBe(5)
    expect(migrated!.state.processedOperationIds).toEqual([])
    expect(migrated!.state.committedInterviewHours).toEqual([])
    expect(migrated!.state.weekTasks).toEqual([])
    expect(migrated!.state.committedTaskHours).toEqual([])
    expect(migrated!.state.weeklyTaskOutcomes).toEqual({})

    const [applied, offered, rejected] = migrated!.state.applications
    expect(applied.stages).toHaveLength(1)
    expect(applied.stages[0]).toMatchObject({ kind: 'tech_talk', hours: 2, status: 'pending' })
    expect(applied.currentStageIndex).toBe(0)
    expect(offered.stages[0]).toMatchObject({ kind: 'tech_talk', hours: 2, status: 'passed' })
    expect(offered.currentStageIndex).toBe(1)
    expect(offered.status).toBe('offered')
    expect(rejected.stages[0]).toMatchObject({ kind: 'tech_talk', hours: 2, status: 'failed' })
    expect(rejected.status).toBe('rejected')
  })

  it('схема 2 проходит без изменений, неизвестная схема отбрасывается', () => {
    const fresh = createInitialState(1)
    const blob = { schemaVersion: 2, state: fresh, ui: { screen: 'home', soundOn: true, reducedMotion: false } }
    expect(migrateSave(blob)).toBe(blob)
    expect(migrateSave({ schemaVersion: 99, state: { ...fresh, schemaVersion: 99 } })).toBeNull()
  })
})
