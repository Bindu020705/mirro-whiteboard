import mongoose, { Schema } from 'mongoose';

export interface IBoardSnapshot {
  boardId: string;
  state: Buffer;
  objectCount: number;
  lastUpdateId?: mongoose.Types.ObjectId | null;
  createdAt: Date;
}

const BoardSnapshotSchema = new Schema<IBoardSnapshot>(
  {
    boardId: { type: String, required: true, index: true },
    state: { type: Buffer, required: true },
    objectCount: { type: Number, required: true, default: 0 },
    lastUpdateId: { type: Schema.Types.ObjectId, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'board_snapshots' }
);
BoardSnapshotSchema.index({ boardId: 1, createdAt: -1 });

export interface IBoardUpdate {
  boardId: string;
  update: Buffer;
  origin?: string;
  userId?: string;
  createdAt: Date;
}

const BoardUpdateSchema = new Schema<IBoardUpdate>(
  {
    boardId: { type: String, required: true, index: true },
    update: { type: Buffer, required: true },
    origin: { type: String, default: 'client' },
    userId: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'board_updates' }
);
BoardUpdateSchema.index({ boardId: 1, _id: 1 });

export interface IBoardVersion {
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

const BoardSchema = new Schema(
  {
    workspaceId: { type: String, required: true, index: true },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    createdBy: { type: String, required: true },
    templateId: { type: String, default: 'blank' },
    objectCount: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'boards' }
);

const BoardMemberSchema = new Schema(
  {
    boardId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    role: { type: String, enum: ['owner', 'editor', 'commenter', 'viewer'], required: true },
  },
  { timestamps: true, collection: 'board_members' }
);
BoardMemberSchema.index({ boardId: 1, userId: 1 }, { unique: true });

const WorkspaceMemberSchema = new Schema(
  {
    workspaceId: { type: String, required: true, index: true },
    userId: { type: String, required: true, index: true },
    role: { type: String, enum: ['owner', 'editor', 'commenter', 'viewer'], required: true },
  },
  { timestamps: true, collection: 'workspace_members' }
);
WorkspaceMemberSchema.index({ workspaceId: 1, userId: 1 }, { unique: true });

const BoardShareLinkSchema = new Schema(
  {
    boardId: { type: String, required: true, index: true },
    token: { type: String, required: true, unique: true },
    role: { type: String, enum: ['editor', 'commenter', 'viewer'], required: true },
    expiresAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
    createdBy: { type: String, required: true },
  },
  { timestamps: true, collection: 'share_links' }
);

const UserSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    passwordHash: { type: String, select: false },
    refreshTokenHash: { type: String, select: false, default: null },
    avatar: { type: String, default: '' },
    tokenVersion: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'users' }
);

export const BoardSnapshot: mongoose.Model<IBoardSnapshot> =
  (mongoose.models.BoardSnapshot as mongoose.Model<IBoardSnapshot>) ||
  mongoose.model<IBoardSnapshot>('BoardSnapshot', BoardSnapshotSchema);
export const BoardUpdate: mongoose.Model<IBoardUpdate> =
  (mongoose.models.BoardUpdate as mongoose.Model<IBoardUpdate>) ||
  mongoose.model<IBoardUpdate>('BoardUpdate', BoardUpdateSchema);
export const BoardVersion: mongoose.Model<IBoardVersion> =
  (mongoose.models.BoardVersion as mongoose.Model<IBoardVersion>) ||
  mongoose.model<IBoardVersion>('BoardVersion', BoardVersionSchema);
export const Board: mongoose.Model<Record<string, any>> =
  (mongoose.models.Board as mongoose.Model<Record<string, any>>) ||
  mongoose.model('Board', BoardSchema);
export const BoardMember: mongoose.Model<Record<string, any>> =
  (mongoose.models.BoardMember as mongoose.Model<Record<string, any>>) ||
  mongoose.model('BoardMember', BoardMemberSchema);
export const WorkspaceMember: mongoose.Model<Record<string, any>> =
  (mongoose.models.WorkspaceMember as mongoose.Model<Record<string, any>>) ||
  mongoose.model('WorkspaceMember', WorkspaceMemberSchema);
export const BoardShareLink: mongoose.Model<Record<string, any>> =
  (mongoose.models.BoardShareLink as mongoose.Model<Record<string, any>>) ||
  mongoose.model('BoardShareLink', BoardShareLinkSchema);
export const User: mongoose.Model<Record<string, any>> =
  (mongoose.models.User as mongoose.Model<Record<string, any>>) ||
  mongoose.model('User', UserSchema);
