import { expect, test, type Page } from '@playwright/test'
import { advanceWeek, createInitialState, setMeatProxy } from '../src/engine/GameEngine'
import { SAVE_LOCAL_KEY } from '../src/persistence/save'
import { ALL_SKILLS } from '../src/engine/types'
import type { Contract, GameState, SaveBlob, SkillId, Skills } from '../src/engine/types'

/**
 * Приёмка этапа 6 через UI (Playwright):
 * - §19.1/§19.3/§19.8/§19.9 — UI-слой сценариев ТЗ (механика уже покрыта движком в src/engine/acceptance.test.ts);
 * - B — живой апгрейд сейва старой схемы (localStorage) до схемы 5 при загрузке;
 * - C — скриншоты 1440×900 и 390×844: топбар со TimeBar, экран работы, модалка события, тур.
 */

const SEED = 424242 // seed навигационных прогонов, как в game.spec.ts

const MAX_SKILLS: Skills = Object.fromEntries(ALL_SKILLS.map((id) => [id, 100])) as Record<SkillId, number>

function makeContract(overrides: Partial<Contract> = {}): Contract {
  return {
    id: 'contract-test',
    companyId: 'company-test',
    companyName: 'ООО «Рога и Промпты»',
    title: 'Младший разработчик',
    category: 'regular',
    aiPolicy: 'conditional',
    hourModel: 'regular',
    baseSalaryCents: 150_000_00,
    openingSalaryCents: 150_000_00,
    contractHours: 40,
    meetingsPerWeek: 2,
    meetingDurationHours: 1,
    earlyMeetings: false,
    requirements: { programming: 20 },
    bureaucracy: 10,
    managerStrictness: 10,
    managerRelation: 70,
    fireRisk: 0,
    financialHealth: 0.8,
    weeksEmployed: 0,
    probationWeeks: 0,
    traitId: 'flat',
    reviewMult: 1,
    weeklyFatigue: 2,
    weeklyEnergy: -2,
    coordinationExtra: 1,
    hourMult: 1,
    contextNote: 'Тестовый контракт',
    penaltyCents: 0,
    noShow: false,
    probationFailed: false,
    terminated: false,
    lastPerformance: 1,
    ...overrides,
  }
}

/** Неделя 2 с задачами активной работы (задачи генерируются на закрытии недели 1). */
function stateWithContracts(seed: number, contracts: Contract[]): GameState {
  return advanceWeek({ ...createInitialState(seed), contracts }).state
}

// ---------- Сейвы ----------

function saveBlob(state: GameState, ui: { screen?: SaveBlob['ui']['screen']; tourDone?: boolean } = {}): SaveBlob {
  return {
    schemaVersion: state.schemaVersion,
    state,
    ui: {
      screen: ui.screen ?? 'work',
      soundOn: true,
      reducedMotion: false,
      tourDone: ui.tourDone ?? true,
    },
  }
}

/** Старый сейв: убираем поля, добавленные схемами 2–5 (список зеркалит migrateState в save.ts). */
function downgradeState(state: GameState, version: 1 | 4): GameState {
  const clone = JSON.parse(JSON.stringify(state)) as GameState & Record<string, unknown>
  const drop =
    version === 1
      ? [
          'processedOperationIds', // схема 2
          'committedInterviewHours', // схема 2
          'weekTasks', // схема 3
          'committedTaskHours', // схема 3
          'weeklyTaskOutcomes', // схема 3
          'processedEventIds', // схема 4
          'weekAppliedEvents', // схема 4
          'saasTasks', // схема 5
        ]
      : ['saasTasks']
  for (const key of drop) delete clone[key]
  clone.schemaVersion = version
  return clone as unknown as GameState
}

async function injectSave(page: Page, blob: SaveBlob): Promise<void> {
  const raw = JSON.stringify(blob)
  const kv: [string, string] = [SAVE_LOCAL_KEY, raw]
  await page.addInitScript(
    ([key, value]: [string, string]) => window.localStorage.setItem(key, value),
    kv,
  )
}

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  page.on('pageerror', (error) => errors.push(String(error)))
  return errors
}

async function readSavedState(page: Page): Promise<GameState> {
  const raw = await page.evaluate((key) => window.localStorage.getItem(key), SAVE_LOCAL_KEY)
  expect(raw, 'сейв должен лежать в localStorage').toBeTruthy()
  return (JSON.parse(raw as string) as SaveBlob).state
}

// ---------- Навигация (те же приёмы, что в game.spec.ts) ----------

async function clearWeekStartEvents(page: Page): Promise<void> {
  // Событий может быть несколько — жмём «Позже», пока модалка не опустеет.
  for (let attempt = 0; attempt < 10; attempt += 1) {
    try {
      await page.getByRole('button', { name: 'Позже' }).click({ timeout: 1_500 })
    } catch {
      return
    }
  }
}

async function skipTour(page: Page): Promise<void> {
  try {
    await page.locator('[data-tour-skip]').click({ timeout: 3_000 })
  } catch {
    // Тура нет: уже пройден (tourDone в сейве).
  }
}

