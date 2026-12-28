import { EVENT_DEFS } from '../content/events'
import {
  BANKRUPTCY_BROKE_WEEKS,
  BANKRUPTCY_DEBT_CENTS,
  DEFAULT_SLEEP_HOURS,
  INTERVIEW_AI_STAGE_KINDS,
  INTERVIEW_INTERRUPTION_CHANCE,
  INTERVIEW_STAGE_DEFS,
  INTERVIEW_STAGE_LABELS,
  INTERVIEW_STAGE_PIPELINE,
  INTERVIEW_STAGE_TOP_EXTENSIONS,
  INTERVIEW_TOKEN_REFERENCE_HOURS,
  INTERVIEW_TOP_SALARY_CENTS,
  MAX_CONTRACTS,
  MIN_LIFE_HOURS,
  MODELS,
  OPERATION_TTL_WEEKS,
  PERFORMANCE_MAX,
  PERFORMANCE_MIN,
  PROBATION_WEEKS,
  SAAS_MVP_HOURS,
  SCHEMA_VERSION,
  START_AI_SKILL,
  START_CASH_CENTS,
  START_ENERGY,
  START_FATIGUE,
  START_STRENGTH,
  START_STRESS,
  START_WORK_SKILL,
  WEEK_HOURS,
} from './config'
import { AI_SKILLS, ALL_SKILLS } from './types'
import {
  aiUsageFactor,
  applyVitalFloor,
  automationEfficiency,
  companyHealthMultiplier,
  contextSwitchHours,
  contractMultiplier,
  coreHours,
  errorRate,
  fireChance,
  performanceMultiplier,
  skillBonus,
  skillFit,
  workQuality,
} from './derived'
import { applyEventEffects, describeEventEffects, rollInbox } from './EventEngine'
import { computeJobRisk, NEUTRAL_RISK_INPUT } from './RiskEngine'
import type { RiskInput } from './RiskEngine'
import {
  buildTaskPreview,
  canExecuteAlone,
  estimateTaskHours,
  generateWeekTasks,
  jobCompletionSummary,
  MEAT_PROXY_TOKEN_COST,
  overdueConsequences,
  resolveTaskExecution,
  taskFailChance,
  taskTokenCost,
} from './TaskEngine'
import type { Task, TaskExecutionCtx, TaskExecutionResult, TaskPreview, TaskSkillLevels, TaskStatus } from './TaskTypes'
import { checkActionPreconditions } from './PrecheckEngine'
import type { PrecheckResult } from './PrecheckEngine'
import { shouldWarnBeforeAction } from './HintsEngine'
import { debtInterestCents, isVictory, netWorthCents, pay, weeklyExpenses } from './FinanceEngine'
import { netPayoutCents } from './EconomyEngine'
import { evolveModels, effectiveModelQuality, effectiveVibeTokenCost, grantWeeklyTokens, mcpEfficiency, mcpRisk, reelsFor, rollVibeOutcome, tokenShortageMessage, vibeWeights } from './AIEngine'
import { createCompanyPool, generateMarket, traitById } from './JobMarketEngine'
import { resolveInterview } from './InterviewEngine'
import { findConflicts, missedMeetingIds, scheduleMeetings } from './MeetingConflictEngine'
import { clamp, formatDollars, roundCents } from './money'
import { createRng, hashSeed } from './rng'
import { advanceProduct, createSaas, mvpPriceCents, nextSaasName } from './SaaSEngine'
import { trainHours } from './SkillEngine'
import type {
  ApplicationStatus,
  CommittedInterviewHour,
  CommittedTaskHour,
  Contract,
  EventCategory,
  GameState,
  InboxEvent,
  InterviewStage,
  InterviewStageKind,
  InterviewStrategy,
  MeatProxyLevel,
  PendingVibe,
  SaasProduct,
  SkillId,
  Skills,
  Vacancy,
  VibeTarget,
  WeekError,
  WeekPlan,
  WeekReport,
  WeeklyTaskOutcomeCounters,
} from './types'
import { coordinationHours, reviewHours, reworkHours, sumActualHours } from './WorkloadEngine'
import { computeWeekBudget } from './TimeBudget'
import { SAAS_CONTRACT_ID, generateSaasMvpTasks, openSaasTasks } from './SaasTasksEngine'

const EMPTY_SKILLS = {
  programming: START_WORK_SKILL,
  analytics: START_WORK_SKILL,
  communication: START_WORK_SKILL,
  management: START_WORK_SKILL,
  domain: START_WORK_SKILL,
  prompting: START_AI_SKILL,
  evaluation: START_AI_SKILL,
  automation: START_AI_SKILL,
  agents: START_AI_SKILL,
  integrations: START_AI_SKILL,
  mcp: START_AI_SKILL,
  orchestration: START_AI_SKILL,
}

export function defaultPlan(): WeekPlan {
  return {
    sleepHours: DEFAULT_SLEEP_HOURS,
    restHours: 14,
    lifeHours: MIN_LIFE_HOURS,
    training: {},
    saasHours: {},
    aiUsage: {},
    reviewFocus: {},
    cheating: {},
  }
}

export function createInitialState(seed: number): GameState {
  const rng = createRng(seed)
  const companies = createCompanyPool(rng)
  const week = 1
  const draft: GameState = {
    schemaVersion: SCHEMA_VERSION,
    seed,
    rngState: rng.state,
    week,
    closedWeekId: 0,
    cashCents: START_CASH_CENTS,
    debtsCents: 0,
    liabilitiesCents: 0,
    liquidAssetsCents: 0,
    strength: START_STRENGTH,
    stress: START_STRESS,
    energy: START_ENERGY,
    fatigue: START_FATIGUE,
    skills: { ...EMPTY_SKILLS },
    reputation: { professional: 10, employerTrust: 8, aiCommunity: 5, publicFame: 2, saas: 0 },
    laptop: 'old',
    car: 'old',
    modelId: 'gpt-oy-lite',
    ownedModelIds: ['gpt-oy-lite'],
    modelBonus: {},
    tokenBalance: 0,
    meatProxy: 0,
    mcpAccess: 'read',
    companies,
    market: [],
    applications: [],
    offers: [],
    contracts: [],
    saas: [],
    weekPlan: defaultPlan(),
    inbox: [],
    eventCooldowns: {},
    flags: {},
    hidden: {},
    recentNotificationIds: [],
    notifications: [],
    log: [],
    pendingVibe: null,
    vibeUsedKeys: [],
    weekVibes: {},
    weekHourPenalty: 0,
    firedCount: 0,
    burnoutCount: 0,
    totalTaxPaidCents: 0,
    brokeStreak: 0,
    nextModelEvolutionWeek: 8 + (seed % 5),
    outcome: null,
    characterSummary: '',
    lastReport: null,
    processedOperationIds: [],
    committedInterviewHours: [],
    weekTasks: [],
    saasTasks: [],
    committedTaskHours: [],
    weeklyTaskOutcomes: {},
    processedEventIds: [],
    weekAppliedEvents: [],
  }
  const withTokens = grantWeeklyTokens(draft)
  const marketRng = createRng(rng.state)
  withTokens.market = generateMarket(marketRng, week, companies)
  withTokens.rngState = marketRng.state
  withTokens.inbox = [
    {
      instanceId: `intro-${seed}`,
      eventId: 'BASE_01',
      weekQueued: 1,
      choiceId: null,
    },
  ]
  return withTokens
}

function targetKey(target: VibeTarget): string {
  return target.kind === 'contract' ? `contract:${target.contractId}` : `saas:${target.saasId}`
}

