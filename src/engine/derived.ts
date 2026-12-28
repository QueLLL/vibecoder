import {
  AI_NATIVE_MIN_CORE_HOURS,
  AI_POLICY_USAGE_CAP,
  AUTOMATION_EFFICIENCY,
  COMPANY_HEALTH_MAX,
  COMPANY_HEALTH_MIN,
  CONTEXT_SWITCH_AUTO_RELIEF,
  CONTEXT_SWITCH_HOURS_PER_EXTRA,
  CONTRACT_MULT_MAX,
  CONTRACT_MULT_MIN,
  DETECTION_WEIGHTS,
  ENERGY_LOW_THRESHOLD,
  INTERVIEW_STRATEGY_PRESET,
  LAPTOP_QUALITY,
  MCP_LEVELS,
  PERFORMANCE_MAX,
  PERFORMANCE_MIN,
  SAAS_MVP_COST_CENTS,
  SAAS_MVP_HOURS,
  SAAS_MVP_TOKENS,
  SKILL_BONUS_CAP,
  STRESS_HIGH_THRESHOLD,
  TAX_RATE,
  TOKEN_ROLLOVER_CAP,
  VIBE_QUALITY,
} from './config'
import { clamp, roundCents } from './money'
import type {
  AiPolicy,
  Cents,
  HourModel,
  InterviewFormat,
  InterviewStrategy,
  LaptopTier,
  MeatProxyLevel,
  SaasProduct,
  SkillId,
  Skills,
  VibeOutcome,
} from './types'

export function skillBonus(level: number): number {
  const clamped = clamp(level, 0, 100)
  return Math.min(SKILL_BONUS_CAP, (clamped / 100) * SKILL_BONUS_CAP)
}

export function averageSkill(skills: Skills, ids: readonly SkillId[]): number {
  if (ids.length === 0) return 0
  return ids.reduce((sum, id) => sum + skills[id], 0) / ids.length
}

export function performanceMultiplier(quality01: number): number {
  const quality = clamp(quality01, 0, 1)
  return clamp(0.5 + quality * 0.65, PERFORMANCE_MIN, PERFORMANCE_MAX)
}

export function companyHealthMultiplier(financialHealth01: number): number {
  const health = clamp(financialHealth01, 0, 1)
  return clamp(
    COMPANY_HEALTH_MIN + health * (COMPANY_HEALTH_MAX - COMPANY_HEALTH_MIN),
    COMPANY_HEALTH_MIN,
    COMPANY_HEALTH_MAX,
  )
}

export function clampContractMultiplier(value: number): number {
  return clamp(value, CONTRACT_MULT_MIN, CONTRACT_MULT_MAX)
}

export function grossPayoutCents(
  baseSalaryCents: number,
  performance: number,
  companyHealth: number,
  contractMultiplier: number,
): Cents {
  return roundCents(baseSalaryCents * performance * companyHealth * contractMultiplier)
}

export function netPayoutCents(grossCents: Cents): Cents {
  return roundCents(grossCents * (1 - TAX_RATE))
}

export function automationEfficiency(level: MeatProxyLevel): number {
  return AUTOMATION_EFFICIENCY[level]
}

export function aiUsageFactor(policy: AiPolicy, playerUsage01: number, cheating: boolean): number {
  const usage = clamp(playerUsage01, 0, 1)
  if (policy === 'strict') return cheating ? 0.45 : AI_POLICY_USAGE_CAP.strict
  if (policy === 'conditional') return usage * AI_POLICY_USAGE_CAP.conditional
  return 0.45 + usage * 0.55
}

export function coreHours(
  hourModel: HourModel,
  contractHours: number,
  efficiency: number,
  usageFactor: number,
): number {
  const raw = Math.max(0, contractHours * (1 - efficiency * usageFactor))
  if (hourModel === 'ai_native') return Math.max(AI_NATIVE_MIN_CORE_HOURS, raw)
  return raw
}

