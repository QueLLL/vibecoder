import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlarmClock,
  Bot,
  Building2,
  Coffee,
  DoorOpen,
  FileWarning,
  Flame,
  Laugh,
  Mail,
  ShieldAlert,
  Star,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { inboxView } from '../engine/GameEngine'
import type { EventCategory } from '../engine/types'
import { Btn, Panel, useOverlayLock } from './common'
import { useStore } from './store'

const CATEGORY_ICONS: Record<EventCategory, LucideIcon> = {
  ai_error: Bot,
  workslop: FileWarning,
  deadline: AlarmClock,
  meetings: Users,
  firing: DoorOpen,
  burnout: Flame,
  expenses: Wallet,
  tech_debt: Wrench,
  scam: ShieldAlert,
  corporate: Building2,
  opportunity: TrendingUp,
  reputation: Star,
  life: Coffee,
  meme: Laugh,
}

/** ТЗ 9.1: события начала недели — модалка сразу после недельного отчёта, до действий игрока. */
export function WeekStartEventsModal() {
  const game = useStore((s) => s.game)
  const started = useStore((s) => s.started)
  const weekReport = useStore((s) => s.weekReport)
  const dismissed = useStore((s) => s.weekEventsDismissed)
  const resolveInboxEvent = useStore((s) => s.resolveInboxEvent)
  const dismissWeekEvents = useStore((s) => s.dismissWeekEvents)
  const setScreen = useStore((s) => s.setScreen)
  const [applied, setApplied] = useState<{ title: string; lines: string[] } | null>(null)

  // ТЗ 9.1: в модалке — только события, поступившие на этой неделе.
  // Отложенные «Позже» остаются на экране «События» и не копятся в модалке.
  const entries = game ? inboxView(game).filter((entry) => entry.item.weekQueued === game.week) : []
  const open = Boolean(
    game && started && !weekReport && !game.outcome && !dismissed && (entries.length > 0 || applied),
  )

  useOverlayLock(open)

  const finish = () => {
    setApplied(null)
    dismissWeekEvents()
    // ТЗ 9.1 шаг 9: после событий игрок попадает на планирование новой недели.
    setScreen('calendar')
  }

  const choose = (instanceId: string, title: string, choiceId: string, lines: string[]) => {
    resolveInboxEvent(instanceId, choiceId)
    setApplied({ title, lines })
  }

  return (
    <AnimatePresence>
      {open && game && (
        <motion.div
          key="week-events-backdrop"
          className="fixed inset-0 z-40 flex items-center justify-center bg-ink/85 p-3 sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-line/60 bg-panel p-4 shadow-2xl sm:p-6"
            initial={{ scale: 0.94, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          >
            {applied ? (
              <div className="space-y-4">
                <h2 className="font-display text-xl tracking-wide text-crt">Что изменилось: {applied.title}</h2>
                {applied.lines.length > 0 ? (
                  <ul className="list-inside list-disc space-y-1 text-sm text-paper/90">
                    {applied.lines.map((line, i) => (
                      <li key={`${line}-${i}`}>{line}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">Прямых последствий для денег и показателей нет: решение просто учтено.</p>
                )}
                <p className="text-xs text-muted">Показатели вверху экрана и уведомления уже обновлены.</p>
                <div className="flex justify-end">
                  <Btn variant="primary" onClick={entries.length > 0 ? () => setApplied(null) : finish}>
                    {entries.length > 0 ? 'Дальше' : 'К планированию'}
                  </Btn>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="font-display text-2xl tracking-wide text-gold">События недели {game.week}</h2>
                  <span className="font-mono text-xs text-muted">{entries.length} шт.</span>
                </div>
                <p className="text-xs text-muted">
                  Последствия применяются сразу после выбора. Отложенные события останутся во входящих на экране
                  «События».
                </p>
                {entries.map((entry) => {
                  const Icon = CATEGORY_ICONS[entry.category] ?? Mail
                  return (
                    <Panel key={entry.item.instanceId}>
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <h3 className="flex items-center gap-2 font-display text-lg text-paper">
                          <Icon size={18} className="shrink-0 text-gold" aria-hidden="true" />
                          {entry.title}
                        </h3>
                        <span className="font-mono text-[11px] text-muted">
                          поступило на неделе {entry.item.weekQueued}
                        </span>
                      </div>
                      <p className="mb-3 text-sm text-muted">{entry.description}</p>
                      <div className="flex flex-col gap-2">
                        {entry.choices.map((choice) => (
                          <button
                            key={choice.id}
                            type="button"
                            onClick={() => choose(entry.item.instanceId, entry.title, choice.id, choice.effectLines)}
                            className="rounded border border-line/50 bg-panel-2/40 px-3 py-2 text-left transition-colors hover:border-meat/60"
                          >
                            <span className="block text-sm text-paper">{choice.label}</span>
                            {choice.effectLines.length > 0 && (
                              <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                                Что произойдёт: {choice.effectLines.join(' · ')}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </Panel>
                  )
                })}
                <div className="flex justify-end">
                  <Btn onClick={dismissWeekEvents}>Позже</Btn>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
