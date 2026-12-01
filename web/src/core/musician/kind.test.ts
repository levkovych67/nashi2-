import { describe, expect, it } from 'vitest'
import { createCopy } from '../i18n/copy'
import { artistKind, mainDiscipline } from './kind'

const t = createCopy({})

describe('artistKind (D-139)', () => {
  it('names a person by the discipline and the gender', () => {
    expect(artistKind({ kind: 'PERSON', disciplines: ['PAINTING'], gender: 'FEMALE' }, t)).toBe('Художниця')
    expect(artistKind({ kind: 'PERSON', disciplines: ['PAINTING'], gender: 'MALE' }, t)).toBe('Художник')
    expect(artistKind({ kind: 'PERSON', disciplines: ['SCULPTURE'], gender: 'FEMALE' }, t)).toBe('Скульпторка')
  })

  it('joins several disciplines, the main one first: «Актор і режисер»', () => {
    expect(artistKind({ kind: 'PERSON', disciplines: ['ACTING', 'DIRECTING'], gender: 'MALE' }, t)).toBe('Актор і режисер')
    expect(artistKind({ kind: 'PERSON', disciplines: ['LITERATURE', 'PAINTING', 'ACTING'], gender: 'FEMALE' }, t)).toBe(
      'Письменниця, художниця й акторка',
    )
  })

  it('a band is a band; a musician of phase 1 without gender keeps «Виконавець»', () => {
    expect(artistKind({ kind: 'BAND', disciplines: ['MUSIC'], gender: null }, t)).toBe('Гурт')
    expect(artistKind({ kind: 'PERSON', disciplines: ['MUSIC'], gender: null }, t)).toBe('Виконавець')
    expect(artistKind({ kind: 'PERSON', disciplines: [], gender: undefined }, t)).toBe('Виконавець')
    expect(artistKind({ kind: 'PERSON', disciplines: ['MUSIC'], gender: 'FEMALE' }, t)).toBe('Виконавиця')
  })

  it('the main discipline is the first, music without any', () => {
    expect(mainDiscipline(['LITERATURE', 'PAINTING'])).toBe('LITERATURE')
    expect(mainDiscipline(undefined)).toBe('MUSIC')
    expect(mainDiscipline([])).toBe('MUSIC')
  })
})
