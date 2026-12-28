export interface Rng {
  state: number
  next(): number
  int(max: number): number
  pick<T>(items: readonly T[]): T
  chance(probability: number): boolean
  float(min: number, max: number): number
  intRange(min: number, max: number): number
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0
  if (state === 0) state = 0x6d2b79f5
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    get state() {
      return state
    },
    next,
    int(max: number) {
      if (max <= 0) return 0
      return Math.floor(next() * max)
    },
    pick(items) {
      return items[Math.floor(next() * items.length)]
    },
    chance(probability: number) {
      return next() < probability
    },
    float(min: number, max: number) {
      return min + next() * (max - min)
    },
    intRange(min: number, max: number) {
      return min + Math.floor(next() * (max - min + 1))
    },
  }
}

export function hashSeed(seed: number, salt: number): number {
  let x = (seed ^ Math.imul(salt, 0x9e3779b1)) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d)
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b)
  return (x ^ (x >>> 16)) >>> 0
}
