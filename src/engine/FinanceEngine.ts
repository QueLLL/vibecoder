import { CAR_PRICE_CENTS, CAR_TRANSPORT_CENTS, DEBT_WEEKLY_INTEREST, LAPTOP_PRICE_CENTS, MODELS, START_INTERNET_CENTS, START_LIFE_CENTS, START_OTHER_CENTS, WIN_NET_WORTH_CENTS } from './config'
import { roundCents } from './money'
import type { CarTier, Cents, GameState, LaptopTier, SaasProduct } from './types'

export interface ExpenseBreakdown {
  life: Cents
  internet: Cents
  ai: Cents
  transport: Cents
  other: Cents
  total: Cents
}

export function realizableBusinessValueCents(products: SaasProduct[]): Cents {
  return products.reduce((sum, product) => sum + (product.sold ? 0 : product.realizableCents), 0)
}

export function netWorthCents(state: Pick<GameState, 'cashCents' | 'liquidAssetsCents' | 'debtsCents' | 'liabilitiesCents' | 'saas'>): Cents {
  return roundCents(
    state.cashCents +
      state.liquidAssetsCents +
      realizableBusinessValueCents(state.saas) -
      state.debtsCents -
      state.liabilitiesCents,
  )
}

export function isVictory(worth: Cents): boolean {
  return worth >= WIN_NET_WORTH_CENTS
}

export function weeklyExpenses(state: GameState): ExpenseBreakdown {
  const model = MODELS.find((item) => item.id === state.modelId) ?? MODELS[0]
  const life = state.cashCents > 5_000_000 ? 45_000 : START_LIFE_CENTS
  const internet = START_INTERNET_CENTS
  const ai = model.free ? 0 : model.weeklyCostCents
  const transport = CAR_TRANSPORT_CENTS[state.car]
  const other = START_OTHER_CENTS
  const total = life + internet + ai + transport + other
  return { life, internet, ai, transport, other, total }
}

export function debtInterestCents(debtsCents: number): Cents {
  return roundCents(debtsCents * DEBT_WEEKLY_INTEREST)
}

export function pay(state: GameState, cents: number): GameState {
  if (cents <= 0) return state
  if (state.cashCents >= cents) return { ...state, cashCents: state.cashCents - cents }
  const shortfall = cents - state.cashCents
  return { ...state, cashCents: 0, debtsCents: state.debtsCents + shortfall }
}

export function buyLaptop(state: GameState, tier: LaptopTier): GameState {
  const price = LAPTOP_PRICE_CENTS[tier]
  const order: LaptopTier[] = ['old', 'mid', 'pro', 'workstation']
  if (order.indexOf(tier) <= order.indexOf(state.laptop)) return state
  if (state.cashCents < price) return state
  return { ...state, cashCents: state.cashCents - price, laptop: tier }
}

export function buyCar(state: GameState, tier: CarTier): GameState {
  const price = CAR_PRICE_CENTS[tier]
  const order: CarTier[] = ['none', 'old', 'mid', 'good']
  if (order.indexOf(tier) <= order.indexOf(state.car)) return state
  if (state.cashCents < price) return state
  return { ...state, cashCents: state.cashCents - price, car: tier }
}

export function repayDebt(state: GameState, cents: number): GameState {
  const payment = Math.min(Math.max(0, roundCents(cents)), state.cashCents, state.debtsCents)
  if (payment <= 0) return state
  return { ...state, cashCents: state.cashCents - payment, debtsCents: state.debtsCents - payment }
}
