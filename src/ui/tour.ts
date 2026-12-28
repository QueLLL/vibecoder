import type { ScreenId } from '../engine/types'

/**
 * Чистая логика тура первого обучения (ТЗ 11.3): порядок шагов и переходы.
 * Без React — покрывается модульным тестом tutorial.test.ts.
 */

export interface TourStep {
  /** Стабильный id шага — используется в тестах и e2e. */
  id: string
  /** data-tour атрибут целевого элемента; null — шаг без подсветки (только текст). */
  target: string | null
  /** Экран, на который тур переключается перед шагом; null — остаёмся на текущем. */
  screen: ScreenId | null
  title: string
  text: string
}

export const TUTORIAL_STEPS: TourStep[] = [
  {
    id: 'time-bar',
    target: 'time-bar',
    screen: null,
    title: 'Шкала времени',
    text: '168 часов — весь бюджет недели. Полоса показывает, куда уходят часы, клик открывает детализацию: из неё можно перейти в нужный раздел. Красный статус — неделя перегружена, и неделю не закрыть.',
  },
  {
    id: 'work-tasks',
    target: 'work-tasks',
    screen: 'work',
    title: 'Задачи недели',
    text: 'Каждая работа выдаёт задачи с дедлайном и последствиями провала. В карточке задачи есть блок «Что произойдёт»: часы, токены и риск ошибок ИИ видны до подтверждения.',
  },
  {
    id: 'meat-proxy',
    target: 'meat-proxy',
    screen: 'work',
    title: 'Meat Proxy',
    text: 'Ползунок 0–5: сколько работы делает ИИ вместо вас. Выше уровень — меньше ваших часов, больше токенов и выше риск ошибок ИИ, а в компаниях с жёсткой политикой — и риск увольнения.',
  },
  {
    id: 'token-panel',
    target: 'token-panel',
    screen: null,
    title: 'Токены',
    text: 'Вайбкодинг тратит токены. Подписка на модель пополняет баланс раз в неделю; сменить модель и пополнить баланс можно в AI Market — панель всегда вверху экрана.',
  },
  {
    id: 'job-risk',
    target: 'job-risk',
    screen: 'work',
    title: 'Статус работы',
    text: 'Шкала риска увольнения на карточке контракта. Наведите курсор или кликните — тултип покажет причины риска и подсказки, как его снизить.',
  },
  {
    id: 'week-events',
    target: null,
    screen: null,
    title: 'События начала недели',
    text: 'Неделя иногда начинается с событий: открывается модалка с выбором, последствия применяются сразу. Если выбрали «Позже» — события ждут в разделе «События».',
  },
  {
    id: 'end-week',
    target: 'end-week',
    screen: null,
    title: 'Завершение недели',
    text: 'Кнопка закрывает неделю: отчёт, зарплаты, расходы и события следующей недели. При перегрузе кнопка заблокирована — сначала освободите часы в Календаре.',
  },
]

export function clampStepIndex(index: number): number {
  if (!Number.isInteger(index) || index < 0) return 0
  return Math.min(index, TUTORIAL_STEPS.length - 1)
}

/** null — следующий шаг за пределами тура, время завершать. */
export function nextStepIndex(index: number): number | null {
  const next = clampStepIndex(index) + 1
  return next < TUTORIAL_STEPS.length ? next : null
}

export function prevStepIndex(index: number): number {
  return Math.max(0, clampStepIndex(index) - 1)
}

export function isLastStep(index: number): boolean {
  return nextStepIndex(index) === null
}
