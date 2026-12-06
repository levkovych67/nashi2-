import { z } from 'zod'
import { httpHost } from './platforms'
import type { SubmissionProfileRequest } from './uploadFile'
import { allowedWorkTypes, takesAudio, type Discipline } from './workTypes'

/** What the form knows of each upload it names (`UploadAccepted.kind`, `bytes`), by `uploadId`. */
export type UploadFacts = Record<string, { kind: 'IMAGE' | 'AUDIO'; bytes: number }>

/** The request the profile form sends, and, for the rules the server checks on the stored uploads, their facts. */
export type ProfileValues = SubmissionProfileRequest & { files?: UploadFacts }

/** The `submission` block of the public config that the profile form uses (02-contracts 2.11). */
export interface ProfileLimits {
  maxImageMb: number
  summaryMin: number
  summaryMax: number
  maxPhotos: number
  maxWorks: number
  maxAudio: number
  maxAudioMb: number
  maxTotalMb: number
  biographyMax: number
}

export const PROFILE_LIMITS: ProfileLimits = {
  maxImageMb: 10,
  summaryMin: 30,
  summaryMax: 1000,
  maxPhotos: 4,
  maxWorks: 12,
  maxAudio: 5,
  maxAudioMb: 20,
  maxTotalMb: 150,
  biographyMax: 6000,
}

const MAX_URL = 2048
const MAX_PLACE_ID = 32
const MB = 1024 * 1024
export const MIN_BIRTH_YEAR = 1900
export const MIN_WORK_YEAR = 1800
const WIKIPEDIA_HOSTS = ['uk.wikipedia.org', 'en.wikipedia.org']
const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtu.be']
/** The backend `Emails`: one `@`, a local part, a domain with a dot, no spaces. */
const EMAIL = /^[^@\s]{1,64}@[^@\s.]+(\.[^@\s.]+)+$/
const CONSENT_VERSION = /^[A-Za-z0-9._-]{1,32}$/
const DISCIPLINES: readonly Discipline[] = ['MUSIC', 'PAINTING', 'SCULPTURE', 'ARCHITECTURE_DESIGN', 'ACTING', 'DIRECTING', 'LITERATURE', 'DIGITAL_MEDIA']

// Messages are copy keys; the UI translates them. `submit.error.*` are shared with the old form.
export const E = {
  required: 'submit.error.required',
  name: 'submit.error.nameLength',
  placePick: 'submit.error.placePick',
  placeLong: 'submit.error.placeLong',
  birthOnlyPerson: 'submit.error.birthOnlyPerson',
  summaryShort: 'submit.error.summaryShort',
  summaryLong: 'submit.error.summaryLong',
  genreLength: 'submit.error.genreLength',
  genresMax: 'submit.error.genresMax',
  linksCount: 'submit.error.linksCount',
  linkInvalid: 'submit.error.linkInvalid',
  linkLong: 'submit.error.linkLong',
  youtube: 'submit.error.youtube',
  wikipedia: 'submit.error.wikipedia',
  consent: 'submit.error.consent',
  relation: 'profile.error.relation',
  disciplinesCount: 'profile.error.disciplinesCount',
  disciplinesRepeat: 'profile.error.disciplinesRepeat',
  birthYear: 'profile.error.birthYear',
  birthYearOnlyPerson: 'profile.error.birthYearOnlyPerson',
  biographyLong: 'profile.error.biographyLong',
  portrait: 'profile.error.portrait',
  photosMax: 'profile.error.photosMax',
  worksCount: 'profile.error.worksCount',
  workType: 'profile.error.workType',
  workTypeDisciplines: 'profile.error.workTypeDisciplines',
  workTitleLong: 'profile.error.workTitleLong',
  workYear: 'profile.error.workYear',
  workSource: 'profile.error.workSource',
  workDescriptionLong: 'profile.error.workDescriptionLong',
  trackOnlyMusic: 'profile.error.trackOnlyMusic',
  imageOnly: 'profile.error.imageOnly',
  uploadRepeat: 'profile.error.uploadRepeat',
  tracksMax: 'profile.error.tracksMax',
  filesTotal: 'profile.error.filesTotal',
  emailInvalid: 'profile.error.emailInvalid',
  emailLong: 'profile.error.emailLong',
  rights: 'profile.error.rights',
  consentVersion: 'profile.error.consentVersion',
} as const

const blank = (s: string | null | undefined) => s == null || s.trim() === ''

/**
 * The rules of the backend `SubmissionProfileValidator` (02-contracts 2.10, the field table of D-159), with its field
 * keys (`works[3].title`, `photoUploadIds[1]`); every violation is collected. Place existence and the freshness of the
 * uploads are the server's checks. With `files`, the rules on the stored uploads too: a track only for a music work,
 * an image for the portrait and photos, each upload named once, ≤ maxAudio tracks, ≤ maxTotalMb together.
 */
