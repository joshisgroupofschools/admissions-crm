import {useMemo,useState} from 'react'
import {X} from 'lucide-react'
import {ADMISSION_STAGES,BOARDS,CLASSES,HEARD_SOURCES,SOURCES,isAdmissionStage} from './data'
import {classLabel,fmtDate} from './helpers'

const FOLLOW_SORT='Earliest Follow-up First'
const SORTS=['Latest Enquiry First','Oldest Enquiry First',FOLLOW_SORT,'Latest Follow-up First','Student Name A–Z','Class','Stage']
const stageName=record=>{
 if(record.stage==='New Lead')return 'Not Contacted Yet'
 if(record.stage==='Positive')return 'Spoke on Call'
 if(record.stage==='Lost'&&record.walkInOutcome)return `Walk-in – ${record.walkInOutcome}`
 if(String(record.stage||'').startsWith('Walk-in'))return `Walk-in – ${record.walkInOutcome||record.stage.replace('Walk-in ','')}`
 if(isAdmissionStage(record.stage))return 'Taken Admission'
 if(record.stage==='Lost')return 'Lost Admission'
 return record.stage||'Pending'
}
const boardName=record=>record.board||''
function rowsFor(records,kind){
 if(kind!=='walkins')return records.map(record=>({id:record.id,record,child:record,created:record.created||'',walkIn:null}))
 return records.flatMap(walk=>{const children=walk.children?.length?walk.children:[{name:'(No child details)',grade:'',board:''}];return children.map((child,index)=>({id:`${walk.id}-${index}`,record:walk,child,created:walk.submitted||walk.created||'',walkIn:walk}))})
}

