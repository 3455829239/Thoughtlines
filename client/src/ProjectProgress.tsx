import { useEffect, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react'
import { post } from './api'
import { Evidence } from './Sources'
import { progressStages, visibleProgress, type ProgressEdit, type ProgressGrouping, type ProgressRecord,
  type ProgressSection, type ProgressStage } from './progress-data'
import type { Branch, Commit, EvidenceMessage, Selection } from './types'

const ringColors = ['#7861e8', '#5388c7', '#329b91', '#927f73', '#64748b', '#8173a4', '#507b8f', '#577c74']

function fittedLabel(name: string, available: number) {
  let width = 0
  let text = ''
  for (const character of name) {
    width += /[^\x00-\xff]/u.test(character) ? 10.5 : 6
    if (width > available) return text + '…'
    text += character
  }
  return text
}

// A zero angle points to 12 o'clock, and positive angles turn clockwise.
function point(center: number, radius: number, degrees: number) {
  const angle = degrees * Math.PI / 180
  return { x: center + radius * Math.sin(angle), y: center - radius * Math.cos(angle) }
}

const outerLabels = [
  [12, 'N'], [44, 'D'], [73, 'J'], [103, 'F'], [130, 'M'], [158, 'A'],
  [189, 'M'], [225, 'J'], [253, 'J'], [280, 'A'], [314, 'S'],
] as const

export function ProjectProgress({ sections, selected, onSelect, canAnalyze, busy, onAnalyze }: {
  sections: ProgressSection[]
  selected: string | null
  onSelect: (id: string) => void
  canAnalyze: boolean; busy: boolean; onAnalyze: () => void
}) {
  const [hovered, setHovered] = useState<string | null>(null)
  const [focused, setFocused] = useState<string | null>(null)
  const activeItem = sections.find((item) => item.id === (hovered ?? focused ?? selected))
  const active = activeItem && visibleProgress(activeItem)
  const count = sections.length
  const gap = count <= 3 ? 22 : count <= 5 ? 17 : 14
  const ringWidth = Math.min(gap - 6, Math.max(8, 17 - count * 1.5))
  const outerRadius = Math.max(105, 44 + Math.max(0, count - 1) * gap)
  const innerRadius = outerRadius - Math.max(0, count - 1) * gap
  const center = outerRadius + 27
  const pending = sections.filter((item) => visibleProgress(item).stage !== 'verified').length
  const rings = sections.map((item, index) => ({
    item, progress: visibleProgress(item), radius: outerRadius - index * gap,
    color: ringColors[index % ringColors.length], isActive: activeItem?.id === item.id,
  }))

  function ringControls(id: string, progress: ReturnType<typeof visibleProgress>) {
    return {
      role: 'button', tabIndex: 0,
      'aria-label': [progress.name, progress.status, progress.value === null ? null : progress.value + '%'].filter(Boolean).join('，'),
      'aria-pressed': selected === id,
      'aria-controls': 'progress-section-details',
      onPointerEnter: () => setHovered(id),
      onPointerLeave: () => setHovered(null),
      onFocus: () => setFocused(id),
      onBlur: () => setFocused(null),
      onClick: () => onSelect(id),
      onKeyDown: (event: KeyboardEvent<SVGElement>) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect(id)
        }
      },
    }
  }

  return <section className="panel progress-panel" aria-labelledby="project-progress-title">
    <div className="panel-heading progress-heading">
      <h2 id="project-progress-title">项目进度</h2>
      {sections.length > 0 && <button type="button" className="button small" disabled={!canAnalyze || busy}
        title={!canAnalyze ? '模型尚未配置，当前展示已有分析。' : undefined}
        onClick={onAnalyze}>{busy ? '处理中…' : '重新生成板块'}</button>}
    </div>
    {!sections.length ? <p className="muted progress-empty">本次分析产生探索分支后，板块会显示在这里。</p> : <>
    <div className="progress-layout">
    <svg className="progress-chart" viewBox={`0 0 ${2 * center} ${2 * center}`} role="group" aria-label={`${count} 个项目板块的阶段进度图`}>
      <g className="progress-perimeter" aria-hidden="true">
        {Array.from({ length: 48 }, (_, index) => {
          const tick = index * 7.5
          const position = point(center, outerRadius + 11, tick)
          return <circle key={tick} cx={position.x} cy={position.y} r={0.75} />
        })}
        {outerLabels.map(([angle, label]) => {
          const start = point(center, outerRadius + 8, angle)
          const end = point(center, outerRadius + 13, angle)
          const text = point(center, outerRadius + 20, angle)
          return <g key={angle}>
            <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} />
            <text x={text.x} y={text.y} textAnchor="middle" dominantBaseline="central">{label}</text>
          </g>
        })}
      </g>
      {rings.map(({ item, progress, radius, isActive, color }) => {
        const angle = (progress.value ?? 0) * 3.6
        const capStart = point(center, radius + ringWidth / 2 + 1.1, angle)
        const capEnd = point(center, radius + ringWidth / 2 + 4.6, angle)
        return <g key={item.id} className="progress-ring" data-active={isActive}
          style={{ '--ring-color': color } as CSSProperties}
          {...ringControls(item.id, progress)}>
          <circle className="progress-track" cx={center} cy={center} r={radius} strokeWidth={ringWidth} />
          {progress.value !== null && progress.value > 0 && <>
            <circle className="progress-arc" cx={center} cy={center} r={radius} pathLength={100}
              strokeDasharray={`${progress.value} ${100 - progress.value}`} strokeWidth={ringWidth}
              transform={`rotate(-90 ${center} ${center})`} />
            <line className="progress-end" x1={capStart.x} y1={capStart.y} x2={capEnd.x} y2={capEnd.y} />
          </>}
          <circle className="progress-hit" cx={center} cy={center} r={radius} strokeWidth={gap - 1} />
        </g>
      })}
      {rings.map(({ item, progress, radius, color, isActive }, index) => (
        <text key={item.id} className="progress-ring-label" data-active={isActive}
          x={center - 9} y={center - radius} textAnchor="end" dominantBaseline="central"
          {...ringControls(item.id, progress)}>
          <tspan fill={color} fontWeight={750}>{String(index + 1).padStart(2, '0')}</tspan>
          <tspan dx={4}>{fittedLabel(progress.name, center - 40)}</tspan>
          <title>{progress.name} · {progress.status}{progress.value === null ? '' : ' · ' + progress.value + '%'}</title>
        </text>
      ))}
      <g className="progress-annotation" aria-hidden="true">
        <line className="progress-guide" x1={center} y1={center - outerRadius - 16}
          x2={center} y2={center - innerRadius + 6} />
        <circle className="progress-guide-dot" cx={center} cy={center - outerRadius - 16} r={3.1} />
        <line className="progress-horizon" x1={center + innerRadius * 0.75} y1={center}
          x2={center + outerRadius + 8} y2={center} />
        <text className="progress-total" x={center} y={center - 6} textAnchor="middle">
          {active ? active.value === null ? '—' : active.value + '%' : count}
        </text>
        <text className="progress-total-label" x={center} y={center + 10} textAnchor="middle">
          {active?.status ?? '项目板块'}
        </text>
        {!active && <text className="progress-total-label" x={center} y={center + 23} textAnchor="middle">{pending} 项待验证</text>}
      </g>
    </svg>
    </div>
    <div className="progress-reading" aria-live="polite">
      {active ? <><p><strong>{active.name}</strong> <span>{active.value === null ? active.status :
        (activeItem?.manual?.progress != null ? '人工 ' : '') + active.value + '% · ' + active.status}</span></p>
        <p className="progress-hover-reason">{activeItem?.manual ? '人工修正 · ' : ''}{activeItem?.reason ?? activeItem?.summary}</p></>
        : <p>{sections.some((item) => item.origin === 'model') ? 'AI 阶段整理' : '来自已有分析'} · 阶段刻度</p>}
    </div>
    </>}
  </section>
}

