import {
  Bot,
  Brain,
  Briefcase,
  CalendarDays,
  Code2,
  GraduationCap,
  Home,
  Inbox,
  Rocket,
  UserCheck,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { SCREEN_LABELS } from '../engine/config'
import { SCREENS, type ScreenId } from '../engine/types'
import { useStore } from './store'

const NAV_ICONS: Record<ScreenId, LucideIcon> = {
  home: Home,
  jobs: Briefcase,
  interviews: UserCheck,
  work: Code2,
  calendar: CalendarDays,
  market: Bot,
  saas: Rocket,
  skills: Brain,
  finance: Wallet,
  events: Inbox,
}

// В меню не показываем: обе секции переехали внутрь экрана «Работа».
const NAV_SCREENS = SCREENS.filter((id) => id !== 'jobs' && id !== 'interviews')

export function SideNav() {
  const screen = useStore((s) => s.screen)
  const setScreen = useStore((s) => s.setScreen)
  const startTour = useStore((s) => s.startTour)
  const game = useStore((s) => s.game)

  return (
    <nav className="flex min-h-0 flex-col gap-1 overflow-y-auto border-r border-line/50 bg-panel/50 p-2 max-lg:flex-row max-lg:items-center max-lg:gap-0.5 max-lg:overflow-x-auto max-lg:border-b max-lg:border-r-0 max-lg:px-1 max-lg:py-2">
      {/* Отзыв игрока: «Поиск работы» и «Собеседования» — секции внутри «Работы», из меню убраны. */}
      {NAV_SCREENS.map((id) => {
        const Icon = NAV_ICONS[id]
        const active = screen === id || (id === 'work' && (screen === 'jobs' || screen === 'interviews'))
        const badge = id === 'events' && game && game.inbox.length > 0 ? String(game.inbox.length) : null
        return (
          <button
            key={id}
            type="button"
            onClick={() => setScreen(id)}
            aria-label={SCREEN_LABELS[id]}
            className={`relative flex items-center gap-2.5 whitespace-nowrap rounded px-3 py-2 text-left font-display text-sm tracking-wide transition-colors max-lg:h-10 max-lg:w-10 max-lg:shrink-0 max-lg:justify-center max-lg:px-0 ${
              active
                ? 'border border-meat/60 bg-meat/15 text-meat'
                : 'border border-transparent text-muted hover:bg-panel-2 hover:text-paper'
            }`}
          >
            <Icon size={16} />
            <span className="flex-1 max-lg:hidden">{SCREEN_LABELS[id]}</span>
            {badge && (
              <span className="rounded-full bg-gold px-1.5 py-0.5 font-mono text-[10px] leading-none text-ink max-lg:absolute max-lg:right-0 max-lg:top-0">
                {badge}
              </span>
            )}
          </button>
        )
      })}
      {/* ТЗ 11.3: тур первого обучения можно пройти заново в любой момент. */}
      <div className="mt-auto border-t border-line/40 pt-2 max-lg:ml-auto max-lg:mt-0 max-lg:border-t-0 max-lg:pt-0">
        <button
          type="button"
          onClick={() => startTour(0)}
          title='Пошаговый тур: часы, задачи, Meat Proxy, токены, статус работы, события, неделя'
          aria-label="Пройти обучение заново"
          className="flex w-full items-center gap-2.5 rounded border border-transparent px-3 py-2 text-left font-display text-sm tracking-wide text-muted transition-colors hover:bg-panel-2 hover:text-paper max-lg:h-10 max-lg:w-10 max-lg:shrink-0 max-lg:justify-center max-lg:px-0"
        >
          <GraduationCap size={16} />
          <span className="max-lg:hidden">Пройти обучение заново</span>
        </button>
      </div>
    </nav>
  )
}
