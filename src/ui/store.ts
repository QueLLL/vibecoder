import { create } from 'zustand'
import { SCHEMA_VERSION } from '../engine/config'
import * as GE from '../engine/GameEngine'
import * as FE from '../engine/FinanceEngine'
import { SAVE_LOCAL_KEY, migrateSave, readIndexedSave, writeIndexedSave } from '../persistence/save'
import { clampStepIndex } from './tour'
import type {
  CarTier,
  GameState,
  InterviewStrategy,
  LaptopTier,
  MeatProxyLevel,
  SaveBlob,
  ScreenId,
  VibeTarget,
  WeekPlan,
  WeekReport,
} from '../engine/types'

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

interface GameStore {
  booted: boolean
  started: boolean
  hasSave: boolean
  game: GameState | null
  screen: ScreenId
  soundOn: boolean
  reducedMotion: boolean
  saveStatus: SaveStatus
  weekReport: WeekReport | null
  weekReportNames: Record<string, string>
  /** Сессионный флаг: события начала недели отложены через «Позже», модалка не открывается сама. */
  weekEventsDismissed: boolean
  /** Тур первого обучения (ТЗ 11.3): текущий шаг, null — тур не идёт. Хранится в ui-части сейва. */
  tourStep: number | null
  /** Тур уже показан при первой игре — автоматически больше не запускается. */
  tourDone: boolean
  boot: () => Promise<void>
  newGame: (seed: number) => void
  continueGame: () => void
  resetToStart: () => void
  setScreen: (screen: ScreenId) => void
  startTour: (step?: number) => void
  setTourStep: (step: number | null) => void
  endTour: () => void
  toggleSound: () => void
  toggleReducedMotion: () => void
  apply: (fn: (state: GameState) => GameState) => void
  endWeek: () => void
  closeWeekReport: () => void
  applyToVacancy: (vacancyId: string) => void
  setInterviewStrategy: (applicationId: string, strategy: InterviewStrategy) => void
  runInterview: (applicationId: string) => void
  runInterviewStage: (applicationId: string) => void
  runTaskExecution: (taskId: string) => void
  acceptOffer: (offerId: string) => void
  declineOffer: (offerId: string) => void
  quitContract: (contractId: string) => void
  updatePlan: (patch: Partial<WeekPlan>) => void
  setMeatProxy: (level: MeatProxyLevel) => void
  setMcpAccess: (level: GameState['mcpAccess']) => void
  subscribeModel: (modelId: string) => void
  unsubscribeModel: () => void
  startSaas: () => void
  sellSaas: (saasId: string) => void
  resolveInboxEvent: (instanceId: string, choiceId: string) => void
  dismissWeekEvents: () => void
  showWeekEvents: () => void
  beginVibe: (target: VibeTarget) => void
  applyVibeRewards: () => void
  buyLaptop: (tier: LaptopTier) => void
  buyCar: (tier: CarTier) => void
  repayDebt: (cents: number) => void
}

let saveTimer: number | null = null

async function persist() {
  const { game, screen, soundOn, reducedMotion, tourStep, tourDone } = useStore.getState()
  if (!game) return
  const blob: SaveBlob = {
    schemaVersion: SCHEMA_VERSION,
    state: game,
    ui: { screen, soundOn, reducedMotion, tourStep, tourDone },
  }
  useStore.setState({ saveStatus: 'saving' })
  try {
    await writeIndexedSave(blob)
    try {
      window.localStorage.setItem(SAVE_LOCAL_KEY, JSON.stringify(blob))
    } catch {
      // localStorage может быть недоступен, IndexedDB уже сохранил
    }
    useStore.setState({ saveStatus: 'saved' })
  } catch {
    useStore.setState({ saveStatus: 'error' })
  }
}

function scheduleSave() {
  if (saveTimer !== null) window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    saveTimer = null
    void persist()
  }, 500)
}

