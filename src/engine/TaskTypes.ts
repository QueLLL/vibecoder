import type { SkillId } from './types'

/**
 * Изолированные типы модуля рабочих задач.
 * От существующего стейта игры не зависят: всё нужное передаётся параметрами.
 */

/** Уровень Meat Proxy: 0 — самостоятельно, 5 — полный вайб (ТЗ 4.2). */
export type TaskMeatProxy = 0 | 1 | 2 | 3 | 4 | 5

export type TaskCategory = 'regular' | 'ai_native' | 'joke'
export type TaskImportance = 'normal' | 'high' | 'critical'
export type TaskStatus = 'new' | 'in_progress' | 'done' | 'done_with_errors' | 'overdue' | 'failed'
export type TaskComplexity = 1 | 2 | 3 | 4 | 5
export type TaskAiPolicy = 'strict' | 'conditional' | 'native'

export interface Task {
  id: string
  contractId: string
  companyName: string
  title: string
  description: string
  category: TaskCategory
  complexity: TaskComplexity
  /** Требуемые уровни навыков 0–5 (ТЗ 6.1); интеграция маппит 0–100 в уровни. */
  requiredSkills: Partial<Record<SkillId, number>>
  /** Базовая трудоёмкость в часах при Meat Proxy 0 (ТЗ 5.2). */
  baseHours: number
  /** Неделя, к которой задача должна быть закрыта. */
  deadlineWeek: number
  importance: TaskImportance
  failurePenalty: string
  status: TaskStatus
  /** Заполняется интеграцией после resolveTaskExecution (ТЗ 5.3: фактическое время). */
  actualHours?: number
  tokensSpent?: number
}

/** Минимальные данные активной работы, нужные генератору задач (ТЗ 3.1). */
export interface TaskContractInput {
  id: string
  companyName: string
  category: TaskCategory
}

/** Готовые уровни навыков 0–5, не 0–100. */
export type TaskSkillLevels = Partial<Record<SkillId, number>>

export interface TaskExecutionCtx {
  aiPolicy?: TaskAiPolicy
  skillLevels?: TaskSkillLevels
  /** Множитель качества выбранной модели (ТЗ 7.2); 1 — базовая. */
  modelQualityFactor?: number
  /** Стресс игрока 0–100. */
  stress?: number
}

export interface SkillGap {
  skillId: SkillId
  required: number
  current: number
}

export interface SkillCheckResult {
  ok: boolean
  missing: SkillGap[]
}

export type AiErrorRisk = 'none' | 'low' | 'medium' | 'high'

export interface TaskPreview {
  /** Точные часы, если исход детерминирован (Meat Proxy 0). */
  exactHours: number | null
  /** Диапазон часов, если итог случайный — Meat Proxy ≥ 1 (ТЗ 13.3). */
  hoursRange: [number, number] | null
  /** Готовая строка для интерфейса: «10 ч» или «2,8–4,2 ч». */
  hoursLabel: string
  tokens: number
  aiErrorRisk: AiErrorRisk
  requiredSkills: Array<{ skillId: SkillId; level: number }>
  /** Предупреждения на русском (ТЗ 13.2). */
  warnings: string[]
}

export interface TaskExecutionResult {
  status: 'done' | 'done_with_errors' | 'failed'
  actualHours: number
  tokensSpent: number
  /** Workslop: дефект просочился под формально выполненной задачей (ТЗ 4.3). */
  workslop: boolean
}

export interface JobCompletionSummary {
  allMandatoryDone: boolean
  spentHours: number
  /** max(0, стандартная нагрузка − потрачено), только если всё выполнено (ТЗ 5.4–5.5). */
  savedHours: number
}

export interface OverdueConsequences {
  /** Отрицательная дельта отношения менеджера. */
  managerDelta: number
  /** Отрицательная дельта производительности. */
  productivityDelta: number
  /** Очки риска увольнения конкретной работы (ТЗ 3.5, 10.3). */
  firingRiskPoints: number
  /** Переходит ли задача на следующую неделю. */
  carryOver: boolean
}
