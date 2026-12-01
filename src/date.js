export const fmtDate=d=>{
 if(!d)return'—'
 const value=String(d).trim(),dateOnly=value.match(/^\d{4}-\d{2}-\d{2}/)?.[0]
 const parsed=dateOnly?new Date(`${dateOnly}T00:00:00`):new Date(value)
 return Number.isNaN(parsed.getTime())?'—':parsed.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})
}