export function contextSwitchHours(
  contractCount: number,
  managementLevel: number,
  efficiency: number,
): number {
  if (contractCount <= 1) return 0
  const extra = contractCount - 1
  const reduced =
    extra *
    CONTEXT_SWITCH_HOURS_PER_EXTRA *
    (1 - skillBonus(managementLevel)) *
    (1 - CONTEXT_SWITCH_AUTO_RELIEF * efficiency)
  return Math.max(extra, reduced)
}

export function reviewHours(
  contractHours: number,
  usageFactor: number,
  reviewFocus01: number,
  reviewMult: number,
): number {
  const focus = clamp(reviewFocus01, 0, 1)
  const base = usageFactor > 0 ? contractHours * (0.18 - focus * 0.08) : contractHours * 0.04
  return Math.max(0, base * reviewMult)
}

export function reworkHours(contractHours: number, errorRate: number, reviewFocus01: number): number {
  const focus = clamp(reviewFocus01, 0, 1)
  return Math.max(0, contractHours * clamp(errorRate, 0, 1) * (1 - focus * 0.65) * 0.45)
}

export function coordinationHours(
  contractHours: number,
  bureaucracy: number,
  managementLevel: number,
  extra: number,
): number {
  const relief = 1 - skillBonus(managementLevel)
  return Math.max(0, contractHours * (bureaucracy / 100) * 0.12 * relief + extra)
}

export interface DetectionInput {
  strictness: number
  format: InterviewFormat
  strategy: InterviewStrategy
  promptingLevel: number
  modelQuality: number
  meatProxy: MeatProxyLevel
}

/** DERIVED_FROM_TZ_SPEC. Не показывать в UI. */
export function detectionProbability(input: DetectionInput): number {
  const preset = INTERVIEW_STRATEGY_PRESET[input.strategy]
  if (!preset.usesAi) {
    return clamp(
      DETECTION_WEIGHTS.base * 0.25 + input.strictness * 0.0008,
      DETECTION_WEIGHTS.min,
      0.2,
    )
  }
  const raw =
    DETECTION_WEIGHTS.base +
    input.strictness * DETECTION_WEIGHTS.strictness +
    DETECTION_WEIGHTS.format[input.format] +
    preset.speed * DETECTION_WEIGHTS.speed +
    preset.contradiction * DETECTION_WEIGHTS.contradiction -
    skillBonus(input.promptingLevel) -
    input.modelQuality * DETECTION_WEIGHTS.model -
    Math.max(0, input.meatProxy - 1) * DETECTION_WEIGHTS.meatProxyPerLevel -
    preset.participation * DETECTION_WEIGHTS.participation -
    (preset.hidden ? DETECTION_WEIGHTS.hiddenRelief : 0)
  return clamp(raw, DETECTION_WEIGHTS.min, DETECTION_WEIGHTS.max)
}

export function errorRate(input: {
  stress: number
  energy: number
  evaluationLevel: number
  meatProxy: MeatProxyLevel
  modelQuality: number
  usageFactor: number
  mcpRisk: number
}): number {
  const stressBonus =
    input.stress > STRESS_HIGH_THRESHOLD ? ((input.stress - STRESS_HIGH_THRESHOLD) / 20) * 0.18 : 0
  const energyBonus =
    input.energy < ENERGY_LOW_THRESHOLD ? ((ENERGY_LOW_THRESHOLD - input.energy) / ENERGY_LOW_THRESHOLD) * 0.22 : 0
  const proxyRisk = Math.max(0, input.meatProxy - 1) * 0.03 * input.usageFactor
  const raw =
    0.06 +
    stressBonus +
    energyBonus +
    proxyRisk +
    input.mcpRisk * input.usageFactor +
    input.usageFactor * (1 - input.modelQuality) * 0.2 -
    skillBonus(input.evaluationLevel)
  return clamp(raw, 0.02, 0.75)
}

