import { describe, expect, it } from 'vitest'
import { tokenShortageMessage } from './AIEngine'
import { INTERVIEW_AI_TOKEN_RATE } from './config'
import {
  applyToVacancy,
  createInitialState,
  interviewStageTokenCost,
  isOperationDone,
  runInterviewStage,
  setInterviewStrategy,
  taskModelQualityFactor,
} from './GameEngine'
import type { GameState, InterviewStageKind, InterviewStrategy } from './types'

/** Заявка с одним этапом заданного вида: детерминированный сценарий без зависимости от воронки seed'а. */
function applicationWithStage(
  state: GameState,
  kind: InterviewStageKind,
  hours = 2,
  strategy: InterviewStrategy = 'rely_on_ai',
): { state: GameState; applicationId: string } {
  const applicationId = 'app-test'
  const next: GameState = {
    ...state,
    applications: [
      {
        id: applicationId,
        vacancy: state.market[0],
        strategy,
        status: 'in_progress',
        stages: [{ kind, hours, status: 'pending' }],
        currentStageIndex: 0,
      },
    ],
  }
  return { state: next, applicationId }
}

describe('Токены этапов собеседования (запрос игрока: стратегия решает, Meat Proxy не участвует)', () => {
  const base = createInitialState(1)

  it('ИИ-стратегии списывают токены за любой этап: ставка × часы / 10 × качество модели', () => {
    const rich: GameState = { ...base, tokenBalance: 50_000 }
    for (const strategy of ['rely_on_ai', 'hidden_ai', 'hybrid'] as const) {
      const { state, applicationId } = applicationWithStage(rich, 'hr_screen', 1, strategy)
      const expected = Math.round((INTERVIEW_AI_TOKEN_RATE * 1) / 10 * taskModelQualityFactor(state))
      expect(expected).toBeGreaterThan(0)
      const after = runInterviewStage(state, applicationId)
      expect(after.tokenBalance, strategy).toBe(state.tokenBalance - expected)
    }
  })

  it('честная стратегия бесплатна: токены не тратятся даже на тяжёлых этапах', () => {
    expect(interviewStageTokenCost('honest', 3, 1)).toBe(0)
    const { state, applicationId } = applicationWithStage(
      { ...base, tokenBalance: 50_000 },
      'system_design',
      3,
      'honest',
    )
    const after = runInterviewStage(state, applicationId)
    expect(after.tokenBalance).toBe(state.tokenBalance)
  })

  it('Meat Proxy не участвует: при Meat Proxy 0 ИИ-стратегия всё равно тратит токены', () => {
    const withoutMp: GameState = { ...base, meatProxy: 0, tokenBalance: 50_000 }
    const expected = Math.round((INTERVIEW_AI_TOKEN_RATE * 2) / 10 * taskModelQualityFactor(withoutMp))
    expect(expected).toBeGreaterThan(0)
    const { state, applicationId } = applicationWithStage(withoutMp, 'tech_talk', 2)
    const after = runInterviewStage(state, applicationId)
    expect(after.tokenBalance).toBe(state.tokenBalance - expected)
  })

  it('нехватка токенов блокирует этап: текст ТЗ 7.3, часы и статус заявки не тронуты', () => {
    const poor: GameState = { ...base, tokenBalance: 100 }
    const { state, applicationId } = applicationWithStage(poor, 'system_design', 3)
    const cost = interviewStageTokenCost('rely_on_ai', 3, taskModelQualityFactor(state))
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
    const { state, applicationId } = applicationWithStage({ ...base, tokenBalance: 50_000 }, 'tech_talk', 2)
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
    const cheap: GameState = { ...base }
    const premium: GameState = { ...cheap, modelId: 'opus-mamkin' }
    const costCheap = interviewStageTokenCost('rely_on_ai', 2, taskModelQualityFactor(cheap))
    const costPremium = interviewStageTokenCost('rely_on_ai', 2, taskModelQualityFactor(premium))
    // Бесплатная модель — эталон с множителем 1, как у задач.
    expect(costCheap).toBe(Math.round((INTERVIEW_AI_TOKEN_RATE * 2) / 10))
    expect(costPremium).toBeGreaterThan(costCheap)

    // Сквозной путь: списание в runInterviewStage следует той же формуле.
    const { state, applicationId } = applicationWithStage(premium, 'tech_talk', 2)
    const after = runInterviewStage(state, applicationId)
    expect(after.tokenBalance).toBe(state.tokenBalance - costPremium)
  })

  it('applyToVacancy + живая воронка: ИИ-стратегия тратит токены с HR-этапа, честная — нет', () => {
    const vacancy = base.market.find((item) => item.category !== 'joke')
    expect(vacancy).toBeDefined()

    // Честная стратегия: HR-этап не меняет баланс.
    const applied = applyToVacancy({ ...base, tokenBalance: 50_000 }, vacancy!.id)
    const applicationId = applied.applications[0].id
    // Воронка всегда начинается с hr_screen.
    expect(applied.applications[0].stages[0].kind).toBe('hr_screen')
    const honest = setInterviewStrategy(applied, applicationId, 'honest')
    const afterHonest = runInterviewStage(honest, applicationId)
    expect(afterHonest.tokenBalance).toBe(honest.tokenBalance)

    // ИИ-стратегия: тот же этап списывает по формуле.
    const aiApplied = applyToVacancy({ ...base, tokenBalance: 50_000 }, vacancy!.id)
    const aiId = aiApplied.applications[0].id
    const ai = setInterviewStrategy(aiApplied, aiId, 'rely_on_ai')
    const hrStage = ai.applications[0].stages[0]
    const cost = interviewStageTokenCost('rely_on_ai', hrStage.hours, taskModelQualityFactor(ai))
    expect(cost).toBeGreaterThan(0)
    const afterAi = runInterviewStage(ai, aiId)
    expect(afterAi.tokenBalance).toBe(ai.tokenBalance - cost)
  })
})
