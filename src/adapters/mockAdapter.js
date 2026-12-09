import {makeInitialData,groupFor,normalizeBoard,WALK_IN_OUTCOMES,HEARD_SOURCES,isAdmissionStage} from '../data.js'
import {syncCapacityAdmissions} from '../capacityData.js'

const KEY='joshi-admissions-crm-v1'
const normalizeYear=value=>String(value||'').replace(/[–—−]/g,'-').replace(/\s/g,'')
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)

export function normalizeSavedData(saved={}){
  const defaults=makeInitialData()
  const data={...defaults,...saved}
  for(const key of ['families','students','walkIns','walkInMappings','followUps','admissions','retention','retentionHistory','promotionHistory'])data[key]=Array.isArray(data[key])?data[key].filter(isRecord):[]
  data.settings={...defaults.settings,...(data.settings||{})}
  data.academicYears=Array.isArray(data.academicYears)?data.academicYears.filter(isRecord):[]
  data.settings.heardSources=Array.isArray(data.settings.heardSources)?data.settings.heardSources.filter(value=>typeof value==='string'&&value.trim()):[...HEARD_SOURCES]
  const savedCapacity=data.capacityPlan&&typeof data.capacityPlan==='object'?data.capacityPlan:{}
  const capacityGroupIds=new Set([...Object.keys(defaults.capacityPlan),...Object.keys(savedCapacity)])
  data.capacityPlan=Object.fromEntries([...capacityGroupIds].map(group=>{const rows={...(defaults.capacityPlan[group]||{}),...(savedCapacity[group]||{})};return[group,Object.fromEntries(Object.entries(rows).map(([grade,row])=>[grade,{...(defaults.capacityPlan[group]?.[grade]||{}),...row}]))]}))
  data.capacityRemarks=data.capacityRemarks&&typeof data.capacityRemarks==='object'?data.capacityRemarks:{}

  data.students=data.students.filter(student=>!student.id?.startsWith('ENQ-DEMO-'))
  const studentIds=new Set(data.students.map(student=>student.id))
  data.families=data.families.filter(family=>!String(family.id||'').startsWith('FAM-DEMO-'))
  for(const family of data.families){family.heard=Array.isArray(family.heard)?family.heard:[];family.alternateMobiles=Array.isArray(family.alternateMobiles)?family.alternateMobiles:[]}
  data.walkIns=data.walkIns.filter(walk=>!String(walk.id||'').startsWith('WI-DEMO-'))
  data.admissions=data.admissions.filter(admission=>studentIds.has(admission.studentId))

  for(const student of data.students){
    const legacy=student.stage
    student.name=String(student.name||'Unnamed student')
    student.grade=String(student.grade||'')
    student.stage=String(student.stage||'New Lead')
    student.board=normalizeBoard(student.board)
    student.groups=resolvedGroups(data.schoolStructure,student.board,student.grade,student.groups?.[0]||student.group||'')
    student.history=Array.isArray(student.history)?student.history:[]
    student.heard=Array.isArray(student.heard)?student.heard:[]
    if(student.walkInId&&!WALK_IN_OUTCOMES.includes(student.walkInOutcome))student.walkInOutcome='Pending'
    if(legacy==='Admission Confirmed'){const old=student.formalitiesStage||'';student.stage=old==='ERP & fees assigned'?'ERP & Fees Assigned':old==='Documents pending'?'Documents Pending':old==='All done'?'All Done':'Admission Form Taken'}
    else if(['Contacted','Likely to Join','On Hold'].includes(legacy))student.stage='Positive'
    else if(legacy==='Walk-in Completed')student.stage=student.walkInOutcome==='Positive'?'Walk-in Positive':student.walkInOutcome==='Negative'?'Walk-in Negative':'Walk-in Pending'
    else if(legacy==='Not Interested')student.stage='Lost'
    if(isAdmissionStage(student.stage))student.formalitiesStage=student.stage
  }
  data.walkIns=data.walkIns.map(walk=>({...walk,children:Array.isArray(walk.children)?walk.children:[],heard:Array.isArray(walk.heard)?walk.heard:[],studentIds:Array.isArray(walk.studentIds)?walk.studentIds:[]}))
  data.walkInMappings=data.walkInMappings.length?data.walkInMappings:data.walkIns.flatMap(w=>(w.studentIds||[]).map(studentId=>({id:`WIM-${w.id}-${studentId}`,walkInId:w.id,studentId,familyId:w.familyId,createdAt:w.submitted||new Date().toISOString()})))
  for(const walk of data.walkIns){
    for(const student of data.students)if(student.walkInId===walk.id&&!walk.studentIds.includes(student.id))walk.studentIds.push(student.id)
    for(const id of walk.studentIds){const student=data.students.find(item=>item.id===id);if(student&&!student.walkInId)student.walkInId=walk.id}
    const outcomes=walk.studentIds.map(id=>data.students.find(item=>item.id===id)?.walkInOutcome).filter(Boolean)
    walk.outcome=aggregateWalkInOutcome(outcomes,walk.outcome)
  }
  for(const admission of data.admissions)if(!admission.academicYear)admission.academicYear=data.settings.year
  const seenAdmissions=new Set()
  data.admissions=data.admissions.filter(item=>{const key=`${item.studentId}|${normalizeYear(item.academicYear)}`;if(!studentIds.has(item.studentId)||seenAdmissions.has(key))return false;seenAdmissions.add(key);return true})
  const admissionsByStudentYear=new Set(data.admissions.map(item=>`${item.studentId}|${normalizeYear(item.academicYear)}`))
  for(const student of data.students.filter(item=>isAdmissionStage(item.stage))){
    const key=`${student.id}|${normalizeYear(data.settings.year)}`
    if(!admissionsByStudentYear.has(key)){data.admissions.push({id:`ADM-${student.id}-${normalizeYear(data.settings.year)}`,studentId:student.id,familyId:student.familyId,academicYear:data.settings.year,confirmedAt:student.created||new Date().toISOString()});admissionsByStudentYear.add(key)}
  }
  syncCapacityAdmissions(data)
  return data
}

