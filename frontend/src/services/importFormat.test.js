import { describe, expect, it } from 'vitest'
import { decodeFileHead, detectImportFormat, importFormatLabel, isImportableFormat, readImportFormat } from './importFormat'

const bytes = (...values) => new Uint8Array(values)
const utf8 = text => new TextEncoder().encode(text)

describe('detectImportFormat', () => {
  it('reconnaît un QIF à ses en-têtes de section, quelle que soit la casse ou l’indentation', () => {
    expect(detectImportFormat('!Type:Bank\nD01/12/2026\nT-12.50\nPCarrefour\n^\n')).toBe('qif')
    expect(detectImportFormat('!type:CCard\r\nD01/12/2026\r\n')).toBe('qif')
    expect(detectImportFormat('﻿  !Option:AutoSwitch\n!Account\nNCompte\n^\n')).toBe('qif')
  })

  it('lit comme un CSV tout autre texte : export HomeBank, relevé bancaire', () => {
    expect(detectImportFormat('date;paymode;info;payee;memo;amount;category;tags\n01-12-26;0;;Carrefour;;-12,50;;')).toBe('csv')
    expect(detectImportFormat('Compte courant n°123\n\nDate;Libellé;Débit;Crédit\n01/12/2026;CB CARREFOUR;12,50;\n')).toBe('csv')
  })

  it('un « ! » ailleurs qu’en début de ligne, ou suivi d’autre chose, ne fait pas un QIF', () => {
    expect(detectImportFormat('Date;Libellé;Montant\n01/12/2026;Promo !Type:Bank;-3\n')).toBe('csv')
    expect(detectImportFormat('Date;Libellé;Montant\n!Attention;x;1\n')).toBe('csv')
  })

  it('repère un relevé OFX et un fichier non textuel', () => {
    expect(detectImportFormat('OFXHEADER:100\nDATA:OFXSGML\n<OFX>')).toBe('ofx')
    expect(detectImportFormat('<?xml version="1.0"?>\n<?OFX OFXHEADER="200"?>\n<OFX>')).toBe('ofx')
    expect(detectImportFormat('%PDF-1.7\n%âãÏÓ')).toBe('binary')
    expect(detectImportFormat('PK\u0003\u0004\u0014\u0000\u0006\u0000')).toBe('binary')
    expect(detectImportFormat('ÐÏ\u0011à\u0000\u0000')).toBe('binary')
  })
})

describe('decodeFileHead', () => {
  it('décode l’UTF-16 annoncé par sa marque d’ordre des octets, comme le backend', () => {
    // « !T » en UTF-16LE puis UTF-16BE.
    expect(decodeFileHead(bytes(0xFF, 0xFE, 0x21, 0x00, 0x54, 0x00))).toBe('!T')
    expect(decodeFileHead(bytes(0xFE, 0xFF, 0x00, 0x21, 0x00, 0x54))).toBe('!T')
  })

  it('décode l’UTF-8 ; un octet Windows-1252 isolé ne gêne pas la détection', () => {
    expect(decodeFileHead(utf8('Libellé'))).toBe('Libellé')
    const windows1252 = bytes(...utf8('!Type:Bank\nPPr'), 0xE9, ...utf8('l\n'))
    expect(detectImportFormat(decodeFileHead(windows1252))).toBe('qif')
  })
})

describe('readImportFormat', () => {
  it('lit le début du fichier et en détecte le format', async () => {
    expect(await readImportFormat(new Blob(['!Type:Bank\nD01/12/2026\n^\n']))).toBe('qif')
    expect(await readImportFormat(new Blob(['Date;Libellé;Montant\n']))).toBe('csv')
  })
})

describe('isImportableFormat / importFormatLabel', () => {
  it('seuls CSV et QIF sont importables', () => {
    expect(['csv', 'qif'].every(isImportableFormat)).toBe(true)
    expect(['ofx', 'binary', null].some(isImportableFormat)).toBe(false)
    expect(importFormatLabel('qif')).toBe('QIF')
    expect(importFormatLabel('csv')).toBe('CSV')
  })
})
