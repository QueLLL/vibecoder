import { Bot, Coins, Info } from 'lucide-react'
import { effectiveModelQuality, modelById, modelWeeklyTokenGrant } from '../../engine/AIEngine'
import { taskModelQualityFactor } from '../../engine/GameEngine'
import { FREE_MODEL_WEEKLY_TOKEN_GRANT, MCP_LEVELS, MODELS, TOKEN_ROLLOVER_CAP } from '../../engine/config'
import { formatDollars } from '../../engine/money'
import type { AccessLevel } from '../../engine/types'
import { Badge, Btn, Panel, SectionTitle } from '../common'
import { useStore } from '../store'

const MCP_HINTS: Record<AccessLevel, string> = {
  read: 'Агент только читает. Испортить ничего не может, помочь тоже не сильно.',
  write: 'Агент правит файлы. Иногда те, которые не просили.',
  execute: 'Агент запускает команды. Посмотрим, что может пойти не так.',
  full: 'Агент делает всё сам. Вы — свидетель.',
}

export function MarketScreen() {
  const game = useStore((s) => s.game)
  const subscribeModel = useStore((s) => s.subscribeModel)
  const unsubscribeModel = useStore((s) => s.unsubscribeModel)
  const setMcpAccess = useStore((s) => s.setMcpAccess)
  if (!game) return null

  const current = modelById(game.modelId)
  const qualityPct = Math.round(effectiveModelQuality(game) * 100)
  const evolutionWeek = game.nextModelEvolutionWeek

  return (
    <div className="space-y-5">
      <Panel>
        <SectionTitle icon={<Coins size={18} />}>Токены</SectionTitle>
        <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm">
          <span className="text-muted">
            Баланс: <span className="font-mono text-gold">{game.tokenBalance}</span>
          </span>
          <span className="text-muted">
            Пополнение по подписке: <span className="font-mono text-paper">{modelWeeklyTokenGrant(current)}</span>
            /нед
          </span>
          <span className="text-muted">
            Плата подписки: <span className="font-mono text-paper">{current.free ? '$0' : formatDollars(current.weeklyCostCents)}</span>/нед
          </span>
          <span className="text-muted">
            Качество текущей модели: <span className="font-mono text-crt">{qualityPct}%</span>
          </span>
        </div>
        <p className="mt-2 flex items-start gap-1.5 text-xs text-muted">
          <Info size={13} className="mt-0.5 shrink-0" />
          Токены пополняются только подпиской: базовое пополнение ({FREE_MODEL_WEEKLY_TOKEN_GRANT} ток./нед) есть у
          всех, платная модель добавляет свой грант и жжёт токены задач быстрее. Плата и пополнение приходят каждую
          неделю, неиспользованное переносится, но не больше {Math.round(TOKEN_ROLLOVER_CAP * 100)}% лимита. Каждые
          8–12 недель модели эволюционируют. Ближайшая эволюция — неделя{' '}
          <span className="font-mono text-paper">{evolutionWeek}</span>.
        </p>
      </Panel>

      <Panel>
        <SectionTitle icon={<Bot size={18} />}>Подписки моделей</SectionTitle>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {MODELS.map((model) => {
            const active = game.modelId === model.id
            const bonus = game.modelBonus[model.id] ?? 0
            const modelQuality = Math.round((model.quality + bonus) * 100)
            const affordable = model.free || game.cashCents >= model.weeklyCostCents
            const grant = modelWeeklyTokenGrant(model)
            const factor = taskModelQualityFactor({ modelId: model.id, modelBonus: game.modelBonus })
            return (
              <div
                key={model.id}
                className={`rounded border p-3 transition-colors ${
                  active ? 'border-crt/60 bg-crt/5' : 'border-line/40 bg-panel-2/40'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-paper">{model.name}</span>
                  {model.free ? <Badge>бесплатная</Badge> : null}
                </div>
                <div className="mt-2 space-y-0.5 font-mono text-xs text-muted">
                  <div>
                    Качество: <span className="text-crt">{modelQuality}%</span>
                    {bonus > 0 ? <span className="text-gold"> (+эволюция)</span> : null}
                  </div>
                  <div>Пополнение: {grant} ток./нед</div>
                  <div>Плата: {model.free ? '$0' : formatDollars(model.weeklyCostCents)}/нед</div>
                </div>
                <div className="mt-2 rounded border border-line/40 bg-panel/60 p-2 text-[11px]">
                  <div className="font-display tracking-wide text-gold">Что произойдёт</div>
                  <div className="mt-1 font-mono text-muted">
                    Плата {model.free ? '$0' : formatDollars(model.weeklyCostCents)}/нед · пополнение{' '}
                    {grant} ток./нед
                  </div>
                  <div className="mt-0.5 text-muted">
                    Качество {modelQuality}% — расход токенов задач ×{factor.toFixed(2)}
                    {model.free ? ' (эталон)' : ''}. Чем выше качество, тем дороже задачи.
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  {active ? <Badge tone="crt">Активна</Badge> : null}
                  {active && !model.free ? (
                    <Btn variant="danger" onClick={() => unsubscribeModel()}>
                      Отменить подписку
                    </Btn>
                  ) : null}
                  {!active ? (
                    <Btn
                      variant="ghost"
                      disabled={!affordable}
                      onClick={() => subscribeModel(model.id)}
                      title={affordable ? undefined : 'На первую неделю подписки не хватает наличных'}
                    >
                      {model.free ? 'Перейти на бесплатную' : 'Оформить подписку'}
                    </Btn>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      </Panel>

      <Panel>
        <SectionTitle icon={<Info size={18} />}>Доступ MCP</SectionTitle>
        <p className="mb-3 text-xs text-muted">
          Чем больше агенту можно, тем больше он делает. И тем интереснее становится неделя.
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {MCP_LEVELS.map((level) => {
            const active = game.mcpAccess === level.id
            return (
              <button
                key={level.id}
                type="button"
                onClick={() => setMcpAccess(level.id)}
                className={`rounded border p-3 text-left transition-colors ${
                  active ? 'border-meat/60 bg-meat/10' : 'border-line/40 bg-panel-2/40 hover:border-line'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm text-paper">{level.label}</span>
                  {active ? <Badge tone="meat">выбран</Badge> : null}
                </div>
                <div className="mt-1 font-mono text-[11px] text-muted">
                  эффект {Math.round(level.efficiency * 100)}% · риск {Math.round(level.risk * 100)}%
                </div>
                <div className="mt-1 text-[11px] text-muted/80">{MCP_HINTS[level.id]}</div>
              </button>
            )
          })}
        </div>
      </Panel>
    </div>
  )
}
