import { afterEach, describe, expect, it } from 'vitest'
import {
  emptyProfile, emptyWork, loadProfileDraft, PENDING_UPLOAD, PROFILE_STEPS, patchUpload, profileErrors, profileStepOf, removeUpload,
  saveProfileDraft, started, toProfileRequest, toProfileValues, UPLOAD_TTL_MS, uploading, type ProfileState, type UploadItem,
} from './profileDraft'

const upload = (key: string, patch: Partial<UploadItem> = {}): UploadItem => ({
  key, name: `${key}.jpg`, size: 1000, kind: 'IMAGE', purpose: 'PORTRAIT', status: 'done', progress: 1, uploadId: `id-${key}`,
  expiresAt: '2026-12-07T10:00:00Z', ...patch,
})

function filled(): ProfileState {
  return {
    ...emptyProfile('SELF'),
    disciplines: ['PAINTING'],
    name: '  Марія  ',
    origin: { id: 'Q36036', text: 'Броди' },
    birth: { id: 'Q465104', text: 'Львів' },
    birthYear: '1994',
    summary: 'Художниця пише великі полотна про степ і море.',
    portrait: upload('p'),
    photos: [upload('f', { purpose: 'PHOTO' })],
    works: [{ ...emptyWork('PAINTING'), title: 'Степ', year: '2021', upload: upload('w', { purpose: 'WORK_IMAGE' }) }],
    links: ['https://www.instagram.com/maria', ' '],
    contactEmail: 'maria@example.com',
    consentPublish: true,
    rightsConfirmed: true,
  }
}

afterEach(() => sessionStorage.clear())

describe('profile form state (D-159)', () => {
  it('has eight steps, every request field owned once', () => {
    expect(PROFILE_STEPS.map((s) => s.id)).toEqual(['who', 'disciplines', 'name', 'about', 'photos', 'works', 'links', 'review'])
    const all = PROFILE_STEPS.flatMap((s) => s.fields)
    expect(new Set(all).size).toBe(all.length)
  })

  it('routes a server field to its step: works[3].title → works, photoUploadIds[1] → photos', () => {
    expect(profileStepOf('works[3].title')).toBe(5)
    expect(profileStepOf('works')).toBe(5)
    expect(profileStepOf('photoUploadIds[1]')).toBe(4)
    expect(profileStepOf('links[0]')).toBe(6)
    expect(profileStepOf('consentVersion')).toBe(7)
    expect(profileStepOf('nope')).toBe(-1)
  })

  it('makes the request: trimmed, the upload ids, empty links dropped, consentVersion; no facts in the body', () => {
    const r = toProfileRequest(filled())
    expect(r).toMatchObject({
      relation: 'SELF', name: 'Марія', birthPlaceId: 'Q465104', birthYear: 1994, portraitUploadId: 'id-p', photoUploadIds: ['id-f'],
      works: [{ type: 'PAINTING', title: 'Степ', year: 2021, uploadId: 'id-w', url: null, description: null }],
      links: ['https://www.instagram.com/maria'], consentVersion: '2026-12', faxNumber: '', biography: null,
    })
    expect('files' in r).toBe(false)
    expect(toProfileValues(filled()).files).toEqual({ 'id-p': { kind: 'IMAGE', bytes: 1000 }, 'id-f': { kind: 'IMAGE', bytes: 1000 }, 'id-w': { kind: 'IMAGE', bytes: 1000 } })
  })

  it('a band sends no birth data', () => {
    const r = toProfileRequest({ ...filled(), kind: 'BAND' })
    expect(r.birthPlaceId).toBeNull()
    expect(r.birthYear).toBeNull()
  })

  it('a file on its way stands in as pending (the step may go on) and holds «Надіслати»; a failed one is an error', () => {
    const s = { ...filled(), portrait: upload('p', { status: 'uploading', uploadId: undefined, progress: 0.4 }) }
    expect(toProfileRequest(s).portraitUploadId).toBe(PENDING_UPLOAD)
    expect(uploading(s)).toBe(true)
    expect(profileErrors(s)).toEqual({})
    const failed = { ...filled(), works: [{ ...filled().works[0], upload: upload('w', { status: 'error', uploadId: undefined, error: 'Сервер зайнятий' }) }] }
    expect(profileErrors(failed)).toEqual({ 'works[0].uploadId': 'Сервер зайнятий' })
    expect(uploading(failed)).toBe(false)
  })

  it('patches and removes an upload wherever it is', () => {
    const s = filled()
    expect(patchUpload(s, 'w', (u) => ({ ...u, progress: 0.5 })).works[0].upload?.progress).toBe(0.5)
    expect(patchUpload(s, 'f', (u) => ({ ...u, name: 'x' })).photos[0].name).toBe('x')
    const gone = removeUpload(removeUpload(s, 'p'), 'w')
    expect(gone.portrait).toBeNull()
    expect(gone.works[0].upload).toBeNull()
    expect(gone.photos).toHaveLength(1)
  })

  it('knows when the person has started', () => {
    expect(started(emptyProfile('SELF'))).toBe(false)
    expect(started({ ...emptyProfile('SELF'), name: 'М' })).toBe(true)
  })
})

describe('profile draft (sessionStorage, 24 h)', () => {
  const NOW = Date.parse('2026-12-06T12:00:00Z')

  it('keeps the texts and the finished uploads (id, name, size, kind), not the consents, the trap or a file on its way', () => {
    const s: ProfileState = { ...filled(), faxNumber: 'bot', photos: [upload('f', { purpose: 'PHOTO' }), upload('g', { status: 'uploading', uploadId: undefined })] }
    saveProfileDraft(s, NOW)
    const back = loadProfileDraft(NOW + 1000)!
    expect(back.name).toBe('  Марія  ')
    expect(back.portrait).toMatchObject({ uploadId: 'id-p', name: 'p.jpg', size: 1000, kind: 'IMAGE', status: 'done' })
    expect(back.photos.map((p) => p.key)).toEqual(['f'])
    expect(back.works[0].upload?.uploadId).toBe('id-w')
    expect(back.consentPublish).toBe(false)
    expect(back.rightsConfirmed).toBe(false)
    expect(back.faxNumber).toBe('')
  })

  it('forgets uploads after 24 h or past their expiresAt, and keeps the texts', () => {
    saveProfileDraft(filled(), NOW)
    const late = loadProfileDraft(NOW + UPLOAD_TTL_MS + 1)!
    expect(late.portrait).toBeNull()
    expect(late.works[0].upload).toBeNull()
    expect(late.summary).toContain('Художниця')
    saveProfileDraft({ ...filled(), portrait: upload('p', { expiresAt: '2026-12-06T12:30:00Z' }) }, NOW)
    expect(loadProfileDraft(NOW + 60 * 60 * 1000)!.portrait).toBeNull()
  })

  it('no draft, or a broken one: null', () => {
    expect(loadProfileDraft()).toBeNull()
    sessionStorage.setItem('nashi-profile-draft', '{')
    expect(loadProfileDraft()).toBeNull()
  })
})
