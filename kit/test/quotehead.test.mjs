// Email quote header detection (lib/quotehead.mjs): single-line and wrapped reply headers in any language,
// and Outlook-style header blocks above unquoted replies.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { outlookHeadAt, quoteHeadAt } from '../lib/quotehead.mjs'

test('quoteHeadAt: detects single-line quote headers in multiple languages right above quoted text', () => {
  const cases = [
    ['On Mon, Dec 14, 2026 at 10:15 AM Jane Weber <jane@example.com> wrote:', '> Hello'],
    ['Le lun. 14 déc. 2026 à 10:15, Jane Weber <jane@example.com> a écrit :', '', '> Bonjour'],
    ['El lun, 14 dic 2026 a las 10:15, Jane (<jane@example.com>) escribió:', '> Hola'],
    ['2026年12月14日 10:15 Jane Weber <jane@example.com>:', '> こんにちは'],
  ]
  for (const lines of cases) {
    assert.equal(quoteHeadAt(lines, 0), 1, lines[0])
  }
})

test('quoteHeadAt: detects 2-line wrapped headers when split inside or right before the address', () => {
  const splitBeforeAddress = [
    'On Mon, Dec 14, 2026 at 10:15 AM Jane Weber',
    '<jane@example.com> wrote:',
    '> Quoted body',
  ]
  const splitInsideAddress = [
    'On Mon, Dec 14, 2026 at 10:15 AM Jane Weber <',
    'jane@example.com> wrote:',
    '> Quoted body',
  ]
  assert.equal(quoteHeadAt(splitBeforeAddress, 0), 2)
  assert.equal(quoteHeadAt(splitInsideAddress, 0), 2)
})

test('quoteHeadAt: ignores lines that are already quoted, lack a date/address/colon, or have no quote below', () => {
  // Already quoted
  assert.equal(quoteHeadAt(['> On Dec 14, 2026 Jane <jane@example.com> wrote:', '> Hi'], 0), 0)
  // Missing date/digits outside the email address
  assert.equal(quoteHeadAt(['Jane Weber <jane99@example.com> wrote:', '> Hi'], 0), 0)
  // Missing trailing colon
  assert.equal(quoteHeadAt(['On Dec 14, 2026 Jane <jane@example.com> wrote', '> Hi'], 0), 0)
  // No ">" line below
  assert.equal(quoteHeadAt(['On Dec 14, 2026 Jane <jane@example.com> wrote:', 'Plain reply'], 0), 0)
  // User's own line with colon before a standalone header (must not merge into a 2-line header)
  const ownSentence = [
    'Ask Ada <ada@example.com>:',
    'On Dec 14, 2026 Bob <bob@example.com> wrote:',
    '> Hi',
  ]
  assert.equal(quoteHeadAt(ownSentence, 0), 0)
  assert.equal(quoteHeadAt(ownSentence, 1), 1)
  // Overly long line (> 400 chars)
  const tooLong = [`On Dec 14, 2026 ${'a'.repeat(390)} <jane@example.com> wrote:`, '> Hi']
  assert.equal(quoteHeadAt(tooLong, 0), 0)
})

test('outlookHeadAt: detects Outlook header blocks across languages, blank lines, and multi-line recipients', () => {
  const english = [
    'From: Jane Weber <jane@example.com>',
    'Sent: Monday, December 14, 2026 10:15 AM',
    'To: Ankit <ankit@example.com>',
    'Subject: Re: Project update',
    '',
    'Original message body',
  ]
  const frenchWithBlankLines = [
    'De : Jane Weber <jane@example.com>',
    '',
    'Envoyé : lundi 14 décembre 2026 10:15',
    '',
    'À : Ankit <ankit@example.com>',
    '',
    'Objet : Mise à jour',
  ]
  const japanese = [
    '差出人: Jane Weber <jane@example.com>',
    '送信日時: 2026年12月14日 10:15',
    '宛先: Ankit <ankit@example.com>',
    '件名： テスト',
  ]
  const multiRecipient = [
    'From: Jane Weber <jane@example.com>',
    'Sent: 14. joulukuuta 2026 10.15',
    'To: First <one@example.com>,',
    '    Second <two@example.com>',
    'Cc: Third <three@example.com>',
  ]
  assert.equal(outlookHeadAt(english, 0), true)
  assert.equal(outlookHeadAt(frenchWithBlankLines, 0), true)
  assert.equal(outlookHeadAt(japanese, 0), true)
  assert.equal(outlookHeadAt(multiRecipient, 0), true)
})

test('outlookHeadAt: rejects incomplete blocks, missing dates/addresses, or unlabelled continuation lines', () => {
  // Missing year + time in Sent field
  assert.equal(outlookHeadAt([
    'From: Jane <jane@example.com>',
    'Sent: Yesterday',
    'To: Ankit <ankit@example.com>',
    'Subject: Hi',
  ], 0), false)

  // Missing recipient address in To field
  assert.equal(outlookHeadAt([
    'From: Jane <jane@example.com>',
    'Sent: 2026-12-14 10:15',
    'To: Ankit',
    'Subject: Hi',
  ], 0), false)

  // Stops at 3 fields without a 4th field (Cc/Subject)
  assert.equal(outlookHeadAt([
    'From: Jane <jane@example.com>',
    'Sent: 2026-12-14 10:15',
    'To: Ankit <ankit@example.com>',
  ], 0), false)

  // Non-address continuation line before next field
  assert.equal(outlookHeadAt([
    'From: Jane <jane@example.com>',
    'Sent: 2026-12-14 10:15',
    'To: Ankit <ankit@example.com>',
    'Plain body text instead of Subject:',
  ], 0), false)
})