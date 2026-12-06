import { apiFetch } from '../../api/client'
import type { components } from '../../api/types.gen'
import type { SubmissionAccepted } from './upload'
import { postWithProgress } from './xhr'

export type UploadPurpose = components['schemas']['UploadPurpose']
export type UploadAccepted = components['schemas']['UploadAccepted']
export type SubmissionProfileRequest = components['schemas']['SubmissionProfileRequest']

/**
 * POST /uploads (02-contracts 2.15): one file of the profile form, sent right after it is picked, with its progress.
 * Rejects with an `ApiProblem` (400 `file`, 413, 415, 429 with `retryAfterSec`, 503; status 0 = no network) or an
 * `AbortError` when `signal` aborts (the person cancelled).
 */
export function uploadFile(
  file: Blob & { name?: string },
  purpose: UploadPurpose,
  { onProgress, signal }: { onProgress?: (ratio: number) => void; signal?: AbortSignal } = {},
): Promise<UploadAccepted> {
  const body = new FormData()
  body.append('file', file, file.name ?? 'file')
  body.append('purpose', purpose)
  return postWithProgress<UploadAccepted>('/uploads', body, onProgress, signal)
}

/** DELETE /uploads/{id}: the person removed the file from the form. Best effort: always 204, a failure is ignored. */
export async function deleteUpload(uploadId: string): Promise<void> {
  try {
    await apiFetch<void>(`/uploads/${encodeURIComponent(uploadId)}`, { method: 'DELETE', keepalive: true })
  } catch {
    // the orphan goes after 24 h anyway (D-163)
  }
}

/** POST /submissions as JSON (SubmissionProfileRequest, D-164): the files were uploaded before and are named by id. */
export function submitProfile(request: SubmissionProfileRequest, signal?: AbortSignal): Promise<SubmissionAccepted> {
  return apiFetch<SubmissionAccepted>('/submissions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  })
}
