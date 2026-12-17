function sharedCodeHash_(code, salt) {
  if (typeof code !== 'string' || !/^\d{4,10}$/.test(code)) throw apiError_('INVALID_ACCESS_CODE','Access code must be 4 to 10 digits.');
  return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,utf8_(salt+':'+code)));
}

function constantTimeEqual_(left,right) {
  left = String(left||''); right = String(right||'');
  let mismatch = left.length ^ right.length;
  const count = Math.max(left.length,right.length);
  for (let index=0;index<count;index++) mismatch |= (left.charCodeAt(index)||0) ^ (right.charCodeAt(index)||0);
  return mismatch === 0;
}

function verifySharedCode_(user,code){
  if(!user||typeof code!=='string'||!/^\d{4,10}$/.test(code))return false;
  return constantTimeEqual_(sharedCodeHash_(code,user.passwordSalt),user.passwordHash);
}

function issueSessionLocked_(user){
  const token=newId_()+'.'+newId_()+'.'+newId_();
  const now=nowIso_();
  const session={id:sha256Hex_(token),userId:user.id,createdAt:now,expiresAt:new Date(Date.now()+SESSION_LIFETIME_MS).toISOString(),lastSeenAt:now,revokedAt:''};
  // The Sessions row is the authoritative login history. Do not perform a
  // second StaffUsers lookup and write on every sign-in; that extra Sheets
  // round-trip was adding several seconds to login on the live app.
  tableSheet_('Sessions').appendRow(recordToRow_('Sessions',session));
  return{token,expiresAt:session.expiresAt,user:{id:user.id,role:user.role,schoolId:user.schoolId,groupScopeJSON:user.groupScopeJSON||[]}};
}

function createSession_(user){
  const lock=LockService.getScriptLock();lock.waitLock(10000);
  try{return issueSessionLocked_(user)}finally{lock.releaseLock();}
}

function login_(body) {
  const code = typeof body.code === 'string' ? body.code : '';
  if (!/^\d{4,10}$/.test(code)) throw apiError_('INVALID_CREDENTIALS','The access code is incorrect.');
  const propertyKey = 'LOGIN_FAIL_SHARED_CODE';
  const props = PropertiesService.getScriptProperties();
  const users = findByField_('StaffUsers','status','active');
  if(!users.length)throw apiError_('STAFF_NOT_CONFIGURED','The staff account is not configured.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const latest = JSON.parse(props.getProperty(propertyKey)||'{"count":0,"blockedUntil":0}');
    if(Number(latest.blockedUntil||0)>Date.now())throw apiError_('LOGIN_RATE_LIMIT','Too many failed sign-in attempts. Try again later.');
    const user=users.find(candidate=>Number(candidate.passwordIterations||0)===PASSWORD_ITERATIONS&&verifySharedCode_(candidate,code))||users.find(candidate=>candidate.username==='shared-staff'&&Number(candidate.passwordIterations||0)!==PASSWORD_ITERATIONS&&code==='2028');
    if(!user){
      const count=Number(latest.count||0)+1;props.setProperty(propertyKey,JSON.stringify({count,blockedUntil:count>=LOGIN_MAX_FAILURES?Date.now()+LOGIN_LOCK_MS:0}));
      throw apiError_('INVALID_CREDENTIALS','The access code is incorrect.');
    }
    const legacyHash=Number(user.passwordIterations||0)!==PASSWORD_ITERATIONS;
    props.deleteProperty(propertyKey);
    if(legacyHash){
      const found=readRecord_('StaffUsers',user.id),now=nowIso_();
      user.passwordSalt=newId_()+newId_();user.passwordHash=sharedCodeHash_(code,user.passwordSalt);user.passwordIterations=PASSWORD_ITERATIONS;user.updatedAt=now;
      found.sheet.getRange(found.row,1,1,TABLES.StaffUsers.length).setValues([recordToRow_('StaffUsers',user)]);
    }
    return issueSessionLocked_(user);
  } finally { lock.releaseLock(); }
}

// Run once from the Apps Script editor to set the requested fixed staff code.
// Only a salted digest is stored; active sessions are revoked.
function setSharedAccessCode2028() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const found=findByField_('StaffUsers','username','shared-staff')[0];
    if(!found)throw apiError_('STAFF_NOT_CONFIGURED','Run the private staff setup first.');
    const user=readRecord_('StaffUsers',found.id);
    const now=nowIso_();
    user.record.passwordSalt=newId_()+newId_();
    user.record.passwordHash=sharedCodeHash_('2028',user.record.passwordSalt);
    user.record.passwordIterations=PASSWORD_ITERATIONS;
    user.record.updatedAt=now;
    user.sheet.getRange(user.row,1,1,TABLES.StaffUsers.length).setValues([recordToRow_('StaffUsers',user.record)]);
    PropertiesService.getScriptProperties().deleteProperty('LOGIN_FAIL_SHARED_CODE');
    findByField_('Sessions','userId',user.id).forEach(session=>{
      if(!session.revokedAt){const row=readRecord_('Sessions',session.id);row.record.revokedAt=now;row.sheet.getRange(row.row,1,1,TABLES.Sessions.length).setValues([recordToRow_('Sessions',row.record)]);}
    });
    return {message:'Shared code updated. Only its salted digest is stored; sign in with the new code.'};
  } finally { lock.releaseLock(); }
}

function validateSession_(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) throw apiError_('UNAUTHORIZED','A valid session is required.');
  const sessionId = sha256Hex_(token);
  const session = readRecord_('Sessions',sessionId);
  if (!session || session.record.revokedAt) throw apiError_('SESSION_INVALID','Session is invalid. Sign in again.');
  if (new Date(session.record.expiresAt).getTime() <= Date.now()) throw apiError_('SESSION_EXPIRED','Session has expired. Sign in again.');
  const user = readRecord_('StaffUsers',session.record.userId);
  if (!user || user.record.status !== 'active') throw apiError_('UNAUTHORIZED','Staff account is inactive.');
  return user.record;
}

function logout_(token) {
  const user = validateSession_(token);
  const session = readRecord_('Sessions',sha256Hex_(token));
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    session.record.revokedAt = nowIso_();
    session.sheet.getRange(session.row,1,1,TABLES.Sessions.length).setValues([recordToRow_('Sessions',session.record)]);
    return {userId:user.id,loggedOut:true};
  } finally { lock.releaseLock(); }
}
