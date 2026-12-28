import { motion } from 'framer-motion'
import { Briefcase, ChevronRight, Inbox, Rocket, Target, TrendingUp } from 'lucide-react'
import { MEME_PACK_LINES, WIN_NET_WORTH_CENTS } from '../../engine/config'
import { netWorthCents } from '../../engine/FinanceEngine'
import { inboxView } from '../../engine/GameEngine'
import { formatDollars } from '../../engine/money'
import { Badge, Bar, Btn, CATEGORY_LABEL, CATEGORY_TONE, Panel, POLICY_LABEL, SectionTitle } from '../common'
import { useStore } from '../store'

export function HomeScreen() {
  const game = useStore((s) => s.game)
  const setScreen = useStore((s) => s.setScreen)
  if (!game) return null

  const worth = netWorthCents(game)
  const worthPct = Math.max(0, Math.min(100, (worth / WIN_NET_WORTH_CENTS) * 100))
  const inbox = inboxView(game)
  const last = game.lastReport
  const lastIncome = last
    ? Object.values(last.byContract).reduce((sum, row) => sum + row.netCents, 0) +
      last.saas.reduce((sum, p) => sum + p.profitCents, 0)
    : 0
  const meme = MEME_PACK_LINES[game.week % MEME_PACK_LINES.length]

  return (
    <div className="space-y-5">
      <Panel>
        <div className="mb-2 flex items-center gap-2">
          <Target size={18} className="text-gold" />
          <h2 className="font-display text-lg tracking-wide text-gold">Цель кампании</h2>
          <span className="ml-auto font-mono text-sm text-crt">{worthPct.toFixed(1)}%</span>
        </div>
        <Bar value={worth} max={WIN_NET_WORTH_CENTS} tone="crt" />
        <div className="mt-2 flex items-baseline justify-between text-sm">
          <span className="text-muted">
            Нетворс: <span className="font-mono text-paper">{formatDollars(worth)}</span>
          </span>
          <span className="text-muted">
            До миллиона: <span className="font-mono text-gold">{formatDollars(Math.max(0, WIN_NET_WORTH_CENTS - worth))}</span>
          </span>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel>
          <div className="mb-3 flex items-center justify-between">
            <SectionTitle icon={<Briefcase size={16} />}>Контракты</SectionTitle>
            <span className="font-mono text-xs text-muted">{game.contracts.length}/4</span>
          </div>
          {game.contracts.length === 0 ? (
            <div className="text-sm text-muted">
              Работы нет. Кошелёк худеет, самооценка пока нет.
              <div className="mt-2">
                <Btn variant="gold" onClick={() => setScreen('jobs')}>
                  К вакансиям
                </Btn>
              </div>
            </div>
          ) : (
            <ul className="space-y-2">
              {game.contracts.map((contract) => (
                <li key={contract.id}>
                  <button
                    type="button"
                    onClick={() => setScreen('work')}
                    className="w-full rounded border border-line/40 bg-panel-2/50 p-2 text-left transition-colors hover:border-meat/50"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm text-paper">{contract.title}</span>
                      <span className="font-mono text-xs text-crt">
                        {formatDollars(contract.baseSalaryCents)}/нед
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <Badge tone={CATEGORY_TONE[contract.category]}>{CATEGORY_LABEL[contract.category]}</Badge>
                      <Badge>{POLICY_LABEL[contract.aiPolicy]}</Badge>
                      <span className="ml-auto font-mono text-[11px] text-muted">
                        {contract.contractHours} ч/нед
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <div className="mb-3 flex items-center justify-between">
            <SectionTitle icon={<Rocket size={16} />}>SaaS Studio</SectionTitle>
            <span className="font-mono text-xs text-muted">
              {game.saas.filter((p) => !p.sold).length}/3 активных
            </span>
          </div>
          {game.saas.length === 0 ? (
            <div className="text-sm text-muted">
              Продуктов нет. Идея есть всегда, денег — как обычно.
              <div className="mt-2">
                <Btn variant="gold" onClick={() => setScreen('saas')}>
                  В студию
                </Btn>
              </div>
            </div>
          ) : (
            <ul className="space-y-2">
              {game.saas.slice(0, 4).map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    onClick={() => setScreen('saas')}
                    className="w-full rounded border border-line/40 bg-panel-2/50 p-2 text-left transition-colors hover:border-gold/50"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm text-paper">{product.name}</span>
                      <span className="font-mono text-xs text-crt">{formatDollars(product.mrrCents)} MRR</span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted">
                      юзеров {product.activeUsers} · оценка {formatDollars(product.valuationCents)}
                      {product.sold ? ' · продан' : ''}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel>
          <div className="mb-2 flex items-center justify-between">
            <SectionTitle icon={<Inbox size={16} />}>Входящие события</SectionTitle>
            <span className="font-mono text-xs text-muted">{inbox.length}</span>
          </div>
          {inbox.length === 0 ? (
            <p className="text-sm text-muted">Входящих нет. Тишина подозрительная.</p>
          ) : (
            <>
              <ul className="mb-2 list-inside list-disc space-y-1 text-sm text-paper/90">
                {inbox.slice(0, 3).map((entry) => (
                  <li key={entry.item.instanceId}>{entry.title}</li>
                ))}
              </ul>
              <Btn onClick={() => setScreen('events')}>
                <span className="inline-flex items-center gap-1">
                  Разобрать <ChevronRight size={14} />
                </span>
              </Btn>
            </>
          )}
        </Panel>

        <Panel>
          <div className="mb-2">
            <SectionTitle icon={<TrendingUp size={16} />}>Последний отчёт</SectionTitle>
          </div>
          {!last ? (
            <p className="text-sm text-muted">Ни одной недели не закрыто. Всё впереди, как и расходы.</p>
          ) : (
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted">Неделя {last.weekId}</span>
                <span className="font-mono text-paper">нетворс {formatDollars(last.netWorthCents)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Доход</span>
                <span className="font-mono text-crt">{formatDollars(lastIncome)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">Расходы</span>
                <span className="font-mono text-danger">- {formatDollars(last.expenses.total)}</span>
              </div>
              {last.overflow > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted">Перерасход часов</span>
                  <span className="font-mono text-danger">{last.overflow} ч</span>
                </div>
              )}
              {last.fired.length > 0 && (
                <div className="text-xs text-danger">Уволен: {last.fired.join(', ')}</div>
              )}
            </div>
          )}
        </Panel>
      </div>

      <motion.p
        key={meme}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="text-center font-mono text-xs text-muted/60"
      >
        {meme}
      </motion.p>
    </div>
  )
}
