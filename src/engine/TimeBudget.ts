import { MIN_LIFE_HOURS, WEEK_HOURS } from './config'
import { SAAS_CONTRACT_ID } from './SaasTasksEngine'
import type { GameState, ScreenId } from './types'

/**
 * Единый сервис времени недели (раздел 17.2 ТЗ): движок и UI считают часы
 * только через computeWeekBudget. Других счётчиков времени быть не должно.
 */

export type WeekBudgetSourceKey =
  | 'sleep'
  | 'rest'
  | 'life'
  | 'training'
  | 'saas'
  | 'meetings'
  | 'workTasks'
  | 'interviews'

export interface WeekBudgetSource {
  key: WeekBudgetSourceKey
  label: string
  hours: number
  screen: ScreenId
}

export interface WeekBudgetBreakdown {
  week: number
  sources: WeekBudgetSource[]
  total: number
  free: number
  percent: number
}

/**
 * Часы встреч той же логикой, что scheduleMeetings в MeetingConflictEngine:
 * count = round(meetingsPerWeek), длительность = meetingDurationHours.
 */
export function plannedMeetingHours(state: Pick<GameState, 'contracts'>): number {
  let hours = 0
  for (const contract of state.contracts) {
    if (contract.terminated) continue
    hours += Math.max(0, Math.round(contract.meetingsPerWeek)) * contract.meetingDurationHours
  }
  return hours
}

export function computeWeekBudget(
  state: Pick<
    GameState,
    'week' | 'weekPlan' | 'contracts' | 'committedInterviewHours' | 'committedTaskHours' | 'saas'
  >,
): WeekBudgetBreakdown {
  const plan = state.weekPlan
  const training = Object.values(plan.training).reduce((sum, hours) => sum + (hours ?? 0), 0)
  // План-часы растят только запущенные продукты; часы MVP — выполненные задачи (ТЗ B.3).
  const growing = new Set(
    state.saas.filter((product) => product.launched && !product.sold).map((product) => product.id),
  )
  const saasPlan = Object.entries(plan.saasHours).reduce(
    (sum, [productId, hours]) => sum + (growing.has(productId) ? (hours ?? 0) : 0),
    0,
  )
  // Фактически выполненные часы задач принадлежат той неделе, в которой задача выполнена.
  const committed = (state.committedTaskHours ?? []).filter((item) => item.week === state.week)
  const workTasks = committed
    .filter((item) => item.contractId !== SAAS_CONTRACT_ID)
    .reduce((sum, item) => sum + item.hours, 0)
  const saasTaskHours = committed
    .filter((item) => item.contractId === SAAS_CONTRACT_ID)
    .reduce((sum, item) => sum + item.hours, 0)
  // Часы собеседований принадлежат той неделе, в которой этап пройден.
  const interviews = state.committedInterviewHours
    .filter((item) => item.week === state.week)
    .reduce((sum, item) => sum + item.hours, 0)
  const meetings = plannedMeetingHours(state)
  const candidates: WeekBudgetSource[] = [
    { key: 'sleep', label: 'Сон', hours: plan.sleepHours, screen: 'calendar' },
    { key: 'rest', label: 'Отдых', hours: plan.restHours, screen: 'calendar' },
    { key: 'life', label: 'Быт', hours: Math.max(MIN_LIFE_HOURS, plan.lifeHours), screen: 'calendar' },
    { key: 'training', label: 'Обучение', hours: training, screen: 'skills' },
    { key: 'saas', label: 'SaaS', hours: saasPlan + saasTaskHours, screen: 'saas' },
    { key: 'meetings', label: 'Встречи', hours: meetings, screen: 'calendar' },
    { key: 'workTasks', label: 'Рабочие задачи', hours: workTasks, screen: 'work' },
    { key: 'interviews', label: 'Собеседования', hours: interviews, screen: 'interviews' },
  ]
  const sources = candidates.filter((item) => item.hours > 0)
  const total = sources.reduce((sum, item) => sum + item.hours, 0)
  return {
    week: state.week,
    sources,
    total,
    free: WEEK_HOURS - total,
    percent: Math.round((total / WEEK_HOURS) * 100),
  }
}