export function beginVibe(state: GameState, target: VibeTarget): GameState {
  if (state.outcome) return state
  const key = targetKey(target)
  const used = `${state.week}:${key}`
  if (state.pendingVibe && !state.pendingVibe.applied && state.pendingVibe.targetKey === key) return state
  if (state.vibeUsedKeys.includes(used)) return state
  // Дефолтный meatProxy 0 не должен делать вайб бесплатным — минимум тарифицируем как уровень 1.
  const cost = effectiveVibeTokenCost(state.meatProxy)
  if (state.tokenBalance < cost) {
    // ТЗ 7.3: блокировка с требуемым количеством, остатком и советами.
    return pushNote(state, `tokens-${state.week}`, tokenShortageMessage('вайбкодинга', cost, state.tokenBalance))
  }
  const rng = createRng(state.rngState)
  const aiSkill = AI_SKILLS.reduce((sum, id) => sum + state.skills[id], 0) / AI_SKILLS.length
  const outcome = rollVibeOutcome(rng, vibeWeights(state.meatProxy, aiSkill, state.stress))
  const pending: PendingVibe = {
    id: `vibe-${state.week}-${key}-${rng.int(1_000_000)}`,
    weekId: state.week,
    targetKey: key,
    target,
    outcome,
    reels: reelsFor(outcome),
    tokensSpent: cost,
    applied: false,
  }
  return {
    ...state,
    rngState: rng.state,
    tokenBalance: state.tokenBalance - cost,
    pendingVibe: pending,
    vibeUsedKeys: [...state.vibeUsedKeys, used],
  }
}

export function applyVibeRewards(state: GameState): GameState {
  const pending = state.pendingVibe
  if (!pending || pending.applied) return state
  let next: GameState = {
    ...state,
    skills: { ...state.skills },
    reputation: { ...state.reputation },
    weekVibes: { ...state.weekVibes, [pending.targetKey]: pending.outcome },
    pendingVibe: { ...pending, applied: true },
  }
  if (pending.outcome === 'critical_success') {
    next.stress = clamp(next.stress - 4, 0, 100)
    next.reputation.aiCommunity = clamp(next.reputation.aiCommunity + 2, 0, 100)
  } else if (pending.outcome === 'good') {
    next.stress = clamp(next.stress - 1, 0, 100)
  } else if (pending.outcome === 'partial') {
    next.fatigue = clamp(next.fatigue + 2, 0, 120)
  } else if (pending.outcome === 'with_errors') {
    next.stress = clamp(next.stress + 4, 0, 100)
  } else if (pending.outcome === 'workslop') {
    next.stress = clamp(next.stress + 6, 0, 100)
    next.reputation.professional = clamp(next.reputation.professional - 2, 0, 100)
  } else {
    next.stress = clamp(next.stress + 10, 0, 100)
    next.fatigue = clamp(next.fatigue + 8, 0, 120)
  }
  return pushNote(next, pending.id, vibeText(pending.outcome))
}

function vibeText(outcome: PendingVibe['outcome']): string {
  switch (outcome) {
    case 'critical_success':
      return 'НАВАЙБКОДИТЬ: критический успех. Даже менеджер моргнул одобрительно.'
    case 'good':
      return 'НАВАЙБКОДИТЬ: годный результат. Проверить всё равно надо.'
    case 'partial':
      return 'НАВАЙБКОДИТЬ: почти. Ещё один проход глазами, и можно сдавать.'
    case 'with_errors':
      return 'НАВАЙБКОДИТЬ: код есть, ошибки тоже. Это уже ваша смена.'
    case 'workslop':
      return 'НАВАЙБКОДИТЬ: Workslop. Красиво, пусто, отвечать за это вам.'
    case 'total_fail':
      return 'НАВАЙБКОДИТЬ: полный провал. Токены сгорели, дедлайн смотрит в ответ.'
  }
}

/**
 * ТЗ 9.4: событие применяется ровно один раз по instanceId — повторный вызов no-op.
 * Закрытие модалки без выбора ничего не применяет: событие остаётся во входящих.
 */
export function resolveInboxEvent(state: GameState, instanceId: string, choiceId: string): GameState {
  if (state.outcome) return state
  const item = state.inbox.find((entry) => entry.instanceId === instanceId)
  if (!item) return state
  if (state.processedEventIds.includes(instanceId)) return state
  const def = EVENT_DEFS.find((event) => event.id === item.eventId)
  if (!def) {
    return {
      ...state,
      inbox: state.inbox.filter((entry) => entry.instanceId !== instanceId),
      processedEventIds: [...state.processedEventIds, instanceId],
    }
  }
  const next = applyEventEffects(state, def, choiceId)
  return {
    ...next,
    inbox: next.inbox.filter((entry) => entry.instanceId !== instanceId),
    processedEventIds: [...next.processedEventIds, instanceId],
    weekAppliedEvents: [...next.weekAppliedEvents, { id: def.id, title: def.title, choiceId }],
  }
}

export function applyToVacancy(state: GameState, vacancyId: string): GameState {
  if (state.outcome) return state
  if (state.applications.some((item) => item.vacancy.id === vacancyId)) return state
  const vacancy = state.market.find((item) => item.id === vacancyId)
  if (!vacancy) return state
  return {
    ...pushNote(state, `apply-${vacancyId}`, `Отклик ушёл в ${vacancy.companyName}.`),
    stress: clamp(state.stress + 1, 0, 100),
    applications: [
      ...state.applications,
      { id: `app-${vacancyId}`, vacancy, strategy: null, status: 'applied', stages: stagesForVacancy(vacancy), currentStageIndex: 0 },
    ],
  }
}

export function setInterviewStrategy(state: GameState, applicationId: string, strategy: InterviewStrategy): GameState {
  return {
    ...state,
    applications: state.applications.map((item) =>
      item.id === applicationId && item.status === 'applied' ? { ...item, strategy } : item,
    ),
  }
}

/**
 * DERIVED_FROM_TZ_SPEC: число этапов по весу компании (раздел 8.2 ТЗ):
 * joke → 1–2, regular → 2–4, ai_native / высокая зарплата → 4–7.
 * Воронка детерминирована по id вакансии: одна вакансия — один набор этапов.
 */
export function stagesForVacancy(vacancy: Vacancy): InterviewStage[] {
  const isTop = vacancy.category === 'ai_native' || vacancy.salaryCents >= INTERVIEW_TOP_SALARY_CENTS
  const [min, max] = vacancy.category === 'joke' ? [1, 2] : isTop ? [4, 7] : [2, 4]
  const rng = createRng(hashSeed(vacancySeed(vacancy.id), 0x1ace))
  const count = rng.intRange(min, max)
  const kinds: InterviewStageKind[] = []
  for (let index = 0; index < count; index += 1) {
    if (index < INTERVIEW_STAGE_PIPELINE.length) {
      kinds.push(INTERVIEW_STAGE_PIPELINE[index])
    } else {
      kinds.push(INTERVIEW_STAGE_TOP_EXTENSIONS[(index - INTERVIEW_STAGE_PIPELINE.length) % INTERVIEW_STAGE_TOP_EXTENSIONS.length])
    }
  }
  return kinds.map((kind) => {
    const def = INTERVIEW_STAGE_DEFS.find((item) => item.kind === kind)
    return { kind, hours: def?.hours ?? 2, status: 'pending' as const }
  })
}

function vacancySeed(id: string): number {
  let hash = 2166136261
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index)
    hash = Math.imul(hash, 16777619) >>> 0
  }
  return hash >>> 0
}

/** Раздел 17.4 ТЗ: готовый хелпер идемпотентности для этапов 2–4. */
export function markOperationDone(state: GameState, id: string): GameState {
  if (state.processedOperationIds.includes(id)) return state
  return { ...state, processedOperationIds: [...state.processedOperationIds, id] }
}

export function isOperationDone(state: GameState, id: string): boolean {
  return state.processedOperationIds.includes(id)
}

/**
 * ТЗ 10.3: вход RiskEngine по одному контракту. Счётчики — недельные исходы задач
 * (state.weeklyTaskOutcomes, живые значения, те же данные попадают в отчёт недели).
 * Пропущенные встречи, конфликты и нарушения политики движок ещё не копит — нейтральные
 * значения из NEUTRAL_RISK_INPUT (этапы 5–6).
 */
export function jobRiskInput(state: GameState, contract: Contract): RiskInput {
  const counters = state.weeklyTaskOutcomes[contract.id] ?? emptyTaskOutcomes(state, contract.id)
  return {
    ...NEUTRAL_RISK_INPUT,
    contractId: contract.id,
    overdueTasks: counters.overdueTasks,
    failedTasks: counters.failedTasks,
    doneWithErrors: counters.doneWithErrors,
    workslopCases: counters.workslopCases,
    managerRelation: contract.managerRelation,
    companyHealth: clamp(Math.round(contract.financialHealth * 100), 0, 100),
    productivityRatio: counters.standardHours > 0 ? counters.spentHours / counters.standardHours : 1,
    aiPolicy: contract.aiPolicy,
    aiUsageLevel: state.meatProxy,
  }
}