export function workQuality(input: {
  skillFit: number
  energy: number
  stress: number
  modelQuality: number
  usageFactor: number
  laptop: LaptopTier
  errorRate: number
  vibe: VibeOutcome | null
}): number {
  const energyFactor =
    input.energy >= ENERGY_LOW_THRESHOLD
      ? 1
      : 0.55 + (input.energy / ENERGY_LOW_THRESHOLD) * 0.45
  const stressFactor =
    input.stress <= STRESS_HIGH_THRESHOLD
      ? 1
      : clamp(1 - ((input.stress - STRESS_HIGH_THRESHOLD) / 40) * 0.45, 0.55, 1)
  const modelFactor = 0.72 + input.usageFactor * input.modelQuality * 0.4
  const vibeFactor = input.vibe ? VIBE_QUALITY[input.vibe] : 0.92
  const raw =
    clamp(input.skillFit, 0, 1.25) *
    energyFactor *
    stressFactor *
    modelFactor *
    LAPTOP_QUALITY[input.laptop] *
    (1 - input.errorRate * 0.45) *
    vibeFactor
  return clamp(raw / 1.15, 0, 1)
}

export function skillFit(skills: Skills, requirements: Partial<Skills>): number {
  const keys = Object.keys(requirements) as SkillId[]
  if (keys.length === 0) return 1
  const ratios = keys.map((key) => {
    const need = requirements[key] ?? 0
    if (need <= 0) return 1
    return skills[key] / need
  })
  return ratios.reduce((sum, value) => sum + value, 0) / ratios.length
}

export function contractMultiplier(input: {
  onProbation: boolean
  joke?: 'scam' | 'dubious' | 'absurd_good'
  managerRelation: number
  missedMeetings: number
}): number {
  let value = 1
  if (input.onProbation) value -= 0.1
  if (input.joke === 'dubious') value -= 0.1
  if (input.joke === 'absurd_good') value += 0.12
  if (input.managerRelation >= 70) value += 0.05
  if (input.managerRelation <= 30) value -= 0.08
  if (input.missedMeetings > 0) value -= Math.min(0.15, input.missedMeetings * 0.05)
  return clampContractMultiplier(value)
}

export function fireChance(input: {
  base: number
  stress: number
  performance: number
  missedMeetings: number
  detectedStrictAi: boolean
  probationFailed: boolean
}): number {
  if (input.probationFailed) return 1
  let value = input.base
  if (input.stress > STRESS_HIGH_THRESHOLD) value *= 1.45
  if (input.performance < 0.7) value *= 1.5
  if (input.missedMeetings > 0) value *= 1 + input.missedMeetings * 0.25
  if (input.detectedStrictAi) value *= 2.2
  return clamp(value, 0, 0.85)
}

export function refillTokens(current: number, weeklyGrant: number, limit: number): number {
  return Math.min(Math.round(limit * TOKEN_ROLLOVER_CAP), Math.max(0, current) + weeklyGrant)
}

export function mcpProfile(level: string): { efficiency: number; risk: number } {
  return MCP_LEVELS.find((item) => item.id === level) ?? MCP_LEVELS[0]
}

export interface SaasTickInput {
  hours: number
  tokens: number
  quality: number
  publicFame: number
  reviewFocus: number
  meatProxy: MeatProxyLevel
  paidMvp: boolean
  /** Все задачи MVP выполнены — запуск по очереди задач (ТЗ B.4), порог токенов при этом не нужен. */
  mvpTasksDone?: boolean
}

