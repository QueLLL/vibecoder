import { Inbox } from 'lucide-react'
import { useStore } from './store'

export function NotificationPanel() {
  const game = useStore((s) => s.game)
  const notes = game?.notifications ?? []

  return (
    <aside className="min-h-0 overflow-y-auto border-l border-line/50 bg-panel/40 p-3 max-lg:hidden">
      <h3 className="mb-2 flex items-center gap-2 font-display text-sm tracking-widest text-gold">
        <Inbox size={14} />
        УВЕДОМЛЕНИЯ
      </h3>
      {notes.length === 0 ? (
        <p className="text-xs text-muted/80">Тишина. Даже спам-агент пока молчит.</p>
      ) : (
        <ul className="space-y-2">
          {notes.slice(0, 24).map((note) => (
            <li
              key={note.id}
              className="rounded border border-line/40 bg-panel-2/50 p-2 text-xs leading-snug text-paper/90"
            >
              <div className="mb-0.5 font-mono text-[10px] text-muted">Неделя {note.week}</div>
              {note.text}
            </li>
          ))}
        </ul>
      )}
    </aside>
  )
}
