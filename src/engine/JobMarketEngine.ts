import {
  CORPORATE_TRAITS,
  INDUSTRIES,
  JOB_MIX,
  JOKE_OUTCOME_WEIGHTS,
  MARKET_SIZE,
  NAME_PARTS,
  REQUIRED_COMPANY_NAMES,
  REQUIRED_JOB_TITLES,
  SALARY_BANDS,
} from './config'
import { roundCents } from './money'
import type { Rng } from './rng'
import type {
  AiPolicy,
  Company,
  HourModel,
  JobCategory,
  JokeOutcome,
  SkillId,
  Skills,
  Vacancy,
} from './types'

const JOKE_TITLES = new Set<string>([
  'Senior Prompt Engineer с опытом 40 лет',
  'Специалист, который научит ИИ чувствовать корпоративную боль',
  'Сотрудник «просто быть на связи 24/7»',
  'Человек на бесплатный проект как тестовое',
  'Работник в условиях отсутствия бюджета',
  'Специалист «зарплата конкурентная, но конкурент пока не найден»',
  'Сотрудник с оплатой после IPO',
  'Получатель зарплаты купонами на шаурму',
])

const AI_TITLES = new Set<string>([
  'AI-разработчик',
  'Оператор агентов',
  'Инженер промптов',
  'Оркестратор моделей',
  'Специалист по автоматизации',
])

function band(rng: Rng, range: readonly [number, number]): number {
  return roundCents(rng.float(range[0], range[1]))
}

function categoryOf(title: string): JobCategory {
  if (JOKE_TITLES.has(title)) return 'joke'
  if (AI_TITLES.has(title)) return 'ai_native'
  return 'regular'
}

export function traitById(id: string) {
  return CORPORATE_TRAITS.find((trait) => trait.id === id) ?? CORPORATE_TRAITS[0]
}

export function createCompanyPool(rng: Rng): Company[] {
  const canonical: Company[] = REQUIRED_COMPANY_NAMES.map((name, index) => {
    const trait = CORPORATE_TRAITS[index % CORPORATE_TRAITS.length]
    const financialHealth = 0.35 + ((index * 17) % 60) / 100
    const policy: AiPolicy = index % 5 === 0 ? 'strict' : index % 2 === 0 ? 'conditional' : 'native'
    return {
      id: `co-${index}`,
      name,
      industry: INDUSTRIES[index % INDUSTRIES.length],
      description: `${name} работает в отрасли «${INDUSTRIES[index % INDUSTRIES.length]}». ${trait.text}`,
      financialHealth,
      aiPolicy: policy,
      bureaucracy: clampStat(20 + (index * 13) % 70 + trait.bureaucracyAdd),
      remote: (index * 19) % 100,
      meetingsPerWeek: 2 + (index % 5),
      managerStrictness: clampStat(25 + (index * 11) % 60 + trait.strictnessAdd),
      fireProbability: 0.015 + (index % 5) * 0.008,
      reputation: 30 + (index * 7) % 50,
      culture: trait.text,
      absurdity: 15 + (index * 9) % 80,
      traitId: trait.id,
      canonical: true,
    }
  })
  const generated: Company[] = []
  for (let i = 0; i < 6; i += 1) {
    const trait = rng.pick(CORPORATE_TRAITS)
    const name = `${rng.pick(NAME_PARTS.prefixes)}${rng.pick(NAME_PARTS.cores)} ${rng.pick(NAME_PARTS.suffixes)}`
    generated.push({
      id: `gen-${i}-${rng.int(10_000)}`,
      name,
      industry: rng.pick(INDUSTRIES),
      description: `Процедурная контора. ${trait.text}`,
      financialHealth: rng.float(0.2, 0.95),
      aiPolicy: rng.pick(['strict', 'conditional', 'native'] as const),
      bureaucracy: clampStat(rng.int(80) + trait.bureaucracyAdd),
      remote: rng.int(100),
      meetingsPerWeek: 1 + rng.int(6),
      managerStrictness: clampStat(rng.int(70) + trait.strictnessAdd),
      fireProbability: rng.float(0.01, 0.06),
      reputation: rng.int(80),
      culture: trait.text,
      absurdity: rng.int(100),
      traitId: trait.id,
      canonical: false,
    })
  }
  return [...canonical, ...generated]
}

function clampStat(value: number): number {
  return Math.max(0, Math.min(100, value))
}

