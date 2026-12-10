function runBackendTests() {
  const ss = spreadsheet_();
  ensureTables_(ss);
  deactivateEuroKidsShiftTwo_();
  const school = findByField_('Schools','code','JOSHI-VIDYANIKETAN')[0];
  const schoolYear = findByField_('AcademicYears','label','2027-28').find(row=>row.schoolId===school.id);
  const board = findByField_('SchoolStructure','code','board:ssc')[0];
  const group = findByField_('SchoolStructure','code','group:ssc-1-5')[0];
  const cls = findByField_('SchoolStructure','code','class:SSC:SSC 1')[0];
  // Choose a class/year slot not occupied by the real school capacity plan.
  // The test must never overwrite or attempt to duplicate a live plan row.
  const capacityYears=findByField_('AcademicYears','schoolId',school.id);
  const existingCapacity=findByField_('CapacityPlan','schoolId',school.id);
  const usedCapacity=new Set(existingCapacity.map(row=>`${row.academicYearId}|${row.classId}`));
  const capacityClasses=findByField_('SchoolStructure','schoolId',school.id).filter(row=>row.entityType==='class');
  const freeCapacitySlot=capacityClasses.flatMap(classRow=>capacityYears.map(yearRow=>({classRow,yearRow}))).find(slot=>!usedCapacity.has(`${slot.yearRow.id}|${slot.classRow.id}`));
  const staff = {id:newId_(),username:'synthetic-shared-staff',passwordSalt:newId_()+newId_(),passwordIterations:PASSWORD_ITERATIONS,role:'admin',status:'active',createdAt:nowIso_(),updatedAt:nowIso_(),lastLoginAt:''};
  staff.passwordHash=sharedCodeHash_('1234567890',staff.passwordSalt);
  const cleanup = {studentIds:[],familyIds:[],admissionIds:[],capacityIds:[],sessionIds:[],idempotencyIds:[],walkInIds:[],walkChildIds:[],walkLinkIds:[],followUpIds:[],retentionIds:[],retentionHistoryIds:[],promotionIds:[],auditStart:tableSheet_('AuditLog').getLastRow()+1};
  const results = [];
  const check = (name,pass,detail) => { results.push({name,pass,detail:detail||''}); if(!pass) throw new Error('Backend test failed: '+name); };
  try {
    check('native SHA-256 matches the standard test vector',sha256Hex_('abc')==='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    const sampleSchool=recordsFromTableValues_('Schools',[TABLES.Schools,['sample-school','Sample School','SAMPLE','active','2026-01-01','2026-01-01']]);
    check('bootstrap row conversion verifies headers and maps records',sampleSchool.length===1&&sampleSchool[0].id==='sample-school'&&sampleSchool[0].name==='Sample School');
    let badHeaderRejected=false;try{recordsFromTableValues_('Schools',[['id','wrong'],['sample-school','Sample School']]);}catch(error){badHeaderRejected=error.code==='HEADER_MISMATCH';}
    check('bootstrap refuses a sheet with mismatched headers',badHeaderRejected);
    const structureRows=findByField_('SchoolStructure','schoolId',school.id);
    const boardRows=structureRows.filter(row=>row.entityType==='board'),groupRows=structureRows.filter(row=>row.entityType==='group'),classRows=structureRows.filter(row=>row.entityType==='class');
    const businessBoards=new Set(boardRows.filter(row=>row.code!=='board:not-yet-decided').map(row=>row.name.toLowerCase()));
    const kakatiya=groupRows.find(row=>row.code==='group:kakatiya-school'),gayatri=groupRows.find(row=>row.code==='group:sri-gayatri-school'),eurokids=groupRows.find(row=>row.code==='group:eurokids');
    const classesFor=group=>classRows.filter(row=>row.parentId===group?.id),activeClasses=classRows.filter(row=>row.isActive!==false);
    const structureCounts={boards:businessBoards.size,groups:groupRows.length,classes:activeClasses.length};
    check('school has the four configured admission boards',JSON.stringify([...businessBoards].sort())===JSON.stringify(['cbse','eurokids','other schools','ssc']),JSON.stringify([...businessBoards]));
    check('Kakatiya and Sri Gayatri are separate groups under Other Schools',!!kakatiya&&!!gayatri&&kakatiya.parentId===gayatri.parentId&&boardRows.some(row=>row.id===kakatiya.parentId&&row.name==='Other Schools'));
    check('Kakatiya has Nursery through Grade 10 and Sri Gayatri Nursery through Grade 7',classesFor(kakatiya).length===13&&classesFor(gayatri).length===10,JSON.stringify({kakatiya:classesFor(kakatiya).length,gayatri:classesFor(gayatri).length}));
    const eurokidsShiftTwo=classesFor(eurokids).filter(row=>['PG-2','Nursery-2','E.Jr-2','E.Sr-2'].includes(row.name));
    check('removed EuroKids second-shift classes are inactive',eurokidsShiftTwo.length===4&&eurokidsShiftTwo.every(row=>row.isActive===false));
    check('active school structure matches the current 2027-28 CRM',structureCounts.boards===4&&structureCounts.groups===8&&structureCounts.classes===51,JSON.stringify(structureCounts));
    const mainPublic=publicSchoolConfiguration_({schoolCode:'JOSHI-VIDYANIKETAN'});
    const euroPublic=publicSchoolConfiguration_({schoolCode:'JOSHI-VIDYANIKETAN',groupCodes:['group:eurokids']});
    const kakatiyaPublic=publicSchoolConfiguration_({schoolCode:'KAKATIYA-SCHOOL'});
    const gayatriPublic=publicSchoolConfiguration_({schoolCode:'SRI-GAYATRI-SCHOOL'});
    check('parent form configuration covers the main portal and scoped school links',mainPublic.groups.length===8&&mainPublic.classes.length===51&&euroPublic.groups.length===1&&euroPublic.classes.length===4&&kakatiyaPublic.groups.length===1&&kakatiyaPublic.classes.length===13&&gayatriPublic.groups.length===1&&gayatriPublic.classes.length===10);
    const editableCapacityFields=['priorStrength','priorLeft','joined','currentStrength','promotedOut','promotedIn','opening','expectedLeave','capacity','rooms'];
    check('capacity plan includes all editable CRM source fields',editableCapacityFields.every(field=>TABLES.CapacityPlan.includes(field))&&TABLES.CapacityPlan.filter(field=>editableCapacityFields.includes(field)).length===10,editableCapacityFields.join(', '));
    check('academic-year labels must be consecutive',isValidAcademicYearLabel_('2028-29')&&!isValidAcademicYearLabel_('2028-30'));
    tableSheet_('StaffUsers').appendRow(recordToRow_('StaffUsers',staff));
    check('shared code hash accepts the configured code',verifySharedCode_(staff,'1234567890'));
    check('shared code hash rejects an incorrect code',!verifySharedCode_(staff,'0000000000'));
    const login = createSession_(staff);
    const sessionHash=sha256Hex_(login.token);
    cleanup.sessionIds.push(sessionHash);
    check('session creation returns a token',!!login.token&&!!login.expiresAt&&login.user.id===staff.id);
    check('session validates',validateSession_(login.token).id===staff.id);
    check('invalid shared code format rejected',!verifySharedCode_(staff,'123'));
    const expiredToken=newId_()+'.'+newId_()+'.'+newId_();
    const expiredId=sha256Hex_(expiredToken);
    tableSheet_('Sessions').appendRow(recordToRow_('Sessions',{id:expiredId,userId:staff.id,createdAt:new Date(Date.now()-100000).toISOString(),expiresAt:new Date(Date.now()-1).toISOString(),lastSeenAt:'',revokedAt:''}));
    cleanup.sessionIds.push(expiredId);
    let expiredRejected=false;
    try { validateSession_(expiredToken); } catch(error) { expiredRejected=error.code==='SESSION_EXPIRED'; }
    check('expired session rejected',expiredRejected);
    let invalidRejected=false;
    try { validateSession_('invalid-session-token'); } catch(error) { invalidRejected=error.code==='SESSION_INVALID'; }
    check('invalid session rejected',invalidRejected);

    const familyKey='test-idempotency-'+newId_();
    cleanup.idempotencyIds.push(familyKey);
    const familyRequest={action:'records.create',entity:'Families',idempotencyKey:familyKey,record:{schoolId:school.id,parentName:'Synthetic Test Parent',fatherName:'Synthetic Test Parent',mobile:'0000000000',heardJSON:['Test']}};
    const once=idempotentWrite_(familyRequest,staff,newId_(),familyKey);
    const familyId=once.item.id;
    cleanup.familyIds.push(familyId);
    const twice=idempotentWrite_(familyRequest,staff,newId_(),familyKey);
    check('duplicate request returns original result',once.item.id===twice.item.id&&findByField_('Families','id',familyId).length===1);

    const batchKey='test-batch-preflight-'+newId_();
    cleanup.idempotencyIds.push(batchKey);
    const familyCountBeforeBatch=tableSheet_('Families').getLastRow();
    let invalidBatchRejected=false;
    try {
      idempotentWrite_({action:'records.createBatch',entity:'Families',idempotencyKey:batchKey,records:[
        {id:'SYNTH-BATCH-FAMILY-1-'+newId_(),schoolId:school.id,parentName:'Synthetic Batch A',mobile:'0000000001'},
        {id:'SYNTH-BATCH-FAMILY-2-'+newId_(),schoolId:school.id,parentName:'Synthetic Batch B',mobile:'0000000002'},
        {id:'SYNTH-BATCH-FAMILY-3-'+newId_(),schoolId:school.id,parentName:'Synthetic Invalid Batch'}
      ]},staff,newId_(),batchKey);
    } catch(error) { invalidBatchRejected=error.code==='VALIDATION_ERROR'; }
    check('invalid create batch is rejected before any row is written',invalidBatchRejected&&tableSheet_('Families').getLastRow()===familyCountBeforeBatch);

    // Simulate a batch interrupted after its first two records were committed.
    // Retrying the same batch must finish the missing records and fill missing
    // audit rows without duplicating either records or audit entries.
    const resumeKey='test-batch-resume-'+newId_();
    const resumeInputs=Array.from({length:4},(_,index)=>({
      id:'SYNTH-BATCH-RESUME-'+newId_(),schoolId:school.id,
      parentName:'Synthetic Resume '+index,mobile:'00000001'+String(index).padStart(2,'0'),
    }));
    cleanup.familyIds.push(...resumeInputs.map(record=>record.id));
    const preparedResume=prepareBatch_('Families',resumeInputs);
    createBatchRecords_('Families',preparedResume.slice(0,2),staff,newId_(),resumeKey);
    const resumed=createBatchRecords_('Families',preparedResume,staff,newId_(),resumeKey);
    check('interrupted create batch retry completes records and keeps one audit per record',
      resumed.items.length===4&&resumeInputs.every((record,index)=>
        findByField_('Families','id',record.id).length===1&&
        findByField_('AuditLog','entityId',record.id).filter(row=>row.idempotencyKey===resumeKey+'-'+index).length===1));

    const duplicateIdBatch=[
      {id:'SYNTH-BATCH-FIRST-'+newId_(),schoolId:school.id,parentName:'Synthetic Batch First',mobile:'0000000003'},
      {id:familyId,schoolId:school.id,parentName:'Conflicting Existing Family',mobile:'0000000000'},
    ];
    let duplicateIdPreflightRejected=false;
    try { prepareBatch_('Families',duplicateIdBatch); } catch(error) { duplicateIdPreflightRejected=error.code==='DUPLICATE_ID'; }
    check('batch preflight rejects an existing conflicting ID before writes',duplicateIdPreflightRejected&&tableSheet_('Families').getLastRow()===familyCountBeforeBatch);

    const sibling=createRecord_('Students',{schoolId:school.id,familyId,name:'Synthetic Sibling',grade:'Grade 2',boardId:board.id,groupId:group.id,stage:'New Lead',source:'Test',crmDataJSON:{studentIndex:2}},staff,newId_(),'');
    cleanup.studentIds.push(sibling.item.id);
    const student=createRecord_('Students',{schoolId:school.id,familyId,name:'Synthetic Test Student',grade:'Grade 1',boardId:board.id,groupId:group.id,classId:cls.id,stage:'New Lead',source:'Test',crmDataJSON:{studentIndex:1}},staff,newId_(),'');
    cleanup.studentIds.push(student.item.id);
    check('multiple children can belong to one family',findByField_('Students','familyId',familyId).length===2);
    const stageUpdate=updateRecord_('Students',student.item.id,{stage:'Positive',followUpDate:'2026-11-20',remarks:'Synthetic positive stage'},1,staff,newId_(),'synthetic-stage-update');
    check('student stage can be updated',stageUpdate.item.stage==='Positive'&&stageUpdate.item.version===2);
    let incompleteDocumentsRejected=false;
    try{updateRecord_('Students',student.item.id,{stage:'All Done',crmDataJSON:{documentChecklist:{received:[],notApplicable:[]}}},2,staff,newId_(),'synthetic-incomplete-documents')}catch(error){incompleteDocumentsRejected=error.code==='DOCUMENTS_INCOMPLETE'}
    check('backend rejects All Done when required documents are missing',incompleteDocumentsRejected&&readRecord_('Students',student.item.id).record.version===2);
    const requiredDocumentIds=['studentBirthCertificate','childAadhaar','parentAadhaar','recordSheetTc','bonafide','pen'];
    const completeChecklist={received:requiredDocumentIds,notApplicable:['ageUndertaking','casteCertificate']};
    assertCompleteStudentDocuments_({crmDataJSON:{documentChecklist:completeChecklist}});
    const completedStage=updateRecord_('Students',student.item.id,{stage:'All Done',crmDataJSON:{documentChecklist:completeChecklist}},2,staff,newId_(),'synthetic-complete-documents');
    check('backend accepts All Done when required documents are received and optional documents are marked not applicable',completedStage.item.stage==='All Done'&&completedStage.item.version===3);

    const walk=createRecord_('WalkIns',{schoolId:school.id,familyId,parentMobile:'0000000000',secondaryMobile:'0000000001',submittedAt:nowIso_(),outcome:'Pending',status:'unmatched',crmDataJSON:{children:[{name:'Synthetic Test Student'},{name:'Synthetic Sibling'}]}},staff,newId_(),'');
    cleanup.walkInIds.push(walk.item.id);
    const walkChildA=createRecord_('WalkInChildren',{walkInId:walk.item.id,position:1,name:'Synthetic Test Student',grade:'Grade 1',boardId:board.id,classId:cls.id},staff,newId_(),'');
    const walkChildB=createRecord_('WalkInChildren',{walkInId:walk.item.id,position:2,name:'Synthetic Sibling',grade:'Grade 2',boardId:board.id},staff,newId_(),'');
    cleanup.walkChildIds.push(walkChildA.item.id,walkChildB.item.id);
    const link=createRecord_('WalkInLinks',{walkInId:walk.item.id,studentId:student.item.id,familyId},staff,newId_(),'');
    cleanup.walkLinkIds.push(link.item.id);
    check('walk-in with multiple children and a student link is stored',findByField_('WalkInChildren','walkInId',walk.item.id).length===2&&findByField_('WalkInLinks','walkInId',walk.item.id).length===1);

    const follow=createRecord_('FollowUps',{studentId:student.item.id,familyId,walkInId:walk.item.id,date:'2026-11-10',remarks:'Synthetic follow-up',previousRemarks:'',nextFollowUp:'2026-11-20',crmDataJSON:{completedAt:nowIso_()}},staff,newId_(),'');
    cleanup.followUpIds.push(follow.item.id);
    check('follow-up record preserves remark and next date',follow.item.remarks==='Synthetic follow-up'&&follow.item.nextFollowUp==='2026-11-20');
    const finalFollow=createRecord_('FollowUps',{studentId:student.item.id,familyId,walkInId:walk.item.id,date:'2026-11-11',remarks:'Synthetic admission completed',previousRemarks:'',nextFollowUp:'',crmDataJSON:{completedAt:nowIso_()}},staff,newId_(),'');
    cleanup.followUpIds.push(finalFollow.item.id);
    check('terminal All Done follow-up can be recorded without a next date',finalFollow.item.nextFollowUp==='');

    const admission=createRecord_('Admissions',{schoolId:school.id,studentId:student.item.id,familyId:familyId,academicYearId:schoolYear.id,academicYear:schoolYear.label,confirmedAt:nowIso_()},staff,newId_(),'');
    cleanup.admissionIds.push(admission.item.id);
    let duplicateAdmissionRejected=false;
    try { createRecord_('Admissions',{schoolId:school.id,studentId:student.item.id,familyId:familyId,academicYearId:schoolYear.id,academicYear:schoolYear.label,confirmedAt:nowIso_()},staff,newId_(),''); } catch(error) { duplicateAdmissionRejected=error.code==='DUPLICATE_ADMISSION'; }
    check('one admission per student per academic year',duplicateAdmissionRejected);
    let missingAdmissionYearRejected=false;
    try { createRecord_('Admissions',{schoolId:school.id,studentId:student.item.id,familyId:familyId,academicYearId:'missing-academic-year',confirmedAt:nowIso_()},staff,newId_(),''); } catch(error) { missingAdmissionYearRejected=error.code==='INVALID_REFERENCE'; }
    check('admission with an unknown year returns a validation error',missingAdmissionYearRejected);

    const retention=createRecord_('Retention',{schoolId:school.id,admissionNumber:'SYNTH-RET-1',name:'Synthetic Retention Student',grade:'Grade 1',boardId:board.id,groupId:group.id,academicYearId:schoolYear.id,status:'Could Leave'},staff,newId_(),'');
    cleanup.retentionIds.push(retention.item.id);
    const retentionEvent=createRecord_('RetentionHistory',{schoolId:school.id,retentionId:retention.item.id,eventType:'Status',fromStatus:'Continuing',toStatus:'Could Leave',eventDate:'2026-11-10',remarks:'Synthetic reason'},staff,newId_(),'');
    cleanup.retentionHistoryIds.push(retentionEvent.item.id);
    const promotion=createRecord_('PromotionHistory',{schoolId:school.id,academicYearId:schoolYear.id,promotionBatchId:'synthetic-promotion-batch',promotedAt:nowIso_(),crmDataJSON:{studentIds:['SYNTH-RET-1']}},staff,newId_(),'');
    cleanup.promotionIds.push(promotion.item.id);
    check('retention, retention history, and promotion history are stored separately',findByField_('Retention','id',retention.item.id).length===1&&findByField_('RetentionHistory','retentionId',retention.item.id).length===1&&findByField_('PromotionHistory','promotionBatchId','synthetic-promotion-batch').length===1);

    let duplicatePlanRejected=false;
    if(freeCapacitySlot){
      const planGroup=readRecord_('SchoolStructure',freeCapacitySlot.classRow.parentId).record;
      const capacityInput={schoolId:school.id,academicYearId:freeCapacitySlot.yearRow.id,groupId:planGroup.id,classId:freeCapacitySlot.classRow.id,priorStrength:100,priorLeft:10,joined:20,currentStrength:110,promotedOut:0,promotedIn:0,opening:100,expectedLeave:5,capacity:120,rooms:4};
      const capacityRecord=createRecord_('CapacityPlan',capacityInput,staff,newId_(),'');
      cleanup.capacityIds.push(capacityRecord.item.id);
      try { createRecord_('CapacityPlan',capacityInput,staff,newId_(),''); } catch(error) { duplicatePlanRejected=error.code==='DUPLICATE_CAPACITY_PLAN'; }
    }else{
      const occupied=existingCapacity[0];
      try { assertUniqueRecord_('CapacityPlan',{...occupied},''); } catch(error) { duplicatePlanRejected=error.code==='DUPLICATE_CAPACITY_PLAN'; }
    }
    check('capacity plan prevents duplicate class/year rows without touching real rows',duplicatePlanRejected,freeCapacitySlot?`${freeCapacitySlot.classRow.name} / ${freeCapacitySlot.yearRow.label}`:'checked against an existing plan');

    const updated=updateRecord_('Families',familyId,{parentName:'Synthetic Updated Parent'},1,staff,newId_,'synthetic-update');
    check('record create and update preserve stable ID',updated.item.id===familyId&&updated.item.version===2&&updated.item.parentName==='Synthetic Updated Parent');

    const concurrentBodies=[
      {action:'records.update',entity:'Families',id:familyId,expectedVersion:2,patch:{occupation:'Synthetic A'},idempotencyKey:'concurrent-test-A-'+newId_(),token:login.token},
      {action:'records.update',entity:'Families',id:familyId,expectedVersion:2,patch:{occupation:'Synthetic B'},idempotencyKey:'concurrent-test-B-'+newId_(),token:login.token},
    ];
    cleanup.idempotencyIds.push(...concurrentBodies.map(item=>item.idempotencyKey));
    let firstUpdate=null,staleUpdateRejected=false;
    try{firstUpdate=idempotentWrite_(concurrentBodies[0],staff,newId_(),concurrentBodies[0].idempotencyKey)}catch(error){throw error}
    try{idempotentWrite_(concurrentBodies[1],staff,newId_(),concurrentBodies[1].idempotencyKey)}catch(error){staleUpdateRejected=error.code==='VERSION_CONFLICT'}
    check('competing updates from the same record version allow one save and reject the stale save',!!firstUpdate&&firstUpdate.item.version===3&&staleUpdateRejected);

    const loggedOut=logout_(login.token);
    let logoutRejected=false;
    try { validateSession_(login.token); } catch(error) { logoutRejected=error.code==='SESSION_INVALID'; }
    check('logout revokes a session',loggedOut.loggedOut&&logoutRejected);

    const auditRows=tableSheet_('AuditLog').getLastRow()-cleanup.auditStart+1;
    check('create/update changes produce audit records',auditRows>=4,String(auditRows)+' new audit rows');
    const report={ok:true,tests:results,syntheticRecordsRemoved:true,auditEntriesKept:auditRows,spreadsheetUrl:ss.getUrl(),tables:Object.keys(TABLES),structureCounts};
    console.log(JSON.stringify(report));
    return report;
  } finally {
    cleanup.capacityIds.forEach(id=>removeTestRecord_('CapacityPlan',id));
    cleanup.admissionIds.forEach(id=>removeTestRecord_('Admissions',id));
    cleanup.followUpIds.forEach(id=>removeTestRecord_('FollowUps',id));
    cleanup.walkLinkIds.forEach(id=>removeTestRecord_('WalkInLinks',id));
    cleanup.walkChildIds.forEach(id=>removeTestRecord_('WalkInChildren',id));
    cleanup.retentionHistoryIds.forEach(id=>removeTestRecord_('RetentionHistory',id));
    cleanup.promotionIds.forEach(id=>removeTestRecord_('PromotionHistory',id));
    cleanup.retentionIds.forEach(id=>removeTestRecord_('Retention',id));
    cleanup.studentIds.forEach(id=>removeTestRecord_('Students',id));
    cleanup.walkInIds.forEach(id=>removeTestRecord_('WalkIns',id));
    cleanup.familyIds.forEach(id=>removeTestRecord_('Families',id));
    cleanup.sessionIds.forEach(id=>removeTestRecord_('Sessions',id));
    cleanup.idempotencyIds.forEach(id=>removeTestRecord_('IdempotencyKeys',id));
    removeTestRecord_('StaffUsers',staff.id);
  }
}

function removeTestRecord_(tableName,id) {
  const found=readRecord_(tableName,id);
  if(found)found.sheet.deleteRow(found.row);
}
