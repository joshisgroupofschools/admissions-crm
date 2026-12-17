function doGet() {
  return apiResponse_({ok:true,service:'Admissions CRM API',requestId:newId_()});
}

// Kept in the API file so it is visible in the Apps Script editor function menu.
function initializeBackend() {
  return initializeBackendDatabase_();
}

// Private source workbook used by the Kakatiya roster connector. The connector
// reads only its Students tab and academic-year label, never fee tables.
const KAKATIYA_ROSTER_SPREADSHEET_ID = '1mdQ2KDmMlfKs1vnYeiG0R0ZmPNrnPJF4w3qaUetXyQQ';

function doPost(event) {
  const requestId = newId_();
  let body;
  try {
    body = JSON.parse(event && event.postData && event.postData.contents || '{}');
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw apiError_('INVALID_REQUEST','Request body must be a JSON object.');
    const result = dispatchApi_(body, requestId);
    return apiResponse_({ok:true,requestId,result});
  } catch (error) {
    return apiResponse_({ok:false,requestId, error:{code:error.code||'INTERNAL_ERROR',message:error.message||'Unexpected server error.',details:error.details||undefined}});
  }
}

function dispatchApi_(body, requestId) {
  const action = cleanText_(body.action);
  if (action === 'health') return {service:'Admissions CRM API',version:1};
  if (action === 'public.configuration') return publicSchoolConfiguration_(body);
  if (action === 'public.enquiry') return createPublicEnquiry_(body,requestId);
  if (action === 'login') {
    const session = login_(body);
    if (body.includeBootstrap !== true) return session;
    ensureCurrentSchema_();
    return Object.assign({}, session, {bootstrap:bootstrapRecords_(session.user)});
  }
  if (action === 'logout') return logout_(body.token);
  const user = validateSession_(body.token);
  ensureCurrentSchema_();
  switch (action) {
    case 'records.bootstrap': return bootstrapRecords_(user);
    case 'records.list': return listRecords_(body,user);
    case 'records.get': return getRecord_(body,user);
    case 'records.createBatch': return idempotentWrite_(body,user,requestId);
    case 'records.createBundle': return idempotentBundleWrite_(body,user,requestId);
    case 'records.create':
    case 'records.update':
    case 'records.delete':
      return idempotentWrite_(body, user, requestId);
    case 'portals.provision':
      if(user.role!=='admin')throw apiError_('FORBIDDEN','Only the existing administrator can provision school portals.');
      return provisionAdditionalSchoolPortals_(user.id);
    case 'roster.syncSnapshot':
      if(user.role!=='admin')throw apiError_('FORBIDDEN','Only the administrator can synchronize ERP roster records.');
      return idempotentRosterSnapshot_(body,user,requestId);
    case 'roster.refreshKakatiya':
      if(user.role!=='admin')throw apiError_('FORBIDDEN','Only the school administrator can refresh the Kakatiya roster.');
      return refreshKakatiyaRoster_(body,user,requestId);
    default: throw apiError_('UNKNOWN_ACTION','Unsupported API action.');
  }
}

function resolvePublicSchool_(schoolCode){
  const code=cleanText_(schoolCode),displaySchool=findByField_('Schools','code',code).find(row=>row.status==='active');
  if(!displaySchool)return null;
  const defaultGroup=code==='KAKATIYA-SCHOOL'?'group:kakatiya-school':code==='SRI-GAYATRI-SCHOOL'?'group:sri-gayatri-school':'';
  const school=defaultGroup?findByField_('Schools','code','JOSHI-VIDYANIKETAN').find(row=>row.status==='active'):displaySchool;
  return school?{school,displaySchool,defaultGroup}:null;
}

function publicPortal_(schoolCode){
  const cache=CacheService.getScriptCache(),key='public_portal_'+sha256Hex_(cleanText_(schoolCode)),cached=cache.get(key);
  if(cached)return JSON.parse(cached);
  const portal=resolvePublicSchool_(schoolCode);
  if(portal)cache.put(key,JSON.stringify(portal),600);
  return portal;
}

function publicSchoolStructure_(schoolId){
  const cache=CacheService.getScriptCache(),key='public_structure_'+sha256Hex_(schoolId),cached=cache.get(key);
  if(cached)return JSON.parse(cached);
  const rows=findByField_('SchoolStructure','schoolId',schoolId);
  cache.put(key,JSON.stringify(rows),600);
  return rows;
}

function publicSchoolConfiguration_(body){
  const cache=CacheService.getScriptCache(),requestedCodes=Array.isArray(body.groupCodes)?body.groupCodes.map(cleanText_).filter(Boolean).sort():[],cacheKey='public_config_'+sha256Hex_(JSON.stringify([cleanText_(body.schoolCode),requestedCodes]));
  const cached=cache.get(cacheKey);if(cached)return JSON.parse(cached);
  const portal=publicPortal_(body.schoolCode);
  if(!portal)throw apiError_('SCHOOL_NOT_FOUND','This enquiry link is not available.');
  const {school,displaySchool,defaultGroup}=portal,all=publicSchoolStructure_(school.id),allGroups=all.filter(row=>row.entityType==='group'),requested=Array.isArray(body.groupCodes)?body.groupCodes.map(cleanText_).filter(Boolean):[],allowed=requested.length?requested:(defaultGroup?[defaultGroup]:[]),groups=allowed.length?allGroups.filter(row=>allowed.includes(row.code)):allGroups;
  if(defaultGroup&&groups.some(row=>row.code!==defaultGroup))throw apiError_('INVALID_PORTAL_SCOPE','This enquiry link is restricted to its school group.');
  if(allowed.length&&groups.length!==new Set(allowed).size)throw apiError_('INVALID_PORTAL_SCOPE','This enquiry link contains an unknown class group.');
  const groupIds=new Set(groups.map(row=>row.id)),boardById=new Map(all.filter(row=>row.entityType==='board').map(row=>[row.id,row.name]));
  const classes=all.filter(row=>row.entityType==='class'&&row.isActive!==false&&groupIds.has(row.parentId)).map(row=>({name:row.name,board:boardById.get(allGroups.find(group=>group.id===row.parentId)?.parentId)||'',groupCode:allGroups.find(group=>group.id===row.parentId)?.code||''}));
  const result={school:{name:displaySchool.name,code:displaySchool.code},groups:groups.map(row=>({code:row.code,name:row.name})),classes,heardSources:heardSourcesForSchool_(school.id,displaySchool.id)};
  cache.put(cacheKey,JSON.stringify(result),600);
  return result;
}

function heardSourcesForSchool_(schoolId,displaySchoolId){
  const defaults=['Word of Mouth','Social Media','Banners / Flex','Referred by Parent / Staff'];
  const setting=findByField_('SchoolSettings','schoolId',displaySchoolId).find(row=>row.settingKey==='heardSources')||findByField_('SchoolSettings','schoolId',schoolId).find(row=>row.settingKey==='heardSources');
  if(!setting)return defaults;
  try{const values=typeof setting.valueJSON==='string'?JSON.parse(setting.valueJSON):setting.valueJSON;return Array.isArray(values)?values.map(cleanText_).filter(Boolean):defaults}catch(_){return defaults}
}

function gradeAliases_(grade,boardName){
  const n=String(grade||'').match(/^Grade (\d+)$/i);
  if(n){if(String(boardName).toLowerCase()==='not yet decided')return[`ssc ${n[1]}`.toLowerCase(),`cbse ${n[1]}`.toLowerCase()];if(String(boardName).toLowerCase()==='other schools')return[`ssc ${n[1]}`.toLowerCase(),`grade ${n[1]}`.toLowerCase()];return[`${String(boardName).toLowerCase()==='eurokids'?'':String(boardName)+' '}${n[1]}`.toLowerCase()]}
  if(String(boardName).toLowerCase()==='eurokids'&&grade==='LKG')return['e.jr'];
  if(String(boardName).toLowerCase()==='eurokids'&&grade==='UKG')return['e.sr'];
  return[String(grade||'').toLowerCase()];
}

