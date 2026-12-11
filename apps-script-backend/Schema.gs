const TABLES = {
  Schools: ['id','name','code','status','createdAt','updatedAt'],
  AcademicYears: ['id','schoolId','label','startDate','endDate','status','isCurrent','createdAt','updatedAt'],
  SchoolStructure: ['id','schoolId','entityType','parentId','code','name','sortOrder','isActive','promotesToId','externalExit','createdAt','updatedAt'],
  SchoolSettings: ['id','schoolId','settingKey','valueJSON','updatedAt','updatedBy','version'],
  StaffUsers: ['id','username','passwordHash','passwordSalt','passwordIterations','role','status','createdAt','updatedAt','lastLoginAt','schoolId','groupScopeJSON'],
  Sessions: ['id','userId','createdAt','expiresAt','lastSeenAt','revokedAt'],
  Families: ['id','schoolId','parentName','fatherName','occupation','mobile','alternateMobile','reasonForChoosing','heardJSON','createdAt','updatedAt','createdBy','updatedBy','version','crmDataJSON'],
  Students: ['id','schoolId','familyId','admissionNumber','name','dateOfBirth','gender','boardId','groupId','classId','grade','source','heardJSON','stage','followUpDate','remarks','historyJSON','remarkHistoryJSON','walkInId','walkInOutcome','lossReason','lossReasonDetail','previousSchool','createdAt','updatedAt','createdBy','updatedBy','version','crmDataJSON'],
  StudentRoster: ['id','schoolId','sourceSystem','sourceKey','academicYear','admissionNumber','rollNumber','studentName','className','section','dateOfBirth','gender','parentName','fatherName','motherName','phone','alternatePhone','fatherMobile','motherMobile','boardId','groupId','classId','sourceActive','expectedToLeave','destinationSchool','leavingReason','staffNotes','sourceUpdatedAt','sourceFetchedAt','lastSyncId','createdAt','updatedAt','createdBy','updatedBy','version'],
  WalkIns: ['id','schoolId','familyId','submittedAt','fatherName','occupation','parentMobile','secondaryMobile','reasonForChoosing','heardJSON','outcome','followUpDate','remarks','status','createdAt','updatedAt','createdBy','updatedBy','version','crmDataJSON'],
  WalkInChildren: ['id','walkInId','position','name','classId','grade','boardId','dateOfBirth','gender','previousSchool','createdAt','updatedAt','createdBy','updatedBy','version','crmDataJSON'],
  WalkInLinks: ['id','walkInId','studentId','familyId','createdAt','createdBy','crmDataJSON','version'],
  FollowUps: ['id','studentId','walkInId','familyId','date','remarks','previousRemarks','nextFollowUp','createdAt','updatedAt','createdBy','updatedBy','version','crmDataJSON'],
  Admissions: ['id','schoolId','studentId','familyId','academicYearId','academicYear','confirmedAt','createdAt','updatedAt','createdBy','updatedBy','version','crmDataJSON'],
  Retention: ['id','schoolId','studentId','admissionNumber','name','classId','grade','boardId','groupId','academicYearId','status','reason','dateFlagged','remarks','leavingDate','tcDate','schoolJoined','leavingReason','promotionApplied','promotedClassId','promotedBoardId','promotedGroupId','createdAt','updatedAt','createdBy','updatedBy','version','crmDataJSON'],
  RetentionHistory: ['id','schoolId','retentionId','studentId','eventType','fromStatus','toStatus','eventDate','remarks','createdAt','createdBy','crmDataJSON','version'],
  PromotionHistory: ['id','schoolId','academicYearId','studentId','fromClassId','toClassId','fromBoardId','toBoardId','fromGroupId','toGroupId','fromName','toName','externalExit','promotionBatchId','promotedAt','createdAt','createdBy','crmDataJSON','version'],
  CapacityPlan: ['id','schoolId','academicYearId','groupId','classId','priorStrength','priorLeft','joined','currentStrength','promotedOut','promotedIn','opening','expectedLeave','capacity','rooms','createdAt','updatedAt','createdBy','updatedBy','version','crmDataJSON'],
  IdempotencyKeys: ['id','operation','requestHash','responseJSON','actorUserId','createdAt','expiresAt'],
  AuditLog: ['id','actorUserId','action','entityType','entityId','requestId','idempotencyKey','occurredAt','beforeJSON','afterJSON'],
};

const API_ENTITIES = new Set(['Schools','AcademicYears','SchoolStructure','SchoolSettings','Families','Students','StudentRoster','WalkIns','WalkInChildren','WalkInLinks','FollowUps','Admissions','Retention','RetentionHistory','PromotionHistory','CapacityPlan']);
const API_MUTABLE_ENTITIES = new Set(['AcademicYears','SchoolSettings','Families','Students','StudentRoster','WalkIns','WalkInChildren','WalkInLinks','FollowUps','Admissions','Retention','RetentionHistory','PromotionHistory','CapacityPlan']);
const JSON_FIELDS = new Set(['heardJSON','historyJSON','remarkHistoryJSON','valueJSON','beforeJSON','afterJSON','crmDataJSON','groupScopeJSON']);
const PASSWORD_ITERATIONS = 1;
const SESSION_LIFETIME_MS = 8 * 60 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;

