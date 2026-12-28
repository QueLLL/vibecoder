import type { Task } from './TaskTypes'

export type Cents = number

export const WORK_SKILLS = [
  'programming',
  'analytics',
  'communication',
  'management',
  'domain',
] as const

export const AI_SKILLS = [
  'prompting',
  'evaluation',
  'automation',
  'agents',
  'integrations',
  'mcp',
  'orchestration',
] as const

export const ALL_SKILLS = [...WORK_SKILLS, ...AI_SKILLS] as const

export type WorkSkillId = (typeof WORK_SKILLS)[number]
export type AiSkillId = (typeof AI_SKILLS)[number]
export type SkillId = (typeof ALL_SKILLS)[number]

export const REPUTATION_AXES = [
  'professional',
  'employerTrust',
  'aiCommunity',
  'publicFame',
  'saas',
] as const

export type ReputationAxis = (typeof REPUTATION_AXES)[number]

export const SCREENS = [
  'home',
  'jobs',
  'interviews',
  'work',
  'calendar',
  'market',
  'saas',
  'skills',
  'finance',
  'events',
] as const

export type ScreenId = (typeof SCREENS)[number]

export type LaptopTier = 'old' | 'mid' | 'pro' | 'workstation'
export type CarTier = 'none' | 'old' | 'mid' | 'good'
export type AiPolicy = 'strict' | 'conditional' | 'native'
export type JobCategory = 'regular' | 'ai_native' | 'joke'
export type HourModel = 'regular' | 'ai_native'
export type JokeOutcome = 'scam' | 'dubious' | 'absurd_good'
export type InterviewStrategy = 'honest' | 'rely_on_ai' | 'hidden_ai' | 'hybrid'
export type InterviewFormat = 'hr' | 'tech' | 'panel' | 'chat'
export type MeatProxyLevel = 0 | 1 | 2 | 3 | 4 | 5

/** DERIVED_FROM_TZ_SPEC: этапы собеседований из раздела 8.1 ТЗ. */
export type InterviewStageKind = 'hr_screen' | 'tech_talk' | 'live_coding' | 'system_design' | 'manager_talk' | 'final_meeting'
export type InterviewStageStatus = 'pending' | 'passed' | 'failed'

export interface InterviewStage {
  kind: InterviewStageKind
  hours: number
  status: InterviewStageStatus
}

export type ApplicationStatus = 'applied' | 'in_progress' | 'interviewed' | 'rejected' | 'offered'
export type AccessLevel = 'read' | 'write' | 'execute' | 'full'
export type VibeOutcome =
  | 'critical_success'
  | 'good'
  | 'partial'
  | 'with_errors'
  | 'workslop'
  | 'total_fail'

export type VibeSymbol =
  | 'SUCCESS'
  | 'WORKSLOP'
  | 'ПРОВЕРЬ КОД'
  | 'СИНТАКСИС ПОКИНУЛ ЧАТ'
  | '500 TOKENS LEFT'
  | 'НУ ПОЧТИ'
  | 'ВЫГОРАНИЕ++'
  | 'IT WORKS ON MY MACHINE'

export type EventCategory =
  | 'ai_error'
  | 'workslop'
  | 'deadline'
  | 'meetings'
  | 'firing'
  | 'burnout'
  | 'expenses'
  | 'tech_debt'
  | 'scam'
  | 'corporate'
  | 'opportunity'
  | 'reputation'
  | 'life'
  | 'meme'

export type Polarity = 'positive' | 'negative' | 'mixed' | 'neutral'
export type EventPack = 'base' | 'extended' | 'meme'

export interface Skills {
  programming: number
  analytics: number
  communication: number
  management: number
  domain: number
  prompting: number
  evaluation: number
  automation: number
  agents: number
  integrations: number
  mcp: number
  orchestration: number
}

export interface Reputation {
  professional: number
  employerTrust: number
  aiCommunity: number
  publicFame: number
  saas: number
}

export interface ModelDef {
  id: string
  name: string
  weeklyCostCents: number
  tokenLimit: number
  /** Пополнение подписки сверх базового гранта (ТЗ 7.1): у бесплатной модели 0. */
  weeklyTokenGrant: number
  quality: number
  free: boolean
}

export interface Company {
  id: string
  name: string
  industry: string
  description: string
  financialHealth: number
  aiPolicy: AiPolicy
  bureaucracy: number
  remote: number
  meetingsPerWeek: number
  managerStrictness: number
  fireProbability: number
  reputation: number
  culture: string
  absurdity: number
  traitId: string
  canonical: boolean
}

export interface Vacancy {
  id: string
  companyId: string
  companyName: string
  title: string
  category: JobCategory
  aiPolicy: AiPolicy
  hourModel: HourModel
  salaryCents: number
  contractHours: number
  meetingsPerWeek: number
  requirements: Partial<Skills>
  jokeOutcome?: JokeOutcome
  interviewFormat: InterviewFormat
  blurb: string
  absurdity: number
  traitId: string
}

