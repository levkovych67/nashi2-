import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import pinsFile from '../../contracts/fixtures/map-pins.json' with { type: 'json' }
import { KYIV, mapEl, tapDots } from './helpers/map'

// /design-admin (D-110…D-117) in the dev / mock build: the three morphs of a dot into its pin, a live choice for this
// browser, an override for every decision. Production builds do not have it (scripts/check-bundle.mjs).

const card = (page: Page, morph: string) => page.getByTestId(`morph-${morph}`)
const choose = (page: Page, morph: string) => page.getByTestId(`choose-${morph}`)

test('the page: three previews of real pins, BUBBLE recommended and on the map; out of search engines', async ({ page }) => {
  await page.goto('/design-admin')
  await expect(page.getByRole('heading', { level: 1, name: 'Дизайн-адмінка' })).toBeVisible()
  await expect(page.getByRole('note')).toContainText('не затвердження')
  for (const morph of ['bubble', 'drop', 'iris']) {
    await expect(card(page, morph).getByTestId('pin')).toHaveCount(6)
    await expect(card(page, morph).locator(`[data-testid="pin"].n-morph--${morph}`)).toHaveCount(6)
  }
  await expect(card(page, 'bubble')).toContainText('Рекомендую')
  await expect(choose(page, 'bubble')).toHaveAttribute('aria-pressed', 'true')
  await expect(choose(page, 'drop')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  // not a link of the site's navigation
  await expect(page.locator('.n-topbar').getByRole('link', { name: /адмінка|design/i })).toHaveCount(0)
  await expect(page.locator('.n-topbar [href*="design"]')).toHaveCount(0)
})

test('map.pin-badge (D-148): three styles over a pin of every discipline; «Обрати» BOLD_HALO applies on the map', async ({ page }) => {
  await page.goto('/design-admin')
  for (const [style, css] of [['line_surface', 'line-surface'], ['line_accent', 'line-accent'], ['bold_halo', 'bold-halo']]) {
    const stage = page.getByTestId(`badge-stage-${style}`)
    await expect(stage.getByTestId('pin')).toHaveCount(8)
    await expect(stage.locator(`.n-badge--${css}`)).toHaveCount(8)
    const badges = await stage.getByTestId('pin-badge').evaluateAll((els) => els.map((el) => el.getAttribute('data-badge')))
    expect(badges).toEqual(['note', 'brush', 'bust', 'compass', 'masks', 'clapper', 'book', 'pixel'])
  }
  await expect(page.getByTestId('badge-line_surface')).toContainText('Рекомендую')
  await expect(page.getByTestId('choose-badge-line_surface')).toHaveAttribute('aria-pressed', 'true')

  await page.getByTestId('choose-badge-bold_halo').click()
  await expect(page.getByTestId('choose-badge-bold_halo')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('decision-map.pin-badge')).toHaveAttribute('data-overridden', 'true')
  await page.getByRole('link', { name: 'Відкрити карту' }).first().click()
  await tapDots(page, KYIV)
  await expect(page.locator('[data-testid="pin"] .n-badge--bold-halo').first()).toBeAttached()
  await expect(page.locator('[data-testid="pin"] .n-badge--line-surface')).toHaveCount(0)
  await page.goto('/design-admin')
  await page.getByTestId('design-admin-reset').click()
  await expect(page.getByTestId('choose-badge-line_surface')).toHaveAttribute('aria-pressed', 'true')
})

test('map.discipline-bar (D-153): three looks of the 8 artist types; «Обрати» DOCK applies on the map, where a press filters', async ({ page }) => {
  await page.goto('/design-admin')
  for (const variant of ['icon_row', 'chips', 'dock']) {
    const stage = page.getByTestId(`discipline-bar-stage-${variant}`)
    await expect(stage.getByRole('button')).toHaveCount(8)
    await expect(stage.getByRole('button', { name: 'Живопис і графіка' })).toBeVisible()
  }
  await expect(page.getByTestId('discipline-bar-icon_row')).toContainText('Рекомендую')
  await expect(page.getByTestId('choose-discipline-bar-icon_row')).toHaveAttribute('aria-pressed', 'true')
  const music = page.getByTestId('discipline-bar-stage-chips').getByRole('button', { name: 'Музика' })
  await music.click()
  await expect(music).toHaveAttribute('aria-pressed', 'true')

  await page.getByTestId('choose-discipline-bar-dock').click()
  await expect(page.getByTestId('decision-map.discipline-bar')).toHaveAttribute('data-overridden', 'true')
  await page.getByRole('link', { name: 'Відкрити карту' }).first().click()
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  const bar = page.getByTestId('discipline-bar')
  await expect(bar).toHaveAttribute('data-variant', 'DOCK')
  const dots = await page.locator('.n-map-stage').getAttribute('data-dots')
  const books = bar.getByRole('button', { name: 'Література' })
  await books.click()
  // the discipline filter of «Тип митця»: in the address, on the dots, lit on the button
  await expect(books).toHaveAttribute('aria-pressed', 'true')
  // the map opened on the musicians (D-154): the writers come on top of them
  await expect.poll(() => new URL(page.url()).searchParams.get('discipline')).toBe('MUSIC,LITERATURE')
  const either = pinsFile.pins.filter((p) => p.disciplines.some((d) => d === 'MUSIC' || d === 'LITERATURE')).length
  await expect(page.locator('.n-map-stage')).toHaveAttribute('data-dots', String(either))
  await expect(page.getByTestId('toast')).toHaveText('Вибрано: письменники')
  await books.click()
  await expect(books).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => new URL(page.url()).searchParams.get('discipline')).toBe('MUSIC')
  await expect(page.locator('.n-map-stage')).toHaveAttribute('data-dots', dots ?? '')
  await page.goto('/design-admin')
  await page.getByTestId('design-admin-reset').click()
  await expect(page.getByTestId('choose-discipline-bar-icon_row')).toHaveAttribute('aria-pressed', 'true')
})

