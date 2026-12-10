function initializeBackendDatabase_() {
  const props = PropertiesService.getScriptProperties();
  let ss;
  const savedId = props.getProperty('SPREADSHEET_ID');
  if (savedId) {
    ss = SpreadsheetApp.openById(savedId);
  } else {
    ss = SpreadsheetApp.create("Joshi's Vidyaniketan Admissions CRM Database");
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }
  ensureTables_(ss);
  const setup = seedSchoolConfiguration_(ss);
  clearBootstrapCache_();
  return {ok: true, spreadsheetId: ss.getId(), spreadsheetUrl: ss.getUrl(), ...setup};
}

function ensureCurrentSchema_() {
  const props=PropertiesService.getScriptProperties();
  if(props.getProperty('SCHEMA_VERSION')==='5')return;
  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try{
    if(props.getProperty('SCHEMA_VERSION')==='5')return;
    ensureTables_(spreadsheet_());
    props.setProperty('SCHEMA_VERSION','5');
  }finally{lock.releaseLock();}
}

function ensureTables_(ss) {
  Object.keys(TABLES).forEach((tableName, index) => {
    let sheet = ss.getSheetByName(tableName);
    if (!sheet && index === 0) {
      const first = ss.getSheets()[0];
      if (first && first.getLastRow() === 0 && first.getName() === 'Sheet1') {
        first.setName(tableName);
        sheet = first;
      }
    }
    if (!sheet) sheet = ss.insertSheet(tableName);
    const expected = TABLES[tableName];
    if (sheet.getLastRow() === 0) sheet.getRange(1, 1, 1, expected.length).setValues([expected]);
    else {
      const existing = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), expected.length)).getValues()[0].filter(String);
      if (JSON.stringify(existing) !== JSON.stringify(expected)) {
        const priorCapacityHeader=expected.map(field=>field==='rooms'?'sections':field);
        if (tableName==='CapacityPlan'&&sheet.getLastRow()===1&&JSON.stringify(existing)===JSON.stringify(priorCapacityHeader)) {
          sheet.getRange(1,1,1,expected.length).setValues([expected]);
        } else if (existing.length<expected.length&&expected.slice(0,existing.length).join('|')===existing.join('|')) {
          sheet.getRange(1,existing.length+1,1,expected.length-existing.length).setValues([expected.slice(existing.length)]);
        } else throw apiError_('HEADER_MISMATCH', 'Existing headers do not match for ' + tableName + '.');
      }
    }
    sheet.setFrozenRows(1);
  });
}

function seedSchoolConfiguration_(ss) {
  const sheet = ss.getSheetByName('Schools');
  let school = findByField_('Schools', 'code', 'JOSHI-VIDYANIKETAN')[0];
  const now = nowIso_();
  if (!school) {
    school = {id:newId_(),name:"Joshi's Vidyaniketan",code:'JOSHI-VIDYANIKETAN',status:'active',createdAt:now,updatedAt:now};
    sheet.appendRow(recordToRow_('Schools', school));
  }

  const years = ['2025-26','2026-27','2027-28'];
  const yearIds = {};
  years.forEach((label, index) => {
    let record = findByField_('AcademicYears','label',label).find(row => row.schoolId === school.id);
    if (!record) {
      record = {id:newId_(),schoolId:school.id,label,startDate:'',endDate:'',status:index < 2 ? 'historical' : 'planning',isCurrent:label === '2027-28',createdAt:now,updatedAt:now};
      ss.getSheetByName('AcademicYears').appendRow(recordToRow_('AcademicYears', record));
    }
    yearIds[label] = record.id;
  });

  const structure = createSchoolStructure_(school.id, now);
  const currentYearId = yearIds['2027-28'];
  const settings = [
    ['schoolName', "Joshi's Vidyaniketan"],
    ['currentAcademicYear', '2027-28'],
    ['currentAcademicYearId', currentYearId],
    ['documents', ['Birth certificate','Previous school record','Photographs','Aadhaar copy']],
  ];
  settings.forEach(([key,value]) => upsertSetting_(ss, school.id, key, value, now));
  return {schoolId:school.id, academicYearIds:yearIds, structureCounts:structure};
}

