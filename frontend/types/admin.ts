export type JsonObject = Record<string, unknown>;
export type AdminRole = "admin" | "editor" | "viewer";

export interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
}

export interface AdminPermissions {
  can_review: boolean;
  can_control_agents: boolean;
  can_manage_settings: boolean;
}

export interface AdminMeResponse {
  user: AdminUser;
  csrf_token: string;
  permissions: AdminPermissions;
}

export interface AdminLoginResponse {
  user: AdminUser;
  csrf_token: string;
  expires_at: string;
}

export interface BudgetStatus {
  provider: string;
  api_key_configured: boolean;
  daily_limit_usd: number;
  daily_spent_usd: number;
  daily_remaining_usd: number;
  monthly_limit_usd: number;
  monthly_spent_usd: number;
  monthly_remaining_usd: number;
  daily_exceeded: boolean;
  monthly_exceeded: boolean;
  budget_exceeded: boolean;
  running_agent_runs: number;
  max_concurrent_agent_runs: number;
  max_agent_retries: number;
  max_research_sources: number;
  max_articles_per_day: number;
}

export interface EventItem {
  id: string;
  kind: string;
  event_type: string;
  severity: "debug" | "info" | "warning" | "error" | "critical" | string;
  source: string;
  message: string;
  details?: JsonObject | null;
  created_at: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  agent_name?: string | null;
  story_id?: string | null;
}

export interface LatestAgentRun {
  id: string;
  status: string;
  task_type: string;
  story_id: string | null;
  story_headline: string | null;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  error_message: string | null;
}

export interface AgentCurrentTask {
  run_id: string;
  task_type: string;
  story_id: string | null;
  story_headline: string | null;
  started_at: string | null;
}

export interface AgentSummary {
  id: string;
  name: string;
  role: string;
  description: string | null;
  provider: string | null;
  model: string | null;
  task_type: string | null;
  is_active: boolean;
  is_paused: boolean;
  paused_reason: string | null;
  paused_by: string | null;
  control_updated_at: string | null;
  status: "working" | "idle" | "paused" | "disabled" | string;
  current_task: AgentCurrentTask | null;
  runs_total_30d: number;
  runs_completed_30d: number;
  runs_failed_30d: number;
  avg_duration_ms_30d: number | null;
  last_run_at: string | null;
  last_success_at: string | null;
  tokens_30d: number;
  cost_usd_30d: number;
  latest_run: LatestAgentRun | null;
}

export interface AgentRunItem extends LatestAgentRun {
  output_summary: JsonObject;
  retryable: boolean;
}

export interface AgentFailureItem {
  id: string;
  task_type: string;
  story_id: string | null;
  story_headline: string | null;
  started_at: string | null;
  finished_at: string | null;
  error_message: string | null;
  retryable: boolean;
}

export interface AgentEventItem {
  id: string;
  run_id: string | null;
  event_type: string;
  message: string;
  details: JsonObject;
  created_at: string | null;
}

export interface AgentModelUsage {
  provider: string;
  model: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
}

export interface AgentPromptPayload {
  id: string;
  version: number;
  prompt_text: string;
  is_active: boolean;
  created_by: string | null;
  created_at: string | null;
}

export interface AgentDetail extends AgentSummary {
  requests_30d: number;
  runs: AgentRunItem[];
  failures: AgentFailureItem[];
  events: AgentEventItem[];
  usage_by_model: AgentModelUsage[];
  prompt: AgentPromptPayload | null;
}

export interface DashboardAgent {
  id: string;
  name: string;
  role: string;
  status: string;
  model: string | null;
  task_type: string | null;
  current_task: AgentCurrentTask | null;
  last_run_at: string | null;
  latest_run: LatestAgentRun | null;
  runs_failed_30d: number;
  tokens_30d: number;
  cost_usd_30d: number;
}