function requirementsFor(category: JobCategory, title: string): Partial<Skills> {
  const set = (partial: Partial<Record<SkillId, number>>): Partial<Skills> => partial
  if (category === 'joke') return set({ communication: 5 })
  if (title === 'Младший разработчик' || title === 'Специалист техподдержки') {
    return set({ programming: 12, communication: 10 })
  }
  if (title === 'Аналитик отчётности') return set({ analytics: 28, domain: 20 })
  if (title === 'Менеджер проектов') return set({ management: 30, communication: 28 })
  if (title === 'Инженер по интеграциям' || title === 'Разработчик внутренних сервисов') {
    return set({ programming: 40, domain: 30 })
  }
  if (title === 'Инженер сопровождения') return set({ programming: 22, communication: 18 })
  if (category === 'ai_native') {
    return set({ prompting: 22, evaluation: 16, automation: 14 })
  }
  return set({ programming: 34, analytics: 24 })
}

function salaryFor(rng: Rng, category: JobCategory, title: string, joke?: JokeOutcome): number {
  if (joke === 'scam') return 0
  if (joke === 'dubious') return band(rng, SALARY_BANDS.jokeDubious)
  if (joke === 'absurd_good') return band(rng, SALARY_BANDS.jokeAbsurd)
  if (category === 'ai_native') {
    if (title === 'Оркестратор моделей') return band(rng, SALARY_BANDS.aiAdvanced)
    if (title === 'AI-разработчик' || title === 'Специалист по автоматизации') return band(rng, SALARY_BANDS.aiMid)
    return band(rng, SALARY_BANDS.aiStart)
  }
  if (title === 'Младший разработчик' || title === 'Специалист техподдержки' || title === 'Инженер сопровождения') {
    return band(rng, SALARY_BANDS.regularSimple)
  }
  if (title === 'Инженер по интеграциям' || title === 'Разработчик внутренних сервисов' || title === 'Менеджер проектов') {
    return band(rng, SALARY_BANDS.regularHigh)
  }
  return band(rng, SALARY_BANDS.regularQualified)
}

function rollCategory(rng: Rng): JobCategory {
  const roll = rng.next()
  if (roll < JOB_MIX.regular) return 'regular'
  if (roll < JOB_MIX.regular + JOB_MIX.ai_native) return 'ai_native'
  return 'joke'
}

function rollJoke(rng: Rng): JokeOutcome {
  const roll = rng.next()
  if (roll < JOKE_OUTCOME_WEIGHTS.scam) return 'scam'
  if (roll < JOKE_OUTCOME_WEIGHTS.scam + JOKE_OUTCOME_WEIGHTS.dubious) return 'dubious'
  return 'absurd_good'
}

function titlesFor(category: JobCategory): readonly string[] {
  return REQUIRED_JOB_TITLES.filter((title) => categoryOf(title) === category)
}

export function generateMarket(rng: Rng, week: number, companies: Company[]): Vacancy[] {
  const vacancies: Vacancy[] = []
  for (let index = 0; index < MARKET_SIZE; index += 1) {
    const category = rollCategory(rng)
    const titles = titlesFor(category)
    const title = rng.pick(titles)
    const company = rng.pick(companies)
    const jokeOutcome = category === 'joke' ? rollJoke(rng) : undefined
    const hourModel: HourModel = category === 'ai_native' ? 'ai_native' : 'regular'
    const aiPolicy: AiPolicy =
      category === 'ai_native' ? 'native' : category === 'joke' ? company.aiPolicy : company.aiPolicy
    const hours =
      category === 'ai_native' ? 24 + rng.int(12) : category === 'joke' ? 8 + rng.int(20) : 32 + rng.int(14)
    vacancies.push({
      id: `vac-${week}-${index}-${rng.int(1_000_000)}`,
      companyId: company.id,
      companyName: company.name,
      title,
      category,
      aiPolicy,
      hourModel,
      salaryCents: salaryFor(rng, category, title, jokeOutcome),
      contractHours: hours,
      meetingsPerWeek: category === 'ai_native' ? 1 + rng.int(3) : company.meetingsPerWeek,
      requirements: requirementsFor(category, title),
      jokeOutcome,
      interviewFormat: rng.pick(['hr', 'tech', 'panel', 'chat'] as const),
      blurb:
        category === 'joke'
          ? `${company.name} обещает вайб. ${title}.`
          : `${company.name} ищет: ${title}. ${company.culture}`,
      absurdity: category === 'joke' ? 70 + rng.int(30) : company.absurdity,
      traitId: company.traitId,
    })
  }
  return vacancies
}

export function categoryShare(vacancies: { category: JobCategory }[]): Record<JobCategory, number> {
  const total = vacancies.length || 1
  const count = { regular: 0, ai_native: 0, joke: 0 }
  for (const vacancy of vacancies) count[vacancy.category] += 1
  return {
    regular: count.regular / total,
    ai_native: count.ai_native / total,
    joke: count.joke / total,
  }
}
