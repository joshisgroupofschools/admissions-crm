import {makeCapacityData} from './capacityData.js'

export const GROUPS=['EUROKIDS','SSC KG','SSC 1-5','SSC 6-10','CBSE 1-5','CBSE 6-10']
export const BOARDS=['SSC','CBSE','EuroKids','Other Schools','Not Yet Decided']
export const CLASSES=['PG','Nursery','LKG','UKG','E.Jr','E.Sr',...Array.from({length:10},(_,i)=>`Grade ${i+1}`)]
export const CONTACT_STAGES=['Contacted - Seems Positive','Contacted - Seems Negative','Contacted - Undecided','Contacted - Not Answering','Not Contacted']
export const WALK_IN_STAGES=['Walk-in Positive','Walk-in Negative - Not Interested','Walk-in Negative - Fees Concern','Walk-in Negative - Long Distance Concern','Walk-in Negative - Other Reason']
export const LEGACY_WALK_IN_STAGES=['Walk-in Pending','Walk-in Negative','Walk-in Fees Concern','Walk-in Other Issue']
// A concern remains an active lead. Only an explicit "not interested" result
// closes the record and removes the need for another follow-up.
export const WALKIN_LOST_STAGES=['Lost','Walk-in Negative - Not Interested']
export const STAGES=['New Lead',...CONTACT_STAGES,'Positive',...WALK_IN_STAGES,...LEGACY_WALK_IN_STAGES,'Admission Form Taken','Admission Form Returned','ERP & Fees Assigned','Documents Pending','All Done','Lost']
export const ADMISSION_STAGES=['Admission Form Taken','Admission Form Returned','ERP & Fees Assigned','Documents Pending','All Done']
export const WALK_IN_OUTCOMES=['Positive','Negative - Not Interested','Negative - Fees Concern','Negative - Long Distance Concern','Negative - Other Reason','Pending','Negative','Fees Concern','Other Issue']
export const walkInStageFor=outcome=>({'Positive':'Walk-in Positive','Negative':'Walk-in Negative','Negative - Not Interested':'Lost','Walk-in Negative - Not Interested':'Lost','Negative - Fees Concern':'Walk-in Negative - Fees Concern','Negative - Long Distance Concern':'Walk-in Negative - Long Distance Concern','Negative - Other Reason':'Walk-in Negative - Other Reason','Fees Concern':'Walk-in Fees Concern','Other Issue':'Walk-in Other Issue','Pending':'Walk-in Pending'}[outcome]||'Walk-in Pending')
export const walkInLossReason=outcome=>outcome==='Negative - Not Interested'?'Not Interested':outcome==='Negative - Fees Concern'?'Fees Concern':outcome==='Negative - Long Distance Concern'?'Distance Concern':outcome==='Negative - Other Reason'?'Others':''
export const SOURCES=['Call','SMS','WhatsApp','Social Media','Reference','Direct Walk-in']
export const HEARD_SOURCES=['Word of Mouth','Social Media','Banners / Flex','Referred by Parent / Staff']
export const LOSS_REASONS=['Not Interested','Fees Concern','Distance Concern','Joined Other School','Relocated','Others']
export const FORMALITY_STAGES=['Admission Form Taken','Admission Form Returned','ERP & Fees Assigned','Documents Pending','All Done']
export const ADMISSION_DOCUMENTS=[
 {id:'studentBirthCertificate',label:'Student birth certificate'},
 {id:'childAadhaar',label:'Child Aadhaar card'},
 {id:'parentAadhaar',label:'Parent Aadhaar card'},
 {id:'recordSheetTc',label:'Record sheet / Transfer Certificate'},
 {id:'bonafide',label:'Bonafide certificate'},
 {id:'pen',label:'PEN number'},
 {id:'ageUndertaking',label:'Age consent undertaking form',optional:true},
 {id:'casteCertificate',label:'Caste certificate',optional:true},
]
export const emptyDocumentChecklist=()=>({received:[],notApplicable:[]})
export const hasCompleteDocuments=checklist=>ADMISSION_DOCUMENTS.every(document=>(checklist?.received||[]).includes(document.id)||(document.optional&&(checklist?.notApplicable||[]).includes(document.id)))
export const isAdmissionStage=stage=>ADMISSION_STAGES.includes(stage)

export function normalizeBoard(board){const value=String(board||'').trim().toLowerCase().replace(/[\u2013\u2014\u2212]/g,'-');if(value==='eurokids'||value==='euro kids')return'EuroKids';if(value==='ssc')return'SSC';if(value==='cbse')return'CBSE';if(value==='not yet decided'||!value)return'Not Yet Decided';return board}
export function normalizeGroupName(group){return String(group||'').replace(/[\u2013\u2014\u2212]/g,'-').replace(/\s+/g,' ').trim().toLowerCase()}
export function boardIdentity(board,groups=[]){if(normalizeBoard(board)!=='Other Schools')return normalizeBoard(board);const group=Array.isArray(groups)?groups[0]:groups;return group?String(group).toUpperCase():'Other Schools'}
export function studentMatchesBoard(student,selected){if(!selected)return true;const name=String(selected).trim().toUpperCase();if(name==='KAKATIYA SCHOOL'||name==='SRI GAYATRI SCHOOL')return normalizeBoard(student.board)==='Other Schools'&&(student.groups||[]).some(group=>normalizeGroupName(group)===normalizeGroupName(name));return normalizeBoard(student.board)===normalizeBoard(selected)}
export function groupFor(board,grade,selectedGroup=''){
 board=normalizeBoard(board)
 if(board==='Not Yet Decided')return[]
 if(board==='Other Schools')return selectedGroup?[selectedGroup]:[]
 const early=['PG','PG-2','Nursery','Nursery-2','LKG','UKG','E.Jr','E.Jr-2','E.Sr','E.Sr-2'].includes(grade)
 if(early){if(board==='EuroKids')return ['EUROKIDS'];if(board==='SSC')return ['SSC KG'];return[]}
 const n=Number(String(grade||'').replace('Grade ',''));if(!n)return[]
 if(n<=5)return board==='SSC'?['SSC 1-5']:board==='CBSE'?['CBSE 1-5']:[]
 return board==='SSC'?['SSC 6-10']:board==='CBSE'?['CBSE 6-10']:[]
}

export function formalitiesStage(student){return isAdmissionStage(student.stage)?student.stage:FORMALITY_STAGES.includes(student.formalitiesStage)?student.formalitiesStage:'Admission Form Taken'}
export function localDateISO(date=new Date()){const y=date.getFullYear(),m=String(date.getMonth()+1).padStart(2,'0'),d=String(date.getDate()).padStart(2,'0');return`${y}-${m}-${d}`}
export function todayISO(){return localDateISO()}

export function makeInitialData(){return{academicYears:[],families:[],students:[],walkIns:[],walkInMappings:[],followUps:[],admissions:[],retention:[],retentionHistory:[],promotionHistory:[],capacityPlan:makeCapacityData(),capacityRemarks:{},settings:{year:'2027-28',targets:{},seats:{},capacities:{},rooms:{},heardSources:[...HEARD_SOURCES],documents:['Birth certificate','Previous school record','Photographs','Aadhaar copy']}}}
