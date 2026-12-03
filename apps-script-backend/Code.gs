function doGet() {
  return apiResponse_({ok:true,service:'Admissions CRM API',requestId:newId_()});
}

// Kept in the API file so it is visible in the Apps Script editor function menu.
function initializeBackend() {
  return initializeBackendDatabase_();
}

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
  if (action === 'login') {
    const session = login_(body);
    if (body.includeBootstrap !== true) return session;
    ensureCurrentSchema_();
    return Object.assign({}, session, {bootstrap:bootstrapRecords_()});
  }
  if (action === 'logout') return logout_(body.token);
  const user = validateSession_(body.token);
  ensureCurrentSchema_();
  switch (action) {
    case 'records.bootstrap': return bootstrapRecords_();
    case 'records.list': return listRecords_(body);
    case 'records.get': return getRecord_(body);
    case 'records.createBatch': return idempotentWrite_(body,user,requestId);
    case 'records.create':
    case 'records.update':
    case 'records.delete':
      return idempotentWrite_(body, user, requestId);
    default: throw apiError_('UNKNOWN_ACTION','Unsupported API action.');
  }
}

function bootstrapRecords_() {
  deactivateEuroKidsShiftTwo_();
  const tables = {};
  const names = Array.from(API_ENTITIES);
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
  return {tables};
}

function bootstrapRevisionKey_(tableName){return 'BOOTSTRAP_REVISION_'+tableName;}
function bootstrapCacheKey_(tableName,revision){
  if(revision===undefined)revision=Number(PropertiesService.getScriptProperties().getProperty(bootstrapRevisionKey_(tableName))||0);
  return 'crm_bootstrap_v1_'+tableName+'_'+revision;
}

function clearBootstrapCache_(){
  const cache=CacheService.getScriptCache(),props=PropertiesService.getScriptProperties();
  const names=Array.from(API_ENTITIES),keys=[];
  names.forEach(name=>{
    const revision=Number(props.getProperty(bootstrapRevisionKey_(name))||0);
    keys.push(bootstrapCacheKey_(name,revision));
    props.setProperty(bootstrapRevisionKey_(name),String(revision+1));
  });
  cache.removeAll(keys);
}

function invalidateBootstrapTable_(tableName){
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
      const auditKey=idempotencyKey+'-'+index;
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

function listRecords_(body) {
  const tableName = validateApiEntity_(body.entity);
  const sheet = tableSheet_(tableName);
  if (sheet.getLastRow() < 2) return {items:[],count:0};
  const limit = Math.min(500,Math.max(1,Number(body.limit)||100));
  const offset = Math.max(0,Number(body.offset)||0);
  const headers = TABLES[tableName];
  const rows = sheet.getRange(2,1,sheet.getLastRow()-1,headers.length).getValues();
  const filters = body.filters && typeof body.filters === 'object' ? body.filters : {};
  let items = rows.map(row=>rowToRecord_(tableName,row)).filter(record=>Object.entries(filters).every(([key,value])=>headers.includes(key)&&String(record[key])===String(value)));
  const count = items.length;
  items = items.slice(offset,offset+limit);
  return {items,count,limit,offset};
}

function getRecord_(body) {
  const tableName = validateApiEntity_(body.entity);
  const found = readRecord_(tableName,cleanText_(body.id));
  if (!found) throw apiError_('NOT_FOUND','Record was not found.');
  return {item:found.record};
}

const REQUIRED_FIELDS = {
  AcademicYears:['schoolId','label'],
  Families:['schoolId','mobile'], Students:['schoolId','name','grade','stage'], WalkIns:['schoolId','parentMobile','status'],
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
  validateRecord_(tableName,next);
  validateReferences_(tableName,next);
  assertUniqueRecord_(tableName,next,id);
  found.sheet.getRange(found.row,1,1,TABLES[tableName].length).setValues([recordToRow_(tableName,next)]);
  appendAudit_(user.id,'update',tableName,id,requestId,idempotencyKey,found.record,next);
  return {item:next};
}

function deleteRecord_(tableName, id, expectedVersion, user, requestId, idempotencyKey) {
  id = cleanText_(id);
  const found = readRecord_(tableName,id);
  if (!found) throw apiError_('NOT_FOUND','Record was not found.');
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
  if (tableName === 'WalkIns' && record.status && !['unmatched','created','mapped'].includes(record.status)) throw apiError_('VALIDATION_ERROR','Unknown walk-in status.');
  if (tableName === 'WalkIns' && record.outcome && !['Positive','Negative','Negative - Not Interested','Negative - Fees Concern','Negative - Long Distance Concern','Negative - Other Reason','Pending','Fees Concern','Other Issue'].includes(record.outcome)) throw apiError_('VALIDATION_ERROR','Unknown walk-in outcome.');
  if (tableName === 'Retention' && record.status && !['Continuing','Could Leave','Left / TC Issued'].includes(record.status)) throw apiError_('VALIDATION_ERROR','Unknown retention status.');
  if (tableName === 'Admissions' && record.academicYear && !/^\d{4}-\d{2}$/.test(String(record.academicYear))) throw apiError_('VALIDATION_ERROR','Academic year must use YYYY-YY format.');
  ['priorStrength','priorLeft','joined','currentStrength','promotedOut','promotedIn','opening','expectedLeave','capacity','rooms','version','position'].forEach(field=>{
    if (record[field] !== undefined && (!Number.isFinite(Number(record[field])) || Number(record[field]) < 0)) throw apiError_('VALIDATION_ERROR',field+' must be a non-negative number.');
  });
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
