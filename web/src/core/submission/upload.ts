import type { components } from '../../api/types.gen'
import type { SubmissionFormValues } from './schema'
import { postWithProgress } from './xhr'

export type SubmissionAccepted = components['schemas']['SubmissionAccepted']

/**
 * POST /submissions as multipart (`data` JSON part + `images`), the old form (D-164). With upload progress
 * (`postWithProgress`). `faxNumber` is the bot trap: the real form always sends it empty.
 */
export function uploadSubmission(
  values: SubmissionFormValues & { faxNumber?: string },
  onProgress: (ratio: number) => void,
  signal?: AbortSignal,
): Promise<SubmissionAccepted> {
  const { images, faxNumber = '', ...data } = values
  const body = new FormData()
  body.append('data', new Blob([JSON.stringify({ ...data, faxNumber })], { type: 'application/json' }), 'data.json')
  for (const image of images) body.append('images', image, image.name)
  return postWithProgress<SubmissionAccepted>('/submissions', body, onProgress, signal)
}
