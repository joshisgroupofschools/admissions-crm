import test from 'node:test'
import assert from 'node:assert/strict'
import {ageOn,displayDob,maskDobInput,toISODate} from '../src/date.js'
import {ADMISSION_DOCUMENTS,emptyDocumentChecklist,hasCompleteDocuments} from '../src/data.js'

test('DOB accepts and displays dd/mm/yyyy while validating real calendar dates',()=>{
 assert.equal(toISODate('05/12/2018'),'2018-12-05')
 assert.equal(displayDob('2018-12-05'),'05/12/2018')
 assert.equal(toISODate('31/02/2018'),'')
 assert.equal(toISODate('5/12/2018'),'2018-12-05')
 assert.equal(maskDobInput('05122018'),'05/12/2018')
})

test('DOB age calculations use the requested cutoff dates',()=>{
 assert.equal(ageOn('31/03/2018','2027-03-31'),'9y 0m 0d')
 assert.equal(ageOn('01/04/2018','2027-03-31'),'8y 11m 30d')
 assert.equal(ageOn('01/09/2018','2027-08-31'),'8y 11m 30d')
 assert.equal(ageOn('01/01/2028','2027-08-31'),'')
})

test('All Done document gate requires required documents and allows optional items to be marked not applicable',()=>{
 const checklist=emptyDocumentChecklist()
 assert.equal(hasCompleteDocuments(checklist),false)
 checklist.received=ADMISSION_DOCUMENTS.filter(item=>!item.optional).map(item=>item.id)
 checklist.notApplicable=ADMISSION_DOCUMENTS.filter(item=>item.optional).map(item=>item.id)
 assert.equal(hasCompleteDocuments(checklist),true)
})
