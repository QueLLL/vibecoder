import type {
  AccessLevel,
  AiPolicy,
  CarTier,
  InterviewFormat,
  InterviewStageKind,
  InterviewStrategy,
  LaptopTier,
  MeatProxyLevel,
  SkillId,
  VibeOutcome,
  VibeSymbol,
} from './types'

export const SCHEMA_VERSION = 5
export const GAME_TITLE = 'Симулятор вайбкодера'
export const GAME_SUBTITLE = 'Вася Кнопкин: Мясной Прокси'

export const TAX_RATE = 0.15
export const WEEK_HOURS = 168
export const DEFAULT_SLEEP_HOURS = 56
export const START_CASH_CENTS = 200_000
export const WIN_NET_WORTH_CENTS = 100_000_000

export const START_STRENGTH = 80
export const START_STRESS = 15
export const START_ENERGY = 85
export const START_FATIGUE = 0

/** DERIVED_FROM_TZ_SPEC: «низкие» навыки на шкале 0..100. Рабочие чуть выше ИИ, чтобы простая вакансия была достижима. */
export const START_WORK_SKILL = 15
export const START_AI_SKILL = 10

export const ENERGY_LOW_THRESHOLD = 30
export const STRESS_HIGH_THRESHOLD = 80

export const PERFORMANCE_MIN = 0.5
export const PERFORMANCE_MAX = 1.15
export const COMPANY_HEALTH_MIN = 0.7
export const COMPANY_HEALTH_MAX = 1
export const CONTRACT_MULT_MIN = 0.8
export const CONTRACT_MULT_MAX = 1.2
export const SKILL_BONUS_CAP = 0.35

export const JOB_MIX = { regular: 0.45, ai_native: 0.375, joke: 0.175 } as const
export const JOKE_SHARE_MIN = 0.15
export const JOKE_SHARE_MAX = 0.2
export const JOKE_OUTCOME_WEIGHTS = { scam: 0.7, dubious: 0.2, absurd_good: 0.1 } as const

export const AI_NATIVE_MIN_CORE_HOURS = 20
export const MARKET_SIZE = 6
export const MAX_CONTRACTS = 4
export const PROBATION_WEEKS = 2

export const TOKEN_ROLLOVER_CAP = 1.5
export const MODEL_EVOLVE_MIN_WEEKS = 8
export const MODEL_EVOLVE_MAX_WEEKS = 12

/**
 * DERIVED_FROM_TZ_SPEC: недельное пополнение токенов приходит только по подписке на модель (ТЗ 7.1–7.3).
 * Базовый грант есть у всех — это минимум бесплатной модели; платная подписка добавляет свой грант сверху.
 */
export const FREE_MODEL_WEEKLY_TOKEN_GRANT = 8_000

/** DERIVED_FROM_TZ_SPEC: точная таблица в ТЗ не задана. 0 — ИИ не используется вовсе (раздел 4.2 ТЗ). */
export const AUTOMATION_EFFICIENCY: Record<MeatProxyLevel, number> = {
  0: 0,
  1: 0.08,
  2: 0.18,
  3: 0.32,
  4: 0.48,
  5: 0.62,
}

/** DERIVED_FROM_TZ_SPEC */
export const VIBE_TOKEN_COST_PER_LEVEL = 200

/** DERIVED_FROM_TZ_SPEC: запуск MVP ощутимо дороже и дольше, чтобы SaaS требовал подушку и время. */
export const SAAS_MVP_HOURS = 40
export const SAAS_MVP_TOKENS = 12_000
export const SAAS_MVP_COST_CENTS = 150_000

/**
 * DERIVED_FROM_TZ_SPEC: ТЗ требует 4–6 задач на MVP с суммой 40 ч / 12 000 токенов ±5%.
 * Канонический паттерн [12,12,6,6,4] ч с референсным Meat Proxy [3,3,3,4,4] даёт ровно 12 000 токенов.
 */
export const SAAS_MVP_TASK_COUNT = 5

/** DERIVED_FROM_TZ_SPEC: недельный горизонт кампании для BalanceSimulation. */
export const SIM_HORIZON_WEEKS = 104
export const SIM_RUNS_PER_STRATEGY = 1_000

export const SALARY_BANDS = {
  regularSimple: [100_000, 150_000],
  regularQualified: [150_000, 250_000],
  regularHigh: [250_000, 400_000],
  aiStart: [70_000, 110_000],
  aiMid: [110_000, 180_000],
  aiAdvanced: [180_000, 300_000],
  jokeDubious: [20_000, 40_000],
  jokeAbsurd: [180_000, 350_000],
} as const

