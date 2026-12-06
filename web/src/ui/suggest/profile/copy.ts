import { useMemo } from 'react'
import { createCopy, useCopy, type CopyKey, type CopyVars } from '../../../core/i18n/copy'
import { PROFILE_COPY } from './copy.uk'

export { PROFILE_COPY }

export type ProfileCopyKey = keyof typeof PROFILE_COPY
export type FormCopy = (key: ProfileCopyKey | CopyKey | (string & {}), vars?: CopyVars) => string

const own = createCopy({}, PROFILE_COPY)

/** The form's own texts, then the app's (with the studio's overrides); an unknown key comes back as itself. */
export function useProfileCopy(): FormCopy {
  const t = useCopy()
  return useMemo<FormCopy>(() => (key, vars) => (key in PROFILE_COPY ? own(key as CopyKey, vars) : t(key as CopyKey, vars)), [t])
}
