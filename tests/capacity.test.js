import test from 'node:test'
import assert from 'node:assert/strict'
import {CAPACITY_GROUPS,makeCapacityData,boardCapacity,groupCapacity,groupScopeTotals,capacityLocation,capacityRows,syncCapacityAdmissions,otherSchoolPerformanceStreams} from '../src/capacityData.js'
import {makeInitialData,groupFor,walkInStageFor,walkInLossReason,WALKIN_LOST_STAGES} from '../src/data.js'
import {promotionFor} from '../src/calculations/capacity.js'
import {aggregateWalkInOutcome,mockAdapter,normalizeSavedData} from '../src/adapters/mockAdapter.js'
import {normalizeMobile} from '../src/mobile.js'
import {mergedStudentStage} from '../src/merge.js'
import {capacityByGroup} from '../src/calculations/capacity.js'
import {fmtDate} from '../src/date.js'

const fresh=()=>({...makeInitialData(),capacityPlan:makeCapacityData()})

test('starts with the supplied capacity plan and no invented student records',()=>{
  const data=makeInitialData()
  assert.equal(data.students.length,0)
  assert.equal(data.walkIns.length,0)
  assert.equal(CAPACITY_GROUPS.flatMap(group=>capacityRows(data,group.id)).reduce((n,row)=>n+row.priorStrength,0),1394)
})

test('custom school class strengths survive normalization and remain grouped under that school structure',()=>{
  const data=makeInitialData(),schoolId='school-kakatiya',board={id:'board-kakatiya',schoolId,entityType:'board',name:'SSC'},group={id:'group-kakatiya',schoolId,entityType:'group',name:'Kakatiya School',code:'group:kakatiya-school',parentId:board.id},nursery={id:'class-kakatiya-nursery',schoolId,entityType:'class',name:'Nursery',parentId:group.id},gradeOne={id:'class-kakatiya-grade-one',schoolId,entityType:'class',name:'SSC 1',parentId:group.id}
  data.school={id:schoolId,name:'Kakatiya School',code:'KAKATIYA-SCHOOL'};data.schoolStructure=[board,group,nursery,gradeOne]
  data.capacityPlan={'kakatiya-school':{Nursery:{currentStrength:20,promotedOut:20,opening:0},'SSC 1':{currentStrength:20,promotedIn:20,opening:20}}}
  data.students=[{id:'ENQ-kakatiya-child',familyId:'FAM-kakatiya-child',name:'Child',grade:'Grade 1',board:'SSC',stage:'New Lead'}]
  const normalized=normalizeSavedData(data)
  assert.equal(normalized.capacityPlan['kakatiya-school'].Nursery.currentStrength,20)
  assert.equal(normalized.capacityPlan['kakatiya-school']['SSC 1'].opening,20)
  assert.deepEqual(normalized.students[0].groups,['Kakatiya School'])
  assert.equal(groupCapacity(normalized,'kakatiya-school').currentStrength,40)
})

test('class performance keeps Other Schools streams separate under their matching grade',()=>{
  const data=makeInitialData(),board={id:'other-board',schoolId:'school-joshi',entityType:'board',name:'Other Schools'},kakatiya={id:'kakatiya',schoolId:'school-joshi',entityType:'group',name:'Kakatiya School',code:'group:kakatiya-school',parentId:board.id},gayatri={id:'gayatri',schoolId:'school-joshi',entityType:'group',name:'Sri Gayatri School',code:'group:sri-gayatri-school',parentId:board.id}
  data.schoolStructure=[board,kakatiya,gayatri,{id:'kakatiya-g1',schoolId:'school-joshi',entityType:'class',name:'SSC 1',parentId:kakatiya.id,sortOrder:1},{id:'gayatri-nursery',schoolId:'school-joshi',entityType:'class',name:'Nursery',parentId:gayatri.id,sortOrder:1}]
  const streams=otherSchoolPerformanceStreams(data)
  assert.deepEqual(streams.map(({label,groupName})=>[label,groupName]),[['Grade 1','KAKATIYA SCHOOL'],['Nursery','SRI GAYATRI SCHOOL']])
  assert.deepEqual(streams[0].stream,['kakatiya-school','SSC 1','Other Schools',['Grade 1']])
})

