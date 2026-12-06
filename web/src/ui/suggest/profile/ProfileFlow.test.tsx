import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { API_BASE } from '../../../api/client'
import { server } from '../../../api/mocks/node'
import { createCopy } from '../../../core/i18n/copy'
import { emptyProfile, saveProfileDraft } from '../../../core/submission/profileDraft'
import { PROFILE_COPY } from './copy'
import ProfileFlow from './ProfileFlow'

// jsdom cannot decode pictures: the downscale step hands the file on as it is
vi.mock('../../../core/submission/compressImage', () => ({ compressImage: async (f: File) => f }))

// jsdom's FormData does not reach MSW through XMLHttpRequest: the uploader (tested on its own in uploadFile.test) is
// replaced by one that answers like the mock API, half way first, after a tick; `upload.fail` makes the next ones fail.
const upload = vi.hoisted(() => ({ fail: 0, calls: [] as { name: string; purpose: string }[] }))
vi.mock('../../../core/submission/uploadFile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../core/submission/uploadFile')>()
  const { ApiProblem } = await import('../../../api/client')
  return {
    ...actual,
    uploadFile: (file: File, purpose: string, opts: { onProgress?(r: number): void; signal?: AbortSignal } = {}) => {
      upload.calls.push({ name: file.name, purpose })
      opts.onProgress?.(0.5)
      return new Promise((resolve, reject) =>
        setTimeout(() => {
          if (upload.fail > 0) {
            upload.fail--
            return reject(new ApiProblem({ status: 503, code: 'UNAVAILABLE' }))
          }
          const audio = purpose === 'WORK_AUDIO'
          resolve({
            uploadId: `up${upload.calls.length}`, kind: audio ? 'AUDIO' : 'IMAGE', bytes: file.size, width: audio ? null : 1600, height: audio ? null : 1200,
            durationSec: audio ? 195 : null, titleHint: audio ? file.name.replace(/\.[^.]+$/, '') : null, expiresAt: '2099-01-01T00:00:00Z',
          })
        }, 20),
      )
    },
  }
})

const base = createCopy({})
const t = (key: keyof typeof PROFILE_COPY | Parameters<typeof base>[0], vars?: Record<string, string | number>) =>
  key in PROFILE_COPY ? createCopy({}, PROFILE_COPY)(key as never, vars) : base(key as never, vars)

