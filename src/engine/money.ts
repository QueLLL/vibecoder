import type { Cents } from './types'

export function roundCents(value: number): Cents {
  return Math.round(value)
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function formatDollars(cents: number): string {
  const negative = cents < 0
  const abs = Math.abs(Math.round(cents))
  const dollars = Math.floor(abs / 100)
  const rem = abs % 100
  const body = dollars.toLocaleString('ru-RU')
  const tail = rem === 0 ? '' : `.${String(rem).padStart(2, '0')}`
  return `${negative ? '-' : ''}$${body}${tail}`
}
