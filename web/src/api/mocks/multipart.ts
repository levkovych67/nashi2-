/** One part of a multipart body: a field (`value`) or a file (`filename`, `size`). */
export interface MultipartPart {
  name: string
  filename: string | null
  value: string
  size: number
}

const indexOf = (hay: Uint8Array, needle: Uint8Array, from: number) => {
  outer: for (let i = from; i <= hay.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer
    return i
  }
  return -1
}

/**
 * A small `multipart/form-data` reader for the mock API. `Request.formData()` is not usable everywhere: under jsdom on
 * a newer Node, undici's parser refuses to append its own File to the FormData (its File is not jsdom's) and throws.
 * The mock needs only the field values and each file's name and size, so it reads the bytes itself.
 */
export function parseMultipart(body: Uint8Array, contentType: string): MultipartPart[] {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType)
  if (!boundary) return []
  const enc = new TextEncoder()
  const dec = new TextDecoder()
  const delimiter = enc.encode(`--${boundary[1] ?? boundary[2].trim()}`)
  const headerEnd = enc.encode('\r\n\r\n')
  const parts: MultipartPart[] = []
  let at = indexOf(body, delimiter, 0)
  while (at >= 0) {
    const start = at + delimiter.length
    // `--` after the delimiter closes the body
    if (body[start] === 0x2d && body[start + 1] === 0x2d) break
    const next = indexOf(body, delimiter, start)
    if (next < 0) break
    const split = indexOf(body, headerEnd, start)
    if (split < 0 || split > next) break
    const headers = dec.decode(body.subarray(start, split))
    // the part's content ends before the CRLF that precedes the next delimiter
    const content = body.subarray(split + headerEnd.length, Math.max(split + headerEnd.length, next - 2))
    const disposition = /content-disposition:[^\r\n]*/i.exec(headers)?.[0] ?? ''
    const name = /\bname="([^"]*)"/i.exec(disposition)?.[1] ?? ''
    const filename = /\bfilename="([^"]*)"/i.exec(disposition)?.[1] ?? null
    parts.push({ name, filename, value: filename === null ? dec.decode(content) : '', size: content.length })
    at = next
  }
  return parts
}

/** The file and the text fields of a mock upload request: `formData()` where it works, else {@link parseMultipart}. */
export async function readUpload(request: Request): Promise<{ file: { name: string; size: number } | null; fields: Record<string, string> }> {
  try {
    const form = await request.clone().formData()
    const file = form.get('file')
    const fields: Record<string, string> = {}
    form.forEach((v, k) => {
      if (typeof v === 'string') fields[k] = v
    })
    // not instanceof: in tests the request's File comes from another realm than the page's Blob
    return { file: file === null || typeof file === 'string' ? null : { name: file.name ?? '', size: file.size }, fields }
  } catch {
    const parts = parseMultipart(new Uint8Array(await request.arrayBuffer()), request.headers.get('Content-Type') ?? '')
    const file = parts.find((p) => p.name === 'file' && p.filename !== null)
    return {
      file: file ? { name: file.filename ?? '', size: file.size } : null,
      fields: Object.fromEntries(parts.filter((p) => p.filename === null).map((p) => [p.name, p.value])),
    }
  }
}
