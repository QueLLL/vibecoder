import { AnimatePresence, motion } from 'framer-motion'
import { formatDollars } from '../engine/money'
import type { HourParts, WeekReport } from '../engine/types'
import { Btn, useOverlayLock } from './common'
import { useStore } from './store'

const DAY_NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт']

function Row({ label, value, tone = '' }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-0.5 text-sm">
      <span className="text-muted">{label}</span>
      <span className={`font-mono ${tone || 'text-paper'}`}>{value}</span>
    </div>
  )
}

function HoursLine({ parts }: { parts: HourParts }) {
  const f = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))
  return (
    <div className="mt-1 font-mono text-[11px] leading-relaxed text-muted/85">
      часы: ядро {f(parts.coreHours)} · проверка {f(parts.reviewHours)} · согласование{' '}
      {f(parts.coordinationHours)} · переделки {f(parts.reworkHours)} · встречи {f(parts.meetingHours)} ·
      переключение {f(parts.contextSwitchHours)}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded border border-line/40 bg-panel-2/40 p-3">
      <h3 className="mb-2 font-display text-sm tracking-widest text-gold">{title}</h3>
      {children}
    </section>
  )
}

function ReportBody({ report, names }: { report: WeekReport; names: Record<string, string> }) {
  const nameOf = (id: string) => names[id] ?? 'Контракт'
  const contractRows = Object.entries(report.byContract)
  const income = contractRows.reduce((sum, [, row]) => sum + row.netCents, 0)
  const saasIncome = report.saas.reduce((sum, p) => sum + p.profitCents, 0)

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      <Section title="КОНТРАКТЫ">
        {contractRows.length === 0 ? (
          <p className="text-xs text-muted">Контрактов не было: зарплаты не случилось.</p>
        ) : (
          <div className="space-y-3">
            {contractRows.map(([id, row]) => (
              <div key={id} className="border-b border-line/30 pb-2 last:border-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm text-paper">{nameOf(id)}</span>
                  <span className="font-mono text-sm text-crt">{formatDollars(row.netCents)}</span>
                </div>
                <div className="font-mono text-[11px] text-muted">
                  гросс {formatDollars(row.grossCents)} · производительность{' '}
                  {Math.round(row.performance * 100)}% · качество {Math.round(row.quality * 100)}%
                </div>
                <HoursLine parts={row} />
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="ДЕНЬГИ">
        <Row label="Зарплаты (net)" value={formatDollars(income)} tone="text-crt" />
        <Row label="SaaS прибыль" value={formatDollars(saasIncome)} tone={saasIncome >= 0 ? 'text-crt' : 'text-danger'} />
        <Row label="Налоги (15%)" value={`- ${formatDollars(report.taxCents)}`} tone="text-danger" />
        <Row label="Расходы всего" value={`- ${formatDollars(report.expenses.total)}`} tone="text-danger" />
        <div className="my-1 border-t border-line/30" />
        <Row label="Быт" value={formatDollars(report.expenses.life)} />
        <Row label="Интернет и связь" value={formatDollars(report.expenses.internet)} />
        <Row label="AI-подписки" value={formatDollars(report.expenses.ai)} />
        <Row label="Транспорт" value={formatDollars(report.expenses.transport)} />
        <Row label="Прочее" value={formatDollars(report.expenses.other)} />
      </Section>

      <Section title="СОБЫТИЯ НЕДЕЛИ">
        {report.events.length === 0 ? (
          <p className="text-xs text-muted">Случилось ничего. Иногда это лучший исход.</p>
        ) : (
          <ul className="list-inside list-disc space-y-1 text-xs text-paper/90">
            {report.events.map((event, i) => (
              <li key={`${event.id}-${i}`}>{event.title}</li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="ВСТРЕЧИ И КОНФЛИКТЫ">
        <Row label="Встреч запланировано" value={String(report.meetings.length)} />
        <Row label="Конфликтов расписания" value={String(report.conflicts.length)} tone={report.conflicts.length > 0 ? 'text-danger' : ''} />
        <Row label="Пропущено встреч" value={String(report.missedMeetingIds.length)} tone={report.missedMeetingIds.length > 0 ? 'text-danger' : ''} />
        {report.conflicts.slice(0, 3).map((conflict, i) => (
          <div key={i} className="mt-1 font-mono text-[11px] text-danger/90">
            {DAY_NAMES[conflict.day] ?? `День ${conflict.day}`}: {conflict.contractIds.map(nameOf).join(' × ')}
          </div>
        ))}
        {report.fired.length > 0 && (
          <div className="mt-2 rounded border border-danger/60 bg-danger/10 p-2 text-xs text-danger">
            Увольнения: {report.fired.join(', ')}
          </div>
        )}
      </Section>

      <Section title="ВРЕМЯ">
        <Row label="Сон" value={`${report.sleep} ч`} />
        <Row label="Быт" value={`${report.life} ч`} />
        <Row label="Отдых" value={`${report.rest} ч`} />
        <Row label="Тренировки" value={`${report.training} ч`} />
        <Row label="SaaS" value={`${report.saasHours} ч`} />
        <Row label="Доступно было" value={`${report.available} ч`} />
        <Row
          label="Перерасход"
          value={`${report.overflow} ч`}
          tone={report.overflow > 0 ? 'text-danger' : 'text-crt'}
        />
      </Section>

      <Section title="SAAS">
        {report.saas.length === 0 ? (
          <p className="text-xs text-muted">Продуктов нет. Стартап-экосистема спит спокойно.</p>
        ) : (
          <div className="space-y-2">
            {report.saas.map((product) => (
              <div key={product.id} className="text-xs text-paper/90">
                <div className="flex items-baseline justify-between gap-2">
                  <span>{product.name}</span>
                  <span className="font-mono">MRR {formatDollars(product.mrrCents)}</span>
                </div>
                <div className="font-mono text-[11px] text-muted">
                  прибыль за неделю {formatDollars(product.profitCents)} · оценка{' '}
                  {formatDollars(product.valuationCents)}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  )
}

export function WeekReportModal() {
  const report = useStore((s) => s.weekReport)
  const names = useStore((s) => s.weekReportNames)
  const closeWeekReport = useStore((s) => s.closeWeekReport)
  const setScreen = useStore((s) => s.setScreen)
  const weekError = report?.weekError

  useOverlayLock(report !== null)

  return (
    <AnimatePresence>
      {report && (
        <motion.div
          key="report-backdrop"
          className="fixed inset-0 z-40 flex items-center justify-center bg-ink/85 p-3 sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-xl border border-line/60 bg-panel p-4 shadow-2xl sm:p-6"
            initial={{ scale: 0.94, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          >
            <div className="mb-4 flex items-baseline justify-between gap-4">
              {weekError ? (
                <h2 className="font-display text-2xl tracking-wide text-danger">
                  Неделя {report.weekId} не закрыта
                </h2>
              ) : (
                <h2 className="font-display text-2xl tracking-wide text-gold">
                  Неделя {report.weekId} закрыта
                </h2>
              )}
              <div className="text-right">
                <div className="font-mono text-lg text-crt">{formatDollars(report.netWorthCents)}</div>
                <div className="text-[10px] uppercase tracking-wider text-muted">нетворс</div>
              </div>
            </div>

            {weekError ? (
              <div className="rounded border border-danger/60 bg-danger/10 p-4">
                <div className="font-display text-sm tracking-wide text-danger">
                  Неделя перегружена на {weekError.overByHours} ч — в неделе всего 168 часов. Никаких
                  автосокращений: план придётся править руками.
                </div>
                <div className="mt-3 space-y-1">
                  {weekError.sources.map((source) => (
                    <button
                      key={`${source.screen}-${source.label}`}
                      type="button"
                      onClick={() => {
                        closeWeekReport()
                        setScreen(source.screen)
                      }}
                      className="flex w-full items-center justify-between rounded border border-line/50 bg-panel-2 px-3 py-1.5 text-left font-mono text-xs text-paper transition-colors hover:border-danger/60"
                      title={`Перейти на экран «${source.label}»`}
                    >
                      <span>{source.label}</span>
                      <span className="text-danger">{Math.round(source.hours)} ч →</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <ReportBody report={report} names={names} />

                {(report.victory || report.bankruptcy) && (
                  <div
                    className={`mt-4 rounded border p-3 text-center font-display tracking-wide ${
                      report.victory ? 'border-gold bg-gold/10 text-gold' : 'border-danger bg-danger/10 text-danger'
                    }`}
                  >
                    {report.victory
                      ? 'ЦЕЛЬ ДОСТИГНУТА: МИЛЛИОН НА МЯСНОМ ПРОКСИ. Кампания готова подвести итог.'
                      : 'БАНКРОТСТВО: долги и пустота победили. Кампания готова подвести итог.'}
                  </div>
                )}
              </>
            )}

            <div className="mt-5 flex justify-end">
              <Btn variant="primary" onClick={closeWeekReport}>
                {weekError ? 'Править план' : 'К главной'}
              </Btn>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