/** DERIVED_FROM_TZ_SPEC: старт внутри вилок расходов, хватает на несколько ошибок, не на простой. */
export const START_LIFE_CENTS = 32_000
export const START_INTERNET_CENTS = 1_500
export const START_OTHER_CENTS = 3_000

export const LIFE_RANGE = [25_000, 45_000] as const
export const INTERNET_RANGE = [1_000, 3_000] as const
export const TRANSPORT_RANGE = [2_000, 10_000] as const
export const OTHER_RANGE = [2_000, 10_000] as const

export const CAR_TRANSPORT_CENTS: Record<CarTier, number> = {
  none: 8_000,
  old: 5_000,
  mid: 3_500,
  good: 2_500,
}

export const LAPTOP_QUALITY: Record<LaptopTier, number> = {
  old: 0.9,
  mid: 1,
  pro: 1.08,
  workstation: 1.15,
}

export const LAPTOP_PRICE_CENTS: Record<LaptopTier, number> = {
  old: 0,
  mid: 80_000,
  pro: 180_000,
  workstation: 350_000,
}

export const CAR_PRICE_CENTS: Record<CarTier, number> = {
  none: 0,
  old: 0,
  mid: 250_000,
  good: 700_000,
}

/** DERIVED_FROM_TZ_SPEC */
export const DEBT_WEEKLY_INTEREST = 0.02
export const BANKRUPTCY_DEBT_CENTS = 500_000
export const BANKRUPTCY_BROKE_WEEKS = 4

/** DERIVED_FROM_TZ_SPEC: обязательный быт, его нельзя обнулить. */
export const MIN_LIFE_HOURS = 14

/** DERIVED_FROM_TZ_SPEC */
export const CONTEXT_SWITCH_HOURS_PER_EXTRA = 3
export const CONTEXT_SWITCH_AUTO_RELIEF = 0.35

export const SCREEN_LABELS = {
  home: 'Главная',
  jobs: 'Поиск работы',
  interviews: 'Собеседования',
  work: 'Работа',
  calendar: 'Календарь',
  market: 'AI Market',
  saas: 'SaaS Studio',
  skills: 'Навыки',
  finance: 'Финансы',
  events: 'События',
} as const

export const SKILL_LABELS: Record<SkillId, string> = {
  programming: 'Программирование',
  analytics: 'Аналитика',
  communication: 'Коммуникация',
  management: 'Менеджмент',
  domain: 'Профильная экспертиза',
  prompting: 'Промптинг',
  evaluation: 'Оценка результатов ИИ',
  automation: 'Автоматизация',
  agents: 'Работа с агентами',
  integrations: 'Интеграции',
  mcp: 'MCP',
  orchestration: 'Оркестрация моделей',
}

export const MODELS = [
  {
    id: 'gpt-oy-lite',
    name: 'GPT-Ой Lite',
    weeklyCostCents: 0,
    tokenLimit: 8_000,
    weeklyTokenGrant: 0,
    quality: 0.35,
    free: true,
  },
  {
    id: 'gpt-oy',
    name: 'GPT-Ой',
    weeklyCostCents: 2_000,
    tokenLimit: 40_000,
    // Базовый грант 8 000 + подписка 32 000 = 40 000 ток./нед (лимит переноса не менялся).
    weeklyTokenGrant: 32_000,
    quality: 0.55,
    free: false,
  },
  {
    id: 'claude-ne',
    name: 'Клод-Не',
    weeklyCostCents: 3_500,
    tokenLimit: 60_000,
    weeklyTokenGrant: 52_000,
    quality: 0.68,
    free: false,
  },
  {
    id: 'grok-vasya',
    name: 'Grok-Вася',
    weeklyCostCents: 5_000,
    tokenLimit: 80_000,
    weeklyTokenGrant: 72_000,
    quality: 0.78,
    free: false,
  },
  {
    id: 'opus-mamkin',
    name: 'Опус Мамкин',
    weeklyCostCents: 10_000,
    tokenLimit: 120_000,
    weeklyTokenGrant: 112_000,
    quality: 0.9,
    free: false,
  },
] as const

export const MCP_LEVELS: { id: AccessLevel; label: string; efficiency: number; risk: number }[] = [
  { id: 'read', label: 'Чтение', efficiency: 0.15, risk: 0.02 },
  { id: 'write', label: 'Запись', efficiency: 0.35, risk: 0.08 },
  { id: 'execute', label: 'Выполнение действий', efficiency: 0.55, risk: 0.16 },
  { id: 'full', label: 'Полный доступ', efficiency: 0.75, risk: 0.28 },
]

