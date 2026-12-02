import {CalendarCheck} from 'lucide-react'
import {useEffect,useState} from 'react'
import {fmtDate,classLabel} from './helpers'
import {ADMISSION_STAGES,CONTACT_STAGES,HEARD_SOURCES,SOURCES,WALK_IN_STAGES,LEGACY_WALK_IN_STAGES,localDateISO,isAdmissionStage} from './data'
import {isValidAcademicYearLabel,nextAcademicYearLabel} from './academicYear.js'

export const stageOptions=student=>{const current=student.stage||'New Lead';if(ADMISSION_STAGES.includes(current)){const index=ADMISSION_STAGES.indexOf(current);return[current,...(ADMISSION_STAGES[index+1]?[ADMISSION_STAGES[index+1]]:[])]}if(current==='All Done'||current==='Lost')return[current];if(current==='New Lead')return[current,...CONTACT_STAGES];if(CONTACT_STAGES.includes(current))return[...new Set([current,...CONTACT_STAGES,...(current==='Contacted - Seems Positive'?WALK_IN_STAGES:[])])];if(current==='Positive')return[current,...WALK_IN_STAGES,'Admission Form Taken'];if(current.startsWith('Walk-in'))return[...new Set([current,...WALK_IN_STAGES,...(current==='Walk-in Positive'?['Admission Form Taken']:[])])];return[current,...CONTACT_STAGES]}