/** ТЗ 10.4: риск 100 — работа теряется. Переиспользует механику увольнения 3.5. */
export function applyMaxRiskDismissals(state: GameState): { state: GameState; fired: string[] } {
  const fired: string[] = []
  let next = state
  for (const contract of state.contracts) {
    if (contract.terminated) continue
    const risk = computeJobRisk(jobRiskInput(next, contract))
    if (risk.riskPercent < 100) continue
    next = {
      ...next,
      contracts: next.contracts.map((item) => (item.id === contract.id ? { ...item, terminated: true } : item)),
      firedCount: next.firedCount + 1,
    }
    fired.push(contract.companyName)
    next = pushNote(
      next,
      `fired-risk-${contract.id}-${next.week}`,
      `${contract.companyName}: риск увольнения достиг 100% — контракт разорван.`,
    )
  }
  return { state: next, fired }
}

// ---------- Рабочие задачи (этап 2, ТЗ 3–7) ----------

const round1 = (value: number): number => Math.round(value * 10) / 10

/** ТЗ 6.1: уровни навыков для движка задач — floor(навык 0–100 / 20). */
export function taskSkillLevels(skills: Skills): TaskSkillLevels {
  const levels: TaskSkillLevels = {}
  for (const id of ALL_SKILLS) levels[id] = Math.floor(skills[id] / 20)
  return levels
}

/**
 * DERIVED_FROM_TZ_SPEC: множитель качества модели для taskTokenCost (ТЗ 7.2 «расход зависит от модели»).
 * Бесплатная модель — эталон с множителем 1, платные жгут пропорционально своему качеству.
 */
export function taskModelQualityFactor(state: Pick<GameState, 'modelId' | 'modelBonus'>): number {
  const free = MODELS.find((model) => model.free)
  const base = free?.quality ?? 1
  if (base <= 0) return 1
  return effectiveModelQuality(state) / base
}

/**
 * DERIVED_FROM_TZ_SPEC: расход токенов на этап собеседования с ИИ — та же таблица ТЗ 7.2, что у задач:
 * table[mp] × stageHours / 10 × качество модели. Meat Proxy 0 — всё делаешь сам, токенов нет;
 * этапы с живыми людьми (HR, руководитель, финальная встреча) бесплатны.
 */
export function interviewStageTokenCost(
  kind: InterviewStageKind,
  meatProxy: MeatProxyLevel,
  stageHours: number,
  modelQualityFactor: number,
): number {
  if (!INTERVIEW_AI_STAGE_KINDS.includes(kind)) return 0
  const base = MEAT_PROXY_TOKEN_COST[meatProxy]
  if (base === 0) return 0
  return Math.round((base * stageHours) / INTERVIEW_TOKEN_REFERENCE_HOURS * modelQualityFactor)
}

/** Рабочие задачи живут в weekTasks, задачи MVP SaaS — в saasTasks (ТЗ B.3). */
function findTask(state: GameState, taskId: string): Task | undefined {
  return (
    state.weekTasks.find((item) => item.id === taskId) ??
    state.saasTasks.find((item) => item.id === taskId)
  )
}

/** Задача MVP SaaS имеет контрактный id 'saas' и не ссылается на контракт игрока. */
function isSaasTask(task: Task): boolean {
  return task.contractId === SAAS_CONTRACT_ID
}

function saasTaskOperationId(state: GameState, task: Task): string {
  return isSaasTask(task) ? `${state.week}:saas:${task.id}` : `${state.week}:task:${task.id}`
}

/** Вклад вайба недели в качество продукта; нет вайба — нейтральное среднее, как в advanceWeek. */
function saasVibeQuality(state: GameState, productId: string): number {
  const outcome = state.weekVibes[`saas:${productId}`]
  if (outcome === 'critical_success') return 1
  if (outcome === 'good') return 0.85
  if (outcome === 'partial') return 0.6
  return 0.3
}

function emptyTaskOutcomes(state: GameState, contractId: string): WeeklyTaskOutcomeCounters {  const contract = state.contracts.find((item) => item.id === contractId)
  return {
    overdueTasks: 0,
    failedTasks: 0,
    doneWithErrors: 0,
    workslopCases: 0,
    spentHours: 0,
    standardHours: contract?.contractHours ?? 0,
    completedEarly: false,
  }
}

function bumpTaskOutcomes(
  state: GameState,
  contractId: string,
  update: (counters: WeeklyTaskOutcomeCounters) => WeeklyTaskOutcomeCounters,
): Record<string, WeeklyTaskOutcomeCounters> {
  const current = state.weeklyTaskOutcomes[contractId] ?? emptyTaskOutcomes(state, contractId)
  return { ...state.weeklyTaskOutcomes, [contractId]: update(current) }
}

export interface TaskEvaluation {
  task: Task
  meatProxy: MeatProxyLevel
  /** Meat Proxy 0 — кнопка «СДЕЛАТЬ САМОМУ», иначе «НАВАЙБКОДИТЬ». */
  soloMode: boolean
  skillLevels: TaskSkillLevels
  /** Недостающие навыки при Meat Proxy 0 (ТЗ 6.1). */
  missingSkills: ReturnType<typeof canExecuteAlone>['missing']
  /**
   * DERIVED_FROM_TZ_SPEC: часы для precheck — MP0 даёт точную оценку,
   * MP≥1 берём верхнюю границу диапазона (честный пессимизм, ТЗ 13.3).
   */
  hoursRequired: number
  tokensRequired: number
  preview: TaskPreview
  precheck: PrecheckResult
  warnings: string[]
  executable: boolean
}

/** Предпросмотр выполнения задачи для UI: блокеры, предупреждения, «Что произойдёт». */
export function evaluateTaskExecution(state: GameState, taskId: string): TaskEvaluation | null {
  if (state.outcome) return null
  const task = findTask(state, taskId)
  if (!task) return null
  const saas = isSaasTask(task)
  const contract = saas ? undefined : state.contracts.find((item) => item.id === task.contractId)
  const mp = state.meatProxy
  const skillLevels = taskSkillLevels(state.skills)
  // У SaaS нет корпоративной политики — продуктовая разработка считается AI-native.
  const aiPolicy = contract?.aiPolicy ?? (saas ? 'native' : undefined)
  const ctx: TaskExecutionCtx = {
    skillLevels,
    modelQualityFactor: taskModelQualityFactor(state),
    stress: state.stress,
    aiPolicy,
  }
  const preview = buildTaskPreview(task, mp, ctx)
  const hoursRequired = preview.exactHours ?? preview.hoursRange?.[1] ?? estimateTaskHours(task, mp, ctx).totalHours
  const tokensRequired = preview.tokens
  const solo = canExecuteAlone(task, skillLevels)
  const budget = computeWeekBudget(state)

  const extra: Array<{ code: string; message: string; fixHint?: string }> = []
  if (!saas && (!contract || contract.terminated)) {
    extra.push({ code: 'no-contract', message: 'Работа закрыта: контракт недоступен.' })
  }
  if (task.status === 'done' || task.status === 'done_with_errors') {
    extra.push({ code: 'already-done', message: 'Задача уже выполнена.' })
  } else if (task.status === 'failed') {
    extra.push({ code: 'already-failed', message: 'Задача провалена: исход не пересыграть.' })
  }
  const operationId = saasTaskOperationId(state, task)
  if (isOperationDone(state, operationId)) {
    extra.push({ code: 'already-executed', message: 'Задача уже выполнена на этой неделе.' })
  }
  const precheck = checkActionPreconditions({
    action: `задача «${task.title}»`,
    freeHours: budget.free,
    hoursRequired,
    tokensAvailable: state.tokenBalance,
    tokensRequired,
    // Навыки проверяются только при самостоятельной работе (ТЗ 6.1); политика — только при использовании ИИ.
    skillLevels: mp === 0 ? (skillLevels as Record<string, number>) : undefined,
    requiredSkills: mp === 0 ? (task.requiredSkills as Record<string, number>) : undefined,
    aiPolicy,
    meatProxyLevel: mp >= 1 ? mp : undefined,
    extraBlockers: extra,
  })

  const warnings = shouldWarnBeforeAction({
    action: 'Задача',
    tokensRequired: mp > 0 ? tokensRequired : undefined,
    tokensAvailable: state.tokenBalance,
    hoursRequired,
    freeHours: budget.free > 0 ? budget.free : undefined,
    failChancePercent: mp > 0 ? Math.round(taskFailChance(task, mp, ctx) * 100) : undefined,
    policyViolation: contract?.aiPolicy === 'strict' && mp >= 1 ? true : undefined,
  })

  return {
    task,
    meatProxy: mp,
    soloMode: mp === 0,
    skillLevels,
    missingSkills: solo.missing,
    hoursRequired,
    tokensRequired,
    preview,
    precheck,
    warnings,
    executable: precheck.ok,
  }
}