/**
 * DERIVED_FROM_TZ_SPEC
 * В выданном файле перечислены примеры шуточных вакансий, но не полный список из 20 должностей.
 * Все дословно названные примеры включены. Остальные закрывают обычные и AI-native категории из раздела 6.
 */
export const REQUIRED_JOB_TITLES = [
  'Младший разработчик',
  'Инженер сопровождения',
  'Аналитик отчётности',
  'Менеджер проектов',
  'Специалист техподдержки',
  'Разработчик внутренних сервисов',
  'Инженер по интеграциям',
  'AI-разработчик',
  'Оператор агентов',
  'Инженер промптов',
  'Оркестратор моделей',
  'Специалист по автоматизации',
  'Senior Prompt Engineer с опытом 40 лет',
  'Специалист, который научит ИИ чувствовать корпоративную боль',
  'Сотрудник «просто быть на связи 24/7»',
  'Человек на бесплатный проект как тестовое',
  'Работник в условиях отсутствия бюджета',
  'Специалист «зарплата конкурентная, но конкурент пока не найден»',
  'Сотрудник с оплатой после IPO',
  'Получатель зарплаты купонами на шаурму',
] as const

/** Обязательный список компаний из раздела 7.1. */
export const REQUIRED_COMPANY_NAMES = [
  'ООО «Рога и Промпты»',
  'ПельменьGPT',
  'Газпромпт',
  'МясоСофт',
  'КринжКлауд',
  'Три Стула AI',
  'Сберегай Токены',
  'НейроБублик',
  'Битриксель',
  'ООО Дедлайн До Пятницы',
  'ВайбКод Индастриз',
  'Костыль Технолоджис',
  'Синергия 360',
  'Лидогенератор 3000',
  'Токсичный Менеджмент',
  'Нам Нужен Просто Рокстар',
  'Ноль Бюджета Лабс',
  'Сеньор за Еду',
  'Капитализм на Минималках',
  'Мамкин Единорог',
] as const

/**
 * DERIVED_FROM_TZ_SPEC
 * Полный список из 20 названий SaaS в выданном файле отсутствует. Генератор обязан использовать этот набор и дополнять его.
 */
export const REQUIRED_SAAS_NAMES = [
  'ПромптБулка',
  'ДедлайнCRM',
  'ТокенКасса',
  'ВайбТрекер',
  'МяснойТаск',
  'СозвонГусь',
  'СтендапМолебен',
  'БэклогВ2028',
  'ШаурмаPay',
  'НейроТабель',
  'КринжАналитика',
  'АгентНаКофе',
  'ПлоскаяСтруктура',
  'КамераВсегдаВкл',
  'КостыльКлауд',
  'СинергияБот',
  'ЛидЗаЕду',
  'РокстарHR',
  'НуПочтиCI',
  'UsersНеТрогай',
] as const

/** DERIVED_FROM_TZ_SPEC: 10 слоганов. Дословные мемные строки из раздела 15 включены. */
export const REQUIRED_SLOGANS = [
  'Навайбкодь, пока токены не кончились',
  'Меньше мяса — больше прокси',
  'Мы семья. Семья не спит.',
  '100% AI-generated. 0% human accountability.',
  'Код не баг, это интерактивный арт-объект.',
  'Оплата ликвидностью после тепловой смерти Вселенной',
  'Не костыли, а альтернативная архитектура',
  'Гибкий график с 07:00',
  'Просто будь на связи',
  'Конкурентная зарплата. Конкурент уточняется.',
] as const

/** Дословный мемный пак из раздела 15. */
export const MEME_PACK_LINES = [
  'Агент попросил access к продакшену, чтобы „почувствовать вайб“. Отказано (нет).',
  'Спринт закрыт: 40 тикетов перенесены в бэклог с пометкой „на подумать в 2028“.',
  'LLM извинился 14 раз подряд и всё равно удалил таблицу `users` в голове.',
  'Созвон на 5 минут „быстро свериться“ длится 1 час 40 минут. Никто не выжил.',
  'Ваш промпт из 400 слов закончился на „не забудь“.',
  'Ноутбук Вася-Book издал звук взлетающего Боинга и открыл вкладку с документацией 2014 года.',
  'Менеджер спросил: „А нельзя ли без техдолга, но к обеду?“',
  'Агент нанял субагента. Субагент попросил бюджет на кофе.',
  'Мы не делаем костыли — мы строим альтернативную архитектуру.',
  'Оплата в акциях, которые станут ликвидными после тепловой смерти Вселенной.',
  '100% AI-generated. 0% human accountability.',
  'Код не баг, это интерактивный арт-объект.',
] as const