function createPublicEnquiry_(body,requestId){
  const portal=publicPortal_(body.schoolCode);
  if(!portal)throw apiError_('SCHOOL_NOT_FOUND','This enquiry link is not available.');
  const {school,displaySchool,defaultGroup}=portal;
  if(cleanText_(body.website))throw apiError_('INVALID_REQUEST','The submission could not be accepted.');
  const mobile=String(body.mobile||'').replace(/\D/g,'');
  if(!/^\d{10}$/.test(mobile))throw apiError_('VALIDATION_ERROR','Enter a valid 10-digit mobile number.');
  const parent=cleanText_(body.parent),children=Array.isArray(body.children)?body.children:[],today=Utilities.formatDate(new Date(),Session.getScriptTimeZone(),'yyyy-MM-dd'),followUp=cleanText_(body.followUp)||Utilities.formatDate(new Date(Date.now()+24*60*60*1000),Session.getScriptTimeZone(),'yyyy-MM-dd');
  if(!parent||!children.length||children.length>5)throw apiError_('VALIDATION_ERROR','Enter a parent name and details for 1 to 5 children.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(followUp)||followUp<today)throw apiError_('VALIDATION_ERROR','Choose a valid preferred follow-up date.');
  const scope=publicSchoolStructure_(school.id),boards=scope.filter(row=>row.entityType==='board'),allGroups=scope.filter(row=>row.entityType==='group'),requested=Array.isArray(body.groupCodes)?body.groupCodes.map(cleanText_).filter(Boolean):[],allowed=requested.length?requested:(defaultGroup?[defaultGroup]:[]),groups=allowed.length?allGroups.filter(row=>allowed.includes(row.code)):allGroups;
  if(defaultGroup&&groups.some(row=>row.code!==defaultGroup))throw apiError_('INVALID_PORTAL_SCOPE','This enquiry link is restricted to its school group.');
  if(allowed.length&&groups.length!==new Set(allowed).size)throw apiError_('INVALID_PORTAL_SCOPE','This enquiry link contains an unknown class group.');
  const groupIds=new Set(groups.map(row=>row.id)),classes=scope.filter(row=>row.entityType==='class'&&groupIds.has(row.parentId));
  const prepared=children.map(child=>{
    const grade=cleanText_(child.grade),boardName=cleanText_(child.board)||'SSC',board=boards.find(row=>row.name.toLowerCase()===boardName.toLowerCase());
    const selectedGroup=cleanText_(child.groupCode),aliases=gradeAliases_(grade,boardName),matches=classes.filter(row=>aliases.includes(row.name.toLowerCase())&&(!selectedGroup||groups.find(group=>group.id===row.parentId)?.code===selectedGroup)),cls=boardName.toLowerCase()==='not yet decided'?matches[0]:matches.find(row=>boards.find(item=>item.id===groups.find(group=>group.id===row.parentId)?.parentId)?.id===board?.id),group=cls&&groups.find(row=>row.id===cls.parentId);
    if(defaultGroup&&selectedGroup&&selectedGroup!==defaultGroup)throw apiError_('INVALID_PORTAL_SCOPE','This enquiry link is restricted to its school group.');
    if(boardName==='Other Schools'&&groups.filter(item=>item.code!==defaultGroup||!defaultGroup).length>1&&!selectedGroup)throw apiError_('VALIDATION_ERROR','Choose Kakatiya School or Sri Gayatri School.');
    if(!grade||!matches.length||!board||(boardName.toLowerCase()!=='not yet decided'&&(!cls||!group))||cls?.isActive===false)throw apiError_('VALIDATION_ERROR','Choose a class and board available at this school.');
    const name=cleanText_(child.name);if(!name)throw apiError_('VALIDATION_ERROR','Enter each child’s name.');
    return{name,grade,board,group:boardName.toLowerCase()==='not yet decided'?null:group,cls:boardName.toLowerCase()==='not yet decided'?null:cls};
  });
  const key=cleanText_(body.idempotencyKey),cache=CacheService.getScriptCache();
  if(key.length<12||key.length>128)throw apiError_('IDEMPOTENCY_KEY_REQUIRED','Refresh the enquiry form and submit again.');
  const cacheKey='public_enquiry_'+sha256Hex_(school.id+':'+key),cached=cache.get(cacheKey);if(cached)return JSON.parse(cached);
  const lock=LockService.getScriptLock();lock.waitLock(20000);
  let writeStarted=false;
  try{
    const retry=cache.get(cacheKey);if(retry)return JSON.parse(retry);
    const dailyKey='public_enquiry_mobile_'+sha256Hex_(mobile+':'+today),daily=Number(cache.get(dailyKey)||0);if(daily>=4)throw apiError_('RATE_LIMIT','This phone number has submitted several enquiries today. Please call the school.');
    const existingFamily=findByField_('Families','mobile',mobile).find(row=>row.schoolId===school.id),existingChildren=existingFamily?findByField_('Students','familyId',existingFamily.id):[];
    const newChildren=prepared.filter(child=>!existingChildren.some(row=>row.grade===child.grade&&row.groupId===(child.group?.id||'')&&String(row.name).trim().toLowerCase()===child.name.toLowerCase()));
    if(!newChildren.length){const result={accepted:true,duplicate:true,message:'This student enquiry is already recorded. The school will contact you.'};cache.put(cacheKey,JSON.stringify(result),86400);return result}
    const heard=Array.isArray(body.heard)?[...new Set(body.heard.map(cleanText_).filter(Boolean))]:[];
    if(heard.length){const allowedHeard=heardSourcesForSchool_(school.id,displaySchool.id);if(heard.length>10||heard.some(source=>!allowedHeard.includes(source)))throw apiError_('VALIDATION_ERROR','Choose only the listed ways your family heard about the school.')}
    const now=nowIso_(),familyId=existingFamily?.id||newId_(),family={id:familyId,schoolId:school.id,parentName:parent,fatherName:parent,occupation:'',mobile,alternateMobile:'',reasonForChoosing:cleanText_(body.reasonForChoosing),heardJSON:heard,crmDataJSON:{id:familyId,parent,fatherName:parent,mobile,mobile2:'',heard}};
    const students=newChildren.map(child=>{const id=newId_(),record={id,schoolId:school.id,familyId,name:child.name,grade:child.grade,boardId:child.board.id,groupId:child.group?.id||'',classId:child.cls?.id||'',source:'Online Enquiry',heardJSON:heard,stage:'New Lead',followUpDate:followUp,remarks:'Online enquiry submitted',historyJSON:[{date:today,text:`Online enquiry received; preferred follow-up ${followUp}`}],crmDataJSON:{id,familyId,name:child.name,grade:child.grade,board:child.board.name,group:child.group?.name||'',groups:child.group?[child.group.name]:[],source:'Online Enquiry',heard,created:today,followUp,stage:'New Lead',remarks:'Online enquiry submitted',history:[{date:today,text:`Online enquiry received; preferred follow-up ${followUp}`}]}};return record});
    const familySheet=tableSheet_('Families'),studentSheet=tableSheet_('Students'),followSheet=tableSheet_('FollowUps');if(!existingFamily){writeStarted=true;familySheet.appendRow(recordToRow_('Families',Object.assign(family,{createdAt:now,updatedAt:now,createdBy:'public-parent',updatedBy:'public-parent',version:1})))}
    writeStarted=true;
    const savedStudents=students.map(row=>Object.assign(row,{createdAt:now,updatedAt:now,createdBy:'public-parent',updatedBy:'public-parent',version:1}));studentSheet.getRange(studentSheet.getLastRow()+1,1,savedStudents.length,TABLES.Students.length).setValues(savedStudents.map(row=>recordToRow_('Students',row)));
    const followups=savedStudents.map(student=>({id:newId_(),studentId:student.id,familyId,date:today,remarks:'Online enquiry submitted',previousRemarks:'',nextFollowUp:followUp,createdAt:now,updatedAt:now,createdBy:'public-parent',updatedBy:'public-parent',version:1,crmDataJSON:{studentId:student.id,familyId,date:today,completedAt:now,remarks:'Online enquiry submitted',nextFollowUp:followUp}}));
    followSheet.getRange(followSheet.getLastRow()+1,1,followups.length,TABLES.FollowUps.length).setValues(followups.map(row=>recordToRow_('FollowUps',row)));
    const result={accepted:true,duplicate:false,message:'Your enquiry has been sent to the school.'};
    const auditRows=[];if(!existingFamily)auditRows.push(makeAuditRecord_('public-parent','create','Families',familyId,requestId,key,null,family));savedStudents.forEach(student=>auditRows.push(makeAuditRecord_('public-parent','create','Students',student.id,requestId,key+'-'+student.id,null,student)));followups.forEach(followup=>auditRows.push(makeAuditRecord_('public-parent','create','FollowUps',followup.id,requestId,key+'-'+followup.id,null,followup)));if(auditRows.length){const auditSheet=tableSheet_('AuditLog');auditSheet.getRange(auditSheet.getLastRow()+1,1,auditRows.length,TABLES.AuditLog.length).setValues(auditRows.map(record=>recordToRow_('AuditLog',record)))}
    cache.put(cacheKey,JSON.stringify(result),86400);cache.put(dailyKey,String(daily+1),86400);
    ['Families','Students','FollowUps'].forEach(invalidateBootstrapTable_);return result;
  }catch(error){if(writeStarted)['Families','Students','FollowUps'].forEach(table=>{try{invalidateBootstrapTable_(table)}catch(_){}});throw error}finally{lock.releaseLock()}
}

function bootstrapRecords_(user) {
  deactivateEuroKidsShiftTwo_();
  const tables = {};
  // Load the separate student roster only when its dedicated page is opened.
  // This keeps the ordinary CRM login/bootstrap small and fast.
  const names = Array.from(API_ENTITIES).filter(name=>name!=='StudentRoster');
  const cache=CacheService.getScriptCache();
  const properties=PropertiesService.getScriptProperties().getProperties();
  const revisions=Object.fromEntries(names.map(name=>[name,Number(properties[bootstrapRevisionKey_(name)]||0)]));
  const keys=names.map(name=>bootstrapCacheKey_(name,revisions[name]));
  const cached=cache.getAll(keys);
  const ss=spreadsheet_();
  names.forEach(tableName => {
    const key=bootstrapCacheKey_(tableName,revisions[tableName]),raw=cached[key];
    if(raw){
      try{tables[tableName]=JSON.parse(raw);return}catch(_){cache.remove(key)}
    }
    const sheet=ss.getSheetByName(tableName);
    if(!sheet)throw apiError_('MISSING_TABLE','Database table is missing: '+tableName);
    tables[tableName]=recordsFromTableValues_(tableName,sheet.getDataRange().getValues());
    cacheBootstrapTable_(tableName,tables[tableName],key);
  });
  return {tables:filterBootstrapForUser_(tables,user)};
}

function filterBootstrapForUser_(tables,user){
  if(!user||!user.schoolId)throw apiError_('SCHOOL_SCOPE_MISSING','This staff account is not assigned to a school.');
  const schoolId=user.schoolId,allStructure=(tables.SchoolStructure||[]).filter(row=>row.schoolId===schoolId);
  const allowedCodes=Array.isArray(user.groupScopeJSON)?user.groupScopeJSON:[];
  const groups=allStructure.filter(row=>row.entityType==='group'&&(!allowedCodes.length||allowedCodes.includes(row.code)));
  const groupIds=new Set(groups.map(row=>row.id)),classIds=new Set(allStructure.filter(row=>row.entityType==='class'&&row.isActive!==false&&groupIds.has(row.parentId)).map(row=>row.id));
  const boardIds=new Set([...groups.map(row=>row.parentId),...allStructure.filter(row=>row.entityType==='board'&&row.code==='board:not-yet-decided').map(row=>row.id)]);
  const structure=allStructure.filter(row=>row.entityType==='board'?boardIds.has(row.id):row.entityType==='group'?groupIds.has(row.id):row.entityType==='class'?classIds.has(row.id):false);
  const students=(tables.Students||[]).filter(row=>row.schoolId===schoolId&&(!allowedCodes.length||classIds.has(row.classId)));
  const studentIds=new Set(students.map(row=>row.id)),familyIds=new Set(students.map(row=>row.familyId).filter(Boolean));
  const links=(tables.WalkInLinks||[]).filter(row=>studentIds.has(row.studentId));
  const walkInIds=new Set(links.map(row=>row.walkInId));
  (tables.WalkIns||[]).filter(row=>row.schoolId===schoolId).forEach(row=>{const ids=row.crmDataJSON&&row.crmDataJSON.studentIds||[];if(ids.some(id=>studentIds.has(id)))walkInIds.add(row.id)});
  const out={};
  Object.keys(tables).forEach(name=>{
    const rows=tables[name]||[];
    if(name==='Schools')out[name]=rows.filter(row=>row.id===schoolId);
    else if(name==='SchoolStructure')out[name]=structure;
    else if(name==='CapacityPlan')out[name]=rows.filter(row=>row.schoolId===schoolId&&classIds.has(row.classId));
    else if(name==='AcademicYears'||name==='SchoolSettings'||name==='Admissions'||name==='Retention'||name==='RetentionHistory')out[name]=rows.filter(row=>row.schoolId===schoolId&&(name!=='Admissions'||studentIds.has(row.studentId))&&(name!=='Retention'||!row.classId||classIds.has(row.classId))&&(name!=='RetentionHistory'||studentIds.has(row.studentId)));
    else if(name==='Students')out[name]=students;
    else if(name==='Families')out[name]=rows.filter(row=>row.schoolId===schoolId&&familyIds.has(row.id));
    else if(name==='WalkIns')out[name]=rows.filter(row=>row.schoolId===schoolId&&walkInIds.has(row.id)).map(row=>sanitizeScopedWalkIn_(row,user));
    else if(name==='WalkInChildren')out[name]=rows.filter(row=>walkInIds.has(row.walkInId)&&(!allowedCodes.length||classIds.has(row.classId)));
    else if(name==='WalkInLinks')out[name]=links;
    else if(name==='FollowUps')out[name]=rows.filter(row=>row.studentId?studentIds.has(row.studentId):walkInIds.has(row.walkInId));
    else if(name==='PromotionHistory')out[name]=rows.filter(row=>row.schoolId===schoolId&&(studentIds.has(row.studentId)||classIds.has(row.fromClassId)||classIds.has(row.toClassId)));
    else out[name]=rows.filter(row=>row.schoolId===schoolId);
  });
  return out;
}

function scopedRecord_(tableName,id,lookup){
  if(!id)return null;
  const pending=lookup&&lookup.read(tableName,id);
  if(pending&&pending.record)return pending.record;
  const existing=readRecord_(tableName,id);
  return existing&&existing.record||null;
}

function scopedRecordsByField_(tableName,field,value,lookup){
  if(lookup)return lookup.find(tableName,field,value);
  return findByField_(tableName,field,value);
}

function recordSchoolId_(tableName,record,lookup){
  if(tableName==='Schools')return String(record.id||'');
  if(record.schoolId)return String(record.schoolId);
  if(tableName==='WalkInChildren'||tableName==='WalkInLinks'||record.walkInId){const walk=scopedRecord_('WalkIns',record.walkInId,lookup);if(walk)return String(walk.schoolId||'')}
  if(tableName==='FollowUps'||record.studentId){const student=scopedRecord_('Students',record.studentId,lookup);if(student)return String(student.schoolId||'')}
  if(record.familyId){const family=scopedRecord_('Families',record.familyId,lookup);if(family)return String(family.schoolId||'')}
  return '';
}

function studentAllowedByScope_(studentId,user){
  const allowedCodes=Array.isArray(user.groupScopeJSON)?user.groupScopeJSON:[];
  if(!allowedCodes.length)return true;
  const found=readRecord_('Students',studentId);if(!found)return false;
  const cls=readRecord_('SchoolStructure',found.record.classId);if(!cls)return false;
  const group=readRecord_('SchoolStructure',cls.record.parentId);return Boolean(group&&allowedCodes.includes(group.record.code));
}

function sanitizeScopedWalkIn_(record,user){
  const copy=JSON.parse(JSON.stringify(record)),data=copy.crmDataJSON||{},ids=Array.isArray(data.studentIds)?data.studentIds:[];
  if(!Array.isArray(user.groupScopeJSON)||!user.groupScopeJSON.length)return copy;
  const keepIndexes=[],allowedIds=[];ids.forEach((id,index)=>{if(studentAllowedByScope_(id,user)){keepIndexes.push(index);allowedIds.push(id)}});
  data.studentIds=allowedIds;
  if(Array.isArray(data.children))data.children=data.children.filter((_,index)=>keepIndexes.includes(index));
  copy.crmDataJSON=data;
  return copy;
}

function mergeScopedWalkInData_(previous,next,user){
  const oldData=previous.crmDataJSON||{},newData=JSON.parse(JSON.stringify(next||{})),oldIds=Array.isArray(oldData.studentIds)?oldData.studentIds:[],newIds=Array.isArray(newData.studentIds)?newData.studentIds:[],oldChildren=Array.isArray(oldData.children)?oldData.children:[],newChildren=Array.isArray(newData.children)?newData.children:[];
  const childById=new Map();newIds.forEach((id,index)=>{if(studentAllowedByScope_(id,user)&&newChildren[index])childById.set(id,newChildren[index])});
  const retainedIds=oldIds.filter(id=>!studentAllowedByScope_(id,user));retainedIds.forEach(id=>{const index=oldIds.indexOf(id);if(oldChildren[index])childById.set(id,oldChildren[index])});
  const ids=[...newIds.filter(id=>studentAllowedByScope_(id,user)),...retainedIds.filter(id=>!newIds.includes(id))];
  newData.studentIds=ids;newData.children=ids.map(id=>childById.get(id)).filter(Boolean);
  return newData;
}

function assertUserRecordScope_(tableName,record,user,lookup){
  const schoolId=recordSchoolId_(tableName,record,lookup);
  if(!user.schoolId||schoolId!==String(user.schoolId))throw apiError_('FORBIDDEN','This record belongs to a different school.');
  const allowedCodes=Array.isArray(user.groupScopeJSON)?user.groupScopeJSON:[];
  if(!allowedCodes.length)return;
  if(tableName==='Families'){
    const children=scopedRecordsByField_('Students','familyId',record.id,lookup);
    if(children.length&&!children.some(child=>{const cls=scopedRecord_('SchoolStructure',child.classId,lookup);const group=cls&&scopedRecord_('SchoolStructure',cls.parentId,lookup);return group&&allowedCodes.includes(group.code)}))throw apiError_('FORBIDDEN','This family has no student in this portal’s access.');
    return;
  }
  if(tableName==='WalkIns'){
    const linked=scopedRecordsByField_('WalkInLinks','walkInId',record.id,lookup).map(link=>scopedRecord_('Students',link.studentId,lookup)).filter(Boolean);
    const ids=record.crmDataJSON&&record.crmDataJSON.studentIds||[];ids.forEach(id=>{const student=scopedRecord_('Students',id,lookup);if(student)linked.push(student)});
    if(linked.length&&!linked.some(student=>{const cls=scopedRecord_('SchoolStructure',student.classId,lookup);const group=cls&&scopedRecord_('SchoolStructure',cls.parentId,lookup);return group&&allowedCodes.includes(group.code)}))throw apiError_('FORBIDDEN','This visit has no student in this portal’s access.');
    return;
  }
  let groupId=record.groupId||'';
  const classId=record.classId||record.promotedClassId||record.fromClassId||record.toClassId||'';
  if(classId){const cls=scopedRecord_('SchoolStructure',classId,lookup);groupId=cls&&cls.parentId||groupId}
  if(tableName==='StudentRoster'&&!groupId)throw apiError_('FORBIDDEN','This roster record is not mapped to an allowed school group.');
  if(!groupId&&record.studentId){const student=scopedRecord_('Students',record.studentId,lookup);if(student){const cls=scopedRecord_('SchoolStructure',student.classId,lookup);groupId=cls&&cls.parentId||student.groupId||''}}
  if(!groupId&&tableName==='WalkInChildren'){
    const grade=String(record.grade||'');const className=/^Grade (\d+)$/.test(grade)?`SSC ${grade.match(/\d+/)[0]}`:grade;
    const cls=scopedRecordsByField_('SchoolStructure','name',className,lookup).find(row=>row.schoolId===user.schoolId&&row.entityType==='class');groupId=cls&&cls.parentId||'';
  }
  if(groupId){const group=scopedRecord_('SchoolStructure',groupId,lookup);if(!group||!allowedCodes.includes(group.code))throw apiError_('FORBIDDEN','This class is outside this portal’s access.');}
}

function bootstrapRevisionKey_(tableName){return 'BOOTSTRAP_REVISION_'+tableName;}
function bootstrapCacheKey_(tableName,revision){
  if(revision===undefined)revision=Number(PropertiesService.getScriptProperties().getProperty(bootstrapRevisionKey_(tableName))||0);
  return 'crm_bootstrap_v1_'+tableName+'_'+revision;
}

function clearBootstrapCache_(){
  const cache=CacheService.getScriptCache(),props=PropertiesService.getScriptProperties();
  const names=Array.from(API_ENTITIES).filter(name=>name!=='StudentRoster'),keys=[];
  names.forEach(name=>{
    const revision=Number(props.getProperty(bootstrapRevisionKey_(name))||0);
    keys.push(bootstrapCacheKey_(name,revision));
    props.setProperty(bootstrapRevisionKey_(name),String(revision+1));
  });
  cache.removeAll(keys);
}

function invalidateBootstrapTable_(tableName){
  if(tableName==='StudentRoster')return;
  const props=PropertiesService.getScriptProperties();
  const revision=Number(props.getProperty(bootstrapRevisionKey_(tableName))||0);
  props.setProperty(bootstrapRevisionKey_(tableName),String(revision+1));
  CacheService.getScriptCache().remove(bootstrapCacheKey_(tableName,revision));
}

function cacheBootstrapTable_(tableName,records,key){
  const cache=CacheService.getScriptCache();key=key||bootstrapCacheKey_(tableName);
  try{
    const value=JSON.stringify(records);
    // Apps Script limits a single cache entry to 100 KB. Leave headroom for
    // its internal encoding and simply reload oversized tables from Sheets.
    if(Utilities.newBlob(value,'application/json').getBytes().length>90000){cache.remove(key);return}
    cache.put(key,value,21600);
  }catch(_){cache.remove(key)}
}

function updateBootstrapCacheAfterWrite_(tableName,body,result){
  const cache=CacheService.getScriptCache(),props=PropertiesService.getScriptProperties();
  const revision=Number(props.getProperty(bootstrapRevisionKey_(tableName))||0),key=bootstrapCacheKey_(tableName,revision),raw=cache.get(key);
  let records=null;
  try{
    if(raw){
      records=JSON.parse(raw);
      if(body.action==='records.delete')records=records.filter(record=>record.id!==String(body.id));
      else{
        const changed=(result&&Array.isArray(result.items)?result.items:[result&&result.item].filter(Boolean)).map(record=>rowToRecord_(tableName,recordToRow_(tableName,record)));
        changed.forEach(record=>{
          const index=records.findIndex(item=>item.id===record.id);
          if(index<0)records.push(record);else records[index]=record;
        });
      }
    }
  }catch(_){records=null}
  props.setProperty(bootstrapRevisionKey_(tableName),String(revision+1));
  if(records)cacheBootstrapTable_(tableName,records,bootstrapCacheKey_(tableName,revision+1));
  cache.remove(key);
}

function recordsFromTableValues_(tableName,values) {
  values=Array.isArray(values)?values:[];
  const header=(values[0]||[]).slice(0,TABLES[tableName].length).map(value=>String(value||''));
  if(JSON.stringify(header)!==JSON.stringify(TABLES[tableName]))throw apiError_('HEADER_MISMATCH','Database columns need repair in '+tableName+'.');
  return values.slice(1).filter(row=>row.some(value=>value!==''&&value!==null&&value!==undefined)).map(row=>rowToRecord_(tableName,row));
}

function idempotentWrite_(body, user, requestId) {
  if(cleanText_(body.entity)==='StudentRoster'){
    if(body.action!=='records.update')throw apiError_('READ_ONLY_ENTITY','ERP roster records can only be refreshed from their approved source.');
    const allowed=new Set(['expectedToLeave','destinationSchool','leavingReason','staffNotes']);
    if(!body.patch||typeof body.patch!=='object'||Object.keys(body.patch).some(field=>!allowed.has(field)))throw apiError_('INVALID_PATCH','Only the student leaving plan can be edited.');
  }
  const key = cleanText_(body.idempotencyKey);
  if (key.length < 8 || key.length > 128) throw apiError_('IDEMPOTENCY_KEY_REQUIRED','Provide an idempotency key between 8 and 128 characters.');
  const operation = body.action + ':' + cleanText_(body.entity);
  const requestHash = sha256Hex_(JSON.stringify({action:body.action,entity:body.entity,id:body.id,record:body.record,records:body.records,patch:body.patch,expectedVersion:body.expectedVersion}));
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const existing = readRecord_('IdempotencyKeys',key);
    if (existing) {
      if (existing.record.expiresAt && new Date(existing.record.expiresAt).getTime() <= Date.now()) existing.sheet.deleteRow(existing.row);
      else {
      if (existing.record.requestHash !== requestHash) throw apiError_('IDEMPOTENCY_CONFLICT','This idempotency key was already used for a different request.');
      return JSON.parse(existing.record.responseJSON);
      }
    }
    let result;
    try{
      result = performWrite_(body,user,requestId,key);
      updateBootstrapCacheAfterWrite_(validateApiEntity_(body.entity),body,result);
    }catch(error){
      // A Sheets service error can happen after a row was written. Discard the
      // cached copy so the next bootstrap always reconciles from the sheet.
      try{invalidateBootstrapTable_(validateApiEntity_(body.entity))}catch(_){}
      throw error;
    }
    const createdAt = nowIso_();
    const saved = {id:key,operation,requestHash,responseJSON:JSON.stringify(result),actorUserId:user.id,createdAt,expiresAt:new Date(Date.now()+7*24*60*60*1000).toISOString()};
    tableSheet_('IdempotencyKeys').appendRow(recordToRow_('IdempotencyKeys',saved));
    return result;
  } finally { lock.releaseLock(); }
}