export function Enquiries({students,data,walkIns=[],openWalk,search,setSearch,stage,setStage,source,setSource,preset,open,follow,onStage,onMerge}){
 const [picked,setPicked]=useState([]),[filters,setFilters]=useState({grade:'',board:'',heard:'',from:'',to:'',sort:'latest'}),[page,setPage]=useState(0),[pageSize,setPageSize]=useState(()=>window.innerWidth<760?8:12),[recordIds,setRecordIds]=useState(null),[viewTitle,setViewTitle]=useState('All enquiries'),toggle=id=>setPicked(ids=>ids.includes(id)?ids.filter(x=>x!==id):ids.length<2?[...ids,id]:[ids[1],id])
 useEffect(()=>{if(!preset||preset.revision===undefined)return;setSearch('');setStage(preset.stage||'');setSource(preset.source||'');setFilters({grade:preset.grade||'',board:preset.board||'',heard:preset.heard||'',from:preset.from||'',to:preset.to||'',sort:'latest'});setRecordIds(Array.isArray(preset.recordIds)?preset.recordIds:null);setViewTitle(preset.title||'All enquiries');setPage(0);setPicked([])},[preset?.revision])
 useEffect(()=>{setPicked(ids=>ids.filter(id=>students.some(student=>student.id===id)));setPage(0)},[students])
 useEffect(()=>{const resize=()=>setPageSize(window.innerWidth<760?8:12);window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[])
 const classes=[...new Set(data.students.map(row=>row.grade).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}))
 const boards=[...new Set(data.students.map(row=>row.board).filter(Boolean))].sort()
 const heardSources=data.settings.heardSources||HEARD_SOURCES
 const rows=students.filter(student=>(!recordIds||recordIds.includes(student.id))&&(!filters.grade||student.grade===filters.grade)&&(!filters.board||student.board===filters.board)&&(!filters.heard||(student.heard||[]).includes(filters.heard))&&(!filters.from||String(student.created||'').slice(0,10)>=filters.from)&&(!filters.to||String(student.created||'').slice(0,10)<=filters.to)&&(!source||student.source===source)&&(stage==='__admissions__'?isAdmissionStage(student.stage):!stage||student.stage===stage)).slice().sort((a,b)=>{switch(filters.sort){case'oldest':return String(a.created||'').localeCompare(String(b.created||''));case'followup-early':return String(a.followUp||'9999').localeCompare(String(b.followUp||''));case'followup-late':return String(b.followUp||'').localeCompare(String(a.followUp||''));case'name':return String(a.name||'').localeCompare(String(b.name||''));case'class':return String(a.grade||'').localeCompare(String(b.grade||''),undefined,{numeric:true});case'stage':return String(a.stage||'').localeCompare(String(b.stage||''));default:return String(b.created||'').localeCompare(String(a.created||''))}})
 const pageCount=Math.max(1,Math.ceil(rows.length/pageSize)),shownRows=rows.slice(page*pageSize,(page+1)*pageSize)
 const changeFilter=fn=>{setPage(0);fn()}
 const clearFilters=()=>{setPage(0);setSearch('');setStage('');setSource('');setRecordIds(null);setViewTitle('All enquiries');setFilters({grade:'',board:'',heard:'',from:'',to:'',sort:'latest'})}
 const walkInQueue=walkIns.filter(w=>w.status==='unmatched')
 return <><div className="page-header"><div><div className="eyebrow">ADMISSIONS CRM</div><h1>{viewTitle}</h1><p>Follow each family from their first enquiry through to admission. A direct walk-in is automatically recorded as an enquiry.</p></div></div>
 {walkInQueue.length>0&&<section className="walkin-link-queue"><div className="queue-notice"><span><CalendarCheck size={18}/></span><div><strong>{walkInQueue.length} walk-in form{walkInQueue.length===1?'':'s'} need linking</strong><small>Review each form here. Linked visits remain in the student’s history.</small></div></div><div className="record-list">{walkInQueue.map(w=>{const children=(w.children||[]).map(child=>child.name).filter(Boolean);return <article className="walkin-card" key={w.id}><div className="walkin-head"><div className="walkin-symbol"><CalendarCheck size={18}/></div><div className="walkin-title"><strong>{children.length?`Visit for ${children.join(' & ')}`:'Family visit'}</strong><span>Received {fmtDate(w.submitted)||'Date not recorded'} · {w.fatherName||'Parent not provided'} · {w.parentMobile||'No phone number'}</span></div><span className="badge amber">Needs linking</span></div><div className="walkin-children">{(w.children||[]).map((child,index)=><div className="child-chip" key={index}><span>Child {index+1}</span><strong>{child.name||'Name not provided'}</strong><small>{classLabel(child.grade)} · {child.board||'Board not decided'}</small></div>)}</div><div className="walkin-foot"><span>{(w.heard||[]).join(', ')||'Source not recorded'}</span><button type="button" className="button primary small" onClick={()=>openWalk(w)}>Review and link</button></div></article>})}</div></section>}
 <div className="enquiries-filter-panel">
  <label className="enquiry-search">Find a family<input value={search} onChange={e=>changeFilter(()=>setSearch(e.target.value))} placeholder="Search name, phone, school or note"/></label>
  <label className="quick-stage-filter">Stage<select value={stage} onChange={e=>changeFilter(()=>setStage(e.target.value))}><option value="">All stages</option><option value="__admissions__">All admission stages</option>{[...ADMISSION_STAGES,'New Lead',...CONTACT_STAGES,'Positive',...WALK_IN_STAGES,...LEGACY_WALK_IN_STAGES,'Lost'].map(value=><option key={value}>{value}</option>)}</select></label>
  <label className="quick-sort-filter">Sort by<select value={filters.sort} onChange={e=>changeFilter(()=>setFilters({...filters,sort:e.target.value}))}><option value="latest">Latest enquiry first</option><option value="oldest">Oldest enquiry first</option><option value="followup-early">Earliest follow-up first</option><option value="followup-late">Latest follow-up first</option><option value="name">Student name A-Z</option><option value="class">Class</option><option value="stage">Stage</option></select></label>
  <details className="enquiry-more-filters"><summary>More filters <span>Class, board, source and date</span></summary><div className="enquiry-advanced-filters">
   <label>Class<select value={filters.grade} onChange={e=>changeFilter(()=>setFilters({...filters,grade:e.target.value}))}><option value="">All classes</option>{classes.map(value=><option key={value} value={value}>{classLabel(value)}</option>)}</select></label>
   <label>Board<select value={filters.board} onChange={e=>changeFilter(()=>setFilters({...filters,board:e.target.value}))}><option value="">All boards</option>{boards.map(value=><option key={value}>{value}</option>)}</select></label>
   <label>Contact channel<select value={source} onChange={e=>changeFilter(()=>setSource(e.target.value))}><option value="">All channels</option>{SOURCES.map(value=><option key={value}>{value}</option>)}</select></label>
   <label>How family heard<select value={filters.heard} onChange={e=>changeFilter(()=>setFilters({...filters,heard:e.target.value}))}><option value="">All sources</option>{heardSources.map(value=><option key={value}>{value}</option>)}</select></label>
   <label>From date<input type="date" value={filters.from} onChange={e=>changeFilter(()=>setFilters({...filters,from:e.target.value}))}/></label>
   <label>To date<input type="date" value={filters.to} onChange={e=>changeFilter(()=>setFilters({...filters,to:e.target.value}))}/></label>
  </div></details>
  <button className="enquiry-clear-filters" onClick={clearFilters}>Clear filters</button><span className="toolbar-count">{rows.length} enquiries</span>
 </div>
 {picked.length===2&&<div className="merge-toolbar"><span>Two leads selected. Same student/class required.</span><button className="button primary small" onClick={async()=>{if(await onMerge(picked))setPicked([])}}>Merge selected leads</button><button className="button secondary small" onClick={()=>setPicked([])}>Clear</button></div>}
 <div className="enquiry-record-list">{shownRows.map((student,index)=>{const family=data.families.find(record=>record.id===student.familyId)||{},sequence=page*pageSize+index+1;return <article className="enquiry-record-card" key={student.id} onClick={event=>{if(!event.target.closest('button,select,input'))open?.(student)}}>
  <header className="enquiry-record-card-head"><label className="merge-select"><input aria-label={`Select ${student.name} to merge`} type="checkbox" checked={picked.includes(student.id)} onChange={()=>toggle(student.id)}/><span>{sequence}</span></label><div className="enquiry-record-person"><strong>{student.name}</strong><small>{family.parent||'Family'} · Enquired {fmtDate(student.created)||'—'}</small></div><button type="button" className="button small secondary" onClick={()=>open?.(student)}>Open record</button></header>
  <div className="enquiry-record-fields"><div><span>Class and board</span><strong>{classLabel(student.grade)||'—'} · {student.board||'—'}</strong></div><div><span>Phone number</span><strong>{family.mobile||family.mobile2||'—'}</strong></div><div><span>Referred by</span><strong>{(student.heard||[]).join(', ')||student.source||'—'}</strong></div><div><span>Previous school</span><strong>{student.previousSchool||'—'}</strong></div><div className="enquiry-record-remark"><span>Remark</span><strong>{student.remarks||'—'}</strong></div><div><span>Next follow-up date</span><strong>{student.followUp?fmtDate(student.followUp):student.stage==='All Done'?'All steps complete':'Not scheduled'}</strong></div></div>
  <div className="enquiry-record-stage"><label>Current stage<select title={student.stage} aria-label={`Stage for ${student.name}`} value={student.stage} onChange={event=>onStage(student,event.target.value)}>{stageOptions(student).map(value=><option key={value}>{value}</option>)}</select></label>{student.lossReason&&<small className="table-loss-note">Lost: {student.lossReason}</small>}</div>
 </article>})}{!shownRows.length&&<div className="enquiry-no-results"><strong>No enquiries match these filters</strong><span>Clear the filters or search for a different student.</span></div>}</div>
 {rows.length>0&&<div className="enquiry-pagination"><span>Showing {page*pageSize+1}–{Math.min((page+1)*pageSize,rows.length)} of {rows.length}</span><div><button type="button" className="button secondary small" disabled={page===0} onClick={()=>setPage(value=>Math.max(0,value-1))}>Previous</button><span>Page {page+1} of {pageCount}</span><button type="button" className="button secondary small" disabled={page+1>=pageCount} onClick={()=>setPage(value=>Math.min(pageCount-1,value+1))}>Next</button></div></div>}</>}

