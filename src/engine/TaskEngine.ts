import { WORK_SKILLS, AI_SKILLS } from './types'
import type { SkillId } from './types'
import type { Rng } from './rng'
import type {
  AiErrorRisk,
  JobCompletionSummary,
  OverdueConsequences,
  SkillCheckResult,
  Task,
  TaskAiPolicy,
  TaskCategory,
  TaskComplexity,
  TaskContractInput,
  TaskExecutionCtx,
  TaskExecutionResult,
  TaskImportance,
  TaskMeatProxy,
  TaskPreview,
  TaskSkillLevels,
} from './TaskTypes'

/**
 * Изолированный движок рабочих задач (ТЗ vibecoder-2, разделы 3–7, 13.2–13.3).
 * Только чистые функции: детерминизм обеспечивается передаваемым rng,
 * состояние игры не читается и не пишется.
 */

// ---------- Таблицы баланса ----------

/** DERIVED_FROM_TZ_SPEC: стартовые значения для балансировки (ТЗ 5.2): 10 ч → 10/8/6/4/2.5/1.5. */
export const MEAT_PROXY_TIME_MULTIPLIER: readonly number[] = [1.0, 0.8, 0.6, 0.4, 0.25, 0.15]

/** DERIVED_FROM_TZ_SPEC: множитель сложности к времени; сложность 1 — базовая (ТЗ 5.2 «сложность задачи»). */
const DIFFICULTY_HOURS_FACTOR: readonly number[] = [1.0, 1.1, 1.2, 1.35, 1.5]

/** DERIVED_FROM_TZ_SPEC: обязательная проверка результата по уровням Meat Proxy (ТЗ 5.8); на 0–1 минимальная. */
const REVIEW_HOURS_BY_MP: readonly number[] = [0, 0.25, 0.5, 0.75, 1.25, 1.75]

/** DERIVED_FROM_TZ_SPEC: ожидаемое время исправления ошибок ИИ (ТЗ 5.8); растёт с Meat Proxy. */
const REWORK_HOURS_BY_MP: readonly number[] = [0, 0, 0.25, 0.5, 1.0, 1.5]

/** DERIVED_FROM_TZ_SPEC: стартовые значения для балансировки (ТЗ 7.2) — для задачи с базой 10 ч. */
export const MEAT_PROXY_TOKEN_COST: readonly number[] = [0, 500, 1200, 2500, 4500, 7000]

/** DERIVED_FROM_TZ_SPEC: каждая повторная генерация/проверка добавляет долю базового расхода (ТЗ 7.4). */
const TOKEN_RECHECK_FRACTION = 0.25

/** Базовая трудоёмкость, на которую откалибрована таблица токенов (ТЗ 5.2, 7.2 «объём задачи»). */
const TOKEN_REFERENCE_BASE_HOURS = 10

/** DERIVED_FROM_TZ_SPEC: стартовые вероятности исхода по Meat Proxy (ТЗ 4.3, 5.6). */
const OUTCOME_WEIGHTS_BY_MP: ReadonlyArray<{ done: number; errors: number; fail: number }> = [
  { done: 0.94, errors: 0.06, fail: 0.0 },
  { done: 0.85, errors: 0.12, fail: 0.03 },
  { done: 0.72, errors: 0.2, fail: 0.08 },
  { done: 0.58, errors: 0.28, fail: 0.14 },
  { done: 0.45, errors: 0.33, fail: 0.22 },
  { done: 0.35, errors: 0.35, fail: 0.3 },
]

/** DERIVED_FROM_TZ_SPEC: шанс Workslop под формально выполненной задачей (ТЗ 4.3, 5.6). */
const WORKSLOP_CHANCE_BY_MP: readonly number[] = [0, 0.04, 0.08, 0.15, 0.25, 0.4]

