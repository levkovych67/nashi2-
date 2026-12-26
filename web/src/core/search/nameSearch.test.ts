import { describe, expect, it } from 'vitest'
import { highlightName, normalizeName, searchRank, searchWords } from './nameSearch'

describe('normalizeName: the backend’s Names.normalize', () => {
  it('lowers the case and drops quotes, apostrophes, the stress mark and extra spaces', () => {
    expect(normalizeName('  Кам’янець   «Бенд»  ')).toBe('камянець бенд')
    expect(normalizeName("Кам'янець")).toBe('камянець')
    expect(normalizeName('Ле\u0301ся')).toBe('леся')
  })

  it('keeps й and ї whole, and the hyphen', () => {
    expect(normalizeName('Анна-Леся Їжак')).toBe('анна-леся їжак')
    expect(normalizeName('Андрій')).toBe('андрій')
  })
})

describe('searchWords', () => {
  it('splits the normalized query at its spaces', () => {
    expect(searchWords('  Шевченко   Тарас ')).toEqual(['шевченко', 'тарас'])
    expect(searchWords('   ')).toEqual([])
  })
})

describe('searchRank: the order of sort=RELEVANCE', () => {
  const rank = (name: string, q: string) => searchRank(name, searchWords(q))

  it('0 when the name starts with the whole query', () => {
    expect(rank('Тарас Шевченко', 'тарас ше')).toBe(0)
    expect(rank('Леся Українка', 'леся')).toBe(0)
  })

  it('1 when every word of the query starts a word of the name, after a space or a hyphen', () => {
    expect(rank('Тарас Шевченко', 'шевч')).toBe(1)
    expect(rank('Тарас Шевченко', 'шевченко тарас')).toBe(1)
    expect(rank('Анна-Леся Коваль', 'леся')).toBe(1)
  })

  it('2 when a word is only inside a word of the name', () => {
    expect(rank('Олеся Бондар', 'леся')).toBe(2)
    expect(rank('Тарас Шевченко', 'тарас евч')).toBe(2)
  })
})

describe('highlightName: the parts of a name that the query found', () => {
  const marked = (name: string, q: string) =>
    highlightName(name, searchWords(q))
      .map((p) => (p.match ? `[${p.text}]` : p.text))
      .join('')

  it('marks the start of a word rather than the same letters inside an earlier word', () => {
    expect(marked('Олеся Леся', 'леся')).toBe('Олеся [Леся]')
    expect(marked('Тарас Шевченко', 'шевч')).toBe('Тарас [Шевч]енко')
  })

  it('marks every word of the query, in the name’s own letters', () => {
    expect(marked('Тарас Шевченко', 'шевченко т')).toBe('[Т]арас [Шевченко]')
    expect(marked('ОКЕАН ЕЛЬЗИ', 'океан ел')).toBe('[ОКЕАН] [ЕЛ]ЬЗИ')
  })

  it('counts the characters the search ignores as part of the match', () => {
    expect(marked('Кам’янець-бенд', 'камян')).toBe('[Кам’ян]ець-бенд')
    expect(marked('Ле\u0301ся Українка', 'леся')).toBe('[Ле\u0301ся] Українка')
  })

  it('falls back to a match inside a word, and joins matches that touch', () => {
    expect(marked('Олеся Бондар', 'леся')).toBe('О[леся] Бондар')
    expect(marked('Тарас', 'та рас')).toBe('[Тарас]')
  })

  it('leaves the name whole when nothing matches or there is no query', () => {
    expect(highlightName('Тарас', searchWords('xyz'))).toEqual([{ text: 'Тарас', match: false }])
    expect(highlightName('Тарас', [])).toEqual([{ text: 'Тарас', match: false }])
  })
})