export const CORPORATE_TRAITS = [
  {
    id: 'flat',
    text: '«У нас плоская структура», но все решения принимает один человек.',
    strictnessAdd: 20,
    hourMult: 1,
    bureaucracyAdd: 10,
    earlyMeetings: false,
    reviewMult: 1,
    weeklyFatigue: 0,
    weeklyEnergy: 0,
    coordinationExtra: 0,
  },
  {
    id: 'family',
    text: '«Мы семья», поэтому переработки считаются проявлением любви.',
    strictnessAdd: 8,
    hourMult: 1.1,
    bureaucracyAdd: 0,
    earlyMeetings: false,
    reviewMult: 1,
    weeklyFatigue: 3,
    weeklyEnergy: -2,
    coordinationExtra: 0,
  },
  {
    id: 'ai_first',
    text: '«Мы за AI-first», но каждый результат проверяет 12 менеджеров.',
    strictnessAdd: 15,
    hourMult: 1,
    bureaucracyAdd: 30,
    earlyMeetings: false,
    reviewMult: 1.4,
    weeklyFatigue: 1,
    weeklyEnergy: 0,
    coordinationExtra: 2,
  },
  {
    id: 'flexible_7',
    text: '«Гибкий график», но встречи назначаются на 07:00.',
    strictnessAdd: 5,
    hourMult: 1,
    bureaucracyAdd: 0,
    earlyMeetings: true,
    reviewMult: 1,
    weeklyFatigue: 2,
    weeklyEnergy: -3,
    coordinationExtra: 0,
  },
  {
    id: 'no_forms',
    text: '«У нас нет бюрократии», поэтому нужно заполнить 14 форм.',
    strictnessAdd: 0,
    hourMult: 1,
    bureaucracyAdd: 25,
    earlyMeetings: false,
    reviewMult: 1,
    weeklyFatigue: 1,
    weeklyEnergy: 0,
    coordinationExtra: 4,
  },
  {
    id: 'initiative',
    text: '«Мы ценим инициативу», но инициативу нужно согласовать.',
    strictnessAdd: 10,
    hourMult: 1,
    bureaucracyAdd: 15,
    earlyMeetings: false,
    reviewMult: 1.1,
    weeklyFatigue: 0,
    weeklyEnergy: 0,
    coordinationExtra: 2,
  },
  {
    id: 'camera',
    text: '«Удалёнка без границ», но камера должна быть включена весь день.',
    strictnessAdd: 12,
    hourMult: 1.05,
    bureaucracyAdd: 5,
    earlyMeetings: false,
    reviewMult: 1,
    weeklyFatigue: 2,
    weeklyEnergy: -4,
    coordinationExtra: 1,
  },
] as const

export type TraitId = (typeof CORPORATE_TRAITS)[number]['id']

export const INTERVIEW_STRATEGY_PRESET: Record<
  InterviewStrategy,
  { participation: number; contradiction: number; usesAi: boolean; hidden: boolean; speed: number }
> = {
  honest: { participation: 0.9, contradiction: 0.05, usesAi: false, hidden: false, speed: 0.4 },
  rely_on_ai: { participation: 0.15, contradiction: 0.4, usesAi: true, hidden: false, speed: 0.9 },
  hidden_ai: { participation: 0.75, contradiction: 0.28, usesAi: true, hidden: true, speed: 0.7 },
  hybrid: { participation: 0.65, contradiction: 0.12, usesAi: true, hidden: false, speed: 0.55 },
}

/** DERIVED_FROM_TZ_SPEC: таблица этапов собеседований из раздела 8.1 ТЗ, часы фиксированные (стартовые значения). */
export const INTERVIEW_STAGE_DEFS: { kind: InterviewStageKind; label: string; hours: number }[] = [
  { kind: 'hr_screen', label: 'Скрининг HR', hours: 1 },
  { kind: 'tech_talk', label: 'Технический разговор', hours: 2 },
  { kind: 'live_coding', label: 'Live Coding', hours: 3 },
  { kind: 'system_design', label: 'System Design', hours: 3 },
  { kind: 'manager_talk', label: 'Разговор с руководителем', hours: 1 },
  { kind: 'final_meeting', label: 'Финальная встреча', hours: 1 },
]

export const INTERVIEW_STAGE_LABELS: Record<InterviewStageKind, string> = Object.fromEntries(
  INTERVIEW_STAGE_DEFS.map((def) => [def.kind, def.label]),
) as Record<InterviewStageKind, string>