export function Followups({students,data,recordCall,open,selectedGroup,setSelectedGroup}){
 const today=localDateISO(),plus=n=>{const d=new Date(`${today}T12:00:00`);d.setDate(d.getDate()+n);return localDateISO(d)}
 const active=students.filter(s=>s.stage!=='Lost')
 const sortDue=rows=>rows.slice().sort((a,b)=>String(a.followUp||'9999').localeCompare(String(b.followUp||'9999'))||String(a.name||'').localeCompare(String(b.name||'')))
 const groups=[['Overdue',sortDue(active.filter(s=>s.followUp<today&&s.followUp))],['Due today',sortDue(active.filter(s=>s.followUp===today))],['Tomorrow',sortDue(active.filter(s=>s.followUp===plus(1)))],['Upcoming · next 7 days',sortDue(active.filter(s=>s.followUp>plus(1)&&s.followUp<=plus(7)))],['Later',sortDue(active.filter(s=>s.followUp>plus(7)))]]
 const selected=groups.find(([name])=>name===selectedGroup)||groups[0]
 return <><div className="page-header"><div><div className="eyebrow">ADMISSIONS CRM</div><h1>Follow-ups</h1><p>Call families in date order. Record the result and next step once.</p></div></div><nav className="followup-periods" aria-label="Follow-ups by date">{groups.map(([name,rows])=><button key={name} type="button" className={selected?.[0]===name?'active':''} onClick={()=>setSelectedGroup(name)}><span>{name}</span><b>{rows.length}</b></button>)}</nav>{selected&&<section className="follow-section"><div className="section-title"><div><h2>{selected[0]}</h2><p>Earliest due first · {selected[1].length} families</p></div></div>{selected[1].length?<div className="followups-register-wrap"><table className="followups-register"><thead><tr><th>Family / Student</th><th>Class</th><th>Phone</th><th>Current stage</th><th>Next follow-up</th><th></th></tr></thead><tbody>{selected[1].map(s=>{const family=data.families.find(f=>f.id===s.familyId)||{},phone=family.mobile||family.mobile2||'';return <tr key={s.id} onClick={event=>{if(!event.target.closest('button,details,a'))open?.(s)}}><td data-label="Family / Student"><strong>{s.name}</strong><small>{family.parent||'Family'}{s.remarks?` · ${s.remarks}`:''}</small></td><td data-label="Class">{classLabel(s.grade)} · {s.board}</td><td data-label="Phone">{phone?<a className="followup-phone" href={`tel:${phone.replace(/[^\d+]/g,'')}`}>{phone}</a>:'—'}</td><td data-label="Current stage"><span className={`badge ${s.stage==='Lost'?'red':'amber'}`}>{s.stage}</span></td><td data-label="Next follow-up">{fmtDate(s.followUp)}</td><td data-label="Action"><button type="button" className="button small primary" onClick={()=>recordCall(s)}>Record call</button></td></tr>})}</tbody></table></div>:<div className="panel followups-empty"><strong>No follow-ups in this date range.</strong><p>Choose another date above, or schedule the next follow-up from a student record.</p></div>}</section>}</>
}

