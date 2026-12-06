import test from 'node:test'
import assert from 'node:assert/strict'
import {historyEventDate} from '../src/historyDates.js'

test('student history displays the recorded local date ahead of its UTC timestamp',()=>{
 assert.equal(historyEventDate({date:'2026-12-05',createdAt:'2026-12-04T19:45:00.000Z'},['createdAt']),'2026-12-05')
})

test('history can fall back to its timestamp when no local date was stored',()=>{
 assert.equal(historyEventDate({createdAt:'2026-12-04T19:45:00.000Z'},['createdAt']),'2026-12-04T19:45:00.000Z')
 assert.equal(historyEventDate({},['createdAt']),'')
})