export interface IngestionRecentItem {
  id: string;
  source_name: string | null;
  status: string;
  fetched_count: number;
  inserted_count: number;
  duplicate_count: number;
  error_count: number;
  error_message: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface DashboardOverview {
  generated_at: string;
  range: { key: string; start: string; end: string };
  stats: {
    articles_published: number;
    articles_approved_awaiting_publication: number;
    articles_pending_approval: number;
    articles_total: number;
    stories_total: number;
    stories_published: number;
    stories_in_progress: number;
    stories_needing_attention: number;
    agents_total: number;
    agents_working: number;
    agents_idle: number;
    agents_paused: number;
    agents_disabled: number;
  };
  range_stats: {
    stories_discovered: number;
    articles_created: number;
    articles_published: number;
    agent_runs: number;
    agent_runs_completed: number;
    agent_runs_failed: number;
    llm_requests: number;
    llm_tokens: number;
    llm_cost_usd: number;
    ingestion_runs: number;
    ingestion_fetched: number;
    ingestion_inserted: number;
    ingestion_errors: number;
    ingestion_failed_runs: number;
  };
  budget: BudgetStatus;
  queue: { running_agent_runs: number; max_concurrent_agent_runs: number };
  agents: DashboardAgent[];
  ingestion: {
    runs: number;
    fetched: number;
    inserted: number;
    errors: number;
    failed_runs: number;
    last_run_at: string | null;
    last_status: string | null;
    recent: IngestionRecentItem[];
  };
  recent_events: EventItem[];
  errors: EventItem[];
}

export interface ArticleSection {
  heading?: string;
  paragraphs?: string[];
  [key: string]: unknown;
}

export interface ArticlePayload {
  id: string;
  story_id: string | null;
  title: string;
  slug: string;
  summary: string | null;
  content: { sections?: ArticleSection[]; [key: string]: unknown };
  category: string | null;
  status: string;
  seo_title: string | null;
  seo_description: string | null;
  seo_metadata: JsonObject;
  source_urls: (string | JsonObject)[];
  featured_image_url: string | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface StoryPayload {
  id: string;
  headline: string;
  description: string | null;
  category: string | null;
  status: string;
  priority: number;
  metadata: JsonObject;
  discovered_at: string | null;
  updated_at: string | null;
}

export interface SourcePayload {
  id: string;
  title: string;
  url: string;
  canonical_url?: string;
  summary?: string | null;
  source_name?: string | null;
  publisher?: string | null;
  published_at?: string | null;
  fetched_at?: string | null;
  citation_note?: string | null;
  relevance_score?: number | null;
  cited_in_article?: boolean;
}

export interface ResearchPayload {
  id: string;
  findings: {
    topic?: string;
    summary?: string;
    key_facts?: JsonObject[];
    unverified_claims?: string[];
    missing_information?: string[];
    recommended_angle?: string;
    sources?: JsonObject[];
    contradictions?: string[];
    validation?: JsonObject;
    [key: string]: unknown;
  };
  confidence_score: number | null;
  created_at: string | null;
}

export interface FactCheckPayload {
  id: string;
  decision: string;
  risk_level: string | null;
  report: {
    verified_claims?: {
      claim?: string;
      status?: string;
      evidence_url?: string | null;
      evidence_excerpt?: string | null;
      notes?: string | null;
    }[];
    unsupported_claims?: string[];
    contradictions?: { description?: string; source_urls?: string[]; claims?: string[] }[];
    recommendations?: string[];
    [key: string]: unknown;
  };
  created_at: string | null;
}

export interface EditorialReviewPayload {
  id: string;
  review_type: string;
  decision: string;
  score: number | null;
  report: {
    issues?: string[];
    revision_instructions?: string[];
    rationale?: string;
    conflicting_findings?: string[];
    workflow_notes?: string | null;
    checks?: Record<string, string>;
    requires_human_review?: boolean;
    [key: string]: unknown;
  };
  requires_human_review: boolean;
  created_at: string | null;
}

export interface ClaimEvidencePayload {
  id: string;
  source_url: string;
  source_title: string | null;
  supporting_excerpt: string | null;
  evidence_type: string;
  confidence_score: number | null;
  accessed_at: string | null;
}

export interface ClaimPayload {
  id: string;
  claim_text: string;
  claim_type: string | null;
  status: string;
  created_at: string | null;
  evidence: ClaimEvidencePayload[];
}

export interface ArticleRevisionPayload {
  id: string;
  revision_number: number;
  title: string;
  content: JsonObject;
  change_reason: string | null;
  created_at: string | null;
}

export interface HumanApprovalPayload {
  id: string;
  decision: string;
  reviewer_id: string | null;
  comments: string | null;
  created_at: string | null;
}

export interface TransitionPayload {
  id: string;
  story_id?: string | null;
  article_id?: string | null;
  from_state: string | null;
  to_state: string;
  actor_type: string;
  actor_id: string | null;
  reason: string | null;
  details: JsonObject;
  created_at: string | null;
}

export interface AgentRunSummary {
  id: string;
  agent_name: string | null;
  task_type: string;
  status: string;
  error_message: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string | null;
}

export interface ReviewActions {
  can_approve: boolean;
  can_reject: boolean;
  can_request_revision: boolean;
  can_hold: boolean;
  can_publish: boolean;
  can_edit: boolean;
  can_retry: boolean;
}

export interface ArticleReviewPayload {
  auto_publish_after_approval: boolean;
  article: ArticlePayload;
  story: StoryPayload | null;
  current_state: string;
  waiting_since: string | null;
  actions: ReviewActions;
  risk_warnings: string[];
  sources: SourcePayload[];
  research: ResearchPayload | null;
  fact_check: FactCheckPayload | null;
  claims: ClaimPayload[];
  reviews: EditorialReviewPayload[];
  revisions: ArticleRevisionPayload[];
  approvals: HumanApprovalPayload[];
  transitions: TransitionPayload[];
  agent_runs: AgentRunSummary[];
}

export interface ApprovalListItem {
  article_id: string;
  story_id: string | null;
  title: string;
  slug?: string;
  summary: string | null;
  category: string | null;
  current_state: string;
  article_status: string;
  story_status: string | null;
  priority: number | null;
  headline: string | null;
  sensitive_topics: string[];
  fact_check_decision: string | null;
  fact_check_risk: string | null;
  qa_decision: string | null;
  qa_score: number | null;
  published_at?: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface PaginatedApprovals {
  total: number;
  limit: number;
  offset: number;
  items: ApprovalListItem[];
  auto_publish_after_approval: boolean;
}

export interface WorkflowItem {
  story_id: string;
  headline: string;
  description: string | null;
  category: string | null;
  status: string;
  priority: number;
  article_id: string | null;
  article_title: string | null;
  article_status: string | null;
  discovered_at: string | null;
  updated_at: string | null;
  age_hours: number | null;
  stuck: boolean;
  sensitive_topics: string[];
  reason: string | null;
  last_transition: {
    from_state: string | null;
    to_state: string;
    actor_type: string;
    actor_id: string | null;
    reason: string | null;
    created_at: string | null;
  } | null;
  last_agent_run: {
    id: string;
    agent_name: string | null;
    task_type: string;
    status: string;
    error_message: string | null;
    started_at: string | null;
    finished_at: string | null;
  } | null;
}

export interface WorkflowColumn {
  state: string;
  count: number;
  items: WorkflowItem[];
  truncated: boolean;
}

export interface WorkflowBoard {
  generated_at: string;
  total: number;
  counts: Record<string, number>;
  columns: WorkflowColumn[];
  stuck_thresholds_hours: { active: number; review: number };
  stuck_count: number;
}

export interface StageDuration {
  state: string;
  entered_at: string | null;
  left_at: string | null;
  duration_ms: number;
  next_state: string | null;
}

export interface WorkflowInfo {
  story_id: string;
  current_state: string;
  article_id: string | null;
  age_hours: number | null;
  stuck: boolean;
  stuck_thresholds_hours: { active: number; review: number };
  total_duration_ms: number | null;
  stage_durations: StageDuration[];
  can_retry: boolean;
  latest_agent_run: {
    id: string;
    task_type: string;
    status: string;
    error_message: string | null;
    started_at: string | null;
    finished_at: string | null;
  } | null;
  failed_runs: {
    id: string;
    agent_name: string | null;
    task_type: string;
    error_message: string | null;
    started_at: string | null;
    finished_at: string | null;
  }[];
}

export interface WorkflowDetail extends ArticleReviewPayload {
  story: StoryPayload;
  workflow: WorkflowInfo;
}

export interface ResearchItem {
  story_id: string;
  headline: string;
  description: string | null;
  category: string | null;
  status: string;
  priority: number;
  discovered_at: string | null;
  updated_at: string | null;
  article_id: string | null;
  article_title: string | null;
  article_status: string | null;
  research: ResearchPayload | null;
  fact_check: FactCheckPayload | null;
  sources_count: number;
  claims_count: number;
  evidence_count: number;
}

export interface UsageTotals {
  requests: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number;
  avg_duration_ms: number | null;
  agent_runs: number;
  failed_agent_runs: number;
  failed_requests: number;
  failed_cost_usd: number;
  failure_rate: number;
}

export interface UsageDailyPoint {
  date: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
}

export interface UsageByAgent {
  agent_name: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number;
}

export interface UsageByModel {
  provider: string;
  model: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  cost_usd: number;
}

export interface UsageByArticle {
  article_id: string | null;
  title: string;
  story_id: string | null;
  story_headline: string | null;
  requests: number;
  total_tokens: number;
  cost_usd: number;
}

export interface UsageFailedRun {
  id: string;
  agent_name: string | null;
  task_type: string;
  story_id: string | null;
  story_headline: string | null;
  error_message: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface UsageRecentRequest {
  id: string;
  provider: string;
  model: string;
  agent_name: string | null;
  task_type: string | null;
  run_status: string | null;
  story_id: string | null;
  story_headline: string | null;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  duration_ms: number | null;
  created_at: string | null;
}

export interface UsageAnalytics {
  range: { key: string; start: string; end: string };
  budget: BudgetStatus;
  totals: UsageTotals;
  daily: UsageDailyPoint[];
  by_agent: UsageByAgent[];
  by_model: UsageByModel[];
  by_article: UsageByArticle[];
  failed_runs: UsageFailedRun[];
  recent_requests: UsageRecentRequest[];
}

export interface ScheduledJob {
  id: string;
  job_name: string;
  task_name: string;
  description: string | null;
  interval_minutes: number;
  enabled: boolean;
  last_run_at: string | null;
  last_status: string | null;
  last_error: string | null;
  last_task_id: string | null;
  next_run_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface JobExecution {
  id: string;
  event_type: string;
  severity: string;
  message: string;
  details: JsonObject;
  created_at: string | null;
}

export interface JobsResponse {
  jobs: ScheduledJob[];
  executions: JobExecution[];
  beat: { heartbeat: string | null; running: boolean };
  generated_at: string;
}

export interface SettingsModel {
  task_type: string;
  provider: string;
  model: string;
  env_default_model: string;
  temperature: number | null;
  max_output_tokens: number | null;
  is_active: boolean;
  source: string;
  updated_at: string | null;
}

export interface SettingsPrompt {
  agent_name: string;
  role: string;
  description: string | null;
  task_type: string;
  resolved_model: string;
  prompt_source: string;
  prompt_version: number;
  prompt_text: string;
  prompt_created_by: string | null;
  prompt_created_at: string | null;
}

export interface SettingsProvider {
  id: string;
  label: string;
  configured: boolean;
  base_url: string;
}

export interface SettingsVoiceOption {
  id: string;
  label: string;
  provider: "google" | "edge" | string;
  model_family: string;
  gender: string;
  language_code: string;
  cost_per_million_chars_usd: number;
}

export interface SettingsPayload {
  runtime: Record<string, number | boolean | string>;
  runtime_defaults: Record<string, number | boolean | string>;
  models: SettingsModel[];
  default_routing: Record<string, string>;
  prompts: SettingsPrompt[];
  video_tts: {
    google_configured: boolean;
    providers: { id: string; label: string; configured: boolean }[];
    voices: SettingsVoiceOption[];
  };
  system: {
    environment: string;
    provider: string;
    api_key_configured: boolean;
    providers: SettingsProvider[];
  };
}

export interface SystemHealthComponent {
  key: string;
  name: string;
  status: "healthy" | "warning" | "error" | string;
  message: string;
  latency_ms: number | null;
  details: JsonObject;
  checked_at: string;
}

export interface SystemHealth {
  status: "healthy" | "degraded" | "unhealthy" | string;
  checked_at: string;
  environment: string;
  components: SystemHealthComponent[];
}

export interface AuditLogItem {
  id: string;
  actor_type: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: JsonObject;
  created_at: string | null;
}

export interface AuditLogResponse {
  total: number;
  limit: number;
  offset: number;
  items: AuditLogItem[];
}

export interface AgentListResponse {
  items: AgentSummary[];
  generated_at: string;
}

export interface AgentRunsResponse {
  total: number;
  limit: number;
  offset: number;
  items: AgentRunItem[];
}

export interface ResearchListResponse {
  items: ResearchItem[];
  generated_at: string;
}

export interface EventsResponse {
  items: EventItem[];
  has_more: boolean;
  next_cursor: { created_at: string; id: string } | null;
  generated_at: string;
}

export interface AgentControlResponse {
  action: string;
  agent: AgentDetail;
}

export interface VideoSummary {
  id: string;
  article_id: string;
  title: string;
  slug: string;
  format: "SHORT" | "LONG" | string;
  status: string;
  width: number;
  height: number;
  fps: number;
  target_duration_seconds: number;
  current_script_id: string | null;
  current_storyboard_id: string | null;
  current_render_id: string | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  article: {
    id: string;
    title: string;
    slug: string;
    status: string;
    featured_image_url?: string | null;
  } | null;
}

export interface VideoPauseCue {
  after: string;
  kind: "micro" | "short" | "medium" | "long" | "breath" | string;
}

export interface VideoDelivery {
  tone: string;
  pace: string;
  pause_cues: VideoPauseCue[];
}

export interface VideoScriptSegment {
  segment_number: number;
  narration: string;
  estimated_duration_seconds: number;
  delivery?: VideoDelivery | null;
  source_claim_ids: string[];
}

export interface VideoScriptData {
  id: string;
  version: number;
  title: string;
  language: string;
  hook: string;
  segments: VideoScriptSegment[];
  closing_text: string;
  source_urls: string[];
  target_duration_seconds: number;
  model_name: string | null;
  provider: string | null;
  created_at: string | null;
}

export interface VideoCaption {
  start: number;
  end: number;
  text: string;
}

export interface VideoSceneData {
  scene_number: number;
  duration_seconds: number;
  start_seconds?: number;
  visual_type: string;
  illustration_key?: string;
  characters?: string[];
  props?: string[];
  setting?: string;
  mood?: string;
  character_actions?: string[];
  camera_move?: string;
  fx?: string[];
  narration: string;
  delivery?: VideoDelivery | null;
  on_screen_text?: string | null;
  visual_instructions?: string;
  transition?: string;
  source_claim_ids?: string[];
  audio_file?: string;
  audio_storage_key?: string;
  audio_provider?: string;
  audio_voice?: string;
  audio_alignment?: string;
  captions?: VideoCaption[];
}

export interface VideoAudioMetadata {
  voice?: string;
  voices?: string[];
  provider?: string;
  providers?: string[];
  provider_ids?: string;
  model_family?: string;
  language_code?: string;
  speaking_rate?: number;
  characters?: number;
  estimated_cost_usd?: number;
  fallback_used?: boolean;
  fallback_reason?: string | null;
  alignment?: string;
  license_type?: string;
  attribution?: string;
  complete_file?: string | null;
  complete_storage_key?: string | null;
  subtitles_srt?: string;
  subtitles_vtt?: string;
  generated_at?: string;
  segments?: number;
  captions?: number;
}


export interface VideoCharacterLook {
  outfit?: string | null;
  hair_style?: string | null;
  glasses?: boolean | null;
  facial_hair?: boolean | null;
  accent?: string | null;
}

export interface VideoTimedAction {
  action: string;
  start_seconds: number;
  end_seconds?: number | null;
  intensity?: number;
}

export interface VideoCharacterPlan {
  role: string;
  look?: VideoCharacterLook | null;
  x_percent: number;
  bottom_percent: number;
  scale: number;
  entrance: string;
  entrance_seconds: number;
  emotion: string;
  talking: boolean;
  gaze: string;
  actions: VideoTimedAction[];
}

export interface VideoPropPlan {
  prop: string;
  x_percent: number;
  y_percent: number;
  scale: number;
  enter_seconds: number;
  exit_seconds?: number | null;
  motion: string;
  speed: number;
}

export interface VideoShotPlan {
  shot_number: number;
  start_seconds: number;
  end_seconds: number;
  setting: string;
  camera_move: string;
  fx: string[];
  characters: VideoCharacterPlan[];
  props: VideoPropPlan[];
  transition_in: string;
  action_summary: string;
}

export interface VideoSceneEditPlan {
  scene_number: number;
  scene_theme: string;
  shots: VideoShotPlan[];
}

export interface VideoEditPlan {
  title: string;
  creative_direction: string;
  scenes: VideoSceneEditPlan[];
}

export interface VideoEditPlanMeta {
  generated_at: string | null;
  model: string | null;
  agent_run_id: string | null;
  scene_count: number;
  shot_count: number;
  missing_scenes?: number[];
}

export interface VideoStoryboardData {
  id: string;
  version: number;
  storyboard_data: JsonObject;
  format: string | null;
  width: number | null;
  height: number | null;
  fps: number | null;
  scenes: VideoSceneData[];
  audio?: VideoAudioMetadata;
  edit_plan?: VideoEditPlan | null;
  edit_plan_meta?: VideoEditPlanMeta | null;
  created_at: string | null;
}

export interface VideoRenderData {
  id: string;
  version: number;
  render_type: "preview" | "final" | string;
  status: string;
  storage_key: string | null;
  url: string | null;
  checksum: string | null;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  file_size_bytes: number | null;
  error_message: string | null;
  created_at: string | null;
  completed_at: string | null;
}

export interface VideoAssetData {
  id: string;
  asset_type: string;
  storage_key: string;
  url: string;
  source_url: string | null;
  provider: string | null;
  license_type: string | null;
  license_url: string | null;
  attribution: string | null;
  checksum: string | null;
  created_at: string | null;
}

export interface VideoApprovalData {
  id: string;
  render_id: string;
  reviewer_id: string | null;
  decision: string;
  comments: string | null;
  created_at: string | null;
}

export interface VideoDetail extends Omit<VideoSummary, "article"> {
  article: {
    id: string;
    title: string;
    slug: string;
    summary?: string | null;
    status: string;
    category?: string | null;
    featured_image_url?: string | null;
    published_at?: string | null;
  } | null;
  script: VideoScriptData | null;
  storyboard: VideoStoryboardData | null;
  renders: VideoRenderData[];
  current_render: VideoRenderData | null;
  latest_render: VideoRenderData | null;
  assets: VideoAssetData[];
  approvals: VideoApprovalData[];
  current_approval: VideoApprovalData | null;
  statuses: {
    has_script: boolean;
    has_storyboard: boolean;
    has_renders: boolean;
    current_render_approved: boolean;
    can_publish: boolean;
  };
}

export interface VideoListResponse {
  items: VideoSummary[];
  total: number;
}

export interface EligibleArticle {
  id: string;
  title: string;
  slug: string;
  status: string;
  category: string | null;
  featured_image_url: string | null;
}

export interface EligibleArticlesResponse {
  items: EligibleArticle[];
}

export interface VideoEventItem {
  id: string;
  event_type: string;
  severity: string;
  message: string;
  details: JsonObject;
  created_at: string | null;
}

export interface VideoJobsResponse {
  video: VideoDetail | null;
  events: VideoEventItem[];
}
