/** Cheapest adequate vision model for evidence extraction. Override with IDENTIFY_MODEL. */
export const DEFAULT_IDENTIFY_MODEL = 'grok-4.20-0309-non-reasoning'
export const EVIDENCE_MODEL = 'grok-4.20-0309-non-reasoning'

/** Search model used for checklist and comps. Override with RESEARCH_MODEL or MODEL. */
export const DEFAULT_RESEARCH_MODEL = 'grok-4.20-0309-non-reasoning'

export const BENCHMARK_MODELS = [
  'grok-4.20-0309-non-reasoning',
  'grok-4.20-0309-reasoning',
  'grok-4.20-multi-agent-0309',
  'grok-4.3',
  'grok-4.5',
  'grok-4.6',
  'grok-4.7',
] as const
