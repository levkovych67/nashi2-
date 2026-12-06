import type { z } from 'zod'
import type { PlaceChoice } from './draft'
import { createProfileSchema, PROFILE_LIMITS, type ProfileValues, type UploadFacts } from './profileSchema'
import { fieldErrors } from './schema'
import type { UploadPurpose } from './uploadFile'
import type { Discipline, WorkType } from './workTypes'

export type Relation = 'SELF' | 'OTHER'

/** The version of the consent texts the form shows (`consentVersion`, D-168); bump it when they change. */
export const CONSENT_VERSION = '2026-12'

/**
 * One file of the form (D-160): picked, then uploading at once (`progress` 0..1), then `done` with its `uploadId`, or
 * `error` with a message (a copy key or the server's text). The File itself lives only in memory (for the thumbnail and
 * «Повторити»); after a reload a done upload comes back from the draft by name, without it.
 */
export interface UploadItem {
  /** Local id of the row. */
  key: string
  name: string
  /** Bytes as sent (the server's `UploadAccepted.bytes` once done). */
  size: number
  kind: 'IMAGE' | 'AUDIO'
  purpose: UploadPurpose
  status: 'uploading' | 'done' | 'error'
  progress: number
  uploadId?: string
  expiresAt?: string
  error?: string
  /** A track's title from its tags (`UploadAccepted.titleHint`). */
  titleHint?: string | null
}

export interface WorkRow {
  key: string
  type: WorkType | ''
  title: string
  year: string
  url: string
  description: string
  upload: UploadItem | null
}

/** Everything the profile form holds (D-159). */
export interface ProfileState {
  relation: Relation | null
  kind: 'PERSON' | 'BAND'
  disciplines: Discipline[]
  name: string
  origin: PlaceChoice
  birth: PlaceChoice
  birthYear: string
  summary: string
  biography: string
  genres: string[]
  genreInput: string
  portrait: UploadItem | null
  photos: UploadItem[]
  works: WorkRow[]
  links: string[]
  youtubeChannelUrl: string
  wikipediaUrl: string
  contactEmail: string
  consentPublish: boolean
  rightsConfirmed: boolean
  faxNumber: string
}

let seq = 0
/** A local id for a row (a work, a file). */
export const newKey = (prefix: string) => `${prefix}${Date.now().toString(36)}${(++seq).toString(36)}`

export const emptyWork = (type: WorkType | '' = ''): WorkRow => ({ key: newKey('w'), type, title: '', year: '', url: '', description: '', upload: null })

export const emptyProfile = (relation: Relation | null = null): ProfileState => ({
  relation,
  kind: 'PERSON',
  disciplines: [],
  name: '',
  origin: { id: '', text: '' },
  birth: { id: '', text: '' },
  birthYear: '',
  summary: '',
  biography: '',
  genres: [],
  genreInput: '',
  portrait: null,
  photos: [],
  works: [emptyWork()],
  links: [''],
  youtubeChannelUrl: '',
  wikipediaUrl: '',
  contactEmail: '',
  consentPublish: false,
  rightsConfirmed: false,
  faxNumber: '',
})

/** The eight steps (D-159) and the request fields each one owns. */
export const PROFILE_STEPS = [
  { id: 'who', fields: ['relation', 'kind'] },
  { id: 'disciplines', fields: ['disciplines'] },
  { id: 'name', fields: ['name', 'originPlaceId', 'birthPlaceId', 'birthYear'] },
  { id: 'about', fields: ['summary', 'biography', 'genres'] },
  { id: 'photos', fields: ['portraitUploadId', 'photoUploadIds'] },
  { id: 'works', fields: ['works'] },
  { id: 'links', fields: ['links', 'youtubeChannelUrl', 'wikipediaUrl'] },
  { id: 'review', fields: ['contactEmail', 'consentPublish', 'rightsConfirmed', 'consentVersion'] },
] as const

