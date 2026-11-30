import {ArrowRight,BookOpen,CalendarClock,CheckCircle2,ClipboardList,GraduationCap,MessageSquareText,UserPlus} from 'lucide-react'

const steps=[
 {icon:UserPlus,title:'Start with one enquiry',body:'Add the parent and phone number, then add each child with their class and board. Siblings stay under the same family, with a separate record for each child.',next:'Add the first remark and follow-up date before saving. If the family came directly to school, choose Direct Walk-in as the contact channel.'},
 {icon:MessageSquareText,title:'Record every contact',body:'Open the child’s record and choose the contact result: Seems Positive, Seems Negative, Undecided, Not Answering or Not Contacted.',next:'After each contact, add a remark and the next follow-up date. Keep using the same enquiry while the family is deciding.'},
 {icon:ClipboardList,title:'Record the school visit',body:'When the family visits, set the walk-in result: Positive, Pending, Not Interested, Fees Concern, Long Distance Concern or Other Reason. Every walk-in belongs to an enquiry; an enquiry does not have to become a walk-in.',next:'Add a remark and next date for positive or pending families and families with concerns. Not Interested is marked Lost; choose a reason and add a remark. A next date is not needed for Lost.'},
 {icon:GraduationCap,title:'Move admitted students through the forms',body:'After a positive visit, move the child through: Admission Form Taken → Admission Form Returned → ERP & Fees Assigned → Documents Pending → All Done.',next:'The admission is counted once at Form Taken. Until All Done, each step needs a remark and next follow-up date. All Done closes follow-ups.'},
 {icon:CalendarClock,title:'Work from the follow-up list',body:'Open Follow-ups and choose Overdue, Due today, Tomorrow or another date group. Work from the earliest items first.',next:'Click Log follow-up, record what happened and choose the next date. The old remark stays in the student history.'},
 {icon:CheckCircle2,title:'Use the dashboard and capacity plan',body:'The dashboard gives the day’s enquiries, visits, admissions and follow-ups. Switch between Groups and Classes to see performance.',next:'Capacity Planning shows the school’s year-by-year plan. Use it to review available seats, admissions received and remaining needs.'},
]

export function HowTo({setPage}){
 return <main className="howto-page">
  <header className="howto-welcome"><div className="howto-icon"><BookOpen size={25}/></div><div><p className="howto-eyebrow">A SIMPLE GUIDE FOR THE ADMISSIONS DESK</p><h1>One family, one clear next step.</h1><p>Start with an enquiry. Keep a note of every conversation. The screen will show you what to do next.</p></div><button type="button" className="button primary" onClick={()=>document.dispatchEvent(new Event('open-enquiry'))}>Add an enquiry <ArrowRight size={16}/></button></header>
  <section className="howto-steps" aria-labelledby="howto-flow-title"><div className="howto-section-heading"><div><span>THE EVERYDAY PROCESS</span><h2 id="howto-flow-title">From first hello to all done</h2></div><small>Follow these steps in order. Each child has their own progress.</small></div>
   {steps.map((step,index)=>{const Icon=step.icon;return <article className="howto-step" key={step.title}><div className="howto-step-number">{index+1}<Icon size={17}/></div><div className="howto-step-copy"><h3>{step.title}</h3><p>{step.body}</p><div className="howto-next"><strong>What to do next</strong><span>{step.next}</span></div></div></article>})}
  </section>
  <section className="howto-scenarios"><div className="howto-section-heading"><div><span>WHEN SOMETHING DIFFERENT HAPPENS</span><h2>Common situations</h2></div></div><div className="howto-scenario-grid">
   <article><h3>A family has more than one child</h3><p>Add every child to the same enquiry. Each child gets their own class, board and admission progress under the family.</p></article>
   <article><h3>They are not ready to decide</h3><p>Choose Undecided or Not Answering. Write what happened and set the next follow-up date. The enquiry stays open.</p></article>
   <article><h3>They have a fee or distance concern</h3><p>Record the matching walk-in result, add your remark and set a date to check back. These concerns stay open.</p></article>
   <article><h3>They do not want admission</h3><p>Choose Not Interested, select the reason and write a remark. The record moves to Lost and no follow-up date is needed.</p></article>
   <article><h3>Where do the source questions go?</h3><p>“How the family heard about us” can have several answers. “Contact channel” is how they reached the school: call, SMS, WhatsApp, social media, reference or direct walk-in. The dashboard reports these separately.</p></article>
   <article><h3>Practising with sample records?</h3><p>Open Settings → Demo records → Delete demo records. Only records marked DEMO are removed.</p></article>
  </div></section>
  <section className="howto-quick"><div><h2>Need to find something?</h2><p>Go straight to the work you need to do.</p></div><div className="howto-quick-actions"><button className="button secondary" onClick={()=>setPage('All Enquiries')}>Find an enquiry</button><button className="button secondary" onClick={()=>setPage('Follow-ups')}>See follow-ups</button><button className="button secondary" onClick={()=>setPage('Capacity Planning')}>View capacity plan</button></div></section>
 </main>
}