/** ТЗ 7.5: первая открытая задача недели, на которую не хватает токенов, — для предупреждения в топбаре. */
export function openTaskTokenShortage(state: GameState): { taskId: string; taskTitle: string; required: number; available: number } | null {
  if (state.outcome) return null
  for (const task of [...state.weekTasks, ...state.saasTasks]) {
    if (task.status !== 'new' && task.status !== 'in_progress' && task.status !== 'overdue') continue
    const evaluation = evaluateTaskExecution(state, task.id)
    if (!evaluation) continue
    const blocker = evaluation.precheck.blockers.find((item) => item.type === 'tokens')
    if (blocker && blocker.required !== undefined && blocker.current !== undefined) {
      return { taskId: task.id, taskTitle: task.title, required: blocker.required, available: blocker.current }
    }
  }
  return null
}

/** Раздел 17.4 ТЗ: выполнение задачи. Повторный клик с тем же operationId ничего не делает. */
export function runTaskExecution(state: GameState, taskId: string): GameState {
  if (state.outcome) return state
  const task = findTask(state, taskId)
  if (!task) return state
  const saas = isSaasTask(task)
  const operationId = saasTaskOperationId(state, task)
  if (isOperationDone(state, operationId)) return state
  const evaluation = evaluateTaskExecution(state, taskId)
  if (!evaluation) return state
  if (!evaluation.precheck.ok) {
    // ТЗ 7.3: блокер токенов получает отдельный формат «требуется N / осталось M» с советами.
    const tokensBlocker = evaluation.precheck.blockers.find((item) => item.type === 'tokens')
    const first = evaluation.precheck.blockers[0]
    const text =
      tokensBlocker && tokensBlocker.required !== undefined && tokensBlocker.current !== undefined
        ? tokenShortageMessage(`выполнения задачи «${task.title}»`, tokensBlocker.required, tokensBlocker.current)
        : first?.fixHint
          ? `${first.message} ${first.fixHint}`
          : (first?.message ?? 'Действие недоступно.')
    return pushNote(state, `task-blocked-${operationId}`, text)
  }
  const contract = saas ? undefined : state.contracts.find((item) => item.id === task.contractId)
  const rng = createRng(state.rngState)
  const result: TaskExecutionResult = resolveTaskExecution(rng, task, state.meatProxy, {
    skillLevels: evaluation.skillLevels,
    modelQualityFactor: taskModelQualityFactor(state),
    stress: state.stress,
    aiPolicy: contract?.aiPolicy ?? (saas ? 'native' : undefined),
  })
  const nextStatus: TaskStatus = result.status
  const committed: CommittedTaskHour = {
    operationId,
    taskId,
    taskTitle: task.title,
    contractId: task.contractId,
    week: state.week,
    hours: result.actualHours,
  }
  const updatedTask: Task = {
    ...task,
    status: nextStatus,
    actualHours: result.actualHours,
    tokensSpent: result.tokensSpent,
  }
  let next: GameState = {
    ...state,
    rngState: rng.state,
    // Блокировка по токенам сработала в precheck; здесь просто не уходим в минус.
    tokenBalance: Math.max(0, state.tokenBalance - result.tokensSpent),
    committedTaskHours: [...state.committedTaskHours, committed],
    weekTasks: saas ? state.weekTasks : state.weekTasks.map((item) => (item.id === taskId ? updatedTask : item)),
    saasTasks: saas ? state.saasTasks.map((item) => (item.id === taskId ? updatedTask : item)) : state.saasTasks,
    // Счётчики RiskEngine живут только по контрактным работам; у SaaS свой учёт прогресса.
    weeklyTaskOutcomes: saas
      ? state.weeklyTaskOutcomes
      : bumpTaskOutcomes(state, task.contractId, (counters) => ({
          ...counters,
          doneWithErrors: counters.doneWithErrors + (result.status === 'done_with_errors' ? 1 : 0),
          failedTasks: counters.failedTasks + (result.status === 'failed' ? 1 : 0),
          workslopCases: counters.workslopCases + (result.workslop ? 1 : 0),
          spentHours: round1(counters.spentHours + result.actualHours),
        })),
  }
  next = markOperationDone(next, operationId)
  // ТЗ 10.4: риск 100 из-за свежего исхода задачи увольняет сразу, не дожидаясь закрытия недели.
  next = applyMaxRiskDismissals(next).state
  const statusText =
    result.status === 'done' ? 'выполнена' : result.status === 'done_with_errors' ? 'выполнена с ошибками' : 'провалена'
  const workslopNote = result.workslop ? ' Workslop под формальной сдачей — отвечать за него вам.' : ''
  next = pushNote(
    next,
    `task-${operationId}`,
    `«${task.title}»: ${statusText}. Часы: ${result.actualHours}, токены: ${result.tokensSpent}.${workslopNote}`,
  )

  // Досрочное завершение работы (ТЗ 5.4–5.5): часы не начисляются, штрафа за недобор нет.
  if (!saas) {
    const contractTasks = next.weekTasks.filter((item) => item.contractId === task.contractId)
    const summary = jobCompletionSummary(contractTasks, contract?.contractHours ?? 0)
    if (summary.allMandatoryDone && !next.weeklyTaskOutcomes[task.contractId]?.completedEarly) {
      next = {
        ...next,
        weeklyTaskOutcomes: {
          ...next.weeklyTaskOutcomes,
          [task.contractId]: { ...next.weeklyTaskOutcomes[task.contractId]!, completedEarly: true },
        },
      }
      next = pushNote(
        next,
        `task-done-${task.contractId}-${state.week}`,
        `${task.companyName}: обязательные задачи недели закрыты. Нагрузка ${contract?.contractHours ?? 0} ч, потрачено ${summary.spentHours} ч, сэкономлено ${summary.savedHours} ч.`,
      )
    }
  } else {
    // Прогресс MVP (ТЗ B.3–B.4): часы и токены задач капают в продукт, последний таск запускает его.
    const product = next.saas.find((item) => item.name === task.companyName)
    if (product && !product.sold) {
      const productTasks = next.saasTasks.filter((item) => item.companyName === product.name)
      const allDone =
        productTasks.length > 0 &&
        productTasks.every((item) => item.status === 'done' || item.status === 'done_with_errors')
      const launchedNow = allDone && !product.launched
      next = {
        ...next,
        saas: next.saas.map((item) =>
          item.id === product.id
            ? advanceProduct(item, {
                hours: result.actualHours,
                tokens: result.tokensSpent,
                quality: clamp(0.35 + skillBonus(next.skills.programming) + saasVibeQuality(next, product.id) * 0.3, 0.2, 1),
                publicFame: next.reputation.publicFame,
                reviewFocus: clamp(next.skills.evaluation / 100, 0, 1),
                meatProxy: next.meatProxy,
                paidMvp: true,
                mvpTasksDone: allDone,
              })
            : item,
        ),
      }
      if (launchedNow) {
        next = pushNote(
          next,
          `saas-launch-${product.id}`,
          `${product.name}: все задачи MVP выполнены — продукт запущен. Дальше растим его часами в SaaS Studio.`,
        )
      }
    }
  }
  return next
}