async function startNewGameRaw(page: Page): Promise<void> {
  await page.goto('/')
  await expect(page.getByText('Вася Кнопкин: Мясной Прокси').first()).toBeVisible()
  await page.locator('input[type="number"]').fill(String(SEED))
  await page.getByRole('button', { name: 'Начать' }).click()
  await expect(page.getByRole('button', { name: 'Завершить неделю' })).toBeVisible()
}

async function startNewGame(page: Page): Promise<void> {
  await startNewGameRaw(page)
  await clearWeekStartEvents(page)
  await skipTour(page)
}

async function openCalendar(page: Page): Promise<void> {
  await page.locator('nav').first().getByRole('button', { name: 'Календарь' }).click()
  await expect(page.getByText('СВОДКА ЧАСОВ').first()).toBeVisible({ timeout: 10_000 })
}

/** Загрузка инжектированного сейва: титульный экран → «Продолжить» → гасим модалку событий недели. */
async function loadSave(page: Page): Promise<void> {
  await page.goto('/')
  await page.getByRole('button', { name: 'Продолжить' }).click()
  await expect(page.getByRole('button', { name: 'Завершить неделю' })).toBeVisible()
  await clearWeekStartEvents(page)
}

async function screenshot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `screenshots/qa-${name}.png` })
}

// ---------- §19: UI-слои приёмочных сценариев ----------

test('§19.1: план 175 ч — TimeBar показывает «Перерасход 7 ч», неделю не закрыть, план чинится слайдером', async ({
  page,
}) => {
  await startNewGame(page)
  await openCalendar(page)

  const endWeek = page.getByRole('button', { name: 'Завершить неделю' })
  await page.getByRole('slider', { name: /Сон/ }).fill('80')
  await page.getByRole('slider', { name: /Отдых/ }).fill('48')
  await page.getByRole('slider', { name: /Быт/ }).fill('47')

  await expect(page.getByText('Перерасход 7 ч').first()).toBeVisible()
  await expect(page.getByText('Бюджет превышен').first()).toBeVisible()
  await expect(page.getByText(/неделю не закрыть, пока не срежете/).first()).toBeVisible()
  await expect(endWeek).toBeDisabled()
  await expect(endWeek).toHaveAttribute('title', /перегружена на 7 ч/)

  await page.getByRole('slider', { name: /Быт/ }).fill('40')
  await expect(page.getByText('Осталось 0 ч').first()).toBeVisible()
  await expect(endWeek).toBeEnabled()
})

test('§19.3: ноль токенов при Meat Proxy 4 — вайбкодинг заблокирован, подсказка и переход в AI Market', async ({
  page,
}) => {
  const state = setMeatProxy({ ...stateWithContracts(11, [makeContract()]), tokenBalance: 0 }, 4)
  await injectSave(page, saveBlob(state))
  await loadSave(page)

  const vibe = page.getByRole('button', { name: /НАВАЙБКОДИТЬ/ }).first()
  await expect(vibe).toBeVisible()
  await expect(vibe).toBeDisabled()
  // ТЗ 7.3: у блокера есть message с требуемой суммой и fixHint с выходом из ситуации.
  await expect(page.locator('button[title*="доступно 0"]').first()).toBeAttached()
  await expect(
    page
      .getByText('Выбери менее автоматизированный режим или оформи подписку модели в AI Market.')
      .first(),
  ).toBeVisible()
  await expect(page.getByText(/требуется \d+ токенов\. У тебя осталось 0/).first()).toBeVisible()

  await page.getByRole('button', { name: 'Оформить подписку в AI Market' }).first().click()
  await expect(page.getByText('Доступ MCP').first()).toBeVisible()
})

test('§19.8: Meat Proxy 0→2 — предпросмотр часов меняется с точного на диапазон, токены дорожают', async ({
  page,
}) => {
  await injectSave(page, saveBlob(stateWithContracts(11, [makeContract()])))
  await loadSave(page)

  const hours = page.getByText(/Часы: /).first()
  const tokens = page.getByText(/Токены: \d+/).first()
  await expect(hours).toHaveText(/Часы: \d+(,\d+)? ч/)
  expect(Number.parseInt((await tokens.textContent())!.replace(/\D/g, ''), 10)).toBe(0)

  await page.locator('input[type="range"]').first().fill('2')

  await expect(hours).toHaveText(/Часы: \d+(,\d+)?–\d+(,\d+)? ч/)
  const after = Number.parseInt((await tokens.textContent())!.replace(/\D/g, ''), 10)
  expect(after).toBeGreaterThan(0)
})

