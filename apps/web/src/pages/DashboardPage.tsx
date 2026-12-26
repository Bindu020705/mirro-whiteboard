import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  LogOut,
  Users,
  LayoutGrid,
  FolderPlus,
  Trash2,
  X,
  Clock,
  Layers,
  ChevronDown,
  Check,
} from 'lucide-react';
import {
  BOARD_TEMPLATES,
  type BoardDTO,
  type TemplateId,
  type WorkspaceDTO,
  type WorkspaceMemberDTO,
} from '@mirro/shared';
import { apiFetch } from '../lib/api';
import { useAuthStore } from '../store/useAuthStore';
import { NotificationsBell } from '../components/NotificationsBell';
import { CursorShimmer } from '../components/CursorShimmer';

type DashboardRole =
  | 'All teams'
  | 'Engineering'
  | 'Product management'
  | 'Project management'
  | 'Design'
  | 'Agile Coach';

const ROLE_OPTIONS: DashboardRole[] = [
  'All teams',
  'Engineering',
  'Product management',
  'Project management',
  'Design',
  'Agile Coach',
];

interface RoleStarterCard {
  key: string;
  templateId: TemplateId;
  name: string;
  description: string;
  badge: string;
}

const ROLE_CONFIG: Record<
  DashboardRole,
  { subtitle: string; cards: RoleStarterCard[] }
> = {
  'All teams': {
    subtitle: 'Pick a starter board for any team workflow.',
    cards: BOARD_TEMPLATES.map((tpl) => ({
      key: tpl.id,
      templateId: tpl.id,
      name: tpl.name,
      description: tpl.description,
      badge: tpl.category,
    })),
  },
  Engineering: {
    subtitle: 'Architect systems, run retros, and ship faster.',
    cards: [
      {
        key: 'eng-system',
        templateId: 'system_design',
        name: 'Architecture Diagram',
        description: 'Sketch services, databases, queues, and run AI critique.',
        badge: 'System Design',
      },
      {
        key: 'eng-retro',
        templateId: 'retrospective',
        name: 'Tech Debt & Sprint Retro',
        description: 'Review deploys, bottlenecks, and engineering action items.',
        badge: 'Retro',
      },
      {
        key: 'eng-postmortem',
        templateId: 'blank',
        name: 'Incident Post-Mortem',
        description: 'Blank canvas for timelines, root cause, and fixes.',
        badge: 'Blank',
      },
    ],
  },
  'Product management': {
    subtitle: 'Map user journeys, prioritize features, and align stakeholders.',
    cards: [
      {
        key: 'pm-journey',
        templateId: 'user_journey',
        name: 'Product Discovery Map',
        description: 'Visualize user stages, pain points, and key opportunities.',
        badge: 'Journey',
      },
      {
        key: 'pm-brainstorm',
        templateId: 'brainstorming',
        name: 'Feature Prioritization',
        description: 'Collect feature ideas and auto-cluster themes with AI.',
        badge: 'Ideation',
      },
      {
        key: 'pm-prd',
        templateId: 'blank',
        name: 'PRD & Roadmap Canvas',
        description: 'Start fresh with a blank board for goals and specs.',
        badge: 'Blank',
      },
    ],
  },
  'Project management': {
    subtitle: 'Track milestones, unblock dependencies, and run kickoffs.',
    cards: [
      {
        key: 'pgm-kickoff',
        templateId: 'brainstorming',
        name: 'Project Kickoff',
        description: 'Align scope, owners, deliverables, and open questions.',
        badge: 'Kickoff',
      },
      {
        key: 'pgm-risks',
        templateId: 'retrospective',
        name: 'Status & Risks Review',
        description: 'Separate wins, blockers, and next-step action items.',
        badge: 'Tracking',
      },
      {
        key: 'pgm-timeline',
        templateId: 'blank',
        name: 'Timeline & Milestones',
        description: 'Build a custom plan and share links with stakeholders.',
        badge: 'Blank',
      },
    ],
  },
  Design: {
    subtitle: 'Explore flows, critique layouts, and co-create experiences.',
    cards: [
      {
        key: 'des-journey',
        templateId: 'user_journey',
        name: 'UX Journey Flow',
        description: 'Map every touchpoint from discovery to collaboration.',
        badge: 'UX Flow',
      },
      {
        key: 'des-critique',
        templateId: 'brainstorming',
        name: 'Design Critique & Moodboard',
        description: 'Gather visual feedback with sticky notes and @mentions.',
        badge: 'Critique',
      },
      {
        key: 'des-wireframe',
        templateId: 'blank',
        name: 'Wireframe Playground',
        description: 'Sketch frames, shapes, and connectors freely.',
        badge: 'Blank',
      },
    ],
  },
  'Agile Coach': {
    subtitle: 'Facilitate retros, energize workshops, and turn ideas into actions.',
    cards: [
      {
        key: 'ag-retro',
        templateId: 'retrospective',
        name: 'Team Retrospective',
        description: 'What went well, what to improve, and clear action items.',
        badge: 'Agile',
      },
      {
        key: 'ag-workshop',
        templateId: 'brainstorming',
        name: 'Icebreaker & Workshop',
        description: 'Run live team ideation with timer, reactions, and AI clusters.',
        badge: 'Workshop',
      },
      {
        key: 'ag-charter',
        templateId: 'blank',
        name: 'Team Charter & Agreements',
        description: 'Co-author working agreements on a clean canvas.',
        badge: 'Blank',
      },
    ],
  },
};

