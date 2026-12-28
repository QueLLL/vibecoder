import { detectionProbability, skillFit } from './derived'
import type { Rng } from './rng'
import type { GameState, InterviewResolution, InterviewStrategy, Vacancy } from './types'

export { detectionProbability }

export function resolveInterview(
  rng: Rng,
  state: Pick<GameState, 'skills' | 'meatProxy' | 'modelId' | 'modelBonus'>,
  vacancy: Vacancy,
  strategy: InterviewStrategy,
  modelQuality: number,
): InterviewResolution {
  const detectedRoll = rng.next()
  const fitRoll = rng.next()
  const probability = detectionProbability({
    strictness: 40 + vacancy.absurdity * 0.3,
    format: vacancy.interviewFormat,
    strategy,
    promptingLevel: state.skills.prompting,
    modelQuality,
    meatProxy: state.meatProxy,
  })
  const detected = strategy !== 'honest' && detectedRoll < probability
  const fit = skillFit(state.skills, vacancy.requirements)
  const strategyBonus = strategy === 'honest' ? 0.08 : strategy === 'hybrid' ? 0.05 : strategy === 'hidden_ai' ? 0.02 : -0.04
  const passed = !detected && fit + strategyBonus + state.skills.communication / 400 > 0.72 + fitRoll * 0.28
  const offer = passed && vacancy.jokeOutcome !== 'scam'
  const verdict = offer ? 'Оффер' : passed ? 'Формально прошли, денег не будет' : detected ? 'Раскусили' : 'Отказ'
  const line = offer
    ? 'Нам нравится ваш вайб. Приходите в понедельник, камера уже включена.'
    : detected
      ? 'Модель ответила быстрее, чем вы моргнули. HR тоже это заметил.'
      : vacancy.jokeOutcome === 'scam'
        ? 'Тестовое на сорок часов. Оплата — опыт и купон, который не сканируется.'
        : 'Мы вам перезвоним. Конкурент зарплаты всё ещё не найден.'
  const explanation = offer
    ? 'Навыков хватило на эту вакансию, история собеседования сошлась.'
    : detected
      ? 'Ответы выглядели чужими: слишком ровно, слишком быстро, слишком не про вас.'
      : 'Либо планка вакансии выше текущих навыков, либо компания и не собиралась платить.'
  return { passed, detected, verdict, line, explanation, offer }
}
