const admissionStages=['Admission Form Taken','Admission Form Returned','ERP & Fees Assigned','Documents Pending','All Done']
const walkInStages=['Walk-in Positive','Walk-in Pending','Walk-in Negative','Walk-in Negative - Not Interested','Walk-in Negative - Fees Concern','Walk-in Negative - Long Distance Concern','Walk-in Negative - Other Reason','Walk-in Fees Concern','Walk-in Other Issue']
const contactPriority={'New Lead':0,'Not Contacted':1,'Contacted - Not Answering':2,'Contacted - Seems Negative':3,'Contacted - Undecided':4,'Contacted - Seems Positive':5,Positive:6}

export function mergedStudentStage(primary,duplicate){
  const first=primary||'New Lead',second=duplicate||'New Lead'
  if(admissionStages.includes(first)||admissionStages.includes(second)){
    return admissionStages[Math.max(admissionStages.indexOf(first),admissionStages.indexOf(second))]
  }
  if(first==='Lost'&&second==='Lost')return'Lost'
  if(first==='Lost')return second
  if(second==='Lost')return first
  const firstIsWalkIn=walkInStages.includes(first)||first.startsWith('Walk-in ')
  const secondIsWalkIn=walkInStages.includes(second)||second.startsWith('Walk-in ')
  if(firstIsWalkIn&&secondIsWalkIn)return first===second?first:'Walk-in Pending'
  if(firstIsWalkIn)return first
  if(secondIsWalkIn)return second
  return (contactPriority[second]??-1)>(contactPriority[first]??-1)?second:first
}