const ROLE_STORAGE_KEY = 'mirro_dashboard_role';

export function DashboardPage() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();

  const [workspaces, setWorkspaces] = useState<WorkspaceDTO[]>([]);
  const [activeWsId, setActiveWsId] = useState<string | null>(null);
  const [boards, setBoards] = useState<BoardDTO[]>([]);
  const [members, setMembers] = useState<WorkspaceMemberDTO[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showNewWs, setShowNewWs] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [showNewBoard, setShowNewBoard] = useState(false);
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [newBoardTemplate, setNewBoardTemplate] = useState<TemplateId>('blank');
  const [showMembers, setShowMembers] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'editor' | 'commenter' | 'viewer'>('editor');

  const [selectedRole, setSelectedRole] = useState<DashboardRole>(() => {
    try {
      const saved = localStorage.getItem(ROLE_STORAGE_KEY) as DashboardRole | null;
      return saved && ROLE_OPTIONS.includes(saved) ? saved : 'All teams';
    } catch {
      return 'All teams';
    }
  });
  const [roleMenuOpen, setRoleMenuOpen] = useState(false);
  const roleMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem(ROLE_STORAGE_KEY, selectedRole);
    } catch {
      // ignore storage errors
    }
  }, [selectedRole]);

  useEffect(() => {
    if (!roleMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (roleMenuRef.current && !roleMenuRef.current.contains(e.target as Node)) {
        setRoleMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRoleMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [roleMenuOpen]);

  const activeWorkspace = workspaces.find((w) => w.id === activeWsId) ?? null;

  const loadWorkspaces = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ workspaces: WorkspaceDTO[] }>('/api/workspaces');
      setWorkspaces(data.workspaces);
      if (data.workspaces.length > 0 && !activeWsId) {
        setActiveWsId(data.workspaces[0].id);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWorkspaces();
  }, []);

  useEffect(() => {
    if (!activeWsId) return;
    void (async () => {
      try {
        const [b, m] = await Promise.all([
          apiFetch<{ boards: BoardDTO[] }>(`/api/workspaces/${activeWsId}/boards`),
          apiFetch<{ members: WorkspaceMemberDTO[] }>(`/api/workspaces/${activeWsId}/members`),
        ]);
        setBoards(b.boards);
        setMembers(m.members);
      } catch (err) {
        setError((err as Error).message);
      }
    })();
  }, [activeWsId]);

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWsName.trim()) return;
    try {
      const data = await apiFetch<{ workspace: WorkspaceDTO }>('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify({ name: newWsName.trim() }),
      });
      setWorkspaces((prev) => [data.workspace, ...prev]);
      setActiveWsId(data.workspace.id);
      setNewWsName('');
      setShowNewWs(false);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCreateBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWsId || !newBoardTitle.trim()) return;
    try {
      const data = await apiFetch<{ board: BoardDTO }>(`/api/workspaces/${activeWsId}/boards`, {
        method: 'POST',
        body: JSON.stringify({
          title: newBoardTitle.trim(),
          templateId: newBoardTemplate,
        }),
      });
      setShowNewBoard(false);
      setNewBoardTitle('');
      navigate(`/board/${data.board.id}`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDeleteBoard = async (board: BoardDTO) => {
    if (!window.confirm(`Delete "${board.title}"? This action cannot be undone.`)) return;
    try {
      await apiFetch(`/api/boards/${board.id}`, { method: 'DELETE' });
      setBoards((prev) => prev.filter((b) => b.id !== board.id));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWsId || !inviteEmail.trim()) return;
    try {
      await apiFetch(`/api/workspaces/${activeWsId}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      setInviteEmail('');
      const m = await apiFetch<{ members: WorkspaceMemberDTO[] }>(
        `/api/workspaces/${activeWsId}/members`
      );
      setMembers(m.members);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const filteredBoards = boards.filter((b) =>
    b.title.toLowerCase().includes(search.trim().toLowerCase())
  );

  const activeRoleConfig = ROLE_CONFIG[selectedRole];

  return (
    <div className="relative flex min-h-screen overflow-x-hidden bg-gradient-to-br from-[#F4F3FF] via-[#E8E6FF] to-[#D4CFFF] text-[#17182B]">
      <CursorShimmer dark={false} />
      {/* Soft floating ambient orbs matching Sign-in page (pure radial gradients — zero blur lag) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="animate-mirro-float absolute -left-20 -top-20 h-[420px] w-[420px] rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(255,255,255,0.72) 0%, transparent 70%)',
          }}
        />
        <div
          className="animate-mirro-float-alt absolute left-1/3 top-1/4 h-[520px] w-[520px] -translate-x-1/2 rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(111,91,255,0.2) 0%, transparent 70%)',
          }}
        />
        <div
          className="animate-mirro-float absolute -bottom-24 right-0 h-[480px] w-[480px] rounded-full"
          style={{
            background: 'radial-gradient(circle, rgba(129,112,255,0.24) 0%, transparent 70%)',
          }}
        />
      </div>

      {/* Sidebar */}
      <aside className="relative z-10 hidden w-64 flex-col border-r border-white/70 bg-white/65 backdrop-blur-md md:flex">
        <div className="flex items-center gap-2.5 border-b border-indigo-100/80 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#6C5BFF] to-[#4E46E5] text-sm font-extrabold text-white shadow-md shadow-indigo-500/25">
            M
          </div>
          <span className="text-base font-bold tracking-tight text-[#17182B]">Mirro</span>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#697386]">
              Workspaces
            </span>
            <button
              type="button"
              onClick={() => setShowNewWs(true)}
              className="rounded p-1 text-[#697386] hover:bg-[#F3F4F6] hover:text-[#20242C]"
              title="New workspace"
              aria-label="New workspace"
            >
              <FolderPlus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-1">
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => setActiveWsId(ws.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm transition ${
                  ws.id === activeWsId
                    ? 'bg-[#EEF2FF] font-medium text-[#5557D9]'
                    : 'text-[#20242C] hover:bg-[#F3F4F6]'
                }`}
              >
                <span className="truncate">{ws.name}</span>
                <span className="ml-2 text-[10px] capitalize text-[#697386]">{ws.role}</span>
              </button>
            ))}
          </div>

          {activeWorkspace && (
            <div className="mt-6 border-t border-[#E3E7ED] pt-4">
              <button
                type="button"
                onClick={() => setShowMembers(true)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-[#20242C] hover:bg-[#F3F4F6]"
              >
                <Users className="h-4 w-4 text-[#697386]" />
                Members ({members.length})
              </button>
            </div>
          )}
        </div>

        <div className="border-t border-[#E3E7ED] p-3">
          <div className="flex items-center justify-between rounded-lg px-2 py-1.5">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-[#20242C]">{user?.name}</div>
              <div className="truncate text-xs text-[#697386]">{user?.email}</div>
            </div>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/auth'))}
              className="rounded-lg p-2 text-[#697386] hover:bg-[#F3F4F6] hover:text-[#C2413B]"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <main className="relative z-10 flex-1 overflow-y-auto">
        <header className="relative z-40 flex flex-wrap items-center justify-between gap-4 border-b border-white/70 bg-white/60 px-6 py-4 backdrop-blur-md">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#17182B]">
              {activeWorkspace?.name ?? 'Your Workspaces'}
            </h1>
            <p className="text-xs text-[#5B5F7B]">
              {activeWorkspace?.description || 'Collaborate on shared infinite whiteboards.'}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative hidden sm:block">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C82A0]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search boards..."
                className="w-56 rounded-xl border border-white/80 bg-white/75 py-2 pl-9 pr-3 text-sm text-[#17182B] placeholder:text-[#7C82A0] shadow-sm transition focus:border-[#6C5BFF] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6C5BFF]/15"
              />
            </div>
            <NotificationsBell />
            <button
              type="button"
              onClick={() => setShowNewBoard(true)}
              disabled={!activeWorkspace}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#6C5BFF] to-[#4E46E5] px-4 py-2 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-indigo-500/30 disabled:opacity-50 disabled:hover:translate-y-0"
            >
              <Plus className="h-4 w-4" />
              Create board
            </button>
          </div>
        </header>

        <div className="p-6">
          {error && (
            <div className="mb-4 flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-[#C2413B]">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Quick templates row */}
          <section className="mb-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[#697386]">
                  Start from a template
                </h2>
                <p className="mt-0.5 text-xs text-[#697386]">
                  {selectedRole === 'All teams' ? (
                    activeRoleConfig.subtitle
                  ) : (
                    <>
                      <span className="font-medium text-[#5557D9]">{selectedRole}:</span>{' '}
                      {activeRoleConfig.subtitle}
                    </>
                  )}
                </p>
              </div>

              {/* Role filter dropdown */}
              <div ref={roleMenuRef} className="relative">
                {roleMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Filter templates by role"
                    className="absolute right-0 top-full z-40 mt-2 w-60 rounded-2xl border border-[#E3E7ED] bg-white p-2 shadow-xl"
                  >
                    {ROLE_OPTIONS.map((role) => {
                      const isSelected = role === selectedRole;
                      return (
                        <button
                          key={role}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onClick={() => {
                            setSelectedRole(role);
                            setRoleMenuOpen(false);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-[#20242C] transition hover:bg-[#F3F4F6]"
                        >
                          <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                            {isSelected && <Check className="h-4 w-4 text-[#20242C]" />}
                          </span>
                          <span>{role}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={roleMenuOpen}
                  onClick={() => setRoleMenuOpen((open) => !open)}
                  className={`inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-2 text-sm font-semibold text-[#20242C] shadow-sm transition ${
                    roleMenuOpen
                      ? 'border-[#2B59FF] ring-2 ring-[#2B59FF]/20'
                      : 'border-[#E3E7ED] hover:border-[#CBD5E1] hover:bg-[#F9FAFB]'
                  }`}
                >
                  <span>{selectedRole}</span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#475569] transition-transform duration-150 ${
                      roleMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>
            </div>

            <div
              key={selectedRole}
              className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
                selectedRole === 'All teams' ? 'lg:grid-cols-5' : 'lg:grid-cols-3'
              }`}
            >
              {activeRoleConfig.cards.map((card, idx) => (
                <button
                  key={card.key}
                  type="button"
                  style={{ animationDelay: `${idx * 55}ms` }}
                  onClick={() => {
                    setNewBoardTemplate(card.templateId);
                    setNewBoardTitle(
                      card.templateId === 'blank' && selectedRole === 'All teams'
                        ? 'Untitled Board'
                        : card.name
                    );
                    setShowNewBoard(true);
                  }}
                  className="animate-mirro-fade-up rounded-2xl border border-white/80 bg-white/75 p-4 text-left shadow-sm backdrop-blur-sm transition duration-200 hover:-translate-y-1 hover:border-[#6C5BFF]/60 hover:bg-white hover:shadow-lg hover:shadow-indigo-500/15"
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl bg-gradient-to-br from-[#EEF2FF] to-[#E0DFFF] p-2 text-[#5557D9]">
                      <Layers className="h-4 w-4" />
                    </div>
                    <span className="rounded-full bg-indigo-50/90 px-2.5 py-0.5 text-[10px] font-semibold text-[#5557D9]">
                      {card.badge}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[#17182B]">{card.name}</div>
                  <div className="mt-1 text-xs text-[#5B5F7B] line-clamp-2">{card.description}</div>
                </button>
              ))}
            </div>
          </section>

          {/* Boards grid */}
          <section>
            <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#697386]">
              <LayoutGrid className="h-3.5 w-3.5" />
              Boards ({filteredBoards.length})
            </h2>

            {loading ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-36 animate-pulse rounded-xl bg-[#E3E7ED]/60" />
                ))}
              </div>
            ) : filteredBoards.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-12 text-center">
                <p className="text-sm font-medium text-[#20242C]">No boards yet</p>
                <p className="mt-1 text-xs text-[#697386]">
                  Create your first collaborative whiteboard or pick a starter template above.
                </p>
                <button
                  type="button"
                  onClick={() => setShowNewBoard(true)}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#5557D9] px-4 py-2 text-sm font-medium text-white hover:bg-[#4446C2]"
                >
                  <Plus className="h-4 w-4" /> Create board
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {filteredBoards.map((board, idx) => (
                  <div
                    key={board.id}
                    style={{ animationDelay: `${idx * 55}ms` }}
                    className="animate-mirro-fade-up group relative flex flex-col justify-between rounded-2xl border border-white/80 bg-white/75 p-5 shadow-sm backdrop-blur-sm transition duration-200 hover:-translate-y-1 hover:border-[#6C5BFF]/60 hover:bg-white hover:shadow-lg hover:shadow-indigo-500/15"
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/board/${board.id}`)}
                      className="text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-semibold text-[#17182B] transition-colors group-hover:text-[#5557D9]">
                          {board.title}
                        </h3>
                        <span className="rounded-full bg-indigo-50/90 px-2.5 py-0.5 text-[10px] font-semibold capitalize text-[#5557D9]">
                          {board.role}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#5B5F7B]">
                        {board.objectCount ?? 0} objects
                      </p>
                    </button>

                    <div className="mt-6 flex items-center justify-between border-t border-indigo-100/70 pt-3 text-[11px] text-[#5B5F7B]">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {new Date(board.updatedAt).toLocaleDateString()}
                      </span>
                      {board.role === 'owner' && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteBoard(board)}
                          className="rounded p-1 text-[#94A3B8] hover:bg-red-50 hover:text-[#C2413B]"
                          title="Delete board"
                          aria-label={`Delete ${board.title}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* New workspace modal */}
      {showNewWs && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleCreateWorkspace}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-semibold text-[#20242C]">Create workspace</h3>
            <input
              autoFocus
              required
              value={newWsName}
              onChange={(e) => setNewWsName(e.target.value)}
              placeholder="Product Engineering"
              className="mt-4 w-full rounded-lg border border-[#E3E7ED] px-3.5 py-2.5 text-sm focus:border-[#5557D9] focus:outline-none"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewWs(false)}
                className="rounded-lg border border-[#E3E7ED] px-4 py-2 text-sm text-[#20242C]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#5557D9] px-4 py-2 text-sm font-medium text-white hover:bg-[#4446C2]"
              >
                Create
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New board modal */}
      {showNewBoard && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={handleCreateBoard}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-semibold text-[#20242C]">Create new board</h3>
            <label className="mt-4 block text-xs font-medium text-[#20242C]">Board title</label>
            <input
              autoFocus
              required
              value={newBoardTitle}
              onChange={(e) => setNewBoardTitle(e.target.value)}
              placeholder="Q1 Architecture Planning"
              className="mt-1.5 w-full rounded-lg border border-[#E3E7ED] px-3.5 py-2.5 text-sm focus:border-[#5557D9] focus:outline-none"
            />
            <label className="mt-4 block text-xs font-medium text-[#20242C]">Template</label>
            <select
              value={newBoardTemplate}
              onChange={(e) => setNewBoardTemplate(e.target.value as TemplateId)}
              className="mt-1.5 w-full rounded-lg border border-[#E3E7ED] bg-white px-3 py-2.5 text-sm"
            >
              {BOARD_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewBoard(false)}
                className="rounded-lg border border-[#E3E7ED] px-4 py-2 text-sm text-[#20242C]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#5557D9] px-4 py-2 text-sm font-medium text-white hover:bg-[#4446C2]"
              >
                Create & open
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Workspace members modal */}
      {showMembers && activeWorkspace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#20242C]">
                {activeWorkspace.name} — Members
              </h3>
              <button type="button" onClick={() => setShowMembers(false)}>
                <X className="h-4 w-4 text-[#697386]" />
              </button>
            </div>

            {activeWorkspace.role === 'owner' && (
              <form onSubmit={handleInviteMember} className="mt-4 flex gap-2">
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="Invite registered user email"
                  className="flex-1 rounded-lg border border-[#E3E7ED] px-3 py-2 text-sm"
                />
                <select
                  value={inviteRole}
                  onChange={(e) =>
                    setInviteRole(e.target.value as 'editor' | 'commenter' | 'viewer')
                  }
                  className="rounded-lg border border-[#E3E7ED] bg-white px-2.5 py-2 text-sm"
                >
                  <option value="editor">Editor</option>
                  <option value="commenter">Commenter</option>
                  <option value="viewer">Viewer</option>
                </select>
                <button
                  type="submit"
                  className="rounded-lg bg-[#5557D9] px-3.5 py-2 text-sm font-medium text-white"
                >
                  Add
                </button>
              </form>
            )}

            <div className="mt-4 max-h-64 divide-y divide-[#F1F3F6] overflow-y-auto rounded-xl border border-[#E3E7ED]">
              {members.map((m) => (
                <div key={m.userId} className="flex items-center justify-between px-3.5 py-2.5">
                  <div>
                    <div className="text-sm font-medium text-[#20242C]">{m.name}</div>
                    <div className="text-xs text-[#697386]">{m.email}</div>
                  </div>
                  <span className="rounded-full bg-[#F3F4F6] px-2.5 py-0.5 text-xs font-medium capitalize text-[#475569]">
                    {m.role}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