// Idempotent, private admin operation used to establish the requested school portals.
function provisionAdditionalSchoolPortals_(actorUserId){
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const now=nowIso_(),joshi=findByField_('Schools','code','JOSHI-VIDYANIKETAN')[0];
    if(!joshi)throw apiError_('SCHOOL_NOT_CONFIGURED','The existing school is not configured.');
    const primary=findByField_('StaffUsers','username','shared-staff')[0];
    if(!primary)throw apiError_('STAFF_NOT_CONFIGURED','The existing 2028 portal user is missing.');
    const primaryRecord=readRecord_('StaffUsers',primary.id).record;
    if(primaryRecord.schoolId!==joshi.id||JSON.stringify(primaryRecord.groupScopeJSON||[])!=='[]'){
      primaryRecord.schoolId=joshi.id;primaryRecord.groupScopeJSON=[];primaryRecord.updatedAt=now;
      const primaryFound=readRecord_('StaffUsers',primary.id);primaryFound.sheet.getRange(primaryFound.row,1,1,TABLES.StaffUsers.length).setValues([recordToRow_('StaffUsers',primaryRecord)]);
    }
    const schoolSpecs=[
      {name:'Kakatiya School',code:'KAKATIYA-SCHOOL',portalUser:'portal-kakatiya',accessCode:'2025',groupCode:'group:kakatiya-school',groupName:'Kakatiya School',gradeLimit:10,count:20},
      {name:'Sri Gayatri School',code:'SRI-GAYATRI-SCHOOL',portalUser:'portal-sri-gayatri',accessCode:'2026',groupCode:'group:sri-gayatri-school',groupName:'Sri Gayatri School',gradeLimit:7,count:5},
    ];
    schoolSpecs.forEach(spec=>{
      const group=findByField_('SchoolStructure','code',spec.groupCode)[0];
      if(!group||group.schoolId!==joshi.id)provisionSchoolPortal_(spec,now);
    });
    const moved=mergeOtherSchoolGroupsIntoJoshi_(joshi,schoolSpecs,now,actorUserId||'system-setup');
    const joshiGroups=findByField_('SchoolStructure','schoolId',joshi.id).filter(row=>row.entityType==='group');
    setPortalScope_('portal-2029','2029',joshi.id,joshiGroups.filter(row=>row.code!=='group:eurokids').map(row=>row.code),'school-admin',now);
    setPortalScope_('portal-2030','2030',joshi.id,joshiGroups.filter(row=>row.code==='group:eurokids').map(row=>row.code),'school-admin',now);
    setPortalScope_('portal-kakatiya','2025',joshi.id,['group:kakatiya-school'],'school-admin',now);
    setPortalScope_('portal-sri-gayatri','2026',joshi.id,['group:sri-gayatri-school'],'school-admin',now);
    clearBootstrapCache_();
    return{ok:true,mergedGroups:moved.groups,updatedRecords:moved.records,portals:[{name:"Joshi's Group of Schools",code:'2028',groups:'SSC, CBSE, EuroKids and Other Schools'},{name:"Joshi's Group of Schools",code:'2029',groups:'All except EUROKIDS'},{name:"Joshi's Group of Schools",code:'2030',groups:'EUROKIDS only'},{name:'Kakatiya School',code:'2025',groups:'Kakatiya School only'},{name:'Sri Gayatri School',code:'2026',groups:'Sri Gayatri School only'}]};
  }finally{lock.releaseLock();}
}

function setPortalScope_(username,code,schoolId,groupScope,role,now){
  const user=findByField_('StaffUsers','username',username)[0];
  if(!user){provisionPortalUser_(username,code,schoolId,groupScope,role,now);return;}
  const record=readRecord_('StaffUsers',user.id).record;
  if(record.schoolId===schoolId&&JSON.stringify(record.groupScopeJSON||[])===JSON.stringify(groupScope))return;
  record.schoolId=schoolId;record.groupScopeJSON=groupScope;record.updatedAt=now;
  const found=readRecord_('StaffUsers',record.id);found.sheet.getRange(found.row,1,1,TABLES.StaffUsers.length).setValues([recordToRow_('StaffUsers',record)]);
}

