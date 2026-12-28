/**
 * Изолированный расчёт риска увольнения по одной работе (ТЗ vibecoder-2.md, раздел 10).
 * Чистая функция своего входа: работы считаются независимо, общего состояния нет (ТЗ 10.5).
 * Смежные разделы: 3.5 (невыполненные задачи), 4.4 (политика компании), 11.2 (подсказки).
 *
 * Свои типы объявлены здесь, чтобы модуль ни от чего не зависел; AiPolicyKind
 * повторяет AiPolicy из types.ts ('strict' | 'conditional' | 'native').
 */

export type AiPolicyKind = 'strict' | 'conditional' | 'native'

export type RiskBand = 'excellent' | 'stable' | 'questionable' | 'threatened' | 'critical' | 'fired'

export interface AiPolicyViolation {
  level: 'light' | 'serious'
  count: number
}

export interface RiskInput {
  contractId: string
  overdueTasks: number
  failedTasks: number
  doneWithErrors: number
  workslopCases: number
  aiPolicyViolations: AiPolicyViolation | null
  missedMeetings: number
  lateMeetings: number
  conflicts: number
  /** 0-100, 100 — отличный контакт с менеджером. */
  managerRelation: number
  /** 0-100, 100 — компания полностью здорова. */
  companyHealth: number
  /** Фактически потрачено / стандартная нагрузка; <1 при досрочном завершении — хороший знак. */
  productivityRatio: number
  aiPolicy: AiPolicyKind
  /** 0-5, текущий Meat Proxy этой работы. */
  aiUsageLevel: number
}

export interface JobRisk {
  riskPercent: number
  band: RiskBand
  bandLabel: string
  reasons: string[]
  tips: string[]
}

/** ТЗ 10.2: точные границы диапазонов шкалы, обе границы включительно. */
export const RISK_BAND_BOUNDS: Record<RiskBand, { min: number; max: number }> = {
  excellent: { min: 0, max: 19 },
  stable: { min: 20, max: 39 },
  questionable: { min: 40, max: 59 },
  threatened: { min: 60, max: 79 },
  critical: { min: 80, max: 99 },
  fired: { min: 100, max: 100 },
}

export const RISK_BAND_LABELS: Record<RiskBand, string> = {
  excellent: 'Отлично',
  stable: 'Стабильно',
  questionable: 'Есть вопросы',
  threatened: 'Под угрозой',
  critical: 'На грани увольнения',
  fired: 'Уволен',
}

const RISK_BAND_ORDER: RiskBand[] = ['excellent', 'stable', 'questionable', 'threatened', 'critical', 'fired']

export function bandForRisk(riskPercent: number): RiskBand {
  for (const band of RISK_BAND_ORDER) {
    const bounds = RISK_BAND_BOUNDS[band]
    if (riskPercent >= bounds.min && riskPercent <= bounds.max) return band
  }
  return riskPercent > RISK_BAND_BOUNDS.fired.max ? 'fired' : 'excellent'
}

/** Нейтральный вход: ни одного негативного фактора → риск 0-5, band 'excellent'. */
export const NEUTRAL_RISK_INPUT: RiskInput = {
  contractId: '',
  overdueTasks: 0,
  failedTasks: 0,
  doneWithErrors: 0,
  workslopCases: 0,
  aiPolicyViolations: null,
  missedMeetings: 0,
  lateMeetings: 0,
  conflicts: 0,
  managerRelation: 100,
  companyHealth: 100,
  productivityRatio: 1,
  aiPolicy: 'conditional',
  aiUsageLevel: 0,
}

/**
 * DERIVED_FROM_TZ_SPEC: веса рисков не заданы числами в ТЗ.
 * Слоганы факторов — ТЗ 10.3; вклады подобраны под шкалу 10.2 и последствия 3.5.
 * perUnit — вклад одной единицы фактора, cap — потолок вклада фактора.
 */
const FACTOR_WEIGHTS = {
  // Невыполненные задачи — самый тяжёлый сигнал (ТЗ 3.5).
  failedTasks: { perUnit: 22, cap: 50 },
  overdueTasks: { perUnit: 12, cap: 30 },
  doneWithErrors: { perUnit: 8, cap: 24 },
  workslopCases: { perUnit: 14, cap: 35 },
  conflicts: { perUnit: 20, cap: 40 },
  missedMeetings: { perUnit: 6, cap: 18 },
  lateMeetings: { perUnit: 4, cap: 12 },
  // Плавные вклады: риск растёт линейно только ниже комфортного значения.
  managerRelation: { startBelow: 70, max: 25 },
  companyHealth: { startBelow: 70, max: 25 },
  // Перерасход времени против плана — минус, досрочное завершение — небольшой плюс.
  productivityOverrun: { perUnit: 12, cap: 15 },
  productivityEarlyBonus: 4,
} as const

