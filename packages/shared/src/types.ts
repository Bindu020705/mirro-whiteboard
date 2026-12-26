export type Role = 'owner' | 'editor' | 'commenter' | 'viewer';

export const ROLES: readonly Role[] = ['owner', 'editor', 'commenter', 'viewer'] as const;

export type BoardObjectType = 'sticky' | 'rect' | 'ellipse' | 'text' | 'connector' | 'frame';

export const BOARD_OBJECT_TYPES: readonly BoardObjectType[] = [
  'sticky',
  'rect',
  'ellipse',
  'text',
  'connector',
  'frame',
] as const;

export interface BoardObjectStyle {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  textColor?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  opacity?: number;
  cornerRadius?: number;
}

export interface ConnectorEndpoint {
  objectId?: string;
  anchor?: 'top' | 'right' | 'bottom' | 'left' | 'center';
  x: number;
  y: number;
}

export interface BoardObject {
  id: string;
  type: BoardObjectType;
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  title?: string;
  src?: string;
  style?: BoardObjectStyle;
  from?: ConnectorEndpoint;
  to?: ConnectorEndpoint;
  points?: number[];
  zIndex?: number;
  rotation?: number;
  parentId?: string;
  updatedBy?: string;
  updatedAt?: number;
  createdBy?: string;
  createdAt?: number;
  aiJobId?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceDTO {
  id: string;
  name: string;
  description?: string;
  ownerId: string;
  role: Role;
  memberCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMemberDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  avatar?: string;
  role: Role;
  joinedAt: string;
}

export interface BoardDTO {
  id: string;
  workspaceId: string;
  title: string;
  description?: string;
  createdBy: string;
  role: Role;
  templateId?: string;
  objectCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface BoardMemberDTO {
  id: string;
  userId: string;
  name: string;
  email: string;
  avatar?: string;
  role: Role;
  addedAt: string;
}

export interface ShareLinkDTO {
  id: string;
  boardId: string;
  token: string;
  role: Role;
  expiresAt?: string | null;
  revokedAt?: string | null;
  createdBy: string;
  createdAt: string;
}

export interface CommentDTO {
  id: string;
  boardId: string;
  objectId?: string | null;
  parentId?: string | null;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  body: string;
  mentions: string[];
  resolved?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDTO {
  id: string;
  userId: string;
  type: 'comment' | 'mention' | 'share' | 'ai_complete' | 'ai_failed';
  title: string;
  message: string;
  boardId?: string;
  commentId?: string;
  actorId?: string;
  read: boolean;
  createdAt: string;
}

export type AIJobType =
  | 'cluster_stickies'
  | 'text_to_diagram'
  | 'board_summary'
  | 'critique_design'
  | 'extract_action_items';
export type AIJobStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface AIJobDTO {
  id: string;
  boardId: string;
  requestedBy: string;
  type: AIJobType;
  status: AIJobStatus;
  progress: number;
  input: Record<string, unknown>;
  result?: Record<string, unknown> | null;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BoardVersionDTO {
  id: string;
  boardId: string;
  versionNumber: number;
  label?: string;
  createdBy?: string;
  createdByName?: string;
  objectCount: number;
  isNamed: boolean;
  createdAt: string;
}

export interface PresenceState {
  userId: string;
  name: string;
  color: string;
  role: Role;
  cursor?: { x: number; y: number } | null;
  selection?: string[];
}

export interface AIClusterOutput {
  clusters: Array<{
    label: string;
    color?: string;
    noteIds: string[];
  }>;
}

export interface AIDiagramOutput {
  title?: string;
  nodes: Array<{
    tempId: string;
    type: 'rect' | 'ellipse' | 'sticky' | 'text' | 'frame';
    label: string;
    x: number;
    y: number;
    w: number;
    h: number;
    fill?: string;
    stroke?: string;
  }>;
  edges: Array<{
    fromTempId: string;
    toTempId: string;
    label?: string;
  }>;
}

export interface AISummaryOutput {
  overview: string;
  themes: string[];
  decisions: string[];
  actionItems: Array<{
    task: string;
    owner?: string;
    priority?: 'low' | 'medium' | 'high';
  }>;
  openQuestions: string[];
}

export interface AICritiqueOutput {
  summary: string;
  findings: Array<{
    objectId?: string | null;
    severity: 'info' | 'warning' | 'critical';
    category: string;
    comment: string;
  }>;
}

export type ActionItemPriority = 'low' | 'medium' | 'high';
export type ActionItemStatus = 'todo' | 'in_progress' | 'done';

export interface AIActionItemSuggestion {
  title: string;
  description: string;
  suggestedAssignee: string | null;
  priority: ActionItemPriority;
  dueDate: string | null;
  sourceObjectId: string | null;
  reason: string;
}

export interface AIActionItemsOutput {
  actionItems: AIActionItemSuggestion[];
}

export interface ActionItemDTO {
  id: string;
  boardId: string;
  workspaceId: string;
  title: string;
  description: string;
  assigneeId: string | null;
  assigneeName: string | null;
  creatorId: string;
  priority: ActionItemPriority;
  dueDate: string | null;
  sourceObjectIds: string[];
  status: ActionItemStatus;
  createdAt: string;
  updatedAt: string;
}

export type TemplateId = 'blank' | 'brainstorming' | 'retrospective' | 'user_journey' | 'system_design';

export interface BoardTemplate {
  id: TemplateId;
  name: string;
  description: string;
  category: string;
  objects: Omit<BoardObject, 'id'>[];
}
