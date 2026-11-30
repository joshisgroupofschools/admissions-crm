import {ArrowRight, BookOpen, ClipboardCheck, GraduationCap, LayoutDashboard, ListTodo, Menu, Settings, Users} from 'lucide-react'

const NAV_ITEMS=[
  ['Dashboard',LayoutDashboard],
  ['All Enquiries',Users],
  ['Walk-ins',ClipboardCheck],
  ['Follow-ups',ListTodo],
  ['Capacity Planning',Users],
  ['How to use',BookOpen],
  ['Settings',Settings],
]

export function AppShell({page,setPage,year,mobileNav,setMobileNav,saveStatus,onAddEnquiry,onSignOut,children,overlays}){
  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav?'open':''}`} aria-label="Main navigation">
      <div className="brand"><div className="brand-mark"><GraduationCap size={22}/></div><div><strong>Vidyaniketan School</strong><span>ADMISSIONS</span></div></div>
      <div className="school-year">Academic year {year}</div>
      <div className="nav-label">MENU</div>
      <nav>{NAV_ITEMS.map(([name,Icon])=><button className={`nav-item ${page===name?'active':''}`} key={name} aria-current={page===name?'page':undefined} onClick={()=>{setPage(name);setMobileNav(false)}}><Icon size={18}/><span>{name}</span></button>)}</nav>
      <div className="nav-help"><strong>Need a hand?</strong><span>Open the simple step-by-step guide.</span><button type="button" onClick={()=>{setPage('How to use');setMobileNav(false)}}>How to use the CRM <ArrowRight size={13}/></button></div>
    </aside>
    {mobileNav&&<button type="button" className="mobile-nav-scrim" aria-label="Close navigation menu" onClick={()=>setMobileNav(false)}/>}
    <main className="main-area">
      <header className="topbar">
        <button type="button" className="mobile-menu" aria-label="Open menu" aria-expanded={mobileNav} onClick={()=>setMobileNav(value=>!value)}><Menu size={19}/></button>
        <div className="topbar-page-name">{page==='New Enquiry'?'New enquiry':page}</div>
        <div className="top-actions">
          <span className={`saved ${saveStatus==='error'?'save-failed':''} ${saveStatus==='saving'?'save-in-progress':''}`} role="status" aria-live="polite"><i/>{saveStatus==='saving'?'Saving…':saveStatus==='error'?'Not saved':'All changes saved'}</span>
          {page!=='New Enquiry'&&<button type="button" className="button primary topbar-add-enquiry" onClick={onAddEnquiry}>+ Add enquiry</button>}
          <button type="button" className="button small secondary" onClick={onSignOut}>Sign out</button>
        </div>
      </header>
      {children}
    </main>
    {overlays}
  </div>
}
