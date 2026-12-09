import {useEffect,useMemo,useState} from 'react'
import {GraduationCap} from 'lucide-react'
import {HEARD_SOURCES} from './data.js'
import {classLabel} from './helpers.js'
import {backendApi,newIdempotencyKey} from './services/backendApi.js'

const defaultBoard=code=>code==='JOSHI-VIDYANIKETAN'||code==='KAKATIYA-SCHOOL'||code==='SRI-GAYATRI-SCHOOL'?'SSC':'EuroKids'
const portalName=code=>({'KAKATIYA-SCHOOL':'Kakatiya School','SRI-GAYATRI-SCHOOL':'Sri Gayatri School','JOSHI-VIDYANIKETAN':"Joshi's Vidyaniketan"})[code]||"Joshi's Vidyaniketan"
const uiGrade=name=>{const match=String(name||'').match(/^(?:SSC|CBSE) (\d+)$/);return match?`Grade ${match[1]}`:name}
const classNamesFor=(rows,grade)=>rows.filter(row=>uiGrade(row.name)===grade)

export function PublicEnquiry({schoolCode,groupCodes=[]}){
 const [configuration,setConfiguration]=useState(null),[configError,setConfigError]=useState('')
 const [form,setForm]=useState({parent:'',mobile:'',children:[{name:'',grade:'',board:defaultBoard(schoolCode),aadhaarAvailable:null}],heard:[],followUp:'',website:''}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[sent,setSent]=useState(false)
 const isJoshi=schoolCode==='JOSHI-VIDYANIKETAN'
 useEffect(()=>{let active=true;backendApi.publicConfiguration(schoolCode,groupCodes).then(value=>{if(active){setConfiguration(value);setConfigError('')}}).catch(reason=>{if(active)setConfigError(reason.message||'The enquiry form could not load. Contact the school directly.')});return()=>{active=false}},[schoolCode,groupCodes.join('|')])
 const classRows=configuration?.classes||[]
 const classes=useMemo(()=>[...new Set(classRows.map(row=>uiGrade(row.name)))],[classRows])
 const sourceOptions=configuration?.heardSources?.length?configuration.heardSources:HEARD_SOURCES
 const set=(key,value)=>setForm(current=>({...current,[key]:value}))
 const boardsForGrade=grade=>[...new Set(classNamesFor(classRows,grade).map(row=>row.board))]
 const availableBoards=grade=>{const boards=boardsForGrade(grade);return isJoshi?[...boards,'Not Yet Decided']:boards}
 const updateChild=(index,key,value)=>setForm(current=>({...current,children:current.children.map((child,i)=>i===index?{...child,[key]:value}:child)}))
 const updateGrade=(index,grade)=>{const choices=availableBoards(grade),child=form.children[index],board=choices.includes(child.board)?child.board:(choices.find(value=>value!=='Not Yet Decided')||defaultBoard(schoolCode));setForm(current=>({...current,children:current.children.map((row,i)=>i===index?{...row,grade,board}:row)}))}
 const addChild=()=>setForm(current=>current.children.length<5?{...current,children:[...current.children,{name:'',grade:'',board:defaultBoard(schoolCode),aadhaarAvailable:null}]}:current)
 const toggleHeard=(item,checked)=>set('heard',checked?[...new Set([...form.heard,item])]:form.heard.filter(value=>value!==item))
 async function submit(event){event.preventDefault();if(busy||!configuration)return;setBusy(true);setError('');try{await backendApi.publicEnquiry(schoolCode,{...form,groupCodes,idempotencyKey:newIdempotencyKey()});setSent(true)}catch(reason){setError(reason.message||'Could not send your enquiry. Please contact the school directly.')}finally{setBusy(false)}}
 if(sent)return <main className="public-enquiry-page"><section className="public-enquiry-card public-enquiry-success"><div className="backend-gate-mark"><GraduationCap size={25}/></div><span className="eyebrow">ENQUIRY RECEIVED</span><h1>Thank you, {form.parent}.</h1><p>{configuration?.school.name||portalName(schoolCode)} has received your enquiry. The admissions office will contact you on the date you selected.</p></section></main>
 return <main className="public-enquiry-page"><header className="public-enquiry-brand"><span className="journal-brand-mark"><GraduationCap size={23}/></span><span><strong>{configuration?.school.name||portalName(schoolCode)}</strong><small>ADMISSIONS ENQUIRY</small></span></header><form className="public-enquiry-card" onSubmit={submit}><div className="eyebrow">PARENT ENQUIRY FORM</div><h1>Tell us about your child</h1><p className="public-enquiry-intro">Share a few details and our admissions office will get in touch.</p>
  {configError&&<p className="enquiry-error-summary" role="alert">{configError}</p>}
  {!configuration&&!configError&&<p role="status">Loading the school enquiry form…</p>}
  {configuration&&<>
   <section className="public-enquiry-section"><h2>1. Parent details</h2><div className="public-enquiry-grid"><label>Parent / guardian name<input required autoComplete="name" value={form.parent} onChange={event=>set('parent',event.target.value)}/></label><label>Mobile number<input required type="tel" inputMode="numeric" autoComplete="tel" maxLength={10} value={form.mobile} onChange={event=>set('mobile',event.target.value.replace(/\D/g,'').slice(0,10))}/></label></div></section>
   <section className="public-enquiry-section"><h2>2. Child details</h2>{form.children.map((child,index)=><article className="public-enquiry-child" key={index}><strong>Child {index+1}</strong><div className="public-enquiry-grid"><label>Student name<input required value={child.name} onChange={event=>updateChild(index,'name',event.target.value)}/></label><label>Class seeking admission<select required value={child.grade} onChange={event=>updateGrade(index,event.target.value)}><option value="">Choose class</option>{classes.map(grade=><option key={grade} value={grade}>{classLabel(grade)}</option>)}</select></label>{isJoshi&&<label>Board preference<select value={child.board} onChange={event=>updateChild(index,'board',event.target.value)}>{availableBoards(child.grade).map(board=><option key={board}>{board}</option>)}</select></label>}<fieldset className="enquiry-choice-field"><legend>Aadhaar card available?</legend><div className="enquiry-choice-options">{[['Yes',true],['No',false]].map(([label,value])=><label className={`enquiry-choice ${child.aadhaarAvailable===value?'selected':''}`} key={label}><input type="radio" name={`aadhaar-${index}`} checked={child.aadhaarAvailable===value} onChange={()=>updateChild(index,'aadhaarAvailable',value)}/><span>{label}</span></label>)}</div></fieldset></div></article>)}{form.children.length<5&&<button className="button secondary" type="button" onClick={addChild}>+ Add another child</button>}</section>
   <section className="public-enquiry-section"><h2>3. Follow-up</h2><div className="public-enquiry-grid"><label>Best date for the school to contact you<input required type="date" min={new Date().toISOString().slice(0,10)} value={form.followUp} onChange={event=>set('followUp',event.target.value)}/></label><fieldset className="enquiry-sources"><legend>How did you hear about us?</legend><div className="enquiry-source-options">{sourceOptions.map(item=><label className="enquiry-source-chip" key={item}><input type="checkbox" checked={form.heard.includes(item)} onChange={event=>toggleHeard(item,event.target.checked)}/><span>{item}</span></label>)}</div></fieldset></div></section>
   <label className="public-enquiry-honeypot" aria-hidden="true">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={event=>set('website',event.target.value)}/></label>{error&&<p className="enquiry-error-summary" role="alert">{error}</p>}<footer className="enquiry-actions"><button className="button primary" disabled={busy}>{busy?'Sending…':'Send enquiry'}</button></footer>
  </>}
 </form></main>
}
