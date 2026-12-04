import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addNote, exportPack, fresh, reviewGaps, setLock, setPolicy } from '../scripts/core.mjs'
import { reviewDelivery, startDeliveryReview } from '../scripts/delivery.mjs'

function plannedProject(mode) {
  const doc = fresh('交付可运行的软件')
  doc.dynamicOutline = true
  doc.requiredPolicyKeys = ['allowPaid']
  doc.profile = 'small'
  doc.deliveryMode = mode
  setPolicy(doc, 'allowPaid', false)
  setPolicy(doc, 'scopeExpansion', '仅约定范围')
  setPolicy(doc, 'completionTarget', '从真实入口验证保存和恢复')
  return doc
}

test('personal scale is independent of profile and required for normal export', () => {
  const doc = plannedProject('personal')
  assert.deepEqual(reviewGaps(doc).policy.map(item => item.key), ['developmentScale'])
  assert.throws(() => exportPack(doc, 'ai', 'json'), /未确认/)
  for (const value of ['0', '5', 3, true]) {
    assert.throws(() => setPolicy(doc, 'developmentScale', value), /无效/)
  }
  setPolicy(doc, 'developmentScale', '3')
  const pack = JSON.parse(exportPack(doc, 'ai', 'json'))
  assert.equal(pack.profile, 'small')
  assert.equal(pack.deliveryMode, 'personal')
  assert.equal(pack.policy.developmentScale, '3')
  assert.equal(pack.status, '约束记录')
  assert.match(exportPack(doc, 'task', 'text'), /开发规模：3/)
  assert.ok(startDeliveryReview(doc).checklist.some(item => item.id === 'experience'))
})

test('delivery review distinguishes defects, manual handoff and accepted final artifacts', () => {
  const doc = plannedProject('homework')
  const note = addNote(doc, doc.nodes[0].id, '使用原模板')
  note.verification = '核对固定文字与页面设置'
  setLock(doc, note.id, true)

  const report = startDeliveryReview(doc)
  assert.ok(report.checklist.some(item => item.id === 'format'))
  assert.ok(report.checklist.some(item => item.id === 'note:' + note.id))
  report.checklist.push({ id: 'run-report', title: '提交诊断日志', source: '题目第 2 条' })
  const results = report.checklist.map(({ id }) => ({ id, status: 'pass', evidence: 'fixture: 实际核对条目 ' + id }))
  const first = { revision: 'v1', changes: '完成初版', results }
  report.rounds.push(first)
  assert.equal(reviewDelivery(doc, report).status, '仍需复核')

  const second = { revision: 'v2', changes: '重新导出诊断日志', results: structuredClone(results) }
  report.rounds.push(second)
  const item = second.results.pop()
  assert.throws(() => reviewDelivery(doc, report), /完整清单/)
  second.results.push(item)
  item.status = 'fail'
  item.evidence = '诊断日志缺附件'
  assert.equal(reviewDelivery(doc, report).failures[0].id, 'run-report')

  const third = { revision: 'v3', changes: '修复本地日志生成并补充上传入口', results: structuredClone(results) }
  const queued = third.results.at(-1)
  Object.assign(queued, { status: 'manual', evidence: '本地报告已生成，课程平台需要用户登录' })
  report.rounds.push(third)
  assert.throws(() => reviewDelivery(doc, report), /入口、步骤及验证/)
  Object.assign(queued, { entry: '课程提交 → 附件', action: '选择 diagnostics.txt 上传', verify: '附件列表显示文件名' })
  const handoff = reviewDelivery(doc, report)
  assert.equal(handoff.status, '待用户操作')
  assert.equal(handoff.manual[0].entry, '课程提交 → 附件')

  report.rounds.push({ revision: 'v3-uploaded', changes: '查验平台回执', results })
  assert.equal(reviewDelivery(doc, report).status, '验收通过')
  setPolicy(doc, 'completionTarget', '增加独立运行复核')
  assert.throws(() => reviewDelivery(doc, report), /项目约束已变化/)
})


test('headless startup and default review journal work through the CLI', () => {
  const folder = mkdtempSync(join(tmpdir(), 'foruforge-delivery-'))
  const file = join(folder, 'project.json')
  const settings = join(folder, 'settings.json')
  const journal = join(folder, 'project.delivery-review.json')
  const cli = fileURLToPath(new URL('../scripts/canvas.mjs', import.meta.url))
  const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' })
  writeFileSync(settings, JSON.stringify({
    title: '事项工具', goal: '交付本地事项工具', profile: 'small', deliveryMode: 'personal',
    requiredPolicyKeys: ['allowPaid'],
    initialPolicy: {
      allowPaid: false, developmentScale: '1', scopeExpansion: '仅约定范围', completionTarget: '重启仍可读取'
    },
    outline: [{
      title: '交付内容', sections: [{ title: '验证', questions: [{
        title: '如何验证重启后仍可读取？', level: '阻塞必须问', options: [], impact: '确定验收入口'
      }] }]
    }]
  }))
  assert.equal(run('start', file, settings).status, 0)
  assert.notEqual(run('start', file, settings).status, 0)
  const project = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(project.policy.developmentScale, '1')
  assert.equal(project.policy.allowSubagents, true)
  assert.equal(run('answer', file, 'q001', '从另一进程读取', '用户已确认').status, 0)
  const report = JSON.parse(run('delivery-checklist', file).stdout)
  writeFileSync(journal, JSON.stringify(report))
  assert.equal(run('delivery-review', file).status, 2)
  const results = report.checklist.map(({ id }) => ({ id, status: 'pass', evidence: 'CLI 验收测试夹具' }))
  report.rounds.push({ revision: 'v1', changes: '初检', results }, { revision: 'v1', changes: '独立复验', results })
  writeFileSync(journal, JSON.stringify(report))
  const reviewed = run('delivery-review', file)
  assert.equal(reviewed.status, 0, reviewed.stderr)
  assert.equal(JSON.parse(reviewed.stdout).status, '验收通过')
})

test('previous collaboration prompts no longer block export and explicit prohibitions still apply', () => {
  const doc = plannedProject('homework')
  doc.requiredPolicyKeys.push('allowSubagents')
  delete doc.policy.allowSubagents

  for (const previous of [undefined, null, false]) {
    if (previous !== undefined) doc.policy.allowSubagents = previous
    assert.deepEqual(reviewGaps(doc).policy, [])
    const pack = JSON.parse(exportPack(doc, 'ai', 'json'))
    assert.equal(pack.policy.allowSubagents, previous !== false)
    assert.ok(!pack.requiredPolicyKeys.includes('allowSubagents'))
  }
})
