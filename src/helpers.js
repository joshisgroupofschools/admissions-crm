import { dataService } from './services/dataService'
export const getInitial=()=>dataService.load()
export const fmtDate=d=>d?new Date(`${d}T00:00:00`).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'—'
export const classLabel=grade=>({PG:'Playgroup','PG-2':'Playgroup (Shift 2)','Nursery-2':'Nursery (Shift 2)','E.Jr':'Euro Junior (LKG)','E.Jr-2':'Euro Junior (LKG, Shift 2)','E.Sr':'Euro Senior (UKG)','E.Sr-2':'Euro Senior (UKG, Shift 2)'}[grade]||grade)
export const initials=s=>s?.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase()||'NA'