function mergeOtherSchoolGroupsIntoJoshi_(joshi,specs,now,actorUserId){
  const structureSheet=tableSheet_('SchoolStructure'),structureValues=structureSheet.getDataRange().getValues();
  const structure=recordsFromTableValues_('SchoolStructure',structureValues);
  let board=structure.find(row=>row.schoolId===joshi.id&&row.entityType==='board'&&row.code==='board:other-schools');
  if(!board){
    board={id:newId_(),schoolId:joshi.id,entityType:'board',parentId:'',code:'board:other-schools',name:'Other Schools',sortOrder:5,isActive:true,promotesToId:'',externalExit:false,createdAt:now,updatedAt:now};
    structureSheet.appendRow(recordToRow_('SchoolStructure',board));
  }
  const yearMap=new Map(findByField_('AcademicYears','schoolId',joshi.id).map(row=>[row.label,row.id]));
  const sources=new Map();
  specs.forEach(spec=>{const source=findByField_('Schools','code',spec.code).find(row=>row.status==='active');if(!source)throw apiError_('SCHOOL_NOT_CONFIGURED','Missing school '+spec.name+'.');sources.set(spec.code,source);});
  // Preflight every capacity row before moving any school record.
  specs.forEach(spec=>{
    const source=sources.get(spec.code),sourceYears=new Map(findByField_('AcademicYears','schoolId',source.id).map(row=>[row.id,row.label]));
    findByField_('CapacityPlan','schoolId',source.id).forEach(plan=>{const targetYear=yearMap.get(sourceYears.get(plan.academicYearId));if(targetYear&&findByField_('CapacityPlan','classId',plan.classId).some(existing=>existing.id!==plan.id&&existing.schoolId===joshi.id&&existing.academicYearId===targetYear))throw apiError_('DUPLICATE_CAPACITY_PLAN','A Joshi capacity row already exists for '+spec.name+'. Resolve it before merging.');});
  });
  const totals={groups:0,records:0};
  specs.forEach((spec,index)=>{
    const source=sources.get(spec.code);let group=findByField_('SchoolStructure','code',spec.groupCode)[0];
    if(!group)throw apiError_('GROUP_NOT_CONFIGURED','Missing group '+spec.groupName+'.');
    const sourceSchoolId=group.schoolId,classRows=findByField_('SchoolStructure','schoolId',sourceSchoolId).filter(row=>row.entityType==='class'&&row.parentId===group.id),classIds=new Set(classRows.map(row=>row.id));
    const sourceYears=new Map(findByField_('AcademicYears','schoolId',source.id).map(row=>[row.id,row.label]));
    if(group.schoolId!==joshi.id||group.parentId!==board.id){
      const before={schoolId:group.schoolId,parentId:group.parentId};group.schoolId=joshi.id;group.parentId=board.id;group.sortOrder=7+index;group.updatedAt=now;
      const found=readRecord_('SchoolStructure',group.id);found.sheet.getRange(found.row,1,1,TABLES.SchoolStructure.length).setValues([recordToRow_('SchoolStructure',group)]);totals.groups++;
      appendAudit_(actorUserId,'merge','SchoolStructure',group.id,newId_(),'merge-'+group.id,before,{schoolId:joshi.id,parentId:board.id});
    }
    classRows.forEach(cls=>{if(cls.schoolId===joshi.id)return;cls.schoolId=joshi.id;cls.updatedAt=now;const found=readRecord_('SchoolStructure',cls.id);found.sheet.getRange(found.row,1,1,TABLES.SchoolStructure.length).setValues([recordToRow_('SchoolStructure',cls)]);totals.records++;});
    const walkInIds=new Set(findByField_('WalkIns','schoolId',source.id).map(row=>row.id));
    const remapYear=record=>{if(record.academicYearId&&sourceYears.has(record.academicYearId)){const target=yearMap.get(sourceYears.get(record.academicYearId));if(target)record.academicYearId=target;}};
    ['Families','Students','WalkIns','Admissions','Retention','RetentionHistory','PromotionHistory','CapacityPlan'].forEach(table=>{
      findByField_(table,'schoolId',source.id).forEach(record=>{
        remapYear(record);
        if(table==='Students'){record.boardId=board.id;record.groupId=group.id;if(record.crmDataJSON&&typeof record.crmDataJSON==='object')record.crmDataJSON={...record.crmDataJSON,board:'Other Schools',group:group.name,groups:[group.name]};}
        if(table==='CapacityPlan')record.groupId=group.id;
        record.schoolId=joshi.id;record.updatedAt=now;
        const found=readRecord_(table,record.id);found.sheet.getRange(found.row,1,1,TABLES[table].length).setValues([recordToRow_(table,record)]);totals.records++;
      });
    });
    // Catch students already consolidated by an interrupted earlier attempt.
    findByField_('Students','schoolId',joshi.id).filter(row=>classIds.has(row.classId)&&row.boardId!==board.id).forEach(record=>{record.boardId=board.id;record.groupId=group.id;if(record.crmDataJSON&&typeof record.crmDataJSON==='object')record.crmDataJSON={...record.crmDataJSON,board:'Other Schools',group:group.name,groups:[group.name]};record.updatedAt=now;const found=readRecord_('Students',record.id);found.sheet.getRange(found.row,1,1,TABLES.Students.length).setValues([recordToRow_('Students',record)]);totals.records++;});
    const childSheet=tableSheet_('WalkInChildren'),children=childSheet.getDataRange().getValues();
    for(let i=1;i<children.length;i++){const child=rowToRecord_('WalkInChildren',children[i]);if(walkInIds.has(child.walkInId)&&child.boardId!==board.id){child.boardId=board.id;if(child.crmDataJSON&&typeof child.crmDataJSON==='object')child.crmDataJSON={...child.crmDataJSON,board:'Other Schools',group:group.name};child.updatedAt=now;childSheet.getRange(i+1,1,1,TABLES.WalkInChildren.length).setValues([recordToRow_('WalkInChildren',child)]);totals.records++;}}
  });
  invalidateBootstrapTable_('SchoolStructure');
  ['Families','Students','WalkIns','Admissions','Retention','RetentionHistory','PromotionHistory','CapacityPlan'].forEach(invalidateBootstrapTable_);
  appendAudit_(actorUserId,'merge','Schools',joshi.id,newId_(),'merge-other-schools-summary',{schoolIds:specs.map(spec=>sources.get(spec.code).id)},{boardId:board.id,groups:specs.map(spec=>spec.groupCode),records:totals.records});
  return totals;
}

