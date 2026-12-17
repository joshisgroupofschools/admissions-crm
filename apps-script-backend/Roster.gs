function rosterText_(value){return String(value==null?'':value).trim();}
function rosterKey_(value){return rosterText_(value).toLowerCase().replace(/[\u2013\u2014\u2212]/g,'-').replace(/\s+/g,' ');}
function rosterYear_(value){
  const text=rosterText_(value).replace(/[\u2013\u2014\u2212]/g,'-').replace(/\s/g,'');
  const match=text.match(/^(\d{4})-(\d{2}|\d{4})$/);
  if(!match)return '';
  const tail=match[2].length===4?match[2].slice(-2):match[2];
  return Number(tail)===(Number(match[1])+1)%100?`${match[1]}-${tail}`:'';
}
function stableRosterId_(schoolId,sourceSystem,sourceKey){
  return 'RSTR-'+sha256Hex_([schoolId,sourceSystem,sourceKey].join('|')).slice(0,32);
}

var ROSTER_STRUCTURE_CACHE_={};
function rosterStructure_(schoolId){
  const key=String(schoolId||'');
  if(!ROSTER_STRUCTURE_CACHE_[key]){
    const rows=findByField_('SchoolStructure','schoolId',key);
    ROSTER_STRUCTURE_CACHE_[key]={rows,groups:rows.filter(row=>row.entityType==='group'),boards:rows.filter(row=>row.entityType==='board'),classes:rows.filter(row=>row.entityType==='class'&&row.isActive!==false)};
  }
  return ROSTER_STRUCTURE_CACHE_[key];
}

function resolveRosterLocation_(schoolId,sourceSystem,rawClassName,explicitGroupCode){
  const {groups,boards,classes}=rosterStructure_(schoolId);
  const source=rosterText_(sourceSystem),raw=rosterText_(rawClassName),key=rosterKey_(raw).replace(/\s*[-–—]\s*[a-z]\s*$/i,'').trim();
  let groupCode=rosterText_(explicitGroupCode),boardName='',className='';
  if(source==='KTS'){
    groupCode=groupCode||'group:kakatiya-school';boardName='Other Schools';
    if(/nursery|nur\b/.test(key))className='Nursery';
    else if(/\blkg\b/.test(key))className='LKG';
    else if(/\bukg\b/.test(key))className='UKG';
    else{const grade=key.match(/(?:class|grade|ssc)?\s*(\d{1,2})\b/);if(grade)className='SSC '+Number(grade[1]);}
  }else{
    const board=source==='SchoolKnot SSC'?'SSC':source==='SchoolKnot CBSE'?'CBSE':source==='SchoolKnot EuroKids'?'EuroKids':'';
    if(!board)throw apiError_('INVALID_ROSTER_SOURCE','The roster source is not supported.');
    boardName=board;
    if(board==='EuroKids')groupCode='group:eurokids';
    if(/pg|play\s*group|pre\s*primary/.test(key))className='PG';
    else if(/nursery|\bnur\b/.test(key))className='Nursery';
    else if(/\blkg\b|e\.?\s*jr|euro\s*junior/.test(key))className=board==='EuroKids'?'E.Jr':'LKG';
    else if(/\bukg\b|e\.?\s*sr|euro\s*senior/.test(key))className=board==='EuroKids'?'E.Sr':'UKG';
    else{
      const grade=key.match(/(?:ssc|cbse|class|grade)?\s*(\d{1,2})\b/);
      if(grade){const number=Number(grade[1]);className=board+' '+number;groupCode=board==='SSC'?(number<=5?'group:ssc-1-5':'group:ssc-6-10'):(number<=5?'group:cbse-1-5':'group:cbse-6-10');}
    }
    if(!groupCode)groupCode=board==='SSC'?'group:ssc-kg':'';
  }
  const group=groups.find(row=>row.code===groupCode);
  if(!group)throw apiError_('ROSTER_CLASS_UNMAPPED','The roster class cannot be matched to a configured CRM group. Check the imported class name.');
  const board=boards.find(row=>row.id===group.parentId);
  if(source==='KTS')boardName=board?.name||boardName;
  const cls=classes.find(row=>row.parentId===group.id&&rosterKey_(row.name)===rosterKey_(className));
  if(!className||!cls)throw apiError_('ROSTER_CLASS_UNMAPPED','The roster class “'+raw+'” does not match an active class in '+group.name+'.');
  return{boardId:board?.id||'',groupId:group.id,classId:cls.id,groupName:group.name,className:cls.name,boardName:boardName||board?.name||''};
}

