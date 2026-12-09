const sortStates={
  latest:{key:'date',direction:'desc'},
  oldest:{key:'date',direction:'asc'},
  'followup-early':{key:'followUp',direction:'asc'},
  'followup-late':{key:'followUp',direction:'desc'},
  name:{key:'student',direction:'asc'},
  class:{key:'grade',direction:'asc'},
  stage:{key:'stage',direction:'asc'},
}

export function enquirySortState(value){return sortStates[value]||sortStates.latest}

export function enquirySortValue(state){
  return Object.entries(sortStates).find(([,candidate])=>candidate.key===state.key&&candidate.direction===state.direction)?.[0]||'custom'
}

export function compareEnquiryRows(a,b,state,valueFor){
  const key=state.key
  const aValue=valueFor(a,key),bValue=valueFor(b,key)
  if(key==='followUp'&&Boolean(aValue)!==Boolean(bValue))return aValue?-1:1
  const direction=state.direction==='asc'?1:-1
  return String(aValue||'').localeCompare(String(bValue||''),undefined,{numeric:true,sensitivity:'base'})*direction
}
