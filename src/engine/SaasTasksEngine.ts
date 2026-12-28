import { SAAS_MVP_TASK_COUNT } from './config'
import { hashSeed } from './rng'
import { createRng } from './rng'
import type { Rng } from './rng'
import type { SkillId } from './types'
import type { Task, TaskComplexity, TaskImportance, TaskMeatProxy } from './TaskTypes'

/**
 * Задачи MVP SaaS-продукта (контрактный id 'saas'): MVP разбит на 4–6 задач,
 * которые игрок выполняет на экране «Работа» тем же путём, что и рабочие задачи.
 * Прогресс MVP — выполненные задачи, автоматического еженедельного слива часов больше нет.
 */

export const SAAS_CONTRACT_ID = 'saas'

const OPEN_TASK_STATUSES = new Set(['new', 'in_progress', 'overdue'])

/** Референсный Meat Proxy каждой задачи паттерна — по нему считается плановая сумма токенов. */
export const SAAS_TASK_REF_MP: readonly TaskMeatProxy[] = [3, 3, 3, 4, 4]

/** Канонический паттерн часов: [12,12,6,6,4] ч × таблица токенов MP [3,3,3,4,4] = ровно 12 000. */
const HOURS_PATTERN: readonly number[] = [12, 12, 6, 6, 4]

/** DERIVED_FROM_TZ_SPEC: названия и описания фич MVP; выбор детерминирован по продукту. */
const FEATURE_IDEAS: ReadonlyArray<{ title: string; description: string }> = [
  {
    title: 'Каркас продукта и деплой',
    description: 'Скелет приложения, окружение и выкладка на хостинг. Пока никто не смотрит, можно аккуратно.',
  },
  {
    title: 'Ядро продукта',
    description: 'Главная фича, ради которой продукт вообще существует. Сделать рабочей, а не красивой.',
  },
  {
    title: 'Лендинг и онбординг',
    description: 'Страница, которая объясняет продукт за десять секунд, и первые шаги пользователя без поддержки.',
  },
  {
    title: 'Биллинг и подписки',
    description: 'Приём денег, пробный период и отписка. Деньги любят аккуратность, но вайбкодить их всё равно дешевле.',
  },
  {
    title: 'Аналитика и метрики',
    description: 'События, воронка и один график, на котором видно, жив ли продукт.',
  },
  {
    title: 'Полировка и релиз',
    description: 'Баги, границы случаев и последний прогон перед публичным запуском.',
  },
]

/** Детерминированный хэш id продукта → seed генерации (одинаков на миграции и в тестах). */
function hashId(id: string): number {
  let hash = 5381
  for (let index = 0; index < id.length; index += 1) {
    hash = (Math.imul(hash, 33) ^ id.charCodeAt(index)) >>> 0
  }
  return hash
}

function complexityByHours(hours: number): TaskComplexity {
  if (hours <= 5) return 1
  if (hours <= 7) return 2
  if (hours <= 9) return 3
  if (hours <= 12) return 4
  return 5
}

function importanceByHours(hours: number): TaskImportance {
  return hours >= 9 ? 'high' : 'normal'
}

/**
 * Раскладывает total по весам паттерна методом наибольших остатков:
 * сумма ровно total, каждая часть ≥ 1 ч. При total < count части по 1 ч.
 */
function splitHours(weights: readonly number[], total: number): number[] {
  const count = weights.length
  const floorParts = weights.map((weight) => Math.floor((weight / weights.reduce((s, w) => s + w, 0)) * total))
  let remaining = Math.max(0, total - floorParts.reduce((s, h) => s + h, 0))
  const order = weights
    .map((weight, index) => ({ index, frac: (weight / weights.reduce((s, w) => s + w, 0)) * total - floorParts[index] }))
    .sort((a, b) => b.frac - a.frac)
  for (const item of order) {
    if (remaining <= 0) break
    floorParts[item.index] += 1
    remaining -= 1
  }
  // Гарантия ≥ 1 ч: добираем из самых крупных частей.
  for (let index = 0; index < count; index += 1) {
    if (floorParts[index] >= 1) continue
    floorParts[index] = 1
  }
  let excess = floorParts.reduce((s, h) => s + h, 0) - Math.max(total, count)
  for (let index = 0; index < count && excess > 0; index += 1) {
    const take = Math.min(excess, Math.max(0, floorParts[index] - 1))
    floorParts[index] -= take
    excess -= take
  }
  return floorParts
}