function performWrite_(body, user, requestId, idempotencyKey) {
  const tableName = validateApiEntity_(body.entity);
  if (!API_MUTABLE_ENTITIES.has(tableName)) throw apiError_('READ_ONLY_ENTITY','School configuration records can only be changed through the private setup process.');
  if (tableName==='AcademicYears'&&body.action!=='records.create') throw apiError_('READ_ONLY_ENTITY','Academic years can only be added; existing years cannot be edited or deleted through this API.');
  if (body.action === 'records.createBatch') {
    if (!Array.isArray(body.records)||!body.records.length||body.records.length>25) throw apiError_('INVALID_BATCH','A create batch must contain between 1 and 25 records.');
    // Validate every row before the first append. Without this preflight, a bad
    // last row could leave earlier rows committed while the request reports failure.
    const lookup=createBatchLookup_();
    const prepared=prepareBatch_(tableName,body.records,lookup);
    prepared.forEach(record=>assertUserRecordScope_(tableName,record,user,lookup));
    return createBatchRecords_(tableName,prepared,user,requestId,idempotencyKey,lookup);
  }
  if (body.action === 'records.create') return createRecord_(tableName,body.record,user,requestId,idempotencyKey);
  if (body.action === 'records.update') return updateRecord_(tableName,body.id,body.patch,body.expectedVersion,user,requestId,idempotencyKey);
  return deleteRecord_(tableName,body.id,body.expectedVersion,user,requestId,idempotencyKey);
}

