import { describe, expect, it } from 'vitest'
import { EVENT_DEFS } from '../content/events'
import { migrateSave } from '../persistence/save'
import { describeEventEffects, eventEligible, rollInbox } from './EventEngine'
import {
  advanceWeek,
  applyMaxRiskDismissals,
  createInitialState,
  inboxView,
  jobRiskInput,
  resolveInboxEvent,
} from './GameEngine'
import { computeJobRisk } from './RiskEngine'
import { SCHEMA_VERSION } from './config'
import { createRng } from './rng'
import type { Contract, GameEventDef, GameState } from './types'

function makeContract(overrides: Partial<Contract> = {}): Contract {
  return {
    id: 'contract-test',
    companyId: 'company-test',
    companyName: 'ООО «Рога и Промпты»',
    title: 'Младший разработчик',
    category: 'regular',
    aiPolicy: 'conditional',
    hourModel: 'regular',
    baseSalaryCents: 150_000_00,
    openingSalaryCents: 150_000_00,
    contractHours: 40,
    meetingsPerWeek: 2,
    meetingDurationHours: 1,
    earlyMeetings: false,
    requirements: { programming: 20 },
    bureaucracy: 10,
    managerStrictness: 10,
    managerRelation: 70,
    fireRisk: 0,
    financialHealth: 0.8,
    weeksEmployed: 0,
    probationWeeks: 0,
    traitId: 'flat',
    reviewMult: 1,
    weeklyFatigue: 2,
    weeklyEnergy: -2,
    coordinationExtra: 1,
    hourMult: 1,
    contextNote: 'Тестовый контракт',
    penaltyCents: 0,
    noShow: false,
    probationFailed: false,
    terminated: false,
    lastPerformance: 1,
    ...overrides,
  }
}

/** Контракт детерминированно переживает закрытие недели: fireRisk 0, probationWeeks 0. */
function stateWithContract(seed = 11): GameState {
  const base = createInitialState(seed)
  const { state } = advanceWeek({ ...base, contracts: [makeContract()] })
  return state
}

function counters(overrides: Partial<GameState['weeklyTaskOutcomes'][string]> = {}) {
  return {
    overdueTasks: 0,
    failedTasks: 0,
    doneWithErrors: 0,
    workslopCases: 0,
    spentHours: 40,
    standardHours: 40,
    completedEarly: false,
    ...overrides,
  }
}

