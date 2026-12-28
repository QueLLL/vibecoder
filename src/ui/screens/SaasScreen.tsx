import { Rocket, Users } from 'lucide-react'
import {
  SAAS_MVP_COST_CENTS,
  SAAS_MVP_HOURS,
  SAAS_MVP_TOKENS,
} from '../../engine/config'
import { automationEfficiency } from '../../engine/derived'
import { formatDollars } from '../../engine/money'
import type { SaasProduct } from '../../engine/types'
import {
  Badge,
  Bar,
  Btn,
  MEAT_PROXY_LABELS,
  Panel,
  SectionTitle,
  Slider,
  VibeButton,
} from '../common'
import { useStore } from '../store'

const MAX_ACTIVE_SAAS = 3
const SAAS_HOURS_CAP = 40

function StatusBadge({ product }: { product: SaasProduct }) {
  if (product.sold) return <Badge tone="gold">Продан</Badge>
  if (product.launched) return <Badge tone="crt">Запущен</Badge>
  return <Badge>В разработке</Badge>
}

export function SaasScreen() {
  const game = useStore((s) => s.game)
  const startSaas = useStore((s) => s.startSaas)
  const sellSaas = useStore((s) => s.sellSaas)
  const updatePlan = useStore((s) => s.updatePlan)
  if (!game) return null

  const activeCount = game.saas.filter((p) => !p.sold).length
  const plan = game.weekPlan

  return (
    <div className="space-y-5">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionTitle icon={<Rocket size={18} />}>Студия</SectionTitle>
          <Btn
            variant="gold"
            disabled={activeCount >= MAX_ACTIVE_SAAS || game.cashCents < SAAS_MVP_COST_CENTS}
            onClick={() => startSaas()}
            title={
              activeCount >= MAX_ACTIVE_SAAS
                ? 'Три активных продукта — это уже не стартап, а цирк'
                : game.cashCents < SAAS_MVP_COST_CENTS
                  ? `На MVP не хватает ${formatDollars(SAAS_MVP_COST_CENTS - game.cashCents)}`
                  : undefined
            }
          >
            Запустить MVP за {formatDollars(SAAS_MVP_COST_CENTS)}
          </Btn>
        </div>
        {/* ТЗ 13: старт SaaS списывает деньги сразу — предпросмотр до подтверждения. */}
        <div className="mt-2 rounded border border-line/50 bg-panel/60 p-2 text-[11px]">
          <div className="font-display tracking-wide text-gold">Что произойдёт</div>
          <ul className="mt-1 list-inside list-disc space-y-0.5 text-muted">
            <li>Сейчас спишется {formatDollars(SAAS_MVP_COST_CENTS)} из {formatDollars(game.cashCents)} наличных.</li>
            <li>Новый продукт появится в студии в статусе «В разработке».</li>
            <li>Дальше MVP потребует {SAAS_MVP_HOURS} ч и {SAAS_MVP_TOKENS} токенов — задачами на вкладке «SaaS» экрана «Работа».</li>
          </ul>
        </div>
        <p className="text-xs text-muted">
          MVP потребует {SAAS_MVP_HOURS} ч и {SAAS_MVP_TOKENS} токенов — работа разбита на задачи на экране «Работа».
          Активных продуктов: {activeCount}/{MAX_ACTIVE_SAAS}.
        </p>
        <p className="mt-1 text-xs text-muted">
          Автоматизация SaaS задаётся общим Meat Proxy: {game.meatProxy} · {MEAT_PROXY_LABELS[game.meatProxy]} (
          {Math.round(automationEfficiency(game.meatProxy) * 100)}%). Регулятор — на экране «Работа».
        </p>
      </Panel>

      {game.saas.length === 0 ? (
        <Panel>
          <p className="text-sm text-muted">
            Продуктов нет. Идея витает в воздухе, осталось нажать кнопку выше.
          </p>
        </Panel>
      ) : (
        <div className="space-y-4">
          {game.saas.map((product) => {
            const hours = plan.saasHours[product.id] ?? 0
            const profitTone = product.weeklyProfitCents >= 0 ? 'crt' : 'danger'
            return (
              <Panel key={product.id} className={product.sold ? 'opacity-70' : ''}>
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="font-display text-lg text-meat">{product.name}</span>
                    <span className="ml-2 text-xs italic text-muted">«{product.slogan}»</span>
                  </div>
                  <StatusBadge product={product} />
                </div>

                {!product.launched && !product.sold && (
                  <div className="mb-3 grid grid-cols-2 gap-3">
                    <Bar
                      value={product.hoursInvested}
                      max={SAAS_MVP_HOURS}
                      tone="gold"
                      label="Часы в MVP"
                      suffix={` / ${SAAS_MVP_HOURS} ч`}
                    />
                    <Bar
                      value={product.tokensSpent}
                      max={SAAS_MVP_TOKENS}
                      tone="crt"
                      label="Токены в MVP"
                      suffix={` / ${SAAS_MVP_TOKENS}`}
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm xl:grid-cols-3">
                  <div className="flex justify-between gap-2">
                    <span className="flex items-center gap-1 text-muted">
                      <Users size={13} /> Юзеры
                    </span>
                    <span className="font-mono text-paper">
                      {product.activeUsers}
                      {product.newUsers > 0 ? <span className="text-crt"> +{product.newUsers}</span> : null}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">MRR</span>
                    <span className="font-mono text-gold">{formatDollars(product.mrrCents)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Прибыль за нед.</span>
                    <span className={`font-mono ${profitTone === 'crt' ? 'text-crt' : 'text-danger'}`}>
                      {product.weeklyProfitCents >= 0 ? '' : '-'}
                      {formatDollars(Math.abs(product.weeklyProfitCents))}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Оценка</span>
                    <span className="font-mono text-paper">{formatDollars(product.valuationCents)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Реализуемо сейчас</span>
                    <span className="font-mono text-paper">{formatDollars(product.realizableCents)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted">Недель прибыли подряд</span>
                    <span className="font-mono text-paper">{product.profitStreak}</span>
                  </div>
                </div>

                <div className="mt-2">
                  <Bar
                    value={product.techDebt}
                    max={200}
                    tone="danger"
                    label="Техдолг"
                  />
                </div>

                {!product.sold && product.launched && (
                  <div className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <Slider
                      label="Часы на этой неделе"
                      min={0}
                      max={SAAS_HOURS_CAP}
                      value={Math.min(hours, SAAS_HOURS_CAP)}
                      onChange={(v) =>
                        updatePlan({ saasHours: { ...plan.saasHours, [product.id]: v } })
                      }
                      valueLabel={`${hours} ч`}
                      hint="Без часов продукт стоит на месте, как карьера джуна после релиза ИИ."
                    />
                    <VibeButton
                      target={{ kind: 'saas', saasId: product.id }}
                      usedOutcome={game.weekVibes['saas:' + product.id] ?? null}
                    />
                  </div>
                )}

                {/* Часы MVP больше не планируются слайдером: MVP делается задачами на экране «Работа». */}
                {!product.sold && !product.launched && (
                  <div className="mt-3 rounded border border-line/40 bg-panel-2/60 p-2 text-[11px] text-muted">
                    Работа над MVP разбита на задачи — выполняйте их на экране «Работа», вкладка «SaaS».
                    Прогресс MVP — выполненные задачи.
                  </div>
                )}

                {!product.sold && (
                  <div className="mt-3">
                    <Btn
                      disabled={product.valuationCents <= 0}
                      onClick={() => sellSaas(product.id)}
                      title={
                        product.valuationCents <= 0
                          ? 'Продавать пока нечего: оценка нулевая'
                          : 'Продать по оценке со скидкой покупателя'
                      }
                    >
                      Продать
                    </Btn>
                  </div>
                )}
              </Panel>
            )
          })}
        </div>
      )}
    </div>
  )
}