// Write a batch in a small number of Sheets operations. The former per-record
// appendRow + audit appendRow loop held the global write lock for the whole
// batch and could time out after committing only some records. Existing
// identical IDs are accepted by prepareBatch_ so a retry after an interrupted
// request safely finishes the missing rows without duplicating committed ones.
function createBatchLookup_() {
  const tables=new Map();
  const load=tableName=>{
    if(tables.has(tableName))return tables.get(tableName);
    const sheet=tableSheet_(tableName),lastRow=sheet.getLastRow();
    const values=lastRow<1?[]:sheet.getRange(1,1,lastRow,TABLES[tableName].length).getValues();
    const records=recordsFromTableValues_(tableName,values);
    const cached={records,byId:new Map(records.map(record=>[record.id,record]))};
    tables.set(tableName,cached);
    return cached;
  };
  return {
    read:(tableName,id)=>{const record=load(tableName).byId.get(String(id));return record?{record}:null;},
    find:(tableName,field,value)=>load(tableName).records.filter(record=>String(record[field])===String(value)),
    add:(tableName,record)=>{const cached=load(tableName);if(!cached.byId.has(record.id)){cached.records.push(record);cached.byId.set(record.id,record)}},
  };
}

function createBatchRecords_(tableName,prepared,user,requestId,idempotencyKey,lookup) {
  lookup=lookup||createBatchLookup_();
  const records=[];
  const newRecords=[];
  prepared.forEach(input=>{
    const existing=lookup.read(tableName,input.id);
    if(existing){records.push(existing.record);return;}
    const now=nowIso_();
    const record=Object.assign({},input,{createdAt:now,updatedAt:now,createdBy:user.id,updatedBy:user.id,version:1});
    records.push(record);
    newRecords.push(record);
  });

  if(newRecords.length){
    const sheet=tableSheet_(tableName);
    const firstRow=sheet.getLastRow()+1;
    sheet.getRange(firstRow,1,newRecords.length,TABLES[tableName].length)
      .setValues(newRecords.map(record=>recordToRow_(tableName,record)));
  }

  // If Apps Script stops after writing records but before the idempotency
  // response, a retry must also repair any audit rows that were not committed.
  if(records.length){
    const auditSheet=tableSheet_('AuditLog');
    const auditLastRow=auditSheet.getLastRow();
    const existingAuditKeys=new Set(auditLastRow<2?[]:auditSheet
      .getRange(2,1,auditLastRow-1,TABLES.AuditLog.length).getValues()
      .map(row=>rowToRecord_('AuditLog',row).idempotencyKey));
    const audits=records.map((record,index)=>{
      const auditKey=idempotencyKey+'-'+tableName+'-'+index;
      return existingAuditKeys.has(auditKey)?null:makeAuditRecord_(user.id,'create',tableName,record.id,requestId,auditKey,null,record);
    }).filter(Boolean);
    if(audits.length){
      const firstRow=auditSheet.getLastRow()+1;
      auditSheet.getRange(firstRow,1,audits.length,TABLES.AuditLog.length)
        .setValues(audits.map(record=>recordToRow_('AuditLog',record)));
    }
  }
  return {items:records};
}

