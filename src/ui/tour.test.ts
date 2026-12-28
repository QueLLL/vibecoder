import { describe, expect, it } from 'vitest'
import {
  clampStepIndex,
  isLastStep,
  nextStepIndex,
  prevStepIndex,
  TUTORIAL_STEPS,
} from './tour'

describe('Тур первого обучения (ТЗ 11.3)', () => {
  it('содержит 7 шагов в порядке из ТЗ: часы → задачи → Meat Proxy → токены → статус работы → события → завершение недели', () => {
    expect(TUTORIAL_STEPS.map((step) => step.id)).toEqual([
      'time-bar',
      'work-tasks',
      'meat-proxy',
      'token-panel',
      'job-risk',
      'week-events',
      'end-week',
    ])
  })

  it('шаги про задачи, Meat Proxy и статус работы открывают экран «Текущая работа»', () => {
    for (const id of ['work-tasks', 'meat-proxy', 'job-risk']) {
      const step = TUTORIAL_STEPS.find((item) => item.id === id)
      expect(step?.screen).toBe('work')
    }
  })

  it('шаги про шкалу времени, токены и завершение недели идут без смены экрана (цели в TopBar)', () => {
    for (const id of ['time-bar', 'token-panel', 'end-week']) {
      const step = TUTORIAL_STEPS.find((item) => item.id === id)
      expect(step?.screen).toBeNull()
      expect(step?.target).not.toBeNull()
    }
  })

  it('шаг про события начала недели — без подсветки, только текст', () => {
    const step = TUTORIAL_STEPS.find((item) => item.id === 'week-events')
    expect(step?.target).toBeNull()
    expect(step?.screen).toBeNull()
  })

  it('каждый шаг с подсветкой ссылается на уникальный data-tour атрибут', () => {
    const targets = TUTORIAL_STEPS.map((step) => step.target).filter((target) => target !== null)
    expect(new Set(targets).size).toBe(targets.length)
  })

  it('навигация: «Далее» доходит до конца, «Назад» не уходит за первый шаг', () => {
    expect(nextStepIndex(0)).toBe(1)
    expect(prevStepIndex(0)).toBe(0)
    expect(nextStepIndex(TUTORIAL_STEPS.length - 1)).toBeNull()
    expect(isLastStep(TUTORIAL_STEPS.length - 1)).toBe(true)
    expect(isLastStep(0)).toBe(false)
  })

  it('clampStepIndex чинит мусорный индекс сейва', () => {
    expect(clampStepIndex(-5)).toBe(0)
    expect(clampStepIndex(1.5)).toBe(0)
    expect(clampStepIndex(999)).toBe(TUTORIAL_STEPS.length - 1)
    expect(clampStepIndex(3)).toBe(3)
  })
})
