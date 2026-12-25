import { describe, expect, it } from 'vitest'
import vectors from '../../../../contracts/test-vectors/shorten-description.json'
import { shortenDescription } from './shortenDescription'

// The vectors are shared with the Java Descriptions.shorten (backend): both implementations must give the same answers.
describe('shortenDescription', () => {
  it.each(vectors.map((v, i) => [i, v] as const))('shared vector #%i', (_, { input, expected }) => {
    expect(shortenDescription(input)).toBe(expected)
  })

  it('keeps text of 160 characters as it is and cuts a longer one at a word with an ellipsis', () => {
    expect(shortenDescription('a '.repeat(80).trim())).toBe('a '.repeat(80).trim())
    expect(shortenDescription(`${'abcd '.repeat(40)}tail`)).toBe(`${'abcd '.repeat(30)}abcd…`)
  })

  it('does not split a surrogate pair', () => {
    const cut = shortenDescription(`${'x'.repeat(158)}😀 and more`)
    expect(cut).toBe(`${'x'.repeat(158)}…`)
  })

  it('is null for empty and whitespace-only text, with the same whitespace set as Java', () => {
    expect(shortenDescription('')).toBeNull()
    expect(shortenDescription(' \t\n\r\u00A0 ')).toBeNull()
    // not in the set: a no-break narrow space is content
    expect(shortenDescription('\u202F')).toBe('\u202F')
  })
})
