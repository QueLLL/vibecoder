import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { Check, Sparkles } from 'lucide-react'
import { effectiveVibeTokenCost } from '../engine/AIEngine'
import type { AiPolicy, JobCategory, MeatProxyLevel, VibeOutcome, VibeTarget } from '../engine/types'
import { useStore } from './store'

export const VIBE_OUTCOME_LABEL: Record<VibeOutcome, string> = {
  critical_success: 'Критический успех',
  good: 'Хороший результат',
  partial: 'Частичный успех',
  with_errors: 'Результат с ошибками',
  workslop: 'Workslop',
  total_fail: 'Полный провал',
}

export const CATEGORY_LABEL: Record<JobCategory, string> = {
  regular: 'Обычная',
  ai_native: 'AI-native',
  joke: 'Шуточная',
}

export const CATEGORY_TONE: Record<JobCategory, 'gold' | 'crt' | 'meat'> = {
  regular: 'gold',
  ai_native: 'crt',
  joke: 'meat',
}

export const POLICY_LABEL: Record<AiPolicy, string> = {
  strict: 'ИИ запрещён',
  conditional: 'ИИ с проверкой',
  native: 'AI-native',
}

const PROXY_HINT: Record<MeatProxyLevel, string> = {
  0: 'Руками, по-старинке: ИИ выключен, копипаста со Stack Overflow легализована.',
  1: 'Почти руками: ИИ подметает, вы всё делаете сами.',
  2: 'ИИ на подхвате, но каждую строку смотрите вы.',
  3: 'Паритет: половину пишет машина, половину — человек.',
  4: 'Машина впереди, вы читаете diff и надеетесь.',
  5: 'Полный прокси: вы — человек, который жмёт Tab.',
}

/** Подписи уровней Meat Proxy (ТЗ 4.2). */
export const MEAT_PROXY_LABELS: Record<MeatProxyLevel, string> = {
  0: 'Самостоятельно',
  1: 'Лёгкий ИИ',
  2: 'Помощник',
  3: 'Активный ИИ',
  4: 'Автопилот',
  5: 'Полный вайб',
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-line/50 bg-panel/80 p-4 ${className}`}>{children}</div>
  )
}

/** Пока активен оверлей (модалка, тур), фон не скроллится — на мобилке иначе прокручивается страница под ним. */
export function useOverlayLock(active: boolean) {
  useEffect(() => {
    if (!active) return
    const prev = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = prev
    }
  }, [active])
}

type BtnVariant = 'primary' | 'gold' | 'ghost' | 'danger'

export function Btn({
  children,
  onClick,
  disabled,
  variant = 'ghost',
  className = '',
  title,
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  variant?: BtnVariant
  className?: string
  title?: string
}) {
  const styles: Record<BtnVariant, string> = {
    primary: 'border-meat bg-meat/90 text-ink hover:bg-meat',
    gold: 'border-gold bg-gold/90 text-ink hover:bg-gold',
    ghost: 'border-line/60 bg-panel-2 text-paper hover:bg-line/40',
    danger: 'border-danger/60 bg-transparent text-danger hover:bg-danger/15',
  }
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-10 rounded border px-3 py-1.5 font-display text-sm tracking-wide transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${styles[variant]} ${className}`}
    >
      {children}
    </button>
  )
}

type Tone = 'muted' | 'meat' | 'gold' | 'crt' | 'danger'

export function Badge({ children, tone = 'muted' }: { children: ReactNode; tone?: Tone }) {
  const tones: Record<Tone, string> = {
    muted: 'border-line/60 bg-panel-2/70 text-muted',
    meat: 'border-meat/60 bg-meat/10 text-meat',
    gold: 'border-gold/60 bg-gold/10 text-gold',
    crt: 'border-crt/60 bg-crt/10 text-crt',
    danger: 'border-danger/60 bg-danger/10 text-danger',
  }
  return (
    <span className={`inline-block rounded border px-1.5 py-0.5 text-[11px] leading-none ${tones[tone]}`}>
      {children}
    </span>
  )
}

export function Bar({
  value,
  max,
  tone = 'crt',
  label,
  suffix,
}: {
  value: number
  max: number
  tone?: Tone
  label?: string
  suffix?: string
}) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  const tones: Record<Tone, string> = {
    muted: 'bg-muted',
    meat: 'bg-meat',
    gold: 'bg-gold',
    crt: 'bg-crt',
    danger: 'bg-danger',
  }
  return (
    <div>
      {label && (
        <div className="mb-1 flex items-baseline justify-between gap-2 text-xs text-muted">
          <span>{label}</span>
          <span className="font-mono text-paper">
            {Math.round(value * 10) / 10}
            {suffix ?? ''}
          </span>
        </div>
      )}
      <div className="h-2 w-full overflow-hidden rounded bg-panel-2">
        <div className={`h-full rounded ${tones[tone]}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  disabled,
  hint,
  valueLabel,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
  disabled?: boolean
  hint?: string
  valueLabel?: string
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-baseline justify-between gap-2 text-xs">
        <span className="text-muted">{label}</span>
        {valueLabel !== undefined && <span className="font-mono text-paper">{valueLabel}</span>}
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-meat disabled:opacity-40"
      />
      {hint && <span className="mt-0.5 block text-[11px] text-muted/80">{hint}</span>}
    </label>
  )
}

export function SectionTitle({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 font-display text-xl tracking-wide text-gold">
      {icon}
      {children}
    </h2>
  )
}

export function MeatProxyControl() {
  const game = useStore((s) => s.game)
  const setMeatProxy = useStore((s) => s.setMeatProxy)
  if (!game) return null
  return (
    <Panel>
      <div className="mb-2 flex items-center justify-between">
        <div className="font-display text-lg tracking-wide text-meat">Meat Proxy</div>
        <div className="font-mono text-sm text-paper">{game.meatProxy}/5</div>
      </div>
      <Slider
        label={`Уровень ${game.meatProxy} · ${MEAT_PROXY_LABELS[game.meatProxy]}`}
        min={0}
        max={5}
        value={game.meatProxy}
        onChange={(v) => setMeatProxy(v as MeatProxyLevel)}
      />
      <p className="mt-1 text-xs text-muted">{PROXY_HINT[game.meatProxy]}</p>
    </Panel>
  )
}

export function VibeButton({
  target,
  usedOutcome,
}: {
  target: VibeTarget
  usedOutcome: VibeOutcome | null
}) {
  const game = useStore((s) => s.game)
  const beginVibe = useStore((s) => s.beginVibe)
  if (!game) return null
  if (usedOutcome) {
    return (
      <div className="inline-flex items-center gap-2 rounded border border-crt/50 bg-crt/10 px-3 py-1.5 font-display text-sm text-crt">
        <Check size={14} />
        Навайбкодено: {VIBE_OUTCOME_LABEL[usedOutcome]}
      </div>
    )
  }
  const cost = effectiveVibeTokenCost(game.meatProxy)
  const can = game.tokenBalance >= cost
  return (
    <Btn
      variant="primary"
      disabled={!can}
      onClick={() => beginVibe(target)}
      title={can ? 'Исход фиксируется до анимации' : 'Не хватает токенов'}
    >
      <span className="inline-flex items-center gap-2">
        <Sparkles size={14} />
        НАВАЙБКОДИТЬ
        <span className="font-mono text-xs opacity-80">{cost} ток.</span>
      </span>
    </Btn>
  )
}
