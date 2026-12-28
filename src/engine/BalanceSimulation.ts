import { SIM_HORIZON_WEEKS, SIM_RUNS_PER_STRATEGY, STRATEGY_IDS } from './config'
import type { StrategyId } from './config'
import { netWorthCents } from './FinanceEngine'
import {
  acceptOffer,
  advanceWeek,
  applyToVacancy,
  applyVibeRewards,
  beginVibe,
  createInitialState,
  declineOffer,
  evaluateTaskExecution,
  runInterviewStage,
  runTaskExecution,
  setInterviewStrategy,
  setMeatProxy,
  startSaas,
  updatePlan,
} from './GameEngine'
import { buildContractTaskQueue } from './SaasTasksEngine'
import type { GameState, InterviewStrategy, Vacancy, VibeTarget, WeekPlan } from './types'

/** Метрики одного прогона: 10 метрик из раздела 16 ТЗ. */
export interface RunMetrics {
  finalNetWorthCents: number
  victory: boolean
  bankruptcy: boolean
  endWeek: number
  peakStress: number
  burnouts: number
  firings: number
  maxContracts: number
  saasLaunched: number
  avgCashCents: number
}

/** Усреднённый итог по всем прогонам одной стратегии. */
export interface SimulationSummary {
  strategy: StrategyId
  runs: number
  victoryRate: number
  bankruptcyRate: number
  victories: number
  bankruptcies: number
  avgFinalNetWorthCents: number
  avgEndWeek: number
  minEndWeek: number
  maxEndWeek: number
  avgPeakStress: number
  avgBurnouts: number
  avgFirings: number
  avgMaxContracts: number
  avgSaasLaunched: number
  avgCashCents: number
  totalFinalNetWorthCents: number
  totalCashCents: number
  marketVacancies: number
  marketJokeVacancies: number
  invalidRuns: number
}

interface PolicyStep {
  state: GameState
  plan: Partial<WeekPlan>
}

type StrategyPolicy = (state: GameState) => PolicyStep

interface RunResult {
  metrics: RunMetrics
  cashSumCents: number
  valid: boolean
}

const isRegular = (vacancy: Vacancy) => vacancy.category === 'regular'
const isAiNative = (vacancy: Vacancy) => vacancy.category === 'ai_native'
const isJoke = (vacancy: Vacancy) => vacancy.category === 'joke'
const isNotJoke = (vacancy: Vacancy) => vacancy.category !== 'joke'

function interviewAll(
  state: GameState,
  matches: (vacancy: Vacancy) => boolean,
  strategy: InterviewStrategy,
  plan: Partial<WeekPlan>,
): GameState {
  for (const vacancy of state.market) {
    if (!matches(vacancy)) continue
    state = applyToVacancy(state, vacancy.id)
  }
  // План политики применяется до этапов: TimeBudget считает свободный остаток с этим планом.
  state = updatePlan(state, plan)
  const applications = state.applications
  for (const application of applications) {
    if (application.status !== 'applied') continue
    state = setInterviewStrategy(state, application.id, strategy)
    // Проходить этапы, пока следующий этап влезает в свободный остаток по TimeBudget.
    let next = runInterviewStage(state, application.id)
    while (next !== state) {
      state = next
      next = runInterviewStage(state, application.id)
    }
  }
  return state
}

function acceptOffers(state: GameState, cap: number): GameState {
  for (const offer of state.offers) {
    if (state.contracts.length >= cap) break
    state = acceptOffer(state, offer.id)
  }
  return state
}

function contractLoad(state: GameState): number {
  return state.contracts.reduce((sum, contract) => sum + contract.contractHours, 0)
}

function contractPlan(state: GameState, usage: number, focus: number): Partial<WeekPlan> {
  const aiUsage: Record<string, number> = {}
  const reviewFocus: Record<string, number> = {}
  for (const contract of state.contracts) {
    aiUsage[contract.id] = usage
    reviewFocus[contract.id] = focus
  }
  return { aiUsage, reviewFocus }
}

/**
 * ТЗ B.5: вместо еженедельного слива saasHours политика выполняет задачи MVP
 * в порядке очереди, пока они влезают в часовой лимит недели. План должен быть
 * применён до вызова: свободный остаток TimeBudget считается по нему.
 */
