import test from 'node:test'
import assert from 'node:assert/strict'
import {compareEnquiryRows,enquirySortState,enquirySortValue} from '../src/enquirySort.js'

test('enquiry sort choices map to working columns and directions',()=>{
  assert.deepEqual(enquirySortState('latest'),{key:'date',direction:'desc'})
  assert.deepEqual(enquirySortState('oldest'),{key:'date',direction:'asc'})
  assert.deepEqual(enquirySortState('followup-early'),{key:'followUp',direction:'asc'})
  assert.deepEqual(enquirySortState('followup-late'),{key:'followUp',direction:'desc'})
  assert.deepEqual(enquirySortState('name'),{key:'student',direction:'asc'})
  assert.deepEqual(enquirySortState('class'),{key:'grade',direction:'asc'})
  assert.deepEqual(enquirySortState('stage'),{key:'stage',direction:'asc'})
})

test('sorting a table column keeps the sort control in sync when that column has a named option',()=>{
  assert.equal(enquirySortValue({key:'date',direction:'asc'}),'oldest')
  assert.equal(enquirySortValue({key:'followUp',direction:'asc'}),'followup-early')
  assert.equal(enquirySortValue({key:'board',direction:'desc'}),'custom')
})

test('follow-up sorting keeps unscheduled records last in either direction',()=>{
  const early={followUp:'2026-12-01'},late={followUp:'2026-12-10'},missing={followUp:''}
  const get=(row,key)=>row[key]||''
  assert.deepEqual([early,late,missing].sort((a,b)=>compareEnquiryRows(a,b,enquirySortState('followup-early'),get)),[early,late,missing])
  assert.deepEqual([early,late,missing].sort((a,b)=>compareEnquiryRows(a,b,enquirySortState('followup-late'),get)),[late,early,missing])
})
