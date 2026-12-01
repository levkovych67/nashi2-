import type { components } from '../../api/types.gen'
import type { PinMorph } from '../../core/map/pinMorph'

type MapPin = components['schemas']['MapPin']

/** What the owner reads on each preview card (D-114…D-116). Kept here: the page is not in the production build. */
export const MORPH_INFO: Record<PinMorph, { name: string; description: string; plus: string; minus: string; recommended?: boolean }> = {
  BUBBLE: {
    name: 'Бульбашка',
    description:
      'Цяточка трохи набухає, тоді пружно розкривається бульбашкою в пін з аватаркою й осідає. Назад — стискається в цяточку.',
    plus: 'Лише transform і opacity: найдешевший на слабких телефонах, читається навіть на 44 px, саме «булькає».',
    minus: 'Найзвичніший з трьох.',
    recommended: true,
  },
  DROP: {
    name: 'Крапля',
    description:
      'Цяточка витягується вгору, як крапля, і розпліскується в коло з коливанням. Назад — сплющується в цяточку.',
    plus: 'Грайливий, жвавий, рідинний; теж лише transform і opacity.',
    minus: 'На щільних містах, де разом з’являються десятки пінів, може виглядати метушливо.',
  },
  IRIS: {
    name: 'Ірис',
    description:
      'Без перескоку: від цяточки розходиться тонке кільце до обрису піна, аватарка відкривається з центру круглою маскою.',
    plus: 'Спокійний і точний, «документний» у стилі Дії.',
    minus: 'Кругла маска (clip-path) малюється не композитором — на Safari найдорожчий з трьох.',
  },
}

const sample = (id: string, name: string, x: number, y: number, hasAudio = false): MapPin & { x: number; y: number } => ({
  id, slug: id, name, kind: 'BAND', lon: 0, lat: 0, region: 'KYIV_CITY', placeId: 'Q1899', hasAudio, hasTrack: false,
  disciplines: ['MUSIC'], x, y,
})

/** Six pins on a preview stage: where they stand, in % of the stage (no map, no network). */
export const SAMPLE_PINS = [
  sample('s1', 'Океан Ельзи', 18, 34, true),
  sample('s2', 'ДахаБраха', 44, 22),
  sample('s3', 'Один в каное', 72, 32),
  sample('s4', 'Жадан і Собаки', 30, 70),
  sample('s5', 'Мертвий Півень', 58, 62, true),
  sample('s6', 'Руслана', 84, 72),
]