function executeSaasTasks(state: GameState, hourCap: number): GameState {
  const queue = buildContractTaskQueue(state.saasTasks)[0]?.tasks ?? []
  let usedHours = 0
  for (const task of queue) {
    if (state.outcome) break
    const evaluation = evaluateTaskExecution(state, task.id)
    if (!evaluation || !evaluation.precheck.ok) break
    if (usedHours + evaluation.hoursRequired > hourCap) break
    const before = state
    state = runTaskExecution(state, task.id)
    if (state === before) break
    usedHours += evaluation.hoursRequired
  }
  return state
}

function unsoldSaas(state: GameState) {
  return state.saas.find((product) => !product.sold)
}

function vibeOnce(state: GameState, target: VibeTarget): GameState {
  const started = beginVibe(state, target)
  if (started === state) return state
  return applyVibeRewards(started)
}

function idlePolicy(state: GameState): PolicyStep {
  return { state, plan: {} }
}

function singleRegularPolicy(state: GameState): PolicyStep {
  if (state.contracts.length === 0) {
    state = interviewAll(state, isRegular, 'honest', {})
    state = acceptOffers(state, 1)
  }
  return { state, plan: contractPlan(state, 0.6, 0.6) }
}

function aiNativeMultiPolicy(state: GameState): PolicyStep {
  const basePlan: Partial<WeekPlan> = { sleepHours: 56, restHours: 10, training: { prompting: 4, evaluation: 4 } }
  let plan = basePlan
  if (state.contracts.length < 3) {
    state = interviewAll(state, isAiNative, 'hybrid', { ...basePlan, ...contractPlan(state, 1, 0.5) })
    state = acceptOffers(state, 3)
    plan = { ...basePlan, ...contractPlan(state, 1, 0.5) }
  }
  return { state, plan }
}

function overworkPolicy(state: GameState): PolicyStep {
  state = setMeatProxy(state, 4)
  const basePlan: Partial<WeekPlan> = { sleepHours: 35, restHours: 4 }
  if (state.contracts.length < 4) {
    state = interviewAll(state, isNotJoke, 'honest', { ...basePlan, ...contractPlan(state, 1, 0.25) })
    state = acceptOffers(state, 4)
  }
  return { state, plan: { ...basePlan, ...contractPlan(state, 1, 0.25) } }
}

const SAAS_FOCUS_LAUNCH_CASH_CENTS = 320_000

function saasFocusPolicy(state: GameState): PolicyStep {
  state = setMeatProxy(state, 3)
  let product = unsoldSaas(state)
  if (!product && state.cashCents >= SAAS_FOCUS_LAUNCH_CASH_CENTS) {
    state = startSaas(state)
    product = unsoldSaas(state)
  }
  for (const contract of state.contracts) {
    state = vibeOnce(state, { kind: 'contract', contractId: contract.id })
  }
  if (product) state = vibeOnce(state, { kind: 'saas', saasId: product.id })
  if (!product) {
    // Подушка под запуск: MVP дорогой, без дохода стратегия умирает до старта.
    state = interviewAll(state, isNotJoke, 'honest', { sleepHours: 56, restHours: 8, ...contractPlan(state, 1, 0.4) })
    state = acceptOffers(state, 1)
    return { state, plan: { sleepHours: 56, restHours: 8, ...contractPlan(state, 1, 0.4) } }
  }
  const plan = {
    sleepHours: 49,
    restHours: 12,
    training: { programming: 6, evaluation: 4 },
    // Слитые saasHours остались только для запущенного продукта; MVP делается задачами (ТЗ B.5).
    saasHours: product.launched ? { [product.id]: 45 } : {},
    ...contractPlan(state, 1, 0.4),
  }
  state = updatePlan(state, plan)
  if (!product.launched) state = executeSaasTasks(state, 45)
  return { state, plan: {} }
}