function normalizeRosterSourceRecord_(input,schoolId,sourceSystem,academicYear,sourceFetchedAt,syncId){
  if(!input||typeof input!=='object'||Array.isArray(input))throw apiError_('INVALID_ROSTER_RECORD','A roster row is invalid.');
  const sourceKey=rosterText_(input.sourceKey||input.admissionNumber||input.studentId||input.rollNumber);
  const studentName=rosterText_(input.studentName||input.name);
  const rawClassName=rosterText_(input.className||input.class);
  if(!sourceKey||!studentName||!rawClassName)throw apiError_('INVALID_ROSTER_RECORD','Each active roster row needs a source ID, student name, and class.');
  const location=resolveRosterLocation_(schoolId,sourceSystem,rawClassName,input.groupCode);
  const record={
    id:stableRosterId_(schoolId,sourceSystem,sourceKey),schoolId,sourceSystem,sourceKey,academicYear,
    admissionNumber:rosterText_(input.admissionNumber),rollNumber:rosterText_(input.rollNumber),studentName,
    className:location.className,section:rosterText_(input.section),dateOfBirth:rosterText_(input.dateOfBirth),gender:rosterText_(input.gender),
    parentName:rosterText_(input.parentName),fatherName:rosterText_(input.fatherName),motherName:rosterText_(input.motherName),
    phone:rosterText_(input.phone||input.fatherMobile),alternatePhone:rosterText_(input.alternatePhone||input.altPhone),fatherMobile:rosterText_(input.fatherMobile),motherMobile:rosterText_(input.motherMobile),
    boardId:location.boardId,groupId:location.groupId,classId:location.classId,sourceActive:input.sourceActive!==false&&String(input.sourceActive).toLowerCase()!=='false',
    expectedToLeave:false,destinationSchool:'',leavingReason:'',staffNotes:'',sourceUpdatedAt:rosterText_(input.sourceUpdatedAt),sourceFetchedAt,lastSyncId:syncId
  };
  if(record.gender&&!['Male','Female'].includes(record.gender))record.gender='';
  return record;
}

function rosterMatchScore_(candidate,incoming){
  const fields=['studentName','className','dateOfBirth','fatherMobile','motherMobile','section'];
  return fields.reduce((score,field)=>{
    const left=rosterKey_(candidate&&candidate[field]),right=rosterKey_(incoming&&incoming[field]);
    return score+(left&&right&&left===right?1:0);
  },0);
}

function rosterAdmissionMatchKey_(value){
  const text=rosterText_(value);
  if(/^\d+$/.test(text))return text.replace(/^0+(?=\d)/,'');
  return rosterKey_(text);
}

function chooseRosterCanonical_(candidates,incoming){
  return candidates.slice().sort((a,b)=>
    rosterMatchScore_(b.record,incoming)-rosterMatchScore_(a.record,incoming)||
    Number(b.record.sourceActive===true)-Number(a.record.sourceActive===true)||
    String(a.record.createdAt||'').localeCompare(String(b.record.createdAt||''))||
    String(a.record.id||'').localeCompare(String(b.record.id||''))
  )[0]||null;
}

function idempotentRosterSnapshot_(body,user,requestId){
  const key=cleanText_(body.idempotencyKey),sourceSystem=cleanText_(body.sourceSystem),academicYear=rosterYear_(body.academicYear),records=body.records;
  if(key.length<8||key.length>128)throw apiError_('IDEMPOTENCY_KEY_REQUIRED','Provide a unique key for this roster refresh.');
  if(!['SchoolKnot SSC','SchoolKnot CBSE','SchoolKnot EuroKids','KTS'].includes(sourceSystem))throw apiError_('INVALID_ROSTER_SOURCE','This upload source is not allowed.');
  if(sourceSystem==='KTS'&&user.role!=='admin')throw apiError_('FORBIDDEN','Only the school administrator can import the KTS roster.');
  if(!academicYear)throw apiError_('INVALID_ROSTER_YEAR','Choose a valid academic year for this roster.');
  if(!Array.isArray(records)||!records.length||records.length>3000)throw apiError_('INVALID_ROSTER_SNAPSHOT','The roster must contain between 1 and 3,000 students.');
  const requestHash=sha256Hex_(JSON.stringify({action:'roster.syncSnapshot',sourceSystem,academicYear,records}));
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    const previous=readRecord_('IdempotencyKeys',key);
    if(previous){
      if(previous.record.expiresAt&&new Date(previous.record.expiresAt).getTime()<=Date.now())previous.sheet.deleteRow(previous.row);
      else{
        if(previous.record.requestHash!==requestHash)throw apiError_('IDEMPOTENCY_CONFLICT','This refresh request was already used with different roster data.');
        return JSON.parse(previous.record.responseJSON);
      }
    }
    const result=writeRosterSnapshotLocked_(records,sourceSystem,academicYear,user,requestId,key);
    tableSheet_('IdempotencyKeys').appendRow(recordToRow_('IdempotencyKeys',{id:key,operation:'roster.syncSnapshot:'+sourceSystem,requestHash,responseJSON:JSON.stringify(result),actorUserId:user.id,createdAt:nowIso_(),expiresAt:new Date(Date.now()+7*24*60*60*1000).toISOString()}));
    return result;
  }finally{lock.releaseLock();}
}