export interface InterviewResolution {
  passed: boolean
  detected: boolean
  verdict: string
  line: string
  explanation: string
  offer: boolean
}

export interface Application {
  id: string
  vacancy: Vacancy
  strategy: InterviewStrategy | null
  status: ApplicationStatus
  resolution?: InterviewResolution
  stages: InterviewStage[]
  currentStageIndex: number
}

export interface Offer {
  id: string
  vacancy: Vacancy
  week: number
}

export interface Contract {
  id: string
  companyId: string
  companyName: string
  title: string
  category: JobCategory
  aiPolicy: AiPolicy
  hourModel: HourModel
  baseSalaryCents: number
  openingSalaryCents: number
  contractHours: number
  meetingsPerWeek: number
  meetingDurationHours: number
  earlyMeetings: boolean
  requirements: Partial<Skills>
  bureaucracy: number
  managerStrictness: number
  managerRelation: number
  fireRisk: number
  financialHealth: number
  weeksEmployed: number
  probationWeeks: number
  jokeOutcome?: JokeOutcome
  traitId: string
  reviewMult: number
  weeklyFatigue: number
  weeklyEnergy: number
  coordinationExtra: number
  hourMult: number
  contextNote: string
  penaltyCents: number
  noShow: boolean
  probationFailed: boolean
  terminated: boolean
  lastPerformance: number
}

export interface ScheduledMeeting {
  id: string
  contractId: string
  companyName: string
  day: number
  startHour: number
  durationHours: number
}

export interface MeetingConflict {
  day: number
  meetingIds: string[]
  contractIds: string[]
}

export interface HourParts {
  coreHours: number
  reviewHours: number
  coordinationHours: number
  reworkHours: number
  meetingHours: number
  contextSwitchHours: number
}

export interface SaasProduct {
  id: string
  name: string
  slogan: string
  startedWeek: number
  hoursInvested: number
  tokensSpent: number
  launched: boolean
  newUsers: number
  activeUsers: number
  mrrCents: number
  weeklyProfitCents: number
  techDebt: number
  valuationCents: number
  realizableCents: number
  profitStreak: number
  sold: boolean
}

export interface WeekPlan {
  sleepHours: number
  restHours: number
  lifeHours: number
  training: Partial<Record<SkillId, number>>
  saasHours: Record<string, number>
  aiUsage: Record<string, number>
  reviewFocus: Record<string, number>
  cheating: Record<string, boolean>
}

export interface EventCondition {
  minWeek?: number
  maxWeek?: number
  minStress?: number
  maxStress?: number
  minEnergy?: number
  maxEnergy?: number
  minFatigue?: number
  minContracts?: number
  maxContracts?: number
  hasSaas?: boolean
  hasJob?: boolean
  minMeatProxy?: number
  flag?: string
  minCashCents?: number
  maxCashCents?: number
  minHidden?: { key: string; value: number }
}

export type EventEffect =
  | { type: 'cash'; cents: number }
  | { type: 'debt'; cents: number }
  | { type: 'stress'; delta: number }
  | { type: 'energy'; delta: number }
  | { type: 'fatigue'; delta: number }
  | { type: 'strength'; delta: number }
  | { type: 'skill'; skill: SkillId; delta: number }
  | { type: 'reputation'; axis: ReputationAxis; delta: number }
  | { type: 'tokens'; delta: number }
  | { type: 'manager'; delta: number }
  | { type: 'fireRisk'; delta: number }
  | { type: 'techDebt'; delta: number }
  | { type: 'hoursTax'; hours: number }
  | { type: 'flag'; key: string; value: boolean }
  | { type: 'notify'; text: string }
  | { type: 'chain'; eventId: string }

export interface EventChoice {
  id: string
  label: string
  effects: EventEffect[]
}

export interface GameEventDef {
  id: string
  title: string
  description: string
  category: EventCategory
  polarity: Polarity
  probability: number
  cooldown: number
  conditions?: EventCondition
  consequences: EventEffect[]
  choices: EventChoice[]
  chainNextId?: string
  hiddenMetrics: string[]
  pack: EventPack
}

export interface InboxEvent {
  instanceId: string
  eventId: string
  weekQueued: number
  choiceId: string | null
}

/** Событие, применённое в течение недели, — попадает в отчёт недели (ТЗ 9.3). */
export interface AppliedEventRef {
  id: string
  title: string
  choiceId: string | null
}

export type VibeTarget =
  | { kind: 'contract'; contractId: string }
  | { kind: 'saas'; saasId: string }

export interface PendingVibe {
  id: string
  weekId: number
  targetKey: string
  target: VibeTarget
  outcome: VibeOutcome
  reels: [VibeSymbol, VibeSymbol, VibeSymbol]
  tokensSpent: number
  applied: boolean
}

export interface CommittedInterviewHour {
  operationId: string
  applicationId: string
  stageIndex: number
  week: number
  hours: number
}

/** Часы, списанные за выполнение рабочей задачи в текущей неделе (входят в TimeBudget). */
export interface CommittedTaskHour {
  operationId: string
  taskId: string
  taskTitle: string
  contractId: string
  week: number
  hours: number
}

