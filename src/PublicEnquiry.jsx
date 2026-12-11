import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,CheckCircle2,GraduationCap,Plus,Trash2} from 'lucide-react'
import {classLabel} from './helpers.js'
import {backendApi,newIdempotencyKey} from './services/backendApi.js'
import bundledConfigurations from './public-enquiry-config.json'

const defaultBoard=code=>code==='KAKATIYA-SCHOOL'||code==='SRI-GAYATRI-SCHOOL'?'Other Schools':code==='JOSHI-VIDYANIKETAN'?'':'EuroKids'
const portalName=code=>({'KAKATIYA-SCHOOL':'Kakatiya School','SRI-GAYATRI-SCHOOL':'Sri Gayatri School','JOSHI-VIDYANIKETAN':"Joshi's Group of Schools"})[code]||"Joshi's Group of Schools"
const uiGrade=name=>{const value=String(name||''),match=value.match(/^(?:SSC|CBSE) (\d+)$/);if(match)return`Grade ${match[1]}`;if(value==='E.Jr')return'LKG';if(value==='E.Sr')return'UKG';return value}
const classNamesFor=(rows,grade)=>rows.filter(row=>uiGrade(row.name)===grade)
const childTemplate=schoolCode=>({name:'',grade:'',board:defaultBoard(schoolCode),groupCode:''})
const initialConfiguration=(schoolCode,groupCodes)=>{
 const config=bundledConfigurations[schoolCode]
 if(!config)return null
 const requested=new Set(groupCodes||[])
 if(!requested.size)return config
 const groups=config.groups.filter(group=>requested.has(group.code))
 return{...config,groups,classes:config.classes.filter(row=>requested.has(row.groupCode))}
}

