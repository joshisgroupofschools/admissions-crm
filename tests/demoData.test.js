import test from 'node:test'
import assert from 'node:assert/strict'
import {makeInitialData} from '../src/data.js'
import {createDemoSeed} from '../src/demoData.js'

test('demo data creates labelled enquiries, linked visits, follow-ups and admissions',()=>{
  const data=makeInitialData()
  const seed=createDemoSeed(data)

  assert.equal(seed.students.length,50)
  assert.equal(seed.families.length,35)
  assert.equal(seed.walkIns.length,8)
  assert.equal(seed.walkInMappings.length,8)
  assert.equal(seed.followUps.length,37)
  assert.equal(seed.admissions.length,14)
  assert.ok(seed.students.every(student=>student.demoRecord&&student.name.startsWith('DEMO ')))
  assert.ok(seed.families.every(family=>family.demoRecord))
  assert.ok(seed.walkIns.every(walkIn=>walkIn.demoRecord))
  assert.ok(seed.admissions.every(admission=>admission.demoRecord))
  assert.ok(seed.followUps.every(followUp=>{
    const student=seed.students.find(row=>row.id===followUp.studentId)
    return student&&student.stage!=='Lost'&&student.stage!=='All Done'
  }))
  assert.equal(new Set(seed.admissions.map(admission=>`${admission.studentId}|${admission.academicYear}`)).size,seed.admissions.length)
})
