import mongoose, { Schema, type Document } from 'mongoose';
import type { Role, AIJobType, AIJobStatus } from '@mirro/shared';

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  refreshTokenHash?: string | null;
  avatar: string;
  tokenVersion: number;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true, select: false },
    refreshTokenHash: { type: String, select: false, default: null },
    avatar: { type: String, default: '' },
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'users' }
);

export interface IWorkspace extends Document {
  name: string;
  description: string;
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}

const WorkspaceSchema = new Schema<IWorkspace>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, default: '', maxlength: 400 },
    ownerId: { type: String, required: true, index: true },
  },
  { timestamps: true, collection: 'workspaces' }
);

export interface IWorkspaceMember extends Document {
  workspaceId: string;
  userId: string;
  role: Role;
  createdAt: Date;
  updatedAt: Date;
}

const WorkspaceMemberSchema = new Schema<IWorkspaceMember>(
  {
    workspaceId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    role: { type: String, enum: ['owner', 'editor', 'commenter', 'viewer'], required: true },
  },
  { timestamps: true, collection: 'workspace_members' }
);
WorkspaceMemberSchema.index({ workspaceId: 1, userId: 1 }, { unique: true });

export interface IBoard extends Document {
  workspaceId: string;
  title: string;
  description: string;
  createdBy: string;
  templateId: string;
  objectCount: number;
  isEvalBoard: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const BoardSchema = new Schema<IBoard>(
  {
    workspaceId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', maxlength: 500 },
    createdBy: { type: String, required: true },
    templateId: { type: String, default: 'blank' },
    objectCount: { type: Number, default: 0 },
    isEvalBoard: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'boards' }
);
BoardSchema.index({ workspaceId: 1, updatedAt: -1 });

export interface IBoardMember extends Document {
  boardId: string;
  userId: string;
  role: Role;
  createdAt: Date;
  updatedAt: Date;
}

const BoardMemberSchema = new Schema<IBoardMember>(
  {
    boardId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    role: { type: String, enum: ['owner', 'editor', 'commenter', 'viewer'], required: true },
  },
  { timestamps: true, collection: 'board_members' }
);
BoardMemberSchema.index({ boardId: 1, userId: 1 }, { unique: true });

export interface IBoardShareLink extends Document {
  boardId: string;
  token: string;
  role: Role;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

const BoardShareLinkSchema = new Schema<IBoardShareLink>(
  {
    boardId: { type: String, required: true, index: true },
    token: { type: String, required: true, unique: true, index: true },
    role: { type: String, enum: ['editor', 'commenter', 'viewer'], required: true },
    expiresAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
  },
  { timestamps: true, collection: 'share_links' }
);

export interface IComment extends Document {
  boardId: string;
  objectId: string | null;
  parentId: string | null;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  body: string;
  mentions: string[];
  resolved: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CommentSchema = new Schema<IComment>(
  {
    boardId: { type: String, required: true, index: true },
    objectId: { type: String, default: null, index: true },
    parentId: { type: String, default: null },
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    authorAvatar: { type: String, default: '' },
    body: { type: String, required: true, maxlength: 4000 },
    mentions: { type: [String], default: [] },
    resolved: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'comments' }
);
CommentSchema.index({ boardId: 1, createdAt: 1 });

export interface INotification extends Document {
  userId: string;
  type: 'comment' | 'mention' | 'share' | 'ai_complete' | 'ai_failed';
  title: string;
  message: string;
  boardId?: string;
  commentId?: string;
  actorId?: string;
  read: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: String, required: true, index: true },
    type: {
      type: String,
      enum: ['comment', 'mention', 'share', 'ai_complete', 'ai_failed'],
      required: true,
    },
    title: { type: String, required: true },
    message: { type: String, required: true },
    boardId: { type: String },
    commentId: { type: String },
    actorId: { type: String },
    read: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'notifications' }
);
NotificationSchema.index({ userId: 1, createdAt: -1 });

export interface IAIJob extends Document {
  boardId: string;
  requestedBy: string;
  type: AIJobType;
  status: AIJobStatus;
  progress: number;
  input: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const AIJobSchema = new Schema<IAIJob>(
  {
    boardId: { type: String, required: true, index: true },
    requestedBy: { type: String, required: true },
    type: {
      type: String,
      enum: [
        'cluster_stickies',
        'text_to_diagram',
        'board_summary',
        'critique_design',
        'extract_action_items',
      ],
      required: true,
    },
    status: {
      type: String,
      enum: ['queued', 'processing', 'completed', 'failed'],
      default: 'queued',
    },
    progress: { type: Number, default: 0 },
    input: { type: Schema.Types.Mixed, default: {} },
    result: { type: Schema.Types.Mixed, default: null },
    error: { type: String, default: null },
  },
  { timestamps: true, collection: 'ai_jobs' }
);

export interface IBoardVersion extends Document {
  boardId: string;
  versionNumber: number;
  label?: string;
  state: Buffer;
  objectCount: number;
  isNamed: boolean;
  createdBy?: string;
  createdByName?: string;
  createdAt: Date;
}

const BoardVersionSchema = new Schema<IBoardVersion>(
  {
    boardId: { type: String, required: true, index: true },
    versionNumber: { type: Number, required: true },
    label: { type: String },
    state: { type: Buffer, required: true },
    objectCount: { type: Number, required: true, default: 0 },
    isNamed: { type: Boolean, default: false },
    createdBy: { type: String },
    createdByName: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'board_versions' }
);
BoardVersionSchema.index({ boardId: 1, versionNumber: -1 });

export const User: mongoose.Model<IUser> =
  (mongoose.models.User as mongoose.Model<IUser>) || mongoose.model<IUser>('User', UserSchema);
export const Workspace: mongoose.Model<IWorkspace> =
  (mongoose.models.Workspace as mongoose.Model<IWorkspace>) ||
  mongoose.model<IWorkspace>('Workspace', WorkspaceSchema);
export const WorkspaceMember: mongoose.Model<IWorkspaceMember> =
  (mongoose.models.WorkspaceMember as mongoose.Model<IWorkspaceMember>) ||
  mongoose.model<IWorkspaceMember>('WorkspaceMember', WorkspaceMemberSchema);
export const Board: mongoose.Model<IBoard> =
  (mongoose.models.Board as mongoose.Model<IBoard>) || mongoose.model<IBoard>('Board', BoardSchema);
export const BoardMember: mongoose.Model<IBoardMember> =
  (mongoose.models.BoardMember as mongoose.Model<IBoardMember>) ||
  mongoose.model<IBoardMember>('BoardMember', BoardMemberSchema);
export const BoardShareLink: mongoose.Model<IBoardShareLink> =
  (mongoose.models.BoardShareLink as mongoose.Model<IBoardShareLink>) ||
  mongoose.model<IBoardShareLink>('BoardShareLink', BoardShareLinkSchema);
export const Comment: mongoose.Model<IComment> =
  (mongoose.models.Comment as mongoose.Model<IComment>) ||
  mongoose.model<IComment>('Comment', CommentSchema);
export const Notification: mongoose.Model<INotification> =
  (mongoose.models.Notification as mongoose.Model<INotification>) ||
  mongoose.model<INotification>('Notification', NotificationSchema);
export const AIJob: mongoose.Model<IAIJob> =
  (mongoose.models.AIJob as mongoose.Model<IAIJob>) || mongoose.model<IAIJob>('AIJob', AIJobSchema);
export interface IActionItem extends Document {
  boardId: string;
  workspaceId: string;
  title: string;
  description: string;
  assigneeId: string | null;
  assigneeName: string | null;
  creatorId: string;
  priority: 'low' | 'medium' | 'high';
  dueDate: string | null;
  sourceObjectIds: string[];
  status: 'todo' | 'in_progress' | 'done';
  createdAt: Date;
  updatedAt: Date;
}

const ActionItemSchema = new Schema<IActionItem>(
  {
    boardId: { type: String, required: true, index: true },
    workspaceId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', maxlength: 1000 },
    assigneeId: { type: String, default: null, index: true },
    assigneeName: { type: String, default: null },
    creatorId: { type: String, required: true },
    priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    dueDate: { type: String, default: null },
    sourceObjectIds: { type: [String], default: [] },
    status: { type: String, enum: ['todo', 'in_progress', 'done'], default: 'todo', index: true },
  },
  { timestamps: true, collection: 'action_items' }
);
ActionItemSchema.index({ boardId: 1, status: 1, createdAt: -1 });

export const BoardVersion: mongoose.Model<IBoardVersion> =
  (mongoose.models.BoardVersion as mongoose.Model<IBoardVersion>) ||
  mongoose.model<IBoardVersion>('BoardVersion', BoardVersionSchema);
export const ActionItem: mongoose.Model<IActionItem> =
  (mongoose.models.ActionItem as mongoose.Model<IActionItem>) ||
  mongoose.model<IActionItem>('ActionItem', ActionItemSchema);