function mount(who: 'SELF' | 'OTHER' | null = null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ProfileFlow who={who} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const next = () => fireEvent.click(screen.getByRole('button', { name: t('submit.next') }))
const title = () => screen.getByTestId('step-title').getAttribute('data-step')
const jpeg = (name = 'photo.jpg') => new File([new Uint8Array(2048)], name, { type: 'image/jpeg' })

beforeEach(() => {
  sessionStorage.clear()
  upload.fail = 0
  upload.calls.length = 0
  // jsdom has no object URLs: the thumbnails get a stand-in
  URL.createObjectURL = vi.fn(() => 'blob:thumb')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  cleanup()
  sessionStorage.clear()
})

describe('ProfileFlow: the choice (D-158)', () => {
  it('opens on the two choices; «Запропонувати себе» starts the form for oneself', () => {
    mount()
    const choice = screen.getByTestId('suggest-choice')
    const buttons = within(choice).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual([
      `${t('profile.choice.SELF')}${t('profile.choice.SELF.hint')}`,
      `${t('profile.choice.OTHER')}${t('profile.choice.OTHER.hint')}`,
    ])
    expect(screen.getByTestId('suggest-intro').textContent).toBe(t('profile.choice.intro'))
    fireEvent.click(buttons[0])
    expect(screen.queryByTestId('suggest-choice')).toBeNull()
    expect(title()).toBe('who')
    expect(screen.getByRole('radio', { name: t('profile.relation.SELF') })).toHaveProperty('checked', true)
    expect(screen.getByTestId('suggest-intro').textContent).toBe(t('profile.intro.SELF'))
    expect(screen.getByText(t('submit.step.progress', { n: 1, total: 8 }))).toBeTruthy()
  })

  it('?who=other skips the choice; the texts follow the relation', () => {
    mount('OTHER')
    expect(screen.queryByTestId('suggest-choice')).toBeNull()
    expect(screen.getByRole('radio', { name: t('profile.relation.OTHER') })).toHaveProperty('checked', true)
    expect(screen.getByTestId('suggest-intro').textContent).toBe(t('profile.intro.OTHER'))
    fireEvent.click(screen.getByRole('radio', { name: t('profile.kind.BAND') }))
    next()
    fireEvent.click(screen.getByRole('checkbox', { name: base('discipline.MUSIC') }))
    next()
    expect(screen.getByLabelText(t('profile.field.name.label.OTHER'))).toBeTruthy()
    // a band has no birth place or year
    expect(screen.queryByLabelText(t('profile.field.birthYear.label'))).toBeNull()
  })

  it('a started draft comes back past the choice', () => {
    saveProfileDraft({ ...emptyProfile('OTHER'), name: 'Тиха лінія' })
    mount()
    expect(screen.queryByTestId('suggest-choice')).toBeNull()
    expect(screen.getByRole('radio', { name: t('profile.relation.OTHER') })).toHaveProperty('checked', true)
  })
})

describe('ProfileForm: steps and fields', () => {
  it('each step checks its own fields: no kind of art, no «Далі»', () => {
    mount('SELF')
    next()
    expect(title()).toBe('disciplines')
    next()
    expect(title()).toBe('disciplines')
    expect(screen.getByText(t('profile.error.disciplinesCount'))).toBeTruthy()
  })

  it('DisciplinesField: up to three, the first is main, «Зробити основним» moves one to the front', () => {
    mount('SELF')
    next()
    const pick = (d: string) => fireEvent.click(screen.getByRole('checkbox', { name: base(`discipline.${d}` as never) }))
    pick('PAINTING')
    pick('MUSIC')
    pick('LITERATURE')
    expect(screen.getByRole('checkbox', { name: base('discipline.ACTING') })).toHaveProperty('disabled', true)
    const order = () => [...screen.getByTestId('disciplines-order').querySelectorAll('li > span')].map((s) => s.textContent)
    expect(order()).toEqual([base('discipline.PAINTING'), base('discipline.MUSIC'), base('discipline.LITERATURE')])
    expect(within(screen.getByTestId('disciplines-order')).getByText(t('profile.discipline.main'))).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: t('profile.discipline.makeMain', { name: base('discipline.MUSIC') }) }))
    expect(order()).toEqual([base('discipline.MUSIC'), base('discipline.PAINTING'), base('discipline.LITERATURE')])
    // each glyph of the pin badges, decorative
    expect(document.querySelectorAll('.n-disciplines__item svg[aria-hidden="true"]')).toHaveLength(8)
  })
})

