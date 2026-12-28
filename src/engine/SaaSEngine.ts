import { REQUIRED_SAAS_NAMES, REQUIRED_SLOGANS, SAAS_MVP_COST_CENTS } from './config'
import { tickSaas } from './derived'
import type { SaasTickInput } from './derived'
import type { SaasProduct } from './types'

export { tickSaas }

export function createSaas(name: string, slogan: string, week: number, index: number): SaasProduct {
  return {
    id: `saas-${week}-${index}`,
    name,
    slogan,
    startedWeek: week,
    hoursInvested: 0,
    tokensSpent: 0,
    launched: false,
    newUsers: 0,
    activeUsers: 0,
    mrrCents: 0,
    weeklyProfitCents: 0,
    techDebt: 0,
    valuationCents: 0,
    realizableCents: 0,
    profitStreak: 0,
    sold: false,
  }
}

export function mvpPriceCents(): number {
  return SAAS_MVP_COST_CENTS
}

export function nextSaasName(used: string[], salt: number): { name: string; slogan: string } {
  const name = REQUIRED_SAAS_NAMES[salt % REQUIRED_SAAS_NAMES.length]
  const unique = used.includes(name) ? `${name} ${used.length + 1}` : name
  const slogan = REQUIRED_SLOGANS[salt % REQUIRED_SLOGANS.length]
  return { name: unique, slogan }
}

export function advanceProduct(product: SaasProduct, input: SaasTickInput): SaasProduct {
  if (product.sold) return product
  return tickSaas(product, input)
}