/** DERIVED_FROM_TZ_SPEC: дисциплинарный провал при высоком Meat Proxy (ТЗ 4.4). */
const POLICY_FAIL_CHANCE: Record<TaskAiPolicy, readonly number[]> = {
  strict: [0, 0, 0.08, 0.2, 0.35, 0.5],
  conditional: [0, 0, 0, 0, 0, 0],
  native: [0, 0, 0, 0, 0, 0],
}

/** DERIVED_FROM_TZ_SPEC: индекс риска ИИ-ошибок по Meat Proxy (ТЗ 4.3, 13.2: 0 → нет, 3 → средний, 5 → высокий). */
const AI_ERROR_RISK_INDEX_BY_MP: readonly number[] = [0, 1, 2, 2, 3, 3]

const AI_ERROR_RISK_ORDER: readonly AiErrorRisk[] = ['none', 'low', 'medium', 'high']

/** DERIVED_FROM_TZ_SPEC: генерация (ТЗ 3.1) — от 1 до 3 задач на работу. */
const TASKS_PER_CONTRACT_MAX = 3

/** DERIVED_FROM_TZ_SPEC: базовая трудоёмкость по сложности, джиттер 0–1 ч (диапазон ТЗ 3.1: 4–14 ч). */
const BASE_HOURS_BY_COMPLEXITY: readonly number[] = [4, 6, 8, 11, 13]

/** DERIVED_FROM_TZ_SPEC: веса важности normal/high/critical (ТЗ 3.1). */
const IMPORTANCE_WEIGHTS: ReadonlyArray<readonly [TaskImportance, number]> = [
  ['normal', 0.6],
  ['high', 0.3],
  ['critical', 0.1],
]

/** DERIVED_FROM_TZ_SPEC: вторая пара навыков у задачи и доля задач с ИИ-навыком (ТЗ 3.1, 6.4). */
const SECONDARY_WORK_SKILL_CHANCE = 0.5
const AI_SKILL_CHANCE = 0.4

/** DERIVED_FROM_TZ_SPEC: последствия невыполненной задачи по важности (ТЗ 3.5) — важности различаются. */
const OVERDUE_BY_IMPORTANCE: Record<
  TaskImportance,
  { managerDelta: number; productivityDelta: number; firingRiskPoints: number; carryOver: boolean }
> = {
  normal: { managerDelta: -3, productivityDelta: -2, firingRiskPoints: 1, carryOver: true },
  high: { managerDelta: -8, productivityDelta: -6, firingRiskPoints: 4, carryOver: true },
  critical: { managerDelta: -15, productivityDelta: -12, firingRiskPoints: 10, carryOver: false },
}

/** DERIVED_FROM_TZ_SPEC: множитель последствий по категории работы (ТЗ 3.5). */
const OVERDUE_CATEGORY_SCALE: Record<TaskCategory, number> = {
  regular: 1,
  ai_native: 1.1,
  joke: 0.5,
}

const FAILURE_PENALTY_BY_IMPORTANCE: Record<TaskImportance, string> = {
  normal: 'Снижение производительности на работе и недовольство менеджера.',
  high: 'Заметное падение производительности, ухудшение отношения менеджера и рост риска увольнения.',
  critical: 'Критический провал: резкое падение производительности, конфликт с менеджером и высокий риск увольнения.',
}