/** Раздел 8 ТЗ: один этап собеседования. Повторный вызов с тем же operationId ничего не делает. */
export function runInterviewStage(state: GameState, applicationId: string): GameState {
  const application = state.applications.find((item) => item.id === applicationId)
  if (!application || (application.status !== 'applied' && application.status !== 'in_progress')) return state
  const stageIndex = application.currentStageIndex
  const stage = application.stages[stageIndex]
  if (!stage || stage.status !== 'pending') return state
  const operationId = `${state.week}:${applicationId}:${stageIndex}`
  if (isOperationDone(state, operationId)) return state

  const budget = computeWeekBudget(state)
  if (budget.free < stage.hours) {
    return pushNote(
      state,
      `stage-blocked-${operationId}`,
      `Не хватает ${stage.hours - budget.free} ч: «${INTERVIEW_STAGE_LABELS[stage.kind]}» требует ${stage.hours} ч, свободно ${budget.free} ч. Освободите календарь или перенесите этап на следующую неделю.`,
    )
  }

  // ТЗ 7.3: этап с ИИ при Meat Proxy ≥ 1 требует токены — нехватка блокирует этап без списания часов.
  const tokenCost = interviewStageTokenCost(stage.kind, state.meatProxy, stage.hours, taskModelQualityFactor(state))
  if (tokenCost > state.tokenBalance) {
    return pushNote(
      state,
      `stage-blocked-tokens-${operationId}`,
      tokenShortageMessage('прохождения этапа', tokenCost, state.tokenBalance),
    )
  }

  const strategy = application.strategy ?? 'honest'
  const rng = createRng(state.rngState)
  const resolution = resolveInterview(rng, state, application.vacancy, strategy, effectiveModelQuality(state))
  const passed = resolution.passed
  const allPassed = passed && stageIndex + 1 >= application.stages.length
  const status: ApplicationStatus = allPassed ? 'offered' : passed ? 'in_progress' : 'rejected'
  const committed: CommittedInterviewHour = { operationId, applicationId, stageIndex, week: state.week, hours: stage.hours }
  let next: GameState = {
    ...state,
    rngState: rng.state,
    committedInterviewHours: [...state.committedInterviewHours, committed],
    // Токены списываются той же операцией, что и часы: повторный вызов с тем же operationId — no-op.
    tokenBalance: state.tokenBalance - tokenCost,
    applications: state.applications.map((item) =>
      item.id === applicationId
        ? {
            ...item,
            strategy,
            status,
            resolution,
            stages: item.stages.map((stageItem, index) =>
              index === stageIndex ? { ...stageItem, status: passed ? ('passed' as const) : ('failed' as const) } : stageItem,
            ),
            currentStageIndex: passed ? Math.min(stageIndex + 1, item.stages.length) : stageIndex,
          }
        : item,
    ),
  }
  next = markOperationDone(next, operationId)
  if (resolution.detected) {
    next = {
      ...next,
      reputation: {
        ...next.reputation,
        employerTrust: clamp(next.reputation.employerTrust - 6, 0, 100),
      },
    }
  }
  if (allPassed) {
    next = {
      ...next,
      offers: [...next.offers, { id: `offer-${applicationId}`, vacancy: application.vacancy, week: state.week }],
    }
  }
  if (stageIndex + 1 >= application.stages.length && application.vacancy.jokeOutcome === 'scam') {
    // Скам вскрывается на финальном этапе, как раньше вскрывался на самом собеседовании.
    next = {
      ...next,
      weekHourPenalty: next.weekHourPenalty + 8,
      stress: clamp(next.stress + 4, 0, 100),
    }
  }
  return pushNote(next, `stage-${operationId}`, `${application.vacancy.companyName}: ${resolution.verdict}. ${resolution.line}`)
}

export function runInterview(state: GameState, applicationId: string): GameState {
  // Единый путь через этапы: старое «одно собеседование» проходит этапы подряд, пока хватает часов.
  let next = runInterviewStage(state, applicationId)
  while (next !== state) {
    state = next
    next = runInterviewStage(state, applicationId)
  }
  return next
}

export function acceptOffer(state: GameState, offerId: string): GameState {
  if (state.contracts.length >= MAX_CONTRACTS) {
    return pushNote(state, `cap-${offerId}`, 'Четыре контракта — потолок. Дальше календарь ест вас раньше зарплаты.')
  }
  const offer = state.offers.find((item) => item.id === offerId)
  if (!offer) return state
  if (offer.vacancy.jokeOutcome === 'scam') {
    return {
      ...pushNote(state, `scam-${offerId}`, 'Подпись поставлена. Оплаты не будет: это и был розыгрыш.'),
      offers: state.offers.filter((item) => item.id !== offerId),
      weekHourPenalty: state.weekHourPenalty + 8,
      stress: clamp(state.stress + 6, 0, 100),
    }
  }
  const trait = traitById(offer.vacancy.traitId)
  const contract: Contract = {
    id: `contract-${offerId}`,
    companyId: offer.vacancy.companyId,
    companyName: offer.vacancy.companyName,
    title: offer.vacancy.title,
    category: offer.vacancy.category,
    aiPolicy: offer.vacancy.aiPolicy,
    hourModel: offer.vacancy.hourModel,
    baseSalaryCents: offer.vacancy.salaryCents,
    openingSalaryCents: offer.vacancy.salaryCents,
    contractHours: Math.round(offer.vacancy.contractHours * trait.hourMult),
    meetingsPerWeek: offer.vacancy.meetingsPerWeek,
    meetingDurationHours: trait.id === 'camera' ? 1.5 : 1,
    earlyMeetings: trait.earlyMeetings,
    requirements: offer.vacancy.requirements,
    bureaucracy: trait.bureaucracyAdd,
    managerStrictness: trait.strictnessAdd,
    managerRelation: 55,
    fireRisk: 0.02 + offer.vacancy.absurdity / 2000,
    financialHealth: state.companies.find((company) => company.id === offer.vacancy.companyId)?.financialHealth ?? 0.6,
    weeksEmployed: 0,
    probationWeeks: PROBATION_WEEKS,
    jokeOutcome: offer.vacancy.jokeOutcome,
    traitId: trait.id,
    reviewMult: trait.reviewMult,
    weeklyFatigue: trait.weeklyFatigue,
    weeklyEnergy: trait.weeklyEnergy,
    coordinationExtra: trait.coordinationExtra,
    hourMult: trait.hourMult,
    contextNote: offer.vacancy.blurb,
    penaltyCents: 0,
    noShow: false,
    probationFailed: false,
    terminated: false,
    lastPerformance: 1,
  }
  return {
    ...pushNote(state, `hire-${offerId}`, `Контракт с ${contract.companyName} подписан. Контекст уже начинает путаться.`),
    offers: state.offers.filter((item) => item.id !== offerId),
    contracts: [...state.contracts, contract],
  }
}

export function declineOffer(state: GameState, offerId: string): GameState {
  return { ...state, offers: state.offers.filter((item) => item.id !== offerId) }
}

export function quitContract(state: GameState, contractId: string): GameState {
  return {
    ...state,
    contracts: state.contracts.filter((contract) => contract.id !== contractId),
  }
}

export function updatePlan(state: GameState, patch: Partial<WeekPlan>): GameState {
  return { ...state, weekPlan: { ...state.weekPlan, ...patch } }
}

export function setMeatProxy(state: GameState, level: MeatProxyLevel): GameState {
  const clamped = Math.min(5, Math.max(0, Math.round(level))) as MeatProxyLevel
  return { ...state, meatProxy: clamped }
}

export function setMcpAccess(state: GameState, level: GameState['mcpAccess']): GameState {
  return { ...state, mcpAccess: level }
}

export function subscribeModel(state: GameState, modelId: string): GameState {
  const model = MODELS.find((item) => item.id === modelId)
  if (!model) return state
  if (!model.free && state.cashCents < model.weeklyCostCents) {
    return pushNote(state, `model-${modelId}`, 'Подписка не включилась: на первую неделю не хватает наличных.')
  }
  return {
    ...state,
    modelId: model.id,
    ownedModelIds: state.ownedModelIds.includes(model.id) ? state.ownedModelIds : [...state.ownedModelIds, model.id],
  }
}

