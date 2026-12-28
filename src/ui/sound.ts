// Лёгкие звуки на осцилляторах, без аудиофайлов. Вызов гейтится флагом soundOn на стороне UI.

type WinWithWebkit = typeof window & { webkitAudioContext?: typeof AudioContext }

let ctx: AudioContext | null = null

function audioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const win = window as WinWithWebkit
    const Ctor = win.AudioContext ?? win.webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
  }
  const ac: AudioContext | null = ctx
  if (!ac) return null
  if (ac.state === 'suspended') void ac.resume()
  return ac
}

function tone(freq: number, duration: number, type: OscillatorType, gainValue: number, delay = 0) {
  const ac = audioCtx()
  if (!ac) return
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  const t0 = ac.currentTime + delay
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue), t0 + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
  osc.connect(gain)
  gain.connect(ac.destination)
  osc.start(t0)
  osc.stop(t0 + duration + 0.05)
}

export const sfx = {
  click: () => tone(560, 0.06, 'square', 0.025),
  tick: () => tone(760 + Math.random() * 420, 0.035, 'square', 0.018),
  reelStop: () => tone(320, 0.12, 'triangle', 0.05),
  win: () => {
    ;[523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => tone(freq, 0.16, 'triangle', 0.05, i * 0.11))
  },
  coin: () => {
    tone(987.77, 0.07, 'square', 0.04)
    tone(1318.51, 0.12, 'square', 0.04, 0.07)
  },
  fail: () => {
    tone(233.08, 0.28, 'sawtooth', 0.035)
    tone(174.61, 0.36, 'sawtooth', 0.035, 0.14)
  },
}
