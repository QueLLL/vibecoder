import { Car, Landmark, Laptop, TrendingUp, Wallet } from 'lucide-react'
import {
  CAR_PRICE_CENTS,
  CAR_TRANSPORT_CENTS,
  LAPTOP_PRICE_CENTS,
  LAPTOP_QUALITY,
  WIN_NET_WORTH_CENTS,
} from '../../engine/config'
import { debtInterestCents, netWorthCents, weeklyExpenses } from '../../engine/FinanceEngine'
import { formatDollars } from '../../engine/money'
import type { CarTier, LaptopTier } from '../../engine/types'
import { Bar, Btn, Panel, SectionTitle } from '../common'
import { useStore } from '../store'

const LAPTOP_ORDER: LaptopTier[] = ['old', 'mid', 'pro', 'workstation']
const LAPTOP_LABELS: Record<LaptopTier, string> = {
  old: 'Вася-Book (старый)',
  mid: 'Средний ноутбук',
  pro: 'Про-ноутбук',
  workstation: 'Рабочая станция',
}

const CAR_ORDER: CarTier[] = ['none', 'old', 'mid', 'good']
const CAR_LABELS: Record<CarTier, string> = {
  none: 'Без машины',
  old: 'Старая машина',
  mid: 'Средняя машина',
  good: 'Добротная машина',
}

const DEBT_PAYMENT_CENTS = 10_000

function StatRow({ label, value, tone = 'text-paper' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-sm">
      <span className="text-muted">{label}</span>
      <span className={`font-mono ${tone}`}>{value}</span>
    </div>
  )
}