function provisionPortalUser_(username,code,schoolId,groupScope,role,now){
  let user=findByField_('StaffUsers','username',username)[0];
  const record=user?readRecord_('StaffUsers',user.id).record:{id:newId_(),username,role,status:'active',createdAt:now};
  record.passwordSalt=newId_()+newId_();record.passwordHash=sharedCodeHash_(code,record.passwordSalt);record.passwordIterations=PASSWORD_ITERATIONS;
  record.schoolId=schoolId;record.groupScopeJSON=groupScope;record.role=role;record.status='active';record.updatedAt=now;
  const sheet=tableSheet_('StaffUsers');
  if(user){const found=readRecord_('StaffUsers',user.id);found.sheet.getRange(found.row,1,1,TABLES.StaffUsers.length).setValues([recordToRow_('StaffUsers',record)])}
  else sheet.appendRow(recordToRow_('StaffUsers',record));
  return record;
}

function provisionSchoolPortal_(spec,now){
  let school=findByField_('Schools','code',spec.code)[0];
  if(!school){school={id:newId_(),name:spec.name,code:spec.code,status:'active',createdAt:now,updatedAt:now};tableSheet_('Schools').appendRow(recordToRow_('Schools',school))}
  const yearIds={};
  ['2026-27','2027-28'].forEach((label,index)=>{
    let row=findByField_('AcademicYears','label',label).find(item=>item.schoolId===school.id);
    if(!row){row={id:newId_(),schoolId:school.id,label,startDate:'',endDate:'',status:index?'planning':'historical',isCurrent:!!index,createdAt:now,updatedAt:now};tableSheet_('AcademicYears').appendRow(recordToRow_('AcademicYears',row))}
    yearIds[label]=row.id;
  });
  const structure=findByField_('SchoolStructure','schoolId',school.id),byCode=new Map(structure.map(row=>[row.code,row]));
  const ensure=(type,parent,code,name,order,extra={})=>{
    let row=byCode.get(code);
    if(!row){row={id:newId_(),schoolId:school.id,entityType:type,parentId:parent||'',code,name,sortOrder:order,isActive:true,promotesToId:'',externalExit:false,createdAt:now,updatedAt:now,...extra};tableSheet_('SchoolStructure').appendRow(recordToRow_('SchoolStructure',row));byCode.set(code,row)}
    return row;
  };
  const board=ensure('board','',`board:${spec.code.toLowerCase()}`,'SSC',1),undecided=ensure('board','','board:not-yet-decided','Not Yet Decided',2);
  const group=ensure('group',board.id,spec.groupCode,spec.groupName,1);
  const grades=['Nursery','LKG','UKG',...Array.from({length:spec.gradeLimit},(_,i)=>`SSC ${i+1}`)];
  const classes=grades.map((grade,index)=>({grade,row:ensure('class',group.id,`class:${spec.code.toLowerCase()}:${grade.toLowerCase().replace(/\s+/g,'-')}`,grade,index+1)}));
  classes.forEach((item,index)=>{const next=classes[index+1]?.row;item.row.promotesToId=next?.id||'';item.row.externalExit=!next;const found=readRecord_('SchoolStructure',item.row.id);found.sheet.getRange(found.row,1,1,TABLES.SchoolStructure.length).setValues([recordToRow_('SchoolStructure',item.row)])});
  const targets=tableSheet_('CapacityPlan');
  classes.forEach((item,index)=>{
    const existing=findByField_('CapacityPlan','classId',item.row.id).find(row=>row.academicYearId===yearIds['2027-28']);
    if(existing)return;
    const incoming=index===0?0:spec.count;
    const record={id:`CP-${school.id}-${item.row.id}`,schoolId:school.id,academicYearId:yearIds['2027-28'],groupId:group.id,classId:item.row.id,priorStrength:0,priorLeft:0,joined:0,currentStrength:spec.count,promotedOut:spec.count,promotedIn:incoming,opening:incoming,expectedLeave:0,capacity:0,rooms:0,crmDataJSON:{priorStrength:0,priorLeft:0,joined:0,currentStrength:spec.count,promotedOut:spec.count,promotedIn:incoming,opening:incoming,expectedLeave:0,capacity:0,rooms:0}};
    targets.appendRow(recordToRow_('CapacityPlan',record));
  });
  [['schoolName',spec.name],['year','2027-28'],['heardSources',['Word of Mouth','Social Media','Banners / Flex','Referred by Parent / Staff']],['backendMigrationComplete',true]].forEach(([key,value])=>upsertSetting_(spreadsheet_(),school.id,key,value,now));
  provisionPortalUser_(spec.portalUser,spec.accessCode,school.id,[spec.groupCode],'school-admin',now);
  return{name:spec.name,code:spec.accessCode,classes:classes.length,strengthPerClass:spec.count,academicYear:'2026-27 actual; promoted into 2027-28'};
}