test('«Програти» plays the dots into pins and back: the pins flow back into their dots and go', async ({ page }) => {
  await page.goto('/design-admin')
  const stage = page.getByTestId('morph-stage-drop')
  await card(page, 'drop').getByRole('button', { name: 'Автоповтор' }).click() // stop the repeat: one step at a time
  await expect(card(page, 'drop').getByRole('button', { name: 'Автоповтор' })).toHaveAttribute('aria-pressed', 'false')
  if ((await stage.getAttribute('data-pins')) === 'false') await card(page, 'drop').getByRole('button', { name: /Програти/ }).click()
  await expect(stage.getByTestId('pin')).toHaveCount(6)
  await card(page, 'drop').getByRole('button', { name: /Програти/ }).click()
  await expect(stage).toHaveAttribute('data-pins', 'false')
  await expect(stage.locator('[data-testid="pin"][data-leaving]').first()).toBeAttached()
  await expect(stage.getByTestId('pin')).toHaveCount(0)
  await card(page, 'drop').getByRole('button', { name: /Програти/ }).click()
  await expect(stage.getByTestId('pin')).toHaveCount(6)
})

test('«Обрати» DROP applies on the map at once and stays; «Скинути все» brings BUBBLE back', async ({ page }) => {
  await page.goto('/design-admin')
  await choose(page, 'drop').click()
  await expect(choose(page, 'drop')).toHaveAttribute('aria-pressed', 'true')
  await expect(card(page, 'drop')).toHaveAttribute('data-chosen', 'true')
  await expect(page.getByTestId('decision-map.pin-morph')).toHaveAttribute('data-overridden', 'true')

  await page.getByRole('link', { name: 'Відкрити карту' }).click()
  await tapDots(page, KYIV)
  await expect(page.locator('[data-testid="pin"].n-morph--drop').first()).toBeAttached()
  await expect(page.locator('[data-testid="pin"].n-morph--bubble')).toHaveCount(0)

  // kept in this browser: a reload of the map (which keeps its camera) still has it
  await page.reload()
  await expect(mapEl(page)).toHaveAttribute('data-level', 'PIN')
  await expect(page.locator('[data-testid="pin"].n-morph--drop').first()).toBeAttached()

  await page.goto('/design-admin')
  await page.getByTestId('design-admin-reset').click()
  await expect(choose(page, 'bubble')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('design-admin-reset')).toBeDisabled()
  await page.goto('/')
  await tapDots(page, KYIV)
  await expect(page.locator('[data-testid="pin"].n-morph--bubble').first()).toBeAttached()
})

test('any other decision can be overridden from the table: REGION_PLACE_PIN brings the region bubbles back', async ({ page }) => {
  await page.goto('/design-admin')
  const select = page.getByRole('combobox', { name: 'Підміна map.aggregation' })
  await expect(select.locator('option')).toHaveText(['Без підміни (DOTS_PIN)', 'REGION_PLACE_PIN', 'PLACE_PIN', 'CHOROPLETH_PLACE_PIN', 'DOTS_PIN'])
  await select.selectOption('REGION_PLACE_PIN')
  await expect(page.getByTestId('decision-map.aggregation')).toHaveAttribute('data-overridden', 'true')
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'REGION')
  await expect(page.getByTestId('region-bubble').first()).toBeVisible()
  // free ids have no switch
  await page.goto('/design-admin')
  await expect(page.getByTestId('decision-identity').getByRole('combobox')).toHaveCount(0)
  await select.selectOption('')
  await expect(page.getByTestId('decision-map.aggregation')).not.toHaveAttribute('data-overridden', /./)
})

test('/design-адмінка, typed or percent-encoded, redirects to /design-admin', async ({ page }) => {
  await page.goto('/design-адмінка')
  await expect(page).toHaveURL(/\/design-admin$/)
  await expect(page.getByTestId('design-admin')).toBeVisible()
  await page.goto('/design-%D0%B0%D0%B4%D0%BC%D1%96%D0%BD%D0%BA%D0%B0')
  await expect(page).toHaveURL(/\/design-admin$/)
})

test('with reduced motion the previews show the pins at rest and say why', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/design-admin')
  await expect(page.getByRole('status').filter({ hasText: 'Зменшити рух' })).toBeVisible()
  await expect(card(page, 'iris').getByRole('button', { name: /Програти/ })).toHaveCount(0)
  const visual = card(page, 'iris').locator('.n-pin-morph__skin').first()
  expect(await visual.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
})

test('no serious or critical accessibility violations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/design-admin')
  await expect(page.getByTestId('design-admin')).toBeVisible()
  const result = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'] })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze()
  const bad = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)
  expect(bad).toEqual([])
})
