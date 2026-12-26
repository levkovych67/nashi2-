import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { LVIV, mapEl, openFilters, openLvivPins, ptext, tapDots, text, withOldForm } from './helpers/map'

async function violations(page: Page) {
  const result = await new AxeBuilder({ page: page as unknown as ConstructorParameters<typeof AxeBuilder>[0]['page'] }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  return result.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => {
      // WCAG 2.5.8 "equivalent": the 24 region bubbles of the country overview crowd a phone screen and overlap each other,
      // but every region is also reachable through the region filter list (a separate control that meets the size).
      const nodes = v.id === 'target-size' ? v.nodes.filter((n) => !n.html.includes('data-testid="region-bubble"')) : v.nodes
      return nodes.length ? `${v.id} (${v.impact}): ${nodes.map((n) => n.target.join(' ')).join(' | ')}` : ''
    })
    .filter(Boolean)
}

test('map, musician page and suggest form have no serious or critical violations', async ({ page, isMobile }) => {
  await withOldForm(page)
  await page.route('https://widget.deezer.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><title>Deezer</title></html>' }),
  )
  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  await expect(page.getByTestId('map-credits')).toBeVisible()
  expect(await violations(page), 'map').toEqual([])

  // the search by name (D-175): open with the found names, then with nobody found
  await page.getByTestId('search-toggle').click()
  await page.getByTestId('search-input').fill('ан')
  await expect(page.getByRole('option').first()).toBeVisible()
  await page.getByTestId('map-search').evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
  expect(await violations(page), 'map with the search').toEqual([])
  await page.getByTestId('search-input').fill('qqqq')
  await expect(page.getByTestId('search-suggest')).toBeVisible()
  expect(await violations(page), 'map with nobody found').toEqual([])
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('search-input')).toHaveCount(0)

  // the random music's player over the map
  await page.getByTestId('radio-play').click()
  await expect(page.getByTestId('radio-player')).toHaveAttribute('data-status', 'playing')
  await page.getByTestId('radio-player').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  expect(await violations(page), 'map with the music player').toEqual([])
  await page.getByTestId('radio-close').click()

  await openLvivPins(page)
  await page.getByTestId('pin').first().click()
  const preview = page.getByTestId('musician-preview')
  await expect(preview).toBeVisible()
  // contrast is measured at full opacity: after the window's fade-in
  await preview.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  expect(await violations(page), 'map with preview').toEqual([])
  await page.keyboard.press('Escape') // a reload of this entry would reopen the window over the filters button
  await expect(preview).toBeHidden()

  await page.goto('/')
  await openFilters(page, isMobile)
  expect(await violations(page), 'map with filters').toEqual([])

  await page.goto('/m/okean-elzy')
  await expect(page.getByRole('heading', { name: 'Океан Ельзи' })).toBeVisible()
  expect(await violations(page), 'musician').toEqual([])

  await page.goto('/suggest')
  await expect(page.getByRole('form').or(page.locator('form')).first()).toBeVisible()
  expect(await violations(page), 'suggest').toEqual([])
  await page.getByLabel(text('submit.field.name.label')).fill('Тестовий гурт')
  await page.getByRole('radio', { name: text('submit.kind.BAND') }).check()
  expect(await violations(page), 'suggest filled').toEqual([])

  await page.goto('/about')
  await expect(page.getByRole('main')).toBeVisible()
  expect(await violations(page), 'about').toEqual([])
})

test('the map controls, the pins and their clusters are reachable by keyboard and show focus', async ({ page }) => {
  const activeId = () => page.evaluate(() => document.activeElement?.getAttribute('data-testid'))
  const focusRing = () =>
    page.evaluate(() => {
      const s = getComputedStyle(document.activeElement!)
      return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none'
    })
  const tabTo = async (ids: string[]) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press('Tab')
      if (ids.includes((await activeId()) ?? '')) return true
    }
    return false
  }

  await page.goto('/')
  await expect(mapEl(page)).toHaveAttribute('data-level', 'DOTS')
  expect(await tabTo(['radio-play']), 'Tab reaches ▶').toBe(true)
  expect(await focusRing()).toBe(true)

  await openLvivPins(page)
  await page.locator('body').focus()
  expect(await tabTo(['pin']), 'Tab reaches a pin').toBe(true)
  expect(await focusRing()).toBe(true)
  const pin = page.getByTestId('pin').first()
  await pin.focus()
  await expect(pin).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('musician-preview')).toBeVisible()
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
})

test('reduced motion makes camera moves instant and the pins appear without popping', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await tapDots(page, LVIV)
  // the camera is already at rest: a marker does not move between two consecutive frames, nor does it animate
  const place = page.getByTestId('pin').first()
  await expect(place).toBeInViewport({ timeout: 1_000 })
  expect(await place.evaluate((el) => getComputedStyle(el.querySelector('.n-pin-morph')!).animationName)).toBe('none')
  const moved = await place.evaluate(
    (el) =>
      new Promise<boolean>((resolve) => {
        const x = el.getBoundingClientRect().x
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(el.getBoundingClientRect().x !== x)))
      }),
  )
  expect(moved).toBe(false)
})