export function createProfileSchema(limits: ProfileLimits, now: () => Date = () => new Date()): z.ZodType<ProfileValues> {
  return z.custom<ProfileValues>().superRefine((v, ctx) => {
    const add = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message })
    const year = now().getUTCFullYear()
    const person = v.kind === 'PERSON'

    if (v.relation !== 'SELF' && v.relation !== 'OTHER') add(['relation'], E.relation)
    if (v.kind !== 'PERSON' && v.kind !== 'BAND') add(['kind'], E.required)

    const disciplines = v.disciplines ?? []
    if (disciplines.length < 1 || disciplines.length > 3 || disciplines.some((d) => !DISCIPLINES.includes(d))) add(['disciplines'], E.disciplinesCount)
    else if (new Set(disciplines).size < disciplines.length) add(['disciplines'], E.disciplinesRepeat)

    if (typeof v.name !== 'string' || blank(v.name)) add(['name'], E.required)
    else if (v.name.length < 2 || v.name.length > 100) add(['name'], E.name)

    if (blank(v.originPlaceId)) add(['originPlaceId'], E.placePick)
    else if (v.originPlaceId.length > MAX_PLACE_ID) add(['originPlaceId'], E.placeLong)
    if (!blank(v.birthPlaceId)) {
      if ((v.birthPlaceId as string).length > MAX_PLACE_ID) add(['birthPlaceId'], E.placeLong)
      else if (v.kind !== undefined && !person) add(['birthPlaceId'], E.birthOnlyPerson)
    }
    if (v.birthYear != null) {
      if (v.kind !== undefined && !person) add(['birthYear'], E.birthYearOnlyPerson)
      else if (!Number.isInteger(v.birthYear) || v.birthYear < MIN_BIRTH_YEAR || v.birthYear > year) add(['birthYear'], E.birthYear)
    }

    if (typeof v.summary !== 'string') add(['summary'], E.required)
    else if (v.summary.length < limits.summaryMin) add(['summary'], E.summaryShort)
    else if (v.summary.length > limits.summaryMax) add(['summary'], E.summaryLong)
    if ((v.biography ?? '').length > limits.biographyMax) add(['biography'], E.biographyLong)

    const genres = v.genres ?? []
    if (genres.length > 5) add(['genres'], E.genresMax)
    genres.forEach((g, i) => {
      if (g.length < 2 || g.length > 40) add(['genres', i], E.genreLength)
    })

    if (blank(v.portraitUploadId)) add(['portraitUploadId'], E.portrait)
    const photos = v.photoUploadIds ?? []
    if (photos.length > limits.maxPhotos) add(['photoUploadIds'], E.photosMax)

    const works = v.works ?? []
    if (works.length < 1 || works.length > limits.maxWorks) add(['works'], E.worksCount)
    const allowed = allowedWorkTypes(disciplines)
    works.forEach((w, i) => {
      const at = (field: string) => ['works', i, field]
      if (!w.type) add(at('type'), E.workType)
      else if (!allowed.includes(w.type)) add(at('type'), E.workTypeDisciplines)
      if (blank(w.title)) add(at('title'), E.required)
      else if (w.title.length > 200) add(at('title'), E.workTitleLong)
      if (w.year != null && (!Number.isInteger(w.year) || w.year < MIN_WORK_YEAR || w.year > year)) add(at('year'), E.workYear)
      if (blank(w.url) && blank(w.uploadId)) add(at('url'), E.workSource)
      else if (!blank(w.url)) {
        if ((w.url as string).length > MAX_URL) add(at('url'), E.linkLong)
        else if (httpHost(w.url as string) === null) add(at('url'), E.linkInvalid)
      }
      if ((w.description ?? '').length > 300) add(at('description'), E.workDescriptionLong)
    })

    const links = v.links ?? []
    if (links.length < 1 || links.length > 10) add(['links'], E.linksCount)
    links.forEach((url, i) => {
      if (url.length > MAX_URL) add(['links', i], E.linkLong)
      else if (httpHost(url) === null) add(['links', i], E.linkInvalid)
    })
    if (!blank(v.youtubeChannelUrl)) {
      const url = (v.youtubeChannelUrl as string).trim()
      if (url.length > MAX_URL) add(['youtubeChannelUrl'], E.linkLong)
      else if (!YOUTUBE_HOSTS.includes(httpHost(url) ?? '')) add(['youtubeChannelUrl'], E.youtube)
    }
    if (!blank(v.wikipediaUrl)) {
      const url = (v.wikipediaUrl as string).trim()
      if (url.length > MAX_URL) add(['wikipediaUrl'], E.linkLong)
      else if (!WIKIPEDIA_HOSTS.includes(httpHost(url) ?? '')) add(['wikipediaUrl'], E.wikipedia)
    }

    if (blank(v.contactEmail)) add(['contactEmail'], E.required)
    else if (v.contactEmail.length > 200) add(['contactEmail'], E.emailLong)
    else if (!EMAIL.test(v.contactEmail.trim())) add(['contactEmail'], E.emailInvalid)
    if (v.consentPublish !== true) add(['consentPublish'], E.consent)
    if (v.rightsConfirmed !== true) add(['rightsConfirmed'], E.rights)
    if (!CONSENT_VERSION.test(v.consentVersion ?? '')) add(['consentVersion'], E.consentVersion)

    if (v.files) uploadRules(v, v.files, limits, add)
  })
}

function uploadRules(v: ProfileValues, files: UploadFacts, limits: ProfileLimits, add: (path: (string | number)[], message: string) => void) {
  const seen = new Set<string>()
  let total = 0
  let tracks = 0
  const check = (id: string | null | undefined, path: (string | number)[], audioAllowed: boolean) => {
    if (blank(id)) return
    const f = files[id as string]
    if (!f) return // not known here: the server says whether it exists
    if (f.kind === 'AUDIO' && !audioAllowed) add(path, path[0] === 'works' ? E.trackOnlyMusic : E.imageOnly)
    else if (seen.has(id as string)) add(path, E.uploadRepeat)
    else {
      seen.add(id as string)
      total += f.bytes
      if (f.kind === 'AUDIO') tracks++
    }
  }
  check(v.portraitUploadId, ['portraitUploadId'], false)
  ;(v.photoUploadIds ?? []).forEach((id, i) => check(id, ['photoUploadIds', i], false))
  ;(v.works ?? []).forEach((w, i) => check(w.uploadId, ['works', i, 'uploadId'], takesAudio(w.type)))
  if (tracks > limits.maxAudio) add(['works'], E.tracksMax)
  if (total > limits.maxTotalMb * MB) add(['works'], E.filesTotal)
}