function apiResponse_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function newId_() { return Utilities.getUuid().toLowerCase(); }
function nowIso_() { return new Date().toISOString(); }
function cleanText_(value) { return String(value == null ? '' : value).trim(); }
function utf8_(value) { return Uint8Array.from(Utilities.newBlob(String(value), 'text/plain').getBytes().map(byte => byte & 255)); }
function hex_(bytes) { return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''); }
function sha256Hex_(value) {
  return Array.from(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(value),Utilities.Charset.UTF_8),byte=>(byte&255).toString(16).padStart(2,'0')).join('');
}

var SPREADSHEET_CACHE_ID_ = '';
var SPREADSHEET_CACHE_INSTANCE_ = null;
var SPREADSHEET_SHEET_CACHE_ = {};

function spreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw apiError_('NOT_INITIALIZED', 'Backend database has not been initialized.');
  if (!SPREADSHEET_CACHE_INSTANCE_ || SPREADSHEET_CACHE_ID_ !== id) {
    SPREADSHEET_CACHE_ID_ = id;
    SPREADSHEET_CACHE_INSTANCE_ = SpreadsheetApp.openById(id);
    SPREADSHEET_SHEET_CACHE_ = {};
  }
  return SPREADSHEET_CACHE_INSTANCE_;
}

function apiError_(code, message, details) {
  const error = new Error(message);
  error.code = code;
  if (details !== undefined) error.details = details;
  return error;
}

function tableSheet_(tableName) {
  if (!Object.prototype.hasOwnProperty.call(TABLES, tableName)) throw apiError_('INVALID_TABLE', 'Unknown record type.');
  const sheet = SPREADSHEET_SHEET_CACHE_[tableName] || spreadsheet_().getSheetByName(tableName);
  if (!sheet) throw apiError_('MISSING_TABLE', 'Database table is missing: ' + tableName);
  SPREADSHEET_SHEET_CACHE_[tableName] = sheet;
  return sheet;
}

function readRecord_(tableName, id) {
  if (id === undefined || id === null || String(id).trim() === '') return null;
  const sheet = tableSheet_(tableName);
  const finder = sheet.getRange(2, 1, Math.max(1, sheet.getLastRow() - 1), 1).createTextFinder(String(id)).matchEntireCell(true);
  const cell = finder.findNext();
  if (!cell) return null;
  return {sheet, row: cell.getRow(), record: rowToRecord_(tableName, sheet.getRange(cell.getRow(), 1, 1, TABLES[tableName].length).getValues()[0])};
}

function rowToRecord_(tableName, row) {
  const record = {};
  TABLES[tableName].forEach((field, index) => {
    const value = row[index];
    if (JSON_FIELDS.has(field) && typeof value === 'string' && value) {
      try { record[field] = JSON.parse(value); } catch (_) { record[field] = value; }
    } else if (field === 'version' || field === 'position' || field === 'sortOrder' || field === 'passwordIterations') {
      record[field] = value === '' || value == null ? 0 : Number(value);
    } else if (field === 'isCurrent' || field === 'isActive' || field === 'sourceActive' || field === 'expectedToLeave' || field === 'externalExit' || field === 'promotionApplied') {
      record[field] = value === true || value === 'true';
    } else record[field] = value == null ? '' : String(value);
  });
  return record;
}

function recordToRow_(tableName, record) {
  return TABLES[tableName].map(field => {
    const value = record[field];
    if (value === undefined || value === null) return '';
    return JSON_FIELDS.has(field) && typeof value !== 'string' ? JSON.stringify(value) : value;
  });
}

function findByField_(tableName, field, value) {
  const headers = TABLES[tableName];
  const index = headers.indexOf(field);
  if (index < 0) throw apiError_('INVALID_FIELD', 'Unknown lookup field.');
  const sheet = tableSheet_(tableName);
  const lastRow=sheet.getLastRow();
  if (lastRow < 2) return [];
  // Public enquiries look up an existing family by phone and that family's
  // children by family ID. Search only the indexed column first so these
  // common lookups do not deserialize every CRM record on each submission.
  if ((tableName==='Families'&&field==='mobile')||(tableName==='Students'&&field==='familyId')) {
    const matches=sheet.getRange(2,index+1,lastRow-1,1).createTextFinder(String(value)).matchEntireCell(true).findAll();
    return matches.map(cell=>rowToRecord_(tableName,sheet.getRange(cell.getRow(),1,1,headers.length).getValues()[0]));
  }
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, headers.length).getValues();
  return rows.map(row => rowToRecord_(tableName, row)).filter(record => String(record[field]) === String(value));
}
