// Единый механизм предварительной проверки игровых действий (ТЗ §15).
// Автономный модуль без импортов: подключается из любого движка.

export type PrecheckBlockerType = 'time' | 'tokens' | 'money' | 'skills' | 'policy' | 'other'

export type AiPolicy = 'strict' | 'conditional' | 'native'

export interface PrecheckInput {
  // DERIVED_FROM_TZ_SPEC: action обязателен — это имя действия во всех сообщениях, а не условие проверки.
  action: string
  /** Пары «доступно/требуется»: если одной стороны нет, проверка пропускается. */
  freeHours?: number
  hoursRequired?: number
  tokensAvailable?: number
  tokensRequired?: number
  /** Баланс и стоимость в центах. */
  cashCents?: number
  costCents?: number
  /** Уровни навыков 0–5. */
  skillLevels?: Record<string, number>
  requiredSkills?: Record<string, number>
  /** Политика применяется только при заданном meatProxyLevel (0–5). */
  aiPolicy?: AiPolicy
  meatProxyLevel?: number
  /** Другие игровые ограничения (ТЗ §15.6). */
  extraBlockers?: Array<{ code: string; message: string; fixHint?: string }>
}

export interface PrecheckBlocker {
  type: PrecheckBlockerType
  message: string
  fixHint?: string
  // DERIVED_FROM_TZ_SPEC: required/current заполняются для времени, токенов и денег (деньги в центах).
  required?: number
  current?: number
}

export interface PrecheckResult {
  ok: boolean
  blockers: PrecheckBlocker[]
}

// DERIVED_FROM_TZ_SPEC: часы в тексте округляются до 0.1 ч, как принято в движке.
function formatHours(value: number): string {
  return String(Math.round(value * 10) / 10)
}

// DERIVED_FROM_TZ_SPEC: токены в тексте показываются целыми числами.
function formatTokens(value: number): string {
  return String(Math.round(value))
}

// DERIVED_FROM_TZ_SPEC: целые доллары без копеек, в остальных случаях два знака.
function formatCents(cents: number): string {
  const dollars = cents / 100
  return Number.isInteger(dollars) ? `$${dollars}` : `$${dollars.toFixed(2)}`
}

/** Собирает все блокеры действия, не останавливаясь на первом (ТЗ §15). */
export function checkActionPreconditions(input: PrecheckInput): PrecheckResult {
  const blockers: PrecheckBlocker[] = []

  // 1. Время: ровно достаточное количество часов проходит.
  if (input.hoursRequired !== undefined && input.freeHours !== undefined && input.freeHours < input.hoursRequired) {
    blockers.push({
      type: 'time',
      message: `Не хватает ${formatHours(input.hoursRequired)} часов для: ${input.action}.`,
      fixHint: 'Сократи рабочую нагрузку, перенеси собеседование или уменьши время на SaaS.',
      required: input.hoursRequired,
      current: input.freeHours,
    })
  }

  // 2. Токены.
  if (
    input.tokensRequired !== undefined &&
    input.tokensAvailable !== undefined &&
    input.tokensAvailable < input.tokensRequired
  ) {
    blockers.push({
      type: 'tokens',
      message: `Недостаточно токенов для: ${input.action}. Требуется ${formatTokens(input.tokensRequired)}, доступно ${formatTokens(input.tokensAvailable)}.`,
      fixHint: 'Выбери менее автоматизированный режим или оформи подписку модели в AI Market.',
      required: input.tokensRequired,
      current: input.tokensAvailable,
    })
  }

  // 3. Деньги.
  if (input.costCents !== undefined && input.cashCents !== undefined && input.cashCents < input.costCents) {
    blockers.push({
      type: 'money',
      message: `Недостаточно денег для: ${input.action}. Требуется ${formatCents(input.costCents)}, доступно ${formatCents(input.cashCents)}.`,
      required: input.costCents,
      current: input.cashCents,
    })
  }

  // 4. Навыки: перечисляются все недостающие, не только первый.
  if (input.requiredSkills !== undefined) {
    const levels = input.skillLevels ?? {}
    const missing = Object.entries(input.requiredSkills).filter(([skillId, required]) => (levels[skillId] ?? 0) < required)
    if (missing.length > 0) {
      // DERIVED_FROM_TZ_SPEC: автономный модуль не знает человеческих названий — в сообщении идёт id навыка.
      const details = missing
        .map(([skillId, required]) => `${skillId}: требуется ${required}, сейчас ${levels[skillId] ?? 0}`)
        .join(', ')
      blockers.push({
        type: 'skills',
        message: `Недостаточно навыков для: ${input.action}. ${details}`,
        fixHint: 'Прокачай навыки на экране Навыки.',
      })
    }
  }

  // 5. Политика компании: strict запрещает сильную автоматизацию.
  if (input.aiPolicy === 'strict' && input.meatProxyLevel !== undefined && input.meatProxyLevel >= 3) {
    blockers.push({
      type: 'policy',
      message: 'Компания запрещает сильную автоматизацию ИИ для этой задачи.',
      fixHint: 'Снизь Meat Proxy до 2 или выбери другую задачу.',
    })
  }

  // 6. Другие игровые ограничения.
  for (const extra of input.extraBlockers ?? []) {
    const blocker: PrecheckBlocker = { type: 'other', message: extra.message }
    if (extra.fixHint !== undefined) blocker.fixHint = extra.fixHint
    blockers.push(blocker)
  }

  return { ok: blockers.length === 0, blockers }
}