test('school actual strength comes from the existing capacity plan, not the empty retention roster',()=>{
  const data=makeInitialData()
  const summedCurrentStrength=CAPACITY_GROUPS.flatMap(group=>capacityRows(data,group.id)).reduce((sum,row)=>sum+row.currentStrength,0)
  assert.equal(groupScopeTotals(data).currentStrength,summedCurrentStrength)
  assert.equal(data.retention.length,0)
})

test('group performance reports summed sections instead of class count',()=>{
  const data=makeInitialData()
  assert.equal(capacityByGroup(data,'EUROKIDS').sections,7)
  assert.equal(capacityByGroup(data,'EUROKIDS').capacity,160)
  assert.equal(capacityByGroup(data,'SSC KG').sections,7)
})

test('school totals count only terminal class exits; group totals retain internal promotion rows',()=>{
  const data=fresh()
  const boards=['SSC','EUROKIDS','CBSE'].map(board=>boardCapacity(data,board))
  assert.equal(boards.reduce((n,row)=>n+row.priorPromotedOut,0),100)
  assert.equal(boards.reduce((n,row)=>n+row.promotedOut,0),153)
  assert.equal(boards.reduce((n,row)=>n+row.promotedIn,0),0)
  const all=groupScopeTotals(data)
  assert.equal(all.priorPromotedOut,100)
  assert.equal(all.priorPromotedIn,0)
  assert.equal(all.promotedOut,153)
  assert.equal(all.promotedIn,0)
  assert.equal(all.opening2627,1112)
  assert.equal(all.opening,1315)
  assert.equal(all.expectedRetained,1147)
  assert.equal(groupCapacity(data,'ssc-1-5').promotedIn,63)
  assert.equal(groupCapacity(data,'ssc-6-10').promotedIn,44)
  assert.equal(groupCapacity(data,'ssc-1-5').promotedOut,44)
})

test('custom school groups count only structure-marked external exits and keep 10% departure totals',()=>{
  const data=fresh(),schoolId='other-school';
  const board={id:'other-board',schoolId,entityType:'board',name:'Other Schools',isActive:true,sortOrder:4};
  const kakatiya={id:'group-kakatiya',schoolId,entityType:'group',parentId:board.id,code:'group:kakatiya-school',name:'Kakatiya School',isActive:true,sortOrder:1};
  const gayatri={id:'group-gayatri',schoolId,entityType:'group',parentId:board.id,code:'group:sri-gayatri-school',name:'Sri Gayatri School',isActive:true,sortOrder:2};
  const classes=[
    {id:'k1',schoolId,entityType:'class',parentId:kakatiya.id,name:'SSC 1',isActive:true,externalExit:false,sortOrder:1},
    {id:'k10',schoolId,entityType:'class',parentId:kakatiya.id,name:'SSC 10',isActive:true,externalExit:true,sortOrder:10},
    {id:'g1',schoolId,entityType:'class',parentId:gayatri.id,name:'SSC 1',isActive:true,externalExit:false,sortOrder:1},
    {id:'g7',schoolId,entityType:'class',parentId:gayatri.id,name:'SSC 7',isActive:true,externalExit:true,sortOrder:7},
  ];
  data.schoolStructure=[board,kakatiya,gayatri,...classes];
  data.capacityPlan['kakatiya-school']={'SSC 1':{currentStrength:214,promotedOut:214,promotedIn:0,expectedLeave:22},'SSC 10':{currentStrength:19,promotedOut:19,promotedIn:20,expectedLeave:1}};
  data.capacityPlan['sri-gayatri-school']={'SSC 1':{currentStrength:55,promotedOut:55,promotedIn:0,expectedLeave:6},'SSC 7':{currentStrength:0,promotedOut:0,promotedIn:3,expectedLeave:0}};
  assert.equal(groupCapacity(data,'kakatiya-school').currentStrength,233);
  assert.equal(groupCapacity(data,'kakatiya-school').expectedLeave,23);
  assert.equal(groupCapacity(data,'kakatiya-school').promotedOut,19);
  assert.equal(groupCapacity(data,'kakatiya-school').promotedIn,0);
  assert.equal(groupCapacity(data,'sri-gayatri-school').currentStrength,55);
  assert.equal(groupCapacity(data,'sri-gayatri-school').expectedLeave,6);
  assert.equal(groupCapacity(data,'sri-gayatri-school').promotedOut,0);
  assert.equal(groupCapacity(data,'sri-gayatri-school').promotedIn,0);
  assert.equal(boardCapacity(data,'Other Schools').promotedOut,19);
  assert.equal(groupScopeTotals(data).promotedOut,19);
  assert.equal(capacityRows(data,'kakatiya-school').find(row=>row.name==='SSC 1').promotedOut,214);
});

