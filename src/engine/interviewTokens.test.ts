import { describe, expect, it } from 'vitest'
import { tokenShortageMessage } from './AIEngine'
import {
  applyToVacancy,
  createInitialState,
  interviewStageTokenCost,
  isOperationDone,
  runInterviewStage,
  taskModelQualityFactor,
} from './GameEngine'
import { MEAT_PROXY_TOKEN_COST } from './TaskEngine'
import type { GameState, InterviewStageKind } from './types'

/** Заявка с одним этапом заданного вида: детерминированный сценарий без зависимости от воронки seed'а. */
function applicationWithStage(
  state: GameState,
  kind: InterviewStageKind,
  hours = 2,
): { state: GameState; applicationId: string } {
  const applicationId = 'app-test'
  const next: GameState = {
    ...state,
    applications: [
      {
        id: applicationId,
        vacancy: state.market[0],
        strategy: 'honest',
        status: 'in_progress',
        stages: [{ kind, hours, status: 'pending' }],
        currentStageIndex: 0,
      },
    ],
  }
  return { state: next, applicationId }
}

describe('Токены этапов собеседования (ТЗ 7.2, 7.3, запрос игрока)', () => {
  const base = createInitialState(1)

  it('Meat Proxy ≥ 1: ИИ-этап списывает токены по формуле задач (таблица × часы / 10 × качество модели)', () => {
    const withMp: GameState = { ...base, meatProxy: 2, tokenBalance: 50_000 }
    const { state, applicationId } = applicationWithStage(withMp, 'tech_talk', 2)
    const expected = Math.round((MEAT_PROXY_TOKEN_COST[2] * 2) / 10 * taskModelQualityFactor(state))
    expect(expected).toBeGreaterThan(0)

    const after = runInterviewStage(state, applicationId)
    expect(after.tokenBalance).toBe(state.tokenBalance - expected)
  })

  it('этапы с живыми людьми не списывают токены даже при Meat Proxy ≥ 1', () => {
    const withMp: GameState = { ...base, meatProxy: 4, tokenBalance: 50_000 }
    for (const kind of ['hr_screen', 'manager_talk', 'final_meeting'] as const) {
      const { state, applicationId } = applicationWithStage(withMp, kind, 1)
      const after = runInterviewStage(state, applicationId)
      expect(after.tokenBalance, kind).toBe(state.tokenBalance)
    }
  })

  it('Meat Proxy 0: всё делаешь сам — токены не тратятся даже на ИИ-этапе', () => {
    expect(interviewStageTokenCost('live_coding', 0, 3, 1)).toBe(0)
    const { state, applicationId } = applicationWithStage({ ...base, meatProxy: 0, tokenBalance: 50_000 }, 'live_coding', 3)
    const after = runInterviewStage(state, applicationId)
    expect(after.tokenBalance).toBe(state.tokenBalance)
  })

  it('нехватка токенов блокирует этап: текст ТЗ 7.3, часы и статус заявки не тронуты', () => {
    const withMp: GameState = { ...base, meatProxy: 3, tokenBalance: 100 }
    const { state, applicationId } = applicationWithStage(withMp, 'system_design', 3)
    const cost = interviewStageTokenCost('system_design', 3, 3, taskModelQualityFactor(state))
    expect(cost).toBeGreaterThan(100)

    const blocked = runInterviewStage(state, applicationId)
    expect(blocked).not.toBe(state)
    const expectedText = tokenShortageMessage('прохождения этапа', cost, 100)
    expect(blocked.notifications[0]?.text).toBe(expectedText)
    expect(blocked.notifications[0]?.text).toContain('Для прохождения этапа требуется')
    expect(blocked.committedInterviewHours).toHaveLength(0)
    expect(blocked.tokenBalance).toBe(100)
    expect(blocked.applications[0]?.status).toBe('in_progress')
    expect(blocked.applications[0]?.stages[0]?.status).toBe('pending')
    expect(isOperationDone(blocked, `${state.week}:${applicationId}:0`)).toBe(false)
  })

  it('повторный вызов — no-op: токены и часы не списываются дважды', () => {
    const { state, applicationId } = applicationWithStage({ ...base, meatProxy: 2, tokenBalance: 50_000 }, 'tech_talk', 2)
    const after = runInterviewStage(state, applicationId)
    expect(after.tokenBalance).toBeLessThan(state.tokenBalance)

    // Прямой повтор: этап уже пройден.
    expect(runInterviewStage(after, applicationId)).toBe(after)

    // Stale-вызов с откатом currentStageIndex и статуса этапа гасится guard'ом operationId.
    const stale: GameState = {
      ...after,
      applications: after.applications.map((item) =>
        item.id === applicationId
          ? { ...item, currentStageIndex: 0, stages: [{ ...item.stages[0]!, status: 'pending' as const }] }
          : item,
      ),
    }
    expect(runInterviewStage(stale, applicationId)).toBe(stale)
    expect(stale.tokenBalance).toBe(after.tokenBalance)
    expect(
      stale.committedInterviewHours.filter((item) => item.operationId === `${after.week}:${applicationId}:0`),
    ).toHaveLength(1)
  })

  it('качество модели увеличивает расход: платная модель дороже бесплатной', () => {
    const cheap: GameState = { ...base, meatProxy: 2 }
    const premium: GameState = { ...cheap, modelId: 'opus-mamkin' }
    const costCheap = interviewStageTokenCost('tech_talk', 2, 2, taskModelQualityFactor(cheap))
    const costPremium = interviewStageTokenCost('tech_talk', 2, 2, taskModelQualityFactor(premium))
    // Бесплатная модель — эталон с множителем 1, как у задач.
    expect(costCheap).toBe(Math.round((MEAT_PROXY_TOKEN_COST[2] * 2) / 10))
    expect(costPremium).toBeGreaterThan(costCheap)

    // Сквозной путь: списание в runInterviewStage следует той же формуле.
    const { state, applicationId } = applicationWithStage(premium, 'tech_talk', 2)
    const after = runInterviewStage(state, applicationId)
    expect(after.tokenBalance).toBe(state.tokenBalance - costPremium)
  })

  it('applyToVacancy + живая воронка: HR-этап первой заявки не меняет баланс токенов', () => {
    const vacancy = base.market.find((item) => item.category !== 'joke')
    expect(vacancy).toBeDefined()
    const applied = applyToVacancy({ ...base, meatProxy: 5, tokenBalance: 50_000 }, vacancy!.id)
    const applicationId = applied.applications[0].id
    const withStrategy = { ...applied, applications: applied.applications.map((item) => ({ ...item, strategy: 'honest' as const })) }
    // Воронка всегда начинается с hr_screen — он бесплатен при любом Meat Proxy.
    expect(applied.applications[0].stages[0].kind).toBe('hr_screen')
    const after = runInterviewStage(withStrategy, applicationId)
    expect(after.tokenBalance).toBe(withStrategy.tokenBalance)
  })
})