/** Пул мемных названий/описаний задач (ТЗ 3.1). */
const TASK_IDEAS: ReadonlyArray<{ title: string; description: string }> = [
  {
    title: 'Починить авторизацию, которую никто не трогал 8 месяцев',
    description:
      'Авторизация отвалилась у половины клиентов. Кто её писал — неизвестно, документации нет, в git blame одни мерджи. Начинай с чтения кода и молитв.',
  },
  {
    title: 'Сделать новый API за вчера',
    description:
      'Менеджер пообещал клиенту интеграцию к пятнице. Пятница была три дня назад. Эндпоинтов пять, спецификации ноль.',
  },
  {
    title: 'Разобраться, почему продакшен живёт своей жизнью',
    description:
      'Прод падает каждый вторник в 3:07. Логи ведут в сервис, которого нет на схеме, а мониторинг показывает загадочное «unknown error».',
  },
  {
    title: 'Переписать модуль оплаты',
    description:
      'Платежи иногда дублируются, иногда пропадают. Код писали три человека, все уволились. Тестов нет, есть надежда.',
  },
  {
    title: 'Свести отчёт для совета директоров',
    description:
      'Нужны цифры за квартал. Три источника данных противоречат друг другу, в Excel всё сходится только по вторникам.',
  },
  {
    title: 'Провести созвон с вендором',
    description:
      'Вендор три недели не отвечает, но уверен, что у него всё работает. Нужно объяснить ему, что это не так, и не поссориться.',
  },
  {
    title: 'Почистить техдолг в легаси-монолите',
    description:
      'В монолите 400 тысяч строк, половина закомментирована в 2014 году. Пилят осторожно: без тестов любое движение — лотерея.',
  },
  {
    title: 'Внедрить аналитику событий',
    description:
      'Заказчик хочет знать о пользователях всё. События сыплются, дашборда нет, и никто не помнит, что значит click_final_v2.',
  },
  {
    title: 'Согласовать макеты с дизайнером',
    description:
      'Дизайнер прислал девятую версию макета с анимацией на 400 кадров. Маркетинг в восторге, фронтенд в ужасе.',
  },
  {
    title: 'Написать документацию по внутреннему сервису',
    description:
      'Сервис критичен, документации нет. Единственный знаток уехал в отпуск без связи. Начни с чтения кода и надежды.',
  },
  {
    title: 'Разобрать бэклог багов',
    description:
      'В бэклоге 187 багов: половина дублей, треть не воспроизводится. Тикет «всё сломалось» открыт с 2022 года.',
  },
  {
    title: 'Настроить CI/CD пайплайн',
    description:
      'Сборка падает на шаге, который никто не помнит. Девопс уволился, оставив deploy.sh и записку «не трогать».',
  },
  {
    title: 'Провести ревью чужого PR',
    description:
      'Коллега запушил 4000 строк одним коммитом с сообщением «fix». Проверь, что там не спрятан майнер.',
  },
  {
    title: 'Оптимизировать медленный отчёт',
    description:
      'Отчёт считается 40 минут, CEO смотрит его каждый день и каждый день грустит. База данных знает слово seq scan лучше собственного имени.',
  },
  {
    title: 'Организовать командный оффлайн',
    description:
      'Бюджет урезали втрое, список участников вырос вдвое. Нужно согласовать всё за неделю и никого не обидеть.',
  },
  {
    title: 'Обновить зависимости в проекте',
    description:
      'Аудит нашёл 214 уязвимостей. Половина пакетов заброшена, обновление ломает сборку. Удачи.',
  },
  {
    title: 'Починить уведомления в мобильном приложении',
    description:
      'Пуши приходят трижды или не приходят совсем. На iOS всё иначе, чем на Android, а тестовое устройство одно и у стажёра.',
  },
  {
    title: 'Подготовить демо для клиента',
    description:
      'Демо в четверг. Фича готова на 60%, а показывать нужно 100%. Придумай, как красиво закрыть недоделки.',
  },
  {
    title: 'Перенести базу на новый кластер',
    description:
      'Миграция ночью, окно три часа, откат не предусмотрен. Если пойдёт не так — утром будет очень интересно.',
  },
  {
    title: 'Согласовать регламент работы с ИИ',
    description:
      'Юристы против, разработчики за, безопасники требуют согласований. Нужно найти формулировку, которая всех устроит и никого не свяжет.',
  },
  {
    title: 'Внедрить ИИ-ассистента в поддержку',
    description:
      'Руководство хочет, чтобы бот отвечал вместо саппорта. Клиенты хотят, чтобы отвечал человек. Найди золотую середину.',
  },
  {
    title: 'Провести ретро спринта',
    description:
      'Команда молчала весь спринт, а теперь все недовольны. Нужно вытащить претензии наружу и не превратить ретро в суд.',
  },
  {
    title: 'Собрать метрики качества кода',
    description:
      'CTO увидел доклад про метрики и хочет такие же. Объясни, почему количество строк — не метрика, и предложи настоящие.',
  },
  {
    title: 'Разобраться с утечкой памяти',
    description:
      'Сервис съедает 16 гигабайт за сутки и перезапускается. Кто-то не закрыл соединение в 2019 году. Найди его.',
  },
  {
    title: 'Написать онбординг-гайд для новичка',
    description:
      'За месяц пришло трое, уволилось трое. Возможно, дело в гайде, которого нет. Напиши его и проверь на выживаемость.',
  },
  {
    title: 'Протестировать оплату в тенге',
    description:
      'Открыли казахстанский рынок, а валюта в биллинге захардкожена. Проверь все граничные случаи, включая НДС и привычки бухгалтерии.',
  },
  {
    title: 'Сделать редизайн лендинга за выходные',
    description:
      'Маркетинг запустил рекламу раньше, чем готов сайт. Лендинг нужен к понедельнику, дизайн — «как у конкурентов, но лучше».',
  },
  {
    title: 'Провести интервью с пятью кандидатами',
    description:
      'Хайринг-менеджер в отпуске, вакансия горит. Пять собеседований, три часа на каждого, фидбек нужен сегодня.',
  },
  {
    title: 'Настроить мониторинг с алертами',
    description:
      'Алерты приходят в 4 утра о том, что всё хорошо. Настрой так, чтобы будили только когда горит, а не каждый час.',
  },
  {
    title: 'Расшифровать легаси-скрипт на Perl',
    description:
      'Скрипт запускает зарплатную ведомость. Написан в 2009 году, автор — легенда, комментариев нет. Perl — это язык, да.',
  },
]