function writeRosterSnapshotLocked_(inputs,sourceSystem,academicYear,user,requestId,syncId){
  const sheet=tableSheet_('StudentRoster'),lastRow=sheet.getLastRow(),now=nowIso_();
  const existing=lastRow<2?[]:sheet.getRange(2,1,lastRow-1,TABLES.StudentRoster.length).getValues().map((row,index)=>({row:index+2,record:rowToRecord_('StudentRoster',row)}));
  const byKey=new Map();existing.forEach(item=>{const key=item.record.sourceSystem+'|'+item.record.sourceKey;if(!byKey.has(key))byKey.set(key,[]);byKey.get(key).push(item);});
  const prepared=inputs.map(row=>normalizeRosterSourceRecord_(row,user.schoolId,sourceSystem,academicYear,now,syncId));
  const seen=new Set(),allowedCodes=new Set(Array.isArray(user.groupScopeJSON)?user.groupScopeJSON:[]),validatedLocations=new Set();
  const refs=rosterStructure_(user.schoolId),school=findByField_('Schools','id',user.schoolId)[0];
  const referenceLookup={read:(table,id)=>{
    if(table==='Schools')return school?{record:school}:null;
    if(table==='SchoolStructure'){const record=refs.rows.find(row=>row.id===id);return record?{record}:null;}
    return readRecord_(table,id);
  }};
  prepared.forEach(record=>{
    const key=record.sourceSystem+'|'+record.sourceKey;
    if(seen.has(key))throw apiError_('ROSTER_DUPLICATE_IN_SOURCE','The source returned the same student ID more than once.');
    seen.add(key);
    if(allowedCodes.size){const group=refs.groups.find(row=>row.id===record.groupId);if(!group||!allowedCodes.has(group.code))throw apiError_('FORBIDDEN','The source includes a class outside this portal’s access.');}
    const locationKey=record.classId+'|'+record.groupId+'|'+record.boardId;
    if(!validatedLocations.has(locationKey)){validateReferences_('StudentRoster',record,referenceLookup);validatedLocations.add(locationKey);}
  });
  const changed=[],metadataOnly=[],added=[],auditRows=[],matchedExistingRows=new Set();let updated=0,unchanged=0,repairedDuplicateRows=0;
  prepared.forEach(incoming=>{
    let candidates=(byKey.get(incoming.sourceSystem+'|'+incoming.sourceKey)||[]).filter(item=>!matchedExistingRows.has(item.row)),matchedByAdmission=false;
    if(!candidates.length&&incoming.admissionNumber){
      const admissionKey=rosterAdmissionMatchKey_(incoming.admissionNumber);
      candidates=existing.filter(item=>item.record.sourceSystem===incoming.sourceSystem&&item.record.schoolId===incoming.schoolId&&rosterAdmissionMatchKey_(item.record.admissionNumber)===admissionKey&&!matchedExistingRows.has(item.row));
      matchedByAdmission=candidates.length>0;
    }
    const found=chooseRosterCanonical_(candidates,incoming);
    if(!found){const created=Object.assign({},incoming,{createdAt:now,updatedAt:now,createdBy:user.id,updatedBy:user.id,version:1});added.push(created);changed.push({record:created,before:null});return;}
    matchedExistingRows.add(found.row);
    const current=found.record,planRecords=(matchedByAdmission?[found]:candidates).map(item=>item.record),firstPlanField=field=>planRecords.map(record=>rosterText_(record[field])).find(Boolean)||'';
    const next=Object.assign({},current,incoming,{expectedToLeave:planRecords.some(record=>record.expectedToLeave===true),destinationSchool:firstPlanField('destinationSchool'),leavingReason:firstPlanField('leavingReason'),staffNotes:firstPlanField('staffNotes'),createdAt:current.createdAt,createdBy:current.createdBy,updatedAt:now,updatedBy:user.id,version:Number(current.version||1)+1});
    if(!matchedByAdmission)candidates.forEach(item=>{if(item.row!==found.row&&item.record.sourceActive===true){const duplicate=Object.assign({},item.record,{sourceActive:false,sourceFetchedAt:now,lastSyncId:syncId,updatedAt:now,updatedBy:user.id,version:Number(item.record.version||1)+1});changed.push({row:item.row,record:duplicate,before:item.record});repairedDuplicateRows++;}});
    const sourceFields=TABLES.StudentRoster.filter(field=>!['expectedToLeave','destinationSchool','leavingReason','staffNotes','sourceFetchedAt','lastSyncId','createdAt','createdBy','updatedAt','updatedBy','version'].includes(field));
    const equal=sourceFields.every(field=>JSON.stringify(current[field])===JSON.stringify(next[field]));
    if(equal){next.updatedAt=current.updatedAt;next.updatedBy=current.updatedBy;next.version=current.version;metadataOnly.push({row:found.row,record:next});unchanged++;return;}
    changed.push({row:found.row,record:next,before:current});updated++;
  });
  const present=new Set(prepared.map(row=>row.sourceSystem+'|'+row.sourceKey));let inactivated=0;
  existing.filter(item=>item.record.schoolId===user.schoolId&&item.record.sourceSystem===sourceSystem&&item.record.academicYear===academicYear&&item.record.sourceActive===true&&!present.has(item.record.sourceSystem+'|'+item.record.sourceKey)&&!matchedExistingRows.has(item.row)).forEach(item=>{
    const next=Object.assign({},item.record,{sourceActive:false,sourceFetchedAt:now,lastSyncId:syncId,updatedAt:now,updatedBy:user.id,version:Number(item.record.version||1)+1});
    changed.push({row:item.row,record:next,before:item.record});inactivated++;
  });
  const writeRows=changed.filter(item=>item.row).sort((a,b)=>a.row-b.row);
  for(let i=0;i<writeRows.length;){let j=i+1;while(j<writeRows.length&&writeRows[j].row===writeRows[j-1].row+1)j++;sheet.getRange(writeRows[i].row,1,j-i,TABLES.StudentRoster.length).setValues(writeRows.slice(i,j).map(item=>recordToRow_('StudentRoster',item.record)));i=j;}
  metadataOnly.sort((a,b)=>a.row-b.row);
  for(let i=0;i<metadataOnly.length;){let j=i+1;while(j<metadataOnly.length&&metadataOnly[j].row===metadataOnly[j-1].row+1)j++;sheet.getRange(metadataOnly[i].row,1,j-i,TABLES.StudentRoster.length).setValues(metadataOnly.slice(i,j).map(item=>recordToRow_('StudentRoster',item.record)));i=j;}
  if(added.length)sheet.getRange(sheet.getLastRow()+1,1,added.length,TABLES.StudentRoster.length).setValues(added.map(record=>recordToRow_('StudentRoster',record)));
  changed.forEach((item,index)=>auditRows.push(makeAuditRecord_(user.id,item.before?'sync-update':'sync-create','StudentRoster',item.record.id,requestId,syncId+'-'+index,item.before?{sourceKey:item.before.sourceKey,sourceActive:item.before.sourceActive,groupId:item.before.groupId,classId:item.before.classId}:null,{sourceSystem,academicYear,sourceActive:item.record.sourceActive,groupId:item.record.groupId,classId:item.record.classId,expectedToLeave:item.record.expectedToLeave})));
  if(auditRows.length)tableSheet_('AuditLog').getRange(tableSheet_('AuditLog').getLastRow()+1,1,auditRows.length,TABLES.AuditLog.length).setValues(auditRows.map(row=>recordToRow_('AuditLog',row)));
  return{sourceSystem,academicYear,total:prepared.length,created:added.length,updated,inactivated,unchanged,repairedDuplicateRows,syncId,refreshedAt:now};
}

