import { useEffect, useId, useRef, useState } from 'react'
import {
  Battery,
  BookOpen,
  Bot,
  Brain,
  Building2,
  CircleCheck,
  Clock,
  Cpu,
  Moon,
  Star,
  TrendingUp,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

/** Показатели из ТЗ §12.1, отображаемые единым набором иконок. */
export type MetricId =
  | 'money'
  | 'tokens'
  | 'time'
  | 'energy'
  | 'stress'
  | 'fatigue'
  | 'reputation'
  | 'skills'
  | 'layoffRisk'
  | 'companyHealth'
  | 'automation'
  | 'taskQuality'
  | 'saasMrr'

/** Таблица ТЗ §12.1: показатель → иконка Lucide. */
export const METRIC_ICONS: Record<MetricId, LucideIcon> = {
  money: Wallet,
  // DERIVED_FROM_TZ_SPEC: в ТЗ «Чип / молния», взят первый вариант — чип (Cpu):
  // точнее передаёт смысл «токены LLM», Zap — запасной вариант из той же ячейки.
  tokens: Cpu,
  time: Clock,
  energy: Battery,
  // DERIVED_FROM_TZ_SPEC: в ТЗ «Голова / облако», взят первый вариант — голова (Brain).
  stress: Brain,
  fatigue: Moon,
  reputation: Star,
  skills: BookOpen,
  layoffRisk: TriangleAlert,
  companyHealth: Building2,
  automation: Bot,
  taskQuality: CircleCheck,
  saasMrr: TrendingUp,
}

const METRIC_LABELS: Record<MetricId, string> = {
  money: 'Деньги',
  tokens: 'Токены',
  time: 'Время',
  energy: 'Энергия',
  stress: 'Стресс',
  fatigue: 'Усталость',
  reputation: 'Репутация',
  skills: 'Навыки',
  layoffRisk: 'Риск увольнения',
  companyHealth: 'Здоровье компании',
  automation: 'Автоматизация',
  taskQuality: 'Качество задачи',
  saasMrr: 'SaaS MRR',
}

type MetricProps = {
  id: MetricId
  /** Текущее значение в готовом виде, напр. «$4 250» или «72%». */
  value: string
  /** Подпись рядом с иконкой; без неё показывается только иконка (ТЗ §12.1). */
  label?: string
  /** Краткое описание показателя для тултипа. */
  description?: string
  /** Изменение за неделю, напр. «+$500». */
  delta?: string
}

/** Единый показометр ТЗ §12: иконка + тултип с названием, значением, описанием и дельтой. */
export function Metric({ id, value, label, description, delta }: MetricProps) {
  const Icon = METRIC_ICONS[id]
  const name = label ?? METRIC_LABELS[id]
  const tooltipId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState(false)
  const [pinned, setPinned] = useState(false)
  const open = hovered || pinned

  // ТЗ §12.2: «не полагаться исключительно на hover» — на тач-устройствах
  // подсказка открывается нажатием и закрывается кликом вне или по Escape.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setHovered(false)
        setPinned(false)
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      if (pinned && rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setPinned(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [pinned])

  const parts: string[] = [`${name}: ${value}`]
  if (description) parts.push(description)
  if (delta) parts.push(`Изменение за неделю: ${delta}`)
  const fullText = parts.join('. ')

  return (
    <div ref={rootRef} className="relative inline-flex items-center gap-1">
      <button
        type="button"
        aria-label={fullText}
        aria-describedby={tooltipId}
        aria-expanded={pinned}
        className="inline-flex cursor-help items-center justify-center rounded p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-gold/70"
        onClick={() => setPinned((p) => !p)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
      >
        <Icon aria-hidden="true" className="h-4 w-4" />
      </button>
      {label && <span className="text-sm">{label}</span>}
      {open && (
        // Показатели живут в верхнем HUD, вверх места нет — тултип вниз от иконки.
        <div
          id={tooltipId}
          role="tooltip"
          className="pointer-events-none absolute left-1/2 top-full z-50 mt-2 w-max max-w-64 -translate-x-1/2 rounded-md border border-line/70 bg-panel-2 px-3 py-2 text-left text-xs leading-snug text-paper shadow-lg shadow-black/40"
        >
          <p>
            <span className="font-semibold">{name}:</span> {value}
          </p>
          {description && <p className="mt-0.5 text-muted">{description}</p>}
          {delta && <p className="mt-0.5 text-muted">Изменение за неделю: {delta}</p>}
        </div>
      )}
    </div>
  )
}