export const useStore = create<GameStore>()((set, get) => ({
  booted: false,
  started: false,
  hasSave: false,
  game: null,
  screen: 'home',
  soundOn: true,
  reducedMotion: false,
  saveStatus: 'idle',
  weekReport: null,
  weekReportNames: {},
  weekEventsDismissed: false,
  tourStep: null,
  tourDone: false,

  boot: async () => {
    let blob: SaveBlob | null = null
    try {
      blob = await readIndexedSave()
    } catch {
      blob = null
    }
    if (!blob) {
      try {
        const raw = window.localStorage.getItem(SAVE_LOCAL_KEY)
        if (raw) blob = migrateSave(JSON.parse(raw) as unknown)
      } catch {
        blob = null
      }
    }
    if (blob) {
      set({
        game: blob.state,
        hasSave: true,
        screen: blob.ui?.screen ?? 'home',
        soundOn: blob.ui?.soundOn ?? true,
        reducedMotion: blob.ui?.reducedMotion ?? false,
        // ТЗ 11.3: недопройденный тур возобновляется с сохранённого шага.
        tourStep: blob.ui?.tourStep ?? null,
        tourDone: blob.ui?.tourDone ?? false,
        booted: true,
      })
    } else {
      set({ booted: true })
    }
  },

  newGame: (seed) => {
    const game = GE.createInitialState(seed)
    set({
      game,
      started: true,
      screen: 'home',
      weekReport: null,
      weekReportNames: {},
      weekEventsDismissed: false,
      // ТЗ 11.3: тур показывается только при первой игре.
      tourStep: get().tourDone ? null : 0,
      hasSave: true,
      saveStatus: 'idle',
    })
    scheduleSave()
  },

  continueGame: () => set({ started: true, weekReport: null, weekEventsDismissed: false }),

  resetToStart: () =>
    set({
      started: false,
      game: null,
      weekReport: null,
      weekReportNames: {},
      weekEventsDismissed: false,
      // Кампания стирается — новый прогон снова первая игра, тур покажется заново.
      tourStep: null,
      tourDone: false,
      hasSave: false,
      screen: 'home',
      saveStatus: 'idle',
    }),

  setScreen: (screen) => set({ screen }),

  startTour: (step = 0) => {
    set({ tourStep: clampStepIndex(step) })
    scheduleSave()
  },

  setTourStep: (step) => {
    set({ tourStep: step === null ? null : clampStepIndex(step) })
    scheduleSave()
  },

  endTour: () => {
    set({ tourStep: null, tourDone: true })
    scheduleSave()
  },

  toggleSound: () => {
    set({ soundOn: !get().soundOn })
    scheduleSave()
  },

  toggleReducedMotion: () => {
    set({ reducedMotion: !get().reducedMotion })
    scheduleSave()
  },

  apply: (fn) => {
    const game = get().game
    if (!game) return
    const next = fn(game)
    if (next === game) return
    set({ game: next })
    scheduleSave()
  },

  endWeek: () => {
    const game = get().game
    if (!game) return
    const names: Record<string, string> = {}
    for (const contract of game.contracts) names[contract.id] = contract.companyName
    const { state, report } = GE.advanceWeek(game)
    set({ game: state, weekReport: report, weekReportNames: names, weekEventsDismissed: false, screen: 'home' })
    scheduleSave()
  },

  closeWeekReport: () => set({ weekReport: null, screen: 'home' }),

  applyToVacancy: (vacancyId) => get().apply((s) => GE.applyToVacancy(s, vacancyId)),
  setInterviewStrategy: (applicationId, strategy) =>
    get().apply((s) => GE.setInterviewStrategy(s, applicationId, strategy)),
  runInterview: (applicationId) => get().apply((s) => GE.runInterview(s, applicationId)),
  runInterviewStage: (applicationId) => get().apply((s) => GE.runInterviewStage(s, applicationId)),
  runTaskExecution: (taskId) => get().apply((s) => GE.runTaskExecution(s, taskId)),
  acceptOffer: (offerId) => get().apply((s) => GE.acceptOffer(s, offerId)),
  declineOffer: (offerId) => get().apply((s) => GE.declineOffer(s, offerId)),
  quitContract: (contractId) => get().apply((s) => GE.quitContract(s, contractId)),
  updatePlan: (patch) => get().apply((s) => GE.updatePlan(s, patch)),
  setMeatProxy: (level) => get().apply((s) => GE.setMeatProxy(s, level)),
  setMcpAccess: (level) => get().apply((s) => GE.setMcpAccess(s, level)),
  subscribeModel: (modelId) => get().apply((s) => GE.subscribeModel(s, modelId)),
  unsubscribeModel: () => get().apply((s) => GE.unsubscribeModel(s)),
  startSaas: () => get().apply((s) => GE.startSaas(s)),
  sellSaas: (saasId) => get().apply((s) => GE.sellSaas(s, saasId)),
  resolveInboxEvent: (instanceId, choiceId) => get().apply((s) => GE.resolveInboxEvent(s, instanceId, choiceId)),
  dismissWeekEvents: () => set({ weekEventsDismissed: true }),
  showWeekEvents: () => set({ weekEventsDismissed: false }),
  beginVibe: (target) => get().apply((s) => GE.beginVibe(s, target)),
  applyVibeRewards: () => get().apply((s) => GE.applyVibeRewards(s)),
  buyLaptop: (tier) => get().apply((s) => FE.buyLaptop(s, tier)),
  buyCar: (tier) => get().apply((s) => FE.buyCar(s, tier)),
  repayDebt: (cents) => get().apply((s) => FE.repayDebt(s, cents)),
}))