function idempotentBundleWrite_(body,user,requestId){
  const key=cleanText_(body.idempotencyKey),recordsByEntity=body.recordsByEntity;
  if(key.length<8||key.length>128)throw apiError_('IDEMPOTENCY_KEY_REQUIRED','Provide an idempotency key between 8 and 128 characters.');
  if(!recordsByEntity||typeof recordsByEntity!=='object'||Array.isArray(recordsByEntity))throw apiError_('INVALID_BUNDLE','A recordsByEntity object is required.');
  const hash=sha256Hex_(JSON.stringify({action:body.action,recordsByEntity})),lock=LockService.getScriptLock(),order=['Families','WalkIns','Students','WalkInChildren','WalkInLinks','FollowUps','Admissions','Retention','RetentionHistory','PromotionHistory','CapacityPlan','SchoolSettings'];lock.waitLock(20000);
  try{
    const existing=readRecord_('IdempotencyKeys',key);
    if(existing){if(existing.record.expiresAt&&new Date(existing.record.expiresAt).getTime()<=Date.now())existing.sheet.deleteRow(existing.row);else{if(existing.record.requestHash!==hash)throw apiError_('IDEMPOTENCY_CONFLICT','This idempotency key was already used for a different request.');return JSON.parse(existing.record.responseJSON)}}
    const lookup=createBatchLookup_(),prepared={};
    Object.keys(recordsByEntity).forEach(name=>{if(!order.includes(name))throw apiError_('INVALID_ENTITY','This record type cannot be created in a bundle: '+name)});
    order.forEach(name=>{
      const records=recordsByEntity[name]||[];if(!records.length)return;
      if(!API_MUTABLE_ENTITIES.has(name))throw apiError_('READ_ONLY_ENTITY','This record type cannot be changed through this API.');
      if(records.length>100)throw apiError_('INVALID_BUNDLE','A bundle cannot contain more than 100 records in one table.');
      prepared[name]=prepareBatch_(name,records,lookup);
      prepared[name].forEach(record=>{assertUserRecordScope_(name,record,user,lookup);lookup.add(name,record)});
    });
    const result={tables:{}};
    order.forEach(name=>{if(!prepared[name])return;const tableResult=createBatchRecords_(name,prepared[name],user,requestId,key+'-'+name,createBatchLookup_());result.tables[name]=tableResult;updateBootstrapCacheAfterWrite_(name,{action:'records.createBatch'},tableResult)});
    const saved={id:key,operation:'records.createBundle',requestHash:hash,responseJSON:JSON.stringify(result),actorUserId:user.id,createdAt:nowIso_(),expiresAt:new Date(Date.now()+7*24*60*60*1000).toISOString()};
    tableSheet_('IdempotencyKeys').appendRow(recordToRow_('IdempotencyKeys',saved));return result;
  }catch(error){Object.keys(recordsByEntity).forEach(table=>{if(order.includes(table)){try{invalidateBootstrapTable_(table)}catch(_){}}});throw error}finally{lock.releaseLock()}
}

