import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { ApiProblem } from '../../../api/client'
import { usePublicConfig } from '../../../api/queries'
import {
  allGenres, clearProfileDraft, PROFILE_STEPS, profileErrors, profileStepErrors, profileStepOf, rootField, saveProfileDraft,
  toProfileRequest, uploading, type ProfileState, type Relation, type UploadItem,
} from '../../../core/submission/profileDraft'
import { createProfileSchema, PROFILE_LIMITS, type ProfileLimits } from '../../../core/submission/profileSchema'
import { problemMessageKey, problemToFieldErrors } from '../../../core/submission/problemErrors'
import { submitProfile } from '../../../core/submission/uploadFile'
import { allowedWorkTypes } from '../../../core/submission/workTypes'
import { describe, Field, FieldError } from '../Field'
import { LinksField } from '../LinksField'
import { PlaceAutocomplete } from '../PlaceAutocomplete'
import { StepIndicator } from '../StepIndicator'
import { SuggestSuccess } from '../SuggestSuccess'
import type { UnsavedSuggestion } from '../SuggestForm'
import { useProfileCopy } from './copy'
import { DisciplinesField } from './DisciplinesField'
import { PhotoUploadField } from './PhotoUploadField'
import { useUploads } from './useUploads'
import { WorksField } from './WorksField'
import './profile.css'

const LAST = PROFILE_STEPS.length - 1
const MAX_GENRES = 5

