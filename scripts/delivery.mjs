import { createHash } from 'node:crypto'
import { projectPolicyKeys, questions, reviewGaps } from './core.mjs'

export const deliveryReportPath = file => file.replace(/\.json$/i, '') + '.delivery-review.json'

const common = {
  scope: '逐项核对用户确认的功能、完成度和范围边界',
  artifacts: '核对实际交付文件、使用入口和完整性',
  acceptance: '按约定的验收方法检查实际成果，记录结果',
  constraints: '复核权限、付费、数据和其他全局约束',
  handoff: '确认用户必须接手的事项均有入口、步骤和验证方法'
}
const homework = {
  assignment: '按原题、评分要求及允许的扩展范围检查完整度',
  format: '核对署名、原模板、字体和最终导出文件',
  audience: '从老师视角检查正文、附件与提交包',
  runnable: '检查代码或实验成果的完成度、实际运行与可复现性（如适用）'
}
const personal = {
  scale: '按已确认规模和功能清单检查功能覆盖及范围',
  flows: '验证主要用户流程、错误状态及恢复路径（如适用）',
  experience: '从首次使用者视角检查操作、反馈和交付体验'
}

export function deliveryChecklist(doc) {
  const mode = doc.deliveryMode ?? (doc.profile === 'coursework' ? 'homework' : 'general')
  const standard = { ...common, ...(mode === 'homework' ? homework : mode === 'personal' ? personal : {}) }
  const items = Object.entries(standard).map(([id, title]) => ({ id, title, source: 'ForuForge 交付要求' }))
  for (const note of doc.notes) {
    if (note.type === '问题' || !(note.locked || ['硬约束', '禁止项'].includes(note.level) || note.type === '验收')) continue
    const evidence = [note.doneDefinition, note.verification].filter(Boolean).join(' / ')
    items.push({ id: 'note:' + note.id, title: note.title, source: evidence || '项目便签' })
  }
  return items
}

export function startDeliveryReview(doc) {
  const { goal, profile, deliveryMode, notes, policy, policyConfirmed, answers } = doc
  const scope = { goal, profile, deliveryMode, notes, policy, policyConfirmed, answers, globalConstraints: doc.globalConstraints, questions: questions(doc), requiredPolicy: projectPolicyKeys(doc) }
  const basis = createHash('sha256').update(JSON.stringify(scope)).digest('hex')
  return { basis, checklist: deliveryChecklist(doc), rounds: [] }
}

const filled = value => typeof value === 'string' && Boolean(value.trim())

export function reviewDelivery(doc, report) {
  const { basis, checklist: required } = startDeliveryReview(doc)
  if (!Array.isArray(report?.checklist) || !Array.isArray(report.rounds)) throw Error('审查记录需要 checklist 和 rounds')
  if (report.basis !== basis) throw Error('项目约束已变化，需按当前项目重新生成核验清单')
  const byId = new Map()
  for (const item of report.checklist) {
    if (![item?.id, item?.title, item?.source].every(filled) || byId.has(item.id)) throw Error('检查项需要唯一 ID、要求和来源')
    byId.set(item.id, item)
  }
  for (const item of required) {
    if (byId.get(item.id)?.title !== item.title || byId.get(item.id)?.source !== item.source) throw Error('审查记录缺少当前必检项：' + item.title)
  }
  for (const [index, round] of report.rounds.entries()) {
    if (!filled(round?.revision) || !filled(round.changes) || !Array.isArray(round.results))
      throw Error('每轮需要交付版本标识、改动记录和结果')
    const seen = new Set()
    for (const result of round.results) {
      if (!byId.has(result?.id) || seen.has(result.id) || !['pass', 'fail', 'manual'].includes(result.status) || !filled(result.evidence))
        throw Error('第 ' + (index + 1) + ' 轮包含无效或重复的核验结果')
      seen.add(result.id)
      if (result.status === 'manual' && ![result.entry, result.action, result.verify].every(filled))
        throw Error('人工操作需提供入口、步骤及验证方法：' + result.id)
    }
    if (seen.size !== byId.size) throw Error('每轮都需核对完整清单：第 ' + (index + 1) + ' 轮')
  }
  const latest = report.rounds.at(-1)?.results ?? []
  const failures = latest.filter(result => result.status === 'fail')
    .map(result => ({ ...result, title: byId.get(result.id).title }))
  const manual = latest.filter(result => result.status === 'manual')
    .map(result => ({ ...result, title: byId.get(result.id).title }))
  const pending = reviewGaps(doc)
  const missing = pending.questions.length || pending.policy.length
  const status = report.rounds.length < 2 || failures.length || missing ? '仍需复核'
    : manual.length ? '待用户操作' : '验收通过'
  return { status, rounds: report.rounds.length, failures, manual, pending }
}