test('promotion rules keep in-school classes internal and only final classes exit the school',()=>{
  assert.equal(promotionFor({board:'EuroKids',grade:'E.Sr'}).schoolExit,true)
  assert.equal(promotionFor({board:'EuroKids',grade:'E.Sr-2'}).schoolExit,true)
  assert.equal(promotionFor({board:'SSC',grade:'Grade 10'}).schoolExit,true)
  assert.equal(promotionFor({board:'CBSE',grade:'Grade 10'}).schoolExit,true)
  assert.equal(promotionFor({board:'EuroKids',grade:'UKG'}).schoolExit,true)
  assert.equal(promotionFor({board:'EuroKids',grade:'LKG'}).grade,'E.Sr')
  assert.equal(promotionFor({board:'EuroKids',grade:'PG-2'}).grade,'Nursery')
  assert.equal(promotionFor({board:'EuroKids',grade:'Nursery-2'}).grade,'E.Jr')
  assert.equal(promotionFor({board:'EuroKids',grade:'E.Jr-2'}).grade,'E.Sr')
  assert.equal(promotionFor({board:'SSC',grade:'UKG'}).grade,'Grade 1')
  assert.deepEqual(promotionFor({board:'SSC',grade:'UKG'}).groups,['SSC 1-5'])
  assert.equal(promotionFor({board:'SSC',grade:'UKG'}).schoolExit,undefined)
})

test('mobile number normalization removes formatting for duplicate comparisons',()=>{
  assert.equal(normalizeMobile(' +91 (98765) 432-10 '),'919876543210')
})

test('date formatting accepts date-only and timestamp values without rendering Invalid Date',()=>{
  assert.match(fmtDate('2026-12-01'),/1 Dec 2026/)
  assert.match(fmtDate('2026-12-01T08:30:00.000Z'),/1 Dec 2026/)
  assert.equal(fmtDate('not-a-date'),'—')
})

test('specific walk-in outcomes survive saved-data normalization and reload',()=>{
  for(const outcome of ['Negative - Not Interested','Negative - Fees Concern','Negative - Long Distance Concern','Negative - Other Reason']){
    const saved={...makeInitialData(),students:[{id:'ENQ-test',name:'Test student',familyId:'FAM-test',grade:'Grade 1',board:'SSC',stage:'Lost',walkInId:'WI-test',walkInOutcome:outcome}],walkIns:[{id:'WI-test',familyId:'FAM-test',outcome:'Pending',studentIds:['ENQ-test']}]}
    const once=normalizeSavedData(saved)
    const twice=normalizeSavedData(once)
    assert.equal(once.walkIns[0].outcome,outcome)
    assert.equal(twice.walkIns[0].outcome,outcome)
    assert.equal(once.students[0].walkInOutcome,outcome)
  }
})

test('walk-in outcome is retained before children are linked and mixed negative reasons count as negative',()=>{
  assert.equal(aggregateWalkInOutcome([], 'Negative - Fees Concern'),'Negative - Fees Concern')
  assert.equal(aggregateWalkInOutcome(['Negative - Fees Concern','Negative - Long Distance Concern'],'Pending'),'Negative')
  assert.equal(aggregateWalkInOutcome(['Positive','Negative - Fees Concern'],'Pending'),'Pending')
})

