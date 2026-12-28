import { CheckCircle2, Handshake, UserCheck, XCircle } from 'lucide-react'
import { INTERVIEW_STAGE_LABELS, MAX_CONTRACTS, PROBATION_WEEKS } from '../../engine/config'
import { interviewStageTokenCost, taskModelQualityFactor } from '../../engine/GameEngine'
import { traitById } from '../../engine/JobMarketEngine'
import { formatDollars } from '../../engine/money'
import { computeWeekBudget } from '../../engine/TimeBudget'
import type { AiPolicy, Application, InterviewStrategy } from '../../engine/types'
import { Badge, Btn, POLICY_LABEL, SectionTitle } from '../common'
import { useStore } from '../store'

const STRATEGY_OPTIONS: { id: InterviewStrategy; label: string }[] = [
  { id: 'honest', label: 'Честная' },
  { id: 'rely_on_ai', label: 'Полагаться на ИИ' },
  { id: 'hidden_ai', label: 'Скрытно с ИИ' },
  { id: 'hybrid', label: 'Гибридная' },
]

/** ТЗ 13.1: что даст подписание оффера — те же пересчёты, что acceptOffer делает с вакансией. */
function OfferPreview({
  salaryCents,
  contractHours,
  meetingsPerWeek,
  aiPolicy,
  traitId,
}: {
  salaryCents: number
  contractHours: number
  meetingsPerWeek: number
  aiPolicy: AiPolicy
  traitId: string
}) {
  const trait = traitById(traitId)
  const hours = Math.round(contractHours * trait.hourMult)
  const meetingHours = Math.round(meetingsPerWeek) * (trait.id === 'camera' ? 1.5 : 1)
  return (
    <div className="mt-2 rounded border border-line/50 bg-panel/60 p-2 text-[11px]">
      <div className="font-display tracking-wide text-gold">Что произойдёт</div>
      <ul className="mt-1 list-inside list-disc space-y-0.5 text-muted">
        <li>Подписан контракт: {formatDollars(salaryCents)}/нед, испытательный срок {PROBATION_WEEKS} нед.</li>
        <li>
          Нагрузка: {hours} ч + {Math.round(meetingsPerWeek)} × {trait.id === 'camera' ? 1.5 : 1} ч встреч
          {trait.earlyMeetings ? ', встречи с 07:00' : ''} — часы встреч сразу попадут в бюджет недели.
        </li>
        <li>Политика ИИ: {POLICY_LABEL[aiPolicy]}.</li>
      </ul>
    </div>
  )
}

