import test from 'node:test'
import assert from 'node:assert/strict'
import {canMoveAdmissionStage} from '../src/admissionWorkflow.js'

test('admission steps move forward one at a time after a positive walk-in',()=>{
  assert.equal(canMoveAdmissionStage('Walk-in Positive','Admission Form Taken',false),true)
  assert.equal(canMoveAdmissionStage('Admission Form Taken','Admission Form Returned',false),true)
  assert.equal(canMoveAdmissionStage('Admission Form Returned','ERP & Fees Assigned',false),true)
  assert.equal(canMoveAdmissionStage('ERP & Fees Assigned','Documents Pending',false),true)
  assert.equal(canMoveAdmissionStage('Admission Form Taken','ERP & Fees Assigned',false),false)
})

test('All Done requires all documents and works from either documents-pending state',()=>{
  assert.equal(canMoveAdmissionStage('ERP & Fees Assigned','All Done',false),false)
  assert.equal(canMoveAdmissionStage('ERP & Fees Assigned','All Done',true),true)
  assert.equal(canMoveAdmissionStage('Documents Pending','All Done',false),false)
  assert.equal(canMoveAdmissionStage('Documents Pending','All Done',true),true)
})
