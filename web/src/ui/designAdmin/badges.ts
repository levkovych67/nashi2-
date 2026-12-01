import type { components } from '../../api/types.gen'
import type { PinBadgeStyle } from '../../core/map/pinBadge'

type MapPin = components['schemas']['MapPin']
type Discipline = components['schemas']['Discipline']

/** What the owner reads on each card of map.pin-badge (D-148). Kept here: the page is not in the production build. */
export const BADGE_INFO: Record<PinBadgeStyle, { name: string; description: string; plus: string; minus: string; recommended?: boolean }> = {
  LINE_SURFACE: {
    name: 'Лінія на поверхні',
    description: 'Маленький кружок кольору поверхні в куті кільця, лінійний значок дисципліни чорнилом (як нота з D-135).',
    plus: 'Спокійний, видно в обох темах, не сперечається з аватаркою й кільцем звуку.',
    minus: 'На світлій карті кружок поверхні найменш помітний.',
    recommended: true,
  },
  LINE_ACCENT: {
    name: 'Лінія на акценті',
    description: 'Той самий лінійний значок на кружку акцентного кольору, як цяточки на карті.',
    plus: 'Видно здалеку; позначка повторює колір цяточки, з якої пін виріс.',
    minus: 'Акцент на кожному піні гучніший і змагається з кільцем відтворення.',
  },
  BOLD_HALO: {
    name: 'Жирний з ореолом',
    description: 'Без кружка: жирніший значок чорнилом з ореолом кольору поверхні просто на куті кільця.',
    plus: 'Найлегший на піні: нічого не закриває аватарку, лише сам знак.',
    minus: 'Тонкий ореол на строкатому фото читається гірше, ніж кружок.',
  },
}

const sample = (id: string, name: string, disciplines: Discipline[], x: number, y: number): MapPin & { x: number; y: number } => ({
  id, slug: id, name, kind: 'PERSON', lon: 0, lat: 0, region: 'KYIV_CITY', placeId: 'Q1899', hasAudio: false, hasTrack: false,
  disciplines, x, y,
})

/** One pin of every discipline on the preview stage (in % of it); no map, no network. */
export const BADGE_PINS = [
  sample('b1', 'Соломія Крушельницька', ['MUSIC'], 12, 30),
  sample('b2', 'Оксана Вербицька', ['PAINTING'], 37, 30),
  sample('b3', 'Ярина Ковальська', ['SCULPTURE'], 62, 30),
  sample('b4', 'Андрій Литвиненко', ['ARCHITECTURE_DESIGN'], 87, 30),
  sample('b5', 'Ірина Савчинська', ['ACTING'], 12, 72),
  sample('b6', 'Богдан Олійник', ['DIRECTING', 'ACTING'], 37, 72),
  sample('b7', 'Леся Романишин', ['LITERATURE'], 62, 72),
  sample('b8', 'Максим Дорош', ['DIGITAL_MEDIA'], 87, 72),
]
