import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { API_BASE, ApiProblem } from '../../api/client'
import { server } from '../../api/mocks/node'
import { deleteUpload, submitProfile, uploadFile, type SubmissionProfileRequest } from './uploadFile'

class FakeXhr {
  static last: FakeXhr
  method = ''
  url = ''
  body: FormData | null = null
  status = 0
  responseText = ''
  headers: Record<string, string> = {}
  upload: { onprogress: ((e: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null }
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  onabort: (() => void) | null = null
  aborted = false
  constructor() {
    FakeXhr.last = this
  }
  open(method: string, url: string) {
    this.method = method
    this.url = url
  }
  setRequestHeader() {}
  getResponseHeader(name: string) {
    return this.headers[name.toLowerCase()] ?? null
  }
  send(body: FormData) {
    this.body = body
  }
  abort() {
    this.aborted = true
    this.onabort?.()
  }
  respond(status: number, text: string, headers: Record<string, string> = {}) {
    this.status = status
    this.responseText = text
    this.headers = headers
    this.onload?.()
  }
}

const ACCEPTED = { uploadId: 'Zm9vYmFyYmF6cXV4MTIzNA', kind: 'IMAGE', bytes: 3, width: 1600, height: 1200, durationSec: null, titleHint: null, expiresAt: '2026-12-07T10:00:00Z' }

afterEach(() => vi.unstubAllGlobals())

describe('uploadFile (POST /uploads, 02-contracts 2.15)', () => {
  it('sends one file and its purpose, reports progress and resolves UploadAccepted', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    const seen: number[] = []
    const done = uploadFile(new File(['abc'], 'Степ.jpg', { type: 'image/jpeg' }), 'WORK_IMAGE', { onProgress: (r) => seen.push(r) })
    const xhr = FakeXhr.last
    expect(xhr.method).toBe('POST')
    expect(xhr.url).toMatch(/\/uploads$/)
    expect((xhr.body!.get('file') as File).name).toBe('Степ.jpg')
    expect(xhr.body!.get('purpose')).toBe('WORK_IMAGE')
    xhr.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 })
    xhr.respond(201, JSON.stringify(ACCEPTED))
    await expect(done).resolves.toEqual(ACCEPTED)
    expect(seen).toEqual([0.25])
  })

  it('rejects with the ApiProblem of a 415 (its field error) and of a 429 (Retry-After)', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    const wrong = uploadFile(new File(['%PDF'], 'a.pdf'), 'WORK_IMAGE')
    FakeXhr.last.respond(415, JSON.stringify({ code: 'UNSUPPORTED_MEDIA_TYPE', errors: [{ field: 'file', message: 'Не той вид файла' }] }), {
      'content-type': 'application/problem+json',
    })
    await expect(wrong).rejects.toMatchObject({ status: 415, code: 'UNSUPPORTED_MEDIA_TYPE', errors: [{ field: 'file', message: 'Не той вид файла' }] })
    const many = uploadFile(new File(['a'], 'a.jpg'), 'PHOTO')
    FakeXhr.last.respond(429, '{"code":"RATE_LIMITED"}', { 'content-type': 'application/problem+json', 'retry-after': '120' })
    const e = await many.catch((x) => x)
    expect(e).toBeInstanceOf(ApiProblem)
    expect(e).toMatchObject({ status: 429, retryAfterSec: 120 })
  })

  it('cancels through the AbortSignal; a network failure is status 0', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXhr)
    const ctl = new AbortController()
    const cancelled = uploadFile(new File(['a'], 'a.mp3'), 'WORK_AUDIO', { signal: ctl.signal })
    ctl.abort()
    await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' })
    expect(FakeXhr.last.aborted).toBe(true)
    const offline = uploadFile(new File(['a'], 'a.jpg'), 'PORTRAIT')
    FakeXhr.last.onerror?.()
    await expect(offline).rejects.toMatchObject({ status: 0, code: 'NETWORK' })
  })
})

describe('deleteUpload and submitProfile', () => {
  it('DELETE /uploads/{id}, and a failure is ignored', async () => {
    const seen: string[] = []
    server.use(http.delete(`${API_BASE}/uploads/:id`, ({ params }) => (seen.push(String(params.id)), new HttpResponse(null, { status: 204 }))))
    await deleteUpload('abc')
    expect(seen).toEqual(['abc'])
    server.use(http.delete(`${API_BASE}/uploads/:id`, () => HttpResponse.error()))
    await expect(deleteUpload('abc')).resolves.toBeUndefined()
  })

  it('POST /submissions as JSON; a field error comes back as ApiProblem.errors', async () => {
    let body: unknown = null
    let type: string | null = null
    server.use(
      http.post(`${API_BASE}/submissions`, async ({ request }) => {
        type = request.headers.get('Content-Type')
        body = await request.json()
        return HttpResponse.json({ id: 's1', status: 'PENDING' }, { status: 202 })
      }),
    )
    const request = { relation: 'SELF', name: 'Марія' } as SubmissionProfileRequest
    await expect(submitProfile(request)).resolves.toEqual({ id: 's1', status: 'PENDING' })
    expect(type).toBe('application/json')
    expect(body).toEqual(request)
    server.resetHandlers()
    const e = await submitProfile({ ...request, name: 'Марія [msw:400]' }).catch((x) => x)
    expect(e).toMatchObject({ status: 400, errors: [{ field: 'works[0].title' }] })
  })
})
