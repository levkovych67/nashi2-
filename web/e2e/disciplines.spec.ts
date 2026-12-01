import { expect, test } from '@playwright/test'
import { LVIV, openLvivPins, settledPins, tapDots, text } from './helpers/map'

// Artists of every discipline (D-136…D-146), from the fictional demo profiles of contracts/fixtures/disciplines-demo.json.

test('a painter’s page: «Художниця», her paintings as pictures with their credit, the works by type (D-139, D-140)', async ({ page }) => {
  await page.goto('/m/oksana-verbytska')
  await expect(page.getByTestId('musician-name')).toHaveText('Оксана Вербицька')
  await expect(page.getByTestId('musician-kind')).toHaveText('Художниця · 1931–2004')
  const materials = page.getByTestId('musician-materials')
  await expect(materials.getByRole('heading', { level: 2 })).toHaveText(text('musician.materialsOther'))
  const paintings = page.getByTestId('works-PAINTING')
  await expect(paintings.getByRole('heading')).toHaveText(text('musician.works.PAINTING'))
  await expect(paintings.getByRole('img')).toHaveCount(4)
  await expect(paintings.getByRole('img', { name: /Яблуневий сад/ })).toBeVisible()
  await expect(paintings).toContainText('CC0')
  await expect(page.getByTestId('works-EXHIBITION')).toContainText('Персональна виставка у Львові · 1989')
  await expect(page.getByTestId('musician-no-works')).toHaveCount(0)
})

test('a poet and painter is named by both, the main one first; an actor-director too (D-137, D-139)', async ({ page }) => {
  await page.goto('/m/taras-haiovyi')
  await expect(page.getByTestId('musician-kind')).toHaveText('Письменник і художник · 1904–1979')
  await expect(page.getByTestId('works-POETRY')).toContainText('Степові листи · 1931')
  await page.goto('/m/bohdan-oliinyk')
  await expect(page.getByTestId('musician-kind')).toHaveText('Режисер і актор · 1933–1996')
})

test('a painter without works reads of works and pictures, not songs (D-139)', async ({ page }) => {
  await page.goto('/m/halyna-tkachuk')
  await expect(page.getByTestId('musician-no-works')).toContainText(text('musician.noWorks.textOther'))
})

test('musicians’ avatar pins wear the note, and a painter’s the brush; dots wear nothing (D-146, D-135)', async ({ page }) => {
  await openLvivPins(page)
  const pins = page.locator('[data-testid="pin"]:not([data-leaving])')
  const count = await pins.count()
  expect(count).toBeGreaterThan(3)
  // every avatar has exactly one badge, decorative; most of Lviv makes music
  await expect(page.locator('[data-testid="pin"]:not([data-leaving]) [data-testid="pin-badge"]')).toHaveCount(count)
  await expect(page.locator('[data-testid="pin-badge"][data-badge="note"]').first()).toBeVisible()
  await expect(page.locator('[data-testid="pin-badge"]').first()).toHaveAttribute('aria-hidden', 'true')

  await page.goto('/?discipline=PAINTING')
  await tapDots(page, LVIV)
  await settledPins(page)
  const painter = page.locator('[data-testid="pin"][data-slug="oksana-verbytska"]')
  await expect(painter).toBeVisible()
  await expect(painter).toHaveAttribute('data-discipline', 'PAINTING')
  await expect(painter).toHaveAccessibleName(/Оксана Вербицька, живопис і графіка, Львів/)
  await expect(painter.getByTestId('pin-badge')).toHaveAttribute('data-badge', 'brush')
})

test('the profile window of a painter on the map names her kind (D-139)', async ({ page }) => {
  await page.goto('/?musician=oksana-verbytska')
  await expect(page.getByTestId('musician-kind')).toHaveText('Художниця · 1931–2004')
})
