import { describe, expect, it } from 'vitest'
import { hasId, isId, isIdList, isOptionalId, isOptionalNumber, isString, noPayload } from './emitValidators'

describe('hasId', () => {
  it('accepte un élément portant un id, même 0', () => {
    expect(hasId({ id: 12 })).toBe(true)
    expect(hasId({ id: 0 })).toBe(true)
  })

  it("refuse un élément sans id ou l'absence d'élément", () => {
    expect(hasId({})).toBe(false)
    expect(hasId(null)).toBe(false)
    expect(hasId(undefined)).toBe(false)
  })
})

describe('validateurs de valeurs émises', () => {
  it('isId / isOptionalId / isIdList', () => {
    expect(isId(3)).toBe(true)
    expect(isId('3')).toBe(false)
    expect(isOptionalId(null)).toBe(true)
    expect(isOptionalId(undefined)).toBe(false)
    expect(isIdList([1, 2])).toBe(true)
    expect(isIdList([])).toBe(true)
    expect(isIdList([1, '2'])).toBe(false)
    expect(isIdList(null)).toBe(false)
  })

  it('isOptionalNumber : nombre fini ou null', () => {
    expect(isOptionalNumber(-12.5)).toBe(true)
    expect(isOptionalNumber(null)).toBe(true)
    expect(isOptionalNumber(Number.NaN)).toBe(false)
    expect(isOptionalNumber('12')).toBe(false)
  })

  it('isString accepte le texte vide', () => {
    expect(isString('')).toBe(true)
    expect(isString(null)).toBe(false)
  })

  it('noPayload : aucun argument', () => {
    expect(noPayload()).toBe(true)
    expect(noPayload(undefined)).toBe(false)
    expect(noPayload({})).toBe(false)
  })
})
