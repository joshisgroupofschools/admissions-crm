import {Copy,GraduationCap,LayoutDashboard,ListTodo,Menu,School} from 'lucide-react'

const NAV_ITEMS=[
  ['Dashboard',LayoutDashboard],
  ['Enquiries & Follow-ups',ListTodo],
  ['Capacity Planning',School],
]

export function AppShell({page,setPage,onOpenRecords,year,years,onYearChange,mobileNav,setMobileNav,saveStatus,onAddEnquiry,onShareEnquiry,onSignOut,schoolName,children,overlays}){
  return <div className="app-shell journal-shell">
    <header className="journal-masthead">
      <div className="journal-topline">
        <div className="journal-identity">
          <a className="journal-brand" href="#dashboard" onClick={event=>{event.preventDefault();setPage('Dashboard')}} aria-label="Vidyaniketan School admissions dashboard">
            <span className="journal-brand-mark"><GraduationCap size={23}/></span>
            <span className="journal-brand-copy"><strong>{schoolName||'Vidyaniketan'}</strong><small>SCHOOL · ADMISSIONS OFFICE</small></span>
          </a>
          <label className="journal-year"><span>ACADEMIC YEAR</span><select aria-label="Academic year" value={year} onChange={event=>onYearChange(event.target.value)}>{!years.some(item=>item.label===year)&&<option value={year}>{year}</option>}{years.map(item=><option key={item.id} value={item.label}>{item.label}</option>)}</select></label>
        </div>
        <button type="button" className="journal-mobile-toggle" aria-label={mobileNav?'Close navigation':'Open navigation'} aria-expanded={mobileNav} onClick={()=>setMobileNav(value=>!value)}><Menu size={19}/></button>
        <div className="journal-actions">
          <span className={`journal-save-state ${saveStatus==='error'?'is-error':''} ${saveStatus==='saving'?'is-saving':''}`} role="status" aria-live="polite"><i/>{saveStatus==='saving'?'Saving…':saveStatus==='error'?'Not saved':'Saved'}</span>
          <button type="button" className="journal-share-button" onClick={onShareEnquiry}><Copy size={15}/> Copy parent link</button>
          {page!=='New Enquiry'&&<button type="button" className="journal-add-button" onClick={onAddEnquiry}><span aria-hidden="true">+</span> New enquiry</button>}
          <button type="button" className="journal-signout" onClick={onSignOut}>Sign out</button>
        </div>
      </div>
      <nav className={`journal-nav ${mobileNav?'is-open':''}`} aria-label="Main navigation">
        {NAV_ITEMS.map(([name,Icon])=><button className={`journal-nav-item ${page===name?'is-active':''}`} key={name} aria-current={page===name?'page':undefined} onClick={()=>{name==='Enquiries & Follow-ups'?onOpenRecords():setPage(name);setMobileNav(false)}}><Icon size={16}/><span>{name}</span></button>)}
      </nav>
      {mobileNav&&<button type="button" className="journal-nav-scrim" aria-label="Close navigation" onClick={()=>setMobileNav(false)}/>}
    </header>
    <main className="main-area journal-main">{children}</main>
    {overlays}
  </div>
}
