import { expect, test, type Page } from '@playwright/test'

/**
 * Адаптив-смоук: на узком вьюпорте 390×844 ни один основной экран не даёт
 * горизонтальный overflow документа (scrollWidth > innerWidth).
 * Быстрый прогон без скриншотов; визуальная приёмка — в acceptance.spec.ts.
 */

const SEED = 424242 // seed навигационных прогонов, как в acceptance.spec.ts

async function expectNoHorizontalOverflow(page: Page, screen: string): Promise<void> {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }))
  expect(
    scrollWidth,
    `экран «${screen}»: scrollWidth ${scrollWidth} > innerWidth ${innerWidth}`,
  ).toBeLessThanOrEqual(innerWidth)
}

/** События начала недели и тур гасим, чтобы видеть чистый экран. */
async function dismissWeekEventsAndTour(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      await page.getByRole('button', { name: 'Позже' }).click({ timeout: 1_500 })
    } catch {
      break
    }
  }
  try {
    await page.locator('[data-tour-skip]').click({ timeout: 3_000 })
  } catch {
    // Тур уже пройден.
  }
}

test.use({ viewport: { width: 390, height: 844 } })

test('нет горизонтального overflow на 390px на основных экранах', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Вася Кнопкин: Мясной Прокси').first()).toBeVisible()
  await expectNoHorizontalOverflow(page, 'Старт')

  await page.locator('input[type="number"]').fill(String(SEED))
  await page.getByRole('button', { name: 'Начать' }).click()
  await expect(page.getByRole('button', { name: 'Завершить неделю' })).toBeVisible()
  await dismissWeekEventsAndTour(page)

  const nav = page.locator('nav').first()
  // [кнопка сайднава, якорь экрана в main] — те же якоря, что в навигационном аудите.
  const screens: Array<[string, string]> = [
    ['Главная', 'Цель кампании'],
    ['Работа', 'Поиск работы'],
    ['Календарь', 'СВОДКА ЧАСОВ'],
    ['AI Market', 'Доступ MCP'],
    ['SaaS Studio', 'Студия'],
    ['Навыки', 'Навыки'],
    ['Финансы', 'Нетворс'],
    ['События', 'История недель'],
  ]
  for (const [label, anchor] of screens) {
    await nav.getByRole('button', { name: label }).click()
    await page.locator('main').getByText(anchor).first().waitFor({ timeout: 10_000 })
    await expectNoHorizontalOverflow(page, label)
  }
})
