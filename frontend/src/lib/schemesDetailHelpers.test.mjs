import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'

const helpers = await import(
  pathToFileURL(path.resolve('dist-test/lib/schemesDetailHelpers.js')).href,
)

test('stage action eligibility follows backend status rules', () => {
  assert.deepEqual(
    helpers.getEligibleStageActions(
      { status: 'NOT_STARTED', is_removed: false },
      true,
    ),
    ['START'],
  )
  assert.deepEqual(
    helpers.getEligibleStageActions(
      { status: 'IN_PROGRESS', is_removed: false },
      true,
    ),
    ['END', 'END_AND_NEXT'],
  )
  assert.deepEqual(
    helpers.getEligibleStageActions(
      { status: 'COMPLETED', is_removed: false },
      true,
    ),
    [],
  )
  assert.deepEqual(
    helpers.getEligibleStageActions(
      { status: 'NOT_STARTED', is_removed: true },
      true,
    ),
    [],
  )
  assert.deepEqual(
    helpers.getEligibleStageActions(
      { status: 'IN_PROGRESS', is_removed: false },
      false,
    ),
    [],
  )
})

test('role permissions enforce contractor-only stage actions and contractor-supervisor early close', () => {
  assert.equal(helpers.canMutateStages('VIEWER'), false)
  assert.equal(helpers.canMutateStages('ADMIN'), false)
  assert.equal(helpers.canMutateStages('CLIENT_SUPERVISOR'), false)
  assert.equal(helpers.canMutateStages('IMPORT_OPERATOR'), false)
  assert.equal(helpers.canMutateStages('CONTRACTOR_USER'), true)
  assert.equal(helpers.canMutateStages('CONTRACTOR_SUPERVISOR'), true)

  assert.equal(helpers.canEarlyCloseScheme('ADMIN'), false)
  assert.equal(helpers.canEarlyCloseScheme('CLIENT_SUPERVISOR'), false)
  assert.equal(helpers.canEarlyCloseScheme('CONTRACTOR_SUPERVISOR'), true)
  assert.equal(helpers.canEarlyCloseScheme('CONTRACTOR_USER'), false)
  assert.equal(helpers.canEarlyCloseScheme('IMPORT_OPERATOR'), false)
  assert.equal(helpers.canEarlyCloseScheme('VIEWER'), false)
})

test('read-only or closed assignments are never mutable', () => {
  const openScheme = { lifecycle_status: 'OPEN' }
  const closedScheme = { lifecycle_status: 'CLOSED' }
  const openAsgn = { is_read_only: false, status: 'OPEN' }
  const priorAsgn = { is_read_only: true, status: 'CLOSED' }

  assert.equal(
    helpers.isAssignmentMutable(openScheme, openAsgn, 'CONTRACTOR_USER'),
    true,
  )
  assert.equal(
    helpers.isAssignmentMutable(openScheme, openAsgn, 'CONTRACTOR_SUPERVISOR'),
    true,
  )
  assert.equal(helpers.isAssignmentMutable(openScheme, openAsgn, 'ADMIN'), false)
  assert.equal(helpers.isAssignmentMutable(openScheme, openAsgn, 'VIEWER'), false)
  assert.equal(
    helpers.isAssignmentMutable(openScheme, priorAsgn, 'CONTRACTOR_SUPERVISOR'),
    false,
  )
  assert.equal(
    helpers.isAssignmentMutable(closedScheme, openAsgn, 'CONTRACTOR_SUPERVISOR'),
    false,
  )
})

test('textDir detects Arabic RTL vs English LTR', () => {
  assert.equal(helpers.textDir('وصول أمر العمل'), 'rtl')
  assert.equal(helpers.textDir('SCH-2026-04182'), 'ltr')
  assert.equal(helpers.textDir(null), 'ltr')
})