function shuffledFeatures(rng: Rng): typeof FEATURE_IDEAS {
  const items = [...FEATURE_IDEAS]
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swap = rng.int(index + 1)
    ;[items[index], items[swap]] = [items[swap]!, items[index]!]
  }
  return items
}

/**
 * Генерирует очередь задач MVP: часы распределяются каноническим паттерном
 * под remainingHours, названия фич выбираются детерминированно по id продукта.
 */
export function generateSaasMvpTasks(
  product: { id: string; name: string; startedWeek: number },
  remainingHours: number,
): Task[] {
  if (remainingHours <= 0) return []
  const count = Math.max(1, Math.min(FEATURE_IDEAS.length, SAAS_MVP_TASK_COUNT, Math.ceil(remainingHours / 4)))
  const rng = createRng(hashSeed(hashId(product.id), 0x5aa5))
  const features = shuffledFeatures(rng).slice(0, count)
  const weights = HOURS_PATTERN.slice(0, count)
  const hours = splitHours(weights, Math.round(remainingHours))
  return features.map((feature, index) => {
    const baseHours = hours[index] ?? 1
    const complexity = complexityByHours(baseHours)
    const requiredSkills: Partial<Record<SkillId, number>> = {}
    // Лёгкое требование к навыку: большие задачи нельзя закрыть в одиночку со стартовыми навыками.
    if (complexity >= 3) requiredSkills.programming = 1
    if (index === 0) requiredSkills.prompting = 1
    return {
      id: `${product.id}-mvp-${index + 1}`,
      contractId: SAAS_CONTRACT_ID,
      companyName: product.name,
      title: feature.title,
      description: feature.description,
      category: 'ai_native',
      complexity,
      requiredSkills,
      baseHours,
      deadlineWeek: product.startedWeek + 4,
      importance: importanceByHours(baseHours),
      failurePenalty: 'MVP не запустится, пока задача не выполнена.',
      status: 'new' as const,
    }
  })
}

/** Задачи MVP конкретного продукта. */
export function saasTasksForProduct(tasks: readonly Task[], productName: string): Task[] {
  return tasks.filter((task) => task.companyName === productName)
}

/** Открытые задачи MVP: MVP готов, когда их не осталось. */
export function openSaasTasks(tasks: readonly Task[]): Task[] {
  return tasks.filter((task) => OPEN_TASK_STATUSES.has(task.status))
}

const IMPORTANCE_ORDER: Record<TaskImportance, number> = { critical: 0, high: 1, normal: 2 }

export interface ContractTaskGroup {
  contractId: string
  companyName: string
  /** Открытые задачи компании: сначала по дедлайну, затем по важности и объёму. */
  tasks: Task[]
  /** Число всех незакрытых задач компании, включая просроченные. */
  openCount: number
}

/**
 * Очередь задач по компаниям (ТЗ A.4): компания за компанией, порядок компаний —
 * по ближайшему дедлайну. Компании без открытых задач в очередь не попадают.
 */
export function buildContractTaskQueue(tasks: readonly Task[]): ContractTaskGroup[] {
  const byContract = new Map<string, Task[]>()
  for (const task of tasks) {
    if (!OPEN_TASK_STATUSES.has(task.status)) continue
    const group = byContract.get(task.contractId) ?? []
    group.push(task)
    byContract.set(task.contractId, group)
  }
  const groups: ContractTaskGroup[] = []
  for (const [contractId, group] of byContract) {
    const sorted = [...group].sort((a, b) => {
      if (a.deadlineWeek !== b.deadlineWeek) return a.deadlineWeek - b.deadlineWeek
      const importanceDiff = IMPORTANCE_ORDER[a.importance] - IMPORTANCE_ORDER[b.importance]
      if (importanceDiff !== 0) return importanceDiff
      return b.baseHours - a.baseHours
    })
    groups.push({
      contractId,
      companyName: sorted[0]?.companyName ?? '',
      tasks: sorted,
      openCount: sorted.length,
    })
  }
  return groups.sort((a, b) => {
    const aDeadline = Math.min(...a.tasks.map((task) => task.deadlineWeek))
    const bDeadline = Math.min(...b.tasks.map((task) => task.deadlineWeek))
    if (aDeadline !== bDeadline) return aDeadline - bDeadline
    return a.companyName.localeCompare(b.companyName)
  })
}
