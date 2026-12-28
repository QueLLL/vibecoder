import { describe, expect, it } from 'vitest'
import { MEME_PACK_LINES } from '../engine/config'
import { EVENT_DEFS } from './events'

const CATEGORIES = new Set([
  'ai_error',
  'workslop',
  'deadline',
  'meetings',
  'firing',
  'burnout',
  'expenses',
  'tech_debt',
  'scam',
  'corporate',
  'opportunity',
  'reputation',
  'life',
  'meme',
])

const POLARITIES = new Set(['positive', 'negative', 'mixed', 'neutral'])
const PACKS = new Set(['base', 'extended', 'meme'])

const SKILL_IDS = new Set([
  'programming',
  'analytics',
  'communication',
  'management',
  'domain',
  'prompting',
  'evaluation',
  'automation',
  'agents',
  'integrations',
  'mcp',
  'orchestration',
])

const REPUTATION_AXES = new Set(['professional', 'employerTrust', 'aiCommunity', 'publicFame', 'saas'])

const EFFECT_TYPES = new Set([
  'cash',
  'debt',
  'stress',
  'energy',
  'fatigue',
  'strength',
  'skill',
  'reputation',
  'tokens',
  'manager',
  'fireRisk',
  'techDebt',
  'hoursTax',
  'flag',
  'notify',
  'chain',
])

function expectedIds(prefix: string, from: number, to: number): string[] {
  const ids: string[] = []
  for (let index = from; index <= to; index += 1) {
    ids.push(`${prefix}_${String(index).padStart(2, '0')}`)
  }
  return ids
}

const EXPECTED_IDS = [...expectedIds('BASE', 1, 52), ...expectedIds('EXT', 1, 21), ...expectedIds('MEME', 22, 41)]

function isEffectValid(effect: unknown): boolean {
  if (typeof effect !== 'object' || effect === null) return false
  const record = effect as Record<string, unknown>
  if (typeof record.type !== 'string' || !EFFECT_TYPES.has(record.type)) return false
  const isInt = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value)
  switch (record.type) {
    case 'cash':
    case 'debt':
      return isInt(record.cents)
    case 'stress':
    case 'energy':
    case 'fatigue':
    case 'strength':
    case 'tokens':
    case 'manager':
    case 'techDebt':
      return isInt(record.delta)
    case 'fireRisk':
      return typeof record.delta === 'number'
    case 'skill':
      return typeof record.skill === 'string' && SKILL_IDS.has(record.skill) && isInt(record.delta)
    case 'reputation':
      return typeof record.axis === 'string' && REPUTATION_AXES.has(record.axis) && isInt(record.delta)
    case 'hoursTax':
      return isInt(record.hours) && (record.hours as number) > 0
    case 'flag':
      return typeof record.key === 'string' && record.key.length > 0 && typeof record.value === 'boolean'
    case 'notify':
      return typeof record.text === 'string' && record.text.length > 0
    case 'chain':
      return typeof record.eventId === 'string' && record.eventId.length > 0
    default:
      return false
  }
}

