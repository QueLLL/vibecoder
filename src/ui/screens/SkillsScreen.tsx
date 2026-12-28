import { Brain } from 'lucide-react'
import { ENERGY_LOW_THRESHOLD, LAPTOP_QUALITY, SKILL_LABELS } from '../../engine/config'
import { ALL_SKILLS, WORK_SKILLS } from '../../engine/types'
import type { SkillId } from '../../engine/types'
import { AlertTriangle } from 'lucide-react'
import { Bar, Panel, SectionTitle, Slider } from '../common'
import { useStore } from '../store'

const MAX_TRAINING_HOURS = 20

export function SkillsScreen() {
  const game = useStore((s) => s.game)
  const updatePlan = useStore((s) => s.updatePlan)
  if (!game) return null

  const plan = game.weekPlan
  const workSkills = new Set<string>(WORK_SKILLS)
  const totalTraining = Object.values(plan.training).reduce((sum, h) => sum + (h ?? 0), 0)
  const laptopPct = Math.round(LAPTOP_QUALITY[game.laptop] * 100)

  const setTraining = (skill: SkillId, hours: number) => {
    const training: Partial<Record<SkillId, number>> = { ...plan.training }
    training[skill] = hours
    updatePlan({ training })
  }

  return (
    <div className="space-y-5">
      <Panel>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <SectionTitle icon={<Brain size={18} />}>Навыки</SectionTitle>
          <span className="font-mono text-sm text-muted">
            В тренировках на этой неделе: <span className="text-paper">{totalTraining} ч</span>
          </span>
        </div>
        <p className="text-xs text-muted">
          Часы тренировок берутся из недельного бюджета в Календаре. Качество ноутбука ({laptopPct}%)
          множит эффект, а низкая энергия — режет.
        </p>
        {game.energy < ENERGY_LOW_THRESHOLD && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-danger">
            <AlertTriangle size={13} />
            Энергия ниже {ENERGY_LOW_THRESHOLD}: прокачка почти не идёт. Сначала сон и отдых.
          </p>
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {ALL_SKILLS.map((skill) => {
          const value = game.skills[skill]
          const hours = plan.training[skill] ?? 0
          return (
            <Panel key={skill} className="p-3">
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className="text-sm text-paper">{SKILL_LABELS[skill]}</span>
                <span className="font-mono text-xs text-muted">
                  {workSkills.has(skill) ? 'рабочий' : 'ИИ'}
                </span>
              </div>
              <Bar value={value} max={100} tone={workSkills.has(skill) ? 'meat' : 'crt'} />
              <div className="mt-2">
                <Slider
                  label="Тренировка"
                  min={0}
                  max={MAX_TRAINING_HOURS}
                  value={hours}
                  onChange={(v) => setTraining(skill, v)}
                  valueLabel={`${hours} ч`}
                />
              </div>
            </Panel>
          )
        })}
      </div>
    </div>
  )
}
