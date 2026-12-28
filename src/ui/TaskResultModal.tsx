import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X } from 'lucide-react'
import type { TaskStatus } from '../engine/TaskTypes'
import type { VibeSymbol } from '../engine/types'
import { Btn, useOverlayLock } from './common'
import { sfx } from './sound'
import { useStore } from './store'
import { randomSymbol } from './VibeModal'

// Тайминги те же, что в VibeModal: остановки барабанов, шаг прокрутки, задержка «Пропустить».
const REEL_STOPS = [1000, 1600, 2200]
const SPIN_STEP_MS = 70
const SKIP_DELAY_MS = 1200

type Phase = 'spin' | 'result'

export interface TaskResultView {
  status: TaskStatus
  workslop: boolean
  soloMode: boolean
  note: string
}

function resultReels(status: TaskStatus, workslop: boolean): [VibeSymbol, VibeSymbol, VibeSymbol] {
  if (status === 'done') return workslop ? ['WORKSLOP', 'ПРОВЕРЬ КОД', 'WORKSLOP'] : ['SUCCESS', 'SUCCESS', 'SUCCESS']
  if (status === 'done_with_errors') return ['НУ ПОЧТИ', 'ПРОВЕРЬ КОД', 'WORKSLOP']
  return ['ВЫГОРАНИЕ++', 'СИНТАКСИС ПОКИНУЛ ЧАТ', 'IT WORKS ON MY MACHINE']
}

function resultTone(status: TaskStatus, workslop: boolean): string {
  if (status === 'done') return workslop ? 'border-gold/60 bg-gold/10 text-gold' : 'border-crt/60 bg-crt/10 text-crt'
  if (status === 'done_with_errors') return 'border-gold/60 bg-gold/10 text-gold'
  return 'border-danger/60 bg-danger/10 text-danger'
}

function resultLabel(status: TaskStatus): string {
  if (status === 'done') return 'ВЫПОЛНЕНА'
  if (status === 'done_with_errors') return 'ВЫПОЛНЕНА С ОШИБКАМИ'
  return 'ПРОВАЛЕНА'
}

function resultSound(status: TaskStatus, workslop: boolean) {
  if (status === 'failed' || workslop) sfx.fail()
  else if (status === 'done_with_errors') sfx.coin()
  else sfx.win()
}

/** Казино-фидбак выполнения задачи: исход уже зафиксирован движком, барабаны только сообщают его. */
export function TaskResultModal({ result, onClose }: { result: TaskResultView | null; onClose: () => void }) {
  const reducedMotion = useStore((s) => s.reducedMotion)
  const soundOn = useStore((s) => s.soundOn)

  const [phase, setPhase] = useState<Phase>('spin')
  const [symbols, setSymbols] = useState<[VibeSymbol, VibeSymbol, VibeSymbol]>(['SUCCESS', 'SUCCESS', 'SUCCESS'])
  const [skipVisible, setSkipVisible] = useState(false)

  const soundRef = useRef(soundOn)
  soundRef.current = soundOn
  const motionRef = useRef(reducedMotion)
  motionRef.current = reducedMotion
  const finishRef = useRef<(() => void) | null>(null)

  useOverlayLock(result !== null)

  useEffect(() => {
    if (!result) return
    const reels = resultReels(result.status, result.workslop)
    setPhase('spin')
    setSkipVisible(false)

    const timers: number[] = []
    const finish = () => {
      setSymbols(reels)
      setPhase('result')
      if (soundRef.current) resultSound(result.status, result.workslop)
    }
    finishRef.current = finish

    if (motionRef.current) {
      // Без прокрутки: сразу показываем зафиксированный результат.
      setSymbols(reels)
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
            next[i] = elapsed >= REEL_STOPS[i] ? reels[i] : randomSymbol()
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
  }, [result])

  return (
    <AnimatePresence>
      {result && (
        <motion.div
          key="task-result-backdrop"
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
            <div className="font-display text-2xl tracking-widest text-meat">
              {result.soloMode ? 'СДЕЛАТЬ САМОМУ' : 'НАВАЙБКОДИТЬ'}
            </div>
            <p className="mt-1 text-xs text-muted">Исход зафиксирован до анимации. Барабаны просто сообщают новости.</p>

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
                className={`mt-5 rounded border px-4 py-3 ${resultTone(result.status, result.workslop)}`}
              >
                <div className="font-display text-lg tracking-wide">{resultLabel(result.status)}</div>
                {result.note && <p className="mt-1 text-xs text-muted">{result.note}</p>}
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
                <Btn variant="primary" onClick={onClose}>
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