const chunks = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / 12) }, (_, index) => ids.slice(index * 12, index * 12 + 12))

function ProgressEvidence({ ids }: { ids: string[] }) {
  if (!ids.length) return <p className="muted">暂无关联记录。</p>
  return <div className="inline-list">{chunks(ids).map((group) => <Evidence key={group[0]} ids={group} />)}</div>
}

function Records({ label, items }: { label: string; items: ProgressRecord[] }) {
  return <div className="detail-block">
    <h4>{label}</h4>
    {items.length ? <ul className="progress-records">{items.map((item, index) => <li key={item.id ?? index}>
      {item.source_ids.length ? <details><summary>{item.text}</summary><ProgressEvidence ids={item.source_ids} /></details> : <p>{item.text}</p>}
    </li>)}</ul> : <p className="muted">暂无关联记录。</p>}
  </div>
}

function EditProgress({ item, busy, save, cancel }: {
  item: ProgressSection; busy: boolean; save: (edit: ProgressEdit) => Promise<boolean>; cancel: () => void
}) {
  const current = visibleProgress(item)
  const [name, setName] = useState(current.name)
  const [stage, setStage] = useState<ProgressStage | ''>(current.stage ?? '')
  const [progress, setProgress] = useState(item.manual?.progress?.toString() ?? '')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const didSave = await save({ name, stage: stage || null, progress: progress === '' ? null : Number(progress) })
    if (didSave) cancel()
  }
  return <form className="progress-editor" onSubmit={(event) => void submit(event)}>
    <label className="field">板块名称<input value={name} required maxLength={55}
      onChange={(event) => setName(event.target.value)} /></label>
    <label className="field">阶段<select value={stage} onChange={(event) => setStage(event.target.value as ProgressStage | '')}>
      <option value="">待验证</option>
      {Object.entries(progressStages).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
    </select></label>
    <label className="field">进度（%）<input type="number" min={0} max={100} step={1} value={progress}
      placeholder={stage ? String(progressStages[stage].progress) : '尚无进度'}
      onChange={(event) => setProgress(event.target.value)} /></label>
    <p className="muted">留空则按阶段映射。手动修改会单独标记，并保留原有证据。</p>
    <div className="candidate-actions">
      <button type="button" className="button" onClick={cancel}>取消</button>
      <button type="submit" className="button primary" disabled={busy || !name.trim()}>保存</button>
    </div>
  </form>
}

