import { expect, test, type Page } from '@playwright/test'

const SEED = 424242

// Якорь каждого экрана: стабильный текст, который есть только на нём.
// «Поиск работы» и «Собеседования» — секции внутри «Работы», в меню их нет (см. openWorkSection).
const SCREEN_ANCHOR: Record<string, string> = {
  'Главная': 'Цель кампании',
  'Работа': 'Meat Proxy',
  'Календарь': 'СВОДКА ЧАСОВ',
  'AI Market': 'Доступ MCP',
  'SaaS Studio': 'Студия',
  'Навыки': 'Навыки',
  'Финансы': 'Нетворс',
  'События': 'История недель',
}

/** ТЗ 9: модалка событий начала недели перекрывает экран — гасим её через «Позже», события остаются во входящих. */
async function clearWeekStartEvents(page: Page) {
  const later = page.getByRole('button', { name: 'Позже' })
  try {
    await later.click({ timeout: 3_000 })
  } catch {
    // Событий на этой неделе нет — модалка закрыта.
  }
}

/** Этап 5: тур первого обучения закрывает экран — в игровых тестах гасим его «Пропустить». */
async function skipTour(page: Page) {
  const skip = page.locator('[data-tour-skip]')
  try {
    await skip.click({ timeout: 3_000 })
  } catch {
    // Тура нет: уже пройден или скрыт модалкой событий.
  }
}

async function startNewGameRaw(page: Page) {
  await page.goto('/')
  await expect(page.getByText('Вася Кнопкин: Мясной Прокси').first()).toBeVisible()
  await page.locator('input[type="number"]').fill(String(SEED))
  await page.getByRole('button', { name: 'Начать' }).click()
  await expect(page.getByRole('button', { name: 'Завершить неделю' })).toBeVisible()
}

async function startNewGame(page: Page) {
  await startNewGameRaw(page)
  await clearWeekStartEvents(page)
  await skipTour(page)
}

async function openScreen(page: Page, label: string) {
  await page.locator('nav').first().getByRole('button', { name: label }).click()
  await expect(page.getByText(SCREEN_ANCHOR[label]).first()).toBeVisible({ timeout: 10_000 })
}

/** «Поиск работы» и «Собеседования» открываются как секции экрана «Работа»: вкладка экрана, затем вкладка секции. */
async function openWorkSection(page: Page, section: 'Мои задачи' | 'Поиск работы' | 'Собеседования', anchor: string) {
  await page.locator('nav').first().getByRole('button', { name: 'Работа' }).click()
  const tab = page.locator('main').getByRole('button', { name: section })
  await expect(tab).toBeVisible({ timeout: 10_000 })
  await tab.click()
  await expect(page.getByText(anchor).first()).toBeVisible({ timeout: 10_000 })
}

test('каркас: новая игра, все 10 разделов открываются', async ({ page }) => {
  await startNewGame(page)
  for (const label of Object.keys(SCREEN_ANCHOR)) {
    await openScreen(page, label)
  }
})

