import { useState } from 'react'
import { Dices, FolderOpen, Play } from 'lucide-react'
import { GAME_SUBTITLE, GAME_TITLE, MEME_PACK_LINES } from '../engine/config'
import { Btn, Panel } from './common'
import { useStore } from './store'

export function StartScreen() {
  const hasSave = useStore((s) => s.hasSave)
  const newGame = useStore((s) => s.newGame)
  const continueGame = useStore((s) => s.continueGame)
  const [seed, setSeed] = useState(() => String(Math.floor(Math.random() * 999_999) + 1))
  const [meme] = useState(() => MEME_PACK_LINES[Math.floor(Math.random() * MEME_PACK_LINES.length)])

  const parsed = Number(seed)
  const valid = seed.trim() !== '' && Number.isInteger(parsed) && parsed > 0

  return (
    <div className="flex min-h-screen items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-xl">
        <div className="mb-8 text-center">
          <h1 className="font-display text-4xl text-meat drop-shadow-[0_2px_0_rgba(0,0,0,0.6)] sm:text-5xl">
            {GAME_TITLE}
          </h1>
          <p className="mt-2 font-display text-lg tracking-widest text-gold">{GAME_SUBTITLE}</p>
          <p className="mt-3 text-sm text-muted">
            Найдите работу, навайбкодьте миллион и не удивляйте HR своей моделью.
          </p>
        </div>

        <Panel className="space-y-5">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              if (valid) newGame(parsed)
            }}
          >
            <label className="block">
              <span className="mb-1 block text-xs uppercase tracking-wider text-muted">Seed кампании</span>
              <input
                type="number"
                min={1}
                step={1}
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                className="w-full rounded border border-line/60 bg-panel-2 px-3 py-2 font-mono text-paper outline-none focus:border-gold/70"
                placeholder="Например, 42"
              />
              <span className="mt-1 block text-[11px] text-muted/80">
                Seed задаёт рынок вакансий, конторы и стечение обстоятельств. Один seed — одна судьба.
              </span>
            </label>
            <Btn
              variant="primary"
              className="w-full py-2.5 text-base"
              disabled={!valid}
              onClick={() => newGame(parsed)}
            >
              <span className="inline-flex items-center justify-center gap-2">
                <Play size={16} />
                Начать
              </span>
            </Btn>
          </form>

          {hasSave && (
            <div className="border-t border-line/40 pt-4">
              <Btn variant="gold" className="w-full py-2.5 text-base" onClick={continueGame}>
                <span className="inline-flex items-center justify-center gap-2">
                  <FolderOpen size={16} />
                  Продолжить
                </span>
              </Btn>
              <p className="mt-1 text-center text-[11px] text-muted/80">
                Сейв найден: неделя ждёт, токены остыли, дедлайны нет.
              </p>
            </div>
          )}
        </Panel>

        <p className="mt-6 text-center font-mono text-xs text-muted/70">{meme}</p>
        <p className="mt-2 flex items-center justify-center gap-1 text-center text-[10px] text-muted/50">
          <Dices size={10} /> Это сатира и стилизация. Никаких ставок, только токены и страдания.
        </p>
      </div>
    </div>
  )
}
