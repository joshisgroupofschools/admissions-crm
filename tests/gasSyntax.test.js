import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import {fileURLToPath} from 'node:url'

const backendDir=fileURLToPath(new URL('../apps-script-backend/',import.meta.url))
const scripts=fs.readdirSync(backendDir).filter(name=>name.endsWith('.gs'))

test('all Apps Script backend files parse as V8 JavaScript',()=>{
  assert.ok(scripts.length>0)
  scripts.forEach(name=>assert.doesNotThrow(()=>new vm.Script(fs.readFileSync(path.join(backendDir,name),'utf8'),{filename:name}),name))
})

test('public enquiry saves the selected child grade explicitly',()=>{
  const code=fs.readFileSync(path.join(backendDir,'Code.gs'),'utf8')
  const start=code.indexOf('function createPublicEnquiry_(')
  const end=code.indexOf('\nfunction bootstrapRecords_(',start)
  const handler=code.slice(start,end)
  assert.match(handler,/grade:child\.grade/)
  assert.doesNotMatch(handler,/crmDataJSON:\{id,familyId,name:child\.name,grade,/)
})