function createSchoolStructure_(schoolId, now) {
  const sheet = spreadsheet_().getSheetByName('SchoolStructure');
  const existing = findByField_('SchoolStructure','schoolId',schoolId);
  const byCode = new Map(existing.map(row => [row.code,row]));
  const entities = [];
  const add = (entityType, parentId, code, name, sortOrder, extra={}) => {
    let row = byCode.get(code);
    if (!row) row = {id:newId_(),schoolId,entityType,parentId:parentId||'',code,name,sortOrder,isActive:true,promotesToId:'',externalExit:false,createdAt:now,updatedAt:now,...extra};
    else Object.assign(row,{schoolId,entityType,parentId:parentId||'',name,sortOrder,isActive:true,updatedAt:now,...extra});
    byCode.set(code,row);
    entities.push(row);
    return row;
  };

  const boards = {
    SSC:add('board','', 'board:ssc','SSC',1),
    CBSE:add('board','', 'board:cbse','CBSE',2),
    EUROKIDS:add('board','', 'board:eurokids','EuroKids',3),
    UNDECIDED:add('board','', 'board:not-yet-decided','Not Yet Decided',4),
  };
  const groupSpecs = [
    ['ssc-kg','SSC KG','SSC',1,['PG','Nursery','LKG','UKG']],
    ['eurokids','EUROKIDS','EUROKIDS',2,['PG','Nursery','E.Jr','E.Sr']],
    ['ssc-1-5','SSC 1-5','SSC',3,[1,2,3,4,5].map(n=>'SSC '+n)],
    ['ssc-6-10','SSC 6-10','SSC',4,[6,7,8,9,10].map(n=>'SSC '+n)],
    ['cbse-1-5','CBSE 1-5','CBSE',5,[1,2,3,4,5].map(n=>'CBSE '+n)],
    ['cbse-6-10','CBSE 6-10','CBSE',6,[6,7,8,9,10].map(n=>'CBSE '+n)],
  ];
  const groups = {};
  const classes = {};
  groupSpecs.forEach(([groupCode,groupName,boardKey,sortOrder,classNames]) => {
    const group = add('group',boards[boardKey].id,'group:'+groupCode,groupName,sortOrder);
    groups[groupCode] = group;
    classNames.forEach((name, index) => {
      const key = classCode_(boardKey, name);
      const cls = add('class',group.id,'class:'+key,name,index+1);
      classes[key] = cls;
    });
  });
  const nextMap = {
    'SSC:PG':'SSC:Nursery','SSC:Nursery':'SSC:LKG','SSC:LKG':'SSC:UKG','SSC:UKG':'SSC:SSC 1',
    'EUROKIDS:PG':'EUROKIDS:Nursery','EUROKIDS:Nursery':'EUROKIDS:E.Jr','EUROKIDS:E.Jr':'EUROKIDS:E.Sr',
  };
  ['SSC','CBSE'].forEach(board => {
    for (let grade=1; grade<10; grade++) nextMap[board+':'+board+' '+grade] = board+':'+board+' '+(grade+1);
  });
  entities.forEach(row => {
    if (row.entityType !== 'class') return;
    const board = row.code.split(':')[1];
    const nextCode = nextMap[board+':'+row.name];
    row.promotesToId = nextCode && classes[nextCode] ? classes[nextCode].id : '';
    row.externalExit = !row.promotesToId;
    row.updatedAt = now;
  });
  const latest = findByField_('SchoolStructure','schoolId',schoolId);
  const persisted = new Set(latest.map(row => row.code));
  const allRows = entities.filter(row => !persisted.has(row.code));
  if (allRows.length) sheet.getRange(sheet.getLastRow()+1,1,allRows.length,TABLES.SchoolStructure.length).setValues(allRows.map(row=>recordToRow_('SchoolStructure',row)));
  const updates = entities.filter(row => persisted.has(row.code));
  updates.forEach(row => {
    const existingRow = readRecord_('SchoolStructure',row.id);
    if (existingRow) existingRow.sheet.getRange(existingRow.row,1,1,TABLES.SchoolStructure.length).setValues([recordToRow_('SchoolStructure',row)]);
  });
  return {boards:Object.keys(boards).length,groups:Object.keys(groups).length,classes:Object.keys(classes).length};
}