export function InterviewsScreen() {
  const game = useStore((s) => s.game)
  const setInterviewStrategy = useStore((s) => s.setInterviewStrategy)
  const runInterviewStage = useStore((s) => s.runInterviewStage)
  const acceptOffer = useStore((s) => s.acceptOffer)
  const declineOffer = useStore((s) => s.declineOffer)
  if (!game) return null

  const capReached = game.contracts.length >= MAX_CONTRACTS
  const budget = computeWeekBudget(game)

  const stageChipClass = (status: string, current: boolean) => {
    if (status === 'passed') return 'border-crt/50 text-crt'
    if (status === 'failed') return 'border-danger/60 text-danger'
    if (current) return 'border-gold/70 text-gold'
    return 'border-line/50 text-muted'
  }

  const stageRow = (application: Application) => {
    const stage = application.stages[application.currentStageIndex]
    if (!stage) return null
    const locked = budget.free < stage.hours
    // Запрос игрока: ИИ-стратегии тратят токены на каждом этапе, честная — бесплатна.
    const tokenCost = interviewStageTokenCost(application.strategy ?? 'honest', stage.hours, taskModelQualityFactor(game))
    const tokensShort = tokenCost > game.tokenBalance
    const tokensHint =
      application.strategy === null
        ? 'Стратегии с ИИ тратят токены на каждом этапе, честная — бесплатна'
        : tokenCost === 0
          ? 'Честная стратегия — ИИ не используется, токены не тратятся'
          : `Собеседование с ИИ потратит ~${tokenCost} токенов`
    return (
      <div className="mt-3 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="font-mono text-xs text-crt">
            Этап {application.currentStageIndex + 1} из {application.stages.length}. Следующий:{' '}
            {INTERVIEW_STAGE_LABELS[stage.kind]} — {stage.hours} ч
          </div>
          <div className="font-mono text-[10px] text-muted">свободно {budget.free} / 168 ч</div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {application.stages.map((item, index) => (
            <span
              key={`${item.kind}-${index}`}
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${stageChipClass(item.status, index === application.currentStageIndex)}`}
            >
              {index + 1}. {INTERVIEW_STAGE_LABELS[item.kind]}
            </span>
          ))}
        </div>
        <div className="font-mono text-[11px] text-muted">{tokensHint}</div>
        <div className="flex items-center gap-3">
          <Btn
            variant="primary"
            disabled={locked || tokensShort || (application.status === 'applied' && application.strategy === null)}
            onClick={() => runInterviewStage(application.id)}
            title={
              locked
                ? `Не хватает ${stage.hours - budget.free} ч: перенесите этап на следующую неделю или освободите календарь`
                : tokensShort
                  ? `Не хватает ${tokenCost - game.tokenBalance} токенов: оформите подписку в AI Market или возьмите честную стратегию`
                  : application.status === 'applied' && application.strategy === null
                    ? 'Сначала выберите стратегию'
                    : undefined
            }
          >
            Пройти этап
          </Btn>
          {locked && (
            <span className="text-[11px] text-danger">
              Не хватает {stage.hours - budget.free} ч — этап уедет на следующую неделю.
            </span>
          )}
          {tokensShort && (
            <span className="text-[11px] text-danger">
              Не хватает {tokenCost - game.tokenBalance} токенов — пополните баланс в AI Market.
            </span>
          )}
          {!locked &&
            !tokensShort &&
            application.status === 'applied' &&
            application.strategy === null && (
              <span className="text-[11px] text-muted/80">без стратегии двигаться нельзя</span>
            )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <SectionTitle icon={<UserCheck size={18} />}>Собеседования</SectionTitle>

      <section>
        <h3 className="mb-2 font-display text-sm tracking-widest text-gold">ОФФЕРЫ</h3>
        {game.offers.length === 0 ? (
          <p className="text-sm text-muted">Офферов нет. HR всё ещё «сверяются с командой».</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {game.offers.map((offer) => (
              <div key={offer.id} className="rounded-lg border border-gold/50 bg-gold/5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-display text-base text-paper">{offer.vacancy.title}</div>
                    <div className="text-xs text-muted">{offer.vacancy.companyName}</div>
                  </div>
                  <Badge tone="gold">Неделя {offer.week}</Badge>
                </div>
                <div className="mt-2 font-mono text-sm text-crt">
                  {formatDollars(offer.vacancy.salaryCents)}/нед · {offer.vacancy.contractHours} ч
                </div>
                <div className="mt-1">
                  <Badge>{POLICY_LABEL[offer.vacancy.aiPolicy]}</Badge>
                </div>
                {/* ТЗ 13: приём оффера — дорогое действие; предпросмотр из фактов движка. */}
                <OfferPreview salaryCents={offer.vacancy.salaryCents} contractHours={offer.vacancy.contractHours} meetingsPerWeek={offer.vacancy.meetingsPerWeek} aiPolicy={offer.vacancy.aiPolicy} traitId={offer.vacancy.traitId} />
                <div className="mt-3 flex gap-2">
                  <Btn variant="primary" disabled={capReached} onClick={() => acceptOffer(offer.id)}>
                    <span className="inline-flex items-center gap-1.5">
                      <Handshake size={14} />
                      Принять
                    </span>
                  </Btn>
                  <Btn variant="danger" onClick={() => declineOffer(offer.id)}>
                    Отклонить
                  </Btn>
                </div>
                {capReached && (
                  <p className="mt-2 text-[11px] text-danger">
                    Уже {MAX_CONTRACTS} контракта — потолок. Календарь не выдержит пятого.
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2 font-display text-sm tracking-widest text-gold">ЗАЯВКИ</h3>
        {game.applications.length === 0 ? (
          <p className="text-sm text-muted">
            Заявок нет. Загляните в «Поиск работы» — рынок обновился на этой неделе.
          </p>
        ) : (
          <div className="space-y-3">
            {game.applications.map((application) => {
              const resolution = application.resolution
              return (
                <div key={application.id} className="rounded-lg border border-line/50 bg-panel/80 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-display text-base text-paper">{application.vacancy.title}</div>
                      <div className="text-xs text-muted">{application.vacancy.companyName}</div>
                    </div>
                    <div className="text-right font-mono text-xs text-muted">
                      {formatDollars(application.vacancy.salaryCents)}/нед
                    </div>
                  </div>

                  {application.status === 'applied' && application.strategy === null && (
                    <div className="mt-3 space-y-3">
                      <div>
                        <div className="mb-1.5 text-xs text-muted">Стратегия собеседования:</div>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {STRATEGY_OPTIONS.map((option) => {
                            return (
                              <button
                                key={option.id}
                                type="button"
                                onClick={() => setInterviewStrategy(application.id, option.id)}
                                className="rounded border border-line/50 bg-panel-2 px-2 py-1.5 font-display text-xs tracking-wide text-muted transition-colors hover:text-paper"
                              >
                                {option.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {application.status === 'applied' && application.strategy !== null && (
                    <div className="mt-2 text-xs text-muted">
                      Стратегия:{' '}
                      <span className="text-meat">
                        {STRATEGY_OPTIONS.find((option) => option.id === application.strategy)?.label}
                      </span>
                    </div>
                  )}

                  {(application.status === 'applied' || application.status === 'in_progress') && stageRow(application)}

                  {resolution && (application.status === 'rejected' || application.status === 'offered') && (
                    <div
                      className={`mt-3 rounded border p-3 ${
                        resolution.offer ? 'border-crt/50 bg-crt/10' : 'border-danger/50 bg-danger/10'
                      }`}
                    >
                      <div
                        className={`flex items-center gap-2 font-display text-sm tracking-wide ${
                          resolution.offer ? 'text-crt' : 'text-danger'
                        }`}
                      >
                        {resolution.offer ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                        {resolution.verdict}
                      </div>
                      <p className="mt-1 text-sm italic text-paper/90">«{resolution.line}»</p>
                      <p className="mt-1 text-[11px] text-muted">{resolution.explanation}</p>
                      {resolution.offer && (
                        <p className="mt-1 text-[11px] text-gold">Оффер ждёт решения в блоке выше.</p>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