function GroupProgress({ item, sections, mode, busy, save, cancel }: {
  item: ProgressSection; sections: ProgressSection[]; mode: 'merge' | 'split'; busy: boolean;
  save: (action: ProgressGrouping) => Promise<boolean>; cancel: () => void
}) {
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [ids, setIds] = useState<string[]>([])
  const [sources, setSources] = useState<EvidenceMessage[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const evidenceKey = JSON.stringify(item.source_ids)
  useEffect(() => {
    if (mode !== 'split') return
    let active = true
    Promise.all(chunks(JSON.parse(evidenceKey) as string[]).map((source_ids) => post<EvidenceMessage[]>('/evidence', { source_ids })))
      .then((groups) => { if (active) setSources(groups.flat()) })
      .catch((error: Error) => { if (active) setLoadError(error.message) })
    return () => { active = false }
  }, [mode, evidenceKey])
  const valid = mode === 'merge' ? !!target : !!ids.length && ids.length < item.source_ids.length
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid) return
    const action: ProgressGrouping = mode === 'merge' ? { type: 'merge', name, section_ids: [item.id, target] }
      : { type: 'split', name, section_id: item.id, source_ids: ids }
    if (await save(action)) cancel()
  }
  return <form className="progress-editor" onSubmit={(event) => void submit(event)}>
    <label className="field">{mode === 'merge' ? '合并后的名称' : '新板块名称'}
      <input value={name} onChange={(event) => setName(event.target.value)} required maxLength={55} /></label>
    {mode === 'merge' ? <label className="field">一起合并的板块<select value={target} onChange={(event) => setTarget(event.target.value)} required>
      <option value="">选择板块</option>
      {sections.filter((entry) => entry.id !== item.id).map((entry) =>
        <option key={entry.id} value={entry.id}>{visibleProgress(entry).name}</option>)}
    </select></label> : <fieldset className="progress-source-picker">
      <legend>移到新板块的原文</legend>
      {loadError ? <p role="alert">{loadError}</p> : sources ? sources.map((source) =>
        <label key={source.source_id}><input type="checkbox" checked={ids.includes(source.source_id)}
          onChange={(event) => setIds((current) => event.target.checked ? [...current, source.source_id]
            : current.filter((id) => id !== source.source_id))} />
          <span>{source.text.replace(/\s+/gu, ' ').slice(0, 110)}</span></label>) : <p className="muted">加载原文…</p>}
    </fieldset>}
    <p className="muted">调整归类后会保留原文，并将新归类的阶段标为待验证。</p>
    <div className="candidate-actions">
      <button type="button" className="button" onClick={cancel}>取消</button>
      <button type="submit" className="button primary" disabled={busy || !valid || !name.trim()}>
        {mode === 'merge' ? '确认合并' : '确认拆分'}
      </button>
    </div>
  </form>
}

