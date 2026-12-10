import {ADMISSION_STAGES} from './data.js'

export function canMoveAdmissionStage(currentStage, nextStage, documentsComplete) {
  if (nextStage === 'Admission Form Taken') return currentStage === 'Walk-in Positive'
  if (!ADMISSION_STAGES.includes(nextStage)) return true

  if (nextStage === 'All Done') {
    return documentsComplete && ['ERP & Fees Assigned', 'Documents Pending'].includes(currentStage)
  }

  return ADMISSION_STAGES[ADMISSION_STAGES.indexOf(nextStage) - 1] === currentStage
}
