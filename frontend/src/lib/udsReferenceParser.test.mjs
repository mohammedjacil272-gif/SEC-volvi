import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import * as XLSX from 'xlsx'

const parser = await import(
  pathToFileURL(path.resolve('dist-test/lib/udsReferenceParser.js')).href,
)

function buildSyntheticWorkbookBuffer({ includeTrailingOrphan = false } = {}) {
  const ws = XLSX.utils.aoa_to_sheet([])
  // Row 1: duplicate Arabic header "وصف الرمز"
  XLSX.utils.sheet_add_aoa(
    ws,
    [['وصف الرمز', 'الرمز', null, null, 'وصف الرمز', 'رمز الاجراء']],
    { origin: 'A1' },
  )
  // Row 2: Scheme Type 801 in A2:B2 (405 intentionally omitted)
  XLSX.utils.sheet_add_aoa(ws, [['تركيب عداد ايصال سريع 801', 801]], {
    origin: 'A2',
  })
  // Row 2..3: Stages 154 and 160 in E2:F3 (101 intentionally omitted, \u200B in 154)
  XLSX.utils.sheet_add_aoa(
    ws,
    [
      ['تسليم\u200B أمر عمل للمقاول   ', 154],
      ['أشعار المستودع بصرف المواد', 160],
    ],
    { origin: 'E2' },
  )

  // Row 59..60: Normal block 801 (merged A59:A60)
  XLSX.utils.sheet_add_aoa(
    ws,
    [
      [801, 'وصول أمر العمل', 101],
      [null, 'تسليم أمر عمل للمقاول', 154],
    ],
    { origin: 'A59' },
  )

  // Row 119: Unmerged leading stage 101 before merged block 405 (A120:A121)
  XLSX.utils.sheet_add_aoa(
    ws,
    [
      [null, 'وصول أمر العمل', 101],
      [405, 'تسليم أمر عمل للمقاول', 154],
      [null, 'أشعار المستودع بصرف المواد', 160],
    ],
    { origin: 'A119' },
  )

  if (includeTrailingOrphan) {
    XLSX.utils.sheet_add_aoa(ws, [[null, 'صف يتيم', 999]], { origin: 'A125' })
  }

  ws['!merges'] = [
    { s: { r: 58, c: 0 }, e: { r: 59, c: 0 } },
    { s: { r: 116, c: 0 }, e: { r: 117, c: 2 } },
    { s: { r: 119, c: 0 }, e: { r: 120, c: 0 } },
  ]

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1')
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' })
  return buf
}

test('attaches unmerged leading stage row 119 to scheme type 405 and preserves A2:B22 discrepancy warning', () => {
  const result = parser.parseUdsReferenceWorkbook(buildSyntheticWorkbookBuffer())

  const errors = result.issues.filter((i) => i.severity === 'error')
  assert.equal(errors.length, 0)

  const tpl405 = result.templates.find((t) => t.schemeTypeCode === '405')
  assert.ok(tpl405, 'Template 405 should be parsed')
  assert.equal(tpl405.startRow, 119)
  assert.equal(tpl405.endRow, 121)
  assert.deepEqual(
    tpl405.stages.map((s) => [s.sequenceOrder, s.stageCode, s.stageName]),
    [
      [1, '101', 'وصول أمر العمل'],
      [2, '154', 'تسليم أمر عمل للمقاول'],
      [3, '160', 'أشعار المستودع بصرف المواد'],
    ],
  )

  const tpl801 = result.templates.find((t) => t.schemeTypeCode === '801')
  assert.ok(tpl801, 'Unrelated template 801 should remain intact')
  assert.equal(tpl801.stages.length, 2)

  const missingFromTopWarning = result.issues.find(
    (i) => i.category === 'AMBIGUOUS_MAPPING' && i.code === '405',
  )
  assert.ok(
    missingFromTopWarning,
    'Should preserve 405 absence from A2:B22 as a separate AMBIGUOUS_MAPPING warning',
  )
})

test('still reports INVALID_SEQUENCE error for genuine orphan rows not followed by a scheme block', () => {
  const result = parser.parseUdsReferenceWorkbook(
    buildSyntheticWorkbookBuffer({ includeTrailingOrphan: true }),
  )
  const errors = result.issues.filter(
    (i) => i.severity === 'error' && i.category === 'INVALID_SEQUENCE',
  )
  assert.equal(errors.length, 1)
  assert.equal(errors[0].rowNumber, 125)
})

test('parses actual Arabic UDS workbook with 405 starting at row 119 and zero errors', (t) => {
  const realPath = String.raw`C:\Users\Sheikh Wahid\Downloads\09-09-2026رموز اوامر العمل بنظام التوزيع الموحد.xlsx`
  if (!fs.existsSync(realPath)) {
    t.skip('Real UDS workbook not found at Downloads path')
    return
  }

  const raw = fs.readFileSync(realPath)
  const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
  const result = parser.parseUdsReferenceWorkbook(ab)

  const errors = result.issues.filter((i) => i.severity === 'error')
  assert.equal(errors.length, 0)
  assert.equal(result.templates.length, 22)

  const tpl405 = result.templates.find((tpl) => tpl.schemeTypeCode === '405')
  assert.ok(tpl405)
  assert.equal(tpl405.startRow, 119)
  assert.equal(tpl405.endRow, 141)
  assert.equal(tpl405.stages.length, 23)
  assert.equal(tpl405.stages[0].sequenceOrder, 1)
  assert.equal(tpl405.stages[0].stageCode, '101')
  assert.equal(tpl405.stages[0].stageName, 'وصول أمر العمل')
  assert.equal(tpl405.stages[1].sequenceOrder, 2)
  assert.equal(tpl405.stages[1].stageCode, '154')

  const tpl801 = result.templates.find((tpl) => tpl.schemeTypeCode === '801')
  assert.ok(tpl801)
  assert.equal(tpl801.stages.length, 15)
  assert.equal(tpl801.stages[0].stageCode, '101')
})
