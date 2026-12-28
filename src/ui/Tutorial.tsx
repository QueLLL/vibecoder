import { useEffect, useState } from 'react'
import { inboxView } from '../engine/GameEngine'
import { useStore } from './store'
import { clampStepIndex, isLastStep, nextStepIndex, prevStepIndex, TUTORIAL_STEPS } from './tour'
import { Btn, useOverlayLock } from './common'

interface Rect {
  top: number
  left: number
  width: number
  height: number
  bottom: number
}

const CARD_WIDTH = 320

/**
 * Интерактивный тур первого обучения (ТЗ 11.3): пошаговый оверлей с подсветкой
 * целевых элементов по data-tour атрибутам. Без новых зависимостей —
 * «дырка» подсветки рисуется гигантской тенью рамки цели.
 */
export function Tutorial() {
  const game = useStore((s) => s.game)
  const started = useStore((s) => s.started)
  const screen = useStore((s) => s.screen)
  const weekReport = useStore((s) => s.weekReport)
  const eventsDismissed = useStore((s) => s.weekEventsDismissed)
  const tourStep = useStore((s) => s.tourStep)
  const setScreen = useStore((s) => s.setScreen)
  const setTourStep = useStore((s) => s.setTourStep)
  const endTour = useStore((s) => s.endTour)

  const [rect, setRect] = useState<Rect | null>(null)
  const [targetMissing, setTargetMissing] = useState(false)

  // Тур не спорит с модалками отчёта и событий: ждёт, пока они закроются.
  const weekEventsOpen = Boolean(
    game && started && !weekReport && !eventsDismissed && inboxView(game).length > 0,
  )
  const visible = Boolean(started && game && tourStep !== null && !weekReport && !weekEventsOpen)
  const stepIndex = tourStep === null ? 0 : clampStepIndex(tourStep)
  const step = TUTORIAL_STEPS[stepIndex]

  useOverlayLock(visible)

  // Шаг может требовать другой экран — переключаемся перед поиском цели.
  useEffect(() => {
    if (!visible) return
    if (step.screen && step.screen !== screen) setScreen(step.screen)
  }, [visible, step, screen, setScreen])

  // Замер цели: экран переключается с анимацией, поэтому пару сотен миллисекунд
  // повторяем попытку, дальше следим за скроллом и ресайзом.
  useEffect(() => {
    if (!visible) return
    let cancelled = false
    const measure = () => {
      if (cancelled) return
      const el = step.target ? document.querySelector(`[data-tour="${step.target}"]`) : null
      if (el) {
        const box = el.getBoundingClientRect()
        setRect({
          top: box.top,
          left: box.left,
          width: box.width,
          height: box.height,
          bottom: box.bottom,
        })
        setTargetMissing(false)
      } else {
        setRect(null)
        setTargetMissing(true)
      }
    }
    measure()
    let attempts = 0
    const retry = window.setInterval(() => {
      attempts += 1
      measure()
      if (attempts >= 10) window.clearInterval(retry)
    }, 40)
    window.addEventListener('resize', measure)
    document.addEventListener('scroll', measure, true)
    return () => {
      cancelled = true
      window.clearInterval(retry)
      window.removeEventListener('resize', measure)
      document.removeEventListener('scroll', measure, true)
    }
  }, [visible, step, screen])

  if (!visible) return null

  const goNext = () => {
    const next = nextStepIndex(stepIndex)
    if (next === null) endTour()
    else setTourStep(next)
  }
  const goPrev = () => setTourStep(prevStepIndex(stepIndex))

  // Карточка ставится под целью, пока помещается, иначе над ней; без цели — по центру.
  const below = rect !== null && rect.bottom + 260 < window.innerHeight
  const cardStyle: React.CSSProperties = rect
    ? {
        left: Math.min(Math.max(rect.left, 12), Math.max(12, window.innerWidth - CARD_WIDTH - 12)),
        ...(below
          ? { top: rect.bottom + 12 }
          : { bottom: Math.max(12, window.innerHeight - rect.top + 12) }),
      }
    : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }

  return (
    <div
      className="fixed inset-0 z-30"
      role="dialog"
      aria-modal="true"
      aria-label={`Обучение: ${step.title}`}
      data-tour="tutorial"
    >
      {rect ? (
        <div
          className="pointer-events-none rounded-lg ring-2 ring-gold"
          style={{
            top: rect.top - 4,
            left: rect.left - 4,
            width: rect.width + 8,
            height: rect.height + 8,
            boxShadow: '0 0 0 9999px rgba(5, 8, 6, 0.78)',
          }}
        />
      ) : (
        <div className="absolute inset-0 bg-ink/80" />
      )}

      <div
        data-tour="tutorial-card"
        className="absolute w-80 rounded-lg border border-gold/60 bg-panel-2 p-4 shadow-xl shadow-black/50"
        style={cardStyle}
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-base tracking-wide text-gold">{step.title}</h2>
          <span className="font-mono text-[11px] text-muted">
            {stepIndex + 1} / {TUTORIAL_STEPS.length}
          </span>
        </div>
        <p className="mt-2 text-sm leading-snug text-paper/90">{step.text}</p>
        {step.target && targetMissing && (
          <p className="mt-2 text-[11px] text-muted">
            Элемент появится позже — например, когда найдёте работу. Шаг можно пролистать.
          </p>
        )}
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            data-tour-skip
            onClick={endTour}
            className="min-h-10 rounded px-2 py-1 text-xs text-muted transition-colors hover:text-paper"
          >
            Пропустить
          </button>
          <div className="flex gap-2">
            <Btn onClick={goPrev} disabled={stepIndex === 0}>
              Назад
            </Btn>
            <Btn variant="gold" onClick={goNext}>
              {isLastStep(stepIndex) ? 'Готово' : 'Далее'}
            </Btn>
          </div>
        </div>
      </div>
    </div>
  )
}
