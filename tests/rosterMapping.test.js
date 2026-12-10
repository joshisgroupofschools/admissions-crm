import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

const schoolId='school-roster-test'
const structure=[]
const board=(code,name)=>{const row={id:`board-${code}`,schoolId,entityType:'board',parentId:'',code:`board:${code}`,name};structure.push(row);return row}
const group=(code,name,parent)=>{const row={id:`group-${code}`,schoolId,entityType:'group',parentId:parent.id,code:`group:${code}`,name};structure.push(row);return row}
const cls=(parent,name)=>structure.push({id:`class-${parent.code}-${name}`,schoolId,entityType:'class',parentId:parent.id,name,isActive:true})
const ssc=board('ssc','SSC'),cbse=board('cbse','CBSE'),euro=board('eurokids','EuroKids'),other=board('other-schools','Other Schools')
const sscKg=group('ssc-kg','SSC KG',ssc),ssc15=group('ssc-1-5','SSC 1-5',ssc),cbse610=group('cbse-6-10','CBSE 6-10',cbse),euroGroup=group('eurokids','EUROKIDS',euro),kakatiya=group('kakatiya-school','KAKATIYA',other)
for(const name of ['PG','Nursery','LKG','UKG'])cls(sscKg,name)
for(let n=1;n<=5;n++)cls(ssc15,`SSC ${n}`)
for(let n=6;n<=10;n++)cls(cbse610,`CBSE ${n}`)
for(const name of ['PG','Nursery','E.Jr','E.Sr'])cls(euroGroup,name)
for(const name of ['Nursery','LKG','UKG',...Array.from({length:10},(_,i)=>`SSC ${i+1}`)])cls(kakatiya,name)

const context={
  TABLES:{StudentRoster:['id','schoolId','sourceSystem','sourceKey','academicYear','studentName','className','boardId','groupId','classId']},
  findByField_:(_table,_field,value)=>structure.filter(row=>row.schoolId===value),
  cleanText_:value=>String(value??'').trim(),
  sha256Hex_:value=>`hash-${value}`,
  apiError_:(code,message)=>Object.assign(new Error(message),{code}),
};
vm.createContext(context)
vm.runInContext(fs.readFileSync(new URL('../apps-script-backend/Roster.gs',import.meta.url),'utf8'),context)

test('school roster academic year accepts only consecutive YYYY-YY labels',()=>{
  assert.equal(context.rosterYear_('2026–2027'),'2026-27')
  assert.equal(context.rosterYear_('2027-28'),'2027-28')
  assert.equal(context.rosterYear_('2026-28'),'')
})

test('KTS Nursery and numbered grades map to Kakatiya Other Schools classes',()=>{
  const nursery=context.resolveRosterLocation_(schoolId,'KTS','Nursery','group:kakatiya-school')
  const grade=context.resolveRosterLocation_(schoolId,'KTS','Class 4 - A','group:kakatiya-school')
  assert.equal(nursery.className,'Nursery')
  assert.equal(nursery.boardName,'Other Schools')
  assert.equal(grade.className,'SSC 4')
  assert.equal(grade.groupId,kakatiya.id)
})

test('SchoolKnot streams resolve to the matching SSC, CBSE and EuroKids classes',()=>{
  assert.equal(context.resolveRosterLocation_(schoolId,'SchoolKnot SSC','4','group:ssc-1-5').className,'SSC 4')
  assert.equal(context.resolveRosterLocation_(schoolId,'SchoolKnot CBSE','6','group:cbse-6-10').className,'CBSE 6')
  assert.equal(context.resolveRosterLocation_(schoolId,'SchoolKnot EuroKids','E.Jr','group:eurokids').className,'E.Jr')
})

test('normalized source records use a stable ID and retain the counsellor mapping',()=>{
  const first=context.normalizeRosterSourceRecord_({admissionNumber:' A-1 ',studentName:'Student',className:'4',groupCode:'group:ssc-1-5',fatherMobile:'9000'},schoolId,'SchoolKnot SSC','2026-27','now','sync')
  const second=context.normalizeRosterSourceRecord_({admissionNumber:'A-1',studentName:'Student',className:'4',groupCode:'group:ssc-1-5'},schoolId,'SchoolKnot SSC','2026-27','later','sync2')
  assert.equal(first.id,second.id)
  assert.equal(first.classId,second.classId)
  assert.equal(first.phone,'9000')
  assert.equal(first.sourceActive,true)
})

test('duplicate stored source keys reconcile to the row matching the latest roster snapshot',()=>{
  const rows=[
    {record:{id:'old-row',createdAt:'2026-01-01',sourceActive:true,studentName:'Other Student',className:'SSC 6',dateOfBirth:'2012-01-01'}},
    {record:{id:'matching-row',createdAt:'2026-02-01',sourceActive:true,studentName:'Current Student',className:'Nursery',dateOfBirth:'2020-01-01'}},
  ]
  const selected=context.chooseRosterCanonical_(rows,{studentName:'Current Student',className:'Nursery',dateOfBirth:'2020-01-01'})
  assert.equal(selected.record.id,'matching-row')
})

test('duplicate source-key ties prefer active row and then stable creation order',()=>{
  const rows=[
    {record:{id:'older-inactive',createdAt:'2026-01-01',sourceActive:false,studentName:'Student',className:'Nursery'}},
    {record:{id:'active',createdAt:'2026-02-01',sourceActive:true,studentName:'Student',className:'Nursery'}},
  ]
  assert.equal(context.chooseRosterCanonical_(rows,{studentName:'Student',className:'Nursery'}).record.id,'active')
})

test('numeric admission numbers reconcile safely after a spreadsheet drops leading zeroes',()=>{
  assert.equal(context.rosterAdmissionMatchKey_('00123'),'123')
  assert.equal(context.rosterAdmissionMatchKey_('123'),'123')
  assert.notEqual(context.rosterAdmissionMatchKey_('A0123'),'123')
})