function resolvedGroups(structure,board,grade,preferredGroup=''){
  if(!Array.isArray(structure)||!structure.length)return groupFor(board,grade,preferredGroup)
  let name=String(grade||''),normalized=String(board||'').toLowerCase()
  if(/^Grade\s+\d+$/i.test(name))name=`${normalized==='eurokids'?'':normalized==='other schools'?'SSC ':normalized.toUpperCase()+' '}${name.match(/\d+/)[0]}`
  if(normalized==='eurokids'&&name==='LKG')name='E.Jr'
  if(normalized==='eurokids'&&name==='UKG')name='E.Sr'
  if(normalized==='ssc'&&name==='E.Jr')name='LKG'
  if(normalized==='ssc'&&name==='E.Sr')name='UKG'
  const groupForClass=preferredGroup&&structure.find(row=>row.entityType==='group'&&row.name===preferredGroup),cls=structure.find(row=>row.entityType==='class'&&row.name.toLowerCase()===name.toLowerCase()&&(!groupForClass||row.parentId===groupForClass.id)),group=cls&&structure.find(row=>row.entityType==='group'&&row.id===cls.parentId)
  return group?[group.name]:groupFor(board,grade)
}

export function aggregateWalkInOutcome(childOutcomes,currentOutcome='Pending'){
  const outcomes=childOutcomes.filter(Boolean)
  if(!outcomes.length)return WALK_IN_OUTCOMES.includes(currentOutcome)?currentOutcome:'Pending'
  if(outcomes.every(value=>value==='Positive'))return'Positive'
  const isNegative=value=>value==='Negative'||String(value).startsWith('Negative -')||['Fees Concern','Other Issue'].includes(value)
  if(outcomes.every(isNegative))return new Set(outcomes).size===1?outcomes[0]:'Negative'
  if(outcomes.every(value=>value===outcomes[0]))return outcomes[0]
  return'Pending'
}

export const mockAdapter={
  load(){
    try{const value=localStorage.getItem(KEY);return normalizeSavedData(value?JSON.parse(value):makeInitialData())}
    catch(error){try{const damaged=localStorage.getItem(KEY);if(damaged)localStorage.setItem(`${KEY}-recovery-${Date.now()}`,damaged)}catch{}console.error('Could not load saved admission data; starting with an empty workspace.',error);return makeInitialData()}
  },
  save(data){try{localStorage.setItem(KEY,JSON.stringify(data));return data}catch(error){console.error('Could not save admission data.',error);throw error}},
}
