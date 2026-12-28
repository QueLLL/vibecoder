import { useEffect } from 'react'
import type { ComponentType } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import type { ScreenId } from './engine/types'
import { useStore } from './ui/store'
import { EndScreen } from './ui/EndScreen'
import { NotificationPanel } from './ui/NotificationPanel'
import { SideNav } from './ui/SideNav'
import { StartScreen } from './ui/StartScreen'
import { TopBar } from './ui/TopBar'
import { Tutorial } from './ui/Tutorial'
import { VibeModal } from './ui/VibeModal'
import { WeekReportModal } from './ui/WeekReportModal'
import { WeekStartEventsModal } from './ui/WeekStartEventsModal'
import { HomeScreen } from './ui/screens/HomeScreen'
import { WorkScreen } from './ui/screens/WorkScreen'
import { CalendarScreen } from './ui/screens/CalendarScreen'
import { MarketScreen } from './ui/screens/MarketScreen'
import { SaasScreen } from './ui/screens/SaasScreen'
import { SkillsScreen } from './ui/screens/SkillsScreen'
import { FinanceScreen } from './ui/screens/FinanceScreen'
import { EventsScreen } from './ui/screens/EventsScreen'

const SCREEN_VIEWS: Record<ScreenId, ComponentType> = {
  home: HomeScreen,
  // «Поиск работы» и «Собеседования» — секции внутри WorkScreen; ключи экранов сохранены: на них завязаны бюджет недели и отчёты.
  jobs: WorkScreen,
  interviews: WorkScreen,
  work: WorkScreen,
  calendar: CalendarScreen,
  market: MarketScreen,
  saas: SaasScreen,
  skills: SkillsScreen,
  finance: FinanceScreen,
  events: EventsScreen,
}

function GameFrame() {
  const screen = useStore((s) => s.screen)
  const Screen = SCREEN_VIEWS[screen]

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <TopBar />
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[200px_minmax(0,1fr)_280px]">
        <SideNav />
        <main className="min-h-0 overflow-y-auto p-5">
          <AnimatePresence mode="wait">
            <motion.div
              key={screen}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.15 }}
            >
              <Screen />
            </motion.div>
          </AnimatePresence>
        </main>
        <NotificationPanel />
      </div>
    </div>
  )
}

export function App() {
  const booted = useStore((s) => s.booted)
  const started = useStore((s) => s.started)
  const game = useStore((s) => s.game)
  const weekReport = useStore((s) => s.weekReport)
  const reducedMotion = useStore((s) => s.reducedMotion)

  useEffect(() => {
    void useStore.getState().boot()
  }, [])

  const view = !booted
    ? 'boot'
    : !started || !game
      ? 'start'
      : !weekReport && game.outcome
        ? 'end'
        : 'game'

  return (
    <MotionConfig reducedMotion={reducedMotion ? 'always' : 'never'}>
      <AnimatePresence mode="wait">
        {view === 'boot' && (
          <motion.div
            key="boot"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex min-h-screen items-center justify-center"
          >
            <span className="font-mono text-sm text-muted">Загрузка сейва…</span>
          </motion.div>
        )}
        {view === 'start' && <StartScreen key="start" />}
        {view === 'end' && <EndScreen key="end" />}
        {view === 'game' && <GameFrame key="game" />}
      </AnimatePresence>
      <VibeModal />
      <WeekReportModal />
      <WeekStartEventsModal />
      <Tutorial />
    </MotionConfig>
  )
}
