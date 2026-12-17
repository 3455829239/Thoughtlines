export const progressStages = {
  not_started: { label: '尚未开始', progress: 0 },
  idea: { label: '提出想法', progress: 25 },
  defined: { label: '方案明确', progress: 50 },
  implemented: { label: '已经实现', progress: 75 },
  verified: { label: '完成验证', progress: 100 },
} as const

export type ProgressStage = keyof typeof progressStages
export type ProgressEdit = { name: string; stage: ProgressStage | null; progress: number | null }
export type ProgressGrouping = { type: 'merge'; section_ids: string[]; name: string }
  | { type: 'split'; section_id: string; source_ids: string[]; name: string }
export type ProgressRecord = { id?: string; text: string; source_ids: string[] }
export type ProgressSection = {
  id: string
  name: string
  summary: string
  reason?: string
  stage: ProgressStage | null
  branch_ids: string[]
  source_ids: string[]
  conclusions: ProgressRecord[]
  questions: ProgressRecord[]
  remaining: ProgressRecord[]
  report?: { source_id: string; quote: string } | null
  origin: 'analysis' | 'model' | 'manual'
  verification_status?: string
  manual?: ProgressEdit
}

export function visibleProgress(item: ProgressSection) {
  const stage = item.manual ? item.manual.stage : item.stage
  return {
    name: item.manual?.name ?? item.name,
    stage,
    status: stage ? progressStages[stage].label : '待验证',
    value: item.manual?.progress ?? (stage ? progressStages[stage].progress : null),
  }
}