/** A field key inside a quoted attribute selector (`works[3].title` needs nothing more). */
const quoted = (key: string) => key.replace(/["\\]/g, '\\$&')

const LIMIT_KEYS = Object.keys(PROFILE_LIMITS) as (keyof ProfileLimits)[]

interface Props {
  initial: ProfileState
  onUnsavedChange?(unsaved: UnsavedSuggestion): void
  /** «Запропонувати ще одного» after a sent profile. */
  onAnother(): void
}

/**
 * The profile form (D-158, D-159; submission.form = WIZARD with profileFlow): eight steps — who, the kinds of art, name
 * and place, about, portrait and photos, works, links, review and consent. Each step checks its own fields before
 * «Далі». Files upload as soon as they are picked (D-160); «Надіслати» waits for them, then sends the JSON
 * submission. A server error on a field (`works[3].title`) takes the person to its step and row. The draft (texts and
 * the uploads already made) lives in sessionStorage for 24 h.
 */
export function ProfileForm({ initial, onUnsavedChange, onAnother }: Props) {
  const t = useProfileCopy()
  const config = usePublicConfig().data?.submission
  const limits = useMemo<ProfileLimits>(() => {
    const out = { ...PROFILE_LIMITS }
    for (const k of LIMIT_KEYS) if (typeof config?.[k] === 'number') out[k] = config[k]
    return out
  }, [config])
  const schema = useMemo(() => createProfileSchema(limits), [limits])

  const [state, setState] = useState<ProfileState>(initial)
  const [step, setStep] = useState(0)
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set())
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({})
  const [banner, setBanner] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState(false)
  const [focusRequest, setFocusRequest] = useState<{ key: string; n: number } | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const successRef = useRef<HTMLHeadingElement>(null)
  const inFlight = useRef(false)
  const uploads = useUploads(setState, state, limits, t)

  const relation = state.relation as Relation
  const errors = useMemo(() => profileErrors(state, schema), [state, schema])
  const busy = uploading(state)
  const failed = banner !== null && Object.keys(serverErrors).length === 0

  useEffect(() => {
    if (!done) saveProfileDraft(state)
  }, [state, done])

  // the window around the form asks before closing only while something is on its way: the rest is in the draft
  const unsaved: UnsavedSuggestion = done ? null : sending ? 'sending' : busy ? 'uploading' : null
  useEffect(() => {
    onUnsavedChange?.(unsaved)
  }, [unsaved, onUnsavedChange])

  useEffect(() => {
    if (!focusRequest) return
    const root = formRef.current
    const { key } = focusRequest
    const el =
      key === 'heading'
        ? headingRef.current
        : key === 'success'
          ? successRef.current
          : (root?.querySelector<HTMLElement>(`[data-field="${quoted(key)}"]`) ??
            root?.querySelector<HTMLElement>(`[data-field^="${quoted(rootField(key))}"]`))
    el?.focus()
  }, [focusRequest, step, done])

  const focus = (key: string) => setFocusRequest((r) => ({ key, n: (r?.n ?? 0) + 1 }))
  const goTo = (next: number, key = 'heading') => {
    setStep(next)
    focus(key)
  }

  /** What the person sees: the server's message, else the schema's once the field (or its step) has been touched. */
  const visible = useMemo(() => {
    const out: Record<string, string> = {}
    for (const [key, message] of Object.entries(errors)) if (touched.has(key) || touched.has(rootField(key))) out[key] = t(message)
    for (const [key, message] of Object.entries(serverErrors)) out[key] = t(message)
    return out
  }, [errors, touched, serverErrors, t])
  const err = (field: string) => visible[field]
  const rows = (base: string) => {
    const out: Record<number, string> = {}
    for (const [key, message] of Object.entries(visible)) {
      const m = key.match(/^(\w+)\[(\d+)\]$/)
      if (m && m[1] === base) out[Number(m[2])] = message
    }
    return out
  }

  const mark = (fields: readonly string[]) => setTouched((prev) => new Set([...prev, ...fields]))
  const update = (patch: Partial<ProfileState> | ((s: ProfileState) => ProfileState)) => {
    setState((s) => (typeof patch === 'function' ? patch(s) : { ...s, ...patch }))
    setServerErrors({})
    setBanner(null)
  }
  const first = (keys: string[]) => [...keys].sort((a, b) => profileStepOf(a) - profileStepOf(b))[0]

  function next() {
    const bad = Object.keys(profileStepErrors(errors, step))
    mark(PROFILE_STEPS[step].fields)
    if (bad.length) return focus(first(bad))
    if (PROFILE_STEPS[step].id === 'about' && state.genreInput.trim()) setState((s) => ({ ...s, genres: allGenres(s), genreInput: '' }))
    goTo(step + 1)
  }

  async function send() {
    if (inFlight.current) return
    if (busy) return setBanner('profile.upload.wait')
    mark(PROFILE_STEPS.flatMap((s) => s.fields))
    const bad = Object.keys(errors)
    if (bad.length) {
      const key = first(bad)
      return goTo(Math.max(0, profileStepOf(key)), key)
    }
    inFlight.current = true
    setSending(true)
    setBanner(null)
    setServerErrors({})
    try {
      await submitProfile(toProfileRequest(state))
      clearProfileDraft()
      uploads.forget()
      setDone(true)
      focus('success')
    } catch (e) {
      const problem = e instanceof ApiProblem ? e : new ApiProblem({ status: 0, code: 'NETWORK' })
      const fields = problemToFieldErrors(problem)
      const keys = Object.keys(fields)
      setServerErrors(fields)
      if (keys.length) {
        setBanner('submit.error.checkFields')
        const key = first(keys)
        const target = profileStepOf(key)
        goTo(target < 0 ? LAST : target, key)
      } else {
        setBanner(problemMessageKey(problem))
      }
    } finally {
      inFlight.current = false
      setSending(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (sending) return
    if (step < LAST) next()
    else void send()
  }

  if (done) return <SuggestSuccess ref={successRef} name={state.name.trim()} text={t('profile.successText', { name: state.name.trim() })} onAnother={onAnother} />

  const stepId = PROFILE_STEPS[step].id
  const f = (name: string) => `profile-${name}`
  const values = toProfileRequest(state)
  const submitLabel = sending ? t('submit.sending') : step < LAST ? t('submit.next') : failed ? t('submit.retry') : t('submit.send')
  const blocked = sending || (step === LAST && busy)
  const radio = (name: string, field: string, options: readonly string[], value: string, onPick: (v: string) => void, label: (v: string) => string) => (
    <fieldset className="n-suggest__kind" aria-describedby={err(field) ? `${f(name)}-error` : undefined}>
      <legend>{t(`profile.field.${field}.label`)}</legend>
      {options.map((o, i) => (
        <label key={o} data-selected={value === o}>
          <input type="radio" name={f(name)} className="n-choice" data-field={i === 0 ? field : undefined} value={o} checked={value === o} onChange={() => onPick(o)} />
          {label(o)}
        </label>
      ))}
      <FieldError id={f(name)} error={err(field)} />
    </fieldset>
  )

  return (
    <>
    <p className="n-suggest__intro" data-testid="suggest-intro">
      {t(`profile.intro.${relation}`)}
    </p>
    <form
      ref={formRef}
      className="n-suggest__form n-profile"
      noValidate
      data-testid="suggest-form"
      data-relation={relation}
      onSubmit={onSubmit}
      onBlur={(e) => {
        const field = (e.target as HTMLElement).dataset?.field
        if (field) mark([field])
      }}
    >
      <StepIndicator step={step} total={PROFILE_STEPS.length} />
      <fieldset className="n-suggest__step" disabled={sending}>
        <h2 ref={headingRef} tabIndex={-1} data-testid="step-title" data-step={stepId}>
          {t(`profile.step.${stepId}`)}
        </h2>

        {stepId === 'who' && (
          <>
            {radio('relation', 'relation', ['SELF', 'OTHER'], state.relation ?? '', (v) => update({ relation: v as Relation }), (v) => t(`profile.relation.${v}`))}
            {radio('kind', 'kind', ['PERSON', 'BAND'], state.kind, (v) => update({ kind: v as ProfileState['kind'] }), (v) => t(`profile.kind.${v}`))}
          </>
        )}

        {stepId === 'disciplines' && (
          <DisciplinesField
            id={f('disciplines')}
            value={state.disciplines}
            t={t}
            error={err('disciplines')}
            onChange={(disciplines) =>
              update((s) => {
                const first = allowedWorkTypes(disciplines)[0]
                // a work without a type yet takes the main discipline's first one
                return { ...s, disciplines, works: s.works.map((w) => (w.type === '' && first !== 'OTHER' ? { ...w, type: first } : w)) }
              })
            }
          />
        )}

        {stepId === 'name' && (
          <>
            <Field id={f('name')} label={t(`profile.field.name.label.${relation}`)} hint={t('profile.field.name.hint')} error={err('name')}>
              <input
                {...describe(f('name'), true, err('name'))}
                className="n-field"
                data-field="name"
                autoComplete="off"
                maxLength={100}
                value={state.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            </Field>
            <PlaceAutocomplete
              id={f('origin')}
              field="originPlaceId"
              label={t('profile.field.originPlaceId.label')}
              hint={t('profile.field.originPlaceId.hint')}
              value={state.origin}
              onChange={(origin) => update({ origin })}
              error={err('originPlaceId')}
            />
            {state.kind === 'PERSON' && (
              <>
                <PlaceAutocomplete
                  id={f('birth')}
                  field="birthPlaceId"
                  label={t('profile.field.birthPlaceId.label')}
                  hint={t('submit.field.birthPlaceId.hint')}
                  value={state.birth}
                  onChange={(birth) => update({ birth })}
                  error={err('birthPlaceId')}
                />
                <Field id={f('birthYear')} label={t('profile.field.birthYear.label')} hint={t('profile.field.birthYear.hint')} error={err('birthYear')}>
                  <input
                    {...describe(f('birthYear'), true, err('birthYear'))}
                    className="n-field n-profile__year"
                    data-field="birthYear"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={4}
                    value={state.birthYear}
                    onChange={(e) => update({ birthYear: e.target.value.replace(/\D/g, '') })}
                  />
                </Field>
              </>
            )}
          </>
        )}

        {stepId === 'about' && (
          <>
            <Field
              id={f('summary')}
              label={t('profile.field.summary.label')}
              hint={`${t(`profile.field.summary.hint.${relation}`, { min: limits.summaryMin, max: limits.summaryMax })} ${t('submit.summary.count', { count: state.summary.length, max: limits.summaryMax })}`}
              error={err('summary')}
            >
              <textarea
                {...describe(f('summary'), true, err('summary'))}
                className="n-field"
                data-field="summary"
                rows={4}
                value={state.summary}
                onChange={(e) => update({ summary: e.target.value })}
              />
            </Field>
            <Field
              id={f('biography')}
              label={t('profile.field.biography.label')}
              hint={`${t('profile.field.biography.hint', { max: limits.biographyMax })} ${t('submit.summary.count', { count: state.biography.length, max: limits.biographyMax })}`}
              error={err('biography')}
            >
              <textarea
                {...describe(f('biography'), true, err('biography'))}
                className="n-field"
                data-field="biography"
                rows={8}
                value={state.biography}
                onChange={(e) => update({ biography: e.target.value })}
              />
            </Field>
            <Field
              id={f('genre')}
              label={t('profile.field.genres.label')}
              hint={t('profile.field.genres.hint')}
              error={err('genres') ?? Object.entries(visible).find(([k]) => rootField(k) === 'genres')?.[1]}
            >
              {state.genres.length > 0 && (
                <ul className="n-suggest__chips">
                  {state.genres.map((g) => (
                    <li key={g}>
                      {g}
                      <button type="button" aria-label={t('submit.genre.remove', { name: g })} onClick={() => update({ genres: state.genres.filter((x) => x !== g) })}>
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="n-suggest__inline">
                <input
                  {...describe(f('genre'), true)}
                  className="n-field"
                  data-field="genres"
                  autoComplete="off"
                  maxLength={40}
                  disabled={state.genres.length >= MAX_GENRES}
                  value={state.genreInput}
                  onChange={(e) => update({ genreInput: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault()
                      mark(['genres'])
                      if (state.genreInput.trim().length >= 2) update({ genres: allGenres(state), genreInput: '' })
                    }
                  }}
                />
                <button
                  type="button"
                  className="n-button"
                  disabled={state.genres.length >= MAX_GENRES || state.genreInput.trim().length < 2}
                  onClick={() => update({ genres: allGenres(state), genreInput: '' })}
                >
                  {t('submit.genre.add')}
                </button>
              </div>
            </Field>
          </>
        )}

        {stepId === 'photos' && (
          <>
            <PhotoUploadField
              id={f('portrait')}
              field="portraitUploadId"
              label={t('profile.field.portrait.label')}
              hint={t(`profile.field.portrait.hint.${relation}`, { mb: limits.maxImageMb })}
              items={state.portrait ? [state.portrait] : []}
              max={1}
              uploads={uploads}
              t={t}
              onAdd={(portrait: UploadItem) => update({ portrait })}
              error={err('portraitUploadId')}
            />
            <PhotoUploadField
              id={f('photos')}
              field="photoUploadIds"
              label={t('profile.field.photos.label')}
              hint={t('profile.field.photos.hint', { max: limits.maxPhotos })}
              items={state.photos}
              max={limits.maxPhotos}
              uploads={uploads}
              t={t}
              onAdd={(photo: UploadItem) => update((s) => ({ ...s, photos: [...s.photos, photo] }))}
              error={err('photoUploadIds')}
              rowErrors={rows('photoUploadIds')}
            />
          </>
        )}

        {stepId === 'works' && (
          <WorksField
            id={f('works')}
            works={state.works}
            disciplines={state.disciplines}
            max={limits.maxWorks}
            maxAudio={limits.maxAudio}
            maxAudioMb={limits.maxAudioMb}
            uploads={uploads}
            t={t}
            onChange={(fn) => update((s) => ({ ...s, works: fn(s.works) }))}
            errors={visible}
          />
        )}

        {stepId === 'links' && (
          <>
            <LinksField
              id={f('link')}
              label={t('profile.field.links.label')}
              hint={t('profile.field.links.hint')}
              links={state.links}
              onChange={(links) => update({ links })}
              error={err('links')}
              rowErrors={rows('links')}
            />
            <Field id={f('youtube')} label={t('submit.field.youtubeChannelUrl.label')} hint={t('submit.field.youtubeChannelUrl.hint')} error={err('youtubeChannelUrl')}>
              <input
                {...describe(f('youtube'), true, err('youtubeChannelUrl'))}
                className="n-field"
                data-field="youtubeChannelUrl"
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://"
                value={state.youtubeChannelUrl}
                onChange={(e) => update({ youtubeChannelUrl: e.target.value })}
              />
            </Field>
            <Field id={f('wikipedia')} label={t('submit.field.wikipediaUrl.label')} hint={t('submit.field.wikipediaUrl.hint')} error={err('wikipediaUrl')}>
              <input
                {...describe(f('wikipedia'), true, err('wikipediaUrl'))}
                className="n-field"
                data-field="wikipediaUrl"
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://"
                value={state.wikipediaUrl}
                onChange={(e) => update({ wikipediaUrl: e.target.value })}
              />
            </Field>
          </>
        )}

        {stepId === 'review' && (
          <>
            <dl className="n-suggest__review" data-testid="review">
              <dt>{t('profile.review.relation')}</dt>
              <dd>{t(`profile.relation.${relation}`)}</dd>
              <dt>{t('profile.review.artist')}</dt>
              <dd>
                {values.name} · {t(`profile.kind.${state.kind}`)}
              </dd>
              <dt>{t('profile.review.disciplines')}</dt>
              <dd>{state.disciplines.map((d) => t(`discipline.${d}`)).join(', ')}</dd>
              <dt>{t('profile.review.origin')}</dt>
              <dd>{state.origin.text}</dd>
              {state.kind === 'PERSON' && (values.birthPlaceId || values.birthYear) && (
                <>
                  <dt>{t('profile.review.birth')}</dt>
                  <dd>{[values.birthPlaceId && state.birth.text, values.birthYear].filter(Boolean).join(', ')}</dd>
                </>
              )}
              <dt>{t('profile.review.summary')}</dt>
              <dd>{values.summary}</dd>
              {values.biography && (
                <>
                  <dt>{t('profile.review.biography')}</dt>
                  <dd>{t('profile.review.biographyLength', { count: values.biography.length })}</dd>
                </>
              )}
              {values.genres!.length > 0 && (
                <>
                  <dt>{t('profile.review.genres')}</dt>
                  <dd>{values.genres!.join(', ')}</dd>
                </>
              )}
              <dt>{t('profile.review.photos')}</dt>
              <dd>{[state.portrait, ...state.photos].filter(Boolean).map((p) => p!.name).join(', ')}</dd>
              <dt>{t('profile.review.works')}</dt>
              <dd>
                {state.works.map((w) => (
                  <span key={w.key}>
                    {[w.title.trim(), w.year, w.type && t(`profile.workType.${w.type}`)].filter(Boolean).join(' · ')}
                    {' — '}
                    {[w.upload && `${t('profile.review.file')} ${w.upload.name}`, w.url.trim() && `${t('profile.review.link')} ${w.url.trim()}`].filter(Boolean).join(', ')}
                  </span>
                ))}
              </dd>
              <dt>{t('profile.review.links')}</dt>
              <dd>
                {values.links.concat(values.youtubeChannelUrl ?? [], values.wikipediaUrl ?? []).map((url) => (
                  <span key={url}>{url}</span>
                ))}
              </dd>
            </dl>
            <Field id={f('email')} label={t('profile.field.contactEmail.label')} hint={t('profile.field.contactEmail.hint')} error={err('contactEmail')}>
              <input
                {...describe(f('email'), true, err('contactEmail'))}
                className="n-field"
                data-field="contactEmail"
                type="email"
                inputMode="email"
                autoComplete="email"
                maxLength={200}
                value={state.contactEmail}
                onChange={(e) => update({ contactEmail: e.target.value })}
              />
            </Field>
            {(['consentPublish', 'rightsConfirmed'] as const).map((field) => (
              <div className="n-suggest__field" key={field}>
                <label className="n-suggest__consent">
                  <input
                    {...describe(f(field), false, err(field))}
                    className="n-choice"
                    data-field={field}
                    type="checkbox"
                    checked={state[field]}
                    onChange={(e) => update({ [field]: e.target.checked })}
                  />
                  {t(`profile.${field === 'consentPublish' ? 'consent' : 'rights'}.${relation}`)}
                </label>
                <FieldError id={f(field)} error={err(field)} />
              </div>
            ))}
            {err('consentVersion') && <FieldError id={f('consentVersion')} error={err('consentVersion')} />}
          </>
        )}

        <input
          className="n-suggest__trap"
          type="text"
          name="faxNumber"
          aria-hidden="true"
          aria-label={t('submit.fax')}
          tabIndex={-1}
          autoComplete="off"
          value={state.faxNumber}
          onChange={(e) => setState((s) => ({ ...s, faxNumber: e.target.value }))}
        />

        {banner && (
          <p className="n-suggest__banner" role="alert" data-testid="submit-error">
            {t(banner)}
          </p>
        )}
        {step === LAST && busy && !banner && (
          <p className="n-suggest__status" role="status" data-testid="uploads-pending">
            {t('profile.upload.wait')}
          </p>
        )}
      </fieldset>

      {/* mousedown must not blur the focused field: its error line would appear and shift the button before the click lands */}
      <div className="n-suggest__actions" onMouseDown={(e) => e.preventDefault()}>
        {step > 0 && (
          <button type="button" className="n-button" aria-disabled={sending} onClick={() => !sending && goTo(step - 1)}>
            {t('submit.back')}
          </button>
        )}
        <button type="submit" className="n-button n-button--primary" aria-disabled={blocked} onClick={(e) => blocked && e.preventDefault()}>
          {submitLabel}
        </button>
      </div>
    </form>
    </>
  )
}