// ---------- Утилиты ----------

const round1 = (value: number): number => Math.round(value * 10) / 10

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))

const skillLevel = (levels: TaskSkillLevels, id: SkillId): number => levels[id] ?? 0

/** Навыки проверки ИИ (ТЗ 6.4): снижают риск ошибок, rework и Workslop. */
const checkSkillLevel = (levels: TaskSkillLevels): number =>
  Math.max(skillLevel(levels, 'evaluation'), skillLevel(levels, 'prompting'), skillLevel(levels, 'orchestration'))

/** Навыки управления ИИ-инструментами: снижают шанс провала на высоком Meat Proxy. */
const aiSupportLevel = (levels: TaskSkillLevels): number =>
  Math.max(skillLevel(levels, 'automation'), skillLevel(levels, 'agents'), skillLevel(levels, 'mcp'))

function formatHours(hours: number): string {
  return `${String(round1(hours)).replace('.', ',')} ч`
}

// ---------- Генерация задач (ТЗ 3.1) ----------

/**
 * Генерирует задачи недели: для каждой активной работы 1–3 задачи,
 * количество — случайно и независимо для каждой работы. Детерминизм — от переданного rng.
 */
export function generateWeekTasks(rng: Rng, contracts: readonly TaskContractInput[], week: number): Task[] {
  const tasks: Task[] = []
  for (const contract of contracts) {
    const count = rng.intRange(1, TASKS_PER_CONTRACT_MAX)
    const usedTitles = new Set<string>()
    for (let index = 0; index < count; index += 1) {
      tasks.push(generateTask(rng, contract, week, index, usedTitles))
    }
  }
  return tasks
}