test('путь игрока: отклики → собеседования → контракт → задача через вайб → неделя → сейв', async ({ page }) => {
  await startNewGame(page)

  // Откликнуться на каждую вакансию рынка
  await openWorkSection(page, 'Поиск работы', 'Откликнуться')
  for (let i = 0; i < 6; i += 1) {
    const apply = page.getByRole('button', { name: 'Откликнуться' })
    if ((await apply.count()) === 0) break
    await apply.first().click()
    await page.waitForTimeout(150)
  }

  // Собеседования: честная стратегия на каждую заявку, этапы проходятся по одному
  await openWorkSection(page, 'Собеседования', 'ЗАЯВКИ')
  let stagePlayed = false
  for (let i = 0; i < 60; i += 1) {
    const honest = page.getByRole('button', { name: 'Честная' })
    while ((await honest.count()) > 0) {
      await honest.first().click()
      await page.waitForTimeout(100)
    }
    const stageButtons = page.getByRole('button', { name: 'Пройти этап' })
    const stageCount = await stageButtons.count()
    let clicked = false
    for (let j = 0; j < stageCount; j += 1) {
      if (await stageButtons.nth(j).isEnabled()) {
        await stageButtons.nth(j).click()
        clicked = true
        break
      }
    }
    if (clicked && !stagePlayed) {
      // Пока играется хотя бы один этап, карточка заявки показывает прогресс этапов.
      await expect(page.getByText(/Этап \d+ из \d+/).first()).toBeVisible()
      stagePlayed = true
    }
    if (!clicked) break
    await page.waitForTimeout(120)
  }
  expect(stagePlayed, 'с фиксированным seed должен сыграться хотя бы один этап собеседования').toBe(true)

  // Принять все офферы (хотя бы один обычный должен прийти)
  const accept = page.getByRole('button', { name: 'Принять' })
  const offers = await accept.count()
  expect(offers, 'при фиксированном seed хотя бы один оффер должен прийти').toBeGreaterThan(0)
  for (let i = 0; i < offers; i += 1) {
    const btn = page.getByRole('button', { name: 'Принять' })
    if ((await btn.count()) === 0) break
    await btn.first().click()
    await page.waitForTimeout(150)
  }

  // Контракт появился. Вайбкодинг существует только как действие на карточке задачи,
  // поэтому на неделе 1 (задач ещё нет) кнопок «НАВАЙБКОДИТЬ» нет.
  await openScreen(page, 'Работа')
  await expect(page.getByText('база в неделю').first()).toBeVisible()
  await expect(page.getByRole('button', { name: /НАВАЙБКОДИТЬ/ })).toHaveCount(0)

  // Неделя 1 закрывается без вайбкодинга вне задач
  await page.getByRole('button', { name: 'Завершить неделю' }).click()
  await expect(page.getByText(/Неделя 1 закрыта/)).toBeVisible()
  await page.getByRole('button', { name: 'К главной' }).click()
  await expect(page.getByText(/Неделя 1 закрыта/)).toHaveCount(0)
  await clearWeekStartEvents(page)

  // Неделя 2: появились задачи. Поднимаем Meat Proxy и навайбкодим задачу с карточки
  await openScreen(page, 'Работа')
  await page.locator('input[type="range"]').first().fill('2')
  const vibeButtons = page.getByRole('button', { name: /НАВАЙБКОДИТЬ/ })
  const vibeCount = await vibeButtons.count()
  expect(vibeCount, 'при фиксированном seed на неделе 2 должны появиться задачи').toBeGreaterThan(0)
  let vibeClicked = false
  for (let i = 0; i < vibeCount; i += 1) {
    if (await vibeButtons.nth(i).isEnabled()) {
      await vibeButtons.nth(i).click()
      vibeClicked = true
      break
    }
  }
  expect(vibeClicked, 'при фиксированном seed хотя бы одна задача должна быть доступна для вайбкодинга').toBe(true)

  // Казино-фидбак результата задачи: исход зафиксирован, «Пропустить» показывает итог
  await expect(page.getByText('Исход зафиксирован до анимации').first()).toBeVisible()
  await page.getByRole('button', { name: 'Пропустить' }).click({ timeout: 10_000 })
  // После остановки барабанов модалка показывает итог — закрываем её
  await page.getByRole('button', { name: 'Закрыть' }).click()
  await expect(page.getByRole('button', { name: 'Закрыть' })).toHaveCount(0)

  // Завершить неделю: модалка отчёта, закрытие
  await page.getByRole('button', { name: 'Завершить неделю' }).click()
  await expect(page.getByText(/Неделя 2 закрыта/)).toBeVisible()
  await page.getByRole('button', { name: 'К главной' }).click()
  await expect(page.getByText(/Неделя 2 закрыта/)).toHaveCount(0)
  await clearWeekStartEvents(page)

  // Перезагрузка: сейв подхватывается, неделя сохранена
  await page.reload()
  await page.getByRole('button', { name: 'Продолжить' }).click()
  await clearWeekStartEvents(page)
  await expect(page.getByRole('button', { name: 'Завершить неделю' })).toBeVisible()
})

