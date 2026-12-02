export function isValidAcademicYearLabel(value){
  const match=String(value||'').trim().match(/^(\d{4})-(\d{2})$/)
  return Boolean(match&&String((Number(match[1])+1)%100).padStart(2,'0')===match[2])
}

export function nextAcademicYearLabel(years=[]){
  const latest=(years||[]).map(row=>Number(String(row.label||'').slice(0,4))).filter(Number.isInteger).reduce((max,value)=>Math.max(max,value),0)
  const start=(latest||new Date().getFullYear())+1
  return `${start}-${String((start+1)%100).padStart(2,'0')}`
}
