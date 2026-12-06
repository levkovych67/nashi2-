import { useState } from 'react'
import { emptyWork, type UploadItem, type WorkRow } from '../../../core/submission/profileDraft'
import { IMAGE_TYPES } from '../../../core/submission/schema'
import { allowedWorkTypes, takesAudio, type Discipline } from '../../../core/submission/workTypes'
import { describe, FieldError } from '../Field'
import type { FormCopy } from './copy'
import { UploadRow } from './UploadRow'
import type { Uploads } from './useUploads'

const AUDIO_ACCEPT = '.mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a,audio/aac'

interface Props {
  id: string
  works: WorkRow[]
  disciplines: Discipline[]
  max: number
  maxAudio: number
  maxAudioMb: number
  uploads: Uploads
  onChange(update: (works: WorkRow[]) => WorkRow[]): void
  t: FormCopy
  /** Errors by key: `works` for the list, `works[3].title` for a row's field. */
  errors: Record<string, string>
}

/**
 * The works of the profile (D-159, D-161): 1..max rows, each with its type (the types of the chosen disciplines, the
 * main one's first), title, year, a file (a picture for any type; a track MP3/M4A only for a music work) or a link or
 * both, and a note for the moderators. The file uploads at once (UploadRow). Literature and video go by link only.
 */