describe('События начала недели (ТЗ 9)', () => {
  it('генерируются на старте новой недели и отдаются модалке с «Что произойдёт» по каждому варианту', () => {
    // seed 11: на старте недели 2 rollInbox даёт ровно одно новое событие — EXT_12.
    const week2 = stateWithContract(11)
    // Непродуманное intro-событие переехало из недели 1 без применения.
    expect(week2.inbox.some((item) => item.instanceId === 'intro-11')).toBe(true)

    const rolled = week2.inbox.filter((item) => item.instanceId !== 'intro-11')
    expect(rolled).toHaveLength(1)
    expect(rolled[0]!.weekQueued).toBe(2)

    const entries = inboxView(week2)
    expect(entries).toHaveLength(week2.inbox.length)
    expect(entries.map((entry) => entry.title)).toContain('Workslop доехал до клиента')
    for (const entry of entries.filter((item) => item.item.instanceId !== 'intro-11')) {
      expect(entry.choices.length).toBeGreaterThan(0)
      expect(entry.choices.every((choice) => choice.effectLines.length > 0)).toBe(true)
    }
  })

  it('на старте недели выходит ровно одно событие (seed 424242)', () => {
    let state: GameState = { ...createInitialState(424242), contracts: [makeContract()] }
    const perWeek: number[] = []
    for (let step = 0; step < 8; step += 1) {
      const { state: next } = advanceWeek(state)
      perWeek.push(next.inbox.filter((item) => item.weekQueued === next.week).length)
      state = next
    }
    expect(perWeek.every((count) => count === 1)).toBe(true)
  })

  it('выбор реакции применяет последствия сразу и ровно один раз', () => {
    const base = createInitialState(11)
    const intro = base.inbox[0]
    expect(intro.eventId).toBe('BASE_01')

    const chosen = resolveInboxEvent(base, intro.instanceId, 'vibe')
    expect(chosen.skills.prompting).toBe(base.skills.prompting + 2)
    expect(chosen.stress).toBe(base.stress + 2)
    expect(chosen.inbox).toHaveLength(0)
    expect(chosen.processedEventIds).toEqual([intro.instanceId])
    expect(chosen.weekAppliedEvents).toEqual([
      { id: 'BASE_01', title: 'День первый: миллион не сам себя заработает', choiceId: 'vibe' },
    ])

    // ТЗ 9.4: повторное применение того же instanceId — no-op.
    expect(resolveInboxEvent(chosen, intro.instanceId, 'vibe')).toBe(chosen)
    expect(resolveInboxEvent(chosen, 'missing-instance', 'vibe')).toBe(chosen)
  })

  it('применённые за неделю события попадают в отчёт недели и сбрасываются', () => {
    const base = createInitialState(11)
    const intro = base.inbox[0]
    const chosen = resolveInboxEvent(base, intro.instanceId, 'plan')
    expect(chosen.flags.planMade).toBe(true)

    const { state, report } = advanceWeek({ ...chosen, contracts: [makeContract()] })
    expect(report.events).toEqual([
      { id: 'BASE_01', title: 'День первый: миллион не сам себя заработает', choiceId: 'plan' },
    ])
    expect(state.weekAppliedEvents).toEqual([])
  })

  it('пропуск реакции ничего не применяет: событие переезжает в новую неделю без двойного срабатывания', () => {
    const base = createInitialState(11)
    const { state: week2 } = advanceWeek({ ...base, contracts: [makeContract()] })

    // intro остался во входящих, эффекты BASE_01 не применялись.
    expect(week2.inbox.some((item) => item.instanceId === 'intro-11')).toBe(true)
    expect(week2.skills.prompting).toBe(base.skills.prompting)
    expect(week2.flags.planMade).toBeUndefined()
    expect(week2.lastReport?.events).toEqual([])

    // В новой неделе событие применяется один раз.
    const resolved = resolveInboxEvent(week2, 'intro-11', 'plan')
    expect(resolved.flags.planMade).toBe(true)
    expect(resolved.processedEventIds).toContain('intro-11')
  })

  it('rollInbox не разыгрывает повторно событие, которое уже ждёт реакции', () => {
    const def = EVENT_DEFS.find((item) => item.id === 'BASE_02')
    expect(def).toBeDefined()
    const state: GameState = {
      ...createInitialState(5),
      inbox: [{ instanceId: 'pending-1', eventId: def!.id, weekQueued: 1, choiceId: null }],
    }
    const rolled = rollInbox(state, createRng(42), [def!])
    expect(rolled).toHaveLength(0)
  })

  it('describeEventEffects объясняет последствия словами из движка', () => {
    const introDef = EVENT_DEFS.find((item) => item.id === 'BASE_01')!
    const lines = describeEventEffects(introDef, 'vibe')
    expect(lines).toContain('Кампания началась. Цель: $1 000 000 чистого капитала.')
    expect(lines).toContain('Навык «Промптинг»: +2')
    expect(lines).toContain('Стресс: +2')
  })

  it('контекст: события про работу не выпадают без работы, про SaaS — без продукта', () => {
    const jobIds = EVENT_DEFS.filter((def) => def.conditions?.hasJob === true).map((def) => def.id)
    const saasIds = EVENT_DEFS.filter((def) => def.conditions?.hasSaas === true).map((def) => def.id)
    expect(jobIds.length).toBeGreaterThanOrEqual(40)
    expect(saasIds.length).toBeGreaterThanOrEqual(4)

    const withoutJob = createInitialState(7)
    for (const id of [...jobIds, ...saasIds]) {
      const def = EVENT_DEFS.find((item) => item.id === id)!
      expect(eventEligible(def, withoutJob), `${id} без работы недоступен`).toBe(false)
    }

    const withJob = { ...createInitialState(7), contracts: [makeContract()] }
    const onlyJob = EVENT_DEFS.filter(
      (item) => item.conditions && Object.keys(item.conditions).length === 1 && item.conditions.hasJob === true,
    )
    expect(onlyJob.length).toBeGreaterThan(0)
    for (const def of onlyJob) {
      expect(eventEligible(def, withJob), `${def.id} с работой доступен`).toBe(true)
    }
  })
})

