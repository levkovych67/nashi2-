import { useState } from 'react'
import type { UploadItem } from '../../../core/submission/profileDraft'
import { IMAGE_TYPES } from '../../../core/submission/schema'
import { describe, FieldError } from '../Field'
import type { FormCopy } from './copy'
import { UploadRow } from './UploadRow'
import type { Uploads } from './useUploads'

interface Props {
  id: string
  /** The request field: `portraitUploadId` (one picture) or `photoUploadIds` (several). */
  field: 'portraitUploadId' | 'photoUploadIds'
  label: string
  hint: string
  items: UploadItem[]
  max: number
  uploads: Uploads
  onAdd(item: UploadItem): void
  t: FormCopy
  /** Message for the whole field. */
  error?: string
  /** Messages by photo index (`photoUploadIds[1]`), client or server. */
  rowErrors?: Record<number, string>
}

/**
 * The portrait (one, required) or the other photos (0..max) of the profile form (D-159, D-161): each picked picture is
 * checked, downscaled and uploaded at once, with its own progress, retry, cancel and removal (UploadRow).
 */
export function PhotoUploadField({ id, field, label, hint, items, max, uploads, onAdd, t, error, rowErrors = {} }: Props) {
  const [problems, setProblems] = useState<string[]>([])
  const [preparing, setPreparing] = useState(false)
  const full = items.length >= max

  async function add(picked: File[]) {
    if (picked.length === 0) return
    const room = max - items.length
    const rejected: string[] = []
    if (picked.length > room) rejected.push(t('submit.photo.limit', { max }))
    setPreparing(true)
    for (const file of picked.slice(0, Math.max(0, room))) {
      const prepared = await uploads.prepare(file, 'image', field === 'portraitUploadId' ? 'PORTRAIT' : 'PHOTO')
      if ('error' in prepared) rejected.push(`${file.name}: ${prepared.error}`)
      else {
        onAdd(prepared.item)
        uploads.start(prepared.item, prepared.file)
      }
    }
    setPreparing(false)
    setProblems(rejected)
  }

  return (
    <div className="n-suggest__field" data-testid={`field-${field}`}>
      <label htmlFor={id}>{label}</label>
      <small id={`${id}-hint`}>{hint}</small>
      {!full && (
        <input
          {...describe(id, true, error)}
          className="n-upload__input"
          data-field={field}
          type="file"
          accept={IMAGE_TYPES.join(',')}
          multiple={max > 1}
          disabled={preparing}
          onChange={(e) => {
            const picked = Array.from(e.target.files ?? [])
            e.target.value = ''
            void add(picked)
          }}
        />
      )}
      {preparing && (
        <span role="status" className="n-suggest__status">
          {t('profile.upload.preparing')}
        </span>
      )}
      {problems.length > 0 && (
        <ul className="n-suggest__error-list" role="alert" data-testid="upload-problems">
          {problems.map((p) => (
            <li key={p} className="n-suggest__error">
              {p}
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <ul className="n-upload__list" data-field={full ? field : undefined} tabIndex={full ? -1 : undefined}>
          {items.map((item, i) => (
            <li key={item.key} data-field={field === 'photoUploadIds' ? `photoUploadIds[${i}]` : undefined} tabIndex={-1}>
              <UploadRow item={item} uploads={uploads} t={t} errorId={`${id}-${i}-error`} error={field === 'photoUploadIds' ? rowErrors[i] : undefined} />
            </li>
          ))}
        </ul>
      )}
      <FieldError id={id} error={error} />
    </div>
  )
}
