// Renders the site's share previews and illustrations from the generated sources in docs/assets/og-src/
// (docs/seo-visuals.md, docs/seo-visuals-agent-task.md). Run it again after a source or a caption changes:
//   node web/scripts/og-render.mjs
// Everything happens in headless Chromium (Playwright, already a dev dependency of web): HTML + CSS lay the caption
// over the cropped background, a screenshot gives the JPG, and a canvas gives the WebP files and the frame PNG.
//
// Outputs:
//   web/static/og/og-default.jpg, og-about.jpg, og-suggest.jpg   1200×630, ≤ 300 KB (copied to dist/og/ by vite)
//   docs/assets/og/musician-frame.png                             1200×630, no caption (future server-side cards)
//   web/src/ui/musician/about-hero.webp                           1200×675, 16:9 crop of og-about without caption
//   web/src/ui/layout/not-found.webp                              ~640 wide, alpha, trimmed to the drawing
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SRC = join(ROOT, 'docs/assets/og-src')
const OG_OUT = join(ROOT, 'web/static/og')
const FRAME_OUT = join(ROOT, 'docs/assets/og/musician-frame.png')
const UI_OUT = join(ROOT, 'web/src/ui/layout')

const FONT = join(ROOT, 'web/src/design/assets/fonts/source-sans-3.woff2')
const LOGO = join(ROOT, 'web/src/design/assets/logo.svg')

// The sources are 1536×1024. The share crop keeps x 0–1536, y 109–915 (1536×806) and scales it to 1200×630.
const SRC_W = 1536
const SRC_H = 1024
const CROP_Y = 109
const CROP_H = 806
const OUT_W = 1200
const OUT_H = 630
const SCALE = OUT_W / SRC_W

const MAX_OG_BYTES = 300 * 1024
const JPEG_QUALITY = 85

// Colours of web/src/design/tokens.css: --n-color-text and --n-color-accent.
const TEXT = '#fff1cb'
const ACCENT = '#ffbd60'

/**
 * The caption of each preview and where it sits. Boxes are in output pixels (1200×630) and were chosen by looking at
 * each picture: A — the free right column above the sound wave; B — the empty top right, above the layered sheets
 * and the wave; C — the empty right half, beside the pin and its fading wave.
 */
const PREVIEWS = [
  {
    out: 'og-default.jpg',
    src: 'og-default.png',
    logo: true,
    title: 'Слухайте міста України.',
    box: { left: 840, top: 58, width: 330 },
    titleSize: 46,
  },
  {
    out: 'og-about.jpg',
    src: 'og-about.png',
    title: 'Про проєкт «Наші»',
    subtitle: 'Інтерактивна карта українських митців',
    box: { left: 790, top: 52, width: 380 },
    titleSize: 54,
  },
  {
    out: 'og-suggest.jpg',
    src: 'og-suggest.png',
    title: 'Запропонуйте митця',
    subtitle: 'Додайте митця до карти України.',
    box: { left: 690, top: 330, width: 460 },
    titleSize: 54,
  },
]

const dataUrl = (path, type) => `data:${type};base64,${readFileSync(path).toString('base64')}`