/** DERIVED_FROM_TZ_SPEC: рост SaaS не задан числами. Оценка не равна наличным, пока нет устойчивой прибыли. */
export function tickSaas(product: SaasProduct, input: SaasTickInput): SaasProduct {
  const next: SaasProduct = { ...product }
  next.hoursInvested += input.hours
  next.tokensSpent += input.tokens
  const rushed = input.meatProxy >= 4 && input.reviewFocus < 0.4
  next.techDebt = clamp(
    next.techDebt + (rushed ? input.hours * 1.4 : input.hours * 0.25) - input.reviewFocus * input.hours * 0.8,
    0,
    200,
  )
  const mvpReady =
    input.paidMvp && next.hoursInvested >= SAAS_MVP_HOURS && next.tokensSpent >= SAAS_MVP_TOKENS
  if (!next.launched && (mvpReady || input.mvpTasksDone === true)) next.launched = true
  if (!next.launched || next.sold) {
    next.newUsers = 0
    next.mrrCents = 0
    next.weeklyProfitCents = 0
    next.valuationCents = 0
    next.realizableCents = 0
    return next
  }
  const fame = 1 + clamp(input.publicFame, 0, 100) / 140
  const debtDrag = 1 / (1 + next.techDebt / 80)
  const marketFit = 1 / (1 + next.activeUsers / 700)
  const rawNew = (3 + input.hours * 2.6) * clamp(input.quality, 0.15, 1) * fame * debtDrag * marketFit
  next.newUsers = Math.max(0, roundCents(rawNew))
  const retention = clamp(0.78 - next.techDebt * 0.0025 + input.quality * 0.05, 0.4, 0.88)
  next.activeUsers = Math.max(0, roundCents(next.activeUsers * retention + next.newUsers))
  const arpu = 900
  next.mrrCents = next.activeUsers * arpu
  const weeklyRevenue = next.mrrCents / 4
  const hosting = 2_500 + next.activeUsers * 4
  const operating = weeklyRevenue - hosting
  if (operating > 0) {
    next.weeklyProfitCents = netPayoutCents(roundCents(operating))
    next.profitStreak += 1
  } else {
    next.weeklyProfitCents = roundCents(operating)
    next.profitStreak = 0
  }
  const annual = next.mrrCents * 12
  const multiple = next.profitStreak >= 4 ? 24 : 8
  const qualityMultiple = 0.7 + clamp(input.quality, 0, 1) * 0.4
  next.valuationCents = roundCents(annual * multiple * qualityMultiple * debtDrag)
  const realizableFactor = next.profitStreak >= 4 ? 1 : 0.15
  next.realizableCents = roundCents(next.valuationCents * realizableFactor)
  return next
}

export function mvpCostCents(): number {
  return SAAS_MVP_COST_CENTS
}

export function trainingGain(hours: number, energy: number, laptop: LaptopTier): number {
  const energyFactor = energy >= ENERGY_LOW_THRESHOLD ? 1 : 0.6
  return hours * 0.38 * energyFactor * LAPTOP_QUALITY[laptop]
}

export function applyVitalFloor(input: {
  energy: number
  stress: number
  fatigue: number
  strength: number
  sleep: number
  rest: number
  overflow: number
  missed: number
  contractCount: number
  weeklyFatigue: number
  weeklyEnergy: number
}): { energy: number; stress: number; fatigue: number; strength: number; burnedOut: boolean } {
  let fatigue = input.fatigue + input.overflow * 1.15 + input.missed * 2 + input.weeklyFatigue
  let stress =
    input.stress +
    input.overflow * 0.85 +
    input.missed * 4 +
    Math.max(0, input.contractCount - 1) * 3 -
    input.rest * 0.9
  let energy = input.energy - input.overflow * 0.85 + input.weeklyEnergy
  const sleepRecovery = input.sleep >= 56 ? 18 : input.sleep >= 42 ? 8 : -6
  energy += sleepRecovery + input.rest * 0.35
  fatigue -= input.sleep >= 56 ? 14 : 5
  fatigue -= input.rest * 0.4
  if (input.strength < 40) fatigue += 4
  let strength = input.strength + (input.sleep >= 56 ? 2 : -3) - (fatigue > 70 ? 2 : 0)
  if (input.energy < ENERGY_LOW_THRESHOLD) stress += 3
  energy = clamp(energy, 0, 100)
  stress = clamp(stress, 0, 100)
  fatigue = clamp(fatigue, 0, 120)
  strength = clamp(strength, 0, 100)
  const burnedOut = fatigue >= 100 || (stress >= 95 && energy < 15)
  if (burnedOut) {
    fatigue = 55
    stress = Math.max(stress, 70)
    energy = Math.min(energy, 40)
    strength = clamp(strength - 8, 0, 100)
  }
  return { energy, stress, fatigue, strength, burnedOut }
}