export function PublicEnquiry({schoolCode,groupCodes=[]}){
 const bundled=initialConfiguration(schoolCode,groupCodes)
 const [configuration,setConfiguration]=useState(bundled),[configError,setConfigError]=useState(''),[configAttempt,setConfigAttempt]=useState(0)
 const [form,setForm]=useState({parent:'',honorific:'',mobile:'',children:[childTemplate(schoolCode)],website:''}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[sent,setSent]=useState(false),[step,setStep]=useState(0)
 const idempotencyKey=useRef(newIdempotencyKey())
 const isJoshi=schoolCode==='JOSHI-VIDYANIKETAN'
 const schoolDisplayName=isJoshi?portalName(schoolCode):configuration?.school.name||portalName(schoolCode)

 // The bundled class list displays immediately. Refresh it in the background
 // so families never wait on Apps Script just to begin filling the form.
 useEffect(()=>{
  let active=true
  setConfigError('')
  backendApi.publicConfiguration(schoolCode,groupCodes).then(value=>{
   if(!active)return
   setConfiguration(value)
  }).catch(reason=>{if(active&&!bundled)setConfigError(reason.message||'The enquiry form could not load. Contact the school directly.')})
  return()=>{active=false}
 },[schoolCode,groupCodes.join('|'),configAttempt])

 const classRows=(configuration?.classes||[]).filter(row=>!isJoshi||['SSC','CBSE','EuroKids'].includes(row.board))
 const classes=useMemo(()=>[...new Set(classRows.map(row=>uiGrade(row.name)))],[classRows])
 const set=(key,value)=>{idempotencyKey.current=newIdempotencyKey();setError('');setForm(current=>({...current,[key]:value}))}
 const boardsForGrade=grade=>[...new Set(classNamesFor(classRows,grade).map(row=>row.board))]
 const groupOptions=(grade,board)=>{const codes=new Set(classRows.filter(row=>uiGrade(row.name)===grade&&row.board===board).map(row=>row.groupCode));return(configuration?.groups||[]).filter(group=>codes.has(group.code))}
 const availableBoards=grade=>{const boards=boardsForGrade(grade);return isJoshi?boards.filter(board=>['SSC','CBSE','EuroKids'].includes(board)):boards}
 const updateChild=(index,key,value)=>{idempotencyKey.current=newIdempotencyKey();setError('');setForm(current=>({...current,children:current.children.map((child,i)=>i===index?{...child,[key]:value}:child)}))}
 const updateGrade=(index,grade)=>{idempotencyKey.current=newIdempotencyKey();const choices=availableBoards(grade),child=form.children[index],board=choices.includes(child.board)?child.board:(choices.length===1?choices[0]:''),groups=groupOptions(grade,board);setError('');setForm(current=>({...current,children:current.children.map((row,i)=>i===index?{...row,grade,board,groupCode:groups.some(group=>group.code===row.groupCode)?row.groupCode:groups.length===1?groups[0].code:''}:row)}))}
 const addChild=()=>{if(form.children.length>=5)return;idempotencyKey.current=newIdempotencyKey();setForm(current=>({...current,children:[...current.children,childTemplate(schoolCode)]}))}
 const removeChild=index=>{idempotencyKey.current=newIdempotencyKey();setForm(current=>({...current,children:current.children.filter((_,i)=>i!==index)}))}
 async function submit(event){
  event.preventDefault()
  if(step<1){setError('');setStep(value=>value+1);return}
  if(busy||!configuration)return
  setBusy(true);setError('')
  try{const{honorific,...submission}=form;await backendApi.publicEnquiry(schoolCode,{...submission,groupCodes,idempotencyKey:idempotencyKey.current});setSent(true)}
  catch(reason){setError(reason.message||'Could not send your enquiry. Please contact the school directly.')}
  finally{setBusy(false)}
 }

 if(sent)return <main className="public-enquiry-page"><header className="public-enquiry-brand"><span className="public-enquiry-brand-mark"><GraduationCap size={22}/></span><span><strong>{schoolDisplayName}</strong><small>ADMISSIONS OFFICE</small></span></header><section className="public-enquiry-card public-enquiry-success" role="status"><div className="public-enquiry-success-icon"><CheckCircle2 size={27}/></div><span className="public-enquiry-step-label">ENQUIRY RECEIVED</span><h1>Thank you, {form.honorific?`${form.honorific} `:''}{form.parent}.</h1><p>We have received your enquiry for {schoolDisplayName}. Our admissions team will be pleased to assist you and will contact you shortly.</p><div className="public-enquiry-confirmation"><strong>What happens next?</strong><span>A member of our admissions team will call <b>{form.mobile}</b>.</span></div></section></main>

 return <main className="public-enquiry-page"><header className="public-enquiry-brand"><span className="public-enquiry-brand-mark"><GraduationCap size={22}/></span><span><strong>{schoolDisplayName}</strong><small>ADMISSIONS OFFICE</small></span></header><form className="public-enquiry-card public-enquiry-form" onSubmit={submit}>
  <div className="public-enquiry-heading"><div className="public-enquiry-step-label">ONLINE ENQUIRY <span>·</span> {String(step+1).padStart(2,'0')} / 02</div><h1>Enquire about admission</h1><p className="public-enquiry-intro">Share your details and our admissions team will contact you.</p></div>
  <nav className="public-enquiry-progress public-enquiry-progress-two" aria-label="Enquiry form progress">{['Parent','Child'].map((label,index)=><div className={index===step?'current':index<step?'complete':''} key={label} aria-current={index===step?'step':undefined}><span>{index<step?'✓':index+1}</span>{label}</div>)}</nav>
  {configError&&<div className="public-enquiry-load-error" role="alert"><strong>We couldn’t refresh the class list just now.</strong><span>{configError} You can still use the available classes.</span><button type="button" className="button secondary" onClick={()=>setConfigAttempt(value=>value+1)}>Try again</button></div>}
  {!configuration&&!configError&&<div className="public-enquiry-loading" role="status"><span className="public-enquiry-loader"/>Preparing the school form…</div>}
  {configuration&&<>
   {step===0&&<section className="public-enquiry-section" aria-labelledby="public-parent-title"><div className="public-enquiry-section-title"><span>01</span><div><h2 id="public-parent-title">Parent or guardian</h2><p>Who should the school contact?</p></div></div><div className="public-enquiry-grid"><label>Parent / guardian name <em>Required</em><input required autoComplete="name" autoFocus value={form.parent} onChange={event=>set('parent',event.target.value)} placeholder="Full name"/></label><label>How should we address you? <span>Optional</span><select value={form.honorific} onChange={event=>set('honorific',event.target.value)}><option value="">Use my name</option><option>Mr.</option><option>Mrs.</option><option>Ms.</option><option>Dr.</option></select></label><label>Mobile number <em>Required</em><input required type="tel" inputMode="numeric" autoComplete="tel" pattern="[0-9]{10}" title="Enter a 10-digit mobile number" maxLength={10} value={form.mobile} onChange={event=>set('mobile',event.target.value.replace(/\D/g,'').slice(0,10))} placeholder="10-digit mobile number"/></label></div></section>}
   {step===1&&<section className="public-enquiry-section" aria-labelledby="public-child-title"><div className="public-enquiry-section-title"><span>02</span><div><h2 id="public-child-title">Child details</h2><p>Add each child who may join the school.</p></div></div>{form.children.map((child,index)=><article className="public-enquiry-child" key={index}><div className="public-enquiry-child-heading"><strong>Child {index+1}</strong>{form.children.length>1&&<button type="button" className="public-enquiry-remove-child" onClick={()=>removeChild(index)} aria-label={`Remove child ${index+1}`}><Trash2 size={15}/> Remove</button>}</div><div className="public-enquiry-grid"><label>Student name <em>Required</em><input required autoComplete="off" autoFocus={index===0} value={child.name} onChange={event=>updateChild(index,'name',event.target.value)} placeholder="Child’s full name"/></label><label>Class seeking admission <em>Required</em><select required value={child.grade} onChange={event=>updateGrade(index,event.target.value)}><option value="">Choose a class</option>{classes.map(grade=><option key={grade} value={grade}>{classLabel(grade)}</option>)}</select></label>{isJoshi&&<label>Board preference <em>Required</em><select required value={child.board} onChange={event=>{const board=event.target.value,groups=groupOptions(child.grade,board);updateChild(index,'board',board);setForm(current=>({...current,children:current.children.map((row,i)=>i===index?{...row,board,groupCode:groups.length===1?groups[0].code:''}:row)}))}}><option value="">Choose SSC, CBSE or EuroKids</option>{availableBoards(child.grade).map(board=><option key={board} value={board}>{board}</option>)}</select></label>}{child.board==='Other Schools'&&groupOptions(child.grade,child.board).length>1&&<label>School <em>Required</em><select required value={child.groupCode||''} onChange={event=>updateChild(index,'groupCode',event.target.value)}><option value="">Choose a school</option>{groupOptions(child.grade,child.board).map(group=><option key={group.code} value={group.code}>{group.name}</option>)}</select></label>}</div></article>)}{form.children.length<5&&<button className="public-enquiry-add-child" type="button" onClick={addChild}><Plus size={16}/> Add another child</button>}</section>}
   <label className="public-enquiry-honeypot" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={event=>set('website',event.target.value)}/></label>{error&&<p className="public-enquiry-submit-error" role="alert">{error}</p>}
   <footer className="public-enquiry-actions">{step>0?<button className="button secondary" type="button" onClick={()=>{setError('');setStep(value=>value-1)}}><ArrowLeft size={16}/> Back</button>:<span className="public-enquiry-required-note">Fields marked Required must be completed.</span>}{step<1?<button className="button primary" type="submit" disabled={busy}><span>Continue</span><ArrowRight size={16}/></button>:<button className="button primary" type="submit" disabled={busy}>{busy?'Sending enquiry…':'Send enquiry'}<ArrowRight size={16}/></button>}</footer>
  </>}
 </form><p className="public-enquiry-footer-note">A member of the {schoolDisplayName} admissions team will contact you.</p></main>
}
