import { useEffect, useId, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Briefcase, LogOut, Users } from 'lucide-react'
import { tokenShortageMessage } from '../../engine/AIEngine'
import { SAAS_MVP_HOURS, SAAS_MVP_TOKENS, SKILL_LABELS } from '../../engine/config'
import { computeContextHints } from '../../engine/HintsEngine'
import { evaluateTaskExecution, jobRiskInput } from '../../engine/GameEngine'
import type { TaskEvaluation } from '../../engine/GameEngine'
import { computeJobRisk } from '../../engine/RiskEngine'
import type { RiskBand } from '../../engine/RiskEngine'
import { formatDollars } from '../../engine/money'
import {
  buildContractTaskQueue,
  openSaasTasks,
  SAAS_CONTRACT_ID,
  saasTasksForProduct,
} from '../../engine/SaasTasksEngine'
import type { Task } from '../../engine/TaskTypes'
import type { AiErrorRisk, TaskCategory, TaskImportance, TaskStatus } from '../../engine/TaskTypes'
import { jobCompletionSummary } from '../../engine/TaskEngine'
import type { Contract, GameState, SaasProduct } from '../../engine/types'
import {
  Badge,
  Bar,
  Btn,
  CATEGORY_LABEL,
  MeatProxyControl,
  MEAT_PROXY_LABELS,
  Panel,
  POLICY_LABEL,
  SectionTitle,
} from '../common'
import { TaskResultModal, type TaskResultView } from '../TaskResultModal'
import { useStore } from '../store'
import { InterviewsScreen } from './InterviewsScreen'
import { JobsScreen } from './JobsScreen'

const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  new: 'Новая',
  in_progress: 'В работе',
  done: 'Выполнена',
  done_with_errors: 'Выполнена с ошибками',
  overdue: 'Просрочена',
  failed: 'Провалена',
}

const TASK_STATUS_TONE: Record<TaskStatus, 'muted' | 'gold' | 'crt' | 'danger'> = {
  new: 'muted',
  in_progress: 'gold',
  done: 'crt',
  done_with_errors: 'gold',
  overdue: 'danger',
  failed: 'danger',
}

const IMPORTANCE_LABEL: Record<TaskImportance, string> = {
  normal: 'Обычная',
  high: 'Важная',
  critical: 'Критичная',
}

const AI_RISK_LABEL: Record<AiErrorRisk, string> = {
  none: 'нет',
  low: 'низкий',
  medium: 'средний',
  high: 'высокий',
}

const TASK_CATEGORY_LABEL = CATEGORY_LABEL as Record<TaskCategory, string>

const OPEN_STATUSES: TaskStatus[] = ['new', 'in_progress', 'overdue']

