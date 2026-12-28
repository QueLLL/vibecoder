import { describe, expect, it } from 'vitest'
import { effectiveVibeTokenCost, grantWeeklyTokens, modelWeeklyTokenGrant, tokenShortageMessage } from './AIEngine'
import { FREE_MODEL_WEEKLY_TOKEN_GRANT, MODELS } from './config'
import {
  advanceWeek,
  beginVibe,
  createInitialState,
  evaluateTaskExecution,
  setMeatProxy,
  subscribeModel,
  taskModelQualityFactor,
  unsubscribeModel,
} from './GameEngine'
import { weeklyExpenses } from './FinanceEngine'
import { generateWeekTasks } from './TaskEngine'
import { createRng } from './rng'

const FREE_MODEL_ID = 'gpt-oy-lite'

describe('пополнение токенов по подписке (ТЗ 7.1)', () => {
  it('бесплатная модель даёт базовый минимум, платная добавляет свой грант', () => {
    expect(FREE_MODEL_WEEKLY_TOKEN_GRANT).toBe(8_000)
    const freeGrant = modelWeeklyTokenGrant(MODELS[0])
    expect(freeGrant).toBe(FREE_MODEL_WEEKLY_TOKEN_GRANT)
    for (const model of MODELS) {
      const expected = model.free
        ? FREE_MODEL_WEEKLY_TOKEN_GRANT
        : FREE_MODEL_WEEKLY_TOKEN_GRANT + model.weeklyTokenGrant
      expect(modelWeeklyTokenGrant(model)).toBe(expected)
      if (!model.free) expect(modelWeeklyTokenGrant(model)).toBeGreaterThan(freeGrant)
    }
  })

  it('grantWeeklyTokens: бесплатная подписка — минимум, платная — больше', () => {
    const free = grantWeeklyTokens({ ...createInitialState(7), modelId: FREE_MODEL_ID, tokenBalance: 0 })
    expect(free.tokenBalance).toBe(FREE_MODEL_WEEKLY_TOKEN_GRANT)
    const paid = grantWeeklyTokens({ ...createInitialState(7), modelId: 'gpt-oy', tokenBalance: 0 })
    expect(paid.tokenBalance).toBe(FREE_MODEL_WEEKLY_TOKEN_GRANT + 32_000)
  })

  it('перенос ограничен лимитом модели', () => {
    const topped = grantWeeklyTokens({ ...createInitialState(7), modelId: 'gpt-oy', tokenBalance: 35_000 })
    expect(topped.tokenBalance).toBe(60_000)
  })
})

describe('плата за подписку (ТЗ 7.1)', () => {
  it('списывается каждую неделю, у бесплатной модели платы нет', () => {
    const base = createInitialState(11)
    expect(weeklyExpenses(base).ai).toBe(0)
    const subscribed = subscribeModel(base, 'gpt-oy')
    expect(weeklyExpenses(subscribed).ai).toBe(2_000)

    let free = base
    let paid = subscribed
    // Разница наличных растёт ровно на плату подписки каждую неделю.
    let diff = free.cashCents - paid.cashCents
    for (let week = 0; week < 3; week += 1) {
      const freeNext = advanceWeek(free)
      const paidNext = advanceWeek(paid)
      expect(freeNext.report.expenses.ai).toBe(0)
      expect(paidNext.report.expenses.ai).toBe(2_000)
      const nextDiff = freeNext.state.cashCents - paidNext.state.cashCents
      expect(nextDiff - diff).toBe(2_000)
      diff = nextDiff
      free = freeNext.state
      paid = paidNext.state
    }
  })
})

describe('отказ от подписки (ТЗ 7.1)', () => {
  it('откатывает на бесплатную модель и снимает недельную плату', () => {
    const base = createInitialState(11)
    const subscribed = subscribeModel(base, 'opus-mamkin')
    expect(subscribed.modelId).toBe('opus-mamkin')
    const cancelled = unsubscribeModel(subscribed)
    expect(cancelled.modelId).toBe(FREE_MODEL_ID)
    expect(weeklyExpenses(cancelled).ai).toBe(0)
    expect(cancelled.notifications[0]?.text).toContain('Подписка отменена')
  })

  it('на бесплатной модели отмена — идемпотентна', () => {
    const base = createInitialState(11)
    expect(unsubscribeModel(base)).toBe(base)
  })
})

describe('нехватка токенов — формат ТЗ 7.3', () => {
  it('вайб блокируется сообщением «требуется N / осталось M» с советами', () => {
    let state = setMeatProxy(createInitialState(21), 2)
    state = { ...state, tokenBalance: 10 }
    const cost = effectiveVibeTokenCost(2)
    const blocked = beginVibe(state, { kind: 'contract', contractId: 'c-vibe-shortage' })
    expect(blocked.pendingVibe).toBeNull()
    expect(blocked.tokenBalance).toBe(10)
    expect(blocked.notifications[0]?.text).toBe(tokenShortageMessage('вайбкодинга', cost, 10))
    expect(blocked.notifications[0]?.text).toMatch(/требуется \d+ токенов\. У тебя осталось 10\./)
    expect(blocked.notifications[0]?.text).toContain('менее автоматизированный режим')
    expect(blocked.notifications[0]?.text).toContain('подписку на модель в AI Market')
    expect(blocked.notifications[0]?.text).toContain('бесплатную модель')
  })
})

describe('вайб тратит токены (ТЗ 7.4)', () => {
  it('beginVibe списывает эффективную стоимость', () => {
    let state = setMeatProxy(createInitialState(21), 2)
    state = { ...state, tokenBalance: 50_000 }
    const cost = effectiveVibeTokenCost(2)
    const started = beginVibe(state, { kind: 'contract', contractId: 'c-vibe-spend' })
    expect(started.pendingVibe?.tokensSpent).toBe(cost)
    expect(started.tokenBalance).toBe(50_000 - cost)
  })
})

describe('качество модели меняет расход токенов задач (ТЗ 7.2)', () => {
  function evaluationFor(modelId: string) {
    const base = createInitialState(21)
    const tasks = generateWeekTasks(
      createRng(5),
      [{ id: 'c-quality', companyName: 'ООО «Рога и Промпты»', category: 'regular' }],
      2,
    )
    const state = { ...base, meatProxy: 3 as const, modelId, modelBonus: {}, weekTasks: tasks }
    return { state, evaluation: evaluateTaskExecution(state, tasks[0]!.id) }
  }

  it('бесплатная модель — эталон ×1, платные дороже пропорционально качеству', () => {
    expect(taskModelQualityFactor({ modelId: FREE_MODEL_ID, modelBonus: {} })).toBe(1)
    const gptOy = taskModelQualityFactor({ modelId: 'gpt-oy', modelBonus: {} })
    const opus = taskModelQualityFactor({ modelId: 'opus-mamkin', modelBonus: {} })
    expect(gptOy).toBeCloseTo(0.55 / 0.35, 5)
    expect(opus).toBeGreaterThan(gptOy)
  })

  it('одна и та же задача стоит больше токенов на более качественной модели', () => {
    const free = evaluationFor(FREE_MODEL_ID).evaluation?.tokensRequired ?? 0
    const gptOy = evaluationFor('gpt-oy').evaluation?.tokensRequired ?? 0
    const opus = evaluationFor('opus-mamkin').evaluation?.tokensRequired ?? 0
    expect(free).toBeGreaterThan(0)
    expect(gptOy).toBeGreaterThan(free)
    expect(opus).toBeGreaterThan(gptOy)
  })
})
