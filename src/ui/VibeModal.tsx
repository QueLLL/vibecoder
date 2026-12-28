import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import type { VibeOutcome, VibeSymbol } from '../engine/types'
import { VIBE_OUTCOME_LABEL, Btn, useOverlayLock } from './common'
import { sfx } from './sound'
import { useStore } from './store'

// Пул символов переиспользует TaskResultModal — анимация выполнения задачи та же.
export const SYMBOLS: VibeSymbol[] = [
  'SUCCESS',
  'WORKSLOP',
  'ПРОВЕРЬ КОД',
  'СИНТАКСИС ПОКИНУЛ ЧАТ',
  '500 TOKENS LEFT',
  'НУ ПОЧТИ',
  'ВЫГОРАНИЕ++',
  'IT WORKS ON MY MACHINE',
]

export const randomSymbol = (): VibeSymbol => SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)]

// Остановки барабанов, мс от старта прокрутки
const REEL_STOPS = [1000, 1600, 2200]
const SPIN_STEP_MS = 70
const SKIP_DELAY_MS = 1200

type Phase = 'spin' | 'result'

function outcomeSound(outcome: VibeOutcome) {
  if (outcome === 'critical_success' || outcome === 'good') sfx.win()
  else if (outcome === 'workslop' || outcome === 'total_fail') sfx.fail()
  else sfx.coin()
}

function outcomeTone(outcome: VibeOutcome): string {
  if (outcome === 'critical_success' || outcome === 'good') return 'border-crt/60 bg-crt/10 text-crt'
  if (outcome === 'partial' || outcome === 'with_errors') return 'border-gold/60 bg-gold/10 text-gold'
  return 'border-danger/60 bg-danger/10 text-danger'
}

export function VibeModal() {
  const pending = useStore((s) => s.game?.pendingVibe ?? null)
  const reducedMotion = useStore((s) => s.reducedMotion)
  const soundOn = useStore((s) => s.soundOn)

  const [openId, setOpenId] = useState<string | null>(null)
  const [phase, setPhase] = useState<Phase>('spin')
  const [symbols, setSymbols] = useState<[VibeSymbol, VibeSymbol, VibeSymbol]>([
    'SUCCESS',
    'SUCCESS',
    'SUCCESS',
  ])
  const [skipVisible, setSkipVisible] = useState(false)

  const openIdRef = useRef<string | null>(null)
  const soundRef = useRef(soundOn)
  soundRef.current = soundOn
  const motionRef = useRef(reducedMotion)
  motionRef.current = reducedMotion
  const finishRef = useRef<(() => void) | null>(null)

  // Исход уже зафиксирован движком в pendingVibe — анимация только показывает.
  useEffect(() => {
    if (!pending || pending.applied || openIdRef.current !== null) return
    openIdRef.current = pending.id
    setOpenId(pending.id)
    setPhase('spin')
    setSkipVisible(false)

    const timers: number[] = []
    const finish = () => {
      setSymbols(pending.reels)
      setPhase('result')
      if (soundRef.current) outcomeSound(pending.outcome)
      useStore.getState().applyVibeRewards()
    }
    finishRef.current = finish

    if (motionRef.current) {
      // Без прокрутки: сразу показываем зафиксированный результат.
      setSymbols(pending.reels)
      timers.push(window.setTimeout(finish, 300))
    } else {
      timers.push(window.setTimeout(() => setSkipVisible(true), SKIP_DELAY_MS))
      const stopped = [false, false, false]
      const start = performance.now()
      const interval = window.setInterval(() => {
        const elapsed = performance.now() - start
        setSymbols((prev) => {
          const next = [...prev] as [VibeSymbol, VibeSymbol, VibeSymbol]
          for (let i = 0; i < 3; i += 1) {
            next[i] = elapsed >= REEL_STOPS[i] ? pending.reels[i] : randomSymbol()
          }
          return next
        })
        for (let i = 0; i < 3; i += 1) {
          if (!stopped[i] && elapsed >= REEL_STOPS[i]) {
            stopped[i] = true
            if (soundRef.current) sfx.reelStop()
          }
        }
        if (elapsed >= REEL_STOPS[2]) {
          window.clearInterval(interval)
          finish()
        }
      }, SPIN_STEP_MS)
      timers.push(interval)
    }

    return () => {
      for (const timer of timers) {
        window.clearInterval(timer)
        window.clearTimeout(timer)
      }
      finishRef.current = null
    }
  }, [pending])

  const close = () => {
    openIdRef.current = null
    setOpenId(null)
    setPhase('spin')
  }

  const open = openId !== null && pending !== null
  const showing = open ? pending : null

  useOverlayLock(open)

  return (
    <AnimatePresence>
      {open && showing && (
        <motion.div
          key="vibe-backdrop"
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/85 p-3 sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-xl border border-gold/50 bg-panel p-4 text-center shadow-2xl sm:p-6"
            initial={{ scale: 0.9, y: 18, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 22 }}
          >
            <div className="font-display text-2xl tracking-widest text-meat">НАВАЙБКОДИТЬ</div>
            <p className="mt-1 text-xs text-muted">
              Исход зафиксирован до анимации. Барабаны просто сообщают новости.
            </p>

            <div className="mt-5 flex justify-center gap-3">
              {symbols.map((symbol, index) => (
                <div
                  key={index}
                  className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-lg border border-line bg-ink/70 p-2 sm:h-28 sm:w-32"
                >
                  <motion.div
                    key={symbol}
                    initial={{ y: -26, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    transition={{ duration: 0.08 }}
                    className="text-center font-mono text-[11px] font-bold leading-tight text-gold"
                  >
                    {symbol}
                  </motion.div>
                </div>
              ))}
            </div>

            {phase === 'result' && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`mt-5 rounded border px-4 py-3 ${outcomeTone(showing.outcome)}`}
              >
                <div className="font-display text-lg tracking-wide">
                  {VIBE_OUTCOME_LABEL[showing.outcome].toUpperCase()}
                </div>
                <p className="mt-1 text-xs text-muted">
                  Списано {showing.tokensSpent} токенов. Влияние на неделю учтено, отчёт всё помнит.
                </p>
              </motion.div>
            )}

            <div className="mt-5 flex items-center justify-center gap-3">
              {phase === 'spin' ? (
                <>
                  <span className="font-mono text-xs text-muted/70">барабаны крутятся…</span>
                  {skipVisible && (
                    <Btn variant="ghost" onClick={() => finishRef.current?.()}>
                      Пропустить
                    </Btn>
                  )}
                </>
              ) : (
                <Btn variant="primary" onClick={close}>
                  <span className="inline-flex items-center gap-2">
                    <X size={14} />
                    Закрыть
                  </span>
                </Btn>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
