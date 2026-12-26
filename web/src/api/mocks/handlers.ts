import { delay, http, HttpResponse } from 'msw'
import { API_BASE } from '../client'
import { normalizeName, searchRank, searchWords } from '../../core/search/nameSearch'
import type { components } from '../types.gen'
import mapPins from '../../../../contracts/fixtures/map-pins.json'
import mapDots from '../../../../contracts/fixtures/map-dots.json'
import mapDetails from '../../../../contracts/fixtures/map-details.json'
import mapRegions from '../../../../contracts/fixtures/map-regions.json'
import { mapPart } from './mapParts'
import { readUpload } from './multipart'
import mapPlaces from '../../../../contracts/fixtures/map-places.json'
import filters from '../../../../contracts/fixtures/filters.json'
import placesSearch from '../../../../contracts/fixtures/places-search.json'
import { UNPLACED } from './unplaced'

type Schemas = components['schemas']

// index.json next to them is a list page (studio fixtures), not a musician. The musicians without a pin come first:
// they are the newest.
const musicians = [
  ...UNPLACED,
  ...Object.values(
    import.meta.glob<Schemas['MusicianDetails']>(
      ['../../../../contracts/fixtures/musicians/*.json', '!../../../../contracts/fixtures/musicians/index.json'],
      { eager: true, import: 'default' },
    ),
  ),
]
const fragments = import.meta.glob<Schemas['Fragment']>('../../../../contracts/fixtures/fragments/*.json', {
  import: 'default',
})

// 02-contracts section 2.11 example.
const publicConfig: Schemas['PublicConfig'] = {
  fragmentSeconds: 15,
  map: { regionMaxZoom: 7, placeMaxZoom: 10, minZoom: 5, maxZoom: 17 },
  likes: { batchMax: 50, flushMs: 600 },
  submission: {
    maxImages: 5,
    maxImageMb: 10,
    summaryMin: 30,
    summaryMax: 1000,
    maxPhotos: 4,
    maxWorks: 12,
    maxAudio: 5,
    maxAudioMb: 20,
    maxTotalMb: 150,
    biographyMax: 6000,
    // the mocks show the profile form (D-171); a test of the old form turns it off with __nashiMockProfileFlow = false
    profileFlow: true,
  },
  turnstileSiteKey: null,
}

// Kept in sessionStorage when there is one, so a page reload in the browser mock still sees the likes sent earlier.
const LIKES_KEY = 'nashi-mock-likes'
const stored = (): [string, number][] => {
  try {
    return JSON.parse(globalThis.sessionStorage?.getItem(LIKES_KEY) ?? '[]')
  } catch {
    return []
  }
}
const likes = new Map<string, number>(stored())
const saveLikes = () => {
  try {
    globalThis.sessionStorage?.setItem(LIKES_KEY, JSON.stringify([...likes]))
  } catch {
    // storage blocked: the counter then lives until the next reload
  }
}
const likesOf = (m: Schemas['MusicianDetails']) => m.likesCount + (likes.get(m.id) ?? 0)

const norm = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ'’ʼ`]/g, '').toLowerCase()

