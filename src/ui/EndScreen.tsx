import { motion } from 'framer-motion'
import { Crown, Skull } from 'lucide-react'
import { GAME_SUBTITLE, WIN_NET_WORTH_CENTS } from '../engine/config'
import { netWorthCents } from '../engine/FinanceEngine'
import { formatDollars } from '../engine/money'
import { Btn } from './common'
import { useStore } from './store'

export function EndScreen() {
  const game = useStore((s) => s.game)
  const resetToStart = useStore((s) => s.resetToStart)
  if (!game || !game.outcome) return null
  const victory = game.outcome === 'victory'
  const worth = netWorthCents(game)
  const launched = game.saas.filter((product) => product.launched).length
  const sold = game.saas.filter((product) => product.sold).length

  const stats: { label: string; value: string }[] = [
    { label: 'Недель прожито', value: String(Math.max(0, game.week - 1)) },
    { label: 'Чистый капитал', value: formatDollars(worth) },
    { label: 'Наличные', value: formatDollars(game.cashCents) },
    { label: 'Долги', value: formatDollars(game.debtsCents) },
    { label: 'Налогов уплачено', value: formatDollars(game.totalTaxPaidCents) },
    { label: 'Увольнений', value: String(game.firedCount) },
    { label: 'Выгораний', value: String(game.burnoutCount) },
    { label: 'SaaS запущено / продано', value: `${launched} / ${sold}` },
    { label: 'Seed', value: String(game.seed) },
  ]

  return (
    <div className="flex min-h-screen items-center justify-center p-4 sm:p-8">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className={`w-full max-w-2xl rounded-xl border p-4 text-center sm:p-8 ${
          victory ? 'border-gold/70 bg-gold/5' : 'border-danger/70 bg-danger/5'
        }`}
      >
        <div className="mb-3 flex justify-center">
          {victory ? <Crown size={44} className="text-gold" /> : <Skull size={44} className="text-danger" />}
        </div>
        <h1 className={`font-display text-4xl tracking-wide ${victory ? 'text-gold' : 'text-danger'}`}>
          {victory ? 'КАМПАНИЯ ВЫИГРАНА' : 'КАМПАНИЯ ПРОВАЛЕНА'}
        </h1>
        <p className="mt-2 text-xs uppercase tracking-widest text-muted">
          {GAME_SUBTITLE} · цель {formatDollars(WIN_NET_WORTH_CENTS)} · {victory ? 'достигнута' : 'не достигнута'}
        </p>

        <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-paper/90">
          {game.characterSummary}
        </p>

        <div className="mx-auto mt-6 grid max-w-xl grid-cols-3 gap-x-6 gap-y-3">
          {stats.map((stat) => (
            <div key={stat.label}>
              <div className="font-mono text-sm text-paper">{stat.value}</div>
              <div className="text-[10px] uppercase tracking-wider text-muted">{stat.label}</div>
            </div>
          ))}
        </div>

        <div className="mt-8">
          <Btn variant="primary" className="px-8 py-2.5 text-base" onClick={resetToStart}>
            Новая игра
          </Btn>
        </div>
      </motion.div>
    </div>
  )
}
