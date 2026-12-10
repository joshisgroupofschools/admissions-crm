import test from 'node:test'
import assert from 'node:assert/strict'
import {createWhatsAppDraft} from '../src/whatsappTemplates.js'
import {STAGES} from '../src/data.js'

const family={parent:'Anita Joshi',mobile:'9876543210'}
const students=[{name:'Aarav Joshi',grade:'Grade 2',board:'SSC'}]

test('enquiry and visit WhatsApp drafts include family, student and entered follow-up date',()=>{
 const enquiry=createWhatsAppDraft({family,students,stage:'New Lead',followUp:'2026-12-09'})
 assert.equal(enquiry.phone,'919876543210')
 assert.match(enquiry.message,/Dear Anita Joshi/)
 assert.match(enquiry.message,/Aarav Joshi \(Grade 2, SSC\)/)
 assert.match(enquiry.message,/09\/12\/2026/)
 const visit=createWhatsAppDraft({family,students,stage:'Walk-in Positive',followUp:'2026-12-09'})
 assert.match(visit.message,/Thank you for visiting Joshi's Group of Schools/)
 assert.match(visit.message,/09\/12\/2026/)
})

test('admission document draft separates received and pending documents',()=>{
 const draft=createWhatsAppDraft({family,students,stage:'Documents Pending',followUp:'2026-12-10',documentChecklist:{received:['studentBirthCertificate','childAadhaar'],notApplicable:['ageUndertaking']}})
 assert.match(draft.message,/received these documents[\s\S]*Student birth certificate, Child Aadhaar card/)
 assert.match(draft.message,/still pending[\s\S]*Parent Aadhaar card/)
 assert.doesNotMatch(draft.message,/Age consent undertaking form/)
 assert.match(draft.message,/10\/12\/2026/)
})

test('contact and admission stage drafts carry the counsellor-entered follow-up date',()=>{
 const stages=['Contacted - Seems Positive','Contacted - Seems Negative','Contacted - Undecided','Contacted - Not Answering','Not Contacted','Walk-in Positive','Walk-in Pending','Walk-in Negative - Fees Concern','Walk-in Negative - Long Distance Concern','Walk-in Negative - Other Reason','Admission Form Taken','Admission Form Returned','ERP & Fees Assigned']
 for(const stage of stages){
  const draft=createWhatsAppDraft({family,students,stage,followUp:'2026-12-11'})
  assert.match(draft.message,/11\/12\/2026/,`${stage} should use the entered date`)
  assert.match(draft.message,/Joshi's Group of Schools/,`${stage} should name the school`)
 }
})

test('every current and legacy CRM stage has a school message and applicable follow-up date',()=>{
 const noFollowUp=['Walk-in Negative','Walk-in Negative - Not Interested','Lost','All Done']
 for(const stage of STAGES){
  const draft=createWhatsAppDraft({family,students,stage,followUp:'2026-12-12',documentChecklist:{received:[],notApplicable:[]}})
  assert.match(draft.message,/Joshi's Group of Schools/,`${stage} should name the school`)
  assert.match(draft.message,/Warm regards/,`${stage} should have the school sign-off`)
  if(!noFollowUp.includes(stage))assert.match(draft.message,/12\/12\/2026/,`${stage} should include the entered follow-up date`)
 }
 const legacyNegative=createWhatsAppDraft({family,students,stage:'Walk-in Negative'})
 assert.match(legacyNegative.message,/We respect your decision/)
})

test('final admission draft welcomes the family and stages do not include internal remarks',()=>{
 const done=createWhatsAppDraft({family,students,stage:'All Done',remarks:'Internal counsellor note'})
 assert.match(done.message,/Welcome to Joshi's Group of Schools/)
 assert.doesNotMatch(done.message,/Internal counsellor note/)
})

test('portal-specific school names appear in the WhatsApp message and sign-off',()=>{
 const draft=createWhatsAppDraft({family,students,stage:'New Lead',schoolName:'Kakatiya School'})
 assert.match(draft.message,/Kakatiya School/)
 assert.match(draft.message,/Warm regards,\nKakatiya School Admissions Office/)
 assert.doesNotMatch(draft.message,/Joshi's Group of Schools/)
})

test('WhatsApp action is unavailable when the family has no usable phone number',()=>{
 const draft=createWhatsAppDraft({family:{parent:'Anita'},students,stage:'New Lead'})
 assert.equal(draft.phone,'')
})
