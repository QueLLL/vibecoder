import { AUTOMATION_EFFICIENCY } from './config'
import { aiUsageFactor, automationEfficiency } from './derived'
import type { MeatProxyLevel } from './types'

export { aiUsageFactor, automationEfficiency }

export function meatProxyLevels(): MeatProxyLevel[] {
  return [0, 1, 2, 3, 4, 5]
}

export function efficiencyTable(): typeof AUTOMATION_EFFICIENCY {
  return AUTOMATION_EFFICIENCY
}