export function RecordTablePopup({title,records=[],families=[],kind='students',sourceOptions=HEARD_SOURCES,defaultSort,onClose,onOpen}){
 const [search,setSearch]=useState(''),[grade,setGrade]=useState(''),[board,setBoard]=useState(''),[stage,setStage]=useState(''),[heardSource,setHeardSource]=useState(''),[channel,setChannel]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState(''),[sort,setSort]=useState(defaultSort||'Latest Enquiry First')
 const rows=useMemo(()=>{
  const prepared=rowsFor(records,kind).map(row=>{
   const child=row.child||{},record=row.record,family=families.find(item=>item.id===record.familyId||item.id===child.familyId)
   const heard=child.heard?.length?child.heard:record.heard?.length?record.heard:family?.heard||[]
   return{...row,child,family,heard,phone:family?.mobile||record.parentMobile||'',stage:kind==='walkins'?(record.outcome||'Pending'):stageName(child),board:boardName(child),grade:child.grade||'',studentName:child.name||record.fatherName||record.parent||'',remark:child.remarks||record.remarks||'',channel:((child.source||record.source)==='Other'?'Reference':child.source||record.source||''),referral:[...new Set([...(heard||[]),record.referrer].filter(Boolean))].join(', '),previousSchool:child.previousSchool||record.previousSchool||'',previousGrade:child.previousGrade||'',dateOfBirth:child.dateOfBirth||'',gender:child.gender||'',aadhaar:child.aadhaarAvailable===true?(child.aadhaarNumber||'Available'):(child.aadhaarAvailable===false?'Not available':''),pen:child.penAvailable===true?(child.penNumber||'Available'):(child.penAvailable===false?'Not available':''),followUp:child.followUp||record.followUp||''}
  })
  const needle=search.trim().toLowerCase()
  const filtered=prepared.filter(row=>{
   if(grade&&row.grade!==grade)return false
   if(board&&row.board!==board)return false
   if(stage&&row.stage!==stage)return false
   if(heardSource&&!row.heard.includes(heardSource))return false
   if(channel&&row.channel!==channel)return false
   if(from&&row.created<from)return false
   if(to&&row.created>to)return false
   const familyText=`${row.family?.parent||''} ${row.family?.occupation||''} ${row.family?.reasonForChoosing||''}`
   if(needle&&!`${row.studentName} ${row.grade} ${row.board} ${row.phone} ${row.referral} ${row.channel} ${row.stage} ${row.remark} ${row.previousSchool} ${row.previousGrade} ${row.dateOfBirth} ${row.gender} ${row.aadhaar} ${row.pen} ${familyText}`.toLowerCase().includes(needle))return false
   return true
  })
  const dateSort=(a,b,key,direction)=>String(a[key]||'').localeCompare(String(b[key]||''))*direction
  filtered.sort((a,b)=>sort==='Latest Enquiry First'?dateSort(a,b,'created',-1):sort==='Oldest Enquiry First'?dateSort(a,b,'created',1):sort===FOLLOW_SORT?dateSort(a,b,'followUp',1)||dateSort(a,b,'created',-1):sort==='Latest Follow-up First'?dateSort(a,b,'followUp',-1):sort==='Student Name A–Z'?a.studentName.localeCompare(b.studentName):sort==='Class'?a.grade.localeCompare(b.grade,undefined,{numeric:true})||a.studentName.localeCompare(b.studentName):sort==='Stage'?a.stage.localeCompare(b.stage)||a.studentName.localeCompare(b.studentName):0)
  return filtered
 },[records,families,kind,search,grade,board,stage,heardSource,channel,from,to,sort])
 const stages=[...new Set(rowsFor(records,kind).map(row=>kind==='walkins'?(row.record.outcome||'Pending'):stageName(row.child||row.record)))].filter(Boolean).sort()
 const clear=()=>{setSearch('');setGrade('');setBoard('');setStage('');setHeardSource('');setChannel('');setFrom('');setTo('');setSort(defaultSort||'Latest Enquiry First')}
 const openRow=row=>onOpen?.(row.record,row.walkIn)
 return <div className="records-overlay" role="dialog" aria-modal="true" aria-label={title} onMouseDown={event=>event.target===event.currentTarget&&onClose()}>
  <section className="records-popup">
   <header className="records-popup-head"><div><h2>{title}</h2><p>{rows.length} records · Select a row to open the full student record</p></div><button type="button" className="records-popup-close" aria-label="Close records" onClick={onClose}><X size={21}/></button></header>
   <div className="records-filters" aria-label="Filter and sort records">
    <label className="records-search">Search<input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Student, parent, phone, school or remark"/></label>
    <label>Class<select value={grade} onChange={event=>setGrade(event.target.value)}><option value="">All classes</option>{CLASSES.map(item=><option value={item} key={item}>{classLabel(item)}</option>)}</select></label>
    <label>Board<select value={board} onChange={event=>setBoard(event.target.value)}><option value="">All boards</option>{BOARDS.map(item=><option value={item} key={item}>{item}</option>)}</select></label>
    <label>Stage<select value={stage} onChange={event=>setStage(event.target.value)}><option value="">All stages</option>{stages.map(item=><option value={item} key={item}>{item}</option>)}</select></label>
    <label>Contact channel<select value={channel} onChange={event=>setChannel(event.target.value)}><option value="">All channels</option>{SOURCES.map(item=><option value={item} key={item}>{item}</option>)}</select></label>
    <label>How they heard<select value={heardSource} onChange={event=>setHeardSource(event.target.value)}><option value="">All sources</option>{sourceOptions.map(item=><option value={item} key={item}>{item}</option>)}</select></label>
    <label>From date<input type="date" value={from} onChange={event=>setFrom(event.target.value)}/></label>
    <label>To date<input type="date" value={to} onChange={event=>setTo(event.target.value)}/></label>
    <label className="records-sort">Sort By<select value={sort} onChange={event=>setSort(event.target.value)}>{SORTS.map(item=><option value={item} key={item}>{item}</option>)}</select></label>
    <button type="button" className="records-clear" onClick={clear}>Clear filters</button>
   </div>
   <div className="records-table-scroll"><table className="records-excel-table"><thead><tr><th>S.No</th><th>Date of Enquiry</th><th>Student Name / Details</th><th>Class</th><th>Board</th><th>Contact Channel</th><th>How they heard</th><th>Previous School / Class</th><th>Phone Number</th><th>Stage of Enquiry</th><th>Remark</th><th>Next Follow-up Date</th></tr></thead><tbody>
    {rows.map((row,index)=><tr key={row.id} tabIndex={0} onClick={()=>openRow(row)} onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openRow(row)}}}><td data-label="S.No">{index+1}</td><td data-label="Date of Enquiry">{fmtDate(row.created)}</td><td data-label="Student Name / Details" className="records-student-name">{row.studentName}<small>{[row.dateOfBirth&&fmtDate(row.dateOfBirth),row.gender,row.aadhaar&&`Aadhaar: ${row.aadhaar}`,row.pen&&`PEN: ${row.pen}`].filter(Boolean).join(' · ')}</small></td><td data-label="Class">{classLabel(row.grade)||'—'}</td><td data-label="Board">{row.board||'—'}</td><td data-label="Contact Channel">{row.channel||'—'}</td><td data-label="How they heard">{row.referral||'—'}</td><td data-label="Previous School / Class">{row.previousSchool||'—'}{row.previousGrade&&<small>Previous class: {classLabel(row.previousGrade)}</small>}</td><td data-label="Phone Number">{row.phone||'—'}</td><td data-label="Stage of Enquiry">{row.stage}</td><td data-label="Remark" className="records-remark">{row.remark||'—'}</td><td data-label="Next Follow-up Date">{fmtDate(row.followUp)}</td></tr>)}
    {!rows.length&&<tr><td colSpan="12" className="records-empty">No matching records.</td></tr>}
   </tbody></table></div>
   <footer className="records-popup-foot">Showing {rows.length} records <span>· Click a row to open the student record</span></footer>
  </section>
 </div>
}