function balancedPolicy(state: GameState): PolicyStep {
  if (state.contracts.length < 2) {
    state = interviewAll(state, isNotJoke, 'honest', contractPlan(state, 0.6, 0.6))
    for (const offer of state.offers) {
      if (state.contracts.length >= 2) break
      if (contractLoad(state) + offer.vacancy.contractHours > 60) {
        state = declineOffer(state, offer.id)
        continue
      }
      state = acceptOffer(state, offer.id)
    }
  }
  state = setMeatProxy(state, 2)
  let product = unsoldSaas(state)
  if (!product) {
    state = startSaas(state)
    product = unsoldSaas(state)
  }
  const plan = {
    training: { programming: 3, evaluation: 3 },
    saasHours: product && product.launched ? { [product.id]: 12 } : {},
    ...contractPlan(state, 0.6, 0.6),
  }
  // MVP — задачами в свободный остаток после плана (ТЗ B.5).
  state = updatePlan(state, plan)
  if (product && !product.launched) state = executeSaasTasks(state, 12)
  return { state, plan: {} }
}

function jokeHunterPolicy(state: GameState): PolicyStep {
  if (state.contracts.length < 2) {
    state = interviewAll(state, isJoke, 'honest', contractPlan(state, 0.5, 0.5))
    state = acceptOffers(state, 2)
  }
  return { state, plan: contractPlan(state, 0.5, 0.5) }
}

function meatProxyMaxPolicy(state: GameState): PolicyStep {
  state = setMeatProxy(state, 5)
  const basePlan: Partial<WeekPlan> = { sleepHours: 54, restHours: 8 }
  if (state.contracts.length < 3) {
    state = interviewAll(state, isNotJoke, 'hidden_ai', { ...basePlan, ...contractPlan(state, 1, 0.2) })
    state = acceptOffers(state, 3)
  }
  let product = unsoldSaas(state)
  if (!product && state.week >= 3) {
    state = startSaas(state)
    product = unsoldSaas(state)
  }
  for (const contract of state.contracts) {
    state = vibeOnce(state, { kind: 'contract', contractId: contract.id })
  }
  for (const item of state.saas) {
    if (item.sold) continue
    state = vibeOnce(state, { kind: 'saas', saasId: item.id })
  }
  const plan = {
    ...basePlan,
    saasHours: product && product.launched ? { [product.id]: 10 } : {},
    ...contractPlan(state, 1, 0.2),
  }
  state = updatePlan(state, plan)
  if (product && !product.launched) state = executeSaasTasks(state, 10)
  return { state, plan: {} }
}

const POLICIES: Record<StrategyId, StrategyPolicy> = {
  idle: idlePolicy,
  single_regular: singleRegularPolicy,
  ai_native_multi: aiNativeMultiPolicy,
  overwork: overworkPolicy,
  saas_focus: saasFocusPolicy,
  balanced: balancedPolicy,
  joke_hunter: jokeHunterPolicy,
  meat_proxy_max: meatProxyMaxPolicy,
}

function playRun(
  strategy: StrategyId,
  seed: number,
  horizonWeeks: number,
  market: { total: number; joke: number },
): RunResult {
  const policy = POLICIES[strategy]
  let state = createInitialState(seed)
  let peakStress = state.stress
  let maxContracts = 0
  let cashSumCents = 0
  let weeks = 0
  while (state.outcome === null && state.week <= horizonWeeks) {
    const prevWeek = state.week
    const step = policy(state)
    const planned = Object.keys(step.plan).length > 0 ? updatePlan(step.state, step.plan) : step.state
    state = advanceWeek(planned).state
    if (state.week === prevWeek) {
      // Неделя заблокирована перегрузом (раздел 1.3): политики не правят план по weekError,
      // поэтому застрявший прогон заканчивается — иначе вечный цикл на одной неделе.
      break
    }
    weeks += 1
    cashSumCents += state.cashCents
    if (state.stress > peakStress) peakStress = state.stress
    if (state.contracts.length > maxContracts) maxContracts = state.contracts.length
    for (const vacancy of state.market) {
      market.total += 1
      if (vacancy.category === 'joke') market.joke += 1
    }
  }
  const metrics: RunMetrics = {
    finalNetWorthCents: netWorthCents(state),
    victory: state.outcome === 'victory',
    bankruptcy: state.outcome === 'bankruptcy',
    endWeek: state.week - 1,
    peakStress,
    burnouts: state.burnoutCount,
    firings: state.firedCount,
    maxContracts,
    saasLaunched: state.saas.reduce((sum, product) => sum + (product.launched ? 1 : 0), 0),
    avgCashCents: weeks > 0 ? cashSumCents / weeks : 0,
  }
  const valid =
    Number.isFinite(metrics.finalNetWorthCents) &&
    Number.isFinite(metrics.avgCashCents) &&
    Number.isFinite(metrics.endWeek) &&
    Number.isFinite(metrics.peakStress) &&
    Number.isFinite(metrics.burnouts) &&
    Number.isFinite(metrics.firings) &&
    Number.isFinite(metrics.maxContracts) &&
    Number.isFinite(metrics.saasLaunched) &&
    Number.isInteger(metrics.finalNetWorthCents) &&
    Number.isInteger(cashSumCents)
  return { metrics, cashSumCents, valid }
}

