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
  if(props.getProperty('SCHEMA_VERSION')==='2')return;
  const lock=LockService.getScriptLock();
  lock.waitLock(20000);
  try{
    if(props.getProperty('SCHEMA_VERSION')==='2')return;
    ensureTables_(spreadsheet_());
    props.setProperty('SCHEMA_VERSION','2');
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