/**
 * ТЗ 4.4: при AI Strict высокая автоматизация и её нарушения бьют сильнее всего,
 * при AI Native автоматизация ожидается и её объём сам по себе не наказывается,
 * но ошибки в результате остаются ответственностью игрока при любой политике.
 */
const AI_POLICY_WEIGHTS: Record<AiPolicyKind, { violationMult: number; usageStartsAbove: number; usagePerLevel: number }> = {
  strict: { violationMult: 2.5, usageStartsAbove: 1, usagePerLevel: 5 },
  conditional: { violationMult: 1, usageStartsAbove: 5, usagePerLevel: 0 },
  native: { violationMult: 0.4, usageStartsAbove: 5, usagePerLevel: 0 },
}

const AI_POLICY_LABELS: Record<AiPolicyKind, string> = {
  strict: 'AI Strict',
  conditional: 'AI Conditional',
  native: 'AI Native',
}

/** База одного нарушения AI Policy до множителя политики. */
const VIOLATION_BASE = { light: 7, serious: 15 } as const
const VIOLATION_CAP = 40

interface CountWeight {
  perUnit: number
  cap: number
}

/** Вклад фактора: растёт по единицам, но не выше cap — один фактор не должен забивать шкалу. */
function saturate(count: number, weight: CountWeight): number {
  return Math.min(weight.cap, Math.max(0, count) * weight.perUnit)
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function pluralForm(count: number, one: string, few: string, many: string): string {
  const mod100 = Math.abs(Math.trunc(count)) % 100
  const mod10 = mod100 % 10
  if (mod100 >= 11 && mod100 <= 14) return many
  if (mod10 === 1) return one
  if (mod10 >= 2 && mod10 <= 4) return few
  return many
}

export function computeJobRisk(riskInput: RiskInput): JobRisk {
  const policy = AI_POLICY_WEIGHTS[riskInput.aiPolicy]
  const reasons: string[] = []
  const tips: string[] = []
  let score = 0

  // Невыполненные задачи (ТЗ 3.5).
  if (riskInput.failedTasks > 0) {
    score += saturate(riskInput.failedTasks, FACTOR_WEIGHTS.failedTasks)
    reasons.push(`${riskInput.failedTasks} ${pluralForm(riskInput.failedTasks, 'задача не выполнена', 'задачи не выполнены', 'задач не выполнено')}`)
    tips.push('Планируй неделю так, чтобы задачи закрывались до конца недели')
  }

  // Просроченные задачи.
  if (riskInput.overdueTasks > 0) {
    score += saturate(riskInput.overdueTasks, FACTOR_WEIGHTS.overdueTasks)
    reasons.push(`${riskInput.overdueTasks} ${pluralForm(riskInput.overdueTasks, 'задача просрочена', 'задачи просрочены', 'задач просрочено')}`)
    tips.push('Выполняй задачи в срок')
  }

  // Качество результата: ошибки в сданной работе — ответственность игрока при любой политике.
  if (riskInput.doneWithErrors > 0) {
    score += saturate(riskInput.doneWithErrors, FACTOR_WEIGHTS.doneWithErrors)
    reasons.push(`${riskInput.doneWithErrors} ${pluralForm(riskInput.doneWithErrors, 'ошибка в результате ИИ', 'ошибки в результате ИИ', 'ошибок в результате ИИ')}`)
    tips.push('Проверяй результат ИИ')
  }

  // Workslop.
  if (riskInput.workslopCases > 0) {
    score += saturate(riskInput.workslopCases, FACTOR_WEIGHTS.workslopCases)
    reasons.push(`${riskInput.workslopCases} ${pluralForm(riskInput.workslopCases, 'случай Workslop', 'случая Workslop', 'случаев Workslop')}`)
    tips.push('Перепроверяй и дорабатывай выдачу ИИ перед сдачей')
  }

  // Использование ИИ вопреки политике (ТЗ 4.4): при strict весит сильно больше, при native — меньше.
  const violations = riskInput.aiPolicyViolations
  if (violations && violations.count > 0) {
    const base = violations.level === 'serious' ? VIOLATION_BASE.serious : VIOLATION_BASE.light
    score += Math.min(VIOLATION_CAP, base * violations.count * policy.violationMult)
    if (violations.level === 'serious') {
      reasons.push(`Превышен допустимый уровень AI Policy: ${violations.count} ${pluralForm(violations.count, 'серьёзное нарушение', 'серьёзных нарушения', 'серьёзных нарушений')}`)
    } else {
      reasons.push(`${violations.count} ${pluralForm(violations.count, 'лёгкое нарушение AI Policy', 'лёгких нарушения AI Policy', 'лёгких нарушений AI Policy')}`)
    }
    tips.push('Соблюдай правила компании по ИИ')
  }

  // Пропущенные встречи.
  if (riskInput.missedMeetings > 0) {
    score += saturate(riskInput.missedMeetings, FACTOR_WEIGHTS.missedMeetings)
    reasons.push(`${riskInput.missedMeetings} ${pluralForm(riskInput.missedMeetings, 'пропущенная встреча', 'пропущенные встречи', 'пропущенных встреч')}`)
    tips.push('Не пропускай встречи')
  }

  // Опоздания.
  if (riskInput.lateMeetings > 0) {
    score += saturate(riskInput.lateMeetings, FACTOR_WEIGHTS.lateMeetings)
    reasons.push(`${riskInput.lateMeetings} ${pluralForm(riskInput.lateMeetings, 'опоздание на встречу', 'опоздания на встречи', 'опозданий на встречи')}`)
    tips.push('Закладывай время на встречи с запасом')
  }

  // Конфликты.
  if (riskInput.conflicts > 0) {
    score += saturate(riskInput.conflicts, FACTOR_WEIGHTS.conflicts)
    reasons.push(`${riskInput.conflicts} ${pluralForm(riskInput.conflicts, 'конфликт в команде', 'конфликта в команде', 'конфликтов в команде')}`)
    tips.push('Избегай конфликтов с коллегами и менеджером')
  }

  // Отношение менеджера: плавный вклад, растёт по мере падения отношения.
  const managerRelation = clamp(riskInput.managerRelation, 0, 100)
  if (managerRelation < FACTOR_WEIGHTS.managerRelation.startBelow) {
    const gap = (FACTOR_WEIGHTS.managerRelation.startBelow - managerRelation) / FACTOR_WEIGHTS.managerRelation.startBelow
    score += gap * FACTOR_WEIGHTS.managerRelation.max
    reasons.push(`Менеджер недоволен (отношение ${Math.round(managerRelation)}/100)`)
    tips.push('Менеджер недоволен. Выполняй задачи в срок и соблюдай правила компании')
  }

  // Состояние компании: риск растёт с ухудшением финансов компании.
  const companyHealth = clamp(riskInput.companyHealth, 0, 100)
  if (companyHealth < FACTOR_WEIGHTS.companyHealth.startBelow) {
    const gap = (FACTOR_WEIGHTS.companyHealth.startBelow - companyHealth) / FACTOR_WEIGHTS.companyHealth.startBelow
    score += gap * FACTOR_WEIGHTS.companyHealth.max
    reasons.push(`Компания в плохом состоянии (здоровье ${Math.round(companyHealth)}/100)`)
    tips.push('Здоровье компании от тебя не зависит — держи запасной вариант')
  }

  // Производительность (ТЗ 10.3): перерасход времени против плана — минус;
  // досрочное завершение при выполненных задачах — хороший знак.
  if (riskInput.productivityRatio > 1) {
    const overrun = riskInput.productivityRatio - 1
    score += Math.min(FACTOR_WEIGHTS.productivityOverrun.cap, overrun * FACTOR_WEIGHTS.productivityOverrun.perUnit)
    reasons.push(`Производительность ниже плана (x${riskInput.productivityRatio.toFixed(2)})`)
    tips.push('Сокращай время на задачи: прокачивай навыки и используй ИИ по правилам компании')
  } else if (riskInput.productivityRatio < 1 && riskInput.failedTasks <= 0) {
    score -= FACTOR_WEIGHTS.productivityEarlyBonus
  }

  // Высокий Meat Proxy сам по себе опасен только при AI Strict (ТЗ 4.4).
  const aiUsageLevel = clamp(riskInput.aiUsageLevel, 0, 5)
  if (policy.usagePerLevel > 0 && aiUsageLevel > policy.usageStartsAbove) {
    score += (aiUsageLevel - policy.usageStartsAbove) * policy.usagePerLevel
    reasons.push(`Высокий Meat Proxy (${aiUsageLevel}/5) при политике ${AI_POLICY_LABELS[riskInput.aiPolicy]}`)
    tips.push('Снизь Meat Proxy на этой работе')
  }

  const riskPercent = Math.round(clamp(score, 0, 100))
  const band = bandForRisk(riskPercent)
  return {
    riskPercent,
    band,
    bandLabel: RISK_BAND_LABELS[band],
    reasons,
    tips,
  }
}
