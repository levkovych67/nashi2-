import { useState } from 'react'
import { clearProfileDraft, emptyProfile, loadProfileDraft, started, type ProfileState, type Relation } from '../../../core/submission/profileDraft'
import type { UnsavedSuggestion } from '../SuggestForm'
import { ChoiceScreen } from './ChoiceScreen'
import { useProfileCopy } from './copy'
import { ProfileForm } from './ProfileForm'

export interface ProfileFlowProps {
  /** `?who=self|other` (D-158): skips the choice. */
  who: Relation | null
  onUnsavedChange?(unsaved: UnsavedSuggestion): void
}

/**
 * The profile form behind config.submission.profileFlow (D-171), loaded lazily inside the suggestion window: the choice
 * «Запропонувати себе» / «Запропонувати митця» first (unless `?who=` names it or a started draft is there), then the
 * eight steps. The choice sets `relation`, which the form's texts follow.
 */
export default function ProfileFlow({ who, onUnsavedChange }: ProfileFlowProps) {
  const t = useProfileCopy()
  const [initial, setInitial] = useState<ProfileState | null>(() => {
    const draft = loadProfileDraft()
    if (draft && started(draft) && draft.relation) return who ? { ...draft, relation: who } : draft
    return who ? emptyProfile(who) : null
  })
  const [round, setRound] = useState(0)
  return (
    <>
      {initial ? (
        <ProfileForm
          key={round}
          initial={initial}
          onUnsavedChange={onUnsavedChange}
          onAnother={() => {
            clearProfileDraft()
            setInitial(null)
            setRound((n) => n + 1)
          }}
        />
      ) : (
        <>
          <p className="n-suggest__intro" data-testid="suggest-intro">
            {t('profile.choice.intro')}
          </p>
          <ChoiceScreen t={t} onChoose={(relation) => setInitial(emptyProfile(relation))} />
        </>
      )}
    </>
  )
}