function TaskCard({
  evaluation,
  onResult,
  onCleared,
}: {
  evaluation: TaskEvaluation
  /** ТЗ A.7: результат показывается модалкой уровня секции — панель может переключиться на другую компанию. */
  onResult?: (view: TaskResultView) => void
  /** Вызывается после выполнения, когда у компании задачи не осталось открытых задач. */
  onCleared?: () => void
}) {
  const runTaskExecution = useStore((s) => s.runTaskExecution)
  const setScreen = useStore((s) => s.setScreen)
  const game = useStore((s) => s.game)
  const { task, preview, precheck, warnings } = evaluation
  const executable = precheck.ok
  const blocker = precheck.blockers[0]
  const tokensBlocker = precheck.blockers.find((item) => item.type === 'tokens')
  const finished = task.status === 'done' || task.status === 'done_with_errors' || task.status === 'failed'

  const executeTask = () => {
    const before = task.status
    runTaskExecution(task.id)
    const fresh = useStore.getState().game
    if (!fresh) return
    const after =
      fresh.weekTasks.find((item) => item.id === task.id) ??
      fresh.saasTasks.find((item) => item.id === task.id)
    if (!after || after.status === before) return
    const opKind = task.contractId === SAAS_CONTRACT_ID ? 'saas' : 'task'
    const note = fresh.notifications.find((item) => item.id === `task-${fresh.week}:${opKind}:${task.id}`)
    // ТЗ A.4: задачи кончились у всей компании — панель переключается на следующую по дедлайну.
    const contractCleared = ![...fresh.weekTasks, ...fresh.saasTasks].some(
      (item) =>
        item.contractId === task.contractId &&
        item.companyName === task.companyName &&
        OPEN_STATUSES.includes(item.status),
    )
    onResult?.({
      status: after.status,
      workslop: (note?.text ?? '').includes('Workslop'),
      soloMode: evaluation.soloMode,
      note: note?.text ?? '',
    })
    if (contractCleared) onCleared?.()
  }

  return (
    <div className="rounded border border-line/40 bg-panel-2/60 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="font-display text-sm text-paper">{task.title}</div>
        <div className="flex gap-1.5">
          <Badge tone={TASK_STATUS_TONE[task.status]}>{TASK_STATUS_LABEL[task.status]}</Badge>
          <Badge tone={task.importance === 'critical' ? 'danger' : task.importance === 'high' ? 'gold' : 'muted'}>
            {IMPORTANCE_LABEL[task.importance]}
          </Badge>
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">{task.description}</p>

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted">
        <span>Категория: {TASK_CATEGORY_LABEL[task.category]}</span>
        <span>Сложность: {task.complexity}/5</span>
        <span>База: {task.baseHours} ч</span>
        <span>Дедлайн: неделя {task.deadlineWeek}</span>
      </div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {preview.requiredSkills.map((req) => (
          <Badge key={req.skillId}>
            {SKILL_LABELS[req.skillId]}: ур. {req.level}
          </Badge>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-danger/80">Последствия провала: {task.failurePenalty}</p>

      <div className="mt-2 rounded border border-line/40 bg-panel/60 p-2">
        <div className="font-display text-[11px] tracking-wide text-gold">Что произойдёт</div>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted">
          <span>Часы: {preview.hoursLabel}</span>
          <span>Токены: {preview.tokens}</span>
          {/* ТЗ 7.5: остаток после выполнения — рядом с действием. */}
          <span>Останется: {Math.max(0, (game?.tokenBalance ?? 0) - preview.tokens)}</span>
          <span>Риск ошибок ИИ: {AI_RISK_LABEL[preview.aiErrorRisk]}</span>
        </div>
        {warnings.length > 0 && (
          <div className="mt-1 space-y-0.5 text-[11px] text-danger">
            {warnings.map((warning) => (
              <div key={warning}>{warning}</div>
            ))}
          </div>
        )}
      </div>

      {evaluation.soloMode && evaluation.missingSkills.length > 0 && (
        <div className="mt-2 rounded border border-danger/40 bg-danger/5 p-2 text-[11px] text-danger">
          Навыков не хватает для самостоятельной работы:
          <div className="mt-1 space-y-0.5 font-mono">
            {evaluation.missingSkills.map((gap) => (
              <div key={gap.skillId}>
                {SKILL_LABELS[gap.skillId]}: требуется {gap.required}, сейчас {gap.current}
              </div>
            ))}
          </div>
          {/* ТЗ 6: при Meat Proxy ≥ 1 ИИ компенсирует нехватку навыков. */}
          <div className="mt-2 text-muted">
            Поднимите Meat Proxy — задачу выполнит ИИ и компенсирует нехватку навыков (ТЗ 6).
          </div>
        </div>
      )}

      {finished ? (
        <div className="mt-2 font-mono text-[11px] text-muted">
          Итог: {task.actualHours ?? 0} ч, токены: {task.tokensSpent ?? 0}.
        </div>
      ) : (
        <div className="mt-2">
          <motion.div
            className="inline-block"
            whileHover={executable ? { scale: 1.02 } : undefined}
            whileTap={executable ? { scale: 0.97 } : undefined}
          >
            <Btn
              variant="primary"
              disabled={!executable}
              title={executable ? undefined : blocker?.message}
              onClick={executeTask}
            >
              {evaluation.soloMode ? 'СДЕЛАТЬ САМОМУ' : `НАВАЙБКОДИТЬ · ${preview.tokens} ток.`}
            </Btn>
          </motion.div>
          {!executable && blocker?.fixHint && <div className="mt-1 text-[11px] text-muted">{blocker.fixHint}</div>}
        </div>
      )}

      {/* ТЗ 7.3: нехватка токенов — требуемое количество, остаток и переход в AI Market. */}
      {!finished &&
        !executable &&
        tokensBlocker &&
        tokensBlocker.required !== undefined &&
        tokensBlocker.current !== undefined && (
          <div className="mt-2 rounded border border-danger/40 bg-danger/5 p-2 text-[11px] text-danger">
            <div>
              {tokenShortageMessage(`выполнения задачи «${task.title}»`, tokensBlocker.required, tokensBlocker.current)}
            </div>
            <div className="mt-2">
              <Btn variant="gold" onClick={() => setScreen('market')}>
                Оформить подписку в AI Market
              </Btn>
            </div>
          </div>
        )}
    </div>
  )
}

const RISK_BAND_TONE: Record<RiskBand, 'crt' | 'gold' | 'meat' | 'danger'> = {
  excellent: 'crt',
  stable: 'crt',
  questionable: 'gold',
  threatened: 'meat',
  critical: 'danger',
  fired: 'danger',
}

/** ТЗ 10.1–10.2: риск увольнения по одному контракту. Цвет полосы не единственный носитель: есть число и bandLabel. */
function JobRiskGauge({ game, contract }: { game: GameState; contract: Contract }) {
  const risk = computeJobRisk(jobRiskInput(game, contract))
  const tooltipId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [hovered, setHovered] = useState(false)
  const [pinned, setPinned] = useState(false)
  const open = hovered || pinned

  // Тач-устройства: тултип по клику, закрытие — клик вне или Escape (как в Metric).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setHovered(false)
        setPinned(false)
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      if (pinned && rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setPinned(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [pinned])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={`Риск увольнения: ${risk.riskPercent}%, ${risk.bandLabel}`}
        aria-describedby={tooltipId}
        aria-expanded={pinned}
        className="block w-full cursor-help rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-gold/70"
        onClick={() => setPinned((p) => !p)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
      >
        <Bar
          value={risk.riskPercent}
          max={100}
          tone={RISK_BAND_TONE[risk.band]}
          label={`Риск увольнения · ${risk.bandLabel}`}
          suffix="%"
        />
      </button>
      {open && (
        <div
          id={tooltipId}
          role="tooltip"
          className="absolute right-0 top-full z-30 mt-2 w-72 rounded-md border border-line/70 bg-panel-2 px-3 py-2 text-left text-xs leading-snug text-paper shadow-lg shadow-black/40"
        >
          <p>
            <span className="font-semibold">Риск увольнения:</span> {risk.riskPercent}% · {risk.bandLabel}
          </p>
          {risk.reasons.length > 0 ? (
            <ul className="mt-1 list-inside list-disc space-y-0.5 text-muted">
              {risk.reasons.map((reason, i) => (
                <li key={`${reason}-${i}`}>{reason}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-muted">Причин для беспокойства нет.</p>
          )}
          {risk.tips.length > 0 && <p className="mt-1 text-muted">Как снизить: {risk.tips.join(' ')}</p>}
        </div>
      )}
    </div>
  )
}

function taskCountLabel(count: number): string {
  const mod10 = count % 10
  const mod100 = count % 100
  if (mod10 === 1 && mod100 !== 11) return `${count} задача`
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} задачи`
  return `${count} задач`
}

/** ТЗ A.3: очередь задач — по одной крупной карточке, под ней компактный список следующих и прогресс. */
function TaskQueue({
  tasks,
  totalTasks,
  onResult,
  onCleared,
}: {
  /** Открытые задачи компании в порядке очереди. */
  tasks: Task[]
  /** Все задачи недели компании — по ним считается прогресс «Выполнено X из Y». */
  totalTasks: Task[]
  onResult?: (view: TaskResultView) => void
  onCleared?: () => void
}) {
  const game = useStore((s) => s.game)
  if (!game) return null
  const evaluations = tasks
    .map((task) => evaluateTaskExecution(game, task.id))
    .filter((item): item is TaskEvaluation => item !== null)
  const currentIndex = evaluations.findIndex((item) => OPEN_STATUSES.includes(item.task.status))
  if (currentIndex === -1) return null
  const current = evaluations[currentIndex]!
  const upcoming = evaluations.slice(currentIndex + 1, currentIndex + 4)
  const extraCount = evaluations.length - currentIndex - 1 - upcoming.length
  const completedCount = totalTasks.filter(
    (task) => task.status === 'done' || task.status === 'done_with_errors',
  ).length

  return (
    <div className="space-y-2">
      <TaskCard key={current.task.id} evaluation={current} onResult={onResult} onCleared={onCleared} />
      {upcoming.length > 0 && (
        <div className="rounded border border-line/40 bg-panel-2/60 p-2">
          <div className="font-display text-[11px] tracking-wide text-muted">Дальше в очереди</div>
          <ul className="mt-1 space-y-0.5 font-mono text-[11px] text-muted">
            {upcoming.map((item) => (
              <li key={item.task.id} className="flex flex-wrap justify-between gap-x-3">
                <span className="text-paper">{item.task.title}</span>
                <span>
                  {item.task.baseHours} ч · дедлайн: неделя {item.task.deadlineWeek}
                </span>
              </li>
            ))}
          </ul>
          {extraCount > 0 && <div className="mt-1 text-[11px] text-muted">и ещё {extraCount}…</div>}
        </div>
      )}
      {totalTasks.length > 0 && (
        <div className="font-mono text-[11px] text-muted">
          Выполнено {completedCount} из {totalTasks.length}
        </div>
      )}
    </div>
  )
}

function ContractPanel({
  contract,
  onResult,
  onCleared,
}: {
  contract: Contract
  /** ТЗ A.7: результат всплывает в модалку уровня секции. */
  onResult?: (view: TaskResultView) => void
  onCleared: () => void
}) {
  const game = useStore((s) => s.game)
  const updatePlan = useStore((s) => s.updatePlan)
  const quitContract = useStore((s) => s.quitContract)
  const [confirmQuit, setConfirmQuit] = useState(false)
  if (!game) return null

  const cheating = game.weekPlan.cheating[contract.id] ?? false
  const setCheating = (value: boolean) => {
    updatePlan({ cheating: { ...game.weekPlan.cheating, [contract.id]: value } })
  }
  const tasks = game.weekTasks.filter((task) => task.contractId === contract.id)
  const openTasksCount = tasks.filter((task) => OPEN_STATUSES.includes(task.status)).length
  const summary = jobCompletionSummary(tasks, contract.contractHours)
  // ТЗ A.4: порядок очереди компании — дедлайн, затем важность, затем объём.
  const queueTasks = buildContractTaskQueue(tasks)[0]?.tasks ?? []

  return (
    <div className="rounded-lg border border-line/50 bg-panel/80 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-display text-base text-paper">{contract.title}</div>
          <div className="text-xs text-muted">{contract.companyName}</div>
        </div>
        <Badge tone={contract.aiPolicy === 'strict' ? 'danger' : contract.aiPolicy === 'native' ? 'crt' : 'gold'}>
          {POLICY_LABEL[contract.aiPolicy]}
        </Badge>
      </div>

      <div className="mt-2 grid grid-cols-4 gap-2 font-mono text-xs">
        <div>
          <div className="text-paper">{formatDollars(contract.baseSalaryCents)}</div>
          <div className="text-[10px] text-muted">база в неделю</div>
        </div>
        <div>
          <div className="text-paper">{contract.contractHours} ч</div>
          <div className="text-[10px] text-muted">нагрузка</div>
        </div>
        <div>
          <div className="text-paper">
            {contract.meetingsPerWeek} × {contract.meetingDurationHours} ч
          </div>
          <div className="text-[10px] text-muted">встречи{contract.earlyMeetings ? ', с 07:00' : ''}</div>
        </div>
        <div>
          <div className="text-paper">
            {contract.weeksEmployed}/{contract.probationWeeks} нед
          </div>
          <div className="text-[10px] text-muted">стаж / испытательный</div>
        </div>
      </div>

      {/* ТЗ 10: риск независим по каждой работе; ТЗ A.5: риск и экономия — в шапке компании. */}
      <div className="mt-3 grid gap-3 xl:grid-cols-2">
        <div data-tour="job-risk">
          <JobRiskGauge game={game} contract={contract} />
        </div>
        <div className="rounded border border-line/40 bg-panel-2/60 p-2">
          <div className="font-display text-[11px] tracking-wide text-crt">Досрочное завершение</div>
          <div className="mt-0.5 font-mono text-sm text-paper">Сэкономлено {summary.savedHours} ч</div>
          <div className="text-[10px] text-muted">
            Потрачено {summary.spentHours} ч из {contract.contractHours} ч недельной нагрузки.
          </div>
        </div>
      </div>

      {contract.aiPolicy === 'strict' && (
        <div className="mt-3 rounded border border-danger/40 bg-danger/5 p-2 text-xs text-muted">
          Политика компании запрещает ИИ: выполнение задач через Meat Proxy ≥ 3 блокируется.
          <label className="mt-2 flex cursor-pointer items-start gap-2 text-danger">
            <input
              type="checkbox"
              checked={cheating}
              onChange={(e) => setCheating(e.target.checked)}
              className="mt-0.5 accent-meat"
            />
            <span>Скрытно юзать ИИ. Риск: заметят — увольнение, контракт на виду.</span>
          </label>
        </div>
      )}

      {tasks.length === 0 ? (
        <div className="mt-3 rounded border border-line/40 bg-panel-2/60 p-3 text-center text-sm text-muted">
          Задач на этой неделе у работы нет.
        </div>
      ) : openTasksCount === 0 ? (
        <div className="mt-3 rounded border border-line/40 bg-panel-2/60 p-3 text-center text-sm text-muted">
          Все задачи этой работы выполнены — сэкономлено {summary.savedHours} ч.
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <div className="font-display text-sm tracking-wide text-crt">Задачи недели</div>
          <TaskQueue tasks={queueTasks} totalTasks={tasks} onResult={onResult} onCleared={onCleared} />
        </div>
      )}

      <div className="mt-3 flex flex-col items-start justify-between gap-3 xl:flex-row">
        <div className="text-xs leading-relaxed text-muted">Контекст: «{contract.contextNote}»</div>
        <div className="flex flex-wrap items-center gap-2">
          {confirmQuit ? (
            /* ТЗ 13: увольнение — дорогое необратимое действие, нужен честный предпросмотр. */
            <div className="rounded border border-danger/40 bg-danger/5 p-2 text-[11px]">
              <div className="font-display tracking-wide text-danger">Что произойдёт</div>
              <ul className="mt-1 list-inside list-disc space-y-0.5 text-muted">
                <li>Зарплата {formatDollars(contract.baseSalaryCents)}/нед больше не приходит.</li>
                <li>
                  Встречи работы ({Math.round(contract.meetingsPerWeek)} × {contract.meetingDurationHours} ч) уйдут
                  из расписания: свободно +{Math.round(contract.meetingsPerWeek) * contract.meetingDurationHours} ч.
                </li>
                {openTasksCount > 0 && (
                  <li>Открытых задач этой работы в неделе: {openTasksCount} — их никто не перенесёт.</li>
                )}
                <li>Контракт обратно не вернуть: решение необратимо.</li>
              </ul>
              <div className="mt-2 flex gap-2">
                <Btn variant="danger" onClick={() => { setConfirmQuit(false); quitContract(contract.id) }}>
                  Уволиться
                </Btn>
                <Btn onClick={() => setConfirmQuit(false)}>Отмена</Btn>
              </div>
            </div>
          ) : (
            <Btn variant="danger" onClick={() => setConfirmQuit(true)}>
              <span className="inline-flex items-center gap-1.5">
                <LogOut size={13} />
                Уволиться
              </span>
            </Btn>
          )}
        </div>
      </div>
    </div>
  )
}

/** ТЗ A.2/A.4: табы по компаниям с бейджем незакрытых задач; активная — первая компания очереди (по дедлайну). */
function ContractsWorkPanel({ onResult }: { onResult?: (view: TaskResultView) => void }) {
  const game = useStore((s) => s.game)
  const setScreen = useStore((s) => s.setScreen)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  if (!game) return null

  const queue = buildContractTaskQueue(game.weekTasks)
  const activeId =
    selectedId !== null && game.contracts.some((contract) => contract.id === selectedId)
      ? selectedId
      : (queue[0]?.contractId ?? game.contracts[0]?.id ?? null)
  const activeContract = game.contracts.find((contract) => contract.id === activeId) ?? null
  const totalSavedHours = game.contracts.reduce(
    (sum, contract) =>
      sum +
      jobCompletionSummary(
        game.weekTasks.filter((task) => task.contractId === contract.id),
        contract.contractHours,
      ).savedHours,
    0,
  )

  if (game.contracts.length === 0) {
    return (
      <div className="rounded-lg border border-line/50 bg-panel/80 p-6 text-center text-sm text-muted">
        Активных работ нет — найди работу в Поиске.
        <div className="mt-3">
          <Btn variant="gold" onClick={() => setScreen('jobs')}>
            Найти работу
          </Btn>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* ТЗ A.6: все задачи недели закрыты — плашка досрочного завершения над табами. */}
      {queue.length === 0 && totalSavedHours > 0 && (
        <div className="rounded-lg border border-line/50 bg-panel/80 p-4 text-center text-sm text-muted">
          Все задачи выполнены — работа закрыта досрочно, сэкономлено {totalSavedHours} ч.
        </div>
      )}

      {/* Табы компаний видны всегда: статус работы, риск и увольнение доступны без открытых задач. */}
      <div className="flex flex-wrap gap-1.5">
        {game.contracts.map((contract) => {
          const openTasks = game.weekTasks.filter(
            (task) => task.contractId === contract.id && OPEN_STATUSES.includes(task.status),
          )
          const nearestDeadline = openTasks.length > 0 ? Math.min(...openTasks.map((task) => task.deadlineWeek)) : 0
          const tooltip =
            openTasks.length > 0
              ? `${taskCountLabel(openTasks.length)}, ближайший дедлайн: неделя ${nearestDeadline}`
              : 'Открытых задач недели нет'
          return (
            <button
              key={contract.id}
              type="button"
              title={tooltip}
              onClick={() => setSelectedId(contract.id)}
              className={`flex items-center gap-1.5 rounded border px-2.5 py-1 font-display text-xs tracking-wide transition-colors ${
                contract.id === activeId
                  ? 'border-meat/60 bg-meat/15 text-meat'
                  : 'border-line/50 text-muted hover:bg-panel-2 hover:text-paper'
              }`}
            >
              {contract.companyName}
              {openTasks.length > 0 && (
                <span className="rounded bg-meat/25 px-1 font-mono text-[10px] text-meat">{openTasks.length}</span>
              )}
            </button>
          )
        })}
      </div>

      {activeContract && (
        <ContractPanel
          key={activeContract.id}
          contract={activeContract}
          onResult={onResult}
          onCleared={() => setSelectedId(null)}
        />
      )}
    </div>
  )
}

/** ТЗ B.4: панель задач MVP одного продукта в разработке. */
function SaasMvpPanel({
  product,
  onResult,
  onCleared,
}: {
  product: SaasProduct
  onResult?: (view: TaskResultView) => void
  onCleared: () => void
}) {
  const game = useStore((s) => s.game)
  if (!game) return null

  const tasks = saasTasksForProduct(game.saasTasks, product.name)
  const openCount = openSaasTasks(tasks).length
  const queueTasks = buildContractTaskQueue(tasks)[0]?.tasks ?? []

  return (
    <div className="rounded-lg border border-line/50 bg-panel/80 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-display text-base text-meat">{product.name}</div>
          <div className="text-xs italic text-muted">«{product.slogan}»</div>
        </div>
        <Badge>В разработке</Badge>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-3">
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

      {openCount > 0 ? (
        <div className="mt-3 space-y-2">
          <div className="font-display text-sm tracking-wide text-crt">Задачи MVP</div>
          <TaskQueue tasks={queueTasks} totalTasks={tasks} onResult={onResult} onCleared={onCleared} />
        </div>
      ) : (
        <div className="mt-3 rounded border border-line/40 bg-panel-2/60 p-3 text-center text-sm text-muted">
          Все задачи MVP выполнены — продукт запустится в конце недели.
        </div>
      )}
    </div>
  )
}

/** ТЗ B: вкладка «SaaS» — очередь задач MVP для продуктов в разработке и сводка запущенных. */
function SaasWorkPanel({ onResult }: { onResult?: (view: TaskResultView) => void }) {
  const game = useStore((s) => s.game)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  if (!game) return null

  const inDev = game.saas.filter((product) => !product.launched && !product.sold)
  const launched = game.saas.filter((product) => product.launched && !product.sold)
  const activeProduct = inDev.find((product) => product.id === selectedId) ?? inDev[0] ?? null

  return (
    <div className="space-y-3">
      {inDev.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {inDev.map((product) => {
            const openCount = openSaasTasks(saasTasksForProduct(game.saasTasks, product.name)).length
            return (
              <button
                key={product.id}
                type="button"
                title={openCount > 0 ? `${taskCountLabel(openCount)} MVP` : 'Открытых задач MVP нет'}
                onClick={() => setSelectedId(product.id)}
                className={`flex min-h-10 items-center gap-1.5 rounded border px-2.5 py-1 font-display text-xs tracking-wide transition-colors ${
                  product.id === activeProduct?.id
                    ? 'border-meat/60 bg-meat/15 text-meat'
                    : 'border-line/50 text-muted hover:bg-panel-2 hover:text-paper'
                }`}
              >
                {product.name}
                {openCount > 0 && (
                  <span className="rounded bg-meat/25 px-1 font-mono text-[10px] text-meat">{openCount}</span>
                )}
              </button>
            )
          })}
        </div>
      )}

      {activeProduct && (
        <SaasMvpPanel
          key={activeProduct.id}
          product={activeProduct}
          onResult={onResult}
          onCleared={() => setSelectedId(null)}
        />
      )}

      {launched.map((product) => (
        <div key={product.id} className="rounded-lg border border-line/50 bg-panel/80 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-sm text-paper">{product.name}</span>
            <Badge tone="crt">Запущен</Badge>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs text-muted">
            <span className="flex items-center gap-1">
              <Users size={12} /> Юзеры: <span className="text-paper">{product.activeUsers}</span>
            </span>
            <span>
              MRR: <span className="text-gold">{formatDollars(product.mrrCents)}</span>
            </span>
            <span>Прибыль за нед.: {formatDollars(product.weeklyProfitCents)}</span>
          </div>
        </div>
      ))}
    </div>
  )
}

/** ТЗ A.1: верхние табы секции задач — «Контракты» и «SaaS» (SaaS виден при продукте в разработке или запущенном). */
function WorkTasksSection() {
  const game = useStore((s) => s.game)
  const [topTab, setTopTab] = useState<'contracts' | 'saas'>('contracts')
  // ТЗ A.7: модалка на уровне секции — панель может сменить компанию, пока анимация открыта.
  const [result, setResult] = useState<TaskResultView | null>(null)
  if (!game) return null

  const saasVisible = game.saas.some((product) => !product.sold)
  const activeTab = topTab === 'saas' && !saasVisible ? 'contracts' : topTab
  const tabs: Array<{ id: 'contracts' | 'saas'; label: string }> = [{ id: 'contracts', label: 'Контракты' }]
  if (saasVisible) tabs.push({ id: 'saas', label: 'SaaS' })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setTopTab(tab.id)}
            className={`min-h-10 rounded border px-3 py-1.5 font-display text-sm tracking-wide transition-colors ${
              tab.id === activeTab
                ? 'border-meat/60 bg-meat/15 text-meat'
                : 'border-line/50 text-muted hover:bg-panel-2 hover:text-paper'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {activeTab === 'saas' ? (
        <SaasWorkPanel onResult={setResult} />
      ) : (
        <ContractsWorkPanel onResult={setResult} />
      )}
      <TaskResultModal result={result} onClose={() => setResult(null)} />
    </div>
  )
}

// Отзыв игрока: «Поиск работы» и «Собеседования» — внутренние секции экрана работы.
const WORK_SECTIONS = [
  { id: 'work', label: 'Мои задачи' },
  { id: 'jobs', label: 'Поиск работы' },
  { id: 'interviews', label: 'Собеседования' },
] as const

type WorkSectionId = (typeof WORK_SECTIONS)[number]['id']

export function WorkScreen() {
  const game = useStore((s) => s.game)
  const setScreen = useStore((s) => s.setScreen)
  const screen = useStore((s) => s.screen)
  if (!game) return null

  const section: WorkSectionId = screen === 'jobs' ? 'jobs' : screen === 'interviews' ? 'interviews' : 'work'
  const hints = section === 'work' ? computeContextHints({ meatProxy: game.meatProxy, ...taskDeficits(game) }) : []

  return (
    <div className="space-y-4">
      <SectionTitle icon={<Briefcase size={18} />}>Работа</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {WORK_SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setScreen(item.id)}
            className={`min-h-10 rounded border px-3 py-1.5 font-display text-sm tracking-wide transition-colors ${
              item.id === section
                ? 'border-meat/60 bg-meat/15 text-meat'
                : 'border-line/50 text-muted hover:bg-panel-2 hover:text-paper'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {section === 'jobs' && <JobsScreen />}
      {section === 'interviews' && <InterviewsScreen />}
      {section === 'work' && (
        <>
          <div data-tour="meat-proxy">
            <MeatProxyControl />
          </div>
          <div className="font-mono text-xs text-muted">
            Баланс токенов: <span className="text-paper">{game.tokenBalance}</span>
            {' · '}Meat Proxy: <span className="text-paper">{game.meatProxy}</span> ({MEAT_PROXY_LABELS[game.meatProxy]})
          </div>
          {hints.length > 0 && (
            <Panel className="text-xs">
              <div className="space-y-1">
                {hints.map((hint) => (
                  <div key={hint.id} className={hint.kind === 'warning' ? 'text-danger' : 'text-muted'}>
                    {hint.text}
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {/* Цель тура «Задачи недели» (ТЗ 11.3): существует и когда контрактов ещё нет. */}
          <div data-tour="work-tasks" className="space-y-4">
            <WorkTasksSection />
          </div>
        </>
      )}
    </div>
  )
}

/** Дефициты часов и токенов по открытым задачам — вход computeContextHints (ТЗ 11.2). */
function taskDeficits(game: GameState): {
  missingHours?: number
  missingTokens?: number
} {
  let missingHours: number | undefined
  let missingTokens: number | undefined
  for (const task of game.weekTasks) {
    if (!OPEN_STATUSES.includes(task.status)) continue
    const evaluation = evaluateTaskExecution(game, task.id)
    if (!evaluation || evaluation.precheck.ok) continue
    for (const blocker of evaluation.precheck.blockers) {
      if (blocker.type === 'time' && blocker.required !== undefined && blocker.current !== undefined) {
        missingHours = Math.max(missingHours ?? 0, blocker.required - blocker.current)
      }
      if (blocker.type === 'tokens' && blocker.required !== undefined && blocker.current !== undefined) {
        missingTokens = Math.max(missingTokens ?? 0, blocker.required - blocker.current)
      }
    }
  }
  return { missingHours, missingTokens }
}