export function WorksField({ id, works, disciplines, max, maxAudio, maxAudioMb, uploads, onChange, t, errors }: Props) {
  const types = allowedWorkTypes(disciplines)
  const [problems, setProblems] = useState<Record<string, string>>({})
  const set = (key: string, patch: Partial<WorkRow>) => onChange((ws) => ws.map((w) => (w.key === key ? { ...w, ...patch } : w)))

  async function pick(work: WorkRow, file: File | undefined) {
    if (!file) return
    const prepared = await uploads.prepare(file, takesAudio(work.type) ? 'image-or-audio' : 'image', 'WORK')
    if ('error' in prepared) {
      setProblems((p) => ({ ...p, [work.key]: `${file.name}: ${prepared.error}` }))
      return
    }
    setProblems((p) => ({ ...p, [work.key]: '' }))
    onChange((ws) => ws.map((w) => (w.key === work.key ? { ...w, upload: prepared.item } : w)))
    uploads.start(prepared.item, prepared.file)
  }

  return (
    <fieldset className="n-suggest__field n-suggest__group n-works" aria-describedby={`${id}-hint`}>
      <legend>{t('profile.field.works.label')}</legend>
      <small id={`${id}-hint`}>{t('profile.field.works.hint', { max, audio: maxAudio, mb: maxAudioMb })}</small>
      <FieldError id={id} error={errors.works} />
      <ol className="n-works__list">
        {works.map((w, i) => {
          const at = (f: string) => `works[${i}].${f}`
          const fid = (f: string) => `${id}-${i}-${f}`
          const err = (f: string) => errors[at(f)]
          const audio = takesAudio(w.type)
          return (
            <li key={w.key} className="n-work" data-testid="work-row">
              <fieldset className="n-work__box">
                <legend>{t('profile.work.n', { n: i + 1 })}</legend>
                <div className="n-work__grid">
                  <div className="n-suggest__field">
                    <label htmlFor={fid('type')}>{t('profile.work.type')}</label>
                    <select
                      {...describe(fid('type'), false, err('type'))}
                      className="n-field"
                      data-field={at('type')}
                      value={w.type}
                      onChange={(e) => set(w.key, { type: e.target.value as WorkRow['type'] })}
                    >
                      <option value="">{t('profile.work.type.choose')}</option>
                      {types.map((type) => (
                        <option key={type} value={type}>
                          {t(`profile.workType.${type}`)}
                        </option>
                      ))}
                      {w.type && !types.includes(w.type) && <option value={w.type}>{t(`profile.workType.${w.type}`)}</option>}
                    </select>
                    <FieldError id={fid('type')} error={err('type')} />
                  </div>
                  <div className="n-suggest__field n-work__title">
                    <label htmlFor={fid('title')}>{t('profile.work.title')}</label>
                    <input
                      {...describe(fid('title'), false, err('title'))}
                      className="n-field"
                      data-field={at('title')}
                      autoComplete="off"
                      maxLength={200}
                      value={w.title}
                      onChange={(e) => set(w.key, { title: e.target.value })}
                    />
                    <FieldError id={fid('title')} error={err('title')} />
                  </div>
                  <div className="n-suggest__field n-work__year">
                    <label htmlFor={fid('year')}>{t('profile.work.year')}</label>
                    <input
                      {...describe(fid('year'), false, err('year'))}
                      className="n-field"
                      data-field={at('year')}
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={4}
                      value={w.year}
                      onChange={(e) => set(w.key, { year: e.target.value.replace(/\D/g, '') })}
                    />
                    <FieldError id={fid('year')} error={err('year')} />
                  </div>
                </div>

                <div className="n-suggest__field">
                  {w.upload ? <p className="n-work__label">{t('profile.work.file')}</p> : <label htmlFor={fid('file')}>{t('profile.work.file')}</label>}
                  <small id={`${fid('file')}-hint`}>{t(audio ? 'profile.work.file.audio' : 'profile.work.file.image')}</small>
                  {w.upload ? (
                    <div data-field={at('uploadId')} tabIndex={-1}>
                      <UploadRow item={w.upload as UploadItem} uploads={uploads} t={t} errorId={`${fid('file')}-error`} error={err('uploadId')} />
                    </div>
                  ) : (
                    <>
                      <input
                        {...describe(fid('file'), true, err('uploadId'))}
                        className="n-upload__input"
                        data-field={at('uploadId')}
                        type="file"
                        accept={[...IMAGE_TYPES, ...(audio ? [AUDIO_ACCEPT] : [])].join(',')}
                        onChange={(e) => {
                          const file = e.target.files?.[0]
                          e.target.value = ''
                          void pick(w, file)
                        }}
                      />
                      {problems[w.key] && (
                        <p className="n-suggest__error" role="alert" data-testid="work-file-problem">
                          {problems[w.key]}
                        </p>
                      )}
                      <FieldError id={fid('file')} error={err('uploadId')} />
                    </>
                  )}
                </div>

                <div className="n-suggest__field">
                  <label htmlFor={fid('url')}>{t('profile.work.url')}</label>
                  <small id={`${fid('url')}-hint`}>{t('profile.work.url.hint')}</small>
                  <input
                    {...describe(fid('url'), true, err('url'))}
                    className="n-field"
                    data-field={at('url')}
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    placeholder="https://"
                    value={w.url}
                    onChange={(e) => set(w.key, { url: e.target.value })}
                  />
                  <FieldError id={fid('url')} error={err('url')} />
                </div>

                <div className="n-suggest__field">
                  <label htmlFor={fid('description')}>{t('profile.work.description')}</label>
                  <small id={`${fid('description')}-hint`}>{t('profile.work.description.hint')}</small>
                  <input
                    {...describe(fid('description'), true, err('description'))}
                    className="n-field"
                    data-field={at('description')}
                    autoComplete="off"
                    maxLength={300}
                    value={w.description}
                    onChange={(e) => set(w.key, { description: e.target.value })}
                  />
                  <FieldError id={fid('description')} error={err('description')} />
                </div>

                {works.length > 1 && (
                  <button
                    type="button"
                    className="n-button n-button--compact n-work__remove"
                    onClick={() => {
                      if (w.upload) uploads.remove(w.upload)
                      onChange((ws) => ws.filter((x) => x.key !== w.key))
                    }}
                  >
                    {t('profile.work.remove', { n: i + 1 })}
                  </button>
                )}
              </fieldset>
            </li>
          )
        })}
      </ol>
      {works.length < max && (
        <button
          type="button"
          className="n-button n-button--compact n-suggest__add"
          onClick={() => onChange((ws) => [...ws, emptyWork(types[0] === 'OTHER' ? '' : types[0])])}
        >
          {t('profile.work.add')}
        </button>
      )}
    </fieldset>
  )
}