/** ТЗ 7.1: отказ от подписки — откат на бесплатную модель; недельная плата больше не входит в расходы. */
export function unsubscribeModel(state: GameState): GameState {
  const free = MODELS.find((model) => model.free)
  if (!free || state.modelId === free.id) return state
  return pushNote(
    { ...state, modelId: free.id },
    `unsub-${state.week}`,
    `Подписка отменена: откат на бесплатную модель ${free.name}. Пополнение — минимум, качество ниже.`,
  )
}

export function startSaas(state: GameState): GameState {
  const price = mvpPriceCents()
  if (state.saas.filter((item) => !item.sold).length >= 3) return state
  if (state.cashCents < price) return pushNote(state, 'saas-cash', `На MVP не хватает ${formatDollars(price - state.cashCents)}.`)
  const name = nextSaasName(
    state.saas.map((item) => item.name),
    state.saas.length + state.week,
  )
  const product = createSaas(name.name, name.slogan, state.week, state.saas.length)
  const tasks = generateSaasMvpTasks(product, SAAS_MVP_HOURS)
  return {
    ...pushNote(
      state,
      `saas-start-${product.id}`,
      `MVP «${product.name}» разбит на ${tasks.length} задач (${SAAS_MVP_HOURS} ч). Выполняй их на экране «Работа», вкладка SaaS.`,
    ),
    cashCents: state.cashCents - price,
    saas: [...state.saas, product],
    saasTasks: [...state.saasTasks, ...tasks],
  }
}

export function sellSaas(state: GameState, saasId: string): GameState {
  const product = state.saas.find((item) => item.id === saasId && !item.sold)
  if (!product || product.valuationCents <= 0) return state
  const haircut = 0.7 + 0.3 * (skillBonus(state.skills.communication) / 0.35)
  const proceeds = roundCents(product.valuationCents * haircut)
  return {
    ...pushNote(state, `sale-${saasId}`, `${product.name} продан. Бумажная оценка стала наличными со скидкой покупателя.`),
    cashCents: state.cashCents + proceeds,
    saas: state.saas.map((item) =>
      item.id === saasId ? { ...item, sold: true, realizableCents: 0, weeklyProfitCents: 0 } : item,
    ),
  }
}

function pushNote(state: GameState, id: string, text: string): GameState {
  if (state.recentNotificationIds.includes(id)) return state
  const recent = [id, ...state.recentNotificationIds].slice(0, 12)
  return {
    ...state,
    recentNotificationIds: recent,
    notifications: [{ id, text, week: state.week }, ...state.notifications].slice(0, 40),
  }
}

function characterize(state: GameState, victory: boolean): string {
  const saasValue = state.saas.reduce((sum, item) => sum + item.realizableCents, 0)
  if (!victory) {
    return 'Вася выгорел раньше, чем капитал. В резюме остались четыре работы, ноль сна и одна бесплатная модель.'
  }
  if (saasValue > state.cashCents) {
    return 'Вася дошёл до миллиона на оценке продуктов. Наличные скромнее, зато в биографии три SaaS и один техдолг, который он называет архитектурой.'
  }
  if (state.firedCount >= 3) {
    return 'Миллион собран в паузах между увольнениями. Вася умеет подписывать офферы быстрее, чем читать политики ИИ.'
  }
  if (state.meatProxy >= 4) {
    return 'Мясной прокси выкручен почти до упора. Вася в основном проверяет то, что навайбкодил кто-то без тела.'
  }
  if (state.stress >= 70) {
    return 'Капитал есть, глаз дёргается в такт стендапу. Вася победил, но календарь всё ещё побеждает его по утрам.'
  }
  return 'Вася Кнопкин собрал миллион спокойнее, чем обещал себе в первую неделю. Старый ноутбук это пережил не весь.'
}

