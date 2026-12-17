import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseExport } from '../server/import.mjs'
import { editProgress, inferProgress, progressView, regroupProgress, saveProgress } from '../server/progress.mjs'

const main = { plan: [], confirmed_decisions: [], unresolved_questions: [] }
const project = { name: 'Radar', goal: '整理项目范围' }

function setup(report, role = 'Prompt') {
  const chats = parseExport([
    { metadata: { title: 'Selected' }, messages: [
      { role: 'Prompt', say: '我想用 Git 图追踪变化。' }, { role, say: report },
    ] },
    { metadata: { title: 'Unrelated' }, messages: [{ role: 'Prompt', say: '绝不能发送的聊天。' }] },
  ]).conversations
  const [selected] = chats
  const [idea, update] = selected.messages.map((message) => message.source_id)
  const run = {
    conversation_ids: [selected.id], branches: [
      { id: 'graph', question: '如何用 Git 图显示变化？', source_ids: [idea, update] },
    ], commits: [], questions: [], candidates: [],
  }
  const section = { name: '探索图', summary: '按分支显示变化。', stage: 'verified',
    branch_ids: ['graph'], source_ids: [idea, update], main_item_ids: [], remaining: [],
    report: { source_id: update, quote: '图的测试已通过' } }
  return { run, chats, section }
}

test('uses scoped chat evidence and downgrades unsupported implementation or validation', async () => {
  for (const [text, role, expected] of [
    ['图的测试已通过。', 'Prompt', 'verified'],
    ['图的测试已通过。', 'Response', null],
    ['如果图的测试已通过，就开始演示。', 'Prompt', null],
    ['准备测试探索图。', 'Prompt', null],
  ]) {
    const { run, chats, section } = setup(text, role)
    const result = await inferProgress({ ask: async (_prompt, input) => {
      assert.ok(!JSON.stringify(input).includes('绝不能发送的聊天'))
      return { sections: [section] }
    } }, project, main, run, chats)
    assert.equal(result[0].stage, expected)
    assert.equal(Boolean(result[0].report), Boolean(expected))
  }
})

test('rejects fabricated citations or duplicating the same branch evidence across sections', async () => {
  const { run, chats, section } = setup('图的测试已通过。')
  const unrelated = chats[1].messages[0].source_id
  await assert.rejects(inferProgress({ ask: async () => ({ sections: [
    { ...section, source_ids: [...section.source_ids, unrelated] },
  ] }) }, project, main, run, chats), { status: 502 })
  await assert.rejects(inferProgress({ ask: async () => ({ sections: [
    section, { ...section, name: '重复分支' },
  ] }) }, project, main, run, chats), { status: 502 })
})

test('keeps manual overrides and real branch references when regrouping progress', () => {
  const { run, section } = setup('图的测试已通过。')
  run.branches.push({ id: 'dashboard', question: '如何显示进度？', source_ids: [section.source_ids[0]] })
  editProgress(run, main, 'graph', { name: '人工更名', stage: null, progress: 62 })
  saveProgress(run, main, [{ ...section, branch_ids: ['graph', 'dashboard'], origin: 'model' }])
  const output = progressView(run, main)
  assert.equal(output.length, 2)
  assert.deepEqual(output.find((item) => item.id === 'graph').manual, { name: '人工更名', stage: null, progress: 62 })
  assert.ok(output.every((item) => item.branch_ids.length && item.source_ids.length))
})

test('AI can separate different work in the same branch using disjoint citations', async () => {
  const { run, chats, section } = setup('图的测试已通过。')
  const result = await inferProgress({ ask: async () => ({ sections: [
    { ...section, name: '探索图', stage: 'idea', source_ids: [section.source_ids[0]], report: null },
    { ...section, name: '交互测试', source_ids: [section.source_ids[1]] },
  ] }) }, project, main, run, chats)
  assert.equal(result.length, 2)
  assert.deepEqual(result.map((item) => item.stage), ['idea', 'verified'])
})

test('manual split and merge preserve citations, while the new grouping waits for evidence', () => {
  const { run, section } = setup('图的测试已通过。')
  const [first, second] = section.source_ids
  const id = regroupProgress(run, main, { type: 'split', section_id: 'graph', name: '交互测试', source_ids: [second] })
  assert.deepEqual(progressView(run, main).map((item) => item.source_ids), [[first], [second]])
  assert.ok(progressView(run, main).every((item) => item.stage === null))
  saveProgress(run, main, [section])
  assert.equal(progressView(run, main).length, 2)
  regroupProgress(run, main, { type: 'merge', section_ids: ['graph', id], name: '探索与验证' })
  const [merged] = progressView(run, main)
  assert.deepEqual(merged.source_ids, [first, second])
  assert.equal(merged.verification_status, '待验证')
})
