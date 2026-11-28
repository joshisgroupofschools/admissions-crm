import {createId} from './services/idService.js'
import {ADMISSION_STAGES,CLASSES,CONTACT_STAGES,HEARD_SOURCES,SOURCES,groupFor,localDateISO} from './data.js'

const WALK_IN_CASES=[
  {outcome:'Positive',stage:'Walk-in Positive'},
  {outcome:'Pending',stage:'Walk-in Pending'},
  {outcome:'Negative - Fees Concern',stage:'Walk-in Negative - Fees Concern',lossReason:'Fees Concern'},
  {outcome:'Negative - Long Distance Concern',stage:'Walk-in Negative - Long Distance Concern',lossReason:'Distance Concern'},
  {outcome:'Negative - Other Reason',stage:'Walk-in Negative - Other Reason',lossReason:'Others'},
  {outcome:'Negative - Not Interested',stage:'Lost',lossReason:'Not Interested'},
  {outcome:'Positive',stage:'Walk-in Positive'},
  {outcome:'Pending',stage:'Walk-in Pending'},
]
const EARLY_EURO=['PG','PG-2','Nursery','Nursery-2','LKG','E.Jr','E.Jr-2','E.Sr','E.Sr-2']
const EARLY_SSC=['PG','Nursery','LKG','UKG']
const FIRST_NAMES=['Aanya','Vivaan','Anaya','Arjun','Diya','Kabir','Meera','Ishaan','Kiara','Reyansh','Sara','Aarav','Myra','Advait','Tara','Rohan','Ira','Dev','Naira','Neil']
const LAST_NAMES=['Shah','Mehta','Patel','Joshi','Rao','Kapoor','Nair','Desai','Iyer','Kulkarni']

function addDays(date,amount){const next=new Date(`${date}T12:00:00`);next.setDate(next.getDate()+amount);return localDateISO(next)}
function classBoard(index){
  if(index%5===0){const grade=EARLY_EURO[(index*3)%EARLY_EURO.length];return{grade,board:'EuroKids'}}
  if(index%5===1){const grade=EARLY_SSC[(index*2)%EARLY_SSC.length];return{grade,board:'SSC'}}
  const number=(index*7)%10+1,board=index%2?'SSC':'CBSE'
  return{grade:`Grade ${number}`,board}
}

export function createDemoSeed(existingData,{count=50}={}){
  const today=localDateISO(),familyCount=Math.ceil(count/2)+(count>20?10:0),families=Array.from({length:familyCount},(_,index)=>{
    const mobile=String(9000000000+index)
    return{id:createId('FAM'),demoRecord:true,parent:`DEMO Family ${String(index+1).padStart(2,'0')}`,fatherName:`DEMO Family ${String(index+1).padStart(2,'0')}`,occupation:'Demo occupation',reasonForChoosing:'Synthetic CRM practice record',mobile,mobile2:'',heard:[HEARD_SOURCES[index%HEARD_SOURCES.length]]}
  })
  const students=[],walkIns=[],walkInMappings=[],followUps=[],admissions=[]
  const admissionStart=Math.max(0,Math.floor(count*.52)),walkInStart=Math.max(0,admissionStart-8),lostStart=Math.max(0,count-10)
  for(let index=0;index<count;index++){
    const familyIndex=index<Math.ceil(count*.4)?index:Math.ceil(count*.4)+Math.floor((index-Math.ceil(count*.4))/2)
    const family=families[familyIndex]
    const {grade,board}=classBoard(index)
    const name=`DEMO ${String(index+1).padStart(2,'0')} ${FIRST_NAMES[index%FIRST_NAMES.length]} ${LAST_NAMES[Math.floor(index/FIRST_NAMES.length)%LAST_NAMES.length]}`
    const isWalkIn=index>=walkInStart&&index<admissionStart
    const isAdmission=index>=admissionStart&&index<lostStart
    const isLost=index>=lostStart
    const admissionStage=ADMISSION_STAGES[(index-admissionStart)%ADMISSION_STAGES.length]
    const contactStage=CONTACT_STAGES[index%CONTACT_STAGES.length]
    const walkCase=isWalkIn?WALK_IN_CASES[index-walkInStart]:null
    const stage=isAdmission?admissionStage:isWalkIn?walkCase.stage:isLost?'Lost':index%4===0?'New Lead':contactStage
    const lossReason=isWalkIn?walkCase.lossReason:isLost?['Joined Other School','Relocated','Others'][index%3]:''
    const nextFollowUp=stage==='Lost'||stage==='All Done'?'':addDays(today,(index%9)-3)
    const source=isWalkIn?'Direct Walk-in':SOURCES[index% (SOURCES.length-1)]
    const heard=index%3===0?HEARD_SOURCES.slice(index%HEARD_SOURCES.length,(index%HEARD_SOURCES.length)+2):[HEARD_SOURCES[index%HEARD_SOURCES.length]]
    const remarks=`DEMO: ${isAdmission?'Admission paperwork is being practised.':isWalkIn?'Synthetic walk-in conversation for testing.':isLost?'Synthetic lost enquiry for testing.':'Sample counsellor follow-up note.'}`
    const studentId=createId('ENQ')
    const walkInId=isWalkIn?createId('WI'):''
    const student={id:studentId,demoRecord:true,familyId:family.id,name,grade,board,groups:groupFor(board,grade),source,heard,created:addDays(today,-(index%35)),followUp:nextFollowUp,stage,remarks,walkInId,walkInIds:walkInId?[walkInId]:[],walkInOutcome:walkCase?.outcome||'',lossReason,history:[{date:today,text:'DEMO: Synthetic record created for CRM practice.'}],remarkHistory:[],dateOfBirth:'2018-04-12',gender:index%2?'Female':'Male',previousSchool:`DEMO Previous School ${index%4+1}`}
    students.push(student)
    if(nextFollowUp)followUps.push({id:createId('FUP'),demoRecord:true,studentId,familyId:family.id,date:today,completedAt:new Date().toISOString(),remarks,previousRemarks:'',nextFollowUp})
    if(isWalkIn){
      const visit={id:walkInId,demoRecord:true,familyId:family.id,fatherName:family.fatherName,occupation:family.occupation,reasonForChoosing:family.reasonForChoosing,parentMobile:family.mobile,secondaryMobile:'',children:[{name,grade,board,dateOfBirth:student.dateOfBirth,gender:student.gender,previousSchool:student.previousSchool}],heard,referrer:'DEMO',submitted:today,status:'created',studentIds:[studentId],remarks,followUp:nextFollowUp,outcome:walkCase.outcome}
      walkIns.push(visit);walkInMappings.push({id:createId('WIM'),demoRecord:true,walkInId,studentId,familyId:family.id,createdAt:new Date().toISOString()})
    }
    if(isAdmission)admissions.push({id:createId('ADM'),demoRecord:true,studentId,familyId:family.id,academicYear:existingData.settings.year,confirmedAt:new Date().toISOString()})
  }
  return{families,students,walkIns,walkInMappings,followUps,admissions}
}