describe('EVENT_DEFS', () => {
  it('в паке не меньше 93 событий', () => {
    expect(EVENT_DEFS.length).toBeGreaterThanOrEqual(93)
  })

  it('все id уникальны', () => {
    expect(new Set(EVENT_DEFS.map((def) => def.id)).size).toBe(EVENT_DEFS.length)
  })

  it('наборы id ровно BASE_01..BASE_52, EXT_01..EXT_21, MEME_22..MEME_41', () => {
    expect([...EVENT_DEFS.map((def) => def.id)].sort()).toEqual([...EXPECTED_IDS].sort())
  })

  it('counts по pack: base=52, extended=21, meme=20', () => {
    const counts = { base: 0, extended: 0, meme: 0 } as Record<string, number>
    for (const def of EVENT_DEFS) counts[def.pack] += 1
    expect(counts.base).toBe(52)
    expect(counts.extended).toBe(21)
    expect(counts.meme).toBe(20)
  })

  it('поля каждого события заполнены и валидны', () => {
    for (const def of EVENT_DEFS) {
      expect(def.title.trim().length, def.id).toBeGreaterThan(0)
      expect(def.description.trim().length, def.id).toBeGreaterThan(0)
      expect(CATEGORIES.has(def.category), def.id).toBe(true)
      expect(POLARITIES.has(def.polarity), def.id).toBe(true)
      expect(PACKS.has(def.pack), def.id).toBe(true)
      expect(def.probability, def.id).toBeGreaterThanOrEqual(0.05)
      expect(def.probability, def.id).toBeLessThanOrEqual(0.9)
      expect(Number.isInteger(def.cooldown), def.id).toBe(true)
      expect(def.cooldown, def.id).toBeGreaterThanOrEqual(2)
      expect(Array.isArray(def.consequences), def.id).toBe(true)
      expect(def.consequences.length, def.id).toBeGreaterThanOrEqual(1)
      expect(def.hiddenMetrics.length, def.id).toBeGreaterThanOrEqual(1)
      expect(def.hiddenMetrics.length, def.id).toBeLessThanOrEqual(2)
      for (const metric of def.hiddenMetrics) expect(metric.length, def.id).toBeGreaterThan(0)
    }
  })

  it('эффекты в consequences валидны', () => {
    for (const def of EVENT_DEFS) {
      for (const effect of def.consequences) expect(isEffectValid(effect), `${def.id}`).toBe(true)
    }
  })

  it('choices: 1–3 варианта с непустым label и валидными эффектами', () => {
    for (const def of EVENT_DEFS) {
      expect(Array.isArray(def.choices), def.id).toBe(true)
      expect(def.choices.length, def.id).toBeGreaterThanOrEqual(1)
      expect(def.choices.length, def.id).toBeLessThanOrEqual(3)
      const choiceIds = new Set<string>()
      for (const choice of def.choices) {
        expect(choice.id.length, def.id).toBeGreaterThan(0)
        choiceIds.add(choice.id)
        expect(choice.label.trim().length, `${def.id}:${choice.id}`).toBeGreaterThan(0)
        expect(Array.isArray(choice.effects), `${def.id}:${choice.id}`).toBe(true)
        for (const effect of choice.effects) expect(isEffectValid(effect), `${def.id}:${choice.id}`).toBe(true)
      }
      expect(choiceIds.size, def.id).toBe(def.choices.length)
    }
  })

  it('хотя бы у половины событий 2–3 выбора', () => {
    const withChoices = EVENT_DEFS.filter((def) => def.choices.length >= 2).length
    expect(withChoices).toBeGreaterThanOrEqual(EVENT_DEFS.length / 2)
  })

  it('chainNextId ссылается на существующее событие', () => {
    const ids = new Set(EVENT_DEFS.map((def) => def.id))
    for (const def of EVENT_DEFS) {
      if (def.chainNextId !== undefined) expect(ids.has(def.chainNextId), def.id).toBe(true)
    }
  })

  it('минимум 3 события с conditions и минимум 3 с chainNextId', () => {
    expect(EVENT_DEFS.filter((def) => def.conditions !== undefined).length).toBeGreaterThanOrEqual(3)
    expect(EVENT_DEFS.filter((def) => def.chainNextId !== undefined).length).toBeGreaterThanOrEqual(3)
  })

  it('продолжения цепочек сидят на флаге chain:<id> предшественника', () => {
    for (const def of EVENT_DEFS) {
      const flag = def.conditions?.flag
      if (flag !== undefined && flag.startsWith('chain:')) {
        const previousId = flag.slice('chain:'.length)
        const previous = EVENT_DEFS.find((item) => item.id === previousId)
        expect(previous, def.id).toBeDefined()
        expect(previous?.chainNextId, def.id).toBe(def.id)
      }
    }
  })

  it('BASE_01 — вступительное событие без условий', () => {
    const intro = EVENT_DEFS.find((def) => def.id === 'BASE_01')
    expect(intro).toBeDefined()
    expect(intro?.conditions).toBeUndefined()
  })

  it('все 12 строк мемного пака использованы дословно в мемных событиях', () => {
    const memeText = EVENT_DEFS.filter((def) => def.pack === 'meme')
      .map((def) => `${def.title} ${def.description}`)
      .join('\n')
    for (const line of MEME_PACK_LINES) {
      expect(memeText.includes(line), line).toBe(true)
    }
  })
})