/** The top field of a key: `works[3].title` → `works`, `links[0]` → `links`. */
export const rootField = (key: string) => key.replace(/[[.].*$/, '')

/** The step that owns the field; -1 for an unknown one. */
export const profileStepOf = (key: string) => PROFILE_STEPS.findIndex((s) => (s.fields as readonly string[]).includes(rootField(key)))

/** Every upload of the form, the portrait first. */
export const uploadsOf = (s: ProfileState): UploadItem[] =>
  [s.portrait, ...s.photos, ...s.works.map((w) => w.upload)].filter((u): u is UploadItem => u !== null)

/** The id to name in the request: the upload's own once done, a stand-in while it is still on its way. */
export const PENDING_UPLOAD = 'pending'
const idOf = (u: UploadItem | null) => (u?.status === 'done' ? (u.uploadId ?? '') : u?.status === 'uploading' ? PENDING_UPLOAD : '')

export function allGenres(s: Pick<ProfileState, 'genres' | 'genreInput'>): string[] {
  const pending = s.genreInput.trim()
  return [...new Set([...s.genres, ...(pending ? [pending] : [])])]
}

const year = (s: string) => (s.trim() === '' ? null : /^\d+$/.test(s.trim()) ? Number(s.trim()) : NaN)

/** The request the form sends (trimmed, optional fields as null, no birth data for a band), with the uploads' facts. */
export function toProfileValues(s: ProfileState): ProfileValues {
  const optional = (v: string) => v.trim() || null
  const person = s.kind === 'PERSON'
  const files: UploadFacts = {}
  for (const u of uploadsOf(s)) if (u.status === 'done' && u.uploadId) files[u.uploadId] = { kind: u.kind, bytes: u.size }
  return {
    relation: s.relation as Relation,
    kind: s.kind,
    disciplines: s.disciplines,
    name: s.name.trim(),
    originPlaceId: s.origin.id,
    birthPlaceId: person && s.birth.id ? s.birth.id : null,
    birthYear: person ? year(s.birthYear) : null,
    summary: s.summary.trim(),
    biography: optional(s.biography),
    genres: allGenres(s),
    portraitUploadId: idOf(s.portrait),
    photoUploadIds: s.photos.map(idOf).filter(Boolean),
    works: s.works.map((w) => ({
      type: w.type as WorkType,
      title: w.title.trim(),
      year: year(w.year),
      uploadId: idOf(w.upload) || null,
      url: optional(w.url),
      description: optional(w.description),
    })),
    links: s.links.map((l) => l.trim()).filter(Boolean),
    youtubeChannelUrl: optional(s.youtubeChannelUrl),
    wikipediaUrl: optional(s.wikipediaUrl),
    contactEmail: s.contactEmail.trim(),
    consentPublish: s.consentPublish as true,
    rightsConfirmed: s.rightsConfirmed as true,
    consentVersion: CONSENT_VERSION,
    faxNumber: s.faxNumber,
    files,
  }
}

/** The request body: the values without the client-only facts. */
export function toProfileRequest(s: ProfileState): Omit<ProfileValues, 'files'> {
  const { files: _files, ...request } = toProfileValues(s)
  return request
}

/**
 * Violations of the whole form, keyed by field (`works[3].title`); values are copy keys or the server's words. Besides
 * the schema: a typed but unpicked place, a year that is not a number, and a failed upload (it must be retried or
 * removed).
 */
export function profileErrors(s: ProfileState, schema: z.ZodType<ProfileValues> = createProfileSchema(PROFILE_LIMITS)): Record<string, string> {
  const errors = fieldErrors(schema, toProfileValues(s))
  if (s.kind === 'PERSON' && s.birth.text.trim() && !s.birth.id) errors.birthPlaceId ??= 'submit.error.placePick'
  if (s.portrait?.status === 'error') errors.portraitUploadId = s.portrait.error ?? 'profile.upload.failed'
  s.photos.forEach((p, i) => {
    if (p.status === 'error') errors[`photoUploadIds[${i}]`] = p.error ?? 'profile.upload.failed'
  })
  s.works.forEach((w, i) => {
    if (w.upload?.status === 'error') {
      errors[`works[${i}].uploadId`] = w.upload.error ?? 'profile.upload.failed'
      // the file is there, only not uploaded: its message says what to do, not «Додайте файл або посилання»
      if (errors[`works[${i}].url`] === 'profile.error.workSource') delete errors[`works[${i}].url`]
    }
  })
  return errors
}

export function profileStepErrors(errors: Record<string, string>, index: number): Record<string, string> {
  return Object.fromEntries(Object.entries(errors).filter(([field]) => profileStepOf(field) === index))
}

/** True while a file is still on its way: «Надіслати» waits (D-159). */
export const uploading = (s: ProfileState) => uploadsOf(s).some((u) => u.status === 'uploading')

// ---- the draft (sessionStorage, D-122, D-159) ----

const KEY = 'nashi-profile-draft'
/** How long an upload may wait for its submission (D-163); the draft forgets older ones. */
export const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000

interface Draft {
  savedAt: number
  state: Omit<ProfileState, 'consentPublish' | 'rightsConfirmed' | 'faxNumber'>
}

/** A done upload as the draft keeps it (id, name, size, kind); one on its way or failed is not kept. */
const keep = (u: UploadItem | null): UploadItem | null =>
  u && u.status === 'done' ? { key: u.key, name: u.name, size: u.size, kind: u.kind, purpose: u.purpose, status: 'done', progress: 1, uploadId: u.uploadId, expiresAt: u.expiresAt } : null

export function saveProfileDraft(s: ProfileState, now = Date.now()): void {
  const { consentPublish: _c, rightsConfirmed: _r, faxNumber: _f, ...rest } = s
  const draft: Draft = {
    savedAt: now,
    state: { ...rest, portrait: keep(s.portrait), photos: s.photos.map(keep).filter((u): u is UploadItem => u !== null), works: s.works.map((w) => ({ ...w, upload: keep(w.upload) })) },
  }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft))
  } catch {
    // storage blocked or full: the form keeps working, only the reload safety net is gone
  }
}

