import type { Role } from './types.js';

export type PermissionAction =
  | 'board:view'
  | 'board:edit'
  | 'board:delete'
  | 'board:share'
  | 'board:manage_members'
  | 'board:restore_version'
  | 'comment:create'
  | 'comment:delete_own'
  | 'comment:delete_any'
  | 'ai:run'
  | 'ai:summary'
  | 'workspace:edit'
  | 'workspace:delete'
  | 'workspace:manage_members';

const ROLE_PERMISSIONS: Record<Role, ReadonlySet<PermissionAction>> = {
  owner: new Set<PermissionAction>([
    'board:view',
    'board:edit',
    'board:delete',
    'board:share',
    'board:manage_members',
    'board:restore_version',
    'comment:create',
    'comment:delete_own',
    'comment:delete_any',
    'ai:run',
    'ai:summary',
    'workspace:edit',
    'workspace:delete',
    'workspace:manage_members',
  ]),
  editor: new Set<PermissionAction>([
    'board:view',
    'board:edit',
    'board:restore_version',
    'comment:create',
    'comment:delete_own',
    'ai:run',
    'ai:summary',
  ]),
  commenter: new Set<PermissionAction>([
    'board:view',
    'comment:create',
    'comment:delete_own',
    'ai:summary',
  ]),
  viewer: new Set<PermissionAction>(['board:view']),
};

export function hasPermission(role: Role, action: PermissionAction): boolean {
  return ROLE_PERMISSIONS[role]?.has(action) ?? false;
}

export function canEditBoard(role: Role): boolean {
  return hasPermission(role, 'board:edit');
}

export function canCommentOnBoard(role: Role): boolean {
  return hasPermission(role, 'comment:create');
}

export function canManageBoard(role: Role): boolean {
  return hasPermission(role, 'board:manage_members');
}

export const ROLE_RANK: Record<Role, number> = {
  viewer: 1,
  commenter: 2,
  editor: 3,
  owner: 4,
};

export function highestRole(...roles: Array<Role | null | undefined>): Role | null {
  let best: Role | null = null;
  for (const r of roles) {
    if (!r) continue;
    if (!best || ROLE_RANK[r] > ROLE_RANK[best]) {
      best = r;
    }
  }
  return best;
}
