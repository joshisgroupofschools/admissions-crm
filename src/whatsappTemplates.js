import {ADMISSION_DOCUMENTS} from './data.js'
import {normalizeMobile} from './mobile.js'

const dateForMessage=value=>{
 if(!value)return ''
 const match=String(value).match(/^(\d{4})-(\d{2})-(\d{2})/)
 if(!match)return String(value)
 return `${match[3]}/${match[2]}/${match[1]}`
}

function whatsappNumber(value){
 let digits=normalizeMobile(value).replace(/\D/g,'')
 if(digits.length===11&&digits.startsWith('0'))digits=digits.slice(1)
 if(digits.length===10)return `91${digits}`
 if(digits.length===12&&digits.startsWith('91'))return digits
 return ''
}

const studentNames=students=>(students||[]).map(student=>`${student.name||'Student'} (${student.grade||'class not recorded'}${student.board?`, ${student.board}`:''})`).join(', ')

export function createWhatsAppDraft({family={},students=[],stage='New Lead',followUp='',documentChecklist={}}){
 const name=String(family.parent||family.fatherName||'Parent').trim()||'Parent'
 const learners=studentNames(students)||'your child'
 const date=dateForMessage(followUp)
 const next=date?` As discussed, we will follow up on ${date}.`:''
 const opening=`Dear ${name},`
 let body

 if(stage==='New Lead')body=`Thank you for enquiring about admissions at Joshi's Vidyaniketan for ${learners}. We have received your enquiry.${next}`
 else if(stage==='Walk-in Pending')body=`Thank you for visiting Joshi's Vidyaniketan and enquiring about ${learners}. We have noted your visit.${next}`
 else if(stage==='Contacted - Seems Positive'||stage==='Positive')body=`Thank you for speaking with us about ${learners}. We are glad to hear you are interested in Joshi's Vidyaniketan.${next}`
 else if(stage==='Contacted - Seems Negative')body=`Thank you for speaking with us about ${learners}. We have noted your feedback. Please contact us if we can answer any questions.${next}`
 else if(stage==='Contacted - Undecided')body=`Thank you for speaking with us about ${learners}. Please take the time you need. We are happy to answer any questions.${next}`
 else if(stage==='Contacted - Not Answering'||stage==='Not Contacted')body=`We tried to reach you regarding your enquiry for ${learners}. Please call or message us when convenient.${next}`
 else if(stage==='Walk-in Positive'||stage==='Walk-in Pending')body=`Thank you for visiting Joshi's Vidyaniketan to discuss admission for ${learners}. We are glad you could visit.${next}`
 else if(stage.startsWith('Walk-in Negative - Not Interested')||stage==='Walk-in Negative'||stage==='Lost')body=`Thank you for visiting Joshi's Vidyaniketan and considering our school for ${learners}. We respect your decision. If your plans change, please feel welcome to contact us.`
 else if(stage.includes('Fees Concern'))body=`Thank you for visiting Joshi's Vidyaniketan and sharing your fee concerns about ${learners}. We have noted them and will be happy to discuss any questions.${next}`
 else if(stage.includes('Long Distance Concern'))body=`Thank you for visiting Joshi's Vidyaniketan and sharing your travel concern for ${learners}. We have noted it.${next}`
 else if(stage.includes('Other Reason')||stage==='Walk-in Other Issue')body=`Thank you for visiting Joshi's Vidyaniketan and sharing your concern about ${learners}. We have noted it and will be happy to help where we can.${next}`
 else if(stage==='Admission Form Taken')body=`We have received the admission form for ${learners}. Thank you for choosing Joshi's Vidyaniketan. We will follow up on the next step${date?` on ${date}`:''}.`
 else if(stage==='Admission Form Returned')body=`We have received the returned admission form for ${learners}. Thank you. We will follow up on the next step${date?` on ${date}`:''}.`
 else if(stage==='ERP & Fees Assigned')body=`The ERP and fee details for ${learners} have been assigned. Please contact the school if you need help. We will follow up${date?` on ${date}`:''}.`
 else if(stage==='Documents Pending'){
  const received=new Set(documentChecklist.received||[]),notApplicable=new Set(documentChecklist.notApplicable||[])
  const receivedNames=ADMISSION_DOCUMENTS.filter(document=>received.has(document.id)).map(document=>document.label)
  const missingNames=ADMISSION_DOCUMENTS.filter(document=>!received.has(document.id)&&!notApplicable.has(document.id)).map(document=>`${document.label}${document.optional?' (if applicable)':''}`)
  const receivedText=receivedNames.length?receivedNames.join(', '):'None recorded yet'
  body=missingNames.length?`We have received these documents for ${learners}: ${receivedText}.\n\nThese documents are still pending: ${missingNames.join(', ')}.\n\nPlease submit the pending documents as early as possible so we can complete the admission. We will follow up${date?` on ${date}`:''}.`:`All required documents for ${learners} have been received. The admission formalities are complete. Welcome to Joshi's Vidyaniketan! We look forward to being part of your child's learning journey.`
 }else if(stage==='All Done')body=`The admission formalities for ${learners} are complete. Welcome to Joshi's Vidyaniketan! We look forward to being part of your child's learning journey.`
 else body=`Thank you for speaking with Joshi's Vidyaniketan about ${learners}. We have noted your update.${next}`

 const message=`${opening}\n\n${body}\n\nWarm regards,\nJoshi's Vidyaniketan Admissions Office`
 return{parent:name,students:learners,stage,phone:whatsappNumber(family.mobile||family.mobile2),message}
}