function generateTask(
  rng: Rng,
  contract: TaskContractInput,
  week: number,
  index: number,
  usedTitles: Set<string>,
): Task {
  const complexity = rng.intRange(1, 5) as TaskComplexity
  const baseHours = BASE_HOURS_BY_COMPLEXITY[complexity - 1] + rng.intRange(0, 1)

  const primarySkill = rng.pick(WORK_SKILLS)
  const primaryLevel = rng.intRange(Math.ceil(complexity / 2), complexity)
  const requiredSkills: Partial<Record<SkillId, number>> = { [primarySkill]: primaryLevel }
  if (rng.chance(SECONDARY_WORK_SKILL_CHANCE)) {
    const others = WORK_SKILLS.filter((skill) => skill !== primarySkill)
    requiredSkills[rng.pick(others)] = Math.max(1, primaryLevel - 1)
  }
  // Для ai_native-работ ИИ-навык у каждой задачи, для остальных — у части (ТЗ 3.1, 6.4).
  const wantsAiSkill = rng.chance(contract.category === 'ai_native' ? 1 : AI_SKILL_CHANCE)
  if (wantsAiSkill) {
    requiredSkills[rng.pick(AI_SKILLS)] = Math.max(1, primaryLevel - 1)
  }

  const importance = rollImportance(rng)
  const deadlineWeek = rng.chance(0.7) ? week : week + 1

  const unusedIdeas = TASK_IDEAS.filter((idea) => !usedTitles.has(idea.title))
  const idea = rng.pick(unusedIdeas.length > 0 ? unusedIdeas : TASK_IDEAS)
  usedTitles.add(idea.title)

  return {
    id: `t-${contract.id}-w${week}-${index + 1}`,
    contractId: contract.id,
    companyName: contract.companyName,
    title: idea.title,
    description: idea.description,
    category: contract.category,
    complexity,
    requiredSkills,
    baseHours,
    deadlineWeek,
    importance,
    failurePenalty: FAILURE_PENALTY_BY_IMPORTANCE[importance],
    status: 'new',
  }
}

function rollImportance(rng: Rng): TaskImportance {
  const roll = rng.next()
  let threshold = 0
  for (const [importance, weight] of IMPORTANCE_WEIGHTS) {
    threshold += weight
    if (roll < threshold) return importance
  }
  return 'critical'
}

// ---------- Навыки (ТЗ 6.1–6.3) ----------

/**
 * Проверка самостоятельного выполнения (Meat Proxy 0): не хватает навыков —
 * задачу выполнить нельзя (ТЗ 6.1). Уровни передаются готовыми 0–5.
 */
export function canExecuteAlone(task: Task, skillLevels: TaskSkillLevels = {}): SkillCheckResult {
  const missing = (Object.entries(task.requiredSkills) as Array<[SkillId, number]>)
    .filter(([skillId, required]) => skillLevel(skillLevels, skillId) < (required ?? 0))
    .map(([skillId, required]) => ({ skillId, required: required ?? 0, current: skillLevel(skillLevels, skillId) }))
  return { ok: missing.length === 0, missing }
}

// ---------- Время (ТЗ 5.2, 5.8) ----------

export interface TaskHoursBreakdown {
  baseHours: number
  /** MeatProxyTimeMultiplier из ТЗ 5.2. */
  timeMultiplier: number
  difficultyFactor: number
  skillFactor: number
  /** BaseTaskHours × multiplier × difficultyFactor × skillFactor — ровно таблица ТЗ при нейтральных факторах. */
  coreHours: number
  reviewHours: number
  reworkHours: number
  /** Итоговые ActualTaskHours, округлённые до 0.1 ч. */
  totalHours: number
}

