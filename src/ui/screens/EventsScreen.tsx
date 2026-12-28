import { History, Inbox } from 'lucide-react'
import { inboxView } from '../../engine/GameEngine'
import { formatDollars } from '../../engine/money'
import { Badge, Btn, Panel, SectionTitle } from '../common'
import { useStore } from '../store'

const HISTORY_LIMIT = 12

export function EventsScreen() {
  const game = useStore((s) => s.game)
  const resolveInboxEvent = useStore((s) => s.resolveInboxEvent)
  const showWeekEvents = useStore((s) => s.showWeekEvents)
  if (!game) return null

  const inbox = inboxView(game)
  const history = game.log.slice().reverse().slice(0, HISTORY_LIMIT)

  return (
    <div className="space-y-5">
      <Panel>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <SectionTitle icon={<Inbox size={18} />}>Входящие</SectionTitle>
          <span className="font-mono text-xs text-muted">{inbox.length} шт.</span>
        </div>
        <p className="text-xs text-muted">
          Последствия применяются сразу после выбора. Отменить нельзя, пережить — можно.
        </p>
        {inbox.length > 0 && (
          <div className="mt-3">
            <Btn variant="gold" onClick={showWeekEvents}>
              Открыть окно событий
            </Btn>
          </div>
        )}
      </Panel>

      {inbox.length === 0 ? (
        <Panel>
          <p className="text-sm text-muted">
            Входящих нет. Наслаждайтесь тишиной — она долго не продлится.
          </p>
        </Panel>
      ) : (
        <div className="space-y-4">
          {inbox.map((entry) => (
            <Panel key={entry.item.instanceId}>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-lg text-paper">{entry.title}</h3>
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
                    onClick={() => resolveInboxEvent(entry.item.instanceId, choice.id)}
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
          ))}
        </div>
      )}

      <Panel>
        <SectionTitle icon={<History size={18} />}>История недель</SectionTitle>
        {history.length === 0 ? (
          <p className="text-sm text-muted">Журнал пуст — первая неделя ещё не закрыта.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-muted/70">
                  <th className="pb-1 pr-2 font-normal">Неделя</th>
                  <th className="pb-1 pr-2 font-normal">Нетворс</th>
                  <th className="pb-1 pr-2 font-normal">Расходы</th>
                  <th className="pb-1 font-normal">Итоги</th>
                </tr>
              </thead>
              <tbody>
                {history.map((report) => (
                  <tr key={report.weekId} className="border-t border-line/30">
                    <td className="py-1.5 pr-2 font-mono text-paper">{report.weekId}</td>
                    <td className="py-1.5 pr-2 font-mono text-gold">{formatDollars(report.netWorthCents)}</td>
                    <td className="py-1.5 pr-2 font-mono text-danger">
                      - {formatDollars(report.expenses.total)}
                    </td>
                    <td className="py-1.5">
                      {report.fired.length > 0 ? (
                        <Badge tone="danger">Уволен: {report.fired.join(', ')}</Badge>
                      ) : (
                        <span className="text-xs text-muted/70">без жертв</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  )
}