export function FinanceScreen() {
  const game = useStore((s) => s.game)
  const buyLaptop = useStore((s) => s.buyLaptop)
  const buyCar = useStore((s) => s.buyCar)
  const repayDebt = useStore((s) => s.repayDebt)
  if (!game) return null

  const worth = netWorthCents(game)
  const worthPct = Math.max(0, Math.min(100, (worth / WIN_NET_WORTH_CENTS) * 100))
  const expenses = weeklyExpenses(game)
  const interest = debtInterestCents(game.debtsCents)
  const plannedIncome = game.contracts.reduce((sum, c) => sum + c.baseSalaryCents, 0)
  const laptopIdx = LAPTOP_ORDER.indexOf(game.laptop)
  const carIdx = CAR_ORDER.indexOf(game.car)

  const halfDebt = Math.floor(game.debtsCents / 2)
  const maxDebt = Math.min(game.cashCents, game.debtsCents)

  return (
    <div className="space-y-5">
      <Panel>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <SectionTitle icon={<Wallet size={18} />}>Нетворс</SectionTitle>
          <span className="font-mono text-sm text-crt">{worthPct.toFixed(1)}% до миллиона</span>
        </div>
        <div className="font-display text-3xl text-gold">{formatDollars(worth)}</div>
        <div className="mt-2">
          <Bar value={worth} max={WIN_NET_WORTH_CENTS} tone="gold" />
        </div>
        <div className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-4">
          <StatRow label="Наличные" value={formatDollars(game.cashCents)} tone="text-gold" />
          <StatRow label="Ликвидные активы" value={formatDollars(game.liquidAssetsCents)} />
          <StatRow label="Долги" value={formatDollars(game.debtsCents)} tone="text-danger" />
          <StatRow label="Обязательства" value={formatDollars(game.liabilitiesCents)} tone="text-danger" />
        </div>
        <div className="mt-2">
          <StatRow label="Налогов уплачено за кампанию" value={formatDollars(game.totalTaxPaidCents)} tone="text-muted" />
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel>
          <SectionTitle icon={<TrendingUp size={16} />}>План на неделю</SectionTitle>
          <StatRow label="Доход по контрактам" value={formatDollars(plannedIncome)} tone="text-crt" />
          <div className="my-2 border-t border-line/30" />
          <StatRow label="Быт" value={formatDollars(expenses.life)} />
          <StatRow label="Интернет" value={formatDollars(expenses.internet)} />
          <StatRow label="Подписка ИИ" value={formatDollars(expenses.ai)} />
          <StatRow label="Транспорт" value={formatDollars(expenses.transport)} />
          <StatRow label="Прочее" value={formatDollars(expenses.other)} />
          <StatRow label="Проценты по долгу (2%/нед)" value={formatDollars(interest)} tone="text-danger" />
          <div className="my-2 border-t border-line/30" />
          <StatRow label="Итого расходов" value={formatDollars(expenses.total)} tone="text-danger" />
        </Panel>

        <Panel>
          <SectionTitle icon={<Landmark size={16} />}>Долг</SectionTitle>
          {game.debtsCents <= 0 ? (
            <p className="text-sm text-muted">
              Долгов нет. Банк уже скучает по вам.
            </p>
          ) : (
            <>
              <StatRow label="Текущий долг" value={formatDollars(game.debtsCents)} tone="text-danger" />
              <p className="my-2 text-xs text-muted">
                Долг капает 2% в неделю. Гасите, пока проценты не стали главной статьёй бюджета.
              </p>
              <div className="flex flex-wrap gap-2">
                <Btn
                  disabled={game.cashCents < DEBT_PAYMENT_CENTS}
                  onClick={() => repayDebt(DEBT_PAYMENT_CENTS)}
                >
                  Внести {formatDollars(DEBT_PAYMENT_CENTS)}
                </Btn>
                <Btn
                  disabled={halfDebt <= 0 || game.cashCents <= 0}
                  onClick={() => repayDebt(halfDebt)}
                >
                  Половину ({formatDollars(halfDebt)})
                </Btn>
                <Btn
                  variant="gold"
                  disabled={maxDebt <= 0}
                  onClick={() => repayDebt(maxDebt)}
                >
                  Всё возможное ({formatDollars(maxDebt)})
                </Btn>
              </div>
            </>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel>
          <SectionTitle icon={<Laptop size={16} />}>Ноутбук</SectionTitle>
          <StatRow
            label="Сейчас"
            value={`${LAPTOP_LABELS[game.laptop]} · качество ${Math.round(LAPTOP_QUALITY[game.laptop] * 100)}%`}
          />
          <p className="my-2 text-xs text-muted">
            Лучший ноутбук — быстрее вайбкодинг и эффективные тренировки. Старый — характер и ностальгия.
          </p>
          <div className="space-y-2">
            {LAPTOP_ORDER.filter((tier) => LAPTOP_ORDER.indexOf(tier) > laptopIdx).map((tier) => {
              const price = LAPTOP_PRICE_CENTS[tier]
              return (
                <div key={tier} className="flex items-center justify-between gap-2">
                  <span className="text-sm text-paper">
                    {LAPTOP_LABELS[tier]}{' '}
                    <span className="font-mono text-xs text-muted">
                      · качество {Math.round(LAPTOP_QUALITY[tier] * 100)}%
                    </span>
                  </span>
                  <Btn
                    disabled={game.cashCents < price}
                    onClick={() => buyLaptop(tier)}
                    title={game.cashCents < price ? 'Денег не хватает' : undefined}
                  >
                    Купить — {formatDollars(price)}
                  </Btn>
                </div>
              )
            })}
          </div>
        </Panel>

        <Panel>
          <SectionTitle icon={<Car size={16} />}>Машина</SectionTitle>
          <StatRow
            label="Сейчас"
            value={`${CAR_LABELS[game.car]} · транспорт ${formatDollars(CAR_TRANSPORT_CENTS[game.car])}/нед`}
          />
          <p className="my-2 text-xs text-muted">
            Лучшая машина — меньше расходов на транспорт в неделю. И статус на созвонах.
          </p>
          <div className="space-y-2">
            {CAR_ORDER.filter((tier) => CAR_ORDER.indexOf(tier) > carIdx).map((tier) => {
              const price = CAR_PRICE_CENTS[tier]
              return (
                <div key={tier} className="flex items-center justify-between gap-2">
                  <span className="text-sm text-paper">
                    {CAR_LABELS[tier]}{' '}
                    <span className="font-mono text-xs text-muted">
                      · транспорт {formatDollars(CAR_TRANSPORT_CENTS[tier])}/нед
                    </span>
                  </span>
                  <Btn
                    disabled={game.cashCents < price}
                    onClick={() => buyCar(tier)}
                    title={game.cashCents < price ? 'Денег не хватает' : undefined}
                  >
                    {price === 0 ? 'Взять бесплатно' : `Купить — ${formatDollars(price)}`}
                  </Btn>
                </div>
              )
            })}
          </div>
        </Panel>
      </div>
    </div>
  )
}