describe('Риск увольнения по каждой работе (ТЗ 10)', () => {
  it('считается независимо по каждому контракту, причины и подсказки приходят из RiskEngine', () => {
    const base = createInitialState(11)
    const state: GameState = {
      ...base,
      contracts: [makeContract({ id: 'c1' }), makeContract({ id: 'c2', managerRelation: 40, financialHealth: 0.3 })],
      weeklyTaskOutcomes: {
        c1: counters(),
        // 1 провал (22) + 2 с ошибками (16) + 1 workslop (14) + менеджер 40 и здоровье 30 (+25) = 77 → threatened.
        c2: counters({ failedTasks: 1, doneWithErrors: 2, workslopCases: 1 }),
      },
    }
    const r1 = computeJobRisk(jobRiskInput(state, state.contracts[0]))
    const r2 = computeJobRisk(jobRiskInput(state, state.contracts[1]))

    expect(r1.riskPercent).toBeLessThan(20)
    expect(r1.band).toBe('excellent')
    expect(r2.riskPercent).toBeGreaterThanOrEqual(60)
    expect(r2.riskPercent).toBeLessThan(80)
    expect(r2.band).toBe('threatened')
    expect(r2.reasons.length).toBeGreaterThan(0)
    expect(r2.tips.length).toBeGreaterThan(0)
  })

  it('риск 100 увольняет: контракт разорван, счётчик и заметка обновлены', () => {
    const base = createInitialState(11)
    const doomed = makeContract({ id: 'doom', companyName: 'ООО Обрыв' })
    const state: GameState = {
      ...base,
      contracts: [doomed],
      weeklyTaskOutcomes: { doom: counters({ failedTasks: 3, overdueTasks: 3, workslopCases: 2, doneWithErrors: 3 }) },
    }
    // Капы факторов: 3 провала (50) + 3 просрочки (30) + 2 workslop (28) + 3 с ошибками (24) = 132 → 100.
    const { state: firedState, fired } = applyMaxRiskDismissals(state)
    expect(fired).toEqual(['ООО Обрыв'])
    expect(firedState.contracts[0].terminated).toBe(true)
    expect(firedState.firedCount).toBe(1)
    expect(firedState.notifications.some((note) => note.text.includes('ООО Обрыв: риск увольнения достиг 100%'))).toBe(
      true,
    )
  })

  it('риск 100 на закрытии недели попадает в отчёт как увольнение', () => {
    const base = createInitialState(11)
    const state: GameState = {
      ...base,
      contracts: [makeContract({ id: 'doom', companyName: 'ООО Обрыв' })],
      weeklyTaskOutcomes: {
        doom: counters({ failedTasks: 3, overdueTasks: 3, workslopCases: 2, doneWithErrors: 3 }),
      },
    }
    const { state: next, report } = advanceWeek(state)
    expect(report.fired).toContain('ООО Обрыв')
    expect(next.firedCount).toBe(1)
    expect(next.contracts).toHaveLength(0)
  })
})

describe('Миграция сейвов на схему 4 (ТЗ 9, этап 4)', () => {
  it('схема 3 получает processedEventIds и weekAppliedEvents', () => {
    const legacy: Record<string, unknown> = { ...createInitialState(11), schemaVersion: 3 }
    delete legacy.processedEventIds
    delete legacy.weekAppliedEvents
    const blob = { schemaVersion: 3, state: legacy, ui: { screen: 'home', soundOn: true, reducedMotion: false } }
    const migrated = migrateSave(blob)
    expect(migrated).not.toBeNull()
    expect(migrated!.state.schemaVersion).toBe(SCHEMA_VERSION)
    expect(migrated!.state.processedEventIds).toEqual([])
    expect(migrated!.state.weekAppliedEvents).toEqual([])
  })

  it('цепочка 1→4 восстанавливает все поля этапа 4', () => {
    const legacy: Record<string, unknown> = { ...createInitialState(11), schemaVersion: 1 }
    delete legacy.processedOperationIds
    delete legacy.committedInterviewHours
    delete legacy.weekTasks
    delete legacy.committedTaskHours
    delete legacy.weeklyTaskOutcomes
    delete legacy.processedEventIds
    delete legacy.weekAppliedEvents
    const blob = { schemaVersion: 1, state: legacy, ui: { screen: 'home', soundOn: true, reducedMotion: false } }
    const migrated = migrateSave(blob)
    expect(migrated).not.toBeNull()
    expect(migrated!.state.schemaVersion).toBe(SCHEMA_VERSION)
    expect(migrated!.state.processedOperationIds).toEqual([])
    expect(migrated!.state.weekTasks).toEqual([])
    expect(migrated!.state.weeklyTaskOutcomes).toEqual({})
    expect(migrated!.state.processedEventIds).toEqual([])
    expect(migrated!.state.weekAppliedEvents).toEqual([])
  })
})

describe('Событие из контента проходит полный цикл (этап 4)', () => {
  it('вставленное во входящие событие применяется движком как обычное', () => {
    const base = createInitialState(11)
    const def: GameEventDef = EVENT_DEFS.find((item) => item.id === 'BASE_02')!
    const state: GameState = {
      ...base,
      inbox: [{ instanceId: 'ev-x-1', eventId: def.id, weekQueued: 1, choiceId: null }],
    }
    const resolved = resolveInboxEvent(state, 'ev-x-1', 'manual')
    expect(resolved.stress).toBe(base.stress + 4)
    expect(resolved.skills.evaluation).toBe(base.skills.evaluation + 2)
    expect(resolved.energy).toBe(base.energy - 5)
    expect(resolved.inbox).toHaveLength(0)
    expect(resolved.processedEventIds).toEqual(['ev-x-1'])
    expect(resolved.eventCooldowns.BASE_02).toBe(resolved.week + def.cooldown)
  })
})