/**
 * Счётчики исходов задач по работе за неделю — вход RiskEngine на этапе 4
 * (поля согласованы с RiskInput: overdueTasks, failedTasks, doneWithErrors, workslopCases).
 */
export interface WeeklyTaskOutcomeCounters {
  overdueTasks: number
  failedTasks: number
  doneWithErrors: number
  workslopCases: number
  /** Сумма actualHours выполненных задач недели. */
  spentHours: number
  /** Стандартная нагрузка контракта для сравнения. */
  standardHours: number
  /** Работа закрыта досрочно на этой неделе (все обязательные задачи выполнены). */
  completedEarly: boolean
}

export interface WeekErrorSource {
  label: string
  hours: number
  screen: ScreenId
}

/** Раздел 1.3 ТЗ: неделю нельзя закрыть при перерасходе 168 часов. */
export interface WeekError {
  overByHours: number
  sources: WeekErrorSource[]
}

export interface WeekReport {
  weekId: number
  events: AppliedEventRef[]
  meetings: ScheduledMeeting[]
  conflicts: MeetingConflict[]
  missedMeetingIds: string[]
  sleep: number
  life: number
  rest: number
  training: number
  saasHours: number
  available: number
  overflow: number
  byContract: Record<string, HourParts & { performance: number; quality: number; grossCents: number; netCents: number }>
  taxCents: number
  expenses: { life: number; internet: number; ai: number; transport: number; other: number; total: number }
  saas: { id: string; name: string; mrrCents: number; profitCents: number; valuationCents: number }[]
  fired: string[]
  netWorthCents: number
  victory: boolean
  bankruptcy: boolean
  notifications: string[]
  /** Заполнен только когда неделя не закрыта из-за перерасхода часов. */
  weekError?: WeekError
  /** Итоговые счётчики задач недели по работам — вход RiskEngine (этап 4). */
  taskOutcomes?: Record<string, WeeklyTaskOutcomeCounters>
}

export type CampaignOutcome = 'victory' | 'bankruptcy'

export interface GameState {
  schemaVersion: number
  seed: number
  rngState: number
  week: number
  closedWeekId: number
  cashCents: number
  debtsCents: number
  liabilitiesCents: number
  liquidAssetsCents: number
  strength: number
  stress: number
  energy: number
  fatigue: number
  skills: Skills
  reputation: Reputation
  laptop: LaptopTier
  car: CarTier
  modelId: string
  ownedModelIds: string[]
  modelBonus: Record<string, number>
  tokenBalance: number
  meatProxy: MeatProxyLevel
  mcpAccess: AccessLevel
  companies: Company[]
  market: Vacancy[]
  applications: Application[]
  offers: Offer[]
  contracts: Contract[]
  saas: SaasProduct[]
  weekPlan: WeekPlan
  inbox: InboxEvent[]
  eventCooldowns: Record<string, number>
  flags: Record<string, boolean>
  hidden: Record<string, number>
  recentNotificationIds: string[]
  notifications: { id: string; text: string; week: number }[]
  log: WeekReport[]
  pendingVibe: PendingVibe | null
  vibeUsedKeys: string[]
  weekVibes: Record<string, VibeOutcome>
  weekHourPenalty: number
  firedCount: number
  burnoutCount: number
  totalTaxPaidCents: number
  brokeStreak: number
  nextModelEvolutionWeek: number
  outcome: CampaignOutcome | null
  characterSummary: string
  lastReport: WeekReport | null
  /** Раздел 17.4 ТЗ: id уже выполненных операций, защита от повторного списания. */
  processedOperationIds: string[]
  /** Часы, списанные за этапы собеседований в текущей неделе (входят в TimeBudget). */
  committedInterviewHours: CommittedInterviewHour[]
  /** Задачи активных работ (ТЗ 3.1), генерируются на старте каждой недели. */
  weekTasks: Task[]
  /** Задачи MVP SaaS-продуктов в разработке (contractId 'saas'), живут до выполнения. */
  saasTasks: Task[]
  /** Часы, списанные за выполнение задач в текущей неделе (входят в TimeBudget). */
  committedTaskHours: CommittedTaskHour[]
  /** Счётчики исходов задач по каждой работе за неделю, вход RiskEngine (этап 4). */
  weeklyTaskOutcomes: Record<string, WeeklyTaskOutcomeCounters>
  /** ТЗ 9.4: instanceId уже применённых событий — повторное применение того же события невозможно. */
  processedEventIds: string[]
  /** События, применённые с начала текущей недели, — попадают в отчёт недели. */
  weekAppliedEvents: AppliedEventRef[]
}

export interface SaveBlob {
  schemaVersion: number
  state: GameState
  ui: {
    screen: ScreenId
    soundOn: boolean
    reducedMotion: boolean
    /** Этап 5: тур первого обучения (ТЗ 11.3). Необязательные поля — старые сейвы без них валидны. */
    tourDone?: boolean
    tourStep?: number | null
  }
}
