// Prefer the CRM's local calendar date when it is recorded. A UTC timestamp
// can fall on the previous calendar day and make the visible history wrong.
export function historyEventDate(record, fallbackKeys = []) {
  if (record?.date) return record.date
  for (const key of fallbackKeys) if (record?.[key]) return record[key]
  return ''
}