function classCode_(boardKey, name) { return boardKey+':'+name; }

// Deactivates the removed second-shift EuroKids classes while preserving student history.
function deactivateEuroKidsShiftTwo_() {
  const props=PropertiesService.getScriptProperties();
  const migrationKey='EUROKIDS_SHIFT_TWO_DEACTIVATED_V1';
  if(props.getProperty(migrationKey)==='1')return;
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    // Bootstrap runs on every sign-in. Recheck under the lock, then record the
    // one-time migration so routine logins do not scan and lock SchoolStructure.
    if(props.getProperty(migrationKey)==='1')return;
    const now=nowIso_(),school=findByField_('Schools','code','JOSHI-VIDYANIKETAN')[0];
    if(!school)throw apiError_('SCHOOL_NOT_CONFIGURED','School setup is missing.');
    const structure=findByField_('SchoolStructure','schoolId',school.id),group=structure.find(row=>row.entityType==='group'&&row.code==='group:eurokids');
    if(!group)throw apiError_('EUROKIDS_GROUP_MISSING','EuroKids group is missing from SchoolStructure.');
    const disabled=new Set(['PG-2','Nursery-2','E.Jr-2','E.Sr-2']);
    const nextNames={'PG-2':'Nursery','Nursery-2':'E.Jr','E.Jr-2':'E.Sr'};
    const byName=new Map(structure.filter(row=>row.entityType==='class'&&row.parentId===group.id).map(row=>[row.name,row]));
    let changed=false;
    for(const row of byName.values()){
      if(!disabled.has(row.name)||row.isActive===false)continue;
      const nextName=nextNames[row.name];
      row.isActive=false;
      row.promotesToId=nextName?byName.get(nextName)?.id||'':'';
      row.externalExit=!row.promotesToId;
      row.updatedAt=now;
      const found=readRecord_('SchoolStructure',row.id);
      found.sheet.getRange(found.row,1,1,TABLES.SchoolStructure.length).setValues([recordToRow_('SchoolStructure',row)]);
      changed=true;
    }
    if(changed)invalidateBootstrapTable_('SchoolStructure');
    props.setProperty(migrationKey,'1');
  }finally{lock.releaseLock();}
}
function upsertSetting_(ss, schoolId, key, value, now) {
  const existing = findByField_('SchoolSettings','settingKey',key).find(row=>row.schoolId===schoolId);
  const record = existing || {id:newId_(),schoolId,settingKey:key,updatedBy:''};
  record.valueJSON = JSON.stringify(value);
  record.updatedAt = now;
  if (existing) {
    const found = readRecord_('SchoolSettings',existing.id);
    found.sheet.getRange(found.row,1,1,TABLES.SchoolSettings.length).setValues([recordToRow_('SchoolSettings',record)]);
  } else ss.getSheetByName('SchoolSettings').appendRow(recordToRow_('SchoolSettings',record));
}