describe('PhotoUploadField and WorksField: upload at once, progress, retry, removal (D-160)', () => {
  /** Opens on the photos step with a valid painter (or musician) in the draft. */
  function onPhotos(disciplines: ('PAINTING' | 'MUSIC')[] = ['PAINTING']) {
    saveProfileDraft({
      ...emptyProfile('SELF'),
      disciplines,
      name: 'Марія Степова',
      origin: { id: 'Q36036', text: 'Броди' },
      summary: 'Художниця пише великі полотна про степ і море.',
      works: [{ key: 'w1', type: disciplines[0] === 'MUSIC' ? 'SONG' : 'PAINTING', title: '', year: '', url: '', description: '', upload: null }],
    })
    mount()
    for (let i = 0; i < 4; i++) next()
  }

  it('the portrait uploads as soon as it is picked; × deletes it on the server', async () => {
    const deleted: string[] = []
    server.use(http.delete(`${API_BASE}/uploads/:id`, ({ params }) => (deleted.push(String(params.id)), new HttpResponse(null, { status: 204 }))))
    onPhotos()
    expect(title()).toBe('photos')
    const input = screen.getByLabelText(t('profile.field.portrait.label'))
    await act(async () => fireEvent.change(input, { target: { files: [jpeg('Марія.jpg')] } }))
    const row = await screen.findByTestId('upload-row')
    expect(row.getAttribute('data-status')).toBe('uploading')
    await waitFor(() => expect(screen.getByTestId('upload-row').getAttribute('data-status')).toBe('done'), { timeout: 3000 })
    expect(row.textContent).toContain('Марія.jpg')
    // one portrait: the picker is gone
    expect(screen.queryByLabelText(t('profile.field.portrait.label'))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: t('profile.upload.remove', { name: 'Марія.jpg' }) }))
    await waitFor(() => expect(deleted).toHaveLength(1))
    expect(deleted[0]).toMatch(/^up\d+$/)
    expect(upload.calls.at(-1)).toEqual({ name: 'Марія.jpg', purpose: 'PORTRAIT' })
    expect(screen.queryByTestId('upload-row')).toBeNull()
  })

  it('a failed upload says why and «Повторити» sends it again', async () => {
    upload.fail = 1
    onPhotos()
    await act(async () => fireEvent.change(screen.getByLabelText(t('profile.field.portrait.label')), { target: { files: [jpeg()] } }))
    await waitFor(() => expect(screen.getByTestId('upload-row').getAttribute('data-status')).toBe('error'))
    expect(screen.getByTestId('upload-row').textContent).toContain(t('profile.upload.503'))
    // the step does not go on with a failed file
    next()
    expect(title()).toBe('photos')
    fireEvent.click(screen.getByRole('button', { name: t('profile.upload.retry') }))
    await waitFor(() => expect(screen.getByTestId('upload-row').getAttribute('data-status')).toBe('done'))
    next()
    expect(title()).toBe('works')
  })

  it('a PDF is refused in the browser; a track goes only with a music work and names it from its tags', async () => {
    onPhotos()
    await act(async () => fireEvent.change(screen.getByLabelText(t('profile.field.portrait.label')), { target: { files: [jpeg()] } }))
    await waitFor(() => expect(screen.getByTestId('upload-row').getAttribute('data-status')).toBe('done'), { timeout: 3000 })
    next()
    expect(title()).toBe('works')
    const file = () => screen.getByLabelText(t('profile.work.file'))
    await act(async () => fireEvent.change(file(), { target: { files: [new File(['%PDF-1.4'], 'catalogue.pdf', { type: 'application/pdf' })] } }))
    expect(screen.getByTestId('work-file-problem').textContent).toBe(`catalogue.pdf: ${t('profile.upload.type.workImage')}`)
    // a painting takes no track either
    await act(async () => fireEvent.change(file(), { target: { files: [new File(['ID3'], 'song.mp3', { type: 'audio/mpeg' })] } }))
    expect(screen.getByTestId('work-file-problem').textContent).toContain(t('profile.upload.type.workImage'))
    expect(screen.queryByTestId('upload-row')).toBeNull()
  })

  it('a song takes a track; its title comes from the tags', async () => {
    onPhotos(['MUSIC'])
    await act(async () => fireEvent.change(screen.getByLabelText(t('profile.field.portrait.label')), { target: { files: [jpeg()] } }))
    await waitFor(() => expect(screen.getByTestId('upload-row').getAttribute('data-status')).toBe('done'), { timeout: 3000 })
    next()
    await act(async () => fireEvent.change(screen.getByLabelText(t('profile.work.file')), { target: { files: [new File(['ID3'], 'Колискова.mp3', { type: 'audio/mpeg' })] } }))
    await waitFor(() => expect(screen.getByLabelText(t('profile.work.title'))).toHaveProperty('value', 'Колискова'), { timeout: 3000 })
    const rows = screen.getAllByTestId('upload-row')
    expect(rows[rows.length - 1].getAttribute('data-status')).toBe('done')
  })
})
