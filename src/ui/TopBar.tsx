import { Volume2, VolumeX, Zap, ZapOff } from 'lucide-react'
import { modelById, modelWeeklyTokenGrant } from '../engine/AIEngine'
import { GAME_SUBTITLE, WIN_NET_WORTH_CENTS, WEEK_HOURS } from '../engine/config'
import { openTaskTokenShortage } from '../engine/GameEngine'
import { netWorthCents } from '../engine/FinanceEngine'
import { formatDollars } from '../engine/money'
import { computeWeekBudget } from '../engine/TimeBudget'
import { Metric } from './Metric'
import { TimeBar } from './TimeBar'
import { useStore } from './store'

const SAVE_TEXT = {
  idle: '',
  saving: 'сохранение…',
  saved: 'сохранено',
  error: 'ошибка сейва',
} as const

export function TopBar() {
  const game = useStore((s) => s.game)
  const soundOn = useStore((s) => s.soundOn)
  const reducedMotion = useStore((s) => s.reducedMotion)
  const saveStatus = useStore((s) => s.saveStatus)
  const toggleSound = useStore((s) => s.toggleSound)
  const toggleReducedMotion = useStore((s) => s.toggleReducedMotion)
  const endWeek = useStore((s) => s.endWeek)
  const setScreen = useStore((s) => s.setScreen)
  if (!game) return null

  const worth = netWorthCents(game)
  const worthPct = Math.max(0, Math.min(100, (worth / WIN_NET_WORTH_CENTS) * 100))
  const vibeBlocked = game.pendingVibe !== null && !game.pendingVibe.applied
  const budget = computeWeekBudget(game)
  const overByHours = Math.max(0, budget.total - WEEK_HOURS)
  const currentModel = modelById(game.modelId)
  // ТЗ 7.5: при нехватке токенов на задачи недели — предупреждение и переход в AI Market.
  const tokenShortage = openTaskTokenShortage(game)
  // Отзыв игрока: предупреждаем только о задачах активных (не закрытых досрочно) работ,
  // которые просрочатся при закрытии этой недели. Неделю это предупреждение не блокирует.
  const openDueTaskCount = game.weekTasks.filter(
    (task) =>
      task.deadlineWeek <= game.week &&
      (task.status === 'new' || task.status === 'in_progress') &&
      game.contracts.some((contract) => contract.id === task.contractId && !contract.terminated),
  ).length

  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line/50 bg-panel/70 px-4 py-2.5">
      <div className="min-w-[190px]">
        <div className="font-display text-sm tracking-widest text-meat">НЕДЕЛЯ {game.week}</div>
        <div className="text-[11px] uppercase tracking-wider text-muted">{GAME_SUBTITLE}</div>
      </div>

      {/* ТЗ 12: деньги — иконка кошелька с тултипом; числовое значение остаётся видимым рядом. */}
      <div className="flex min-w-[120px] items-center gap-1.5">
        <Metric
          id="money"
          value={formatDollars(game.cashCents)}
          description="Наличные: ваши доступные средства после завершённых операций"
        />
        <span className="font-mono text-lg leading-tight text-gold">{formatDollars(game.cashCents)}</span>
      </div>

      <div className="min-w-[180px]">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-sm text-paper">{formatDollars(worth)}</span>
          <span className="font-mono text-[11px] text-crt">{worthPct.toFixed(1)}%</span>
        </div>
        <div className="mt-0.5 h-1.5 overflow-hidden rounded bg-panel-2">
          <div className="h-full rounded bg-crt" style={{ width: `${worthPct}%` }} />
        </div>
        <div className="text-[11px] text-muted">нетворс · цель {formatDollars(WIN_NET_WORTH_CENTS)}</div>
      </div>

      {/* ТЗ 12: стресс/энергия/усталость — иконки с тултипами вместо текстовых подписей. */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1">
          <Metric
            id="stress"
            value={String(Math.round(game.stress))}
            description="Стресс растёт от переработок и событий. Тревожно при 80 и выше"
          />
          <span className="font-mono text-sm text-paper">{Math.round(game.stress)}</span>
        </div>
        <div className="flex items-center gap-1">
          <Metric
            id="energy"
            value={String(Math.round(game.energy))}
            description="Энергия падает от нагрузок. Тревожно при значениях ниже 30"
          />
          <span className="font-mono text-sm text-paper">{Math.round(game.energy)}</span>
        </div>
        <div className="flex items-center gap-1">
          <Metric
            id="fatigue"
            value={String(Math.round(game.fatigue))}
            description="Усталость копится за неделю, потолок 120"
          />
          <span className="font-mono text-sm text-paper">{Math.round(game.fatigue)}</span>
        </div>
      </div>

      {/* ТЗ 2: постоянная шкала 168 часов на каждом экране — TopBar виден всегда. */}
      <div className="flex min-w-[260px] max-w-[400px] flex-[1_1_300px]" data-tour="time-bar">
        <TimeBar
          breakdown={budget}
          overByHours={overByHours}
          weekLocked={overByHours > 0}
          onSourceClick={(source) => setScreen(source.screen)}
        />
      </div>

      <div className="flex items-center gap-1.5 rounded border border-line/50 bg-panel-2 px-2.5 py-1.5" data-tour="token-panel">
        {/* ТЗ 7.5: в топбаре — баланс и текущая модель; расход/остаток показываются рядом с действием. */}
        <Metric
          id="tokens"
          value={String(game.tokenBalance)}
          label={`${game.tokenBalance} ток. · ${currentModel.name}`}
          description={`Подписка: ${currentModel.name}. Пополнение: ${modelWeeklyTokenGrant(currentModel)} ток./нед`}
        />
      </div>

      {tokenShortage && (
        <div className="flex flex-col items-end gap-1">
          <div className="font-mono text-[11px] text-danger">
            Не хватает токенов на «{tokenShortage.taskTitle}»: нужно {tokenShortage.required}, осталось{' '}
            {tokenShortage.available}
          </div>
          <button
            type="button"
            onClick={() => setScreen('market')}
            className="rounded border border-danger/50 bg-panel-2 px-2 py-0.5 font-mono text-[11px] text-danger transition-colors hover:text-paper max-lg:min-h-10"
          >
            Пополнить в AI Market
          </button>
        </div>
      )}

      <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
        {openDueTaskCount > 0 && (
          <span className="max-w-[260px] text-right font-mono text-[11px] leading-snug text-gold">
            Незакрытых задач с дедлайном этой недели: {openDueTaskCount}. При завершении они просрочатся: минус
            отношение менеджера, минус продуктивность, плюс риск увольнения (§3.5).
          </span>
        )}
        <span
          className={`font-mono text-[11px] ${saveStatus === 'error' ? 'text-danger' : 'text-muted/80'}`}
        >
          {SAVE_TEXT[saveStatus]}
        </span>
        <button
          type="button"
          onClick={toggleSound}
          title={soundOn ? 'Выключить звук' : 'Включить звук'}
          className="rounded border border-line/60 bg-panel-2 p-2 text-muted transition-colors hover:text-paper max-lg:p-3"
        >
          {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
        </button>
        <button
          type="button"
          onClick={toggleReducedMotion}
          title={reducedMotion ? 'Уменьшенная анимация: вкл' : 'Уменьшенная анимация: выкл'}
          className={`rounded border border-line/60 bg-panel-2 p-2 transition-colors max-lg:p-3 ${
            reducedMotion ? 'text-gold' : 'text-muted hover:text-paper'
          }`}
        >
          {reducedMotion ? <ZapOff size={15} /> : <Zap size={15} />}
        </button>
        <button
          type="button"
          onClick={endWeek}
          data-tour="end-week"
          disabled={vibeBlocked || overByHours > 0}
          title={
            overByHours > 0
              ? `Неделя перегружена на ${overByHours} ч: уберите лишние часы из плана`
              : vibeBlocked
                ? 'Сначала заберите результат навайбкода'
                : 'Закрыть неделю: события, зарплаты, расходы'
          }
          className="rounded border border-meat bg-meat/90 px-4 py-2 font-display text-sm tracking-wide text-ink transition-colors hover:bg-meat disabled:cursor-not-allowed disabled:opacity-40"
        >
          Завершить неделю
        </button>
      </div>
    </header>
  )
}
