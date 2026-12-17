import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { materializeAnalysis } from './analysis.mjs'
import { mergeImported, parseExport } from './import.mjs'
import { AppError } from './errors.mjs'
import { createProject, reviseMain } from './store.mjs'

const files = [
  'ChatGPT-信息整理问题总结-20261118-2055.json',
  'ChatGPT-分支 · 信息整理问题总结-20261118-2056.json',
]
const timelineId = 'local-competition-timeline-v2'
const trajectoryRevision = 1
const currentTimeline = (state) => state.runs.find((run) => run.id === timelineId)
const dashboardItem = 'competition-visual-dashboard'
const competitionPlan = [
  { id: 'competition-scope', text: '范围从整理个人思考收敛到追踪这一次黑客松项目的探索过程。' },
  { id: 'competition-graph', text: '确定 Git 式探索图：呈现分支、思考变化和回到主线的过程。' },
  { id: dashboardItem, text: '暂缓可视化看板，先跑通本次 Demo 的探索流程。' },
]

export async function recordCompetitionPlan(store) {
  const needsPlan = (state) => currentTimeline(state) && !state.versions.at(-1)?.focus_stage
  if (!needsPlan(store.read())) return
  await store.update((state) => {
    const timeline = currentTimeline(state)
    if (!timeline || !needsPlan(state)) return
    reviseMain(state, (next) => {
      next.focus_title = '用 Git 图复盘黑客松项目'
      next.focus_stage = 'git-demo'
      next.plan.push(...competitionPlan)
      next.confirmed_decisions = next.confirmed_decisions.filter((item) =>
        item.id !== 'local-decision-0' && item.id !== 'local-decision-2')
    })
    const visualDraft = timeline.candidates.find((item) => item.title === '确定 Git 式探索交互方案' && item.status === 'pending')
    if (visualDraft) {
      visualDraft.title = '验证看板的素材状态视图'
      visualDraft.proposed_change = '开始看板阶段后，试验素材就绪状态和下一步提示。'
      visualDraft.reason = '原文讨论过素材状态与下一步提示。当前 Demo 先使用 Git 图，这部分保留到看板阶段验证。'
    }
  })
}

export function startDashboard(state) {
  const current = state.versions.at(-1)
  if (!currentTimeline(state) || !current?.focus_stage) throw new AppError(409, '当前项目没有可启动的看板阶段。')
  if (current.focus_stage === 'dashboard') return current
  return reviseMain(state, (next) => {
    next.focus_title = '设计项目可视化看板'
    next.focus_stage = 'dashboard'
    const item = next.plan.find((entry) => entry.id === dashboardItem)
    if (item) item.text = '开始设计可视化看板，先明确要呈现的项目状态和下一步。'
  })
}
const canLoadTimeline = (state) => {
  const timeline = currentTimeline(state)
  return timeline ? timeline.trajectory_revision !== trajectoryRevision
    : !state.project || state.runs.some((run) => run.origin === 'local')
}