/** The draft with its uploads still usable (younger than 24 h and before their `expiresAt`); null when there is none. */
export function loadProfileDraft(now = Date.now()): ProfileState | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const d = JSON.parse(raw) as Draft
    const fresh = (u: UploadItem | null) =>
      u && u.uploadId && now - d.savedAt < UPLOAD_TTL_MS && (!u.expiresAt || Date.parse(u.expiresAt) > now) ? u : null
    const s = d.state
    return {
      ...emptyProfile(),
      ...s,
      portrait: fresh(s.portrait),
      photos: (s.photos ?? []).map(fresh).filter((u): u is UploadItem => u !== null),
      works: (s.works?.length ? s.works : [emptyWork()]).map((w) => ({ ...w, upload: fresh(w.upload) })),
    }
  } catch {
    return null
  }
}

export function clearProfileDraft(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // nothing to clear
  }
}

/** True when the person has started: anything typed or added beyond the choice of who suggests. */
export function started(s: ProfileState): boolean {
  const e = emptyProfile(s.relation)
  return (
    s.disciplines.length > 0 || s.name.trim() !== '' || s.origin.text !== '' || s.summary.trim() !== '' || s.biography.trim() !== '' ||
    s.genres.length > 0 || s.portrait !== null || s.photos.length > 0 || s.links.some((l) => l.trim()) || s.contactEmail.trim() !== '' ||
    s.works.some((w) => w.title.trim() || w.url.trim() || w.upload) || s.kind !== e.kind
  )
}

/** The state with the upload `key` changed by `fn` (wherever it is: the portrait, a photo, a work's file). */
export function patchUpload(s: ProfileState, key: string, fn: (u: UploadItem) => UploadItem): ProfileState {
  const one = (u: UploadItem | null) => (u && u.key === key ? fn(u) : u)
  return {
    ...s,
    portrait: one(s.portrait),
    photos: s.photos.map((u) => one(u)!),
    works: s.works.map((w) => (w.upload?.key === key ? { ...w, upload: one(w.upload) } : w)),
  }
}

/** The state without the upload `key`. */
export function removeUpload(s: ProfileState, key: string): ProfileState {
  return {
    ...s,
    portrait: s.portrait?.key === key ? null : s.portrait,
    photos: s.photos.filter((u) => u.key !== key),
    works: s.works.map((w) => (w.upload?.key === key ? { ...w, upload: null } : w)),
  }
}