function prepareBatch_(tableName, records, lookup) {
  lookup=lookup||createBatchLookup_();
  const ids=new Set(), uniqueKeys=new Set();
  return records.map(input=>{
    if(!input||typeof input!=='object'||Array.isArray(input))throw apiError_('INVALID_RECORD','Every batch record must be an object.');
    const record=cleanRecordFields_(tableName,input,false);
    if(tableName==='Admissions'&&record.academicYearId&&!record.academicYear){
      const year=lookup.read('AcademicYears',record.academicYearId);
      if(!year)throw apiError_('INVALID_REFERENCE','academicYearId does not refer to a configured year.');
      record.academicYear=year.record.label;
    }
    (REQUIRED_FIELDS[tableName]||[]).forEach(field=>{if(record[field]===undefined||record[field]==='')throw apiError_('VALIDATION_ERROR','Required field is missing: '+field);});
    record.id=cleanText_(record.id)||newId_();
    if(!/^[A-Za-z0-9_-]{8,160}$/.test(record.id))throw apiError_('INVALID_ID','Record ID contains unsupported characters.');
    if(ids.has(record.id))throw apiError_('DUPLICATE_ID','A record ID appears more than once in this batch.');
    ids.add(record.id);
    validateReferences_(tableName,record,lookup);
    const existing=lookup.read(tableName,record.id);
    if(existing){
      const same=Object.keys(record).filter(field=>field!=='id').every(field=>JSON.stringify(existing.record[field])===JSON.stringify(record[field]));
      if(!same)throw apiError_('DUPLICATE_ID','A different record with this ID already exists.');
    }else assertUniqueRecord_(tableName,record,'',lookup);
    if(tableName==='Students'&&!existing&&record.stage==='All Done')assertCompleteStudentDocuments_(record);
    const uniqueKey=uniqueBatchKey_(tableName,record);
    if(uniqueKey&&uniqueKeys.has(uniqueKey))throw apiError_('DUPLICATE_RECORD','The batch contains duplicate records.');
    if(uniqueKey)uniqueKeys.add(uniqueKey);
    return record;
  });
}

function uniqueBatchKey_(tableName,record) {
  if(tableName==='Admissions')return `Admissions|${record.studentId}|${record.academicYearId}`;
  if(tableName==='CapacityPlan')return `CapacityPlan|${record.classId}|${record.academicYearId}`;
  if(tableName==='WalkInLinks')return `WalkInLinks|${record.walkInId}|${record.studentId}`;
  if(tableName==='SchoolSettings')return `SchoolSettings|${record.schoolId}|${record.settingKey}`;
  return '';
}

function validateApiEntity_(entity) {
  const tableName = cleanText_(entity);
  if (!API_ENTITIES.has(tableName)) throw apiError_('INVALID_ENTITY','This record type is not available through the records API.');
  return tableName;
}

function listRecords_(body,user) {
  const tableName = validateApiEntity_(body.entity);
  const sheet = tableSheet_(tableName);
  if (sheet.getLastRow() < 2) return {items:[],count:0};
  const pageCap=tableName==='StudentRoster'?2000:500;
  const limit = Math.min(pageCap,Math.max(1,Number(body.limit)||100));
  const offset = Math.max(0,Number(body.offset)||0);
  const headers = TABLES[tableName];
  const rows = sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues();
  const filters = body.filters && typeof body.filters === 'object' ? body.filters : {};
  let rosterAllowedGroups=null;
  if(tableName==='StudentRoster'&&Array.isArray(user.groupScopeJSON)&&user.groupScopeJSON.length){
    const allowed=new Set(user.groupScopeJSON),structure=findByField_('SchoolStructure','schoolId',user.schoolId);
    rosterAllowedGroups=new Set(structure.filter(row=>row.entityType==='group'&&allowed.has(row.code)).map(row=>row.id));
  }
  let items = rows.map(row=>rowToRecord_(tableName,row)).filter(record=>recordSchoolId_(tableName,record)===String(user.schoolId)).filter(record=>{
    if(tableName==='StudentRoster'&&rosterAllowedGroups)return rosterAllowedGroups.has(record.groupId);
    try{assertUserRecordScope_(tableName,record,user);return true}catch(_){return false}
  }).filter(record=>Object.entries(filters).every(([key,value])=>headers.includes(key)&&String(record[key])===String(value)));
  const count = items.length;
  items = items.slice(offset,offset+limit).map(record=>tableName==='WalkIns'?sanitizeScopedWalkIn_(record,user):record);
  return {items,count,limit,offset};
}

function getRecord_(body,user) {
  const tableName = validateApiEntity_(body.entity);
  const found = readRecord_(tableName,cleanText_(body.id));
  if (!found) throw apiError_('NOT_FOUND','Record was not found.');
  assertUserRecordScope_(tableName,found.record,user);
  return {item:tableName==='WalkIns'?sanitizeScopedWalkIn_(found.record,user):found.record};
}

const REQUIRED_FIELDS = {
  AcademicYears:['schoolId','label'],
  Families:['schoolId','mobile'], Students:['schoolId','name','grade','stage'], StudentRoster:['schoolId','sourceSystem','sourceKey','academicYear','studentName','className','groupId'], WalkIns:['schoolId','parentMobile','status'],
  // A final "All Done" admission update is recorded in FollowUps without a
  // future date. The CRM requires a next date for every open stage, but not
  // for terminal stages; validate that rule in the workflow, not as a table
  // invariant.
  WalkInChildren:['walkInId','name','grade'], WalkInLinks:['walkInId','studentId'], FollowUps:['studentId','date','remarks'],
  Admissions:['schoolId','studentId','academicYearId'], Retention:['schoolId','name','grade','academicYearId','status'],
  RetentionHistory:['schoolId','eventType','eventDate'],
  PromotionHistory:['schoolId','academicYearId','promotedAt'],
  CapacityPlan:['schoolId','academicYearId','groupId','classId'],
};
const IMMUTABLE_FIELDS = new Set(['id','createdAt','createdBy','updatedAt','updatedBy','version','lastLoginAt','passwordHash','passwordSalt','passwordIterations','role']);