test('the honeypot is never both aria-hidden and focusable', async ({ page }) => {
  await withOldForm(page)
  await page.goto('/suggest')
  const honeypot = page.locator('input[name="faxNumber"]')
  await expect(honeypot).toHaveCount(1)
  const state = await honeypot.evaluate((el) => {
    let hidden = false
    for (let n: Element | null = el; n; n = n.parentElement) if (n.getAttribute('aria-hidden') === 'true') hidden = true
    return { hidden, tabindex: el.getAttribute('tabindex') }
  })
  expect(state.hidden && state.tabindex !== '-1').toBe(false)
  await page.keyboard.press('Tab')
  for (let i = 0; i < 12; i++) {
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).not.toBe('faxNumber')
    await page.keyboard.press('Tab')
  }
})

test('the focus stays on the submit control while a suggestion is being sent', async ({ page }) => {
  await withOldForm(page)
  const photo = new URL('./files/photo1.jpg', import.meta.url).pathname
  const next = () => page.getByRole('button', { name: text('submit.next') }).click()
  await page.goto('/suggest')
  await page.getByLabel(text('submit.field.name.label')).fill('Тестовий гурт')
  await page.getByRole('radio', { name: text('submit.kind.BAND') }).check()
  await next()
  await page.getByRole('combobox', { name: text('submit.field.originPlaceId.label') }).fill('Бро')
  await page.getByRole('option', { name: 'Броди, Львівська область' }).click()
  await next()
  await page.getByLabel(text('submit.field.summary.label')).fill('Львівський гурт, що пише авторські композиції та грає на великих сценах.')
  await next()
  await page.getByRole('textbox', { name: text('submit.link.n').replace('{n}', '1'), exact: true }).fill('https://open.spotify.com/artist/abc')
  await next()
  await page.getByLabel(text('submit.field.images.label')).setInputFiles(photo)
  await expect(page.locator('.n-suggest__photos li')).toHaveCount(1)
  await next()
  await page.getByLabel(text('submit.consent')).check()
  expect(await violations(page), 'suggest review').toEqual([])

  const submit = page.locator('button[type="submit"]')
  await submit.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('submit-progress')).toBeVisible()
  await expect(submit).toBeFocused()
  await expect(submit).toHaveAttribute('aria-disabled', 'true')
  await expect(page.getByRole('heading', { name: text('submit.success') })).toBeVisible({ timeout: 10_000 })
})

test('the profile form: the choice and every step have no serious or critical violations (D-158, D-159)', async ({ page }) => {
  const photo = new URL('./files/photo1.jpg', import.meta.url).pathname
  const next = () => page.getByRole('button', { name: text('submit.next') }).click()
  const step = (id: string) => expect(page.getByTestId('step-title')).toHaveAttribute('data-step', id)
  await page.goto('/about')
  await expect(page.getByTestId('about-suggest').getByRole('link')).toHaveCount(2)
  expect(await violations(page), 'about with both entries').toEqual([])
  await page.goto('/suggest')
  await expect(page.getByTestId('suggest-choice')).toBeVisible()
  expect(await violations(page), 'choice').toEqual([])
  await page.getByTestId('suggest-choice').getByRole('button').first().click()
  await step('who')
  expect(await violations(page), 'who').toEqual([])
  await next()
  await step('disciplines')
  await page.getByTestId('suggest-form').getByRole('checkbox', { name: text('discipline.PAINTING') }).check()
  await page.getByTestId('suggest-form').getByRole('checkbox', { name: text('discipline.MUSIC') }).check()
  expect(await violations(page), 'disciplines').toEqual([])
  await next()
  await step('name')
  // the step's errors are announced at their fields
  await next()
  await expect(page.getByRole('alert').first()).toBeVisible()
  expect(await violations(page), 'name with errors').toEqual([])
  await page.getByLabel(ptext('profile.field.name.label.SELF')).fill('Марія Степова')
  await page.getByRole('combobox', { name: ptext('profile.field.originPlaceId.label') }).fill('Бро')
  await page.getByRole('option', { name: 'Броди, Львівська область' }).click()
  await next()
  await step('about')
  await page.getByLabel(ptext('profile.field.summary.label')).fill('Художниця пише великі полотна про степ і море.')
  expect(await violations(page), 'about').toEqual([])
  await next()
  await step('photos')
  await page.getByLabel(ptext('profile.field.portrait.label')).setInputFiles(photo)
  await expect(page.locator('[data-testid="upload-row"][data-status="done"]')).toHaveCount(1)
  expect(await violations(page), 'photos').toEqual([])
  await next()
  await step('works')
  await page.getByTestId('work-row').first().getByLabel(ptext('profile.work.title')).fill('Степ')
  await page.getByTestId('work-row').first().getByLabel(ptext('profile.work.url')).fill('https://gallery.example/step')
  await page.getByRole('button', { name: ptext('profile.work.add') }).click()
  expect(await violations(page), 'works').toEqual([])
  await page.getByRole('button', { name: ptext('profile.work.remove', { n: 2 }) }).click()
  await next()
  await step('links')
  await page.getByRole('textbox', { name: text('submit.link.n').replace('{n}', '1'), exact: true }).fill('https://www.instagram.com/maria')
  expect(await violations(page), 'links').toEqual([])
  await next()
  await step('review')
  await page.getByLabel(ptext('profile.field.contactEmail.label')).fill('maria@example.com')
  expect(await violations(page), 'review').toEqual([])
})