export function SettingsPage({data,update,setPage,addDemoData,removeDemoData,addAcademicYear}){
 const sources=data.settings.heardSources||HEARD_SOURCES
 const years=[...(data.academicYears||[])].sort((a,b)=>String(a.label).localeCompare(String(b.label)))
 const [newSource,setNewSource]=useState('')
 const [newAcademicYear,setNewAcademicYear]=useState(()=>nextAcademicYearLabel(years))
 const [yearError,setYearError]=useState('')
 const changeSource=(index,value)=>update(d=>{
  const current=d.settings.heardSources||[...HEARD_SOURCES],old=current[index],next=value.trim()
  if(!next||current.some((item,i)=>i!==index&&item.toLowerCase()===next.toLowerCase()))return
  current[index]=next;d.settings.heardSources=current
  if(d.settings.referrerSource===old)d.settings.referrerSource=next
 })
 const addSource=()=>{
  const value=newSource.trim()
  if(!value||sources.some(item=>item.toLowerCase()===value.toLowerCase()))return
  update(d=>{d.settings.heardSources=[...(d.settings.heardSources||HEARD_SOURCES),value]})
  setNewSource('')
 }
 const removeSource=index=>{
  const removed=sources[index]
  update(d=>{d.settings.heardSources=(d.settings.heardSources||HEARD_SOURCES).filter((_,i)=>i!==index);if(d.settings.referrerSource===removed)d.settings.referrerSource=''})
 }
 const submitAcademicYear=async event=>{
  event.preventDefault()
  const label=newAcademicYear.trim()
  if(!isValidAcademicYearLabel(label)){setYearError('Enter consecutive years, for example 2028-29.');return}
  if(years.some(year=>year.label===label)){setYearError(`${label} is already configured.`);return}
  setYearError('')
  if(await addAcademicYear(label))setNewAcademicYear(nextAcademicYearLabel([...years,{label}]))
 }
 const currentYearConfigured=years.some(year=>year.label===data.settings.year)
 return <>
  <div className="page-header"><div><div className="eyebrow">ADMISSIONS CRM</div><h1>Settings</h1><p>School settings and the connected capacity source of truth.</p></div></div>
  <section className="panel settings-panel">
   <h2>Academic year</h2>
   <label className="setting-field">Current year
    <select value={data.settings.year} onChange={event=>update(d=>{d.settings.year=event.target.value})}>
     {!currentYearConfigured&&<option value={data.settings.year} disabled>{data.settings.year} (not configured)</option>}
     {years.map(year=><option key={year.id} value={year.label}>{year.label}</option>)}
    </select>
   </label>
   <p>Only configured years can be selected. Add the next year here when it is needed.</p>
   <form className="heard-source-add" onSubmit={submitAcademicYear}>
    <input aria-label="New academic year" value={newAcademicYear} onChange={event=>{setNewAcademicYear(event.target.value);setYearError('')}} placeholder="2028-29" />
    <button type="submit" className="button primary small">Add academic year</button>
   </form>
   {yearError&&<p role="alert" className="enquiry-field-error">{yearError}</p>}
  </section>
  <section className="panel settings-panel"><h2>How families heard about us</h2><p>This one source list is shared by enquiry forms, walk-in forms and dashboard reports.</p><div className="heard-source-settings">{sources.map((source,index)=><div className="heard-source-row" key={`${source}-${index}`}><input aria-label={`Source ${index+1}`} value={source} onChange={event=>changeSource(index,event.target.value)}/><button type="button" className="button danger small" onClick={()=>removeSource(index)}>Remove</button></div>)}</div><form className="heard-source-add" onSubmit={event=>{event.preventDefault();addSource()}}><input value={newSource} onChange={event=>setNewSource(event.target.value)} placeholder="Add a source"/><button className="button primary small">Add source</button></form></section>
  <section className="panel settings-panel"><h2>Targets, seats and admissions</h2><p>These figures are edited once on the class cards and flow into board summaries, group targets and dashboard seats remaining.</p><button className="button primary" onClick={()=>setPage('Capacity Planning')}>Open capacity cards →</button></section>
  <section className="panel settings-panel"><h2>Demo records</h2><p>Practice with sample enquiries, walk-ins and admissions. Demo records are labeled DEMO and can be removed without deleting real records.</p><div className="header-actions"><button type="button" className="button primary" onClick={addDemoData}>Add demo records</button><button type="button" className="button danger" onClick={removeDemoData} disabled={!data.students.some(record=>record.demoRecord)&&!data.walkIns.some(record=>record.demoRecord)}>Delete demo records</button></div></section>
 </>
}