test('обучение: новый игрок видит тур, «Далее» ведёт по шагам, «Пропустить» убирает, цели с data-tour', async ({ page }) => {
  await startNewGameRaw(page)
  // Интро-событие перекрывает тур: закрываем его, после этого начинается тур (ТЗ 11.3)
  await clearWeekStartEvents(page)
  const card = page.locator('[data-tour="tutorial-card"]')
  await expect(card).toBeVisible()
  await expect(card.getByText('Шкала времени')).toBeVisible()

  // Цели тура размечены data-tour-атрибутами: шкала времени и токены — в TopBar
  await expect(page.locator('[data-tour="time-bar"]')).toBeVisible()
  await expect(page.locator('[data-tour="token-panel"]')).toBeVisible()
  await expect(page.locator('[data-tour="end-week"]')).toBeVisible()

  // «Далее» на шаге задач переключает экран на «Работа» (секция «Мои задачи»)
  await card.getByRole('button', { name: 'Далее' }).click()
  await expect(card.getByText('Задачи недели')).toBeVisible()
  await expect(page.getByText('Meat Proxy').first()).toBeVisible()
  await expect(page.locator('[data-tour="meat-proxy"]')).toBeAttached()

  // «Назад» возвращает к шкале времени
  await card.getByRole('button', { name: 'Назад' }).click()
  await expect(card.getByText('Шкала времени')).toBeVisible()

  // «Пропустить» убирает тур, перезагрузка с сейвом его не возвращает
  await page.locator('[data-tour-skip]').click()
  await expect(page.locator('[data-tour="tutorial"]')).toHaveCount(0)
  await page.reload()
  await page.getByRole('button', { name: 'Продолжить' }).click()
  await expect(page.locator('[data-tour="tutorial-card"]')).toHaveCount(0)
})

