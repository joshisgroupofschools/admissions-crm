import {groupFor,GROUPS as LEGACY_GROUPS,normalizeBoard} from '../data.js'
import {capacityRows, totalsForRows} from '../capacityData.js'

export function promotionFor(student){const board=normalizeBoard(student.board),grade=student.grade,isEuro=board==='EuroKids';let next;if(grade==='Grade 10'||(isEuro&&['E.Sr','E.Sr-2','UKG'].includes(grade)))return{grade:'Graduated / Promoted Out',board,groups:[],schoolExit:true};if(grade==='PG')next='Nursery';else if(grade==='PG-2')next='Nursery';else if(grade==='Nursery')next=isEuro?'E.Jr':'LKG';else if(grade==='Nursery-2')next='E.Jr';else if(grade==='LKG')next=isEuro?'E.Sr':'UKG';else if(grade==='UKG')next=isEuro?'Graduated / Promoted Out':'Grade 1';else if(grade==='E.Jr')next='E.Sr';else if(grade==='E.Jr-2')next='E.Sr';else if(grade==='E.Sr'||grade==='E.Sr-2')return{grade:'Graduated / Promoted Out',board,groups:[],schoolExit:true};else if(/^Grade \d+$/.test(grade))next=`Grade ${Number(grade.replace('Grade ',''))+1}`;else return{grade:'Choose next class',board,groups:[],requiresReview:true};if(next==='Graduated / Promoted Out')return{grade:next,board,groups:[],schoolExit:true};const groups=board==='Other Schools'?(student.groups||[]):groupFor(board,next);return{grade:next,board,groups,...(!groups.length?{requiresReview:true}:{})}}
// Compatibility for the existing dashboard's six-group performance panel.
const legacyIds=['eurokids','ssc-kg','ssc-1-5','ssc-6-10','cbse-1-5','cbse-6-10']
export function capacityByGroup(data,group){
  const id=legacyIds[LEGACY_GROUPS.indexOf(group)]
  const rows=capacityRows(data,id),t=totalsForRows(rows),capacity=t.capacity||0,admissionsDone=t.admissionsGot||0
  return{group,priorStrength:t.priorStrength||0,promotedIn:t.promotedIn||0,promotedOut:t.promotedOut||0,openingStrength:t.opening||0,couldLeave:t.expectedLeave||0,projectedRetained:t.expectedRetained||0,capacity,sections:t.rooms||0,admissionsDone,projectedAdmissionsNeeded:t.admissionsNeeded||0,admissionsYetToGet:t.admissionsYet||0,projectedStrength:t.strength2728||0,actualAvailableSeats:Math.max(0,capacity-(t.strength2728||0))}
}