test('§19.9: сейв→рестарт — выполненная задача остаётся сделанной, операция не повторяется', async ({ page }) => {
  const state = setMeatProxy({ ...stateWithContracts(11, [makeContract()]), skills: MAX_SKILLS }, 0)
  await injectSave(page, saveBlob(state))
  await loadSave(page)

  const solo = page.getByRole('button', { name: 'СДЕЛАТЬ САМОМУ' }).first()
  await expect(solo).toBeEnabled()
  await solo.click()

  // Казино-фидбек: исход зафиксирован до анимации, модалку закрываем
  await expect(page.getByText('Исход зафиксирован до анимации').first()).toBeVisible()
  await page.getByRole('button', { name: 'Пропустить' }).click({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Закрыть' }).click()
  await expect(page.getByRole('button', { name: 'Закрыть' })).toHaveCount(0)
  // Сделанная задача уходит из очереди: итог виден в сводке работы и в уведомлении.
  await expect(page.getByText(/Выполнено 1 из \d+/).first()).toBeVisible()
  await expect(page.getByText(/: выполнена\. Часы: [\d.]+, токены: \d+\./).first()).toBeVisible()

  // Перезагрузка: persist успевает отработать (debounce 500 мс), рестарт — в новой вкладке того же
  // контекста: инжекционный init-скрипт действует только на исходную page, хранилища общие.
  await page.waitForTimeout(800)
  const fresh = await page.context().newPage()
  await fresh.goto('/')
  await fresh.getByRole('button', { name: 'Продолжить' }).click()
  await clearWeekStartEvents(fresh)
  await expect(fresh.getByText(/Выполнено 1 из \d+/).first()).toBeVisible()

  const saved = await readSavedState(fresh)
  expect(saved.schemaVersion).toBe(5)
  expect(saved.committedTaskHours).toHaveLength(1)
  expect(saved.processedOperationIds?.length ?? 0).toBeGreaterThan(0)
  expect(saved.weekTasks.filter((task) => task.status === 'done')).toHaveLength(1)
})

// ---------- B: живой апгрейд сейва ----------

for (const version of [1, 4] as const) {
  test(`B: сейв schemaVersion ${version} живьём мигрирует на схему 5, игра открывается без ошибок консоли`, async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page)
    await injectSave(
      page,
      saveBlob(downgradeState(stateWithContracts(11, [makeContract()]), version), { screen: 'home' }),
    )
    await page.goto('/')
    await page.getByRole('button', { name: 'Продолжить' }).click()
    await clearWeekStartEvents(page)

    // Игра открылась на мигрированном состоянии: домашний экран и управление неделей живы.
    await expect(page.getByText('Цель кампании').first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Завершить неделю' })).toBeVisible()

    // Любое действие с сейвом переписывает его уже на схеме 5 (debounce persist — 500 мс).
    await page.locator('button[title="Выключить звук"]').click()
    await page.waitForTimeout(800)

    const saved = await readSavedState(page)
    expect(saved.schemaVersion).toBe(5)
    expect(Array.isArray(saved.processedOperationIds)).toBe(true)
    expect(Array.isArray(saved.weekAppliedEvents)).toBe(true)
    expect(Array.isArray(saved.saasTasks)).toBe(true)
    expect(errors, errors.join('\n')).toEqual([])
  })
}

// ---------- C: визуальная приёмка ----------

test.describe('C: визуальная приёмка, десктоп 1440×900', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('C: топбар со TimeBar — 1440×900', async ({ page }) => {
    await startNewGame(page)
    await expect(page.locator('[data-tour="time-bar"]')).toBeVisible()
    await screenshot(page, 'desktop-topbar')
  })

  test('C: экран работы с очередью задач — 1440×900', async ({ page }) => {
    await injectSave(page, saveBlob(stateWithContracts(11, [makeContract()])))
    await loadSave(page)
    await expect(page.getByText(/Часы: /).first()).toBeVisible()
    await screenshot(page, 'desktop-work')
  })

  test('C: модалка события начала недели — 1440×900', async ({ page }) => {
    await startNewGameRaw(page)
    await expect(page.getByText('День первый: миллион не сам себя заработает').first()).toBeVisible()
    await screenshot(page, 'desktop-events')
  })

  test('C: тур первого обучения — 1440×900', async ({ page }) => {
    await startNewGameRaw(page)
    await clearWeekStartEvents(page)
    await expect(page.locator('[data-tour="tutorial-card"]')).toBeVisible()
    await screenshot(page, 'desktop-tour')
  })
})

test.describe('C: визуальная приёмка, мобилка 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('C: топбар со TimeBar — 390×844', async ({ page }) => {
    await startNewGame(page)
    await expect(page.locator('[data-tour="time-bar"]')).toBeVisible()
    await screenshot(page, 'mobile-topbar')
  })

  test('C: экран работы с очередью задач — 390×844', async ({ page }) => {
    await injectSave(page, saveBlob(stateWithContracts(11, [makeContract()])))
    await loadSave(page)
    await expect(page.getByText(/Часы: /).first()).toBeVisible()
    await screenshot(page, 'mobile-work')
  })

  test('C: модалка события начала недели — 390×844', async ({ page }) => {
    await startNewGameRaw(page)
    await expect(page.getByText('День первый: миллион не сам себя заработает').first()).toBeVisible()
    await screenshot(page, 'mobile-events')
  })

  test('C: тур первого обучения — 390×844', async ({ page }) => {
    await startNewGameRaw(page)
    await clearWeekStartEvents(page)
    await expect(page.locator('[data-tour="tutorial-card"]')).toBeVisible()
    await screenshot(page, 'mobile-tour')
  })
})