function refreshKakatiyaRoster_(body,user,requestId){
  const school=findByField_('Schools','id',user.schoolId)[0];
  if(!school||school.code!=='JOSHI-VIDYANIKETAN')throw apiError_('FORBIDDEN','The Kakatiya ERP roster is available only from the main school portal.');
  let source;
  try{source=SpreadsheetApp.openById(KAKATIYA_ROSTER_SPREADSHEET_ID);}catch(_){throw apiError_('ROSTER_SOURCE_ACCESS','The CRM backend cannot access the private KTS student sheet yet. The KTS file must be shared with the Google account that owns the CRM Apps Script.');}
  const sheet=source.getSheetByName('Students');if(!sheet||sheet.getLastRow()<2)throw apiError_('ROSTER_SOURCE_EMPTY','The KTS student roster is missing or empty.');
  const values=sheet.getDataRange().getValues(),headers=values[0].map(value=>rosterText_(value)),index=Object.fromEntries(headers.map((name,i)=>[name,i]));
  ['id','name','className','isActive'].forEach(field=>{if(index[field]===undefined)throw apiError_('ROSTER_SOURCE_HEADER','The KTS Students sheet is missing a required roster column.');});
  let academicYear=rosterYear_(body.academicYear);
  if(!academicYear){
    const settings=source.getSheetByName('Settings');
    if(settings&&settings.getLastRow()>1){const settingValues=settings.getDataRange().getValues(),settingHeaders=settingValues[0].map(String),yearIndex=settingHeaders.indexOf('schoolProfileJson');if(yearIndex>=0){try{const profile=JSON.parse(settingValues[1][yearIndex]||'{}');academicYear=rosterYear_(profile.academicYear);}catch(_){}}}
  }
  if(!academicYear)academicYear='2026-27';
  const get=(row,field)=>index[field]===undefined?'':row[index[field]],truthy=value=>value===true||String(value).toLowerCase()==='true'||String(value)==='1';
  const records=[];let skippedInactive=0,skippedDemo=0;const ids=new Set();
  for(const row of values.slice(1)){
    if(!row.some(value=>value!==''&&value!==null))continue;
    // Exclude the known synthetic row accidentally left in the KTS source.
    // Match both exact fields so no real student is hidden.
    if(rosterText_(get(row,'name'))==='Trial'&&rosterText_(get(row,'rollNo'))==='2026-392'){skippedDemo++;continue;}
    if(!truthy(get(row,'isActive'))){skippedInactive++;continue;}
    const studentId=rosterText_(get(row,'id'));if(!studentId||ids.has(studentId))throw apiError_('ROSTER_SOURCE_INVALID','The KTS active roster contains a missing or repeated student ID.');ids.add(studentId);
    records.push({sourceKey:studentId,rollNumber:get(row,'rollNo'),studentName:get(row,'name'),className:get(row,'className'),section:get(row,'section'),parentName:get(row,'parentName'),phone:get(row,'phone'),alternatePhone:get(row,'altPhone'),sourceActive:true,sourceUpdatedAt:get(row,'updatedAt')});
  }
  if(!records.length)throw apiError_('ROSTER_SOURCE_EMPTY','The KTS source returned no active students; no CRM roster rows were changed.');
  if(body.previewOnly===true){
    const fetchedAt=nowIso_(),classCounts={},unmapped={},seenKeys=new Set();
    records.forEach(input=>{
      try{
        const normalized=normalizeRosterSourceRecord_(input,school.id,'KTS',academicYear,fetchedAt,'preview');
        classCounts[normalized.className]=(classCounts[normalized.className]||0)+1;
        seenKeys.add(normalized.sourceKey);
      }catch(error){
        const label=rosterText_(input.className)||'(blank class)';
        unmapped[label]=(unmapped[label]||0)+1;
      }
    });
    const existing=findByField_('StudentRoster','schoolId',school.id).filter(row=>row.sourceSystem==='KTS'&&row.academicYear===academicYear&&row.sourceActive===true);
    const existingKeys=new Set(existing.map(row=>row.sourceKey));
    const orderedClassCounts=Object.fromEntries(Object.entries(classCounts).sort((a,b)=>a[0].localeCompare(b[0],undefined,{numeric:true})));
    const mappingValid=Object.keys(unmapped).length===0;
    return{previewOnly:true,sourceSystem:'KTS',academicYear,total:records.length,skippedInactive,skippedDemo,mappingValid,classCounts:orderedClassCounts,unmappedClasses:unmapped,currentActive:existing.length,existingMatches:mappingValid?records.filter(row=>existingKeys.has(row.sourceKey)).length:null,wouldCreate:mappingValid?records.filter(row=>!existingKeys.has(row.sourceKey)).length:null,wouldInactivate:mappingValid?existing.filter(row=>!seenKeys.has(row.sourceKey)).length:null};
  }
  const idempotencyKey=cleanText_(body.idempotencyKey)||('kts-'+newId_());
  const result=idempotentRosterSnapshot_({sourceSystem:'KTS',academicYear,records,idempotencyKey},user,requestId);
  result.skippedDemo=skippedDemo;
  return result;
}
