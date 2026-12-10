const normalize = value => String(value ?? '').trim().toLocaleLowerCase()

export function matchesEnquirySearch(student, family, query) {
  const rawQuery = normalize(query)
  const terms = rawQuery.split(/\s+/).filter(Boolean)
  if (!terms.length) return true

  const searchable = normalize([
    student?.name,
    family?.parent,
    family?.parentName,
    family?.fatherName,
    family?.mobile,
    family?.mobile2,
    family?.alternateMobile,
    student?.grade,
    student?.board,
    student?.group,
    ...(student?.groups || []),
    student?.source,
    ...(student?.heard || []),
    student?.previousSchool,
    student?.remarks,
    student?.stage,
    student?.lossReason,
  ].filter(Boolean).join(' '))

  if (terms.every(term => searchable.includes(term))) return true

  // Parents often type a phone number with spaces or dashes, while the
  // enquiry form stores the number without punctuation.
  const compactPhoneQuery = rawQuery.replace(/\D/g, '')
  if (compactPhoneQuery.length >= 4) {
    const phoneNumbers = [family?.mobile, family?.mobile2, family?.alternateMobile]
      .map(value => String(value ?? '').replace(/\D/g, ''))
    if (phoneNumbers.some(number => number.includes(compactPhoneQuery))) return true
  }
  return false
}
