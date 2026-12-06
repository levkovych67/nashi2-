import { useCallback, useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react'
import { ApiProblem } from '../../../api/client'
import { compressImage } from '../../../core/submission/compressImage'
import {
  newKey, patchUpload, removeUpload, uploadsOf, type ProfileState, type UploadItem,
} from '../../../core/submission/profileDraft'
import type { ProfileLimits } from '../../../core/submission/profileSchema'
import { IMAGE_TYPES } from '../../../core/submission/schema'
import { deleteUpload, uploadFile, type UploadPurpose } from '../../../core/submission/uploadFile'
import type { FormCopy } from './copy'

const MB = 1024 * 1024
const AUDIO_TYPES = ['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac']

/** A track by its type, or by its name when the browser gives none (some do for .m4a). */
export const isAudio = (f: File) => AUDIO_TYPES.includes(f.type) || (!f.type && /\.(mp3|m4a)$/i.test(f.name))
export const isImage = (f: File) => (IMAGE_TYPES as readonly string[]).includes(f.type)

/** What a picked file may be: a picture only (portrait, photos, most works) or a picture or a track (a music work). */
export type Accepts = 'image' | 'image-or-audio'

/** The message of a failed upload: the server's words for its field, else one by status. */
export function uploadError(e: unknown, t: FormCopy): string {
  const p = e instanceof ApiProblem ? e : new ApiProblem({ status: 0, code: 'NETWORK' })
  if (p.status === 0) return t('submit.error.offline')
  const field = p.errors.find((x) => x.field === 'file')?.message
  if (field && p.status === 400) return field
  if ([413, 415, 429, 503].includes(p.status)) return t(`profile.upload.${p.status}`)
  return t('profile.upload.failed')
}

/**
 * The files of the profile form (D-160): each is checked and (a picture) downscaled to 2048 px in the browser, then
 * sent at once with its own progress; it can be cancelled while on its way, retried after a failure and removed (which
 * deletes it on the server). The File is kept in memory for the thumbnail and «Повторити».
 */
export function useUploads(setState: Dispatch<SetStateAction<ProfileState>>, state: ProfileState, limits: ProfileLimits, t: FormCopy) {
  const files = useRef(new Map<string, File>())
  const controllers = useRef(new Map<string, AbortController>())
  const current = useRef(state)
  current.current = state

  useEffect(() => {
    const running = controllers.current
    return () => running.forEach((c) => c.abort())
  }, [])

  const send = useCallback(
    (key: string, file: File, purpose: UploadPurpose) => {
      const controller = new AbortController()
      controllers.current.set(key, controller)
      uploadFile(file, purpose, {
        signal: controller.signal,
        onProgress: (ratio) => setState((s) => patchUpload(s, key, (u) => ({ ...u, progress: Math.min(ratio, 0.99) }))),
      })
        .then((ok) =>
          setState((s) => {
            const next = patchUpload(s, key, (u) => ({
              ...u, status: 'done', progress: 1, uploadId: ok.uploadId, size: ok.bytes, kind: ok.kind, expiresAt: ok.expiresAt, titleHint: ok.titleHint, error: undefined,
            }))
            // a track's title from its tags fills an empty title of its work
            return ok.titleHint
              ? { ...next, works: next.works.map((w) => (w.upload?.key === key && !w.title.trim() ? { ...w, title: ok.titleHint! } : w)) }
              : next
          }),
        )
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError') return
          setState((s) => patchUpload(s, key, (u) => ({ ...u, status: 'error', progress: 0, error: uploadError(e, t) })))
        })
        .finally(() => {
          if (controllers.current.get(key) === controller) controllers.current.delete(key)
        })
    },
    [setState, t],
  )

  /**
   * Checks a picked file against the rules of its place and the form's totals and prepares it (a picture is
   * downscaled). Returns the new row, uploading, or the message why not.
   */
  const prepare = useCallback(
    async (picked: File, accepts: Accepts, purpose: 'PORTRAIT' | 'PHOTO' | 'WORK'): Promise<{ item: UploadItem; file: File } | { error: string }> => {
      const audio = accepts === 'image-or-audio' && isAudio(picked)
      if (!audio && !isImage(picked)) {
        return { error: t(purpose !== 'WORK' ? 'profile.upload.type.image' : accepts === 'image' ? 'profile.upload.type.workImage' : 'profile.upload.type.work') }
      }
      let file = picked
      if (audio) {
        if (picked.size > limits.maxAudioMb * MB) return { error: t('profile.upload.audioSize', { mb: limits.maxAudioMb }) }
        const tracks = uploadsOf(current.current).filter((u) => u.kind === 'AUDIO').length
        if (tracks >= limits.maxAudio) return { error: t('profile.upload.tracks', { max: limits.maxAudio }) }
      } else {
        try {
          // the limits bound what is uploaded, so they apply to the downscaled file, not the original
          file = await compressImage(picked)
        } catch {
          return { error: t('profile.upload.unreadable') }
        }
        if (file.size > limits.maxImageMb * MB) return { error: t('profile.upload.imageSize', { mb: limits.maxImageMb }) }
      }
      const total = uploadsOf(current.current).reduce((sum, u) => sum + u.size, 0)
      if (total + file.size > limits.maxTotalMb * MB) return { error: t('profile.upload.total', { mb: limits.maxTotalMb }) }
      const item: UploadItem = {
        key: newKey('u'),
        name: picked.name,
        size: file.size,
        kind: audio ? 'AUDIO' : 'IMAGE',
        purpose: purpose === 'WORK' ? (audio ? 'WORK_AUDIO' : 'WORK_IMAGE') : purpose,
        status: 'uploading',
        progress: 0,
      }
      return { item, file }
    },
    [limits, t],
  )

  /** Starts the upload of a row that the caller has just put into the state. */
  const start = useCallback(
    (item: UploadItem, file: File) => {
      files.current.set(item.key, file)
      send(item.key, file, item.purpose)
    },
    [send],
  )

  const retry = useCallback(
    (item: UploadItem) => {
      const file = files.current.get(item.key)
      if (!file) return
      setState((s) => patchUpload(s, item.key, (u) => ({ ...u, status: 'uploading', progress: 0, error: undefined })))
      send(item.key, file, item.purpose)
    },
    [send, setState],
  )

  /** Cancels a row on its way, or removes a done or failed one (deleting it on the server). */
  const remove = useCallback(
    (item: UploadItem) => {
      controllers.current.get(item.key)?.abort()
      controllers.current.delete(item.key)
      files.current.delete(item.key)
      if (item.uploadId) void deleteUpload(item.uploadId)
      setState((s) => removeUpload(s, item.key))
    },
    [setState],
  )

  /** Forgets every row without deleting anything (after a sent submission, which used them). */
  const forget = useCallback(() => {
    files.current.clear()
  }, [])

  return useMemo(
    () => ({ prepare, start, retry, remove, forget, fileOf: (key: string) => files.current.get(key) }),
    [prepare, start, retry, remove, forget],
  )
}

export type Uploads = ReturnType<typeof useUploads>
