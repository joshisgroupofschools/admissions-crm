import {useEffect,useMemo,useRef,useState} from 'react'
import {ADMISSION_STAGES,BOARDS,CLASSES,CONTACT_STAGES,HEARD_SOURCES,LOSS_REASONS,SOURCES,WALK_IN_OUTCOMES,WALK_IN_STAGES,WALKIN_LOST_STAGES,emptyDocumentChecklist,hasCompleteDocuments,formalitiesStage,groupFor,makeInitialData,normalizeBoard,normalizeGroupName,localDateISO,todayISO,isAdmissionStage,studentMatchesBoard,walkInStageFor,walkInLossReason} from './data'
import {getInitial,classLabel} from './helpers'
import {normalizeMobile} from './mobile'
import {mergedStudentStage} from './merge'
import {dataService} from './services/dataService'
import {backendApi} from './services/backendApi'
import {loadBackendState,migrateLocalState} from './services/backendStorage'
import {BackendGate} from './BackendGate'
import {AppShell} from './AppShell'
import {AppOverlays} from './AppOverlays'
import {createId} from './services/idService'
import {toISODate,displayDob} from './date.js'
import {createWhatsAppDraft} from './whatsappTemplates.js'
import {canMoveAdmissionStage} from './admissionWorkflow.js'
import {capacityLocation,normalizeCapacityRow,syncCapacityAdmissions} from './capacityData'
import {Dashboard} from './Dashboard'
import {EnquiryWizard} from './GuidedForms'
import {CapacityScreen} from './Capacity'
import {Enquiries,stageOptions} from './Records'
import {PublicEnquiry} from './PublicEnquiry'
import {RosterPage} from './Roster'
const today=()=>todayISO()
const tomorrowDate=()=>{const date=new Date(`${todayISO()}T12:00:00`);date.setDate(date.getDate()+1);return todayISO(date)}
const userSaveError=error=>{
 if(error?.code==='VERSION_CONFLICT')return 'Another staff member changed this record. Refresh the page, check the latest details, then try again.'
 if(error?.code==='SESSION_EXPIRED'||error?.code==='SESSION_INVALID')return 'Your sign-in has expired. Sign in again, then retry this save.'
 if(error?.migrationIssues?.length){const issue=String(error.migrationIssues[0]);if(issue.includes('academic year')&&issue.includes('not configured'))return 'This academic year is not set up in the CRM yet. Ask the administrator to add it.';if(issue.includes('family link is missing'))return 'A student is missing their family details. Open the student record and check the parent information.';if(issue.includes('Capacity plan is missing'))return 'This class is not set up in Capacity Planning yet. Ask the administrator to check the class setup.';return 'Some record details do not match the school setup, so the change was not saved. Check the details and try again.'}
 return error?.message||'Could not save this change. Please try again.'
}
const emptyEnquiryForm=()=>({parent:'',occupation:'',mobile:'',mobile2:'',reasonForChoosing:'',source:'Call',heard:[],followUp:'',remarks:'',children:[{}]})
function enquiryOptions(structure){
 const rows=Array.isArray(structure)?structure:[]
 if(!rows.length)return{classes:CLASSES,boardsFor:grade=>{const early=['PG','Nursery','LKG','UKG','E.Jr','E.Sr'].includes(grade);return BOARDS.filter(board=>early?board!=='CBSE':board!=='EuroKids')},groupsFor:()=>[]}
 const groups=new Map(rows.filter(row=>row.entityType==='group').map(row=>[row.id,row]))
 const boards=new Map(rows.filter(row=>row.entityType==='board').map(row=>[row.id,row.name]))
 const classes=rows.filter(row=>row.entityType==='class').map(row=>{const parent=groups.get(row.parentId),board=boards.get(parent?.parentId)||'';const match=row.name.match(/^(?:SSC|CBSE) (\d+)$/);return{value:match?`Grade ${match[1]}`:row.name,board,group:parent?.name||''}})
 const options=[...new Set(classes.map(row=>row.value))]
 const boardsFor=grade=>[...new Set([...classes.filter(row=>row.value===grade).map(row=>row.board),'Not Yet Decided'].filter(Boolean))]
 const groupsFor=(grade,board)=>[...new Set(classes.filter(row=>row.value===grade&&row.board===board).map(row=>row.group).filter(Boolean))]
 return{classes:options,boardsFor,groupsFor}
}
function exportLocalBackup(snapshot){
 const raw=localStorage.getItem('joshi-admissions-crm-v1')||JSON.stringify(snapshot)
 if(!raw)throw new Error('Could not create a backup of the browser data, so migration was stopped.')
 const blob=new Blob([raw],{type:'application/json'})
 const url=URL.createObjectURL(blob),link=document.createElement('a'),stamp=new Date().toISOString().replace(/[:.]/g,'-')
 link.href=url;link.download=`admissions-crm-backup-${stamp}.json`;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
export default function App(){
 const publicPortalCode=new URLSearchParams(window.location.search).get('online-enquiry')||''
 const publicGroupCodes=(new URLSearchParams(window.location.search).get('groups')||'').split(',').filter(Boolean)
 const [data,setData]=useState(getInitial),[page,setPage]=useState('Dashboard'),[search,setSearch]=useState(''),[stage,setStageFilter]=useState(''),[source,setSourceFilter]=useState(''),[filters,setFilters]=useState({from:'',to:'',board:'',grade:'',group:''}),[enquiryPreset,setEnquiryPreset]=useState({revision:0}),[notice,setNotice]=useState(''),[edit,setEdit]=useState(null),[walk,setWalk]=useState(null),[draft,setDraft]=useState({}),[form,setForm]=useState(emptyEnquiryForm),[enquiryErrors,setEnquiryErrors]=useState({}),[enquirySaving,setEnquirySaving]=useState(false),[walkDraft,setWalkDraft]=useState({}),[match,setMatch]=useState({}),[stageDraft,setStageDraft]=useState(null)
 const [followModal,setFollowModal]=useState(null),[followDraft,setFollowDraft]=useState({remarks:'',nextFollowUp:''}),[saveStatus,setSaveStatus]=useState('saved'),[whatsAppDraft,setWhatsAppDraft]=useState(null)
 const [mobileNav,setMobileNav]=useState(false),[parentEnquiryLink,setParentEnquiryLink]=useState(''),[portalDisplayName,setPortalDisplayName]=useState(()=>sessionStorage.getItem('admissions-crm-portal-name')||''),[authToken,setAuthToken]=useState(()=>publicPortalCode?'':sessionStorage.getItem('admissions-crm-session')||''),[backendReady,setBackendReady]=useState(false),[authBusy,setAuthBusy]=useState(false),[authError,setAuthError]=useState(null),[migrationProgress,setMigrationProgress]=useState(null)
 const loginBootstrapRef=useRef(null),saveAttemptRef=useRef(0),skipInitialSaveRef=useRef(false),skipNextEffectSaveRef=useRef(false),recordSaveBusyRef=useRef(false),pendingWriteRef=useRef(null),whatsAppSaveRef=useRef(null)
 async function connectBackend(token){
  setAuthBusy(true);setAuthError(null)
  try{
   const initialBootstrap=loginBootstrapRef.current;loginBootstrapRef.current=null
   let loaded=await loadBackendState(token,initialBootstrap)
   if(!loaded.data.settings.backendMigrationComplete){
    exportLocalBackup(dataService.load())
    const local=dataService.load()
    loaded=await migrateLocalState(token,local,loaded.config,setMigrationProgress)
   }
   dataService.activateBackend(token,loaded);setData(loaded.data);skipInitialSaveRef.current=true;setBackendReady(true);setMigrationProgress(null)
  }catch(error){
   dataService.clearBackend();sessionStorage.removeItem('admissions-crm-session');setAuthToken('');setBackendReady(false);setAuthError(error);setMigrationProgress(null)
  }finally{setAuthBusy(false)}
 }
 async function submitSharedCode(code){
  setAuthBusy(true);setAuthError(null)
  try{const session=await backendApi.login(code);loginBootstrapRef.current=session.bootstrap||null;const displayName=({'2028':"Joshi's Group of Schools",'2029':"Joshi's Group of Schools",'2030':"Joshi's Group of Schools",'2025':'Kakatiya School','2026':'Sri Gayatri School'})[String(code)]||'';sessionStorage.setItem('admissions-crm-portal-name',displayName);setPortalDisplayName(displayName);sessionStorage.setItem('admissions-crm-session',session.token);setAuthToken(session.token)}
  catch(error){setAuthError(error);setAuthBusy(false)}
 }
 function signOut(){if(recordSaveBusyRef.current||saveStatus==='saving'){setNotice('Please wait for the current save to finish before signing out.');return}if(saveStatus==='error'){setNotice('Some changes are not saved. Use Retry save before signing out.');return}const token=authToken;dataService.clearBackend();sessionStorage.removeItem('admissions-crm-session');sessionStorage.removeItem('admissions-crm-portal-name');loginBootstrapRef.current=null;setAuthToken('');setPortalDisplayName('');setBackendReady(false);setAuthBusy(false);setAuthError(null);if(token)backendApi.logout(token).catch(()=>{})}
 async function shareParentLink(){const url=new URL(window.location.pathname,window.location.origin),groups=(data.schoolStructure||[]).filter(row=>row.entityType==='group');let schoolCode=data.school?.code||'JOSHI-VIDYANIKETAN';if(groups.length===1&&groups[0].code==='group:kakatiya-school')schoolCode='KAKATIYA-SCHOOL';if(groups.length===1&&groups[0].code==='group:sri-gayatri-school')schoolCode='SRI-GAYATRI-SCHOOL';url.searchParams.set('online-enquiry',schoolCode);if(groups.length)url.searchParams.set('groups',groups.map(row=>row.code).join(','));const link=url.toString();setParentEnquiryLink(link);try{await navigator.clipboard.writeText(link);setNotice('Parent enquiry link copied. It is also shown here so you can copy it manually.')}catch{setNotice('Parent enquiry link is shown here. Select it and copy to share with families.')}}
 async function copyParentLink(){try{await navigator.clipboard.writeText(parentEnquiryLink);setNotice('Parent enquiry link copied.')}catch{setNotice('Select the link above and copy it to share with families.')}}
 useEffect(()=>{if(authToken&&!backendReady)connectBackend(authToken)},[authToken,backendReady]);
 useEffect(()=>{if(!backendReady)return;if(skipInitialSaveRef.current){skipInitialSaveRef.current=false;setSaveStatus('saved');return}if(skipNextEffectSaveRef.current){skipNextEffectSaveRef.current=false;return}let live=true;const attempt=++saveAttemptRef.current;setSaveStatus('saving');dataService.save(data).then(()=>{if(live&&attempt===saveAttemptRef.current)setSaveStatus('saved')}).catch(error=>{if(live&&attempt===saveAttemptRef.current){setSaveStatus('error');setNotice(userSaveError(error))}});return()=>{live=false}},[data,backendReady]);
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),5000);return()=>clearTimeout(t)},[notice]);
 const enquiryDirty=JSON.stringify(form)!==JSON.stringify(emptyEnquiryForm())
 const followCallLost=Boolean(followModal&&WALKIN_LOST_STAGES.includes(followDraft.to))
 useEffect(()=>{const enquiry=()=>{setEnquiryErrors({});setPage('New Enquiry')};document.addEventListener('open-enquiry',enquiry);return()=>document.removeEventListener('open-enquiry',enquiry)},[])
 useEffect(()=>{const unsavedEnquiry=page==='New Enquiry'&&enquiryDirty,unsavedBackend=saveStatus==='saving'||saveStatus==='error';if(!unsavedEnquiry&&!unsavedBackend)return;const warn=e=>{e.preventDefault();e.returnValue=''};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[page,enquiryDirty,saveStatus])
 useEffect(()=>{if(page!=='New Enquiry')return;const previous=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=previous}},[page])
 const changeEnquiryForm=value=>{setForm(value);setEnquiryErrors({})}
 const update=fn=>{if(pendingWriteRef.current&&saveStatus==='error'){setNotice('One change is waiting to be saved. Use Retry save before making another change.');return}setData(prev=>syncCapacityAdmissions(dataService.update(prev,fn)))},family=s=>data.families.find(f=>f.id===s.familyId)||{},students=data.students,enquiryClassConfig=enquiryOptions(data.schoolStructure)
 function createSchoolWhatsAppDraft(options){return createWhatsAppDraft({...options,schoolName:portalDisplayName||data.school?.name||"Joshi's Group of Schools"})}
 function prepareWhatsApp(student,familyOverride={}){const current=data.students.find(record=>record.id===student?.id)||{},record={...current,...student},familyRecord={...family(record),...familyOverride};setWhatsAppDraft(createSchoolWhatsAppDraft({family:familyRecord,students:[record],stage:record.stage||'New Lead',followUp:record.followUp||'',documentChecklist:record.documentChecklist||{received:[],notApplicable:[]}}))}
 function requireWhatsAppBeforeSave(message,save){if(!message.phone){setNotice('A valid parent mobile number is required before this record can be saved.');return Promise.resolve(false)}if(whatsAppSaveRef.current){setNotice('Finish the open WhatsApp message first.');return Promise.resolve(false)}return new Promise(resolve=>{whatsAppSaveRef.current={save,resolve,opened:false};setWhatsAppDraft({...message,requiresSendConfirmation:true,whatsappOpened:false})})}
 function markWhatsAppOpened(){if(!whatsAppSaveRef.current)return;whatsAppSaveRef.current.opened=true;setWhatsAppDraft(current=>current?{...current,whatsappOpened:true}:current)}
 async function confirmWhatsAppSent(){const pending=whatsAppSaveRef.current;if(!pending||!pending.opened)return;whatsAppSaveRef.current=null;setWhatsAppDraft(null);try{pending.resolve(await pending.save())}catch(error){setNotice(error.message||'The record could not be saved.');pending.resolve(false)}}
 function cancelWhatsApp(){const pending=whatsAppSaveRef.current;whatsAppSaveRef.current=null;setWhatsAppDraft(null);pending?.resolve(false)}
 async function persistRecordMutation(mutate,operationKey,onOptimistic){if(recordSaveBusyRef.current)return false;const pending=pendingWriteRef.current;if(pending&&pending.key!==operationKey){setNotice('A previous save needs to finish first. Use Retry save, then continue.');return false}recordSaveBusyRef.current=true;setSaveStatus('saving');try{const next=pending?.nextData||syncCapacityAdmissions(dataService.update(data,mutate));pendingWriteRef.current={key:operationKey,nextData:next};skipNextEffectSaveRef.current=true;setData(next);onOptimistic?.();await dataService.save(next);pendingWriteRef.current=null;setSaveStatus('saved');return true}catch(error){setSaveStatus('error');setNotice(userSaveError(error));return false}finally{recordSaveBusyRef.current=false}}
 async function retrySave(){if(recordSaveBusyRef.current)return;recordSaveBusyRef.current=true;setSaveStatus('saving');try{await dataService.save(pendingWriteRef.current?.nextData||data);pendingWriteRef.current=null;setSaveStatus('saved');setNotice('All changes are saved.')}catch(error){setSaveStatus('error');setNotice(userSaveError(error))}finally{recordSaveBusyRef.current=false}}
 function closeForms(){if(enquiryDirty&&!window.confirm('Discard this enquiry? Your unsaved details will be lost.'))return;setPage('Dashboard');setEnquiryErrors({});setForm(emptyEnquiryForm())}
 const dashboardFiltered=useMemo(()=>students.filter(s=>{return(!filters.from||s.created>=filters.from)&&(!filters.to||s.created<=filters.to)&&studentMatchesBoard(s,filters.board)&&(!filters.grade||s.grade===filters.grade)&&(!filters.group||s.groups?.some(g=>normalizeGroupName(g)===normalizeGroupName(filters.group)))}),[students,filters])
 const openEnquiries=(preset={})=>{setEnquiryPreset(current=>({from:filters.from,to:filters.to,board:filters.board,grade:filters.grade,group:filters.group,...preset,revision:current.revision+1}));setPage('Enquiries & Follow-ups')}
 const openFollowups=section=>{setEnquiryPreset(current=>({from:filters.from,to:filters.to,board:filters.board,grade:filters.grade,group:filters.group,revision:current.revision+1,title:`${section} follow-ups`,followUpRange:section}));setPage('Enquiries & Follow-ups')}
 const openRecords=()=>{setEnquiryPreset(current=>({revision:current.revision+1,title:'All enquiries and follow-ups'}));setPage('Enquiries & Follow-ups')}
 async function submitEnquiry(e){
  e?.preventDefault?.()
  const children=form.children||[],parent=String(form.parent||'').trim(),mob=normalizeMobile(form.mobile),mobile2=normalizeMobile(form.mobile2),created=todayISO(),followUp=String(form.followUp||''),remarks=String(form.remarks||'').trim()
  const invalid=(message,fields)=>{setEnquiryErrors(fields);setNotice(message);return false}
  if(!parent&&!children.some(child=>child.name?.trim()))return invalid('Enter a parent name or at least one student name.',{parent:'Enter a parent or student name.'})
  if(!/^\d{10}$/.test(mob)||mobile2&&!/^\d{10}$/.test(mobile2))return invalid('Enter a valid 10-digit mobile number. The alternative number is optional.',{...( /^\d{10}$/.test(mob)?{}:{mobile:'Enter a valid 10-digit mobile number.'}),...(mobile2&&!/^\d{10}$/.test(mobile2)?{mobile2:'Enter a valid 10-digit mobile number.'}:{})})
  if(mobile2===mob)return invalid('Alternative mobile number must differ from the primary number.',{mobile2:'Use a number different from the primary number.'})
  if(!remarks||!followUp)return invalid('A first follow-up remark and date are required.',{...(!remarks?{remarks:'A first remark is required.'}:{}),...(!followUp?{followUp:'Choose the first follow-up date.'}:{})})
  if(followUp<created)return invalid('Choose today or a future date for the first follow-up.',{followUp:'Choose today or a future date.'})
  if(children.some(child=>!child.grade))return invalid('Choose a class for every child.',Object.fromEntries(children.map((child,index)=>!child.grade?[`children.${index}.grade`]:'').filter(Boolean).map(key=>[key,'Choose a class.'])))
  if(children.some(child=>child.board&&child.board!=='Not Yet Decided'&&!groupFor(child.board,child.grade,child.group).length))return invalid('Choose a school group that matches each child’s class.',Object.fromEntries(children.map((child,index)=>child.board&&child.board!=='Not Yet Decided'&&!groupFor(child.board,child.grade,child.group).length?[`children.${index}.${child.board==='Other Schools'?'group':'board'}`]:'').filter(Boolean).map(key=>[key,`Choose a ${key.endsWith('.group')?'school group':'board'} that matches this class.`])))
  if(children.some(child=>child.dateOfBirthInput&&!toISODate(child.dateOfBirthInput)))return invalid('Enter each date of birth as DD/MM/YYYY.',Object.fromEntries(children.map((child,index)=>child.dateOfBirthInput&&!toISODate(child.dateOfBirthInput)?[`children.${index}.dateOfBirth`]:[]).flat().map(key=>[key,'Enter a valid date in DD/MM/YYYY format.'])))
  if(children.some(child=>child.dateOfBirth&&child.dateOfBirth>created))return invalid('Date of birth cannot be in the future.',Object.fromEntries(children.map((child,index)=>child.dateOfBirth>created?[`children.${index}.dateOfBirth`]:'').filter(Boolean).map(key=>[key,'Date of birth cannot be in the future.'])))
  if(children.some(child=>child.gender&&!['Male','Female'].includes(child.gender)))return invalid('Choose Male or Female for gender.',Object.fromEntries(children.map((child,index)=>child.gender&&!['Male','Female'].includes(child.gender)?[`children.${index}.gender`]:'').filter(Boolean).map(key=>[key,'Choose Male or Female.'])))
  const existingFamily=data.families.find(record=>[record.mobile,record.mobile2,...(record.alternateMobiles||[])].map(normalizeMobile).includes(mob))
  const familyId=existingFamily?.id||createId('FAM')
  const namedChildren=children.map((child,index)=>({...child,name:child.name?.trim()||`${parent} (Child ${index+1})`,board:child.board||'Not Yet Decided'}))
  const duplicate=namedChildren.find(child=>data.students.some(student=>student.familyId===familyId&&student.grade===child.grade&&normalizeBoard(student.board)===normalizeBoard(child.board)&&String(student.name||'').trim().toLowerCase()===child.name.toLowerCase()))
  if(duplicate)return invalid(`${duplicate.name} is already recorded in ${duplicate.grade} for this family. Open the existing record instead.`,{[`children.${namedChildren.indexOf(duplicate)}.name`]:'This student is already recorded for this family.'})
  const directWalkin=form.source==='Direct Walk-in',walkInId=directWalkin?createId('WI'):''
  const studentRecords=namedChildren.map(child=>({id:createId('ENQ'),familyId,name:child.name,grade:child.grade,board:normalizeBoard(child.board),groups:groupFor(child.board,child.grade,child.group),source:form.source||'Call',heard:form.heard||[],created,followUp,stage:'New Lead',remarks,walkInId,walkInIds:walkInId?[walkInId]:[],walkInOutcome:directWalkin?'Pending':'',lossReason:'',history:[{date:created,text:`Enquiry created${directWalkin?' from direct walk-in':''}; first follow-up ${followUp}; ${remarks}`}],dateOfBirth:child.dateOfBirth||'',gender:child.gender||'',aadhaarAvailable:child.aadhaarAvailable??'',aadhaarNumber:child.aadhaarNumber||'',penAvailable:child.penAvailable??'',penNumber:child.penNumber||'',previousSchool:child.previousSchool||'',previousGrade:child.previousGrade||''}))
  const walkin=directWalkin?{id:walkInId,familyId,fatherName:parent,occupation:form.occupation||'',reasonForChoosing:form.reasonForChoosing||'',parentMobile:mob,secondaryMobile:mobile2,children:namedChildren.map(child=>({...child})),source:form.source||'Direct Walk-in',heard:form.heard||[],submitted:created,status:'created',studentIds:studentRecords.map(student=>student.id),remarks,followUp,outcome:'Pending'}:null
  const mutation=d=>{
   let familyRecord=d.families.find(record=>record.id===familyId)
   if(!familyRecord){familyRecord={id:familyId,parent:parent||namedChildren[0]?.name,fatherName:parent,occupation:form.occupation||'',reasonForChoosing:form.reasonForChoosing||'',mobile:mob,mobile2,heard:form.heard||[]};d.families.push(familyRecord)}
   else{familyRecord.parent=familyRecord.parent||parent;familyRecord.fatherName=familyRecord.fatherName||parent;familyRecord.occupation=familyRecord.occupation||form.occupation||'';familyRecord.reasonForChoosing=familyRecord.reasonForChoosing||form.reasonForChoosing||'';familyRecord.mobile2=familyRecord.mobile2||mobile2;familyRecord.heard=[...new Set([...(familyRecord.heard||[]),...(form.heard||[])])]}
   d.students.push(...studentRecords)
   d.followUps||=[];studentRecords.forEach(student=>d.followUps.push({id:createId('FUP'),studentId:student.id,familyId,date:created,completedAt:new Date().toISOString(),remarks,previousRemarks:'',nextFollowUp:followUp}))
   if(walkin){d.walkIns.unshift(walkin);d.walkInMappings||=[];studentRecords.forEach(student=>d.walkInMappings.push({id:createId('WIM'),walkInId,studentId:student.id,familyId,createdAt:new Date().toISOString()}))}
  }
  const whatsapp=createSchoolWhatsAppDraft({family:{parent:parent||'Parent',mobile:mob,mobile2},students:studentRecords,stage:directWalkin?'Walk-in Pending':'New Lead',followUp})
  const saved=await requireWhatsAppBeforeSave(whatsapp,async()=>{setEnquirySaving(true);try{return await persistRecordMutation(mutation,`enquiry:${JSON.stringify(form)}`)}finally{setEnquirySaving(false)}})
  if(!saved)return false
  setPage('Dashboard');setEnquiryErrors({});setForm(emptyEnquiryForm())
  setNotice(directWalkin?'Walk-in saved and added to enquiries.':'New enquiry saved with its first follow-up.')
  return true
 }
 async function saveEdit(e){
  e.preventDefault()
  const nextGroups=groupFor(draft.board,draft.grade,draft.groups?.[0])
  if(draft.board==='Other Schools'&&!enquiryClassConfig.groupsFor(draft.grade,draft.board).includes(nextGroups[0]))return setNotice('Choose Kakatiya School or Sri Gayatri School for this class.')
  if(draft.dateOfBirthInput&&!toISODate(draft.dateOfBirthInput))return setNotice('Enter a valid date of birth as DD/MM/YYYY.')
  if(draft.dateOfBirth&&draft.dateOfBirth>todayISO())return setNotice('Date of birth cannot be in the future.')
  if(draft.gender&&!['Male','Female'].includes(draft.gender))return setNotice('Choose Male or Female for gender.')
  const mobile=normalizeMobile(draft.mobile)
  const alternativeMobile=normalizeMobile(draft.alternativeMobile)
  if(!/^\d{10}$/.test(mobile))return setNotice('Enter a valid 10-digit mobile number.')
  if(alternativeMobile&&!/^\d{10}$/.test(alternativeMobile))return setNotice('Enter a valid 10-digit alternative mobile number.')
  if(alternativeMobile===mobile)return setNotice('Alternative mobile number must differ from the primary number.')
  if(data.families.some(f=>f.id!==edit.familyId&&[f.mobile,f.mobile2,...(f.alternateMobiles||[])].some(value=>{const number=normalizeMobile(value);return number===mobile||Boolean(alternativeMobile&&number===alternativeMobile)})))return setNotice('That mobile number already belongs to another family.')
  if(normalizeBoard(draft.board)!=='Not Yet Decided'&&!nextGroups.length)return setNotice('Choose a class and board combination that belongs to a school group.')
  if(isAdmissionStage(edit.stage)&&(!nextGroups.length||!capacityLocation(draft.board,draft.grade,data,nextGroups[0])))return setNotice('Choose a valid board, school group and class before saving this admission.')
  const mutation=d=>{
   const s=d.students.find(x=>x.id===edit.id)
   if((s.remarks||'')!==(draft.remarks||'')){s.remarkHistory=[...(s.remarkHistory||[]),{date:today(),previous:s.remarks||'',value:draft.remarks||''}];s.history=[...(s.history||[]),{date:today(),text:'Record remark updated; previous text retained in remark history.'}]}
   Object.assign(s,{name:draft.name,grade:draft.grade,board:normalizeBoard(draft.board),groups:nextGroups,source:draft.source,remarks:draft.remarks,followUp:draft.followUp,dateOfBirth:draft.dateOfBirth||'',documentChecklist:draft.documentChecklist||s.documentChecklist||{received:[],notApplicable:[]},gender:draft.gender||'',aadhaarAvailable:draft.aadhaarAvailable??'',aadhaarNumber:draft.aadhaarNumber||'',penAvailable:draft.penAvailable??'',penNumber:draft.penNumber||'',previousSchool:draft.previousSchool||'',previousGrade:draft.previousGrade||'',...(isAdmissionStage(s.stage)?{formalitiesStage:s.stage}: {})})
   const f=d.families.find(x=>x.id===s.familyId);if(f){f.parent=draft.parent;f.fatherName=draft.parent;f.mobile=mobile;f.mobile2=alternativeMobile;f.occupation=draft.fatherOccupation||'';f.reasonForChoosing=draft.reasonForChoosing||'';for(const w of d.walkIns||[])if(w.familyId===f.id){w.fatherName=f.parent;w.occupation=f.occupation;w.reasonForChoosing=f.reasonForChoosing;w.parentMobile=mobile;w.secondaryMobile=f.mobile2;w.children=(w.children||[]).map((child,index)=>w.studentIds?.[index]===s.id?{...child,name:s.name,grade:s.grade,board:s.board}:child)}}
  }
  const messageStudent={...edit,...draft,groups:nextGroups,board:normalizeBoard(draft.board)},message=createSchoolWhatsAppDraft({family:{...family(edit),parent:draft.parent||'Parent',mobile,mobile2:alternativeMobile},students:[messageStudent],stage:edit.stage||'New Lead',followUp:draft.followUp||'',documentChecklist:draft.documentChecklist||edit.documentChecklist||emptyDocumentChecklist()})
  const saved=await requireWhatsAppBeforeSave(message,()=>persistRecordMutation(mutation,`edit:${edit.id}:${JSON.stringify(draft)}`))
  if(!saved)return
  setEdit(null);setNotice('Record changes saved and connected totals updated.')
 } function openEdit(s){setEdit(s);setDraft({...s,dateOfBirthInput:displayDob(s.dateOfBirth),documentChecklist:s.documentChecklist||{received:[],notApplicable:[]},source:s.source==='Other'?'Reference':s.source,parent:family(s).parent,mobile:family(s).mobile,alternativeMobile:family(s).mobile2,fatherOccupation:family(s).occupation,reasonForChoosing:family(s).reasonForChoosing,formalitiesStage:formalitiesStage(s)})}
 function setStage(s,to){
  if(to===s.stage)return
  if(to==='Lost'||CONTACT_STAGES.includes(to)||WALK_IN_STAGES.includes(to)||isAdmissionStage(to)){
   const reasons={'Walk-in Negative - Not Interested':'Not Interested','Walk-in Negative - Fees Concern':'Fees Concern','Walk-in Negative - Long Distance Concern':'Distance Concern','Walk-in Negative - Other Reason':'Others'}
   setStageDraft({student:s,to,followUp:s.followUp||'',remarks:'',documentChecklist:s.documentChecklist||emptyDocumentChecklist(),lossReason:reasons[to]||'',lossReasonDetail:to==='Walk-in Negative - Other Reason'?'Other reason':''})
   return
  }
  setNotice('Choose a stage from the list.')
 }
 async function commitStageChange(change,onOptimistic){
  const {student:s,to}=change,reason=change.lossReason,detail=String(change.lossReasonDetail||'').trim(),remarks=String(change.remarks||'').trim()
  const finalChecklist=change.documentChecklist||s.documentChecklist||emptyDocumentChecklist()
  const checklistComplete=hasCompleteDocuments(finalChecklist)
  const actualStage=(to==='Documents Pending'&&checklistComplete)||(to==='All Done'&&checklistComplete&&s.stage==='ERP & Fees Assigned')?'All Done':to
  const complete=actualStage==='All Done'
  const outcomes={'Walk-in Positive':'Positive','Walk-in Pending':'Pending','Walk-in Negative':'Negative','Walk-in Fees Concern':'Fees Concern','Walk-in Other Issue':'Other Issue','Walk-in Negative - Not Interested':'Negative - Not Interested','Walk-in Negative - Fees Concern':'Negative - Fees Concern','Walk-in Negative - Long Distance Concern':'Negative - Long Distance Concern','Walk-in Negative - Other Reason':'Negative - Other Reason'}
  const outcome=outcomes[to]||''
  const lost=to==='Lost'||to==='Walk-in Negative - Not Interested'
  if(lost&&!LOSS_REASONS.includes(reason))return setNotice('Choose a loss reason from the list.')
  if(to==='All Done'&&!hasCompleteDocuments(finalChecklist))return setNotice('Complete the document checklist before marking this admission All Done.')
  if(lost&&reason==='Others'&&!detail)return setNotice('Explain the other loss reason.')
  if(!remarks)return setNotice('A remark is required for this stage.')
  if(!lost&&!complete&&(!change.followUp||change.followUp<=today()))return setNotice('Choose a future follow-up date.')
  if(isAdmissionStage(to)){
   const allowed=canMoveAdmissionStage(s.stage,to,checklistComplete)
   if(!allowed)return setNotice('Move through admission stages in order, starting with Form Taken after a positive visit.')
   if(!capacityLocation(s.board,s.grade,data,s.groups?.[0]))return setNotice('Choose a valid board, school group and class before recording admission.')
  }
  if(lost&&isAdmissionStage(s.stage))return setNotice('A student with an admission form taken cannot be changed to lost.')
  if(CONTACT_STAGES.includes(to)&&isAdmissionStage(s.stage))return setNotice('An admission already in progress cannot return to contact status.')
  const resolvedStage=lost?'Lost':actualStage
  const mutation=d=>{
   const r=d.students.find(x=>x.id===s.id),previousRemarks=r.remarks||''
   r.stage=resolvedStage;r.formalitiesStage=isAdmissionStage(resolvedStage)?resolvedStage:''
   r.lossReason=lost?reason:'';r.lossReasonDetail=lost?detail:''
   if(outcome)r.walkInOutcome=outcome
   r.remarks=remarks;r.followUp=lost||complete?'':change.followUp
   if(to==='Documents Pending'||to==='All Done')r.documentChecklist=change.documentChecklist||r.documentChecklist||emptyDocumentChecklist()
   r.history=[...(r.history||[]),{date:today(),createdAt:new Date().toISOString(),text:`${outcome?`Walk-in: ${outcome}; `:''}${lost?`Marked Lost - ${reason}${detail?`: ${detail}`:''}`:`${to}${change.followUp?` - next follow-up ${change.followUp}`:''}`}; ${remarks}`}]
   if(!lost){d.followUps||=[];d.followUps.push({id:createId('FUP'),studentId:r.id,familyId:r.familyId,date:today(),completedAt:new Date().toISOString(),remarks,previousRemarks,nextFollowUp:r.followUp||''})}
   if(to==='Admission Form Taken'){d.admissions||=[];if(!d.admissions.some(a=>a.studentId===r.id&&String(a.academicYear||'').replace(/[\u2013\u2014\u2212]/g,'-').replace(/\s/g,'')===String(d.settings.year||'').replace(/[\u2013\u2014\u2212]/g,'-').replace(/\s/g,'')))d.admissions.push({id:createId('ADM'),studentId:r.id,familyId:r.familyId,academicYear:d.settings.year,confirmedAt:new Date().toISOString()})}
   if(outcome){
    const familyRecord=d.families.find(x=>x.id===r.familyId)||{}
    let wi=r.walkInId&&d.walkIns.find(x=>x.id===r.walkInId)
    if(!wi){const id=createId('WI');wi={id,familyId:r.familyId,parentMobile:familyRecord.mobile||'',secondaryMobile:familyRecord.mobile2||'',children:[{name:r.name,grade:r.grade,board:r.board}],heard:r.heard||familyRecord.heard||[],referrer:'',submitted:today(),status:'created',studentIds:[r.id]};d.walkIns.unshift(wi);r.walkInId=id;r.walkInIds=[...new Set([...(r.walkInIds||[]),id])];d.walkInMappings||=[];d.walkInMappings.push({id:createId('WIM'),walkInId:id,studentId:r.id,familyId:r.familyId,createdAt:new Date().toISOString()})}
    Object.assign(wi,{outcome,remarks,followUp:r.followUp,status:'created'})
   }
  }
  const messageStudent={...s,stage:resolvedStage,followUp:lost||complete?'':change.followUp,documentChecklist:finalChecklist},familyRecord=data.families.find(record=>record.id===s.familyId)||{}
  const message=createSchoolWhatsAppDraft({family:familyRecord,students:[messageStudent],stage:resolvedStage,followUp:lost||complete?'':change.followUp,documentChecklist:finalChecklist})
  const saved=await requireWhatsAppBeforeSave(message,()=>persistRecordMutation(mutation,`stage:${s.id}:${to}:${remarks}:${change.followUp||''}:${reason||''}:${detail}`,onOptimistic))
  if(!saved)return
  setStageDraft(null);setFollowModal(null);setNotice(`${s.name}: ${lost?'Lost Admission':resolvedStage} saved.`);return true
 }
 async function saveStageChange(e){e.preventDefault();if(stageDraft)await commitStageChange(stageDraft)}
 function follow(s){setFollowModal(s);setFollowDraft({to:s.stage,remarks:'',nextFollowUp:'',lossReason:s.lossReason||'',lossReasonDetail:s.lossReasonDetail||'',documentChecklist:s.documentChecklist||emptyDocumentChecklist()})}
 async function saveFollow(e){e.preventDefault();const remarks=followDraft.remarks.trim(),nextFollowUp=followDraft.nextFollowUp,to=followDraft.to||followModal.stage
  if(!remarks)return setNotice('A remark is required.')
  if(to!==followModal.stage){const previous=followModal,saved=await commitStageChange({student:followModal,to,followUp:nextFollowUp,remarks,lossReason:followDraft.lossReason,lossReasonDetail:followDraft.lossReasonDetail,documentChecklist:followDraft.documentChecklist},()=>setFollowModal(null));if(!saved)setFollowModal(previous);return}
  if(!nextFollowUp||nextFollowUp<=today())return setNotice('Choose a date after today.')
  const previous=followModal,completedAt=new Date().toISOString(),mutation=d=>{const r=d.students.find(x=>x.id===previous.id);if(!r)return;const entry={id:createId('FUP'),date:today(),completedAt,remarks,previousRemarks:r.remarks||'',nextFollowUp};r.remarks=remarks;r.followUp=nextFollowUp;if(to==='Documents Pending')r.documentChecklist=followDraft.documentChecklist||r.documentChecklist||emptyDocumentChecklist();r.history=[...(r.history||[]),{date:today(),createdAt:completedAt,text:`Call recorded; next follow-up ${nextFollowUp}; ${remarks}`}];d.followUps||=[];d.followUps.push({...entry,studentId:r.id,familyId:r.familyId})},message=createSchoolWhatsAppDraft({family:family(previous),students:[{...previous,remarks,followUp:nextFollowUp,documentChecklist:followDraft.documentChecklist||previous.documentChecklist}],stage:previous.stage,followUp:nextFollowUp,documentChecklist:followDraft.documentChecklist||previous.documentChecklist}),saved=await requireWhatsAppBeforeSave(message,()=>persistRecordMutation(mutation,`follow:${previous.id}:${remarks}:${nextFollowUp}`,()=>setFollowModal(null)));if(!saved){setFollowModal(previous);return}setNotice('Call recorded and saved.')}
 async function mergeLeads(ids){
  if(ids.length!==2)return false
  const [first,second]=ids.map(id=>data.students.find(student=>student.id===id))
  if(!first||!second)return false
  if(normalizeBoard(first.board)!==normalizeBoard(second.board)||first.grade!==second.grade){setNotice('Merge only leads for the same student class and board.');return false}
  if(!window.confirm(`Merge the two records for ${first.name}, ${classLabel(first.grade)} (${first.board})? The first record remains and their history is combined.`))return false
  const saved=await persistRecordMutation(d=>{
   const primary=d.students.find(student=>student.id===first.id),duplicate=d.students.find(student=>student.id===second.id)
   if(!primary||!duplicate)throw new Error('A selected enquiry changed. Refresh the list and try again.')
   const primaryFamilyId=primary.familyId,duplicateFamilyId=duplicate.familyId
   const admittedBoth=isAdmissionStage(primary.stage)&&isAdmissionStage(duplicate.stage)
   const mergedStage=mergedStudentStage(primary.stage,duplicate.stage)
   primary.stage=mergedStage;primary.formalitiesStage=isAdmissionStage(mergedStage)?mergedStage:''
   primary.lossReason=mergedStage==='Lost'?(primary.lossReason||duplicate.lossReason||''):''
   primary.lossReasonDetail=mergedStage==='Lost'?(primary.lossReasonDetail||duplicate.lossReasonDetail||''):''
   primary.history=[...(primary.history||[]),...(duplicate.history||[]),{date:today(),text:`Merged duplicate lead for ${duplicate.name} (${classLabel(duplicate.grade)})`}]
   primary.mergedLeadIds=[...new Set([...(primary.mergedLeadIds||[]),duplicate.id,...(duplicate.mergedLeadIds||[])])]
   primary.walkInIds=[...new Set([...(primary.walkInIds||[]),primary.walkInId,duplicate.walkInId,...(duplicate.walkInIds||[])].filter(Boolean))]
   primary.walkInId=primary.walkInId||duplicate.walkInId
   const outcomes=[...new Set([primary.walkInOutcome,duplicate.walkInOutcome].filter(Boolean))]
   primary.walkInOutcome=outcomes.length>1?'Pending':outcomes[0]||''
   primary.followUp=[primary.followUp,duplicate.followUp].filter(Boolean).sort()[0]||''
   primary.source=primary.source||duplicate.source
   primary.remarkHistory=[...(primary.remarkHistory||[]),...(duplicate.remarkHistory||[])]
   const firstFamily=d.families.find(family=>family.id===primaryFamilyId),secondFamily=d.families.find(family=>family.id===duplicateFamilyId)
   if(firstFamily&&secondFamily&&firstFamily.id!==secondFamily.id){
    const phones=[...new Set([firstFamily.mobile,firstFamily.mobile2,secondFamily.mobile,secondFamily.mobile2,...(firstFamily.alternateMobiles||[]),...(secondFamily.alternateMobiles||[])].map(value=>String(value||'').replace(/\D/g,'')).filter(Boolean))]
    firstFamily.mobile=phones[0]||'';firstFamily.mobile2=phones[1]||'';firstFamily.alternateMobiles=phones.slice(2)
    if(firstFamily.parent&&secondFamily.parent&&firstFamily.parent!==secondFamily.parent)firstFamily.alternateParents=[...new Set([...(firstFamily.alternateParents||[]),secondFamily.parent].filter(Boolean))]
    firstFamily.parent=firstFamily.parent||secondFamily.parent||'';firstFamily.fatherName=firstFamily.fatherName||firstFamily.parent||secondFamily.fatherName||secondFamily.parent||''
    firstFamily.occupation=firstFamily.occupation||secondFamily.occupation||'';firstFamily.reasonForChoosing=firstFamily.reasonForChoosing||secondFamily.reasonForChoosing||''
    firstFamily.heard=[...new Set([...(firstFamily.heard||[]),...(secondFamily.heard||[])])]
   }
   primary.heard=[...new Set([...(primary.heard||[]),...(duplicate.heard||[]),...(firstFamily?.heard||[]),...(secondFamily?.heard||[])])]
   for(const visit of d.walkIns||[]){
    visit.studentIds=[...new Set((visit.studentIds||[]).map(id=>id===duplicate.id?primary.id:id))]
    if(visit.familyId===duplicateFamilyId)visit.familyId=primaryFamilyId
    if(visit.studentIds.includes(primary.id)&&firstFamily){visit.parentMobile=firstFamily.mobile||visit.parentMobile;visit.secondaryMobile=firstFamily.mobile2||visit.secondaryMobile}
   }
   for(const mapping of d.walkInMappings||[]){if(mapping.studentId===duplicate.id)mapping.studentId=primary.id;if(mapping.familyId===duplicateFamilyId)mapping.familyId=primaryFamilyId}
   d.walkInMappings=(d.walkInMappings||[]).filter((mapping,index,all)=>all.findIndex(row=>row.walkInId===mapping.walkInId&&row.studentId===mapping.studentId)===index)
   for(const collection of ['admissions','followUps','retention','retentionHistory','promotionHistory'])for(const record of d[collection]||[]){
    if(record.studentId===duplicate.id)record.studentId=primary.id
    if(record.familyId===duplicateFamilyId)record.familyId=primaryFamilyId
    if(Array.isArray(record.studentIds))record.studentIds=[...new Set(record.studentIds.map(id=>id===duplicate.id?primary.id:id))]
   }
   d.admissions=(d.admissions||[]).filter((admission,index,all)=>all.findIndex(row=>row.studentId===admission.studentId&&row.academicYear===admission.academicYear)===index)
   if(admittedBoth){const location=capacityLocation(duplicate.board,duplicate.grade,d,duplicate.groups?.[0]),row=location&&d.capacityPlan?.[location.group]?.[location.grade];if(row&&row.admissionsGot>0){row.admissionsGot=Math.max(0,Number(row.admissionsGot)-1);d.capacityPlan[location.group][location.grade]=normalizeCapacityRow(row)}}
   d.students=d.students.filter(student=>student.id!==duplicate.id)
   if(secondFamily&&secondFamily.id!==firstFamily?.id&&!d.students.some(student=>student.familyId===secondFamily.id))d.families=d.families.filter(family=>family.id!==secondFamily.id)
  },`merge:${[first.id,second.id].sort().join(':')}`)
  if(!saved)return false
  setNotice('Duplicate enquiries merged. Visits, calls, admissions and student history now follow the kept record.')
  return true
 } function openWalk(w){setWalk(w);setWalkDraft({remarks:w.remarks||'',followUp:w.followUp||'',outcome:w.outcome||'Pending'});setMatch({})}
 async function process(e,mode){
  e.preventDefault();const w=walk;if(!w||w.status!=='unmatched')return setNotice('This walk-in form has already been processed.')
  const walkNotInterested=walkDraft.outcome==='Negative - Not Interested';if(!walkNotInterested&&(!walkDraft.followUp||walkDraft.followUp<=today()))return setNotice('Choose a future follow-up date.');if(!walkDraft.remarks.trim())return setNotice('Add a remark before saving this walk-in follow-up.');
  if(mode==='map'&&w.children.some((_,i)=>!match[i]))return setNotice('Choose a matching student or add a sibling for every child.')
  const selectedMatches=w.children.map((_,index)=>match[index]).filter(value=>value&&value!=='__new__')
  if(mode==='map'&&new Set(selectedMatches).size!==selectedMatches.length)return setNotice('Each child must be linked to a different student record.')
  if(mode==='map'&&w.children.some((c,i)=>{if(match[i]==='__new__')return false;const s=students.find(x=>x.id===match[i]);return !s||s.grade!==c.grade||normalizeBoard(s.board)!==normalizeBoard(c.board)||['Admission Form Taken','Admission Form Returned','ERP & Fees Assigned','Documents Pending','All Done','Lost'].includes(s.stage)}))return setNotice('Choose an active enquiry in the same class and board. Enquiries at any contact stage can be linked.')
  const messageStudents=w.children.map((child,index)=>{const linked=mode==='map'&&match[index]&&match[index]!=='__new__'?students.find(student=>student.id===match[index]):null;return linked?{...linked,grade:child.grade,board:child.board}:{name:child.name,grade:child.grade,board:child.board}})
  const message=createSchoolWhatsAppDraft({family:{parent:w.fatherName||'Parent',mobile:w.parentMobile,mobile2:w.secondaryMobile},students:messageStudents,stage:walkInStageFor(walkDraft.outcome),followUp:walkNotInterested?'':walkDraft.followUp})
  const mutation=d=>{
   const wi=d.walkIns.find(x=>x.id===w.id),ids=[]
   if(mode==='new'){
    const familyId=wi.familyId||createId('FAM');wi.familyId=familyId;if(!d.families.some(f=>f.id===familyId))d.families.push({id:familyId,parent:wi.fatherName||'Walk-in family',fatherName:wi.fatherName||'',occupation:wi.occupation||'',reasonForChoosing:wi.reasonForChoosing||'',mobile:wi.parentMobile,mobile2:wi.secondaryMobile,heard:wi.heard})
    for(const c of wi.children){const id=createId('ENQ'),stage=walkInStageFor(walkDraft.outcome);d.students.push({id,familyId,name:c.name,grade:c.grade,board:normalizeBoard(c.board),groups:groupFor(c.board,c.grade,c.group),source:'Direct Walk-in',heard:wi.heard||[],created:wi.submitted,followUp:walkNotInterested?'':walkDraft.followUp,stage,remarks:walkDraft.remarks,walkInId:wi.id,walkInIds:[wi.id],walkInOutcome:walkDraft.outcome,lossReason:walkInLossReason(walkDraft.outcome),history:[{date:wi.submitted,text:'Created from submitted walk-in'},{date:today(),text:`Walk-in: ${walkDraft.outcome}; ${walkDraft.remarks}${walkNotInterested?'':`; next follow-up ${walkDraft.followUp}`}`}],dateOfBirth:c.dateOfBirth||'',gender:c.gender||'',previousSchool:c.previousSchool||''});d.followUps||=[];d.followUps.push({id:createId('FUP'),studentId:id,familyId,walkInId:wi.id,date:today(),completedAt:new Date().toISOString(),remarks:walkDraft.remarks,previousRemarks:'',nextFollowUp:walkNotInterested?'':walkDraft.followUp});ids.push(id)}
   }else{
    let siblingFamilyId=wi.familyId
    for(let i=0;i<wi.children.length;i++){
     const c=wi.children[i];let s
     if(match[i]==='__new__'){
      if(!siblingFamilyId){siblingFamilyId=createId('FAM');wi.familyId=siblingFamilyId}
      if(!d.families.some(f=>f.id===siblingFamilyId))d.families.push({id:siblingFamilyId,parent:wi.fatherName||'Walk-in family',fatherName:wi.fatherName||'',occupation:wi.occupation||'',reasonForChoosing:wi.reasonForChoosing||'',mobile:wi.parentMobile,mobile2:wi.secondaryMobile,heard:wi.heard||[]})
      const stage=walkInStageFor(walkDraft.outcome);s={id:createId('ENQ'),familyId:siblingFamilyId,name:c.name,grade:c.grade,board:normalizeBoard(c.board),groups:groupFor(c.board,c.grade,c.group),source:'Direct Walk-in',heard:wi.heard||[],created:today(),followUp:walkNotInterested?'':walkDraft.followUp,stage,remarks:walkDraft.remarks,walkInId:wi.id,walkInIds:[wi.id],walkInOutcome:walkDraft.outcome,lossReason:walkInLossReason(walkDraft.outcome),history:[{date:today(),text:`Added from walk-in sibling; ${walkDraft.outcome}: ${walkDraft.remarks}${walkNotInterested?'':`; next follow-up ${walkDraft.followUp}`}`}],dateOfBirth:c.dateOfBirth||'',gender:c.gender||'',previousSchool:c.previousSchool||''};d.students.push(s)
     }else{
      s=d.students.find(x=>x.id===match[i]);if(walkDraft.remarks.trim()&&walkDraft.remarks.trim()!==(s.remarks||''))s.remarkHistory=[...(s.remarkHistory||[]),{date:today(),previous:s.remarks||'',value:walkDraft.remarks.trim(),source:'Walk-in mapping'}];const nextWalkInIds=[...new Set([...(s.walkInIds||[]),s.walkInId,wi.id].filter(Boolean))];Object.assign(s,{stage:walkInStageFor(walkDraft.outcome),lossReason:walkInLossReason(walkDraft.outcome),walkInId:s.walkInId||wi.id,walkInIds:nextWalkInIds,walkInOutcome:walkDraft.outcome,remarks:walkDraft.remarks.trim()||s.remarks,followUp:walkNotInterested?'':walkDraft.followUp,dateOfBirth:c.dateOfBirth||s.dateOfBirth||'',gender:c.gender||s.gender||''});s.history=[...(s.history||[]),{date:today(),text:`Walk-in ${wi.id}: ${walkDraft.outcome}; ${walkDraft.remarks}${walkNotInterested?'':`; next follow-up ${walkDraft.followUp}`}`}]
     }
     d.followUps||=[];d.followUps.push({id:createId('FUP'),studentId:s.id,familyId:s.familyId,walkInId:wi.id,date:today(),completedAt:new Date().toISOString(),remarks:walkDraft.remarks.trim(),previousRemarks:s.remarkHistory?.at(-1)?.previous||'',nextFollowUp:walkNotInterested?'':walkDraft.followUp})
     ids.push(s.id)
    }
   }
   wi.studentIds=ids;d.walkInMappings=d.walkInMappings||[];d.walkInMappings=d.walkInMappings.filter(m=>m.walkInId!==wi.id);ids.forEach(studentId=>d.walkInMappings.push({id:createId('WIM'),walkInId:wi.id,studentId,familyId:d.students.find(x=>x.id===studentId)?.familyId||'',createdAt:new Date().toISOString()}));wi.familyId=d.students.find(x=>x.id===ids[0])?.familyId||wi.familyId||'';for(const familyRecord of d.families.filter(f=>ids.some(id=>d.students.find(s=>s.id===id)?.familyId===f.id))){familyRecord.parent=wi.fatherName||familyRecord.parent;familyRecord.fatherName=wi.fatherName||familyRecord.fatherName||'';familyRecord.occupation=wi.occupation||familyRecord.occupation||'';familyRecord.reasonForChoosing=wi.reasonForChoosing||familyRecord.reasonForChoosing||'';familyRecord.mobile=wi.parentMobile||familyRecord.mobile;familyRecord.mobile2=wi.secondaryMobile||familyRecord.mobile2||''}wi.status=mode==='new'?'created':'mapped';Object.assign(wi,walkDraft)
  }
  const saved=await requireWhatsAppBeforeSave(message,()=>persistRecordMutation(mutation,`walkin:${w.id}:${mode}:${walkDraft.outcome}:${walkDraft.remarks}:${walkDraft.followUp||''}:${JSON.stringify(match)}`))
  if(!saved)return
  setWalk(null);setNotice('Visit linked successfully!')
 }
 if(publicPortalCode)return <PublicEnquiry schoolCode={publicPortalCode} groupCodes={publicGroupCodes}/>;
 if(!backendReady)return <BackendGate onLogin={submitSharedCode} busy={authBusy} error={authError} progress={migrationProgress}/>; return <AppShell page={page} setPage={setPage} onOpenRecords={openRecords} year={data.settings.year} years={data.academicYears||[]} onYearChange={value=>update(d=>{d.settings.year=value})} mobileNav={mobileNav} setMobileNav={setMobileNav} saveStatus={saveStatus} onRetrySave={retrySave} onAddEnquiry={()=>document.dispatchEvent(new Event('open-enquiry'))} onShareEnquiry={shareParentLink} parentEnquiryLink={parentEnquiryLink} onCopyParentLink={copyParentLink} onCloseParentLink={()=>setParentEnquiryLink('')} schoolName={portalDisplayName||data.settings.schoolName||data.school?.name} onSignOut={signOut} overlays={<AppOverlays notice={notice} setNotice={setNotice} walk={walk} setWalk={setWalk} walkDraft={walkDraft} setWalkDraft={setWalkDraft} process={process} students={students} match={match} setMatch={setMatch} family={family} edit={edit} draft={draft} setDraft={setDraft} data={data} saveEdit={saveEdit} setEdit={setEdit} stageDraft={stageDraft} setStageDraft={setStageDraft} saveStageChange={saveStageChange} followModal={followModal} setFollowModal={setFollowModal} followDraft={followDraft} setFollowDraft={setFollowDraft} followCallLost={followCallLost} stageOptions={stageOptions} saveFollow={saveFollow} openEdit={openEdit} openWalk={openWalk} prepareWhatsApp={prepareWhatsApp} tomorrowDate={tomorrowDate} whatsAppDraft={whatsAppDraft} setWhatsAppDraft={setWhatsAppDraft} confirmWhatsAppSent={confirmWhatsAppSent} markWhatsAppOpened={markWhatsAppOpened} cancelWhatsApp={cancelWhatsApp}/>}><div className="content">{page==='New Enquiry'&&<div className="enquiry-fullscreen" role="dialog" aria-modal="true" aria-label="New enquiry"><EnquiryWizard form={form} setForm={changeEnquiryForm} save={submitEnquiry} saving={enquirySaving} close={closeForms} errors={enquiryErrors} clearErrors={()=>setEnquiryErrors({})} academicYear={data.settings.year} heardSources={data.settings.heardSources||HEARD_SOURCES} classOptions={enquiryClassConfig.classes} boardsForGrade={enquiryClassConfig.boardsFor} groupsForBoardGrade={enquiryClassConfig.groupsFor}/></div>}{page==='Dashboard'&&<Dashboard data={data} filtered={dashboardFiltered} filters={filters} setFilters={setFilters} openEnquiries={openEnquiries} openFollowups={openFollowups} setPage={setPage}/ >}{page==='Enquiries & Follow-ups'&&<Enquiries students={data.students} data={data} walkIns={data.walkIns} openWalk={openWalk} search={search} setSearch={setSearch} stage={stage} setStage={setStageFilter} source={source} setSource={setSourceFilter} preset={enquiryPreset} open={openEdit} follow={follow} onStage={setStage} onMerge={mergeLeads}/>}{page==='Capacity Planning'&&<CapacityScreen data={data} update={update}/>}{page==='Student Roster'&&<RosterPage token={authToken} data={data}/>}</div>
</AppShell>
}
