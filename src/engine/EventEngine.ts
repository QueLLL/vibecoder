import type { GameEventDef, GameState, InboxEvent, ReputationAxis } from './types'
import { createRng, hashSeed, type Rng } from './rng'
import { clamp, formatDollars } from './money'
import { SKILL_LABELS, WEEK_START_EVENTS_MAX, WEEK_START_EVENTS_MIN } from './config'

export function eventEligible(def: GameEventDef, state: GameState): boolean {
  const condition = def.conditions
  if ((state.eventCooldowns[def.id] ?? 0) > state.week) return false
  if (!condition) return true
  if (condition.minWeek !== undefined && state.week < condition.minWeek) return false
  if (condition.maxWeek !== undefined && state.week > condition.maxWeek) return false
  if (condition.minStress !== undefined && state.stress < condition.minStress) return false
  if (condition.maxStress !== undefined && state.stress > condition.maxStress) return false
  if (condition.minEnergy !== undefined && state.energy < condition.minEnergy) return false
  if (condition.maxEnergy !== undefined && state.energy > condition.maxEnergy) return false
  if (condition.minFatigue !== undefined && state.fatigue < condition.minFatigue) return false
  if (condition.minContracts !== undefined && state.contracts.length < condition.minContracts) return false
  if (condition.maxContracts !== undefined && state.contracts.length > condition.maxContracts) return false
  if (condition.hasSaas !== undefined && state.saas.some((item) => !item.sold) !== condition.hasSaas) return false
  if (condition.hasJob !== undefined && (state.contracts.length > 0) !== condition.hasJob) return false
  if (condition.minMeatProxy !== undefined && state.meatProxy < condition.minMeatProxy) return false
  if (condition.flag && !state.flags[condition.flag]) return false
  if (condition.minCashCents !== undefined && state.cashCents < condition.minCashCents) return false
  if (condition.maxCashCents !== undefined && state.cashCents > condition.maxCashCents) return false
  if (condition.minHidden && (state.hidden[condition.minHidden.key] ?? 0) < condition.minHidden.value) return false
  return true
}

function shuffle<T>(items: T[], rng: Rng): T[] {
  const bag = [...items]
  for (let index = bag.length - 1; index > 0; index -= 1) {
    const swap = rng.int(index + 1)
    const current = bag[index]
    bag[index] = bag[swap]
    bag[swap] = current
  }
  return bag
}

/** На старте недели случайно 2–3 истории: DERIVED_FROM_TZ_SPEC, чтобы события рассказывали историю, а не стирали кампанию. */
export function rollInbox(state: GameState, rng: Rng, defs: GameEventDef[]): InboxEvent[] {
  const rolled: InboxEvent[] = []
  const ordered = shuffle(defs, rng)
  const chained = ordered.filter((def) => def.conditions?.flag?.startsWith('chain:') && eventEligible(def, state))
  const regular = ordered.filter((def) => !def.conditions?.flag?.startsWith('chain:'))
  // Цель недели (2–3) берём из отдельного потока от seed+week: основной rng недели не сдвигается.
  const target = createRng(hashSeed(state.seed * 31 + state.week, 0x5eed)).intRange(
    WEEK_START_EVENTS_MIN,
    WEEK_START_EVENTS_MAX,
  )
  for (const def of [...chained, ...regular]) {
    if (rolled.length >= WEEK_START_EVENTS_MAX) break
    if (!eventEligible(def, state)) continue
    // Событие, ждущее реакции игрока во входящих, второй раз не разыгрывается.
    if (state.inbox.some((item) => item.eventId === def.id)) continue
    const forced = def.conditions?.flag?.startsWith('chain:')
    if (!forced && !rng.chance(def.probability)) continue
    rolled.push({
      instanceId: `ev-${state.week}-${def.id}-${rng.int(1_000_000)}`,
      eventId: def.id,
      weekQueued: state.week,
      choiceId: null,
    })
  }
  // Подходящих событий меньше цели — выходим с меньшим числом, пустых слотов не делаем.
  return rolled.slice(0, target)
}

