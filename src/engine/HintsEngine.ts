// Контекстные подсказки и предупреждения (ТЗ vibecoder-2, секция 11).

export type MeatProxyValue = 0 | 1 | 2 | 3 | 4 | 5

export interface ContextHint {
  id: string
  text: string
  kind: 'info' | 'warning'
}

export interface HintsInput {
  meatProxy?: MeatProxyValue
  missingHours?: number
  missingTokens?: number
  maxJobRiskPercent?: number
}

export interface WarnInput {
  action: string
  /** Вызывающая сторона посчитала по RiskEngine, что действие может привести к увольнению. */
  mayLeadToFiring?: boolean
  /** Альтернатива флагу: предупреждать при риске >= RISK_HINT_THRESHOLD. */
  riskPercent?: number
  tokensRequired?: number
  tokensAvailable?: number
  hoursRequired?: number
  freeHours?: number
  failChancePercent?: number
  policyViolation?: boolean
}

/** 60 — начало полосы «Под угрозой» в шкале риска увольнения (ТЗ 10.2). */
export const RISK_HINT_THRESHOLD = 60
/** Доля свободных часов, с которой действие считается «почти всё время». */ // DERIVED_FROM_TZ_SPEC
export const ALMOST_ALL_TIME_RATIO = 0.8
/** Минимальный шанс провала задачи, при котором нужно предупреждать, %. */ // DERIVED_FROM_TZ_SPEC
export const FAIL_WARN_THRESHOLD = 20

const MEAT_PROXY_MANUAL_HINT: ContextHint = {
  id: 'meat-proxy-0',
  text: 'Выполняешь задачу самостоятельно. ИИ не расходуется, но нужны подходящие навыки и больше времени',
  kind: 'info',
}

const MEAT_PROXY_MAX_HINT: ContextHint = {
  id: 'meat-proxy-5',
  text: 'Максимальная автоматизация. Экономишь время, но расходуешь много токенов и увеличиваешь риск ошибок',
  kind: 'info',
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10)
}

export function computeContextHints(input: HintsInput): ContextHint[] {
  const warnings: ContextHint[] = []
  const infos: ContextHint[] = []

  if (input.meatProxy === 0) infos.push(MEAT_PROXY_MANUAL_HINT)
  if (input.meatProxy === 5) infos.push(MEAT_PROXY_MAX_HINT)

  if (input.missingHours !== undefined && input.missingHours > 0) {
    warnings.push({
      id: 'missing-hours',
      text: `Не хватает ${formatNumber(input.missingHours)} часов. Сократи рабочую нагрузку, перенеси собеседование или уменьши время на SaaS`,
      kind: 'warning',
    })
  }

  if (input.missingTokens !== undefined && input.missingTokens > 0) {
    warnings.push({
      id: 'missing-tokens',
      text: 'Недостаточно токенов. Выбери менее автоматизированный режим или пополни баланс',
      kind: 'warning',
    })
  }

  if (input.maxJobRiskPercent !== undefined && input.maxJobRiskPercent >= RISK_HINT_THRESHOLD) {
    warnings.push({
      id: 'job-risk-high',
      text: 'Менеджер недоволен. Выполняй задачи в срок и соблюдай правила компании',
      kind: 'warning',
    })
  }

  return [...warnings, ...infos]
}

export function shouldWarnBeforeAction(input: WarnInput): string[] {
  const warnings: string[] = []
  const action = input.action

  if (input.mayLeadToFiring === true || (input.riskPercent !== undefined && input.riskPercent >= RISK_HINT_THRESHOLD)) {
    warnings.push(`${action}: Это действие может привести к увольнению.`)
  }

  if (
    input.tokensRequired !== undefined &&
    input.tokensAvailable !== undefined &&
    input.tokensAvailable > 0 &&
    input.tokensRequired >= input.tokensAvailable
  ) {
    warnings.push(`${action}: Действие потратит последние токены.`)
  }

  if (
    input.hoursRequired !== undefined &&
    input.freeHours !== undefined &&
    input.hoursRequired >= ALMOST_ALL_TIME_RATIO * input.freeHours
  ) {
    warnings.push(
      `${action}: Действие займёт почти всё оставшееся время (${formatNumber(input.hoursRequired)} ч из ${formatNumber(input.freeHours)} свободных).`,
    )
  }

  if (input.failChancePercent !== undefined && input.failChancePercent >= FAIL_WARN_THRESHOLD) {
    warnings.push(`${action}: Есть заметный риск провала задачи (≈${formatNumber(input.failChancePercent)}%).`)
  }

  if (input.policyViolation === true) {
    warnings.push(`${action}: Действие нарушает правила компании.`)
  }

  return warnings
}