export async function loadLocalDemo(store, root) {
  if (!canLoadTimeline(store.read())) return
  let chats
  try {
    chats = await Promise.all(files.map(async (file) => {
      const text = await readFile(join(root, file), 'utf8')
      return parseExport(JSON.parse(text.replace(/^\uFEFF/, ''))).conversations[0]
    }))
  } catch (error) {
    if (error.code === 'ENOENT') return
    throw new Error('无法读取本地演示导出文件，请检查 JSON 格式。')
  }
  if (chats.some((chat) => !chat)) return
  const [original, followup] = chats
  const find = (chat, phrase) => chat.messages.find((m) => m.role === 'user' && m.text.includes(phrase))
  const earlyGoal = find(followup, '聊天记录太多没法找')
  const initialBoard = find(original, '像notion看板')
  const boards = find(original, '我收集的一些比较喜欢的看板样式')
  const graphLimit = find(original, '不像obsidian网那样发散')
  const git = find(original, 'git合并冲突也很像思考迭代过程')
  const visual = find(original, '主界面：Git 式思考演变')
  const relations = find(followup, '谁跟某一个观点有联系')
  const responsibilities = find(followup, '哪些根据数据库代码就可以完成')
  const fixtures = find(followup, '作为测试的数据库')
  const eventScope = find(followup, '黑客松三个小时之内')
  const focus = find(followup, '还要回到主线上来')
  const choices = find(followup, '每个独立问题是一个分支')
  const final = find(followup, '自动更新草稿，确认后合并')
  if (![earlyGoal, initialBoard, boards, graphLimit, git, visual, relations, responsibilities, fixtures, eventScope, focus, choices, final].every(Boolean)) {
    throw new Error('本地演示导出的原始消息已变化，无法校验演示证据。')
  }
  const entry = (key, type, title, summary, reason, ...messages) => ({
    key, type, title, summary, reason, source_ids: messages.map((message) => message.source_id),
  })
  const previous = (text, ...messages) => ({ text, source_ids: messages.map((message) => message.source_id) })
  const planTheme = {
    label: '内容与项目策划',
    summary: '讨论项目要做什么、怎样用历史对话组织观点和例子，以及三小时内如何把想法做成可验证的 Demo。',
    keywords: ['观点与实例', '数据与工作流', '功能优先级'],
    source_ids: [relations.source_id, fixtures.source_id, eventScope.source_id],
  }
  const boardTheme = {
    label: '看板 · UI · 视觉表达',
    summary: '从用看板记录主题进度，走到用 Git 图呈现思考变化，最后确认哪些变化值得成为节点。',
    keywords: ['主题进度', '关系网的局限', 'Git 分支图', '节点粒度'],
    source_ids: [initialBoard.source_id, graphLimit.source_id, visual.source_id, choices.source_id],
  }
  const draft = {
    branches: [
      { key: 'plan', question: '如何把历史对话变成可运行的工作流？', status: 'exploring', theme: planTheme, commits: [
        { ...entry('workflow', 'exploration', '从整理聊天转向追溯观点与实例',
          '围绕观点查找相关讨论、原始上下文和支持观点的实例。', '只知道信息散落还不能指导工具实现，因此开始追问具体的数据结构和流程。', relations),
          prior: previous('把散落的聊天和灵感整理起来，帮助后续写作和输出。', earlyGoal) },
        entry('implementation', 'refinement', '先用本地 JSON 做 Demo',
          '先使用本地 JSON 验证 Demo，并区分可直接编码完成的工作和需要模型判断的工作。', '原文提出先用已经准备的测试数据直接看到效果。', responsibilities, fixtures),
        entry('constraint', 'evidence', '加入三小时比赛约束',
          '列出功能、呈现方式和运行逻辑，找出三小时内优先验证的流程。', '这一轮增加了实现时限，也提出了功能过多和优先级未定的问题。', eventScope),
      ] },
      { key: 'board', question: '如何展示思考演变？', status: 'concluded', theme: boardTheme, commits: [
        { ...entry('initial', 'exploration', '先用看板标记每个主题的进度',
          '想用类似 Notion 的看板区分刚开始思考、深入讨论、已有例子和准备输出等阶段。',
          '历史聊天和灵感散落后，很难知道哪个主题已经做到哪一步。', initialBoard, boards), milestone: 'initial' },
        { ...entry('problem', 'evidence', '发现只看关联，难以推进产出',
          '指出类似 Obsidian 的关系网虽然能展示联系，单靠这些联系却看不出怎样推进产出，开始探索一想法一轨道的时间线。',
          '界面除了呈现关联，还要帮助判断思考怎样推进到下一步。', graphLimit),
          prior: previous('按主题的推进阶段整理思考，并尝试从现有看板借用可视化形式。', initialBoard, boards),
          milestone: 'problem' },
        { ...entry('formats', 'revision', '从想法轨道转向 Git 式思考演变图',
          '提出用 Git 分支、冲突和合并表达观点怎么变化。雷达图被划为素材准备状态的候选详情。',
          'Git 的分支与合并能表达思考前后如何演变，素材够不够则是另一个问题。两种表达仍需用 Demo 验证。', git, visual),
          prior: previous('考虑给每个想法一条时间轴轨道，主要看不同想法哪里重合或交叉。', graphLimit),
          milestone: 'shift' },
        { ...entry('granularity', 'decision', '确定独立问题开分支，变化才形成节点',
          '确认每个独立问题对应一个分支，可关联多段聊天。只有有意义的思考变化、结论或决策才形成图上的节点。',
          '这是原文明确选定的图谱规则，让读者能看出思考推进在哪一步。', choices),
          prior: previous('已经打算围绕具体小点在多轮对话里探索，并用版本控制把成果带回主线，但还没有明确分支和节点的粒度。', focus),
          milestone: 'decision' },
      ] },
    ],
    main_events: [
      {
        title: '从个人思考收敛到单个比赛项目',
        change_label: '方向收敛',
        prior: previous('希望整理个人思考、灵感和大量历史对话，让它们能支持后续输出。', earlyGoal),
        summary: '从管理所有思考，收敛为管理单个项目的探索过程。',
        reason: '三小时黑客松需要明确的使用场景和可以验证的核心功能。把范围定为当前比赛项目，就能聚焦于分支探索和把有用结论带回主线。',
        source_ids: [eventScope.source_id, focus.source_id],
        after: [{ branch_key: 'plan', commit_key: 'constraint' }, { branch_key: 'board', commit_key: 'formats' }],
      },
      {
        title: '从自动更新 Main 改成确认后合并',
        prior: previous('只要有新的有用信息就自动更新主线。', choices),
        summary: '系统自动生成草稿，由人确认之后才合并到 Main。范围同时明确为单个项目。',
        reason: '最终补充选择明确区分了草稿与合并。原文没有另列修改理由。',
        source_ids: [final.source_id], after: [],
      },
    ],
    candidates: [{
      title: '确定 Git 式探索交互方案',
      branch_key: 'board', commit_keys: ['formats'], source_ids: [visual.source_id],
      operation: 'add', target_section: 'plan', target_item_id: null,
      proposed_change: '主视图采用 Git 式探索图；后续用详情视图试验素材就绪状态和下一步提示。',
      reason: '原文对主视图、详情和行动入口给出了不同用途。详情方案仍需验证，先保留为提案。',
    }],
    questions: [{
      key: 'linking', branch_key: 'plan', question: '如何找到支持某个观点的历史讨论和实例？',
      source_ids: [relations.source_id], depends_on: [], blocking: true, quick_check: true,
      next_action: '选一个观点，回查这两段聊天，验证能否找到一条例子及其上下文。',
      reason: '这一步可直接验证用户提出的回查诉求，样本只需一个观点。',
    }],
    followups: [
      { kind: 'verification', title: '验证 Git 图能否讲清分支和回主线',
        reason: '已确定 Demo 使用探索图。请让一位观众试读并复述一次方向收敛，验证这种图能否说明思路怎么变了。',
        source_ids: [visual.source_id, final.source_id], priority: false },
      { kind: 'action', title: '为演示选一个观点，找齐实例与上下文',
        reason: '只回查一个观点就能准备演示素材，也能检验相关聊天和原文能否支持判断。',
        source_ids: [relations.source_id, eventScope.source_id], priority: true },
    ],
  }
  await store.update((state) => {
    if (!canLoadTimeline(state)) return
    const timeline = currentTimeline(state)
    if (timeline) {
      const revised = materializeAnalysis(draft, state.project, state.versions[0], chats)
      const commitIds = new Map()
      const branchIds = new Map()
      timeline.branches = revised.branches.map((branch, index) => {
        const existing = timeline.branches[index]
        // Keep the Git proposal ID because existing merge drafts can link to it.
        const oldIds = index === 1
          ? [existing.commit_ids[0], undefined, existing.commit_ids[1]]
          : existing.commit_ids
        branchIds.set(branch.id, existing.id)
        const ids = branch.commit_ids.map((id, position) => {
          const keep = oldIds[position] ?? id
          commitIds.set(id, keep)
          return keep
        })
        return { ...branch, id: existing.id, commit_ids: ids }
      })
      timeline.commits = revised.commits.map((commit) => ({
        ...commit, id: commitIds.get(commit.id), branch_id: branchIds.get(commit.branch_id),
      }))
      timeline.main_events = revised.main_events.map((event, index) => ({
        ...event, id: timeline.main_events?.[index]?.id ?? event.id,
        from_commit_ids: event.from_commit_ids.map((id) => commitIds.get(id)),
      }))
      timeline.followups ??= revised.followups
      timeline.trajectory_revision = trajectoryRevision
      return
    }
    state.conversations = mergeImported(state.conversations, chats)
    const project = state.project ?? createProject(state, { name: 'Thought Radar',
      goal: '整理当前黑客松项目的多段历史对话，追踪各个问题的探索过程，将有用的结论合并回项目主线。' })
    const version = state.versions[0]
    if (state.runs.length === 0) {
      const lines = final.text.split(/\r?\n/).map((line) => line.trim())
      version.confirmed_decisions = ['项目范围：', '主线更新：', 'Demo 入口：']
        .map((prefix, index) => ({ id: 'local-decision-' + index, text: lines.find((line) => line.startsWith(prefix)),
          source_ids: [final.source_id] })).filter((item) => item.text)
    }
    state.runs.push({ ...materializeAnalysis(draft, project, version, chats), id: timelineId,
      trajectory_revision: trajectoryRevision })
  })
}