export function applyEventEffects(state: GameState, def: GameEventDef, choiceId: string | null): GameState {
  const choice = def.choices.find((item) => item.id === choiceId) ?? def.choices[0]
  const effects = [...def.consequences, ...(choice?.effects ?? [])]
  let next: GameState = {
    ...state,
    skills: { ...state.skills },
    reputation: { ...state.reputation },
    flags: { ...state.flags },
    hidden: { ...state.hidden },
    contracts: state.contracts.map((contract) => ({ ...contract })),
    saas: state.saas.map((product) => ({ ...product })),
    notifications: [...state.notifications],
  }
  for (const metric of def.hiddenMetrics) {
    next.hidden[metric] = (next.hidden[metric] ?? 0) + 1
  }
  for (const effect of effects) {
    switch (effect.type) {
      case 'cash':
        next.cashCents += effect.cents
        break
      case 'debt':
        next.debtsCents = Math.max(0, next.debtsCents + effect.cents)
        break
      case 'stress':
        next.stress = clamp(next.stress + effect.delta, 0, 100)
        break
      case 'energy':
        next.energy = clamp(next.energy + effect.delta, 0, 100)
        break
      case 'fatigue':
        next.fatigue = clamp(next.fatigue + effect.delta, 0, 120)
        break
      case 'strength':
        next.strength = clamp(next.strength + effect.delta, 0, 100)
        break
      case 'skill':
        next.skills = {
          ...next.skills,
          [effect.skill]: clamp(next.skills[effect.skill] + effect.delta, 0, 100),
        }
        break
      case 'reputation':
        next.reputation = {
          ...next.reputation,
          [effect.axis]: clamp(next.reputation[effect.axis] + effect.delta, 0, 100),
        }
        break
      case 'tokens':
        next.tokenBalance = Math.max(0, next.tokenBalance + effect.delta)
        break
      case 'manager':
        next.contracts = next.contracts.map((contract) => ({
          ...contract,
          managerRelation: clamp(contract.managerRelation + effect.delta, 0, 100),
        }))
        break
      case 'fireRisk':
        next.contracts = next.contracts.map((contract) => ({
          ...contract,
          fireRisk: clamp(contract.fireRisk + effect.delta, 0.005, 0.4),
        }))
        break
      case 'techDebt':
        next.saas = next.saas.map((product) => ({
          ...product,
          techDebt: clamp(product.techDebt + effect.delta, 0, 200),
        }))
        break
      case 'hoursTax':
        next.weekHourPenalty += effect.hours
        break
      case 'flag':
        next.flags = { ...next.flags, [effect.key]: effect.value }
        break
      case 'notify':
        next.notifications = [{ id: `n-${def.id}-${effect.text.slice(0, 12)}`, text: effect.text, week: next.week }, ...next.notifications]
        break
      case 'chain':
        next.flags = { ...next.flags, [`chain:${effect.eventId}`]: true }
        break
      default:
        break
    }
  }
  if (def.chainNextId) {
    next.flags = { ...next.flags, [`chain:${def.chainNextId}`]: true }
  }
  next.eventCooldowns = { ...next.eventCooldowns, [def.id]: next.week + def.cooldown }
  if (next.cashCents < 0) {
    next.debtsCents += -next.cashCents
    next.cashCents = 0
  }
  return next
}

const REPUTATION_LABELS: Record<ReputationAxis, string> = {
  professional: 'профессионализм',
  employerTrust: 'доверие работодателей',
  aiCommunity: 'AI-сообщество',
  publicFame: 'публичная известность',
  saas: 'SaaS-репутация',
}

function signedInt(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`
}

function signedMoney(cents: number): string {
  return cents >= 0 ? `+${formatDollars(cents)}` : formatDollars(cents)
}

/** «Что произойдёт» — человекочитаемые последствия события и варианта реакции (ТЗ 9.3). */
export function describeEventEffects(def: GameEventDef, choiceId: string | null): string[] {
  const choice = def.choices.find((item) => item.id === choiceId) ?? def.choices[0]
  const effects = [...def.consequences, ...(choice?.effects ?? [])]
  const lines: string[] = []
  for (const effect of effects) {
    switch (effect.type) {
      case 'cash':
        lines.push(`Деньги: ${signedMoney(effect.cents)}`)
        break
      case 'debt':
        lines.push(`Долг: ${signedMoney(effect.cents)}`)
        break
      case 'stress':
        lines.push(`Стресс: ${signedInt(effect.delta)}`)
        break
      case 'energy':
        lines.push(`Энергия: ${signedInt(effect.delta)}`)
        break
      case 'fatigue':
        lines.push(`Усталость: ${signedInt(effect.delta)}`)
        break
      case 'strength':
        lines.push(`Сила: ${signedInt(effect.delta)}`)
        break
      case 'skill':
        lines.push(`Навык «${SKILL_LABELS[effect.skill]}»: ${signedInt(effect.delta)}`)
        break
      case 'reputation':
        lines.push(`Репутация «${REPUTATION_LABELS[effect.axis]}»: ${signedInt(effect.delta)}`)
        break
      case 'tokens':
        lines.push(`Токены: ${signedInt(effect.delta)}`)
        break
      case 'manager':
        lines.push(`Отношение менеджера: ${signedInt(effect.delta)}`)
        break
      case 'fireRisk':
        lines.push(`Риск увольнения: ${signedInt(Math.round(effect.delta * 100))} п.п.`)
        break
      case 'techDebt':
        lines.push(`Техдолг: ${signedInt(effect.delta)}`)
        break
      case 'hoursTax':
        lines.push(`Часы следующей недели: −${effect.hours}`)
        break
      case 'notify':
        lines.push(effect.text)
        break
      default:
        break
    }
  }
  return lines
}
