export const fmtDate=d=>{
 if(!d)return'—'
 const value=String(d).trim(),dateOnly=value.match(/^\d{4}-\d{2}-\d{2}/)?.[0]
 const parsed=dateOnly?new Date(`${dateOnly}T00:00:00`):new Date(value)
 return Number.isNaN(parsed.getTime())?'—':parsed.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})
}

export function toISODate(value){
 if(!value)return ''
 const text=String(value).trim()
 let match=text.match(/^(\d{4})-(\d{2})-(\d{2})$/)
 if(match){const date=new Date(+match[1],+match[2]-1,+match[3]);return date.getFullYear()===+match[1]&&date.getMonth()===+match[2]-1&&date.getDate()===+match[3]?`${match[1]}-${match[2]}-${match[3]}`:''}
 match=text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
 if(!match)return ''
 const day=+match[1],month=+match[2],year=+match[3],date=new Date(year,month-1,day)
 return date.getFullYear()===year&&date.getMonth()===month-1&&date.getDate()===day?`${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`:''
}
export function displayDob(value){const iso=toISODate(value);return iso?`${iso.slice(8,10)}/${iso.slice(5,7)}/${iso.slice(0,4)}`:String(value||'')}
export function maskDobInput(value){const digits=String(value||'').replace(/\D/g,'').slice(0,8);return digits.length<=2?digits:digits.length<=4?`${digits.slice(0,2)}/${digits.slice(2)}`:`${digits.slice(0,2)}/${digits.slice(2,4)}/${digits.slice(4)}`}
export function ageOn(value,asOf){
 const iso=toISODate(value);if(!iso)return ''
 const [y,m,d]=iso.split('-').map(Number),[ty,tm,td]=asOf.split('-').map(Number)
 if(iso>asOf)return ''
 let years=ty-y,months=tm-m,days=td-d
 if(days<0){months--;const prev=new Date(ty,tm-1,0);days+=prev.getDate()}
 if(months<0){years--;months+=12}
 return `${years}y ${months}m ${days}d`
}