export function ProgressSectionDetails({ item, sections, branches, commits, hidden, busy, onBack, onSave, onGroup, onNode }: {
  item: ProgressSection | null
  sections: ProgressSection[]
  branches: Branch[]
  commits: Commit[]
  hidden: boolean
  busy: boolean
  onBack: () => void
  onSave: (id: string, edit: ProgressEdit) => Promise<boolean>
  onGroup: (action: ProgressGrouping) => Promise<boolean>
  onNode: (selection: Selection) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [grouping, setGrouping] = useState<{ id: string; mode: 'merge' | 'split' } | null>(null)
  const current = item && visibleProgress(item)
  return <aside id="progress-section-details" className="panel inspector" aria-label="板块详情" hidden={hidden}>
    {item && current && <>
      <div className="panel-heading"><h2>板块详情</h2>
        <button className="text-button" type="button" onClick={onBack}>返回节点详情</button>
      </div>
      <div className="detail progress-details">
        <div className="detail-tags"><span className="pill">{item.origin === 'model' ? 'AI 整理' :
          item.origin === 'manual' ? '人工归类' : '已有分析'}</span>
          {item.manual && <span className="pill">人工调整</span>}</div>
        <h3>{current.name}</h3>
        <p><strong className="progress-detail-value">{current.value === null ? current.status : current.value + '%'}</strong>
          {current.value !== null && <> <span className="muted">{current.status} · {item.manual?.progress != null ? '人工进度' : '阶段刻度'}</span></>}</p>
        <p>{item.summary}</p>
        {editingId === item.id ? <EditProgress key={item.id} item={item} busy={busy} save={(edit) => onSave(item.id, edit)} cancel={() => setEditingId(null)} />
          : grouping?.id === item.id ? <GroupProgress key={item.id + grouping.mode} item={item} sections={sections} mode={grouping.mode}
            busy={busy} save={onGroup} cancel={() => setGrouping(null)} />
          : <div className="progress-edit-actions">
            <button className="button small progress-edit-button" type="button" onClick={() => setEditingId(item.id)}>编辑阶段</button>
            {sections.length > 1 && <button className="button small" type="button"
              onClick={() => setGrouping({ id: item.id, mode: 'merge' })}>合并板块</button>}
            {item.source_ids.length > 1 && <button className="button small" type="button"
              onClick={() => setGrouping({ id: item.id, mode: 'split' })}>拆分板块</button>}
          </div>}
        <div className="detail-block"><h4>{item.manual ? '原阶段判断依据' : '阶段判断依据'}</h4>
          <p>{item.reason}</p>
          {item.verification_status && item.verification_status !== current.status && <p className="muted">{item.verification_status}</p>}
        </div>
        {item.report && <div className="detail-block"><h4>用户报告的进展</h4>
          <p>{item.report.quote}</p><p className="muted">来源是聊天中的用户报告。</p>
          <Evidence ids={[item.report.source_id]} />
        </div>}
        <div className="detail-block"><h4>历史讨论来源</h4><ProgressEvidence ids={item.source_ids} /></div>
        <Records label="已确认结论" items={item.conclusions} />
        <Records label="未解决问题" items={item.questions} />
        <Records label="仍待完成事项" items={item.remaining} />
        <div className="detail-block"><h4>相关 Git 探索分支</h4>
          <div className="inline-list">{branches.filter((branch) => item.branch_ids.includes(branch.id)).map((branch) => <div key={branch.id}>
            <button type="button" className="text-button" onClick={() => onNode({ kind: 'branch', id: branch.id })}>{branch.question} →</button>
            <ul className="progress-node-links">{commits.filter((commit) => commit.branch_id === branch.id &&
              commit.source_ids.some((id) => item.source_ids.includes(id))).map((commit) => <li key={commit.id}>
              <button type="button" className="text-button" onClick={() => onNode({ kind: 'commit', id: commit.id })}>{commit.title} →</button>
            </li>)}</ul>
          </div>)}</div>
        </div>
      </div>
    </>}
  </aside>
}