/** DERIVED_FROM_TZ_SPEC: порядок этапов для воронки собеседования. Топовые компании добавляют хвост из тяжёлых этапов. */
export const INTERVIEW_STAGE_PIPELINE: InterviewStageKind[] = [
  'hr_screen',
  'tech_talk',
  'live_coding',
  'system_design',
  'manager_talk',
  'final_meeting',
]
export const INTERVIEW_STAGE_TOP_EXTENSIONS: InterviewStageKind[] = ['system_design', 'live_coding']

/**
 * DERIVED_FROM_TZ_SPEC: этапы, где помогает ИИ (раздел 8.1 ТЗ) — технические сессии.
 * hr_screen, manager_talk, final_meeting ведут живые люди, токены на них не расходуются.
 */
export const INTERVIEW_AI_STAGE_KINDS: InterviewStageKind[] = ['tech_talk', 'live_coding', 'system_design']

/** DERIVED_FROM_TZ_SPEC: часы, на которые откалибрована таблица Meat Proxy расходов (ТЗ 7.2). */
export const INTERVIEW_TOKEN_REFERENCE_HOURS = 10

/** DERIVED_FROM_TZ_SPEC: граница «высокой зарплаты» (раздел 8.2): вакансия дороже — воронка топовой, 4–7 этапов. */
export const INTERVIEW_TOP_SALARY_CENTS = 300_000

/** DERIVED_FROM_TZ_SPEC: шанс прерывания in_progress заявки на старте новой недели (раздел 8.4 ТЗ). */
export const INTERVIEW_INTERRUPTION_CHANCE = 0.1

/** DERIVED_FROM_TZ_SPEC: сколько недель хранить id выполненных операций (раздел 17.4 ТЗ). */
export const OPERATION_TTL_WEEKS = 6

/** DERIVED_FROM_TZ_SPEC: сколько событий разыгрывается на старте недели (раздел 9 ТЗ) — случайно 2–3. */
export const WEEK_START_EVENTS_MIN = 2
export const WEEK_START_EVENTS_MAX = 3

/** DERIVED_FROM_TZ_SPEC: веса Detection Probability. В интерфейс не выводятся. */
export const DETECTION_WEIGHTS = {
  base: 0.12,
  strictness: 0.0035,
  format: { hr: 0.05, tech: 0.12, panel: 0.18, chat: -0.02 } as Record<InterviewFormat, number>,
  speed: 0.1,
  contradiction: 0.28,
  model: 0.16,
  meatProxyPerLevel: 0.025,
  participation: 0.22,
  hiddenRelief: 0.06,
  min: 0.02,
  max: 0.92,
}

export const AI_POLICY_USAGE_CAP: Record<AiPolicy, number> = {
  strict: 0,
  conditional: 0.8,
  native: 1,
}

export const VIBE_REELS: Record<VibeOutcome, [VibeSymbol, VibeSymbol, VibeSymbol]> = {
  critical_success: ['SUCCESS', 'SUCCESS', 'SUCCESS'],
  good: ['SUCCESS', 'НУ ПОЧТИ', 'IT WORKS ON MY MACHINE'],
  partial: ['НУ ПОЧТИ', 'ПРОВЕРЬ КОД', 'SUCCESS'],
  with_errors: ['ПРОВЕРЬ КОД', 'СИНТАКСИС ПОКИНУЛ ЧАТ', 'НУ ПОЧТИ'],
  workslop: ['WORKSLOP', 'WORKSLOP', '500 TOKENS LEFT'],
  total_fail: ['ВЫГОРАНИЕ++', 'СИНТАКСИС ПОКИНУЛ ЧАТ', '500 TOKENS LEFT'],
}

export const VIBE_QUALITY: Record<VibeOutcome, number> = {
  critical_success: 1.15,
  good: 1,
  partial: 0.82,
  with_errors: 0.62,
  workslop: 0.35,
  total_fail: 0.15,
}

export const STRATEGY_IDS = [
  'idle',
  'single_regular',
  'ai_native_multi',
  'overwork',
  'saas_focus',
  'balanced',
  'joke_hunter',
  'meat_proxy_max',
] as const

export type StrategyId = (typeof STRATEGY_IDS)[number]

export const INDUSTRIES = [
  'доставка еды',
  'корпоративные порталы',
  'финтех',
  'медтех',
  'логистика',
  'образование',
  'реклама',
  'госуслуги',
  'игры',
  'недвижимость',
] as const

export const NAME_PARTS = {
  prefixes: ['Нейро', 'Промпт', 'Мясо', 'Кринж', 'Син', 'Токен', 'Вайб', 'Дед'],
  cores: ['Бублик', 'Клауд', 'Софт', 'Лабс', 'Групп', 'Системс', 'Холдинг'],
  suffixes: ['AI', 'GPT', 'Про', '360', 'Лаб'],
} as const
