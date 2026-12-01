import {useMemo,useState} from 'react'
import {ArrowDownRight,CalendarDays,CalendarRange,CheckCircle2,ChevronRight,ClipboardCheck,Clock3,GraduationCap,Target,Users} from 'lucide-react'
import {BOARDS,CLASSES,FORMALITY_STAGES,GROUPS,HEARD_SOURCES,SOURCES,formalitiesStage,normalizeBoard,normalizeGroupName,isAdmissionStage} from './data'
import {localDateISO} from './data'
import {capacityByGroup} from './calculations/capacity'
import {CAPACITY_GROUPS,capacityRows} from './capacityData'
import {classLabel} from './helpers'

const today=()=>localDateISO()
const addDays=(date,amount)=>{const d=new Date(`${date}T12:00:00`);d.setDate(d.getDate()+amount);return localDateISO(d)}
const isOpen=s=>s.stage!=='Lost'
const heardBy=(student,families)=>{const direct=student.heard;if(Array.isArray(direct)&&direct.length)return direct;return families.find(f=>f.id===student.familyId)?.heard||[]}
const money=n=>Number(n||0).toLocaleString('en-IN')
const ratio=(a,b)=>b?Math.round(a/b*100):0

function SortHead({children,sortKey,sort,setSort,className=''}){return <th className={className}><button type="button" className="dashboard-sort" onClick={()=>setSort({key:sortKey,dir:sort.key===sortKey&&sort.dir==='asc'?'desc':'asc'})}>{children}{sort.key===sortKey&&<span aria-hidden="true">{sort.dir==='asc'?' ↑':' ↓'}</span>}</button></th>}
function Progress({value}){return <span className="dashboard-progress"><i style={{width:`${Math.min(100,Math.max(0,value))}%`}}/></span>}
function MetricButton({label,value,sub,onClick,tone='',icon:Icon}){return <button type="button" className={`dashboard-metric ${tone}`} onClick={onClick}><span className="dashboard-metric-label">{Icon&&<Icon size={15} aria-hidden="true"/>}{label}</span><strong>{money(value)}</strong>{sub&&<small>{sub}</small>}</button>}
function ModalShell({title,subtitle,onClose,children}){return <div className="dashboard-modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><section className="dashboard-modal" role="dialog" aria-modal="true" aria-label={title}><header><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div><button type="button" onClick={onClose} aria-label="Close">×</button></header>{children}</section></div>}

function GroupPerformance({data,students,openEnquiries}){
 const [active,setActive]=useState(''),[sort,setSort]=useState({key:'order',dir:'asc'})
 const rows=GROUPS.map((name,order)=>{const group=CAPACITY_GROUPS.find(g=>normalizeGroupName(g.name)===normalizeGroupName(name)),c=capacityByGroup(data,name);return{...c,name,id:group?.id||'',group,order,required:c.admissionsYetToGet,achievement:ratio(c.admissionsDone,c.projectedAdmissionsNeeded)}})
 const sorted=[...rows].sort((a,b)=>{const direction=sort.dir==='asc'?1:-1;return typeof a[sort.key]==='string'?a[sort.key].localeCompare(b[sort.key])*direction:(Number(a[sort.key]||0)-Number(b[sort.key]||0))*direction})
 const selected=rows.find(x=>x.name===active)
 const getRecords=grade=>students.filter(s=>{
  if(normalizeBoard(s.board)!==normalizeBoard(selected?.group?.board)||!s.groups?.some(g=>normalizeGroupName(g)===normalizeGroupName(active)))return false
  if(/^SSC \d+$/.test(grade)||/^CBSE \d+$/.test(grade))return s.grade===`Grade ${grade.match(/\d+$/)[0]}`
  if(selected?.id==='eurokids'&&grade==='E.Jr')return ['E.Jr','LKG'].includes(s.grade)
  if(selected?.id==='eurokids'&&grade==='E.Sr')return ['E.Sr','UKG'].includes(s.grade)
  if(selected?.id==='ssc-kg'&&grade==='LKG')return ['LKG','E.Jr'].includes(s.grade)
  if(selected?.id==='ssc-kg'&&grade==='UKG')return ['UKG','E.Sr'].includes(s.grade)
  return s.grade===grade
 })
 return <>
  <div className="dashboard-table-wrap"><table className="dashboard-table"><thead><tr><th>Group</th><SortHead sortKey="sections" {...{sort,setSort}}>Sections</SortHead><SortHead sortKey="capacity" {...{sort,setSort}}>Total Capacity</SortHead><SortHead sortKey="projectedAdmissionsNeeded" {...{sort,setSort}}>Admission Target</SortHead><SortHead sortKey="admissionsDone" {...{sort,setSort}}>Admissions Received</SortHead><SortHead sortKey="required" {...{sort,setSort}}>Admissions Required</SortHead><SortHead sortKey="achievement" {...{sort,setSort}}>Achievement</SortHead><th>Progress</th></tr></thead><tbody>{sorted.map(r=>{const required=r.admissionsYetToGet,achievement=ratio(r.admissionsDone,r.projectedAdmissionsNeeded);return <tr key={r.id} className="dashboard-click-row" onClick={()=>setActive(r.name)} tabIndex="0" onKeyDown={e=>e.key==='Enter'&&setActive(r.name)}><th scope="row" data-label="Group">{r.name}<ChevronRight size={14}/></th><td data-label="Sections">{money(r.sections)}</td><td data-label="Total capacity">{money(r.capacity)}</td><td data-label="Admission target">{money(r.projectedAdmissionsNeeded)}</td><td data-label="Admissions received">{money(r.admissionsDone)}</td><td data-label="Admissions required">{money(required)}</td><td data-label="Achievement">{achievement}%</td><td data-label="Progress"><Progress value={achievement}/></td></tr>})}<tr className="dashboard-total"><th>Grand total</th>{[['sections','Sections'],['capacity','Total capacity'],['projectedAdmissionsNeeded','Admission target'],['admissionsDone','Admissions received'],['admissionsYetToGet','Admissions required']].map(([k,label])=><td key={k} data-label={label}>{money(rows.reduce((s,r)=>s+Number(r[k]||0),0))}</td>)}<td>{ratio(rows.reduce((s,r)=>s+r.admissionsDone,0),rows.reduce((s,r)=>s+r.projectedAdmissionsNeeded,0))}%</td><td><Progress value={ratio(rows.reduce((s,r)=>s+r.admissionsDone,0),rows.reduce((s,r)=>s+r.projectedAdmissionsNeeded,0))}/></td></tr></tbody></table></div>
  {selected&&<ModalShell title={`${active} group performance`} subtitle="Select a class to open its records in All Enquiries." onClose={()=>setActive('')}><div className="dashboard-modal-table-wrap"><table className="dashboard-table"><thead><tr><th>Class</th><th>Sections</th><th>Total Capacity</th><th>Admission Target</th><th>Admissions Received</th><th>Admissions Required</th></tr></thead><tbody>{capacityRows(data,selected.id).map(row=>{const records=getRecords(row.name);return <tr className="dashboard-click-row" key={row.name} onClick={()=>{setActive('');openEnquiries({title:`${active} / ${classLabel(row.name)}`,recordIds:records.map(student=>student.id)})}}><th data-label="Class">{classLabel(row.name)}<ChevronRight size={14}/></th><td data-label="Sections">{money(row.rooms)}</td><td data-label="Total capacity">{money(row.capacity)}</td><td data-label="Admission target">{money(row.admissionsNeeded)}</td><td data-label="Admissions received">{money(row.admissionsGot)}</td><td data-label="Admissions required">{money(row.admissionsYet)}</td></tr>})}</tbody></table></div></ModalShell>}
 </>
}

const CLASS_PERFORMANCE=[
 {label:'Playgroup',streams:[['SSC KG','PG','SSC',['PG']],['EUROKIDS','PG','EuroKids',['PG']],['EUROKIDS','PG-2','EuroKids',['PG-2']]]},
 {label:'Nursery',streams:[['SSC KG','Nursery','SSC',['Nursery']],['EUROKIDS','Nursery','EuroKids',['Nursery']],['EUROKIDS','Nursery-2','EuroKids',['Nursery-2']]]},
 {label:'LKG',streams:[['SSC KG','LKG','SSC',['LKG']],['EUROKIDS','E.Jr','EuroKids',['E.Jr','LKG']],['EUROKIDS','E.Jr-2','EuroKids',['E.Jr-2']]]},
 {label:'UKG',streams:[['SSC KG','UKG','SSC',['UKG']],['EUROKIDS','E.Sr','EuroKids',['E.Sr','UKG']],['EUROKIDS','E.Sr-2','EuroKids',['E.Sr-2']]]},
 ...Array.from({length:10},(_,i)=>{const n=i+1;return{label:`Grade ${n}`,streams:[[`SSC ${n<=5?'1-5':'6-10'}`,`SSC ${n}`,'SSC',[`Grade ${n}`]],[`CBSE ${n<=5?'1-5':'6-10'}`,`CBSE ${n}`,'CBSE',[`Grade ${n}`]]]}}),
]
function ClassPerformance({data,students,openEnquiries}){
 const [active,setActive]=useState(null),[sort,setSort]=useState({key:'order',dir:'asc'})
 const readStream=spec=>{const group=CAPACITY_GROUPS.find(x=>x.name===spec[0]),row=group&&capacityRows(data,group.id).find(x=>x.name===spec[1]);return{group,row,board:spec[2],grades:spec[3],records:students.filter(s=>normalizeBoard(s.board)===normalizeBoard(spec[2])&&spec[3].includes(s.grade))}}
 const aggregate=streams=>streams.map(readStream).reduce((a,x)=>({capacity:a.capacity+Number(x.row?.capacity||0),sections:a.sections+Number(x.row?.rooms||0),received:a.received+Number(x.row?.admissionsGot||0),target:a.target+Number(x.row?.admissionsNeeded||0),required:a.required+Number(x.row?.admissionsYet||0)}),{capacity:0,sections:0,received:0,target:0,required:0})
 const sorted=[...CLASS_PERFORMANCE].map((item,order)=>({...item,order,...aggregate(item.streams)})).map(r=>({...r,achievement:ratio(r.received,r.target)})).sort((a,b)=>{const d=sort.dir==='asc'?1:-1;return typeof a[sort.key]==='string'?a[sort.key].localeCompare(b[sort.key])*d:(a[sort.key]-b[sort.key])*d})
 const opened=CLASS_PERFORMANCE.find(x=>x.label===active)
 return <>
  <div className="dashboard-table-wrap"><table className="dashboard-table"><thead><tr><SortHead sortKey="label" {...{sort,setSort}}>Class</SortHead><SortHead sortKey="sections" {...{sort,setSort}}>Sections</SortHead><SortHead sortKey="capacity" {...{sort,setSort}}>Total Capacity</SortHead><SortHead sortKey="target" {...{sort,setSort}}>Admission Target</SortHead><SortHead sortKey="received" {...{sort,setSort}}>Admissions Received</SortHead><SortHead sortKey="required" {...{sort,setSort}}>Admissions Required</SortHead><SortHead sortKey="achievement" {...{sort,setSort}}>Achievement</SortHead><th>Progress</th></tr></thead><tbody>{sorted.map(r=>{const achievement=ratio(r.received,r.target);return <tr key={r.label} className="dashboard-click-row" onClick={()=>setActive(r.label)} tabIndex="0" onKeyDown={e=>e.key==='Enter'&&setActive(r.label)}><th data-label="Class">{r.label}<ChevronRight size={14}/></th><td data-label="Sections">{money(r.sections)}</td><td data-label="Total capacity">{money(r.capacity)}</td><td data-label="Admission target">{money(r.target)}</td><td data-label="Admissions received">{money(r.received)}</td><td data-label="Admissions required">{money(r.required)}</td><td data-label="Achievement">{achievement}%</td><td data-label="Progress"><Progress value={achievement}/></td></tr>})}</tbody></table></div>
  {opened&&<ModalShell title={`${opened.label} class performance`} subtitle="SSC, CBSE and EuroKids figures stay separate. Open a stream’s records in All Enquiries." onClose={()=>setActive(null)}><div className="dashboard-stream-list">{opened.streams.map((spec,i)=>{const x=readStream(spec),r=x.row||{},label=spec[0]==='EUROKIDS'?`EuroKids ${classLabel(spec[1])}`:`${spec[2]} ${opened.label}`;return <button key={`${spec[0]}-${spec[1]}-${i}`} onClick={()=>{setActive(null);openEnquiries({title:`${opened.label} / ${label}`,recordIds:x.records.map(student=>student.id)})}}><span><strong>{label}</strong><small>{x.records.length} matching student records</small></span><span className="dashboard-stream-stats"><strong>{money(r.admissionsGot)} received · {money(r.admissionsYet)} required</strong><small>{money(r.rooms)} sections · capacity {money(r.capacity)}</small></span><ChevronRight size={17}/></button>})}</div></ModalShell>}
 </>
}

export function Dashboard({data,filtered,filters,setFilters,openEnquiries,openFollowups,setPage}){
 const [performanceView,setPerformanceView]=useState('groups')
 const {students,settings}=data
 const yearKey=value=>String(value||'').replace(/[–—−]/g,'-').replace(/\s/g,'')
 const currentAdmissionIds=new Set((data.admissions||[]).filter(a=>yearKey(a.academicYear)===yearKey(settings.year)).map(a=>a.studentId))
 const formTaken=filtered.filter(s=>isAdmissionStage(s.stage)&&currentAdmissionIds.has(s.id))
 const confirmed=formTaken.filter(s=>s.stage==='All Done')
 const newLeads=filtered.filter(s=>s.stage==='New Lead'||s.stage==='Not Contacted'||s.stage==='Contacted - Not Contacted')
 const todayKey=today(),tomorrow=addDays(todayKey,1),next=addDays(todayKey,7)
 const due=filtered.filter(s=>s.followUp===todayKey&&isOpen(s)),overdue=filtered.filter(s=>s.followUp<todayKey&&s.followUp&&isOpen(s)),tomorrowRows=filtered.filter(s=>s.followUp===tomorrow&&isOpen(s)),upcoming=filtered.filter(s=>s.followUp>tomorrow&&s.followUp<=next&&isOpen(s))
 const walkStudents=w=>students.filter(s=>s.walkInId===w.id||(w.studentIds||[]).includes(s.id))
 const matchesWalkRecord=s=>(!filters.board||normalizeBoard(s.board)===normalizeBoard(filters.board))&&(!filters.grade||s.grade===filters.grade)&&(!filters.group||s.groups?.some(g=>normalizeGroupName(g)===normalizeGroupName(filters.group)))
 const walks=(data.walkIns||[]).filter(w=>{if(filters.from&&w.submitted<filters.from)return false;if(filters.to&&w.submitted>filters.to)return false;return !(filters.board||filters.grade||filters.group)||walkStudents(w).some(matchesWalkRecord)})
 const walkPositive=walks.filter(w=>w.outcome==='Positive'),walkNegative=walks.filter(w=>String(w.outcome||'').startsWith('Negative')||['Fees Concern','Other Issue'].includes(w.outcome)),walkPending=walks.filter(w=>w.outcome!=='Positive'&&!String(w.outcome||'').startsWith('Negative')&&!['Fees Concern','Other Issue'].includes(w.outcome))
 const lost=filtered.filter(s=>s.stage==='Lost')
 const annualGroups=GROUPS.filter(g=>!filters.board||CAPACITY_GROUPS.find(x=>x.name===g)?.board===normalizeBoard(filters.board)).filter(g=>!filters.group||normalizeGroupName(g)===normalizeGroupName(filters.group))
 const rowMatchesClass=(group,row)=>{if(!filters.grade)return true;if(/^Grade (\d+)$/.test(filters.grade))return row.name===`${group.board} ${filters.grade.match(/\d+$/)[0]}`;if(group.id==='ssc-kg'&&row.name==='LKG')return['LKG','E.Jr'].includes(filters.grade);if(group.id==='ssc-kg'&&row.name==='UKG')return['UKG','E.Sr'].includes(filters.grade);if(group.id==='eurokids'&&row.name==='E.Jr')return['LKG','E.Jr'].includes(filters.grade);if(group.id==='eurokids'&&row.name==='E.Sr')return['UKG','E.Sr'].includes(filters.grade);return row.name===filters.grade}
 const annualRows=annualGroups.flatMap(name=>{const group=CAPACITY_GROUPS.find(x=>x.name===name);return group?capacityRows(data,group.id).filter(row=>rowMatchesClass(group,row)):[]})
 const annualAdmissionsYet=annualRows.reduce((sum,row)=>sum+Number(row.admissionsYet||0),0)
 const capacityTarget=annualRows.reduce((sum,row)=>sum+Number(row.admissionsNeeded||0),0)
 const capacityReceived=annualRows.reduce((sum,row)=>sum+Number(row.admissionsGot||0),0)
 const achievement=ratio(capacityReceived,capacityTarget)
 const filterInitial={from:'',to:'',board:'',grade:'',group:''}
 const sourceRecords=src=>filtered.filter(s=>heardBy(s,data.families).includes(src))
 const channelRecords=channel=>filtered.filter(s=>(s.source||'')===channel)
 const formalBuckets=useMemo(()=>FORMALITY_STAGES.map(title=>({title,records:formTaken.filter(s=>formalitiesStage(s)===title)})),[formTaken])
 const allSources=settings.heardSources||HEARD_SOURCES
 const maxSource=Math.max(1,...allSources.map(s=>sourceRecords(s).length)),maxChannel=Math.max(1,...SOURCES.map(s=>channelRecords(s).length))
 const totalWalkinLeads=[...new Map(walks.flatMap(walkStudents).filter(matchesWalkRecord).map(s=>[s.id,s])).values()]
 const walkinAdmissionCount=totalWalkinLeads.filter(s=>currentAdmissionIds.has(s.id)&&isAdmissionStage(s.stage)).length
 const totalEnquiriesUnique=new Set(filtered.map(s=>s.id)).size
 const rates={enquiryWalkin:ratio(totalWalkinLeads.length,totalEnquiriesUnique),walkinAdmission:ratio(walkinAdmissionCount,totalWalkinLeads.length),overall:ratio(formTaken.length,totalEnquiriesUnique)}

 return <div className="dashboard-command">
  <div className="dashboard-command-header dashboard-welcome"><div className="dashboard-welcome-copy"><span className="dashboard-welcome-label">SCHOOL ADMISSIONS</span><h1>Admissions at a glance</h1><p>Enquiries, visits and next steps, all together.</p></div><button type="button" className="dashboard-guide-link" onClick={()=>setPage('How to use')}>How to use the CRM <ChevronRight size={15}/></button></div>
  <details className="dashboard-filters"><summary><span>Filters</span><small>Optional · narrow the dashboard by date, board, class or group</small></summary><div className="dashboard-filter-fields"><label>From date<input type="date" value={filters.from} onChange={e=>setFilters({...filters,from:e.target.value})}/></label><label>To date<input type="date" value={filters.to} onChange={e=>setFilters({...filters,to:e.target.value})}/></label><label>Board<select value={filters.board} onChange={e=>setFilters({...filters,board:e.target.value})}><option value="">All boards</option>{BOARDS.map(x=><option key={x}>{x}</option>)}</select></label><label>Class<select value={filters.grade} onChange={e=>setFilters({...filters,grade:e.target.value})}><option value="">All classes</option>{CLASSES.map(x=><option key={x}>{x}</option>)}</select></label><label>Group<select value={filters.group} onChange={e=>setFilters({...filters,group:e.target.value})}><option value="">All groups</option>{GROUPS.map(x=><option key={x}>{x}</option>)}</select></label><button type="button" onClick={()=>setFilters(filterInitial)}>Reset filters</button></div></details>

  <section className="dashboard-followups" aria-label="Follow-up work"><div className="dashboard-followups-heading"><strong>Who needs a follow-up?</strong><span>{overdue.length+due.length+tomorrowRows.length+upcoming.length?`${overdue.length+due.length+tomorrowRows.length+upcoming.length} families need attention soon`:'You’re all caught up. New reminders will appear here.'}</span></div>{[["Overdue",overdue,'red',Clock3,'Overdue'],['Today',due,'amber',CalendarDays,'Due today'],['Tomorrow',tomorrowRows,'',CalendarDays,'Tomorrow'],['Next 7 days',upcoming,'',CalendarRange,'Upcoming · next 7 days']].map(([label,records,tone,Icon,section])=><button key={label} className={tone} onClick={()=>openFollowups(section)}><span className="dashboard-followup-label"><Icon size={14} aria-hidden="true"/>{label}</span><b>{money(records.length)}</b></button>)}</section>

  <section className="dashboard-overview"><div className="dashboard-section-heading"><h2>A quick look at the school</h2><span>See new families, visits and places still to fill.</span></div><div className="dashboard-metric-grid">
   <MetricButton icon={Users} label="Total Enquiries" value={filtered.length} sub={`${newLeads.length} ready for first contact`} onClick={()=>openEnquiries({title:'Total enquiries',recordIds:filtered.map(student=>student.id)})}/>
   <MetricButton icon={ClipboardCheck} label="Walk-in Enquiries" value={totalWalkinLeads.length} sub={`${walks.length} visit forms · ${walkPositive.length} positive · ${walkNegative.length} negative · ${walkPending.length} pending`} onClick={()=>openEnquiries({title:'Walk-in enquiries',recordIds:totalWalkinLeads.map(student=>student.id)})}/>
   <MetricButton icon={GraduationCap} label="Admissions in progress" value={formTaken.length} sub="From admission form taken onward" onClick={()=>openEnquiries({title:'Admissions in progress',recordIds:formTaken.map(student=>student.id)})} tone="green"/>
   <MetricButton icon={CheckCircle2} label="Admissions completed" value={confirmed.length} sub="Families who completed all steps" onClick={()=>openEnquiries({title:'Admissions completed',recordIds:confirmed.map(student=>student.id)})} tone="green"/>
   <MetricButton icon={Target} label="Admissions still needed" value={annualAdmissionsYet} sub="Based on current group capacity" onClick={()=>setPage('Capacity Planning')} tone="amber"/>
   <MetricButton icon={ArrowDownRight} label="Closed as lost" value={lost.length} sub="Families who chose not to proceed" onClick={()=>openEnquiries({title:'Closed as lost',recordIds:lost.map(student=>student.id)})} tone="red"/>
  </div></section>

  <section className="dashboard-target"><div><b>Progress toward the school goal</b><span>{money(capacityReceived)} of {money(capacityTarget)} admissions received</span></div><strong>{achievement}%</strong><Progress value={achievement}/></section>
  <div className="dashboard-mini-rates"><span>Enquiry → walk-in <b>{rates.enquiryWalkin}%</b></span><span>Walk-in → admission <b>{rates.walkinAdmission}%</b></span><span>Overall admission conversion <b>{rates.overall}%</b></span></div>

  <section className="dashboard-pipeline"><div className="dashboard-section-heading"><h2>The admission journey</h2><span>Follow each family from form to completion.</span></div><div className="dashboard-pipeline-stages">{formalBuckets.map((bucket,i)=><button key={bucket.title} onClick={()=>openEnquiries({title:bucket.title,recordIds:bucket.records.map(student=>student.id)})}><span className="dashboard-pipeline-step">{i+1}</span><span className="dashboard-pipeline-stage-title">{bucket.title}</span><b>{money(bucket.records.length)}</b></button>)}</div></section>

  <div className="dashboard-middle-grid"><section className="dashboard-panel dashboard-performance"><div className="dashboard-section-heading dashboard-performance-heading"><div><h2>Admissions performance</h2><span>Switch between school groups and class figures.</span></div><div className="dashboard-performance-switch" role="tablist" aria-label="Performance view"><button type="button" role="tab" aria-selected={performanceView==='groups'} className={performanceView==='groups'?'active':''} onClick={()=>setPerformanceView('groups')}>Groups</button><button type="button" role="tab" aria-selected={performanceView==='classes'} className={performanceView==='classes'?'active':''} onClick={()=>setPerformanceView('classes')}>Classes</button></div></div>{performanceView==='groups'?<GroupPerformance data={data} students={students} openEnquiries={openEnquiries}/>:<ClassPerformance data={data} students={students} openEnquiries={openEnquiries}/>}</section>
   <section className="dashboard-panel dashboard-marketing"><div className="dashboard-section-heading"><h2>How families find us</h2><span>Learn which messages and connections are reaching families.</span></div><div className="dashboard-marketing-grid"><div className="dashboard-marketing-panel"><h3>How families heard about us</h3><p>Families may choose more than one source.</p>{allSources.map(src=>{const records=sourceRecords(src),value=records.length;return <div className="dashboard-marketing-row" key={src}><button onClick={()=>openEnquiries({title:`${src} enquiries`,recordIds:records.map(student=>student.id)})}><span>{src}</span><b>{money(value)}</b></button><Progress value={Math.round(value/maxSource*100)}/></div>})}</div>
    <div className="dashboard-marketing-panel"><h3>Contact channels</h3><p>How each enquiry first reached the school.</p>{SOURCES.map(channel=>{const records=channelRecords(channel),value=records.length;return <div className="dashboard-marketing-row" key={channel}><button onClick={()=>openEnquiries({title:`${channel} enquiries`,recordIds:records.map(student=>student.id)})}><span>{channel}</span><b>{money(value)} <small>{ratio(value,filtered.length)}%</small></b></button><Progress value={Math.round(value/maxChannel*100)}/></div>})}</div></div></section></div>
 </div>
}
