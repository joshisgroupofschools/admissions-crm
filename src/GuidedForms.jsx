import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ChevronDown,ChevronRight,ChevronUp} from 'lucide-react'
import {BOARDS,CLASSES,SOURCES,HEARD_SOURCES,localDateISO} from './data'
import {classLabel} from './helpers'
import {ageOn,displayDob,maskDobInput,toISODate} from './date.js'

const EARLY_CLASSES=new Set(['PG','Nursery','LKG','UKG','E.Jr','E.Sr'])
const boardsFor=grade=>EARLY_CLASSES.has(grade)?BOARDS.filter(board=>board!=='CBSE'):BOARDS.filter(board=>board!=='EuroKids')

function FieldError({children}){return children?<small className="enquiry-field-error" role="alert">{children}</small>:null}

function YesNo({label,value,onChange,name,error}){
 return <fieldset className="enquiry-choice-field"><legend>{label}</legend><div className="enquiry-choice-options">{[['Yes',true],['No',false]].map(([text,choice])=><label key={text} className={`enquiry-choice ${value===choice?'selected':''}`}><input type="radio" name={name} checked={value===choice} onChange={()=>onChange(choice)}/><span>{text}</span></label>)}</div><FieldError>{error}</FieldError></fieldset>
}

export function EnquiryWizard({form,setForm,save,saving=false,close,heardSources=HEARD_SOURCES,academicYear='',errors={},clearErrors=()=>{},classOptions=CLASSES,boardsForGrade=boardsFor,groupsForBoardGrade=()=>[]}){
 const children=form.children||[{}]
 const [collapsed,setCollapsed]=useState({})
 const [step,setStep]=useState(0)
 const [stepError,setStepError]=useState('')
 const savingRef=useRef(false)
 const parentRef=useRef(null)
 useEffect(()=>{parentRef.current?.focus({preventScroll:true})},[])
 useEffect(()=>{
  const errorChildren=Object.keys(errors).map(key=>key.match(/^children\.(\d+)\./)?.[1]).filter(index=>index!==undefined)
  if(errorChildren.length)setCollapsed(current=>({...current,...Object.fromEntries(errorChildren.map(index=>[index,false]))}))
 },[errors])
 const changeForm=value=>{setForm(value);clearErrors()}
 const updateChild=(index,key,value)=>changeForm(current=>({...current,children:(current.children||[{}]).map((child,i)=>i===index?{...child,[key]:value}:child)}))
 const changeCount=count=>changeForm(current=>({...current,children:Array.from({length:Number(count)},(_,i)=>current.children?.[i]||{})}))
 const updateBoardClass=(index,grade)=>changeForm(current=>({...current,children:(current.children||[{}]).map((child,i)=>{if(i!==index)return child;const board=boardsFor(grade).includes(child.board)?child.board:'Not Yet Decided',groups=groupsForBoardGrade(grade,board);return{...child,grade,board,group:groups.includes(child.group)?child.group:groups.length===1?groups[0]:''}})}))
 const updateBoard=(index,board)=>changeForm(current=>({...current,children:(current.children||[{}]).map((child,i)=>{if(i!==index)return child;const groups=groupsForBoardGrade(child.grade,board);return{...child,board,group:groups.includes(child.group)?child.group:groups.length===1?groups[0]:''}})}))
 const toggleHeard=(source,checked)=>changeForm(current=>({...current,heard:checked?[...new Set([...(current.heard||[]),source])]:(current.heard||[]).filter(value=>value!==source)}))
 const toggleChild=index=>setCollapsed(current=>({...current,[index]:!current[index]}))
 const submit=async event=>{
  if(savingRef.current){event.preventDefault();return}
  savingRef.current=true
  const saved=await save(event)
  if(!saved)savingRef.current=false
 }
 return <main className="enquiry-page">
   <header className="enquiry-page-header"><button type="button" className="enquiry-back" onClick={close} disabled={saving}><ArrowLeft size={16}/> Back to Admissions</button><div><h1>New Enquiry</h1><p>Step {step+1} of 3 · Academic Year {academicYear}</p></div></header>
  <form className="enquiry-page-form enquiry-form" onSubmit={submit} noValidate>
   {step===0&&<section className="enquiry-section" aria-labelledby="family-heading"><h2 id="family-heading">Family Details</h2><div className="enquiry-family-grid">
    <label>Father / Guardian Name<input ref={parentRef} autoFocus value={form.parent||''} onChange={event=>changeForm({...form,parent:event.target.value})} placeholder="Enter parent or guardian name" aria-invalid={!!errors.parent}/><FieldError>{errors.parent}</FieldError></label>
    <label>Primary Mobile Number<input type="tel" inputMode="numeric" autoComplete="tel" value={form.mobile||''} onChange={event=>changeForm({...form,mobile:event.target.value})} aria-invalid={!!errors.mobile}/><FieldError>{errors.mobile}</FieldError></label>
    <label>Alternative Mobile Number <span className="enquiry-optional">Optional</span><input type="tel" inputMode="numeric" autoComplete="tel-national" value={form.mobile2||''} onChange={event=>changeForm({...form,mobile2:event.target.value})} aria-invalid={!!errors.mobile2}/><FieldError>{errors.mobile2}</FieldError></label>
    <label>Occupation<input value={form.occupation||''} onChange={event=>changeForm({...form,occupation:event.target.value})}/></label>
    <label>Number of Children<select value={children.length} onChange={event=>changeCount(event.target.value)}>{[1,2,3,4,5].map(number=><option key={number} value={number}>{number}</option>)}</select></label>
    <label className="enquiry-family-reason">Reason for Choosing This School <span className="enquiry-optional">Optional</span><textarea rows="2" value={form.reasonForChoosing||''} onChange={event=>changeForm({...form,reasonForChoosing:event.target.value})}/></label>
   </div></section>}

   {step===1&&<section className="enquiry-section" aria-labelledby="student-heading"><div className="enquiry-section-heading"><h2 id="student-heading">Student Details</h2><span>{children.length} {children.length===1?'child':'children'}</span></div><div className="enquiry-children">
    {children.map((child,index)=>{
     const childErrors=Object.fromEntries(Object.entries(errors).filter(([key])=>key.startsWith(`children.${index}.`)))
     const error=key=>childErrors[`children.${index}.${key}`]
     const childTitle=child.name?.trim()||`Child ${index+1}`
     const summary=[child.grade&&classLabel(child.grade),child.board&&child.board!=='Not Yet Decided'&&child.board].filter(Boolean).join(' · ')
     const isCollapsed=!!collapsed[index]
     return <article className={`enquiry-child-card ${Object.keys(childErrors).length?'has-error':''}`} key={index}>
      <button type="button" className="enquiry-child-toggle" aria-expanded={!isCollapsed} onClick={()=>toggleChild(index)}><span><strong>{children.length===1?'Child':`Child ${index+1}`} · {childTitle}</strong><small>{summary||'Student and class details'}</small></span>{isCollapsed?<ChevronDown size={18}/>:<ChevronUp size={18}/>}</button>
      {!isCollapsed&&<div className="enquiry-student-grid">
       <label>Student Name <span className="enquiry-optional">Optional if parent name is given</span><input value={child.name||''} onChange={event=>updateChild(index,'name',event.target.value)} placeholder="Enter student name" aria-invalid={!!error('name')}/><FieldError>{error('name')}</FieldError></label>
       <label>Applying for Class <span className="enquiry-required">Required</span><select value={child.grade||''} onChange={event=>updateBoardClass(index,event.target.value)} aria-invalid={!!error('grade')}><option value="">Choose class</option>{classOptions.map(item=><option key={item} value={item}>{classLabel(item)}</option>)}</select><FieldError>{error('grade')}</FieldError></label>
       <label>Date of Birth <span className="enquiry-optional">Optional</span><input type="text" inputMode="numeric" placeholder="DD/MM/YYYY" maxLength={10} value={child.dateOfBirthInput??displayDob(child.dateOfBirth)} onChange={event=>{const value=maskDobInput(event.target.value),iso=toISODate(value);updateChild(index,'dateOfBirthInput',value);updateChild(index,'dateOfBirth',iso)}} onBlur={()=>{const value=child.dateOfBirthInput;if(value&&!toISODate(value))updateChild(index,'dateOfBirthInvalid',true);else updateChild(index,'dateOfBirthInvalid',false)}} aria-invalid={!!error('dateOfBirth')||!!child.dateOfBirthInvalid}/><small className="dob-age-readout">{child.dateOfBirth?<>Age on 31/03/2027: <b>{ageOn(child.dateOfBirth,'2027-03-31')}</b> · Age on 31/08/2027: <b>{ageOn(child.dateOfBirth,'2027-08-31')}</b></>:<>Enter date as DD/MM/YYYY to calculate age.</>}</small><FieldError>{error('dateOfBirth')||(child.dateOfBirthInvalid?'Enter a valid date in DD/MM/YYYY format.':'')}</FieldError></label>
       <fieldset className="enquiry-choice-field"><legend>Gender <span className="enquiry-optional">Optional</span></legend><div className="enquiry-choice-options">{['Male','Female'].map(option=><label className={`enquiry-choice ${child.gender===option?'selected':''}`} key={option}><input type="radio" name={`enquiry-gender-${index}`} checked={child.gender===option} onChange={()=>updateChild(index,'gender',option)}/><span>{option}</span></label>)}</div><FieldError>{error('gender')}</FieldError></fieldset>
       <label>Board Preference<select value={child.board||'Not Yet Decided'} onChange={event=>updateBoard(index,event.target.value)} aria-invalid={!!error('board')}>{boardsForGrade(child.grade).map(item=><option key={item}>{item}</option>)}</select><FieldError>{error('board')}</FieldError></label>
       {child.board==='Other Schools'&&<label>School Group<select required value={child.group||''} onChange={event=>updateChild(index,'group',event.target.value)} aria-invalid={!!error('group')}><option value="">Choose school</option>{groupsForBoardGrade(child.grade,child.board).map(item=><option key={item}>{item}</option>)}</select><FieldError>{error('group')}</FieldError></label>}
       <label>Previous School <span className="enquiry-optional">Optional</span><input value={child.previousSchool||''} onChange={event=>updateChild(index,'previousSchool',event.target.value)}/></label>
       <label>Previous Grade / Class <span className="enquiry-optional">Optional</span><select value={child.previousGrade||''} onChange={event=>updateChild(index,'previousGrade',event.target.value)}><option value="">Select previous class</option>{classOptions.map(item=><option key={item} value={item}>{classLabel(item)}</option>)}</select></label>
       <div className="enquiry-student-choices"><YesNo label="Aadhaar Card Available" name={`aadhaar-${index}`} value={child.aadhaarAvailable} onChange={value=>updateChild(index,'aadhaarAvailable',value)}/></div>
      </div>}
     </article>
    })}
   </div></section>}

   {step===2&&<section className="enquiry-section" aria-labelledby="enquiry-heading"><h2 id="enquiry-heading">Enquiry Details</h2><div className="enquiry-details-grid">
    <label>Contact Channel<select value={form.source||'Call'} onChange={event=>changeForm({...form,source:event.target.value})}>{SOURCES.map(item=><option key={item}>{item}</option>)}</select></label>
    <label>First Follow-up Date <span className="enquiry-required">Required</span><input type="date" required min={localDateISO()} value={form.followUp||''} onChange={event=>changeForm({...form,followUp:event.target.value})} aria-invalid={!!errors.followUp}/><FieldError>{errors.followUp}</FieldError></label>
    <fieldset className="enquiry-sources"><legend>How Did You Hear About Our School?</legend><div className="enquiry-source-options">{heardSources.map(item=><label className="enquiry-source-chip" key={item}><input type="checkbox" checked={(form.heard||[]).includes(item)} onChange={event=>toggleHeard(item,event.target.checked)}/><span>{item}</span></label>)}</div></fieldset>
    <label className="enquiry-remark">Remark <span className="enquiry-required">Required</span><textarea rows="2" required value={form.remarks||''} onChange={event=>changeForm({...form,remarks:event.target.value})} placeholder="Record the first conversation or enquiry note" aria-invalid={!!errors.remarks}/><FieldError>{errors.remarks}</FieldError></label>
   </div></section>}
   {stepError&&<p className="enquiry-error-summary" role="alert">{stepError}</p>}{Object.keys(errors).length>0&&<p className="enquiry-error-summary" role="alert">Please correct the highlighted fields before saving.</p>}
   <footer className="enquiry-actions"><button type="button" className="button secondary" onClick={step?()=>{setStepError('');setStep(step-1)}:close} disabled={saving}>{step?'Back':'Cancel'}</button>{step<2?<button type="button" className="button primary" onClick={()=>{setStepError('');if(step===0){if(!/^\d{10}$/.test(String(form.mobile||''))){setStepError('Enter a valid 10-digit primary mobile number to continue.');return}if(!form.parent?.trim()&&!(form.children||[]).some(child=>child.name?.trim())){setStepError('Enter a parent name or at least one student name to continue.');return}setStep(1)}else if((form.children||[]).some(child=>!child.grade)){setStepError('Choose a class for every child to continue.');return}else if((form.children||[]).some(child=>child.board==='Other Schools'&&!child.group)){setStepError('Choose Kakatiya School or Sri Gayatri School for every Other Schools child.');return}else setStep(2)}} disabled={saving}>Continue</button>:<button type="submit" className="button primary" disabled={saving}>{saving?'Saving…':'Save Enquiry'}</button>}</footer>
  </form>
 </main>
}
