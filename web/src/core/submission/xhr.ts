import { API_BASE, ApiProblem } from '../../api/client'

/**
 * POST of a multipart body with upload progress: XMLHttpRequest, because fetch cannot report it. Resolves with the
 * JSON answer of a 2xx; rejects with an `ApiProblem` (the problem+json body, `Retry-After`; status 0 = no network) or,
 * when `signal` aborts, a DOMException `AbortError`.
 */
export function postWithProgress<T>(path: string, body: FormData, onProgress?: (ratio: number) => void, signal?: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()
    const done = () => signal?.removeEventListener('abort', abort)
    xhr.open('POST', `${API_BASE}${path}`)
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total)
    }
    xhr.onload = () => {
      done()
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as T)
        } catch {
          reject(new ApiProblem({ status: xhr.status, code: 'INTERNAL' }))
        }
        return
      }
      let problem: { code?: string; detail?: string; title?: string; errors?: ApiProblem['errors'] } | null = null
      if (xhr.getResponseHeader('content-type')?.includes('application/problem+json')) {
        try {
          problem = JSON.parse(xhr.responseText)
        } catch {
          problem = null
        }
      }
      const retryAfter = Number(xhr.getResponseHeader('retry-after'))
      reject(
        new ApiProblem({
          status: xhr.status,
          code: problem?.code ?? (xhr.status >= 500 ? 'INTERNAL' : 'UNKNOWN'),
          message: problem?.detail ?? problem?.title,
          errors: problem?.errors,
          retryAfterSec: Number.isFinite(retryAfter) && xhr.getResponseHeader('retry-after') ? retryAfter : undefined,
        }),
      )
    }
    xhr.onerror = () => {
      done()
      reject(new ApiProblem({ status: 0, code: 'NETWORK' }))
    }
    xhr.onabort = () => {
      done()
      reject(new DOMException('Aborted', 'AbortError'))
    }
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    signal?.addEventListener('abort', abort, { once: true })
    xhr.send(body)
  })
}
