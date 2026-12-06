import type { Relation } from '../../../core/submission/profileDraft'
import type { FormCopy } from './copy'

/**
 * The first screen of the suggestion window (D-158): two large buttons, «Запропонувати себе» and «Запропонувати
 * митця». The choice only changes the texts of the form, not its fields. `/suggest?who=self|other` skips it.
 */
export function ChoiceScreen({ t, onChoose }: { t: FormCopy; onChoose(relation: Relation): void }) {
  return (
    <div className="n-profile-choice" data-testid="suggest-choice">
      {(['SELF', 'OTHER'] as const).map((r) => (
        <button
          key={r}
          type="button"
          className="n-profile-choice__option"
          data-relation={r}
          aria-describedby={`profile-choice-${r}`}
          onClick={() => onChoose(r)}
        >
          <strong>{t(`profile.choice.${r}`)}</strong>
          <span id={`profile-choice-${r}`}>{t(`profile.choice.${r}.hint`)}</span>
        </button>
      ))}
    </div>
  )
}
