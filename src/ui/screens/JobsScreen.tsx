import { Briefcase, Clock, Send, Users } from 'lucide-react'
import { SKILL_LABELS } from '../../engine/config'
import { formatDollars } from '../../engine/money'
import type { Vacancy } from '../../engine/types'
import { Badge, Btn, CATEGORY_LABEL, CATEGORY_TONE, POLICY_LABEL, SectionTitle } from '../common'
import { useStore } from '../store'

const FORMAT_LABEL = {
  hr: 'HR-созвон',
  tech: 'Тех-интервью',
  panel: 'Панелька',
  chat: 'Чат',
} as const

function VacancyCard({ vacancy, applied }: { vacancy: Vacancy; applied: boolean }) {
  const applyToVacancy = useStore((s) => s.applyToVacancy)
  const requirements = Object.entries(vacancy.requirements) as [keyof typeof SKILL_LABELS, number][]

  return (
    <div className="flex flex-col rounded-lg border border-line/50 bg-panel/80 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-display text-base leading-tight text-paper">{vacancy.title}</div>
          <div className="text-xs text-muted">{vacancy.companyName}</div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge tone={CATEGORY_TONE[vacancy.category]}>{CATEGORY_LABEL[vacancy.category]}</Badge>
          <Badge tone={vacancy.aiPolicy === 'strict' ? 'danger' : vacancy.aiPolicy === 'native' ? 'crt' : 'gold'}>
            {POLICY_LABEL[vacancy.aiPolicy]}
          </Badge>
        </div>
      </div>

      <p className="mt-2 text-xs italic leading-snug text-muted">{vacancy.blurb}</p>

      <div className="mt-3 grid grid-cols-3 gap-2 font-mono text-xs">
        <div>
          <div className="text-paper">{formatDollars(vacancy.salaryCents)}</div>
          <div className="text-[10px] text-muted">в неделю</div>
        </div>
        <div>
          <div className="inline-flex items-center gap-1 text-paper">
            <Clock size={11} /> {vacancy.contractHours} ч
          </div>
          <div className="text-[10px] text-muted">в неделю</div>
        </div>
        <div>
          <div className="inline-flex items-center gap-1 text-paper">
            <Users size={11} /> {vacancy.meetingsPerWeek}
          </div>
          <div className="text-[10px] text-muted">встреч/нед</div>
        </div>
      </div>

      {requirements.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {requirements.map(([skill, level]) => (
            <Badge key={skill}>
              {SKILL_LABELS[skill]} {level}
            </Badge>
          ))}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-line/30 pt-3">
        <span className="text-[11px] text-muted">Формат: {FORMAT_LABEL[vacancy.interviewFormat]}</span>
        <Btn variant="primary" disabled={applied} onClick={() => applyToVacancy(vacancy.id)}>
          <span className="inline-flex items-center gap-1.5">
            <Send size={13} />
            {applied ? 'Отклик отправлен' : 'Откликнуться'}
          </span>
        </Btn>
      </div>
    </div>
  )
}

export function JobsScreen() {
  const game = useStore((s) => s.game)
  if (!game) return null

  return (
    <div className="space-y-4">
      <SectionTitle icon={<Briefcase size={18} />}>Поиск работы</SectionTitle>
      <p className="max-w-2xl text-xs text-muted">
        Рынок обновляется каждую неделю. Категория и политика ИИ — открытая информация, исход шуточных
        вакансий — нет. Отклик стоит немного стресса.
      </p>
      {game.market.length === 0 ? (
        <p className="text-sm text-muted">Рынок пуст. Такое бывает только в отпуске рынка.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {game.market.map((vacancy) => (
            <VacancyCard
              key={vacancy.id}
              vacancy={vacancy}
              applied={game.applications.some((item) => item.vacancy.id === vacancy.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}
