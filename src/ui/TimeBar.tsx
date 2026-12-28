import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type {
  WeekBudgetBreakdown,
  WeekBudgetSource,
  WeekBudgetSourceKey,
} from '../engine/TimeBudget'

// DERIVED_FROM_TZ_SPEC: в ТЗ §2.2 порог «свободного времени осталось мало» не задан;
// взят остаток ≤ 24 ч (при неделе в 168 ч это ≈ 85 % занятого времени).
const LOW_FREE_HOURS = 24

/** Цвет сегмента по источнику; цвет дублируется подписью и числом в детализации (ТЗ §2.2). */
const SOURCE_COLORS: Record<WeekBudgetSourceKey, string> = {
  sleep: 'bg-indigo-400',
  rest: 'bg-teal-400',
  life: 'bg-lime-500',
  training: 'bg-violet-400',
  saas: 'bg-sky-400',
  meetings: 'bg-orange-400',
  workTasks: 'bg-rose-400',
  interviews: 'bg-fuchsia-400',
}

/** Тоны статуса в палитре темы: crt — зелёный, gold — жёлтый, danger — красный (ТЗ §2.2). */
const STATUS_STYLES = {
  ok: { className: 'border-crt/60 bg-crt/10 text-crt', label: 'Времени достаточно' },
  low: { className: 'border-gold/60 bg-gold/10 text-gold', label: 'Мало свободного времени' },
  over: { className: 'border-danger/60 bg-danger/10 text-danger', label: 'Бюджет превышен' },
} as const

function formatHours(hours: number): string {
  const rounded = Math.round(hours * 10) / 10
  // Неразрывный пробел: «84 ч» не разрывается при переносе строки в узком топбаре.
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)}\u00A0ч`
}

function DetailRow({
  label,
  hours,
  color,
  onClick,
}: {
  label: string
  hours: number
  color: string
  onClick?: () => void
}) {
  const content = (
    <>
      <span className="flex items-center gap-2">
        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${color}`} />
        {label}
      </span>
      <span className="font-mono text-paper">{formatHours(hours)}</span>
    </>
  )
  if (!onClick) {
    return <div className="flex items-center justify-between gap-3 px-1 py-0.5 text-muted">{content}</div>
  }
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between gap-3 rounded px-1 py-0.5 text-left text-muted transition-colors hover:bg-line/30 hover:text-paper"
    >
      {content}
    </button>
  )
}

export interface TimeBarProps {
  /** Разбивка недельного бюджета из computeWeekBudget (src/engine/TimeBudget.ts). */
  breakdown: WeekBudgetBreakdown
  /** Часы перерасхода: итог больше 168 или неделя заблокирована — включает красную индикацию. */
  overByHours?: number
  /** Неделя заблокирована из-за перерасхода — красный статус независимо от breakdown. */
  weekLocked?: boolean
  /** Клик по строке детализации — переход в раздел источника (подключит следующий этап). */
  onSourceClick?: (source: WeekBudgetSource) => void
  className?: string
}

/** Постоянная шкала 168 часов (ТЗ §2): полоса бюджета + разворачивающаяся детализация. */
export function TimeBar({
  breakdown,
  overByHours = 0,
  weekLocked = false,
  onSourceClick,
  className = '',
}: TimeBarProps) {
  const [open, setOpen] = useState(false)
  const panelId = useId()

  const weekHours = breakdown.total + breakdown.free
  const overflowHours = Math.max(breakdown.free < 0 ? -breakdown.free : 0, overByHours)
  const status =
    overflowHours > 0 || weekLocked ? 'over' : breakdown.free <= LOW_FREE_HOURS ? 'low' : 'ok'
  const statusStyle = STATUS_STYLES[status]

  return (
    <div className={`w-full ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={panelId}
        className="block w-full rounded-md px-1 py-1 text-left transition-colors hover:bg-line/20"
      >
        <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-panel-2">
          {breakdown.sources.map((source) => (
            <div
              key={source.key}
              className={`h-full min-w-[2px] ${SOURCE_COLORS[source.key]}`}
              style={{ flexGrow: source.hours, flexBasis: 0 }}
            />
          ))}
          {overflowHours > 0 && (
            <div
              className="h-full min-w-[2px] bg-danger"
              style={{ flexGrow: overflowHours, flexBasis: 0 }}
            />
          )}
          {breakdown.free > 0 && (
            <div
              className="h-full min-w-[2px] bg-muted/40"
              style={{ flexGrow: breakdown.free, flexBasis: 0 }}
            />
          )}
        </div>
        <div className="mt-1.5 flex items-center gap-2 text-xs">
          <span
            className={`inline-block rounded border px-1.5 py-0.5 text-[11px] leading-none ${statusStyle.className}`}
          >
            {statusStyle.label}
          </span>
          <span className="font-mono text-paper">
            {/* formatHours уже добавляет « ч» — второй раз единицу не пишем. */}
            {formatHours(breakdown.total)} / {formatHours(weekHours)} ·{' '}
            {overflowHours > 0
              ? `Перерасход ${formatHours(overflowHours)}`
              : `Осталось ${formatHours(breakdown.free)}`}
          </span>
          <span className="ml-auto font-mono text-muted">{breakdown.percent}{'\u00A0'}%</span>
          <ChevronDown
            size={14}
            aria-hidden
            className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </div>
      </button>
      <div
        id={panelId}
        hidden={!open}
        className="mt-2 rounded-lg border border-line/50 bg-panel/80 p-3"
      >
        <ul className="space-y-1 text-sm">
          {breakdown.sources.map((source) => (
            <li key={source.key}>
              <DetailRow
                label={source.label}
                hours={source.hours}
                color={SOURCE_COLORS[source.key]}
                onClick={onSourceClick ? () => onSourceClick(source) : undefined}
              />
            </li>
          ))}
          {breakdown.free >= 0 ? (
            <li>
              <DetailRow label="Свободно" hours={breakdown.free} color="bg-muted/40" />
            </li>
          ) : (
            <li>
              <DetailRow label="Перерасход" hours={overflowHours} color="bg-danger" />
            </li>
          )}
        </ul>
      </div>
    </div>
  )
}