export function advanceWeek(input: GameState): { state: GameState; report: WeekReport } {
  if (input.outcome || input.closedWeekId >= input.week) {
    return { state: input, report: input.lastReport as WeekReport }
  }
  // Раздел 1.3 ТЗ: переполненную неделю закрыть нельзя — состояние не меняется, ошибка машиночитаемая.
  const budget = computeWeekBudget(input)
  if (budget.total > WEEK_HOURS) {
    const weekError: WeekError = {
      overByHours: budget.total - WEEK_HOURS,
      sources: budget.sources.map(({ label, hours, screen }) => ({ label, hours, screen })),
    }
    const report: WeekReport = {
      weekId: input.week,
      events: [],
      meetings: [],
      conflicts: [],
      missedMeetingIds: [],
      sleep: input.weekPlan.sleepHours,
      life: Math.max(MIN_LIFE_HOURS, input.weekPlan.lifeHours),
      rest: input.weekPlan.restHours,
      training: Object.values(input.weekPlan.training).reduce((sum, hours) => sum + (hours ?? 0), 0),
      saasHours: Object.values(input.weekPlan.saasHours).reduce((sum, hours) => sum + (hours ?? 0), 0),
      available: WEEK_HOURS - budget.total,
      overflow: weekError.overByHours,
      byContract: {},
      taxCents: 0,
      expenses: weeklyExpenses(input),
      saas: input.saas.map((product) => ({
        id: product.id,
        name: product.name,
        mrrCents: product.mrrCents,
        profitCents: product.weeklyProfitCents,
        valuationCents: product.valuationCents,
      })),
      fired: [],
      netWorthCents: netWorthCents(input),
      victory: false,
      bankruptcy: false,
      notifications: [],
      weekError,
    }
    return { state: input, report }
  }
  let state: GameState = {
    ...input,
    skills: { ...input.skills },
    reputation: { ...input.reputation },
    flags: { ...input.flags },
    hidden: { ...input.hidden },
    contracts: input.contracts.map((contract) => ({ ...contract })),
    saas: input.saas.map((product) => ({ ...product })),
    notifications: [...input.notifications],
    companies: input.companies.map((company) => ({ ...company })),
  }
  const rng = createRng(state.rngState)

  // ТЗ 9.1: события недели применяются в модалке начала недели сразу после выбора игрока.
  // Непродуманные события остаются во входящих и переезжают в новую неделю без применения.

  // Просроченные задачи (ТЗ 3.5): последствия по работе, статус Просрочена (перенос) или Провалена.
  const overduePenalties = new Map<string, { managerDelta: number; productivityDelta: number; firingRiskPoints: number }>()
  for (const task of state.weekTasks) {
    if (task.deadlineWeek > state.week) continue
    if (task.status !== 'new' && task.status !== 'in_progress' && task.status !== 'overdue') continue
    const consequences = overdueConsequences(task)
    const carryStatus: TaskStatus = consequences.carryOver ? 'overdue' : 'failed'
    state.weekTasks = state.weekTasks.map((item) =>
      item.id === task.id
        ? { ...item, status: carryStatus, deadlineWeek: consequences.carryOver ? state.week + 1 : item.deadlineWeek }
        : item,
    )
    state.weeklyTaskOutcomes = bumpTaskOutcomes(state, task.contractId, (counters) => ({
      ...counters,
      overdueTasks: counters.overdueTasks + (carryStatus === 'overdue' ? 1 : 0),
      failedTasks: counters.failedTasks + (carryStatus === 'failed' ? 1 : 0),
    }))
    const penalty = overduePenalties.get(task.contractId) ?? { managerDelta: 0, productivityDelta: 0, firingRiskPoints: 0 }
    overduePenalties.set(task.contractId, {
      managerDelta: penalty.managerDelta + consequences.managerDelta,
      productivityDelta: penalty.productivityDelta + consequences.productivityDelta,
      firingRiskPoints: penalty.firingRiskPoints + consequences.firingRiskPoints,
    })
    state = pushNote(
      state,
      `task-overdue-${task.id}-${state.week}`,
      carryStatus === 'overdue'
        ? `«${task.title}» просрочена и перенесена на следующую неделю. ${task.failurePenalty}`
        : `«${task.title}» провалена: дедлайн пропущен, шанса на перенос нет. ${task.failurePenalty}`,
    )
  }

  const meetings = scheduleMeetings(state.contracts, rng)
  const conflicts = findConflicts(meetings)
  const missed = missedMeetingIds(conflicts)
  const missedByContract = new Map<string, number>()
  for (const meeting of meetings) {
    if (!missed.includes(meeting.id)) continue
    missedByContract.set(meeting.contractId, (missedByContract.get(meeting.contractId) ?? 0) + 1)
  }

  const plan = state.weekPlan
  const sleep = clamp(plan.sleepHours, 0, 100)
  const rest = clamp(plan.restHours, 0, 80)
  const life = Math.max(MIN_LIFE_HOURS, plan.lifeHours)
  const trainingHours = Object.values(plan.training).reduce((sum, hours) => sum + (hours ?? 0), 0)
  const saasHours = Object.values(plan.saasHours).reduce((sum, hours) => sum + (hours ?? 0), 0)
  let available = WEEK_HOURS - sleep - life - rest - state.weekHourPenalty
  if (available < 0) available = 0

  const active = state.contracts.filter((contract) => !contract.terminated)
  const efficiency = automationEfficiency(state.meatProxy) + mcpEfficiency(state.mcpAccess) * 0.15
  const switchHours = contextSwitchHours(active.length, state.skills.management, Math.min(0.9, efficiency))
  const switchEach = active.length > 0 ? switchHours / active.length : 0
  const modelQuality = effectiveModelQuality(state)
  const byContract: WeekReport['byContract'] = {}
  let workHours = 0
  let taxCents = 0

  for (const contract of active) {
    const usage = aiUsageFactor(contract.aiPolicy, plan.aiUsage[contract.id] ?? (contract.aiPolicy === 'native' ? 0.8 : 0.4), Boolean(plan.cheating[contract.id]))
    const focus = clamp(plan.reviewFocus[contract.id] ?? 0.5, 0, 1)
    const hoursBase = contract.contractHours
    const core = coreHours(contract.hourModel, hoursBase, Math.min(0.9, efficiency), usage)
    const errors = errorRate({
      stress: state.stress,
      energy: state.energy,
      evaluationLevel: state.skills.evaluation,
      meatProxy: state.meatProxy,
      modelQuality,
      usageFactor: usage,
      mcpRisk: mcpRisk(state.mcpAccess),
    })
    const review = reviewHours(hoursBase, usage, focus, contract.reviewMult)
    const rework = reworkHours(hoursBase, errors, focus)
    const coordination = coordinationHours(hoursBase, contract.bureaucracy, state.skills.management, contract.coordinationExtra)
    const meetingHours = contract.meetingsPerWeek * contract.meetingDurationHours
    const parts = {
      coreHours: core,
      reviewHours: review,
      coordinationHours: coordination,
      reworkHours: rework,
      meetingHours,
      contextSwitchHours: switchEach,
    }
    workHours += sumActualHours(parts)
    const missedCount = missedByContract.get(contract.id) ?? 0
    const vibe = state.weekVibes[`contract:${contract.id}`] ?? null
    const quality = workQuality({
      skillFit: skillFit(state.skills, contract.requirements),
      energy: state.energy,
      stress: state.stress,
      modelQuality,
      usageFactor: usage,
      laptop: state.laptop,
      errorRate: errors,
      vibe,
    })
    const taskPenalty = overduePenalties.get(contract.id)
    const performance = clamp(
      performanceMultiplier(quality) + (taskPenalty ? taskPenalty.productivityDelta / 100 : 0),
      PERFORMANCE_MIN,
      PERFORMANCE_MAX,
    )
    const onProbation = contract.weeksEmployed < contract.probationWeeks
    const multiplier = contractMultiplier({
      onProbation,
      joke: contract.jokeOutcome,
      managerRelation: contract.managerRelation,
      missedMeetings: missedCount,
    })
    let gross = 0
    let net = 0
    const noShow = sumActualHours(parts) < 4 && contract.contractHours > 10
    if (contract.probationFailed || contract.terminated || noShow || contract.jokeOutcome === 'scam') {
      gross = 0
      net = 0
    } else {
      gross = roundCents(
        contract.baseSalaryCents * performance * companyHealthMultiplier(contract.financialHealth) * multiplier,
      )
      const taxed = netPayoutCents(gross)
      net = Math.max(0, taxed - contract.penaltyCents)
      taxCents += gross - taxed
    }
    byContract[contract.id] = { ...parts, performance, quality, grossCents: gross, netCents: net }
    contract.lastPerformance = performance
    contract.noShow = noShow
    contract.weeksEmployed += 1
    contract.managerRelation = clamp(
      contract.managerRelation + (performance >= 1 ? 2 : -2) - missedCount * 4 + (taskPenalty?.managerDelta ?? 0),
      0,
      100,
    )
    if (onProbation && performance < 0.6) contract.probationFailed = true
    if (contract.weeksEmployed > 0 && contract.weeksEmployed % 8 === 0 && performance >= 1) {
      const cap = roundCents(contract.openingSalaryCents * 1.4)
      contract.baseSalaryCents = Math.min(cap, roundCents(contract.baseSalaryCents * 1.06))
    }
    contract.penaltyCents = 0
    if (performance >= 0.9) {
      const primary = (Object.keys(contract.requirements)[0] as SkillId | undefined) ?? 'programming'
      state.skills[primary] = clamp(state.skills[primary] + 0.4, 0, 100)
    }
  }

  const planned = workHours + trainingHours + saasHours
  const overflow = Math.max(0, planned - available)
  const fired: string[] = []
  for (const contract of active) {
    const row = byContract[contract.id]
    const taskPenalty = overduePenalties.get(contract.id)
    const detectedStrict = Boolean(state.weekPlan.cheating[contract.id]) && contract.aiPolicy === 'strict'
    const chance = fireChance({
      base: contract.fireRisk + (taskPenalty?.firingRiskPoints ?? 0) / 100,
      stress: state.stress,
      performance: row?.performance ?? 1,
      missedMeetings: missedByContract.get(contract.id) ?? 0,
      detectedStrictAi: detectedStrict,
      probationFailed: contract.probationFailed,
    })
    if (rng.chance(chance)) {
      contract.terminated = true
      fired.push(contract.companyName)
      state.firedCount += 1
    }
  }

  // ТЗ 10.4: риск 100 на закрытии недели — та же механика увольнения, что и у просрочек.
  const riskDismissal = applyMaxRiskDismissals(state)
  state = riskDismissal.state
  fired.push(...riskDismissal.fired)

  let cashIn = 0
  for (const row of Object.values(byContract)) cashIn += row.netCents
  state.cashCents += cashIn
  state.totalTaxPaidCents += taxCents

  const vibeQuality =
    Object.values(state.weekVibes).reduce((sum, outcome) => {
      if (outcome === 'critical_success') return sum + 1
      if (outcome === 'good') return sum + 0.85
      if (outcome === 'partial') return sum + 0.6
      return sum + 0.3
    }, 0) / Math.max(1, Object.keys(state.weekVibes).length)

  // SaaS (ТЗ B.3): план-часы растят только запущенные продукты; прогресс MVP — выполненные задачи.
  state.saas = state.saas.map((product) => {
    const hours = product.launched ? (state.weekPlan.saasHours[product.id] ?? 0) : 0
    const tokens = product.launched ? Math.min(state.tokenBalance, Math.round(hours * 120)) : 0
    state.tokenBalance -= tokens
    const productTasks = state.saasTasks.filter((item) => item.companyName === product.name)
    const mvpTasksDone =
      !product.launched &&
      productTasks.length > 0 &&
      productTasks.every((item) => item.status === 'done' || item.status === 'done_with_errors')
    return advanceProduct(product, {
      hours,
      tokens,
      quality: clamp(0.35 + skillBonus(state.skills.programming) + vibeQuality * 0.3, 0.2, 1),
      publicFame: state.reputation.publicFame,
      reviewFocus: clamp(state.skills.evaluation / 100, 0, 1),
      meatProxy: state.meatProxy,
      paidMvp: true,
      mvpTasksDone,
    })
  })
  const saasProfit = state.saas.reduce((sum, product) => sum + Math.max(0, product.weeklyProfitCents), 0)
  const saasLoss = state.saas.reduce((sum, product) => sum + Math.min(0, product.weeklyProfitCents), 0)
  state.cashCents += saasProfit + saasLoss
  if (saasProfit > 0) {
    state.reputation.saas = clamp(state.reputation.saas + 1, 0, 100)
  }

  const expenses = weeklyExpenses(state)
  state = pay(state, expenses.total)
  const interest = debtInterestCents(state.debtsCents)
  if (interest > 0) state.debtsCents += interest
  if (state.cashCents < 0) {
    state.debtsCents += -state.cashCents
    state.cashCents = 0
  }

  const vitals = applyVitalFloor({
    energy: state.energy,
    stress: state.stress,
    fatigue: state.fatigue,
    strength: state.strength,
    sleep,
    rest,
    overflow,
    missed: missed.length,
    contractCount: active.length,
    weeklyFatigue: active.reduce((sum, contract) => sum + contract.weeklyFatigue, 0),
    weeklyEnergy: active.reduce((sum, contract) => sum + contract.weeklyEnergy, 0),
  })
  state.energy = vitals.energy
  state.stress = vitals.stress
  state.fatigue = vitals.fatigue
  state.strength = vitals.strength
  if (vitals.burnedOut) {
    state.burnoutCount += 1
    state = pushNote(state, `burn-${state.week}`, 'Выгорание. Неделя схлопнулась, часть контекста выпала вместе с вами.')
  }

  state.skills = trainHours(state.skills, plan.training, state.energy, state.laptop)
  if (cashIn > 0) state.reputation.professional = clamp(state.reputation.professional + 0.4, 0, 100)
  if (active.length > 0) state.reputation.employerTrust = clamp(state.reputation.employerTrust + 0.2, 0, 100)
  for (const company of state.companies) {
    company.financialHealth = clamp(company.financialHealth + rng.float(-0.03, 0.03), 0, 1)
  }

  state.contracts = state.contracts.filter((contract) => !contract.terminated)
  const income = cashIn + saasProfit
  if (income <= 0 && state.contracts.length === 0) state.brokeStreak += 1
  else state.brokeStreak = 0

  const worth = netWorthCents(state)
  const victory = isVictory(worth)
  const bankruptcy = state.debtsCents >= BANKRUPTCY_DEBT_CENTS && state.brokeStreak >= BANKRUPTCY_BROKE_WEEKS
  if (victory) {
    state.outcome = 'victory'
    state.characterSummary = characterize(state, true)
  } else if (bankruptcy) {
    state.outcome = 'bankruptcy'
    state.characterSummary = characterize(state, false)
  }

  const report: WeekReport = {
    weekId: state.week,
    // ТЗ 9.3: в отчёт попадают события, применённые в течение закрываемой недели.
    events: [...state.weekAppliedEvents],
    meetings,
    conflicts,
    missedMeetingIds: missed,
    sleep,
    life,
    rest,
    training: trainingHours,
    saasHours,
    available,
    overflow,
    byContract,
    taxCents,
    expenses,
    saas: state.saas.map((product) => ({
      id: product.id,
      name: product.name,
      mrrCents: product.mrrCents,
      profitCents: product.weeklyProfitCents,
      valuationCents: product.valuationCents,
    })),
    fired,
    netWorthCents: worth,
    victory,
    bankruptcy,
    notifications: state.notifications.slice(0, 5).map((item) => item.text),
    taskOutcomes: { ...state.weeklyTaskOutcomes },
  }

  state.weekHourPenalty = 0
  state.weekVibes = {}
  state.weekAppliedEvents = []
  state.closedWeekId = state.week
  state.week += 1
  state.market = generateMarket(rng, state.week, state.companies)
  // События 8.4 ТЗ: незавершённая заявка может умереть на старте новой недели.
  for (const item of state.applications) {
    if (item.status !== 'in_progress') continue
    if (!rng.chance(INTERVIEW_INTERRUPTION_CHANCE)) continue
    const vacancyClosed = rng.int(2) === 0
    state.applications = state.applications.map((app) =>
      app.id === item.id ? { ...app, status: 'rejected' as const } : app,
    )
    state = vacancyClosed
      ? pushNote(state, `stall-closed-${item.id}`, `${item.vacancy.companyName}: вакансию закрыли. «Мы обязательно к вам вернёмся» — классика жанра.`)
      : pushNote(state, `stall-other-${item.id}`, `${item.vacancy.companyName}: выбрали другого кандидата. У него, похоже, был свой объяснимый ИИ.`)
  }
  state.applications = state.applications.filter(
    (item) => item.status === 'applied' || item.status === 'in_progress' || item.status === 'offered',
  )
  // Раздел 17.4 ТЗ: идемпотентность и часы собеседований живут конечное число недель.
  const minOperationWeek = state.week - OPERATION_TTL_WEEKS
  state.processedOperationIds = state.processedOperationIds.filter((id) => {
    const opWeek = Number.parseInt(id.split(':')[0] ?? '', 10)
    return Number.isNaN(opWeek) || opWeek >= minOperationWeek
  })
  state.committedInterviewHours = state.committedInterviewHours.filter((item) => item.week >= minOperationWeek)
  state.committedTaskHours = state.committedTaskHours.filter((item) => item.week >= minOperationWeek)

  // Новая неделя: выжившие задачи активных работ + свежая генерация (ТЗ 3.1, детерминизм от rng недели).
  const activeInputs = state.contracts
    .filter((contract) => !contract.terminated)
    .map((contract) => ({ id: contract.id, companyName: contract.companyName, category: contract.category }))
  const activeIds = new Set(activeInputs.map((contract) => contract.id))
  const surviving = state.weekTasks.filter(
    (task) => activeIds.has(task.contractId) && (task.status === 'new' || task.status === 'in_progress' || task.status === 'overdue'),
  )
  state.weekTasks = [...surviving, ...generateWeekTasks(rng, activeInputs, state.week)]
  // Проваленные задачи MVP пересыгрываются на следующей неделе: без них продукт не запустится.
  state.saasTasks = state.saasTasks.map((task) =>
    task.status === 'failed' ? { ...task, status: 'new' as const } : task,
  )
  const freshOutcomes: Record<string, WeeklyTaskOutcomeCounters> = {}
  for (const contract of state.contracts) {
    freshOutcomes[contract.id] = {
      overdueTasks: 0,
      failedTasks: 0,
      doneWithErrors: 0,
      workslopCases: 0,
      spentHours: 0,
      standardHours: contract.contractHours,
      completedEarly: false,
    }
  }
  state.weeklyTaskOutcomes = freshOutcomes
  const evolved = evolveModels({ ...state, rngState: rng.state }, rng)
  state = { ...state, modelBonus: evolved.modelBonus, nextModelEvolutionWeek: evolved.nextModelEvolutionWeek, notifications: evolved.notifications }
  state = grantWeeklyTokens(state)
  const nextInbox = rollInbox(state, rng, EVENT_DEFS)
  // ТЗ 9.4: события без реакции игрока остаются во входящих и переезжают в новую неделю.
  state.inbox = [...state.inbox, ...nextInbox]
  state.rngState = rng.state
  state.log = [...state.log, report].slice(-16)
  state.lastReport = report
  return { state, report }
}

export function hoursOf(plan: WeekPlan, extraKeys?: string[]): number {
  const training = Object.values(plan.training).reduce((sum, hours) => sum + (hours ?? 0), 0)
  const saas = Object.values(plan.saasHours).reduce((sum, hours) => sum + (hours ?? 0), 0)
  return training + saas + (extraKeys?.length ?? 0)
}

export function listEventDefs() {
  return EVENT_DEFS
}

export function inboxView(state: GameState): {
  item: InboxEvent
  title: string
  description: string
  category: EventCategory
  choices: { id: string; label: string; effectLines: string[] }[]
}[] {
  return state.inbox.flatMap((item) => {
    const def = EVENT_DEFS.find((event) => event.id === item.eventId)
    if (!def) return []
    return [
      {
        item,
        title: def.title,
        description: def.description,
        category: def.category,
        choices: def.choices.map((choice) => ({
          id: choice.id,
          label: choice.label,
          effectLines: describeEventEffects(def, choice.id),
        })),
      },
    ]
  })
}
