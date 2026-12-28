import {
  contextSwitchHours,
  coordinationHours,
  coreHours,
  reviewHours,
  reworkHours,
} from './derived'
import type { HourParts } from './types'

export { contextSwitchHours, coordinationHours, coreHours, reviewHours, reworkHours }

export function sumActualHours(parts: HourParts): number {
  return (
    parts.coreHours +
    parts.reviewHours +
    parts.coordinationHours +
    parts.reworkHours +
    parts.meetingHours +
    parts.contextSwitchHours
  )
}