test('merging duplicate leads keeps the furthest valid stage and flags conflicting walk-in outcomes pending',()=>{
  assert.equal(mergedStudentStage('New Lead','Positive'),'Positive')
  assert.equal(mergedStudentStage('New Lead','Contacted - Undecided'),'Contacted - Undecided')
  assert.equal(mergedStudentStage('Contacted - Not Answering','Contacted - Seems Positive'),'Contacted - Seems Positive')
  assert.equal(mergedStudentStage('Contacted - Seems Negative','Contacted - Not Answering'),'Contacted - Seems Negative')
  assert.equal(mergedStudentStage('Lost','Walk-in Positive'),'Walk-in Positive')
  assert.equal(mergedStudentStage('Walk-in Positive','Walk-in Negative'),'Walk-in Pending')
  assert.equal(mergedStudentStage('Walk-in Positive','Walk-in Negative - Fees Concern'),'Walk-in Pending')
  assert.equal(mergedStudentStage('Walk-in Fees Concern','Contacted - Seems Positive'),'Walk-in Fees Concern')
  assert.equal(mergedStudentStage('Admission Form Taken','All Done'),'All Done')
  assert.equal(mergedStudentStage('Lost','Lost'),'Lost')
})

test('walk-in concerns stay active and only not-interested closes the lead',()=>{
  assert.deepEqual(WALKIN_LOST_STAGES,['Lost','Walk-in Negative - Not Interested'])
  assert.equal(walkInStageFor('Negative'),'Walk-in Negative')
  assert.equal(walkInStageFor('Negative - Not Interested'),'Lost')
  assert.equal(walkInLossReason('Negative'),'')
  assert.equal(walkInLossReason('Negative - Not Interested'),'Not Interested')
  for (const stage of ['Walk-in Negative - Fees Concern','Walk-in Negative - Long Distance Concern','Walk-in Negative - Other Reason','Walk-in Fees Concern','Walk-in Other Issue']) {
    assert.equal(WALKIN_LOST_STAGES.includes(stage),false,`${stage} should remain follow-up work`)
  }
})

test('unconfirmed board preference is not assigned to multiple groups',()=>{
  assert.deepEqual(groupFor('Not Yet Decided','Grade 2'),[])
  assert.deepEqual(groupFor('Not Yet Decided','UKG'),[])
})

test('EuroKids-style LKG/UKG labels selected with SSC map to SSC KG capacity rows',()=>{
  assert.deepEqual(capacityLocation('SSC','E.Jr'),{group:'ssc-kg',grade:'LKG'})
  assert.deepEqual(capacityLocation('SSC','E.Sr'),{group:'ssc-kg',grade:'UKG'})
})

test('admissions are counted once per student in the selected academic year and only from form taken',()=>{
  const data=fresh()
  data.settings.year='2027–28'
  data.students=[
    {id:'a',board:'SSC',grade:'Grade 1',stage:'Admission Form Taken'},
    {id:'b',board:'SSC',grade:'Grade 1',stage:'Positive'},
  ]
  data.admissions=[
    {id:'a1',studentId:'a',academicYear:'2027-28'},
    {id:'a2',studentId:'a',academicYear:'2027–28'},
    {id:'b1',studentId:'b',academicYear:'2027-28'},
    {id:'old',studentId:'a',academicYear:'2026-27'},
  ]
  syncCapacityAdmissions(data)
  assert.equal(data.capacityPlan['ssc-1-5']['SSC 1'].admissionsGot,1)
})

test('local storage migration preserves real records, fills missing collections, and removes reserved demo IDs',()=>{
  const stored={students:[null,
    {id:'ENQ-DEMO-001',name:'Fake',remarks:'DEMO DATA',grade:'Grade 1',board:'SSC'},
    {id:'ENQ-REAL-1',name:'Real child',grade:'Grade 1',board:'SSC',stage:'New Lead'},
  ],families:[null],walkIns:[null],admissions:[null],followUps:[null],capacityPlan:{'ssc-1-5':{'SSC 1':{priorStrength:60,priorLeft:3,admissionsGot:0}}}}
  const values=new Map([['joshi-admissions-crm-v1',JSON.stringify(stored)]])
  globalThis.localStorage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)}
  const loaded=mockAdapter.load()
  assert.deepEqual(loaded.students.map(student=>student.id),['ENQ-REAL-1'])
  assert.equal(loaded.capacityPlan['ssc-1-5']['SSC 1'].priorStrength,60)
  assert.equal(loaded.capacityPlan['ssc-1-5']['SSC 1'].joined,5)
  assert.ok(Array.isArray(loaded.followUps))
  assert.equal(loaded.families.length,0)
  assert.equal(loaded.walkIns.length,0)
  assert.equal(loaded.followUps.length,0)
  delete globalThis.localStorage
})
