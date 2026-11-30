// The curated feed of «Останні» (D-79): project news, updates, themes and new sections. A new entry is a commit here;
// the panel shows the entries of the last 90 days next to the newest musicians (D-80). The text is content, not UI copy,
// so it lives in this file and not in the copy keys.

export type UpdateKind = 'NEWS' | 'UPDATE' | 'THEME' | 'SECTION'

export interface UpdateEntry {
  /** Stable id: the read state and React keys rely on it. */
  id: string
  /** Day of the entry, YYYY-MM-DD, read as local midnight. */
  date: string
  kind: UpdateKind
  title: string
  text?: string
  /** An internal path (/about) opens in the app; an absolute https URL is a plain link. */
  href?: string
}

export const UPDATES: readonly UpdateEntry[] = [
  {
    id: '2026-11-30-diia-look',
    date: '2026-11-30',
    kind: 'THEME',
    title: 'Новий вигляд у стилі Дії',
    text: 'Шрифти e-Ukraine, картки й кнопки, як у застосунку Дія.',
  },
  {
    id: '2026-11-30-day-night',
    date: '2026-11-30',
    kind: 'UPDATE',
    title: 'Світла тема вдень, темна ввечері',
    text: 'З 10:00 до 18:00 за вашим часом — світла, решту доби — темна.',
  },
  {
    id: '2026-11-30-enrichment',
    date: '2026-11-30',
    kind: 'UPDATE',
    title: 'Біографії, фото й музика для 4476 митців',
    text: 'У профілях з’явилися біографії, фотографії, кліпи й альбоми.',
  },
  {
    id: '2026-11-30-recent',
    date: '2026-11-30',
    kind: 'SECTION',
    title: 'Розділ «Останні»',
    text: 'Нові митці на карті й новини проєкту в одному місці.',
  },
  {
    id: '2026-11-30-profile-window',
    date: '2026-11-30',
    kind: 'UPDATE',
    title: 'Профіль відкривається просто на карті',
    text: 'Натисніть на позначку — профіль митця відкриється у вікні поверх карти.',
  },
]