export function estimateTaskHours(task: Task, mp: TaskMeatProxy, ctx: TaskExecutionCtx = {}): TaskHoursBreakdown {
  const skillLevels = ctx.skillLevels ?? {}
  const timeMultiplier = MEAT_PROXY_TIME_MULTIPLIER[mp]
  const difficultyFactor = DIFFICULTY_HOURS_FACTOR[task.complexity - 1]
  const skillFactor = computeSkillFactor(task, skillLevels)
  const coreHours = task.baseHours * timeMultiplier * difficultyFactor * skillFactor

  const evaluationLevel = skillLevel(skillLevels, 'evaluation')
  const reviewDiscount = clamp(1 - 0.1 * evaluationLevel, 0.5, 1)
  const reviewHours = REVIEW_HOURS_BY_MP[mp] * reviewDiscount

  const reworkDiscount = clamp(1 - 0.1 * checkSkillLevel(skillLevels), 0.5, 1)
  const reworkHours = REWORK_HOURS_BY_MP[mp] * reworkDiscount

  return {
    baseHours: task.baseHours,
    timeMultiplier,
    difficultyFactor,
    skillFactor,
    coreHours,
    reviewHours,
    reworkHours,
    totalHours: round1(coreHours + reviewHours + reworkHours),
  }
}

/** Превышение требуемых уровней навыков ускоряет работу; недостаток не компенсируется временем (ТЗ 5.2). */
function computeSkillFactor(task: Task, skillLevels: TaskSkillLevels): number {
  const entries = Object.entries(task.requiredSkills) as Array<[SkillId, number]>
  if (entries.length === 0) return 1
  let excess = 0
  for (const [skillId, required] of entries) {
    excess += Math.max(0, skillLevel(skillLevels, skillId) - (required ?? 0))
  }
  return clamp(1 - 0.06 * (excess / entries.length), 0.7, 1)
}

// ---------- Токены (ТЗ 7.2, 7.4) ----------

/**
 * Расход токенов на задачу: базовая таблица ТЗ 7.2 для задачи с базой 10 ч,
 * масштабируется объёмом задачи (baseHours/10) и качеством модели.
 * rechecks — повторные генерации/проверки, каждая добавляет долю базового расхода (ТЗ 7.4).
 */
export function taskTokenCost(
  task: Task,
  mp: TaskMeatProxy,
  modelQualityFactor = 1,
  rechecks = 0,
): number {
  const base = MEAT_PROXY_TOKEN_COST[mp]
  if (base === 0) return 0
  const volumeScale = task.baseHours / TOKEN_REFERENCE_BASE_HOURS
  const recheckCost = base * TOKEN_RECHECK_FRACTION * rechecks
  return Math.round((base * volumeScale + recheckCost) * modelQualityFactor)
}

// ---------- Предпросмотр (ТЗ 13.2–13.3) ----------

export function buildTaskPreview(task: Task, mp: TaskMeatProxy, ctx: TaskExecutionCtx = {}): TaskPreview {
  const skillLevels = ctx.skillLevels ?? {}
  const aiPolicy = ctx.aiPolicy ?? 'conditional'
  const breakdown = estimateTaskHours(task, mp, ctx)
  const tokens = taskTokenCost(task, mp, ctx.modelQualityFactor ?? 1)

  // Честность (ТЗ 13.3): при MP ≥ 1 фактический rework случаен → показываем диапазон, а не гарантию.
  const exactHours = mp === 0 ? breakdown.totalHours : null
  const hoursRange =
    mp === 0
      ? null
      : ([
          round1(breakdown.coreHours + breakdown.reviewHours + breakdown.reworkHours * 0.5),
          round1(breakdown.coreHours + breakdown.reviewHours + breakdown.reworkHours * 1.5),
        ] as [number, number])
  const hoursLabel =
    mp === 0
      ? formatHours(breakdown.totalHours)
      : `${String(hoursRange?.[0]).replace('.', ',')}–${String(hoursRange?.[1]).replace('.', ',')} ч`

  const warnings: string[] = []
  if (mp >= 2) warnings.push('Проверка результата обязательна.')
  if (mp >= 4) warnings.push('Возможен Workslop.')
  if (aiPolicy === 'strict' && mp >= 3) warnings.push('В AI Strict компании повышается риск увольнения.')
  if (aiPolicy === 'conditional' && mp >= 2) {
    warnings.push('AI Conditional: автоматизация разрешена только с проверкой результата.')
  }

  const soloCheck = canExecuteAlone(task, skillLevels)
  // Предупреждение о нехватке навыков — только для MP 0: при MP ≥ 1 ИИ компенсирует навыки (ТЗ 6).
  if (!soloCheck.ok && mp === 0) {
    warnings.push('Навыков не хватает: задачу нельзя выполнить самостоятельно.')
  }
  if (mp >= 3 && checkSkillLevel(skillLevels) < 2) {
    warnings.push('Слабые навыки проверки ИИ: высок риск пропустить ошибки и Workslop.')
  }

  return {
    exactHours,
    hoursRange,
    hoursLabel,
    tokens,
    aiErrorRisk: aiErrorRisk(mp, skillLevels),
    requiredSkills: (Object.entries(task.requiredSkills) as Array<[SkillId, number]>).map(([skillId, level]) => ({
      skillId,
      level: level ?? 0,
    })),
    warnings,
  }
}

