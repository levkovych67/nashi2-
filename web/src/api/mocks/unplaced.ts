import type { components } from '../types.gen'

/**
 * Artists with a profile but no pin: most of the newest come from the Wikipedia import without a place. The contract
 * fixtures hold only musicians with a pin (their tests tie every profile to one), so the mock keeps these here; they
 * are the newest musicians, at the top of «Останні».
 */
export const UNPLACED: components['schemas']['MusicianDetails'][] = [
  {
    id: 'a1b2c3d4e5f60718293a4b5c',
    slug: 'kalush',
    name: 'Kalush',
    kind: 'BAND',
    disciplines: ['MUSIC'],
    gender: null,
    tagline: 'український хіп-хоп гурт',
    summary: 'Kalush — український хіп-хоп гурт, заснований 2019 року.',
    description: 'Kalush — український хіп-хоп гурт, заснований 2019 року.',
    textSource: {
      type: 'WIKIPEDIA',
      title: 'Kalush (гурт)',
      url: 'https://uk.wikipedia.org/wiki/Kalush_(%D0%B3%D1%83%D1%80%D1%82)',
      license: 'CC BY-SA 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/deed.uk',
    },
    images: [],
    origin: null,
    dates: { birth: null, death: null, activeFrom: '2019', activeTo: null },
    genres: ['хіп-хоп'],
    materials: { clips: [], works: [], videos: [], music: [] },
    links: [
      { platform: 'WIKIPEDIA', group: 'REFERENCE', url: 'https://uk.wikipedia.org/wiki/Kalush_(%D0%B3%D1%83%D1%80%D1%82)' },
    ],
    youtubeChannelUrl: null,
    likesCount: 0,
    hasAudio: false,
    updatedAt: '2026-11-28T12:00:00Z',
    biography: null,
    projects: [],
    products: [],
    submitted: false,
    submittedBy: null,
  },
]