function createRecord_(tableName, input, user, requestId, idempotencyKey) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw apiError_('INVALID_RECORD','Record must be an object.');
  const record = cleanRecordFields_(tableName,input,false);
  const requestedId = cleanText_(record.id);
  if (requestedId && !/^[A-Za-z0-9_-]{8,160}$/.test(requestedId)) throw apiError_('INVALID_ID','Record ID contains unsupported characters.');
  if (requestedId) {
    const existing=readRecord_(tableName,requestedId);
    if (existing) {
      const same=Object.keys(record).filter(field=>field!=='id').every(field=>JSON.stringify(existing.record[field])===JSON.stringify(record[field]));
      if (same) return {item:existing.record};
      throw apiError_('DUPLICATE_ID','A different record with this ID already exists.');
    }
  }
  if (tableName === 'Admissions' && record.academicYearId && !record.academicYear) {
    const year=readRecord_('AcademicYears',record.academicYearId);
    if(!year)throw apiError_('INVALID_REFERENCE','academicYearId does not refer to a configured year.');
    record.academicYear=year.record.label;
  }
  (REQUIRED_FIELDS[tableName]||[]).forEach(field=>{if(record[field]===undefined||record[field]==='')throw apiError_('VALIDATION_ERROR','Required field is missing: '+field);});
  const now = nowIso_();
  record.id = requestedId || newId_();
  if (!requestedId && readRecord_(tableName,record.id)) throw apiError_('DUPLICATE_ID','A record with this ID already exists.');
  record.createdAt = now;
  record.updatedAt = now;
  record.createdBy = user.id;
  record.updatedBy = user.id;
  record.version = 1;
  validateReferences_(tableName,record);
  if(tableName==='Students'&&record.stage==='All Done')assertCompleteStudentDocuments_(record);
  assertUserRecordScope_(tableName,record,user);
  assertUniqueRecord_(tableName,record,'');
  const sheet = tableSheet_(tableName);
  sheet.appendRow(recordToRow_(tableName,record));
  appendAudit_(user.id,'create',tableName,record.id,requestId,idempotencyKey,null,record);
  return {item:record};
}

function updateRecord_(tableName, id, patch, expectedVersion, user, requestId, idempotencyKey) {
  id = cleanText_(id);
  if (!id) throw apiError_('ID_REQUIRED','Record ID is required.');
  const found = readRecord_(tableName,id);
  if (!found) throw apiError_('NOT_FOUND','Record was not found.');
  if (expectedVersion === undefined || expectedVersion === null || Number(expectedVersion) !== Number(found.record.version)) throw apiError_('VERSION_CONFLICT','Record changed since it was read. Refresh and retry.',{currentVersion:found.record.version});
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw apiError_('INVALID_PATCH','Update patch must be an object.');
  const cleanPatch = cleanRecordFields_(tableName,patch,true);
  const next = Object.assign({},found.record,cleanPatch,{updatedAt:nowIso_(),updatedBy:user.id,version:Number(found.record.version)+1});
  if(tableName==='WalkIns'&&Array.isArray(user.groupScopeJSON)&&user.groupScopeJSON.length&&cleanPatch.crmDataJSON)next.crmDataJSON=mergeScopedWalkInData_(found.record,cleanPatch.crmDataJSON,user);
  validateRecord_(tableName,next);
  validateReferences_(tableName,next);
  if(tableName==='Students'&&next.stage==='All Done'&&(found.record.stage!=='All Done'||studentDocumentsComplete_(found.record)))assertCompleteStudentDocuments_(next);
  assertUserRecordScope_(tableName,found.record,user);
  assertUserRecordScope_(tableName,next,user);
  assertUniqueRecord_(tableName,next,id);
  found.sheet.getRange(found.row,1,1,TABLES[tableName].length).setValues([recordToRow_(tableName,next)]);
  appendAudit_(user.id,'update',tableName,id,requestId,idempotencyKey,found.record,next);
  return {item:next};
}

function deleteRecord_(tableName, id, expectedVersion, user, requestId, idempotencyKey) {
  id = cleanText_(id);
  const found = readRecord_(tableName,id);
  if (!found) throw apiError_('NOT_FOUND','Record was not found.');
  assertUserRecordScope_(tableName,found.record,user);
  if (expectedVersion === undefined || Number(expectedVersion) !== Number(found.record.version)) throw apiError_('VERSION_CONFLICT','Record changed since it was read. Refresh and retry.',{currentVersion:found.record.version});
  if (tableName==='AuditLog') throw apiError_('DELETE_RESTRICTED','Audit history cannot be deleted through this API.');
  const dependants = {
    Families:[['Students','familyId'],['WalkIns','familyId'],['Admissions','familyId'],['FollowUps','familyId'],['WalkInLinks','familyId']],
    Students:[['Admissions','studentId'],['FollowUps','studentId'],['Retention','studentId'],['RetentionHistory','studentId'],['PromotionHistory','studentId'],['WalkInLinks','studentId']],
    WalkIns:[['WalkInChildren','walkInId'],['WalkInLinks','walkInId'],['FollowUps','walkInId']],
    Retention:[['RetentionHistory','retentionId']],
  }[tableName]||[];
  if (dependants.some(([childTable,field])=>findByField_(childTable,field,id).length)) throw apiError_('DELETE_RESTRICTED','Record is referenced by other records and cannot be deleted.');
  appendAudit_(user.id,'delete',tableName,id,requestId,idempotencyKey,found.record,null);
  found.sheet.deleteRow(found.row);
  return {id,deleted:true};
}

function cleanRecordFields_(tableName, input, partial) {
  const headers = TABLES[tableName];
  const cleaned = {};
  Object.keys(input).forEach(field=>{
    if (!headers.includes(field)) throw apiError_('INVALID_FIELD','Field is not allowed for '+tableName+': '+field);
    if (IMMUTABLE_FIELDS.has(field) && !(field==='id'&&!partial)) throw apiError_('IMMUTABLE_FIELD','Field cannot be written by the client: '+field);
    const value = input[field];
    if (value !== null && typeof value === 'object' && !JSON_FIELDS.has(field)) throw apiError_('INVALID_FIELD_VALUE','Nested values are not allowed for field: '+field);
    cleaned[field] = value;
  });
  if (!partial) validateRecord_(tableName,cleaned);
  return cleaned;
}

function validateRecord_(tableName,record) {
  if(tableName==='AcademicYears'&&record.label!==undefined&&!isValidAcademicYearLabel_(record.label))throw apiError_('VALIDATION_ERROR','Academic year must be consecutive and use YYYY-YY format.');
  if (record.name !== undefined && cleanText_(record.name).length > 160) throw apiError_('VALIDATION_ERROR','Name must be 160 characters or fewer.');
  if (record.mobile !== undefined && cleanText_(record.mobile).length > 30) throw apiError_('VALIDATION_ERROR','Mobile number is too long.');
  if (record.parentMobile !== undefined && cleanText_(record.parentMobile).length > 30) throw apiError_('VALIDATION_ERROR','Mobile number is too long.');
  if (record.gender && !['Male','Female'].includes(record.gender)) throw apiError_('VALIDATION_ERROR','Gender must be Male or Female.');
  if (tableName === 'Students' && record.stage && !['New Lead','Not Contacted','Contacted - Seems Positive','Contacted - Seems Negative','Contacted - Undecided','Contacted - Not Answering','Positive','Walk-in Positive','Walk-in Negative - Not Interested','Walk-in Negative - Fees Concern','Walk-in Negative - Long Distance Concern','Walk-in Negative - Other Reason','Walk-in Negative','Walk-in Pending','Walk-in Fees Concern','Walk-in Other Issue','Admission Form Taken','Admission Form Returned','ERP & Fees Assigned','Documents Pending','All Done','Lost'].includes(record.stage)) throw apiError_('VALIDATION_ERROR','Unknown student stage.');
  if(tableName==='StudentRoster'){
    if(!['SchoolKnot SSC','SchoolKnot CBSE','SchoolKnot EuroKids','KTS'].includes(String(record.sourceSystem||'')))throw apiError_('VALIDATION_ERROR','Unknown student roster source.');
    if(record.expectedToLeave!==undefined&&typeof record.expectedToLeave!=='boolean')throw apiError_('VALIDATION_ERROR','Expected-to-leave must be true or false.');
    if(record.sourceActive!==undefined&&typeof record.sourceActive!=='boolean')throw apiError_('VALIDATION_ERROR','Source active status must be true or false.');
    if(String(record.sourceKey||'').length>180)throw apiError_('VALIDATION_ERROR','Roster source key is too long.');
  }
  if (tableName === 'WalkIns' && record.status && !['unmatched','created','mapped'].includes(record.status)) throw apiError_('VALIDATION_ERROR','Unknown walk-in status.');
  if (tableName === 'WalkIns' && record.outcome && !['Positive','Negative','Negative - Not Interested','Negative - Fees Concern','Negative - Long Distance Concern','Negative - Other Reason','Pending','Fees Concern','Other Issue'].includes(record.outcome)) throw apiError_('VALIDATION_ERROR','Unknown walk-in outcome.');
  if (tableName === 'Retention' && record.status && !['Continuing','Could Leave','Left / TC Issued'].includes(record.status)) throw apiError_('VALIDATION_ERROR','Unknown retention status.');
  if (tableName === 'Admissions' && record.academicYear && !/^\d{4}-\d{2}$/.test(String(record.academicYear))) throw apiError_('VALIDATION_ERROR','Academic year must use YYYY-YY format.');
  ['priorStrength','priorLeft','joined','currentStrength','promotedOut','promotedIn','opening','expectedLeave','capacity','rooms','version','position'].forEach(field=>{
    if (record[field] !== undefined && (!Number.isFinite(Number(record[field])) || Number(record[field]) < 0)) throw apiError_('VALIDATION_ERROR',field+' must be a non-negative number.');
  });
}