function summarize(strategy: StrategyId, results: RunResult[], market: { total: number; joke: number }): SimulationSummary {
  let victories = 0
  let bankruptcies = 0
  let invalidRuns = 0
  let totalFinalNetWorthCents = 0
  let totalCashCents = 0
  let sumAvgCash = 0
  let sumEndWeek = 0
  let minEndWeek = Infinity
  let maxEndWeek = -Infinity
  let sumPeakStress = 0
  let sumBurnouts = 0
  let sumFirings = 0
  let sumMaxContracts = 0
  let sumSaasLaunched = 0
  for (const result of results) {
    const metrics = result.metrics
    if (!result.valid) invalidRuns += 1
    if (metrics.victory) victories += 1
    if (metrics.bankruptcy) bankruptcies += 1
    totalFinalNetWorthCents += metrics.finalNetWorthCents
    totalCashCents += result.cashSumCents
    sumAvgCash += metrics.avgCashCents
    sumEndWeek += metrics.endWeek
    if (metrics.endWeek < minEndWeek) minEndWeek = metrics.endWeek
    if (metrics.endWeek > maxEndWeek) maxEndWeek = metrics.endWeek
    sumPeakStress += metrics.peakStress
    sumBurnouts += metrics.burnouts
    sumFirings += metrics.firings
    sumMaxContracts += metrics.maxContracts
    sumSaasLaunched += metrics.saasLaunched
  }
  const runs = results.length
  return {
    strategy,
    runs,
    victoryRate: victories / runs,
    bankruptcyRate: bankruptcies / runs,
    victories,
    bankruptcies,
    avgFinalNetWorthCents: totalFinalNetWorthCents / runs,
    avgEndWeek: sumEndWeek / runs,
    minEndWeek,
    maxEndWeek,
    avgPeakStress: sumPeakStress / runs,
    avgBurnouts: sumBurnouts / runs,
    avgFirings: sumFirings / runs,
    avgMaxContracts: sumMaxContracts / runs,
    avgSaasLaunched: sumSaasLaunched / runs,
    avgCashCents: sumAvgCash / runs,
    totalFinalNetWorthCents,
    totalCashCents,
    marketVacancies: market.total,
    marketJokeVacancies: market.joke,
    invalidRuns,
  }
}

export function runBalanceSimulation(
  runsPerStrategy: number = SIM_RUNS_PER_STRATEGY,
  horizonWeeks: number = SIM_HORIZON_WEEKS,
  baseSeed: number = 1,
): Record<StrategyId, SimulationSummary> {
  const result = {} as Record<StrategyId, SimulationSummary>
  for (let strategyIndex = 0; strategyIndex < STRATEGY_IDS.length; strategyIndex += 1) {
    const strategy = STRATEGY_IDS[strategyIndex]
    const market = { total: 0, joke: 0 }
    const results: RunResult[] = []
    for (let runIndex = 0; runIndex < runsPerStrategy; runIndex += 1) {
      const seed = baseSeed + runIndex * 7919 + strategyIndex * 104729
      results.push(playRun(strategy, seed, horizonWeeks, market))
    }
    result[strategy] = summarize(strategy, results, market)
  }
  return result
}
