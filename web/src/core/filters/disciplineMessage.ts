import type { CopyFn, CopyKey } from '../i18n/copy'

const plural = (discipline: string, t: CopyFn) => t(`discipline.plural.${discipline}` as CopyKey)

/**
 * What a tap on an artist type says (D-155), from the selection before it: the first type on «Вибрано: художники», one
 * more «Вибрано також: актори», one off «Прибрано: художники», the last one off «Показано всіх митців» (none = all).
 */
export function disciplineToggleMessage(before: readonly string[], discipline: string, t: CopyFn): string {
  const names = plural(discipline, t)
  if (before.includes(discipline)) return before.length === 1 ? t('map.disciplineAll') : t('map.disciplineOff', { names })
  return before.length <= 1 ? t('map.disciplineOn', { names }) : t('map.disciplineAlso', { names })
}

/** The types the map shows now, for the «i» (D-157): «Вибрано: музиканти, художники», or «Показано всіх митців». */
export function disciplineSelectionSummary(selected: readonly string[], t: CopyFn): string {
  if (selected.length === 0) return t('map.disciplineAll')
  return t('map.disciplineOn', { names: selected.map((d) => plural(d, t)).join(', ') })
}