function problem(status: number, code: string, title: string) {
  return HttpResponse.json(
    { type: `https://nashi.example/problems/${code.toLowerCase()}`, title, status, code, errors: [] },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

const aborted = new Set<string>()
let uploadSeq = 0

const url = (path: string) => `${API_BASE}${path}`

declare global {
  // e2e switch, set by a test in the page: `{ '/map/dots': 500 }` answers that status, `'network'` drops the request.
  // eslint-disable-next-line no-var
  var __nashiMockFail: Record<string, number | 'network'> | undefined
  // e2e switch: false answers /config/public with submission.profileFlow off (the old form)
  // eslint-disable-next-line no-var
  var __nashiMockProfileFlow: boolean | undefined
}

/** The response a test asked for instead of the fixture, while the switch for `path` is set. */
function failure(path: string) {
  const mode = globalThis.__nashiMockFail?.[path]
  if (mode === undefined) return undefined
  return mode === 'network' ? HttpResponse.error() : problem(mode, 'INTERNAL', 'Помилка сервера')
}

export const handlers = [
  http.get(url('/map/pins'), () => failure('/map/pins') ?? HttpResponse.json(mapPins)),
  // the site's two steps (D-147): the dots at start, the details after them; the musicians' part first and the rest
  // in the background (?discipline=MUSIC, ?withoutDiscipline=MUSIC, D-154)
  http.get(url('/map/dots'), ({ request }) =>
    failure('/map/dots') ?? HttpResponse.json(mapPart(mapDots as Schemas['MapDots'], mapDetails, new URL(request.url).searchParams).dots)),
  http.get(url('/map/details'), ({ request }) =>
    failure('/map/details') ?? HttpResponse.json(mapPart(mapDots as Schemas['MapDots'], mapDetails, new URL(request.url).searchParams).details)),
  http.get(url('/map/regions'), () => failure('/map/regions') ?? HttpResponse.json(mapRegions)),
  http.get(url('/map/places'), () => failure('/map/places') ?? HttpResponse.json(mapPlaces)),
  http.get(url('/filters'), () => failure('/filters') ?? HttpResponse.json(filters)),
  http.get(url('/config/public'), () =>
    failure('/config/public') ??
    HttpResponse.json({ ...publicConfig, submission: { ...publicConfig.submission, profileFlow: globalThis.__nashiMockProfileFlow ?? true } })),
  http.get(url('/health'), () => HttpResponse.json({ status: 'UP' })),

  http.get(url('/musicians'), ({ request }) => {
    const failed = failure('/musicians')
    if (failed) return failed
    const sp = new URL(request.url).searchParams
    const regions = sp.getAll('region')
    const disciplines = sp.getAll('discipline')
    // the search by name (D-175): every word of ?q= in the name, as the backend matches them
    const words = searchWords(sp.get('q') ?? '')
    const sort = sp.get('sort') ?? 'NAME'
    const page = Math.max(0, Number(sp.get('page') ?? 0))
    const size = Math.min(100, Math.max(1, Number(sp.get('size') ?? 20)))
    let items: Schemas['MusicianListItem'][] = musicians.map((m, i) => ({
      id: m.id,
      slug: m.slug,
      name: m.name,
      kind: m.kind,
      thumbUrl: m.images[0]?.thumbUrl,
      placeName: m.origin?.placeName ?? null,
      region: m.origin?.region ?? null,
      likesCount: likesOf(m),
      hasAudio: m.hasAudio,
      // fixtures carry no date: spread them one per day back from a fixed day so dev/e2e are stable
      publishedAt: new Date(Date.UTC(2026, 10, 28, 9, 0) - i * 86_400_000).toISOString(),
      disciplines: m.disciplines,
    }))
    if (regions.length) items = items.filter((m) => m.region && regions.includes(m.region))
    if (disciplines.length) items = items.filter((m) => m.disciplines.some((d) => disciplines.includes(d)))
    if (words.length) items = items.filter((m) => words.every((w) => normalizeName(m.name).includes(w)))
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, 'uk')
    if (sort === 'LIKES') items.sort((a, b) => b.likesCount - a.likesCount)
    else if (sort === 'RELEVANCE' && words.length)
      items.sort((a, b) => searchRank(a.name, words) - searchRank(b.name, words) || b.likesCount - a.likesCount || byName(a, b))
    else if (sort === 'RECENT') items.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
    else items.sort(byName)
    return HttpResponse.json({
      items: items.slice(page * size, (page + 1) * size),
      page,
      size,
      totalItems: items.length,
      totalPages: Math.ceil(items.length / size),
    })
  }),

  http.get(url('/musicians/:slug'), ({ params }) => {
    const m = musicians.find((x) => x.slug === params.slug)
    return m ? HttpResponse.json({ ...m, likesCount: likesOf(m) }) : problem(404, 'NOT_FOUND', 'Не знайдено')
  }),

  // The fixture's fragment; with `exclude`, the musician's clip after the excluded one (the same sound, its title), so
  // the e2e reaches every clip of an artist with several (a work's own track, D-165) in a fixed order.
  http.get(url('/musicians/:id/fragment'), async ({ params, request }) => {
    const load = fragments[`../../../../contracts/fixtures/fragments/${params.id}.json`]
    if (!load) return new HttpResponse(null, { status: 204 })
    const fragment = await load()
    const exclude = new URL(request.url).searchParams.get('exclude')
    const clips = musicians.find((m) => m.id === params.id)?.materials.clips ?? []
    const at = clips.findIndex((c) => c.clipId === exclude)
    const other = at >= 0 && clips.length > 1 ? clips[(at + 1) % clips.length] : undefined
    return HttpResponse.json(other ? { ...fragment, clipId: other.clipId, title: other.title } : fragment)
  }),

  http.post(url('/musicians/:id/likes'), async ({ params, request }) => {
    const m = musicians.find((x) => x.id === params.id)
    if (!m) return problem(404, 'NOT_FOUND', 'Не знайдено')
    const { count } = (await request.json()) as { count: number }
    if (!Number.isInteger(count) || count < 1 || count > 50) {
      return problem(400, 'VALIDATION_FAILED', 'Некоректні дані')
    }
    likes.set(m.id, (likes.get(m.id) ?? 0) + count)
    saveLikes()
    return HttpResponse.json({ likesCount: likesOf(m) })
  }),

  http.get(url('/places/search'), ({ request }) => {
    const sp = new URL(request.url).searchParams
    const q = norm(sp.get('q') ?? '')
    const region = sp.get('region')
    const limit = Math.min(20, Math.max(1, Number(sp.get('limit') ?? 10)))
    if (q.length < 2) return problem(400, 'VALIDATION_FAILED', 'Некоректні дані')
    const hits = placesSearch.filter(
      (p) => (!region || p.region === region) && norm(p.name).split(/[\s-]+/).some((w) => w.startsWith(q)),
    )
    return HttpResponse.json(hits.slice(0, limit))
  }),

  // One file of the profile form (02-contracts 2.15): its kind from the purpose, a fixed size, 24 h to use it.
  // A file named `*[msw:415]*` is refused as the wrong kind; `*[msw:slow]*` takes 8 s (a file still on its way).
  http.post(url('/uploads'), async ({ request }) => {
    const { file, fields } = await readUpload(request)
    const purpose = fields.purpose ?? ''
    if (file === null || file.size === 0) return problem(400, 'VALIDATION_FAILED', 'Некоректні дані')
    const name = file.name
    if (name.includes('[msw:415]')) return problem(415, 'UNSUPPORTED_MEDIA_TYPE', 'Непідтримуваний формат')
    const audio = purpose === 'WORK_AUDIO'
    await delay(name.includes('[msw:slow]') ? 8000 : 300)
    const accepted: Schemas['UploadAccepted'] = {
      uploadId: `mock${String(++uploadSeq).padStart(18, '0')}`,
      kind: audio ? 'AUDIO' : 'IMAGE',
      bytes: file.size,
      width: audio ? null : 1600,
      height: audio ? null : 1200,
      durationSec: audio ? 195 : null,
      titleHint: audio ? name.replace(/\.[^.]+$/, '') || null : null,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    }
    return HttpResponse.json(accepted, { status: 201 })
  }),
  http.delete(url('/uploads/:uploadId'), () => new HttpResponse(null, { status: 204 })),

  // Magic markers in the musician's name drive the e2e: `[msw:400]` answers a 400 with a field error on `summary`
  // (on `works[0].title` for the profile form),
  // `[msw:abort]` drops the first request of that name (network failure) and accepts the retry.
  // The profile form sends JSON (SubmissionProfileRequest, D-164); the same markers work there.
  http.post(url('/submissions'), async ({ request }) => {
    const json = request.headers.get('Content-Type')?.includes('application/json')
    const data = json
      ? ((await request.json()) as { name: string })
      : (JSON.parse(await ((await request.formData()).get('data') as Blob).text()) as { name: string })
    if (data.name.includes('[msw:400]')) {
      return HttpResponse.json(
        {
          type: 'https://nashi.example/problems/validation_failed',
          title: 'Некоректні дані',
          status: 400,
          code: 'VALIDATION_FAILED',
          errors: [
            json
              ? { field: 'works[0].title', message: 'Назва не пройшла перевірку редакції' }
              : { field: 'summary', message: 'Опис не пройшов перевірку редакції' },
          ],
        },
        { status: 400, headers: { 'Content-Type': 'application/problem+json' } },
      )
    }
    if (data.name.includes('[msw:abort]') && !aborted.has(data.name)) {
      aborted.add(data.name)
      return HttpResponse.error()
    }
    await delay(1500)
    return HttpResponse.json({ id: 'mock-submission', status: 'PENDING' }, { status: 202 })
  }),
]
