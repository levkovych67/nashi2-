import { afterEach, describe, expect, it, vi } from 'vitest'
import { API_BASE } from '../client'
import { parseMultipart } from './multipart'

const absolute = (path: string) => new URL(`${API_BASE}${path}`, globalThis.location.origin).href

/** A multipart body by hand: jsdom's FormData is not one Node's fetch can send. */
function upload(filename: string, bytes: number, purpose: string) {
  const boundary = 'nashi-test-boundary'
  const body = [
    `--${boundary}`,
    `Content-Disposition: form-data; name="file"; filename="${filename}"`,
    'Content-Type: application/octet-stream',
    '',
    'x'.repeat(bytes),
    `--${boundary}`,
    'Content-Disposition: form-data; name="purpose"',
    '',
    purpose,
    `--${boundary}--`,
    '',
  ].join('\r\n')
  return fetch(absolute('/uploads'), {
    method: 'POST',
    headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
    body,
  })
}

afterEach(() => vi.restoreAllMocks())

describe('parseMultipart', () => {
  it('gives the fields and each file with its name and byte size', () => {
    const enc = new TextEncoder()
    const head = enc.encode(
      '--b1\r\nContent-Disposition: form-data; name="file"; filename="Фото.jpg"\r\nContent-Type: image/jpeg\r\n\r\n',
    )
    const bytes = new Uint8Array([0xff, 0xd8, 0x0d, 0x0a, 0x2d, 0x2d, 0x00])
    const tail = enc.encode('\r\n--b1\r\nContent-Disposition: form-data; name="purpose"\r\n\r\nPORTRAIT\r\n--b1--\r\n')
    const body = new Uint8Array([...head, ...bytes, ...tail])
    expect(parseMultipart(body, 'multipart/form-data; boundary=b1')).toEqual([
      { name: 'file', filename: 'Фото.jpg', value: '', size: 7 },
      { name: 'purpose', filename: null, value: 'PORTRAIT', size: 8 },
    ])
    expect(parseMultipart(body, 'application/json')).toEqual([])
  })
})

describe('mock API of the profile form (02-contracts 2.10, 2.15)', () => {
  it('takes one file and answers 201 UploadAccepted of its kind', async () => {
    const res = await upload('Kolyskova.mp3', 3, 'WORK_AUDIO')
    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body).toMatchObject({ kind: 'AUDIO', bytes: 3, width: null, durationSec: 195, titleHint: 'Kolyskova' })
    expect(body.uploadId).toMatch(/^[A-Za-z0-9_-]{22}$/)
  })

  it('reads the upload without Request.formData() where that throws (undici under jsdom on a newer Node)', async () => {
    const formData = vi.spyOn(Request.prototype, 'formData').mockRejectedValue(new TypeError('not a File'))
    const res = await upload('Колискова.mp3', 5, 'WORK_AUDIO')
    expect(res.status).toBe(201)
    expect(await res.json()).toMatchObject({ kind: 'AUDIO', bytes: 5, titleHint: 'Колискова' })
    expect((await upload('doc[msw:415].pdf', 1, 'WORK_IMAGE')).status).toBe(415)
    formData.mockRestore()
  })

  it('refuses a file marked [msw:415] and deletes with 204', async () => {
    expect((await upload('doc[msw:415].pdf', 1, 'WORK_IMAGE')).status).toBe(415)
    expect((await fetch(absolute('/uploads/abc'), { method: 'DELETE' })).status).toBe(204)
  })

  it('accepts the JSON submission and maps [msw:400] to a work field', async () => {
    const send = (name: string) =>
      fetch(absolute('/submissions'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
    expect((await send('Марія')).status).toBe(202)
    const failed = await send('Марія [msw:400]')
    expect(failed.status).toBe(400)
    expect((await failed.json()).errors[0].field).toBe('works[0].title')
  })
})