function aiErrorRisk(mp: TaskMeatProxy, skillLevels: TaskSkillLevels): AiErrorRisk {
  const index = AI_ERROR_RISK_INDEX_BY_MP[mp]
  // Уверенные навыки проверки снижают видимый риск на ступень, но не до «нет».
  const effectiveIndex = mp > 0 && checkSkillLevel(skillLevels) >= 4 ? Math.max(1, index - 1) : index
  return AI_ERROR_RISK_ORDER[effectiveIndex]
}

// ---------- Исполнение (ТЗ 3.3, 4.3–4.4, 5.6, 7.4) ----------

/**
 * Разыгрывает выполнение задачи. Детерминизм — от переданного rng,
 * порядок обращения к rng фиксирован. При Meat Proxy 0 задача без нужных навыков
 * запрещена (ТЗ 6.1) — бросает ошибку; интеграция обязана предварительно вызвать canExecuteAlone.
 */
export function resolveTaskExecution(
  rng: Rng,
  task: Task,
  mp: TaskMeatProxy,
  ctx: TaskExecutionCtx = {},
): TaskExecutionResult {
  const skillLevels = ctx.skillLevels ?? {}
  if (mp === 0 && !canExecuteAlone(task, skillLevels).ok) {
    throw new Error('Meat Proxy 0: недостаточно навыков для самостоятельного выполнения (ТЗ 6.1)')
  }

  const aiPolicy = ctx.aiPolicy ?? 'conditional'
  const check = checkSkillLevel(skillLevels)

  // 1. Исход качества: ошибки и провалы растут с Meat Proxy, навыки проверки снижают.
  const weights = OUTCOME_WEIGHTS_BY_MP[mp]
  const stress = ctx.stress ?? 0
  const done = weights.done + 0.06 * check
  const errors = Math.max(0, weights.errors - 0.042 * check) + 0.001 * stress
  const fail = Math.max(0, weights.fail - 0.018 * check - (mp > 0 ? 0.02 * aiSupportLevel(skillLevels) : 0)) + 0.0015 * stress
  const total = done + errors + fail
  const outcomeRoll = rng.next()
  let status: TaskExecutionResult['status'] =
    outcomeRoll < done / total ? 'done' : outcomeRoll < (done + errors) / total ? 'done_with_errors' : 'failed'
  // MP 0: задача сделана своими руками — провал и «с ошибками» невозможны.
  if (mp === 0) status = 'done'

  // 2. Workslop: скрытый дефект под формально выполненной задачей (ТЗ 4.3).
  const workslopChance = mp === 0 ? 0 : WORKSLOP_CHANCE_BY_MP[mp] * clamp(1 - 0.12 * check, 0.4, 1)
  const workslopRolled = rng.chance(workslopChance)
  const workslop = status === 'done' && workslopRolled

  // 3. Дисциплинарные последствия при нарушении AI Policy (ТЗ 4.4): strict + высокий MP → провал.
  const policyFailChance = POLICY_FAIL_CHANCE[aiPolicy][mp]
  const policyFailed = status !== 'failed' && rng.chance(policyFailChance)
  if (policyFailed) {
    status = 'failed'
  }

  // 4. Повторные генерации/проверки добавляют расход токенов (ТЗ 7.4).
  const recheckChance = mp === 0 ? 0 : clamp(0.05 + 0.06 * mp - 0.03 * check, 0, 0.5)
  const rechecks = rng.chance(recheckChance) ? 1 : 0

  // 5. Фактическое время: фактический rework случаен вокруг ожидаемого (ТЗ 5.8).
  const breakdown = estimateTaskHours(task, mp, ctx)
  const reworkSample = breakdown.reworkHours * rng.float(0.5, 1.5)
  const actualHours = round1(breakdown.coreHours + breakdown.reviewHours + reworkSample)
  const tokensSpent = taskTokenCost(task, mp, ctx.modelQualityFactor ?? 1, rechecks)

  return {
    status,
    actualHours,
    tokensSpent,
    workslop: policyFailed ? false : workslop,
  }
}

