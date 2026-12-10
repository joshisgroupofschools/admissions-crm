import test from 'node:test'
import assert from 'node:assert/strict'
import {matchesEnquirySearch} from '../src/recordFilters.js'

const student={name:'Aarav Kumar',grade:'Grade 3',board:'CBSE',group:'CBSE 1-5',groups:['CBSE 1-5'],source:'Call',heard:['Word of Mouth'],previousSchool:'Little Stars',remarks:'Call back next week',stage:'Contacted - Seems Positive'}
const family={parent:'Ravi Kumar',mobile:'9876543210',mobile2:'9123456780'}

test('enquiry search matches student, family, phone, previous school, and notes',()=>{
  for(const query of ['aarav','Ravi Kumar','9876 543 210','Little Stars','next week','Word of Mouth','Contacted - Seems Positive']){
    assert.equal(matchesEnquirySearch(student,family,query),true,`expected to match ${query}`)
  }
})

test('enquiry search is case-insensitive and requires every query word',()=>{
  assert.equal(matchesEnquirySearch(student,family,'AARAV cbse'),true)
  assert.equal(matchesEnquirySearch(student,family,'Aarav nonexistent'),false)
  assert.equal(matchesEnquirySearch(student,family,'987-654-3210'),true)
})

test('empty search matches every enquiry',()=>{
  assert.equal(matchesEnquirySearch(student,family,'   '),true)
})
