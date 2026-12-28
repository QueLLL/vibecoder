import {
  FREE_MODEL_WEEKLY_TOKEN_GRANT,
  MCP_LEVELS,
  MODELS,
  MODEL_EVOLVE_MAX_WEEKS,
  MODEL_EVOLVE_MIN_WEEKS,
  VIBE_REELS,
  VIBE_TOKEN_COST_PER_LEVEL,
} from './config'
import { refillTokens } from './derived'
import { clamp } from './money'
import type { Rng } from './rng'
import type { GameState, MeatProxyLevel, ModelDef, VibeOutcome } from './types'

export function modelById(id: string): ModelDef {
  const found = MODELS.find((model) => model.id === id)
  return found ?? MODELS[0]
}

export function effectiveModelQuality(state: Pick<GameState, 'modelId' | 'modelBonus'>): number {
  const model = modelById(state.modelId)
  return clamp(model.quality + (state.modelBonus[model.id] ?? 0), 0, 0.97)
}

export function vibeTokenCost(level: MeatProxyLevel): number {
  return VIBE_TOKEN_COST_PER_LEVEL * level
}

/** Единая точка расчёта цены вайба: meatProxy 0 тарифицируется как уровень 1. */
export function effectiveVibeTokenCost(meatProxy: MeatProxyLevel): number {
  return vibeTokenCost(Math.max(1, meatProxy) as MeatProxyLevel)
}

/** DERIVED_FROM_TZ_SPEC: таблица весов исхода «НАВАЙБКОДИТЬ». */
export function vibeWeights(meatProxy: MeatProxyLevel, aiSkill: number, stress: number): Record<VibeOutcome, number> {
  const skill = clamp(aiSkill, 0, 100) / 100
  const proxy = meatProxy / 5
  const stressT = clamp(stress, 0, 100) / 100
  return {
    critical_success: 0.04 + skill * 0.14 + proxy * 0.03,
    good: 0.2 + skill * 0.18,
    partial: 0.24,
    with_errors: 0.16 + (1 - skill) * 0.08,
    workslop: 0.1 + proxy * 0.16 + (1 - skill) * 0.08,
    total_fail: 0.05 + stressT * 0.14 + (1 - skill) * 0.05,
  }
}

export function rollVibeOutcome(rng: Rng, weights: Record<VibeOutcome, number>): VibeOutcome {
  const entries = Object.entries(weights) as [VibeOutcome, number][]
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
  let cursor = rng.next() * total
  for (const [outcome, weight] of entries) {
    cursor -= weight
    if (cursor <= 0) return outcome
  }
  return entries[entries.length - 1][0]
}

export function reelsFor(outcome: VibeOutcome) {
  return VIBE_REELS[outcome]
}

/**
 * ТЗ 7.1: недельное пополнение приходит только по подписке. Базовый грант есть у всех
 * (это минимум бесплатной модели), активная платная подписка добавляет свой грант сверху.
 */
export function modelWeeklyTokenGrant(model: ModelDef): number {
  return model.free ? FREE_MODEL_WEEKLY_TOKEN_GRANT : FREE_MODEL_WEEKLY_TOKEN_GRANT + model.weeklyTokenGrant
}

export function grantWeeklyTokens(state: GameState): GameState {
  const model = modelById(state.modelId)
  const grant = modelWeeklyTokenGrant(model)
  return {
    ...state,
    tokenBalance: refillTokens(state.tokenBalance, grant, model.tokenLimit),
  }
}

/** ТЗ 7.3: единый текст блокировки при нехватке токенов — действие, требуемое количество, остаток и советы. */
export function tokenShortageMessage(action: string, required: number, available: number): string {
  return (
    `Для ${action} требуется ${required} токенов. У тебя осталось ${available}. ` +
    'Советы: выбери менее автоматизированный режим (снизь Meat Proxy); ' +
    'оформи подписку на модель в AI Market — пополнение приходит каждую неделю; ' +
    'используй бесплатную модель, если она доступна.'
  )
}

export function evolveModels(state: GameState, rng: Rng): GameState {
  if (state.week < state.nextModelEvolutionWeek) return state
  const modelBonus = { ...state.modelBonus }
  for (const model of MODELS) {
    if (model.free) continue
    modelBonus[model.id] = clamp((modelBonus[model.id] ?? 0) + 0.03, 0, 0.12)
  }
  const span = MODEL_EVOLVE_MAX_WEEKS - MODEL_EVOLVE_MIN_WEEKS
  return {
    ...state,
    modelBonus,
    nextModelEvolutionWeek: state.week + MODEL_EVOLVE_MIN_WEEKS + rng.int(span + 1),
    notifications: [
      {
        id: `evolve-${state.week}`,
        text: 'Рынок моделей сменил прошивку. Платная линейка стала чуть меньше врать. GPT-Ой Lite как был бесплатным, так и остался.',
        week: state.week,
      },
      ...state.notifications,
    ],
  }
}

export function mcpRisk(level: GameState['mcpAccess']): number {
  return MCP_LEVELS.find((item) => item.id === level)?.risk ?? 0.02
}

export function mcpEfficiency(level: GameState['mcpAccess']): number {
  return MCP_LEVELS.find((item) => item.id === level)?.efficiency ?? 0.15
}
