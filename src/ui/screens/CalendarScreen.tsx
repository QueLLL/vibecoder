import { AlertTriangle, CalendarDays, Clock } from 'lucide-react'
import { MIN_LIFE_HOURS, WEEK_HOURS } from '../../engine/config'
import { computeWeekBudget } from '../../engine/TimeBudget'
import { Badge, Panel, SectionTitle, Slider } from '../common'
import { useStore } from '../store'

const DAY_NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт']

export function CalendarScreen() {
  const game = useStore((s) => s.game)
  const updatePlan = useStore((s) => s.updatePlan)
  if (!game) return null

  const plan = game.weekPlan
  const penalty = game.weekHourPenalty
  const setPlan = (patch: { sleepHours?: number; restHours?: number; lifeHours?: number }) =>
    updatePlan(patch)

  // Единый сервис времени: никаких локальных счётчиков часов.
  const budget = computeWeekBudget(game)
  const contractHours = game.contracts.reduce((sum, c) => sum + c.contractHours, 0)
  const overBudget = budget.total > WEEK_HOURS
  const overcommit = contractHours > budget.free

  const last = game.lastReport
  const meetingNameById = new Map<string, string>()
  if (last) for (const meeting of last.meetings) meetingNameById.set(meeting.contractId, meeting.companyName)

  return (
    <div className="space-y-4">
      <SectionTitle icon={<CalendarDays size={18} />}>Календарь недели</SectionTitle>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel>
          <h3 className="mb-3 font-display text-sm tracking-widest text-gold">БАЗА НЕДЕЛИ</h3>
          <div className="space-y-4">
            <Slider
              label="Сон"
              min={24}
              max={80}
              value={plan.sleepHours}
              valueLabel={`${plan.sleepHours} ч`}
              onChange={(v) => setPlan({ sleepHours: v })}
              hint="Меньше 42 часов — энергия падает, больше 56 — восстанавливается."
            />
            <Slider
              label="Отдых"
              min={0}
              max={48}
              value={plan.restHours}
              valueLabel={`${plan.restHours} ч`}
              onChange={(v) => setPlan({ restHours: v })}
              hint="Отдых гасит стресс пропорционально часам."
            />
            <Slider
              label="Быт"
              min={MIN_LIFE_HOURS}
              max={60}
              value={plan.lifeHours}
              valueLabel={`${plan.lifeHours} ч`}
              onChange={(v) => setPlan({ lifeHours: v })}
              hint={`Минимум ${MIN_LIFE_HOURS} часов: быт нельзя обнулить.`}
            />
          </div>
        </Panel>

        <Panel>
          <h3 className="mb-3 flex items-center gap-2 font-display text-sm tracking-widest text-gold">
            <Clock size={14} />
            СВОДКА ЧАСОВ
          </h3>
          <div className="space-y-1 font-mono text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Всего в неделе</span>
              <span className="text-paper">{WEEK_HOURS} ч</span>
            </div>
            {budget.sources.map((source) => (
              <div key={source.key} className="flex justify-between">
                <span className="text-muted">{source.label}</span>
                <span className="text-paper">{Math.round(source.hours)} ч</span>
              </div>
            ))}
            {penalty > 0 && (
              <div className="flex justify-between">
                <span className="text-muted">Штраф недели (события)</span>
                <span className="text-danger">- {penalty} ч</span>
              </div>
            )}
            <div className="my-1 border-t border-line/30" />
            <div className="flex justify-between">
              <span className="text-muted">Занято</span>
              <span className="text-paper">{Math.round(budget.total)} ч</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Свободно</span>
              <span className={overBudget ? 'text-danger' : 'text-crt'}>{Math.round(budget.free)} ч</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Рабочие часы контрактов</span>
              <span className="text-paper">{contractHours} ч</span>
            </div>
          </div>

          {overBudget ? (
            <div className="mt-3 flex items-start gap-2 rounded border border-danger/60 bg-danger/10 p-2 text-xs text-danger">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              Занято {Math.round(budget.total)} из {WEEK_HOURS} ч — неделю не закрыть, пока не срежете{' '}
              {Math.round(budget.total - WEEK_HOURS)} ч.
            </div>
          ) : overcommit ? (
            <div className="mt-3 flex items-start gap-2 rounded border border-danger/60 bg-danger/10 p-2 text-xs text-danger">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              Контракты требуют {contractHours} ч, свободно {Math.round(budget.free)} ч. Переработка бьёт
              по сну: усталость и стресс вырастут, встречи посыпятся.
            </div>
          ) : (
            <p className="mt-3 text-xs text-muted">
              Запас {Math.round(budget.free - contractHours)} ч на работу контрактов. Часы тренировок — в
              разделе «Навыки», часы SaaS — в «SaaS Studio».
            </p>
          )}
        </Panel>
      </div>

      {last && (
        <Panel>
          <h3 className="mb-3 font-display text-sm tracking-widest text-gold">
            ВСТРЕЧИ И КОНФЛИКТЫ ПРОШЛОЙ НЕДЕЛИ
          </h3>
          {last.meetings.length === 0 ? (
            <p className="text-sm text-muted">Встреч не было. Редкая роскошь.</p>
          ) : (
            <div className="grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
              {last.meetings.map((meeting) => {
                const missed = last.missedMeetingIds.includes(meeting.id)
                return (
                  <div key={meeting.id} className="flex items-center gap-2 text-xs">
                    <span className="w-16 font-mono text-muted">
                      {DAY_NAMES[meeting.day] ?? meeting.day} {meeting.startHour}:00
                    </span>
                    <span className={missed ? 'text-danger' : 'text-paper/90'}>{meeting.companyName}</span>
                    <span className="font-mono text-[10px] text-muted">{meeting.durationHours} ч</span>
                    {missed && <Badge tone="danger">пропущена</Badge>}
                  </div>
                )
              })}
            </div>
          )}
          {last.conflicts.length > 0 && (
            <div className="mt-3 space-y-1">
              {last.conflicts.map((conflict, i) => (
                <div key={i} className="text-xs text-danger">
                  Конфликт, {DAY_NAMES[conflict.day] ?? conflict.day}:{' '}
                  {conflict.contractIds
                    .map((id) => meetingNameById.get(id) ?? 'контракт')
                    .filter((name, index, all) => all.indexOf(name) === index)
                    .join(' × ')}
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  )
}