function assertCompleteStudentDocuments_(record) {
  if(!studentDocumentsComplete_(record)){
    throw apiError_('DOCUMENTS_INCOMPLETE','All required admission documents must be recorded before marking a student All Done.');
  }
}

function studentDocumentsComplete_(record) {
  let crmData=record.crmDataJSON;
  if(typeof crmData==='string'){
    try{crmData=JSON.parse(crmData)}catch(_){crmData=null}
  }
  const checklist=crmData&&crmData.documentChecklist||{};
  const received=Array.isArray(checklist.received)?checklist.received:[];
  const notApplicable=Array.isArray(checklist.notApplicable)?checklist.notApplicable:[];
  const required=['studentBirthCertificate','childAadhaar','parentAadhaar','recordSheetTc','bonafide','pen'];
  const optional=['ageUndertaking','casteCertificate'];
  return !required.some(id=>!received.includes(id))&&!optional.some(id=>!received.includes(id)&&!notApplicable.includes(id));
}

function validateReferences_(tableName, record, lookup) {
  const read=(table,id)=>lookup?lookup.read(table,id):readRecord_(table,id);
  const reference = (table,field,value) => { if (value && !read(table,value)) throw apiError_('INVALID_REFERENCE',field+' does not refer to an existing record.'); };
  if (record.familyId) reference('Families','familyId',record.familyId);
  if (record.studentId) reference('Students','studentId',record.studentId);
  if (record.walkInId) reference('WalkIns','walkInId',record.walkInId);
  if (record.retentionId) reference('Retention','retentionId',record.retentionId);
  if (record.schoolId) reference('Schools','schoolId',record.schoolId);
  if (record.academicYearId) reference('AcademicYears','academicYearId',record.academicYearId);
  if(tableName==='StudentRoster'){
    const ref=(field,id,type)=>{if(!id)return null;const found=read('SchoolStructure',id);if(!found||found.record.entityType!==type||found.record.schoolId!==record.schoolId)throw apiError_('INVALID_REFERENCE',field+' must point to a valid school '+type+'.');return found.record;};
    const classRow=ref('classId',record.classId,'class'),groupRow=ref('groupId',record.groupId,'group'),boardRow=ref('boardId',record.boardId,'board');
    if(classRow&&groupRow&&classRow.parentId!==groupRow.id)throw apiError_('INVALID_REFERENCE','Roster class and group do not match.');
    if(groupRow&&boardRow&&groupRow.parentId!==boardRow.id)throw apiError_('INVALID_REFERENCE','Roster group and board do not match.');
    return;
  }
  const structureRef = (field,value,expectedType) => {
    if (!value) return null;
    const target=read('SchoolStructure',value);
    if (!target || target.record.entityType!==expectedType) throw apiError_('INVALID_REFERENCE',field+' must refer to a configured '+expectedType+'.');
    if (record.schoolId && target.record.schoolId!==record.schoolId) throw apiError_('INVALID_REFERENCE',field+' belongs to another school.');
    return target.record;
  };
  const cls=structureRef('classId',record.classId,'class');
  const board=structureRef('boardId',record.boardId,'board');
  const group=structureRef('groupId',record.groupId,'group');
  const fromClass=structureRef('fromClassId',record.fromClassId,'class');
  structureRef('toClassId',record.toClassId,'class');
  if (cls) {
    const clsGroup=read('SchoolStructure',cls.parentId);
    if (!clsGroup || clsGroup.record.entityType!=='group') throw apiError_('INVALID_REFERENCE','classId has no valid parent group.');
    if (group && cls.parentId!==group.id) throw apiError_('INVALID_REFERENCE','classId is not in the selected group.');
    if (board && clsGroup.record.parentId!==board.id) throw apiError_('INVALID_REFERENCE','classId is not under the selected board.');
  }
  if (group && board && group.parentId!==board.id) throw apiError_('INVALID_REFERENCE','groupId is not under the selected board.');
  if (record.fromGroupId) structureRef('fromGroupId',record.fromGroupId,'group');
  if (record.toGroupId) structureRef('toGroupId',record.toGroupId,'group');
  if (record.promotedClassId) structureRef('promotedClassId',record.promotedClassId,'class');
  if (record.promotedBoardId) structureRef('promotedBoardId',record.promotedBoardId,'board');
  if (record.promotedGroupId) structureRef('promotedGroupId',record.promotedGroupId,'group');
}

function assertUniqueRecord_(tableName, record, excludeId, lookup) {
  const find=(table,field,value)=>lookup?lookup.find(table,field,value):findByField_(table,field,value);
  if(tableName==='AcademicYears'){
    const duplicate=find('AcademicYears','label',record.label).some(row=>row.schoolId===record.schoolId&&row.id!==excludeId);
    if(duplicate)throw apiError_('DUPLICATE_ACADEMIC_YEAR','This academic year is already configured for this school.');
  }
  if (tableName === 'SchoolSettings') {
    const duplicate=find('SchoolSettings','settingKey',record.settingKey).some(row=>row.schoolId===record.schoolId&&row.id!==excludeId);
    if (duplicate) throw apiError_('DUPLICATE_SETTING','A setting with this name already exists for this school.');
  }
  if(tableName==='StudentRoster'){
    const duplicates=find('StudentRoster','sourceKey',record.sourceKey).some(row=>row.schoolId===record.schoolId&&row.sourceSystem===record.sourceSystem&&row.id!==excludeId);
    if(duplicates)throw apiError_('DUPLICATE_ROSTER_STUDENT','This student already exists in the selected source roster.');
  }
  if (tableName === 'Admissions') {
    const duplicates = find('Admissions','studentId',record.studentId).filter(row=>row.academicYearId===record.academicYearId&&row.id!==excludeId);
    if (duplicates.length) throw apiError_('DUPLICATE_ADMISSION','This student already has an admission for that academic year.');
  }
  if (tableName === 'CapacityPlan') {
    const duplicates = find('CapacityPlan','classId',record.classId).filter(row=>row.academicYearId===record.academicYearId&&row.id!==excludeId);
    if (duplicates.length) throw apiError_('DUPLICATE_CAPACITY_PLAN','A capacity plan already exists for this class and year.');
  }
  if (tableName === 'WalkInLinks') {
    const duplicates = find('WalkInLinks','studentId',record.studentId).filter(row=>row.walkInId===record.walkInId&&row.id!==excludeId);
    if (duplicates.length) throw apiError_('DUPLICATE_WALKIN_LINK','This student is already linked to the walk-in.');
  }
}

function isValidAcademicYearLabel_(value){
  const match=String(value||'').trim().match(/^(\d{4})-(\d{2})$/);
  return Boolean(match&&String((Number(match[1])+1)%100).padStart(2,'0')===match[2]);
}

function appendAudit_(actorUserId, action, entityType, entityId, requestId, idempotencyKey, before, after) {
  const record = makeAuditRecord_(actorUserId,action,entityType,entityId,requestId,idempotencyKey,before,after);
  tableSheet_('AuditLog').appendRow(recordToRow_('AuditLog',record));
}

function makeAuditRecord_(actorUserId, action, entityType, entityId, requestId, idempotencyKey, before, after) {
  return {id:newId_(),actorUserId,action,entityType,entityId,requestId,idempotencyKey,occurredAt:nowIso_(),beforeJSON:before?JSON.stringify(before):'',afterJSON:after?JSON.stringify(after):''};
}