// ---------- Досрочное завершение (ТЗ 5.4–5.5, сценарии 10–11) ----------

/**
 * Итог недели по работе: завершена, только если все обязательные задачи выполнены
 * (статусы done / done_with_errors). Экономия считается только при полном выполнении.
 */
export function jobCompletionSummary(tasks: readonly Task[], standardLoadHours: number): JobCompletionSummary {
  const spentHours = round1(tasks.reduce((sum, task) => sum + (task.actualHours ?? 0), 0))
  const allMandatoryDone =
    tasks.length > 0 && tasks.every((task) => task.status === 'done' || task.status === 'done_with_errors')
  const savedHours = allMandatoryDone ? Math.max(0, round1(standardLoadHours - spentHours)) : 0
  return { allMandatoryDone, spentHours, savedHours }
}

// ---------- Последствия невыполнения (ТЗ 3.5) ----------

/** Последствия просроченной задачи: важности различаются, категория работы масштабирует. */
export function overdueConsequences(task: Task): OverdueConsequences {
  const base = OVERDUE_BY_IMPORTANCE[task.importance]
  const scale = OVERDUE_CATEGORY_SCALE[task.category]
  return {
    managerDelta: round1(base.managerDelta * scale),
    productivityDelta: round1(base.productivityDelta * scale),
    firingRiskPoints: round1(base.firingRiskPoints * scale),
    carryOver: base.carryOver,
  }
}

/**
 * DERIVED_FROM_TZ_SPEC: вероятность провала задачи для предупреждений перед действием (ТЗ 13.2).
 * Аддитивный экспорт: повторяет математику resolveTaskExecution без rng,
 * включая дисциплинарный провал по AI Policy (ТЗ 4.4).
 */
export function taskFailChance(task: Task, mp: TaskMeatProxy, ctx: TaskExecutionCtx = {}): number {
  // MP 0: самостоятельная работа не проваливается — предупреждать не о чем.
  if (mp === 0) return 0
  const skillLevels = ctx.skillLevels ?? {}
  const aiPolicy = ctx.aiPolicy ?? 'conditional'
  const check = checkSkillLevel(skillLevels)
  const weights = OUTCOME_WEIGHTS_BY_MP[mp]
  const stress = ctx.stress ?? 0
  const done = weights.done + 0.06 * check
  const errors = Math.max(0, weights.errors - 0.042 * check) + 0.001 * stress
  const fail =
    Math.max(0, weights.fail - 0.018 * check - (mp > 0 ? 0.02 * aiSupportLevel(skillLevels) : 0)) + 0.0015 * stress
  const total = done + errors + fail
  const raw = fail / total
  const policyFailChance = POLICY_FAIL_CHANCE[aiPolicy][mp]
  // Провал по политике срабатывает и на результате «с ошибками», поэтому суммарный шанс = P(fail) + P(не fail) × P(policy).
  return Math.min(1, raw + (1 - raw) * policyFailChance)
}