function previewHtml(p) {
  const bg = dataUrl(join(SRC, p.src), 'image/png')
  const font = dataUrl(FONT, 'font/woff2')
  const logo = p.logo ? readFileSync(LOGO, 'utf8').replace(/<title>.*?<\/title>/, '') : ''
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face { font-family: 'Source Sans 3'; src: url(${font}) format('woff2'); font-weight: 200 900; }
    html, body { margin: 0; width: ${OUT_W}px; height: ${OUT_H}px; overflow: hidden; background: #151c27; }
    .bg { position: absolute; left: 0; top: ${-CROP_Y * SCALE}px; width: ${SRC_W * SCALE}px; height: ${SRC_H * SCALE}px; }
    .box { position: absolute; left: ${p.box.left}px; top: ${p.box.top}px; width: ${p.box.width}px;
           font-family: 'Source Sans 3', sans-serif; color: ${TEXT}; }
    .logo svg { display: block; height: 64px; width: auto; color: ${ACCENT}; margin-bottom: 22px; }
    h1 { margin: 0; font-size: ${p.titleSize}px; line-height: 1.08; font-weight: 700; letter-spacing: -0.01em;
         text-shadow: 0 2px 18px #151c27; }
    p { margin: 18px 0 0; font-size: 28px; line-height: 1.25; font-weight: 400; color: ${TEXT}; opacity: 0.88;
        text-shadow: 0 2px 14px #151c27; }
    .rule { width: 56px; height: 4px; border-radius: 2px; background: ${ACCENT}; margin: 0 0 20px; }
  </style></head><body>
    <img class="bg" src="${bg}" alt="">
    <div class="box">
      ${p.logo ? `<div class="logo">${logo}</div>` : '<div class="rule"></div>'}
      <h1>${p.title}</h1>
      ${p.subtitle ? `<p>${p.subtitle}</p>` : ''}
    </div>
  </body></html>`
}

/** Draws `src` (a data URL) cropped to `crop` and scaled to `w`×`h`; returns a data URL of `type`. */
async function canvasExport(page, src, crop, w, h, type, quality) {
  return page.evaluate(
    async ({ src, crop, w, h, type, quality }) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const ctx = c.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h)
      return c.toDataURL(type, quality)
    },
    { src, crop, w, h, type, quality },
  )
}

/** Bounding box of the pixels whose alpha is above `threshold`, in source pixels. */
async function alphaBox(page, src, threshold) {
  return page.evaluate(
    async ({ src, threshold }) => {
      const img = new Image()
      img.src = src
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height)
      let x0 = width
      let y0 = height
      let x1 = -1
      let y1 = -1
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (data[(y * width + x) * 4 + 3] > threshold) {
            if (x < x0) x0 = x
            if (x > x1) x1 = x
            if (y < y0) y0 = y
            if (y > y1) y1 = y
          }
        }
      }
      return { x0, y0, x1, y1 }
    },
    { src, threshold },
  )
}

const writeDataUrl = (path, url) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
  return statSync(path).size
}

const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
  })
  const page = await browser.newPage({ viewport: { width: OUT_W, height: OUT_H }, deviceScaleFactor: 1 })
  const failures = []

  mkdirSync(OG_OUT, { recursive: true })
  for (const p of PREVIEWS) {
    await page.setContent(previewHtml(p), { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)
    const out = join(OG_OUT, p.out)
    await page.screenshot({ path: out, type: 'jpeg', quality: JPEG_QUALITY, clip: { x: 0, y: 0, width: OUT_W, height: OUT_H } })
    const size = statSync(out).size
    console.log(`${p.out}: ${OUT_W}×${OUT_H}, ${kb(size)}`)
    if (size > MAX_OG_BYTES) failures.push(`${p.out} is ${kb(size)}, limit ${kb(MAX_OG_BYTES)}`)
  }

  await page.setContent('<!doctype html><html><body></body></html>')
  const crop = { x: 0, y: CROP_Y, w: SRC_W, h: CROP_H }

  const frame = dataUrl(join(SRC, 'og-musician-frame.png'), 'image/png')
  console.log(`musician-frame.png: ${OUT_W}×${OUT_H}, ${kb(writeDataUrl(FRAME_OUT, await canvasExport(page, frame, crop, OUT_W, OUT_H, 'image/png')))}`)

  // About hero: 16:9 out of the 3:2 source, 1536×864 from y 80, which keeps the sheets and the whole wave.
  const about = dataUrl(join(SRC, 'og-about.png'), 'image/png')
  const heroSize = writeDataUrl(
    join(ROOT, 'web/src/ui/musician/about-hero.webp'),
    await canvasExport(page, about, { x: 0, y: 80, w: 1536, h: 864 }, 1200, 675, 'image/webp', 0.8),
  )
  console.log(`about-hero.webp: 1200×675, ${kb(heroSize)}`)
  if (heroSize > 150 * 1024) failures.push(`about-hero.webp is ${kb(heroSize)}, aim ≤ 150 KB`)

  // 404: trim to the visible drawing (alpha > 8) with 24 px of margin, then scale to 640 wide.
  const lost = dataUrl(join(SRC, 'not-found.png'), 'image/png')
  const b = await alphaBox(page, lost, 8)
  const m = 24
  const box = { x: Math.max(0, b.x0 - m), y: Math.max(0, b.y0 - m) }
  box.w = Math.min(SRC_W, b.x1 + m + 1) - box.x
  box.h = Math.min(SRC_H, b.y1 + m + 1) - box.y
  const lw = 640
  const lh = Math.round((box.h * lw) / box.w)
  const lostSize = writeDataUrl(join(UI_OUT, 'not-found.webp'), await canvasExport(page, lost, box, lw, lh, 'image/webp', 0.85))
  console.log(`not-found.webp: ${lw}×${lh} (source box x ${box.x}–${box.x + box.w}, y ${box.y}–${box.y + box.h}), ${kb(lostSize)}`)

  await browser.close()
  if (failures.length) {
    console.error(failures.join('\n'))
    process.exit(1)
  }
}

await main()