test('событие: реакция в модалке начала недели применяется сразу', async ({ page }) => {
  await startNewGameRaw(page)
  // Интро-событие первой недели открывается модалкой сразу после старта кампании
  await expect(page.getByText('День первый: миллион не сам себя заработает').first()).toBeVisible()
  await page.getByRole('button', { name: 'Составить план покорения рынка' }).click()
  // Последствия применены немедленно: модалка показывает итог, кнопки реакций исчезли
  await expect(page.getByText(/Что изменилось/).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Составить план покорения рынка' })).toHaveCount(0)
  const finishBtn = page.getByRole('button', { name: 'К планированию' })
  if ((await finishBtn.count()) > 0) {
    await finishBtn.click()
  } else {
    // Остались другие события недели — откладываем их, игрок уже на календаре
    await page.getByRole('button', { name: 'Позже' }).click()
  }
  await expect(page.getByText('СВОДКА ЧАСОВ').first()).toBeVisible()
})

test('SaaS: MVP запускается и попадает в список продуктов', async ({ page }) => {
  await startNewGame(page)
  await openScreen(page, 'SaaS Studio')
  await page.getByRole('button', { name: /Запустить MVP за \$/ }).click()
  await expect(page.getByText(/ПромптБулка|ДедлайнCRM|ТокенКасса/).first()).toBeVisible()
  // ТЗ B: задачи MVP открываются вкладкой «SaaS» в секции «Мои задачи» экрана «Работа».
  await openScreen(page, 'Работа')
  await page.locator('main').getByRole('button', { name: 'SaaS', exact: true }).click()
  await expect(page.getByText('Задачи MVP').first()).toBeVisible()
  await expect(page.getByText(/Выполнено \d+ из \d+/).first()).toBeVisible()
})

test('AI Market: подписка на платную модель делает её активной', async ({ page }) => {
  await startNewGame(page)
  await openScreen(page, 'AI Market')
  const connect = page.getByRole('button', { name: 'Оформить подписку' })
  await expect(connect.first()).toBeVisible()
  await connect.first().click()
  await expect(page.getByText('Активна')).toHaveCount(1)
})

test('Финансы: покупка ноутбука списывает деньги', async ({ page }) => {
  await startNewGame(page)
  await openScreen(page, 'Финансы')
  await page.getByRole('button', { name: 'Купить — $800' }).click()
  await expect(page.getByText('$1 200').first()).toBeVisible()
})

test('события начала недели: в модалке только события текущей недели, отложенные не копятся', async ({ page }) => {
  await startNewGameRaw(page)
  // Неделя 1: интро-событие откладываем через «Позже» — оно не должно возвращаться в модалки следующих недель.
  await clearWeekStartEvents(page)
  await skipTour(page)

  let checked = false
  for (let closed = 1; closed <= 7; closed += 1) {
    await page.getByRole('button', { name: 'Завершить неделю' }).click()
    await expect(page.getByText(new RegExp(`Неделя ${closed} закрыта`))).toBeVisible()
    await page.getByRole('button', { name: 'К главной' }).click()
    await expect(page.getByText(new RegExp(`Неделя ${closed} закрыта`))).toHaveCount(0)
    // Модалка относится к НОВОЙ неделе: закрыв неделю N, проверяем события недели N+1.
    const expected = closed + 1
    const heading = page.getByText(`События недели ${expected}`)
    try {
      await heading.waitFor({ state: 'visible', timeout: 3_000 })
    } catch {
      continue // на этой неделе новых событий не выпало
    }
    const stamps = page.getByText(/поступило на неделе \d+/)
    const stampCount = await stamps.count()
    expect(stampCount, `модалка недели ${expected} показывает события`).toBeGreaterThan(0)
    for (let i = 0; i < stampCount; i += 1) {
      await expect(stamps.nth(i)).toHaveText(`поступило на неделе ${expected}`)
    }
    await clearWeekStartEvents(page)
    checked = true
  }
  expect(checked, 'при фиксированном seed модалка событий открывается хотя бы раз за недели 2–8').toBe(true)
})

test('собеседования: ИИ-стратегии тратят токены на каждом этапе, честная — бесплатна (запрос игрока)', async ({ page }) => {
  await startNewGame(page)

  // Отклики на две вакансии.
  await openWorkSection(page, 'Поиск работы', 'Откликнуться')
  await page.getByRole('button', { name: 'Откликнуться' }).first().click()
  await page.waitForTimeout(150)
  await page.getByRole('button', { name: 'Откликнуться' }).first().click()
  await page.waitForTimeout(150)

  await openWorkSection(page, 'Собеседования', 'ЗАЯВКИ')
  const tokenPanel = page.locator('[data-tour="token-panel"]')

  // ИИ-стратегия: подсказка с ценой этапа, «Пройти этап» списывает токены с панели баланса.
  await page.getByRole('button', { name: 'Полагаться на ИИ' }).first().click()
  await expect(page.getByText(/Собеседование с ИИ потратит ~\d+ токенов/).first()).toBeVisible()
  const beforeAi = await tokenPanel.textContent()
  await page.getByRole('button', { name: 'Пройти этап' }).first().click()
  await expect(tokenPanel).not.toHaveText(beforeAi!)

  // Честная стратегия на второй заявке: подсказка про бесплатность, баланс не меняется.
  await page.getByRole('button', { name: 'Честная' }).first().click()
  await expect(page.getByText(/Честная стратегия — ИИ не используется, токены не тратятся/).first()).toBeVisible()
  const beforeHonest = await tokenPanel.textContent()
  await page.getByRole('button', { name: 'Пройти этап' }).first().click()
  await expect(tokenPanel).toHaveText(beforeHonest!)
})
