import { AI_SKILLS, WORK_SKILLS } from './types'
import type { SkillId, Skills } from './types'
import { clamp } from './money'
import { averageSkill, skillBonus, trainingGain } from './derived'
import type { LaptopTier } from './types'

export { skillBonus, trainingGain }

export function clampSkill(level: number): number {
  return clamp(level, 0, 100)
}

export function workSkillAverage(skills: Skills): number {
  return averageSkill(skills, WORK_SKILLS)
}

export function aiSkillAverage(skills: Skills): number {
  return averageSkill(skills, AI_SKILLS)
}

export function gainSkill(skills: Skills, skill: SkillId, amount: number): Skills {
  return { ...skills, [skill]: clampSkill(skills[skill] + amount) }
}

export function trainHours(
  skills: Skills,
  training: Partial<Record<SkillId, number>>,
  energy: number,
  laptop: LaptopTier,
): Skills {
  let next = skills
  for (const [skill, hours] of Object.entries(training) as [SkillId, number][]) {
    if (!hours || hours <= 0) continue
    next = gainSkill(next, skill, trainingGain(hours, energy, laptop))
  }
  return next
}
