import {BOARDS,CLASSES,SOURCES,HEARD_SOURCES,localDateISO} from './data'
import {classLabel} from './helpers'

const EARLY_CLASSES=new Set(['PG','PG-2','Nursery','Nursery-2','LKG','UKG','E.Jr','E.Jr-2','E.Sr','E.Sr-2'])
const boardsFor=grade=>EARLY_CLASSES.has(grade)?BOARDS.filter(board=>board!=='CBSE'):BOARDS.filter(board=>board!=='EuroKids')

function YesNo({label,value,onChange,name}){
 return <fieldset className="yes-no-field"><legend>{label}</legend><div className="yes-no-options">{[['Yes',true],['No',false]].map(([text,choice])=><label key={text} className={value===choice?'selected':''}><input type="radio" name={name} checked={value===choice} onChange={()=>onChange(choice)}/><span>{text}</span></label>)}</div></fieldset>
}

export function EnquiryWizard({form,setForm,save,close,heardSources=HEARD_SOURCES}){
 const children=form.children||[{}]
 const updateChild=(index,key,value)=>setForm(current=>({...current,children:(current.children||[{}]).map((child,i)=>i===index?{...child,[key]:value}:child)}))
 const changeCount=count=>setForm(current=>({...current,children:Array.from({length:Number(count)},(_,i)=>current.children?.[i]||{})}))
 const updateBoardClass=(index,grade)=>setForm(current=>({...current,children:(current.children||[{}]).map((child,i)=>i===index?{...child,grade,board:boardsFor(grade).includes(child.board)?child.board:'Not Yet Decided'}:child)}))
 const toggleHeard=(source,checked)=>setForm(current=>({...current,heard:checked?[...new Set([...(current.heard||[]),source])]:(current.heard||[]).filter(value=>value!==source)}))
 return <form className="form-body enquiry-form" onSubmit={save}>
  <section className="wizard-panel"><h3>Family details</h3><div className="form-grid">
   <label>Number of children<select value={children.length} onChange={event=>changeCount(event.target.value)}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
   <label>Father name<input value={form.parent||''} onChange={event=>setForm({...form,parent:event.target.value})} placeholder="Parent / guardian name"/></label>
   <label>Occupation<input value={form.occupation||''} onChange={event=>setForm({...form,occupation:event.target.value})}/></label>
   <label>Primary mobile number<input inputMode="numeric" required value={form.mobile||''} onChange={event=>setForm({...form,mobile:event.target.value})}/></label>
   <label>Alternative mobile number<input inputMode="numeric" value={form.mobile2||''} onChange={event=>setForm({...form,mobile2:event.target.value})}/></label>
   <label className="span-two">Reason for choosing this school<textarea value={form.reasonForChoosing||''} onChange={event=>setForm({...form,reasonForChoosing:event.target.value})}/></label>
  </div></section>
  <section className="wizard-panel"><h3>Student details</h3>{children.map((child,index)=><div className="child-form enquiry-child" key={index}>
   <strong>{children.length===1?'Child':`Child ${index+1}`}</strong><div className="form-grid">
    <label>Student name<input value={child.name||''} onChange={event=>updateChild(index,'name',event.target.value)} placeholder="Enter name, or leave blank to use parent name"/></label>
    <label>Class seeking admission<select required value={child.grade||''} onChange={event=>updateBoardClass(index,event.target.value)}><option value="">Choose class</option>{CLASSES.map(item=><option key={item} value={item}>{classLabel(item)}</option>)}</select></label>
    <label>Date of birth<input type="date" max={localDateISO()} value={child.dateOfBirth||''} onChange={event=>updateChild(index,'dateOfBirth',event.target.value)}/></label>
    <fieldset className="walkin-choice-field"><legend>Gender</legend><div className="walkin-choice-options">{['Male','Female'].map(option=><label className={`walkin-choice ${child.gender===option?'selected':''}`} key={option}><input type="radio" name={`enquiry-gender-${index}`} checked={child.gender===option} onChange={()=>updateChild(index,'gender',option)}/><span>{option}</span></label>)}</div></fieldset>
    <label>Board preference<select value={child.board||'Not Yet Decided'} onChange={event=>updateChild(index,'board',event.target.value)}>{boardsFor(child.grade).map(item=><option key={item}>{item}</option>)}</select></label>
    <YesNo label="Aadhaar Card Available" name={`aadhaar-${index}`} value={child.aadhaarAvailable} onChange={value=>updateChild(index,'aadhaarAvailable',value)}/>
    {child.aadhaarAvailable===true&&<label>Aadhaar Card No.<input inputMode="numeric" value={child.aadhaarNumber||''} onChange={event=>updateChild(index,'aadhaarNumber',event.target.value)}/></label>}
    <YesNo label="PEN Number Available" name={`pen-${index}`} value={child.penAvailable} onChange={value=>updateChild(index,'penAvailable',value)}/>
    {child.penAvailable===true&&<label>PEN Number<input value={child.penNumber||''} onChange={event=>updateChild(index,'penNumber',event.target.value)}/></label>}
    <label>Previous school<input value={child.previousSchool||''} onChange={event=>updateChild(index,'previousSchool',event.target.value)}/></label>
    <label>Previous grade / class<select value={child.previousGrade||''} onChange={event=>updateChild(index,'previousGrade',event.target.value)}><option value="">Select previous class</option>{CLASSES.map(item=><option key={item} value={item}>{classLabel(item)}</option>)}</select></label>
   </div>
  </div>)}</section>
  <section className="wizard-panel"><h3>Enquiry details</h3><div className="form-grid">
   <label>Contact channel<select value={form.source||'Call'} onChange={event=>setForm({...form,source:event.target.value})}>{SOURCES.map(item=><option key={item}>{item}</option>)}</select></label>
   <label>First follow-up date<input type="date" required min={localDateISO()} value={form.followUp||''} onChange={event=>setForm({...form,followUp:event.target.value})}/></label>
   <label className="span-two">Remark<textarea required value={form.remarks||''} onChange={event=>setForm({...form,remarks:event.target.value})} placeholder="Record the first conversation or enquiry note"/></label>
   <fieldset className="heard-field span-two"><legend>How did you hear about our school?</legend><div className="checkbox-options">{heardSources.map(item=><label className="checkline" key={item}><input type="checkbox" checked={(form.heard||[]).includes(item)} onChange={event=>toggleHeard(item,event.target.checked)}/>{item}</label>)}</div></fieldset>
  </div></section>
  <div className="modal-actions enquiry-actions"><button type="button" className="button secondary" onClick={close}>Cancel</button><button className="button primary">Save enquiry</button></div>
 </form>
}
