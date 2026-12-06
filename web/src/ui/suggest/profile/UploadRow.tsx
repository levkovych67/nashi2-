import { useEffect, useState } from 'react'
import type { UploadItem } from '../../../core/submission/profileDraft'
import { CloseIcon } from '../../icons'
import type { FormCopy } from './copy'
import type { Uploads } from './useUploads'

const MB = 1024 * 1024

export function sizeLabel(bytes: number, t: FormCopy) {
  return bytes >= MB
    ? t('submit.size.mb', { n: new Intl.NumberFormat('uk', { maximumFractionDigits: 1 }).format(bytes / MB) })
    : t('submit.size.kb', { n: Math.max(1, Math.round(bytes / 1024)) })
}

function Thumb({ file, audio }: { file?: File; audio: boolean }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    if (!file || audio) return
    const url = URL.createObjectURL(file)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [file, audio])
  return src ? (
    <img className="n-upload__thumb" src={src} alt="" width={56} height={56} />
  ) : (
    <span className="n-upload__thumb n-upload__thumb--empty" aria-hidden="true">
      {audio ? '♪' : ''}
    </span>
  )
}

/**
 * One file of the profile form: its thumbnail (after a reload only the name: the File is gone), name and size, the
 * progress while it uploads with «Скасувати», «Повторити» after a failure, and × to remove it.
 */
export function UploadRow({ item, uploads, t, errorId, error }: { item: UploadItem; uploads: Uploads; t: FormCopy; errorId: string; error?: string }) {
  const file = uploads.fileOf(item.key)
  const percent = Math.round(item.progress * 100)
  const message = error ?? (item.status === 'error' ? item.error : undefined)
  return (
    <div className="n-upload" data-testid="upload-row" data-status={item.status}>
      <Thumb file={file} audio={item.kind === 'AUDIO'} />
      <div className="n-upload__meta">
        <strong className="n-upload__name">{item.name}</strong>
        <small>
          {sizeLabel(item.size, t)}
          {' · '}
          {item.status === 'uploading'
            ? t('profile.upload.uploading', { percent })
            : item.status === 'done'
              ? t(file ? 'profile.upload.done' : 'profile.upload.restored')
              : t('profile.upload.failedShort')}
        </small>
        {item.status === 'uploading' && (
          <progress className="n-upload__progress" max={100} value={percent} aria-label={t('profile.upload.uploading', { percent })} />
        )}
        {message && (
          <p className="n-suggest__error" id={errorId} role="alert">
            {message}
          </p>
        )}
      </div>
      <div className="n-upload__actions">
        {item.status === 'error' && file && (
          <button type="button" className="n-button n-button--compact" onClick={() => uploads.retry(item)}>
            {t('profile.upload.retry')}
          </button>
        )}
        <button
          type="button"
          className="n-button n-button--icon n-suggest__remove"
          aria-label={t(item.status === 'uploading' ? 'profile.upload.cancel' : 'profile.upload.remove', { name: item.name })}
          onClick={() => uploads.remove(item)}
        >
          <CloseIcon />
        </button>
      </div>
    </div>
  )
}
