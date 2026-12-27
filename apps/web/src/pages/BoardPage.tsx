import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type Konva from 'konva';
import {
  ArrowLeft,
  MousePointer2,
  Hand,
  ArrowRight,
  Frame,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Share2,
  Download,
  Sparkles,
  MessageSquare,
  History,
  Trash2,
  Copy,
  Wifi,
  WifiOff,
  RefreshCw,
  Send,
  Loader2,
  RotateCcw,
  Save,
  X,
  Plus,
  MoreVertical,
  CheckSquare,
  Lock,
  Unlock,
  Check,
  ImagePlus,
  Presentation,
  ChevronLeft,
  ChevronRight,
  Minimize2,
  LogOut,
} from 'lucide-react';
import {
  canEditBoard,
  canCommentOnBoard,
  canManageBoard,
  hasPermission,
  type ActionItemDTO,
  type AIActionItemSuggestion,
  type AIJobDTO,
  type AISummaryOutput,
  type BoardDTO,
  type BoardMemberDTO,
  type BoardObject,
  type BoardVersionDTO,
  type CommentDTO,
  type Role,
} from '@mirro/shared';
import { apiFetch } from '../lib/api';
import { exportObjectsAsSVG, exportStageAsPDF, exportStageAsPNG } from '../lib/export';
import { useAuthStore } from '../store/useAuthStore';
import { useBoardCollab, type SyncStatus } from '../hooks/useBoardCollab';
import { CanvasStage, type CanvasBgMode, type CanvasTool } from '../components/CanvasStage';
import { ShareModal } from '../components/ShareModal';
import { ToolsDrawer, buildTeamPack } from '../components/ToolsDrawer';
import { CollabToolsButton } from '../components/CollabToolsMenu';
import { ActionItemsPanel } from '../components/ActionItemsPanel';
import { VoiceToSticky } from '../components/VoiceToSticky';

const STICKY_COLORS = ['#FEF08A', '#BFDBFE', '#BBF7D0', '#FBCFE8', '#FED7AA', '#DDD6FE'];
const TEXT_COLORS = ['#1E293B', '#5557D9', '#C2413B', '#15803D', '#B45309', '#7E22CE', '#FFFFFF'];

function SyncBadge({ status }: { status: SyncStatus }) {
  const styles: Record<SyncStatus, { cls: string; label: string; icon: React.ReactNode }> = {
    connected: {
      cls: 'bg-emerald-50 text-[#21865B] border-emerald-200',
      label: 'Connected',
      icon: <Wifi className="h-3.5 w-3.5" />,
    },
    syncing: {
      cls: 'bg-indigo-50 text-[#5557D9] border-indigo-200',
      label: 'Syncing',
      icon: <RefreshCw className="h-3.5 w-3.5 animate-spin" />,
    },
    connecting: {
      cls: 'bg-slate-50 text-[#697386] border-slate-200',
      label: 'Connecting',
      icon: <RefreshCw className="h-3.5 w-3.5 animate-spin" />,
    },
    reconnecting: {
      cls: 'bg-amber-50 text-[#B7791F] border-amber-200',
      label: 'Reconnecting',
      icon: <RefreshCw className="h-3.5 w-3.5 animate-spin" />,
    },
    offline: {
      cls: 'bg-red-50 text-[#C2413B] border-red-200',
      label: 'Offline (saved locally)',
      icon: <WifiOff className="h-3.5 w-3.5" />,
    },
  };
  const cfg = styles[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${cfg.cls}`}
    >
      {cfg.icon}
      <span className="hidden xl:inline">{cfg.label}</span>
    </span>
  );
}

export function BoardPage() {
  const { boardId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const shareToken = searchParams.get('share');
  const navigate = useNavigate();
  const { user } = useAuthStore();

  const [board, setBoard] = useState<BoardDTO | null>(null);
  const [role, setRole] = useState<Role>('viewer');
  const [titleDraft, setTitleDraft] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [members, setMembers] = useState<BoardMemberDTO[]>([]);

  const [tool, setTool] = useState<CanvasTool>('select');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [stagePos, setStagePos] = useState({ x: 80, y: 60 });
  const [scale, setScale] = useState(1);
  const stageRef = useRef<Konva.Stage | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const boardMenuWrapRef = useRef<HTMLDivElement>(null);
  const exportMenuWrapRef = useRef<HTMLDivElement>(null);
  const didInitialFitRef = useRef(false);
  const objectsRef = useRef<BoardObject[]>([]);

  const [panelTab, setPanelTab] = useState<'ai' | 'comments' | 'tasks' | 'history' | null>(null);
  const [showShare, setShowShare] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [leavingBoard, setLeavingBoard] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const [meetingEndedBy, setMeetingEndedBy] = useState<string | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [showBoardMenu, setShowBoardMenu] = useState(false);
  const [showToolsDrawer, setShowToolsDrawer] = useState(false);
  const [viewOnlyLock, setViewOnlyLock] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [followingUserId, setFollowingUserId] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);
  const [presentationNotice, setPresentationNotice] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const savedViewBeforePresentRef = useRef<{ x: number; y: number; scale: number } | null>(null);
  const lastBroadcastViewportRef = useRef<{ x: number; y: number; scale: number; ts: number }>({
    x: 0,
    y: 0,
    scale: 1,
    ts: 0,
  });
  const [bgMode, setBgMode] = useState<CanvasBgMode>(() => {
    try {
      const saved = localStorage.getItem('mirro_canvas_bg_v1');
      if (saved === 'plain' || saved === 'dots' || saved === 'grid' || saved === 'small-grid') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'dots';
  });
  const aiPollTimersRef = useRef<number[]>([]);

  // Comments
  const [comments, setComments] = useState<CommentDTO[]>([]);
  const [unreadComments, setUnreadComments] = useState(0);
  const panelTabRef = useRef<'ai' | 'comments' | 'tasks' | 'history' | null>(null);
  panelTabRef.current = panelTab;
  const [commentBody, setCommentBody] = useState('');
  const [commentMentions, setCommentMentions] = useState<string[]>([]);
  const [openCommentMenuId, setOpenCommentMenuId] = useState<string | null>(null);
  const [commentReactions, setCommentReactions] = useState<Record<string, Record<string, number>>>(() => {
    try {
      const raw = localStorage.getItem(`mirro_comment_reactions_${boardId}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const toggleCommentReaction = (commentId: string, emoji: string) => {
    setCommentReactions((prev) => {
      const current = prev[commentId] ?? {};
      const nextCount = (current[emoji] ?? 0) + 1;
      const next = {
        ...prev,
        [commentId]: { ...current, [emoji]: nextCount },
      };
      try {
        localStorage.setItem(`mirro_comment_reactions_${boardId}`, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Versions
  const [versions, setVersions] = useState<BoardVersionDTO[]>([]);
  const [versionLabel, setVersionLabel] = useState('');

  // AI Facilitator
  const [diagramPrompt, setDiagramPrompt] = useState('');
  const [aiJobs, setAiJobs] = useState<AIJobDTO[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  // Action Items
  const [actionItems, setActionItems] = useState<ActionItemDTO[]>([]);
  const [aiActionSuggestions, setAiActionSuggestions] = useState<AIActionItemSuggestion[]>([]);

  const loadBoardMeta = async () => {
    try {
      if (shareToken && !user) {
        const shared = await apiFetch<{ board: { id: string; title: string; description?: string }; role: Role }>(
          `/api/boards/share/${encodeURIComponent(shareToken)}`
        );
        setBoard({
          id: shared.board.id,
          workspaceId: '',
          title: shared.board.title,
          description: shared.board.description,
          createdBy: '',
          role: shared.role,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        setRole(shared.role);
        setTitleDraft(shared.board.title);
        return;
      }

      const data = await apiFetch<{ board: BoardDTO }>(`/api/boards/${boardId}`);
      setBoard(data.board);
      setRole(data.board.role);
      setTitleDraft(data.board.title);

      const [c, m, v, aj, ti] = await Promise.all([
        apiFetch<{ comments: CommentDTO[] }>(`/api/boards/${boardId}/comments`).catch(() => ({
          comments: [],
        })),
        apiFetch<{ members: BoardMemberDTO[] }>(`/api/boards/${boardId}/members`).catch(() => ({
          members: [],
        })),
        apiFetch<{ versions: BoardVersionDTO[] }>(`/api/boards/${boardId}/versions`).catch(() => ({
          versions: [],
        })),
        apiFetch<{ jobs: AIJobDTO[] }>(`/api/boards/${boardId}/ai-jobs`).catch(() => ({ jobs: [] })),
        apiFetch<{ actionItems: ActionItemDTO[] }>(`/api/boards/${boardId}/action-items`).catch(() => ({
          actionItems: [],
        })),
      ]);
      setComments(c.comments);
      setMembers(m.members);
      setVersions(v.versions);
      setAiJobs(aj.jobs);
      setActionItems(ti.actionItems);
    } catch (err) {
      setLoadError((err as Error).message);
    }
  };

  useEffect(() => {
    if (boardId) void loadBoardMeta();
  }, [boardId, shareToken]);

  const collab = useBoardCollab({
    boardId,
    user: user ? { id: user.id, name: user.name } : null,
    role,
    shareToken,
    onMetaMessage: (msg) => {
      if (msg.type === 'comment_created') {
        void apiFetch<{ comments: CommentDTO[] }>(`/api/boards/${boardId}/comments`)
          .then((d) => {
            setComments(d.comments);
            if (panelTabRef.current !== 'comments') {
              setUnreadComments((prev) => prev + 1);
            }
          })
          .catch(() => {});
      }
      if (msg.type === 'action_item_updated') {
        void apiFetch<{ actionItems: ActionItemDTO[] }>(`/api/boards/${boardId}/action-items`)
          .then((d) => setActionItems(d.actionItems))
          .catch(() => {});
      }
      if (msg.type === 'meeting_ended') {
        const who = String(msg.endedBy ?? 'The host');
        setMeetingEndedBy(who);
        window.setTimeout(() => {
          navigate(user ? '/dashboard' : '/auth');
        }, 3000);
      }
      if (msg.type === 'comment_deleted') {
        const deletedId = String(msg.commentId ?? '');
        if (deletedId) {
          setComments((prev) =>
            prev.filter((c) => c.id !== deletedId && c.parentId !== deletedId)
          );
        }
        void apiFetch<{ comments: CommentDTO[] }>(`/api/boards/${boardId}/comments`)
          .then((d) => setComments(d.comments))
          .catch(() => {});
      }
      if (msg.type === 'ai_job_update') {
        void apiFetch<{ jobs: AIJobDTO[] }>(`/api/boards/${boardId}/ai-jobs`)
          .then((d) => setAiJobs(d.jobs))
          .catch(() => {});
      }
    },
  });

  const canEdit = canEditBoard(role) && !viewOnlyLock;
  const canComment = canCommentOnBoard(role);
  const canManage = canManageBoard(role);
  const canRestore = hasPermission(role, 'board:restore_version');

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        const allIds = collab.objects.map((o) => o.id);
        setSelectedIds(allIds);
        collab.updateSelection(allIds);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) collab.redo();
        else collab.undo();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && canEdit && selectedIds.length > 0) {
        e.preventDefault();
        collab.deleteObjects(selectedIds);
        setSelectedIds([]);
      } else if (e.key === 'Escape') {
        setTool('select');
        setSelectedIds([]);
        setPanelTab(null);
        setShowToolsDrawer(false);
        setShowBoardMenu(false);
        setShowExport(false);
      } else if (e.key.toLowerCase() === 'v') {
        setTool('select');
      } else if (e.key.toLowerCase() === 'h') {
        setTool('hand');
      } else if (e.key.toLowerCase() === 'n' && canEdit) {
        setTool('sticky');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canEdit, selectedIds, collab]);

  const commentCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of comments) {
      if (c.objectId) counts[c.objectId] = (counts[c.objectId] ?? 0) + 1;
    }
    return counts;
  }, [comments]);

  const selectedObjects = useMemo(
    () => collab.objects.filter((o) => selectedIds.includes(o.id)),
    [collab.objects, selectedIds]
  );

  const selectedStickyIds = useMemo(
    () => selectedObjects.filter((o) => o.type === 'sticky').map((o) => o.id),
    [selectedObjects]
  );

  const handleSelectAll = () => {
    const allIds = collab.objects.map((o) => o.id);
    setTool('select');
    setSelectedIds(allIds);
    collab.updateSelection(allIds);
    setShowBoardMenu(false);
  };

  const handleClearBoard = () => {
    if (!canEdit || collab.objects.length === 0) return;
    if (
      !window.confirm(
        `Delete all ${collab.objects.length} objects from this board? You can undo with Ctrl+Z.`
      )
    ) {
      return;
    }
    collab.deleteObjects(collab.objects.map((o) => o.id));
    setSelectedIds([]);
    collab.updateSelection([]);
    setShowBoardMenu(false);
  };

  const handleSaveTitle = async () => {
    if (!board || !canEdit || !titleDraft.trim() || titleDraft === board.title) return;
    try {
      const updated = await apiFetch<{ board: BoardDTO }>(`/api/boards/${boardId}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: titleDraft.trim() }),
      });
      setBoard(updated.board);
    } catch {
      setTitleDraft(board.title);
    }
  };

  const fitObjectsToView = (objs: BoardObject[]) => {
    if (objs.length === 0) {
      setScale(1);
      setStagePos({ x: 80, y: 80 });
      return;
    }
    const minX = Math.min(...objs.map((o) => o.x));
    const minY = Math.min(...objs.map((o) => o.y));
    const maxX = Math.max(...objs.map((o) => o.x + o.w));
    const maxY = Math.max(...objs.map((o) => o.y + o.h));
    const padX = window.innerWidth < 640 ? 40 : 120;
    const padY = 120;
    const bw = Math.max(180, maxX - minX + padX);
    const bh = Math.max(180, maxY - minY + padY);
    const rightPanelOffset = panelTab && window.innerWidth >= 1024 ? 360 : 0;
    const leftBarOffset = window.innerWidth < 640 ? 24 : 76;
    const topOffset = window.innerWidth < 1024 ? 116 : 76;
    const bottomOffset = 68;
    const vw = Math.max(240, window.innerWidth - rightPanelOffset - leftBarOffset);
    const vh = Math.max(220, window.innerHeight - topOffset - bottomOffset);
    const nextScale = Math.min(1.15, Math.max(0.18, Math.min(vw / bw, vh / bh)));
    setScale(nextScale);
    setStagePos({
      x: leftBarOffset + (vw - (maxX - minX) * nextScale) / 2 - minX * nextScale,
      y: topOffset + (vh - (maxY - minY) * nextScale) / 2 - minY * nextScale,
    });
  };

  const handleZoomToFit = () => {
    fitObjectsToView(collab.objects);
  };

  // Close header dropdowns on click anywhere outside (works despite backdrop-blur stacking context)
  useEffect(() => {
    if (!showBoardMenu && !showExport) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (showBoardMenu && boardMenuWrapRef.current && !boardMenuWrapRef.current.contains(target)) {
        setShowBoardMenu(false);
      }
      if (showExport && exportMenuWrapRef.current && !exportMenuWrapRef.current.contains(target)) {
        setShowExport(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowBoardMenu(false);
        setShowExport(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [showBoardMenu, showExport]);

  // Keep latest objects accessible to resize listener without re-subscribing
  useEffect(() => {
    objectsRef.current = collab.objects;
  }, [collab.objects]);

  // Presentation Mode: deterministic frame ordering (top-to-bottom row, then left-to-right)
  const presentationFrames = useMemo(() => {
    return collab.objects
      .filter((o) => o.type === 'frame')
      .slice()
      .sort((a, b) => {
        const rowDiff = Math.round(a.y / 160) - Math.round(b.y / 160);
        if (rowDiff !== 0) return rowDiff;
        return a.x - b.x;
      });
  }, [collab.objects]);

  const activeSlideFrame = presenting ? presentationFrames[slideIndex] ?? null : null;

  const focusFrameSmoothly = (frame: BoardObject) => {
    const padX = window.innerWidth < 640 ? 32 : 96;
    const padY = 140;
    const vw = Math.max(240, window.innerWidth - padX * 2);
    const vh = Math.max(220, window.innerHeight - padY);
    const nextScale = Math.min(1.6, Math.max(0.2, Math.min(vw / Math.max(120, frame.w), vh / Math.max(100, frame.h))));
    const targetX = (window.innerWidth - frame.w * nextScale) / 2 - frame.x * nextScale;
    const targetY = (window.innerHeight - frame.h * nextScale) / 2 - frame.y * nextScale - 16;

    setScale(nextScale);
    setStagePos({ x: targetX, y: targetY });
  };

  const enterPresentation = () => {
    if (presentationFrames.length === 0) {
      setPresentationNotice('Create at least one Frame on the board to start Presentation Mode.');
      window.setTimeout(() => setPresentationNotice(null), 4000);
      return;
    }
    setFollowingUserId(null);
    setPanelTab(null);
    setSelectedIds([]);
    savedViewBeforePresentRef.current = { x: stagePos.x, y: stagePos.y, scale };
    setSlideIndex(0);
    setPresenting(true);
    focusFrameSmoothly(presentationFrames[0]);
  };

  const exitPresentation = () => {
    setPresenting(false);
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    if (savedViewBeforePresentRef.current) {
      setStagePos({
        x: savedViewBeforePresentRef.current.x,
        y: savedViewBeforePresentRef.current.y,
      });
      setScale(savedViewBeforePresentRef.current.scale);
      savedViewBeforePresentRef.current = null;
    }
  };

  const toggleFullscreen = () => {
    try {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen().catch(() => {});
      } else {
        void document.exitFullscreen().catch(() => {});
      }
    } catch {
      // Fullscreen unavailable in this context
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Presentation Mode: keep slide index safe if a frame is deleted, and re-focus if moved/resized
  useEffect(() => {
    if (!presenting) return;
    if (presentationFrames.length === 0) {
      setPresentationNotice('All frames were removed — exited Presentation Mode.');
      window.setTimeout(() => setPresentationNotice(null), 4000);
      exitPresentation();
      return;
    }
    const clamped = Math.min(slideIndex, presentationFrames.length - 1);
    if (clamped !== slideIndex) {
      setSlideIndex(clamped);
    }
    focusFrameSmoothly(presentationFrames[clamped]);
  }, [presenting, slideIndex, presentationFrames]);

  // Presentation Mode: keyboard navigation (only active while presenting)
  useEffect(() => {
    if (!presenting) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSlideIndex((i) => Math.min(presentationFrames.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSlideIndex((i) => Math.max(0, i - 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setSlideIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setSlideIndex(Math.max(0, presentationFrames.length - 1));
      } else if (e.key === 'Escape') {
        e.preventDefault();
        exitPresentation();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [presenting, presentationFrames.length]);

  // Follow-Me Mode: publish local viewport throttled (never while following — prevents feedback loop)
  useEffect(() => {
    if (followingUserId) return;
    const now = Date.now();
    const last = lastBroadcastViewportRef.current;
    const moved = Math.hypot(stagePos.x - last.x, stagePos.y - last.y);
    const zoomed = Math.abs(scale - last.scale);
    if (now - last.ts < 40) return;
    if (moved < 2 && zoomed < 0.005) return;
    lastBroadcastViewportRef.current = { x: stagePos.x, y: stagePos.y, scale, ts: now };
    collab.updateViewport({ x: stagePos.x, y: stagePos.y, scale });
  }, [stagePos.x, stagePos.y, scale, followingUserId, collab.updateViewport]);

  // Follow-Me Mode: auto-stop if target disconnects or leaves the board
  const followingParticipant = followingUserId
    ? collab.participants.find((p) => p.userId === followingUserId) ?? null
    : null;
  useEffect(() => {
    if (!followingUserId) return;
    const exists = collab.participants.some((p) => p.userId === followingUserId);
    if (!exists) setFollowingUserId(null);
  }, [followingUserId, collab.participants]);

  // Follow-Me Mode: Esc stops following
  useEffect(() => {
    if (!followingUserId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFollowingUserId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [followingUserId]);

  // Follow-Me Mode: smoothly lerp local viewport toward target's remote awareness viewport
  useEffect(() => {
    if (!followingUserId) return;
    const target = collab.remoteViewports[followingUserId];
    if (!target) return;
    if (!Number.isFinite(target.x) || !Number.isFinite(target.y) || !Number.isFinite(target.scale)) {
      return;
    }
    const safeScale = Math.min(4, Math.max(0.15, target.scale));
    let rafId = 0;
    const step = () => {
      setScale((prev) => {
        const next = prev + (safeScale - prev) * 0.25;
        return Math.abs(safeScale - next) < 0.002 ? safeScale : next;
      });
      setStagePos((prev) => {
        const nx = prev.x + (target.x - prev.x) * 0.25;
        const ny = prev.y + (target.y - prev.y) * 0.25;
        if (Math.abs(target.x - nx) < 0.8 && Math.abs(target.y - ny) < 0.8) {
          return { x: target.x, y: target.y };
        }
        rafId = requestAnimationFrame(step);
        return { x: nx, y: ny };
      });
    };
    rafId = requestAnimationFrame(step);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [followingUserId, collab.remoteViewports]);

  // Auto-fit once on initial load when existing objects arrive
  useEffect(() => {
    if (didInitialFitRef.current || collab.objects.length === 0) return;
    didInitialFitRef.current = true;
    fitObjectsToView(collab.objects);
  }, [collab.objects]);

  // Auto-adjust objects when viewport resizes (e.g., opening/closing DevTools Inspect or mobile rotation)
  useEffect(() => {
    let lastW = window.innerWidth;
    let lastH = window.innerHeight;
    let timer: number | undefined;
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      if (Math.abs(w - lastW) < 24 && Math.abs(h - lastH) < 24) return;
      lastW = w;
      lastH = h;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (objectsRef.current.length > 0) {
          fitObjectsToView(objectsRef.current);
        }
      }, 120);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.clearTimeout(timer);
    };
  }, [panelTab]);

  const handleDuplicate = () => {
    for (const obj of selectedObjects) {
      collab.createObject({
        ...obj,
        id: `obj_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        x: obj.x + 28,
        y: obj.y + 28,
      });
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    try {
      const data = await apiFetch<{ comment: CommentDTO }>(`/api/boards/${boardId}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          objectId: selectedIds[0] ?? null,
          body: commentBody.trim(),
          mentions: commentMentions,
        }),
      });
      setComments((prev) => [...prev, data.comment]);
      setCommentBody('');
      setCommentMentions([]);
    } catch (err) {
      alert((err as Error).message);
    }
  };

  const handleCreateVersion = async (customLabel?: string) => {
    setSaveState('saving');
    try {
      const label =
        customLabel?.trim() ||
        versionLabel.trim() ||
        `Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
      const data = await apiFetch<{ version: BoardVersionDTO }>(`/api/boards/${boardId}/versions`, {
        method: 'POST',
        body: JSON.stringify({ label }),
      });
      setVersions((prev) => [data.version, ...prev]);
      setVersionLabel('');
      setSaveState('saved');
      setTimeout(() => setSaveState('idle'), 2000);
    } catch (err) {
      setSaveState('idle');
      alert((err as Error).message);
    }
  };

  const handleRestoreVersion = async (v: BoardVersionDTO) => {
    if (!window.confirm(`Restore version #${v.versionNumber}? Current state will be backed up automatically.`)) {
      return;
    }
    try {
      await apiFetch(`/api/boards/${boardId}/versions/${v.id}/restore`, { method: 'POST' });
      const fresh = await apiFetch<{ versions: BoardVersionDTO[] }>(`/api/boards/${boardId}/versions`);
      setVersions(fresh.versions);
    } catch (err) {
      alert((err as Error).message);
    }
  };

  // Cleanup any active AI job polling intervals on unmount
  useEffect(() => {
    return () => {
      aiPollTimersRef.current.forEach((id) => clearInterval(id));
      aiPollTimersRef.current = [];
    };
  }, []);

  const triggerAIJob = async (payload: Record<string, unknown>) => {
    setAiBusy(true);
    setAiError(null);
    try {
      const res = await apiFetch<{ job: AIJobDTO }>(`/api/boards/${boardId}/ai-jobs`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAiJobs((prev) => [res.job, ...prev]);

      // Tracked poll with automatic cleanup & max timeout so UI never leaks/lags
      const jobId = res.job.id;
      const startedAt = Date.now();
      const poll = window.setInterval(async () => {
        if (Date.now() - startedAt > 90_000) {
          clearInterval(poll);
          return;
        }
        try {
          const check = await apiFetch<{ job: AIJobDTO }>(`/api/ai-jobs/${jobId}`);
          setAiJobs((prev) => prev.map((j) => (j.id === jobId ? check.job : j)));
          if (check.job.status === 'completed' || check.job.status === 'failed') {
            clearInterval(poll);
            aiPollTimersRef.current = aiPollTimersRef.current.filter((id) => id !== poll);
            if (check.job.status === 'completed' && check.job.type === 'critique_design') {
              void apiFetch<{ comments: CommentDTO[] }>(`/api/boards/${boardId}/comments`)
                .then((d) => setComments(d.comments))
                .catch(() => {});
            }
            if (check.job.status === 'completed' && check.job.type === 'extract_action_items') {
              const items = (check.job.result as { actionItems?: AIActionItemSuggestion[] } | null)
                ?.actionItems;
              if (Array.isArray(items)) {
                setAiActionSuggestions(items);
                setPanelTab('tasks');
              }
            }
          }
        } catch {
          clearInterval(poll);
          aiPollTimersRef.current = aiPollTimersRef.current.filter((id) => id !== poll);
        }
      }, 2500);
      aiPollTimersRef.current.push(poll);
    } catch (err) {
      setAiError((err as Error).message);
    } finally {
      setAiBusy(false);
    }
  };

  if (loadError) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F8FA] p-6 text-center">
        <div className="max-w-md rounded-2xl border border-[#E3E7ED] bg-white p-8 shadow-sm">
          <h1 className="text-lg font-semibold text-[#20242C]">Unable to open board</h1>
          <p className="mt-2 text-sm text-[#697386]">{loadError}</p>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="mt-5 rounded-lg bg-[#5557D9] px-4 py-2 text-sm font-medium text-white"
          >
            Back to dashboard
          </button>
        </div>
      </div>
    );
  }

  const tools: Array<{ id: CanvasTool; label: string; icon: React.ReactNode; editable?: boolean }> = [
    { id: 'select', label: 'Select (V)', icon: <MousePointer2 className="h-4 w-4" /> },
    { id: 'hand', label: 'Hand / Pan (H)', icon: <Hand className="h-4 w-4" /> },
    { id: 'connector', label: 'Connector', icon: <ArrowRight className="h-4 w-4" />, editable: true },
    { id: 'frame', label: 'Frame', icon: <Frame className="h-4 w-4" />, editable: true },
  ];

  const filteredComments = selectedIds.length === 1
    ? comments.filter((c) => c.objectId === selectedIds[0])
    : comments;

  const handleImportImageFile = (file: File) => {
    if (!canEdit || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) return;
      const img = new window.Image();
      img.onload = () => {
        const maxDim = 1200;
        let nw = img.naturalWidth || 400;
        let nh = img.naturalHeight || 300;
        if (nw > maxDim || nh > maxDim) {
          const ratio = Math.min(maxDim / nw, maxDim / nh);
          nw = Math.round(nw * ratio);
          nh = Math.round(nh * ratio);
        }
        let finalSrc = rawDataUrl;
        // Compress large raster images so Yjs/Mongo sync stays snappy
        if (file.type !== 'image/svg+xml' && file.type !== 'image/gif') {
          const canvas = document.createElement('canvas');
          canvas.width = nw;
          canvas.height = nh;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, nw, nh);
            finalSrc = canvas.toDataURL('image/jpeg', 0.85);
          }
        }
        const displayMax = 420;
        const displayScale = Math.min(1, displayMax / Math.max(nw, nh));
        const w = Math.max(80, Math.round(nw * displayScale));
        const h = Math.max(60, Math.round(nh * displayScale));
        const cx = Math.round(-stagePos.x / scale + 180);
        const cy = Math.round(-stagePos.y / scale + 120);
        const id = `obj_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        collab.createObject({
          id,
          type: 'rect',
          x: cx,
          y: cy,
          w,
          h,
          title: file.name,
          src: finalSrc,
          style: { fill: 'transparent', stroke: '#CBD5E1', strokeWidth: 1, cornerRadius: 8 },
          createdBy: user?.id ?? 'local',
          updatedAt: Date.now(),
        });
        setSelectedIds([id]);
        setTool('select');
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      className="flex h-screen flex-col overflow-hidden bg-[#F7F8FA]"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
          e.preventDefault();
          handleImportImageFile(file);
        }
      }}
    >
      {/* Hidden File Explorer image picker */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImportImageFile(file);
          e.target.value = '';
        }}
      />

      {/* Floating Dual-Pill Top Bar (Mirro Lavender-Indigo Style) */}
      <header className="pointer-events-none absolute inset-x-0 top-2.5 z-30 flex flex-wrap items-center justify-between gap-2 px-2.5 sm:top-3 sm:px-4 lg:flex-nowrap">
        {/* Left Floating Pill */}
        <div className="pointer-events-auto flex w-full min-w-0 items-center gap-1.5 rounded-2xl border border-[#DDD8FF] bg-white/95 px-2 py-1.5 shadow-lg shadow-indigo-900/5 backdrop-blur-md lg:w-auto lg:shrink-0">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#555A7A] transition hover:bg-[#EEF2FF] hover:text-[#5B4DFF]"
            aria-label="Back to workspace"
            title="Back to dashboard"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#6C5BFF] to-[#4E46E5] text-xs font-extrabold text-white shadow-sm shadow-indigo-500/30"
            aria-hidden="true"
          >
            M
          </div>

          <input
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => void handleSaveTitle()}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            readOnly={!canEdit}
            className="min-w-[80px] flex-1 truncate rounded-lg bg-transparent px-2 py-1 text-sm font-semibold text-[#1E2235] hover:bg-[#F4F3FF] focus:bg-[#F4F3FF] focus:outline-none lg:max-w-[200px] lg:flex-initial"
            aria-label="Board title"
          />

          {/* More Board Actions Menu (Select All / Delete All / Zoom / Save) */}
          <div ref={boardMenuWrapRef} className="relative">
            <button
              type="button"
              onClick={() => setShowBoardMenu((v) => !v)}
              className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
                showBoardMenu
                  ? 'bg-[#EEF2FF] text-[#5B4DFF]'
                  : 'text-[#555A7A] hover:bg-[#F4F3FF] hover:text-[#1E2235]'
              }`}
              aria-label="Board actions"
              title="Board actions"
            >
              <MoreVertical className="h-4 w-4" />
            </button>
            {showBoardMenu && (
              <div className="absolute left-0 top-10 z-40 w-56 rounded-2xl border border-[#DDD8FF] bg-white p-1.5 shadow-xl shadow-indigo-900/10">
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowBoardMenu(false);
                        imageInputRef.current?.click();
                      }}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1E2235] hover:bg-[#F4F3FF]"
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-[#5B4DFF]" />
                      Import image from computer
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={collab.objects.length === 0}
                    onClick={handleSelectAll}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-[#1E2235] hover:bg-[#F4F3FF] disabled:opacity-40"
                  >
                    <span className="flex items-center gap-2">
                      <CheckSquare className="h-3.5 w-3.5 text-[#5B4DFF]" />
                      Select all objects
                    </span>
                    <span className="font-mono text-[10px] text-[#697386]">Ctrl+A</span>
                  </button>
                  {canEdit && (
                    <button
                      type="button"
                      disabled={collab.objects.length === 0}
                      onClick={handleClearBoard}
                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#C2413B] hover:bg-red-50 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear board ({collab.objects.length})
                    </button>
                  )}
                  <div className="my-1 h-px bg-[#EEF0F6]" />
                  <button
                    type="button"
                    onClick={() => {
                      handleZoomToFit();
                      setShowBoardMenu(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-[#3B3F5E] hover:bg-[#F4F3FF]"
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                    Zoom to fit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCreateVersion();
                      setShowBoardMenu(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-[#3B3F5E] hover:bg-[#F4F3FF]"
                  >
                    <Save className="h-3.5 w-3.5" />
                    Save checkpoint (no label needed)
                  </button>
                  {canEditBoard(role) && (
                    <button
                      type="button"
                      onClick={() => {
                        setViewOnlyLock((v) => !v);
                        setSelectedIds([]);
                        setTool('select');
                        setShowBoardMenu(false);
                      }}
                      className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium ${
                        viewOnlyLock
                          ? 'bg-amber-50 text-amber-800'
                          : 'text-[#3B3F5E] hover:bg-[#F4F3FF]'
                      }`}
                    >
                      {viewOnlyLock ? (
                        <Unlock className="h-3.5 w-3.5" />
                      ) : (
                        <Lock className="h-3.5 w-3.5" />
                      )}
                      {viewOnlyLock ? 'Unlock editing' : 'Lock (No changes)'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setShowBoardMenu(false);
                      navigate('/dashboard');
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-[#3B3F5E] hover:bg-[#F4F3FF]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to dashboard
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowBoardMenu(false);
                      setLeaveError(null);
                      setShowLeaveConfirm(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#C2413B] hover:bg-red-50"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {role === 'owner' && collab.participants.length > 1
                      ? 'End meeting for everyone'
                      : 'Leave meeting'}
                  </button>
                  <div className="my-1 h-px bg-[#EEF0F6]" />
                  <div className="px-3 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#697386]">
                    Board background
                  </div>
                  <div className="grid grid-cols-2 gap-1 px-1.5 pb-1">
                    {(
                      [
                        { id: 'dots', label: 'Dots' },
                        { id: 'plain', label: 'Plain' },
                        { id: 'grid', label: 'Grid' },
                        { id: 'small-grid', label: 'Small grid' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setBgMode(opt.id);
                          try {
                            localStorage.setItem('mirro_canvas_bg_v1', opt.id);
                          } catch {
                            // ignore
                          }
                        }}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                          bgMode === opt.id
                            ? 'border-[#5B4DFF] bg-[#EEF2FF] text-[#5B4DFF]'
                            : 'border-[#E6E8F2] bg-white text-[#475569] hover:bg-[#F4F3FF]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
            )}
          </div>

          <div className="hidden h-5 w-px bg-[#E6E8F2] xl:block" />
          <span className="hidden shrink-0 rounded-full bg-[#F4F3FF] px-2.5 py-0.5 text-[10px] font-semibold capitalize text-[#5B4DFF] xl:inline">
            {role}
          </span>
          <SyncBadge status={collab.status} />
        </div>

        {/* Right Floating Pill */}
        <div className="pointer-events-auto flex w-full flex-wrap items-center justify-between gap-1.5 rounded-2xl border border-[#DDD8FF] bg-white/95 px-2 py-1.5 shadow-lg shadow-indigo-900/5 backdrop-blur-md lg:w-auto lg:shrink-0 lg:flex-nowrap lg:justify-start lg:gap-2">
          {/* Online participants (click any teammate to Follow their live viewport) */}
          <div className="hidden items-center -space-x-1.5 md:flex" title="Click a collaborator to follow their view">
            {collab.participants.slice(0, 5).map((p) => {
              const isSelf = p.userId === user?.id;
              const isFollowing = followingUserId === p.userId;
              return (
                <button
                  key={p.userId}
                  type="button"
                  disabled={isSelf}
                  onClick={() => {
                    if (isSelf) return;
                    setFollowingUserId(isFollowing ? null : p.userId);
                  }}
                  style={{ backgroundColor: p.color }}
                  title={
                    isSelf
                      ? `${p.name} (you)`
                      : isFollowing
                        ? `Stop following ${p.name}`
                        : `Follow ${p.name}'s view`
                  }
                  aria-label={isSelf ? p.name : isFollowing ? `Stop following ${p.name}` : `Follow ${p.name}`}
                  className={`flex h-7 w-7 items-center justify-center rounded-full border-2 text-[11px] font-semibold text-white transition ${
                    isFollowing
                      ? 'z-10 scale-110 border-[#5B4DFF] ring-2 ring-[#5B4DFF]/40'
                      : 'border-white hover:z-10 hover:scale-105'
                  } ${isSelf ? 'cursor-default' : 'cursor-pointer'}`}
                >
                  {p.name.charAt(0).toUpperCase()}
                </button>
              );
            })}
            {collab.participants.length > 5 && (
              <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-slate-200 text-[10px] font-semibold text-slate-700">
                +{collab.participants.length - 5}
              </div>
            )}
          </div>

          {/* Quick Present button */}
          <button
            type="button"
            onClick={presenting ? exitPresentation : enterPresentation}
            title={
              presenting
                ? 'Exit presentation mode (Esc)'
                : `Present frames as slides (${presentationFrames.length})`
            }
            aria-label="Present"
            className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition ${
              presenting
                ? 'border-[#5B4DFF] bg-[#EEF2FF] text-[#5B4DFF]'
                : 'border-[#E6E8F2] bg-white text-[#20242C] hover:bg-[#F4F3FF]'
            }`}
          >
            <Presentation className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">{presenting ? 'Presenting' : 'Present'}</span>
          </button>

          {/* Quick Save Checkpoint & Read-Only Lock Indicator */}
          {canEditBoard(role) && (
            <button
              type="button"
              onClick={() => {
                void handleCreateVersion();
              }}
              disabled={saveState === 'saving'}
              title="Save a board checkpoint (works with or without a name)"
              className={`inline-flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition ${
                saveState === 'saved'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-[#E6E8F2] bg-white text-[#20242C] hover:bg-[#F4F3FF]'
              }`}
            >
              {saveState === 'saved' ? (
                <Check className="h-3.5 w-3.5" />
              ) : saveState === 'saving' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {saveState === 'saved' ? 'Saved' : 'Save'}
              </span>
            </button>
          )}

          {viewOnlyLock && (
            <button
              type="button"
              onClick={() => setViewOnlyLock(false)}
              title="Board is locked (no changes) — click to unlock"
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              <Lock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Locked</span>
            </button>
          )}

          {/* Voice to Sticky Notes (Bonus feature — live Yjs sync & undoable) */}
          <VoiceToSticky
            disabled={!canEdit}
            stagePos={stagePos}
            scale={scale}
            userId={user?.id ?? 'local'}
            onCreateSticky={collab.createObject}
          />

          {/* Reactions, Laser Pointer, Timer & Note */}
          <CollabToolsButton
            boardId={boardId}
            liveReactions={collab.liveReactions}
            onSendReaction={collab.sendReaction}
          />

          {/* Export */}
          <div ref={exportMenuWrapRef} className="relative">
            <button
              type="button"
              onClick={() => setShowExport((v) => !v)}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-[#E6E8F2] bg-white px-2.5 text-xs font-medium text-[#20242C] hover:bg-[#F4F3FF]"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Export</span>
            </button>
            {showExport && (
              <div className="absolute right-0 top-10 z-40 w-40 rounded-xl border border-[#DDD8FF] bg-white p-1.5 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      exportStageAsPNG(stageRef.current, board?.title ?? 'board');
                      setShowExport(false);
                    }}
                    className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-[#F4F3FF]"
                  >
                    Export as PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportObjectsAsSVG(collab.objects, board?.title ?? 'board');
                      setShowExport(false);
                    }}
                    className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-[#F4F3FF]"
                  >
                    Export as SVG
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      exportStageAsPDF(stageRef.current, board?.title ?? 'board');
                      setShowExport(false);
                    }}
                    className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-[#F4F3FF]"
                  >
                    Export as PDF
                  </button>
                </div>
            )}
          </div>

          {user && (
            <button
              type="button"
              onClick={() => setShowShare(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#5B4DFF] to-[#7C5BFF] px-3 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition hover:brightness-105"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Share</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setLeaveError(null);
              setShowLeaveConfirm(true);
            }}
            title={
              role === 'owner' && collab.participants.length > 1
                ? 'End meeting for everyone'
                : 'Leave this meeting'
            }
            aria-label={
              role === 'owner' && collab.participants.length > 1 ? 'End meeting' : 'Leave meeting'
            }
            className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-[#C2413B] transition hover:bg-red-100"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {role === 'owner' && collab.participants.length > 1 ? 'End meeting' : 'Leave'}
            </span>
          </button>

          {/* Panel tabs */}
          <div className="flex rounded-xl border border-[#E6E8F2] bg-[#F6F5FF] p-0.5">
            <button
              type="button"
              onClick={() => setPanelTab(panelTab === 'ai' ? null : 'ai')}
              className={`rounded-lg p-1.5 transition ${panelTab === 'ai' ? 'bg-white text-[#5B4DFF] shadow-sm' : 'text-[#697386] hover:text-[#1E2235]'}`}
              title="AI Facilitator"
              aria-label="AI Facilitator"
            >
              <Sparkles className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const next = panelTab === 'comments' ? null : 'comments';
                setPanelTab(next);
                if (next === 'comments') setUnreadComments(0);
              }}
              className={`relative rounded-lg p-1.5 transition ${panelTab === 'comments' ? 'bg-white text-[#5B4DFF] shadow-sm' : 'text-[#697386] hover:text-[#1E2235]'}`}
              title={
                unreadComments > 0
                  ? `Comments (${unreadComments} new)`
                  : `Comments (${comments.length})`
              }
              aria-label={
                unreadComments > 0
                  ? `Comments, ${unreadComments} unread`
                  : `Comments, ${comments.length} total`
              }
            >
              <MessageSquare className="h-4 w-4" />
              {unreadComments > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] animate-pulse items-center justify-center rounded-full bg-[#C2413B] px-1 text-[9px] font-bold leading-none text-white shadow-sm ring-2 ring-white">
                  {unreadComments > 9 ? '9+' : unreadComments}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setPanelTab(panelTab === 'tasks' ? null : 'tasks')}
              className={`rounded-lg p-1.5 transition ${panelTab === 'tasks' ? 'bg-white text-[#5B4DFF] shadow-sm' : 'text-[#697386] hover:text-[#1E2235]'}`}
              title="Action Items"
              aria-label="Action Items"
            >
              <CheckSquare className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setPanelTab(panelTab === 'history' ? null : 'history')}
              className={`rounded-lg p-1.5 transition ${panelTab === 'history' ? 'bg-white text-[#5B4DFF] shadow-sm' : 'text-[#697386] hover:text-[#1E2235]'}`}
              title="Version History"
              aria-label="Version History"
            >
              <History className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {collab.errorMsg && (
        <div className="flex items-center justify-between bg-red-50 px-4 py-1.5 text-xs text-[#C2413B]">
          <span>{collab.errorMsg}</span>
          <button type="button" onClick={collab.clearError}>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Left Floating Toolbar */}
        <aside className="absolute left-3 top-1/2 z-20 flex -translate-y-1/2 flex-col gap-1 rounded-xl border border-[#E3E7ED] bg-white p-1.5 shadow-md">
          {tools.map((t) => {
            const disabled = t.editable && !canEdit;
            return (
              <button
                key={t.id}
                type="button"
                disabled={disabled}
                onClick={() => setTool(t.id)}
                title={disabled ? `${t.label} (read-only role)` : t.label}
                aria-label={t.label}
                className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
                  tool === t.id
                    ? 'bg-[#EEF2FF] text-[#5557D9]'
                    : 'text-[#475569] hover:bg-[#F3F4F6]'
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                {t.icon}
              </button>
            );
          })}
          <div className="my-0.5 h-px bg-[#E3E7ED]" />
          <button
            type="button"
            onClick={() => setShowToolsDrawer((v) => !v)}
            title="More tools & search"
            aria-label="More tools"
            className={`flex h-9 w-9 items-center justify-center rounded-lg transition ${
              showToolsDrawer
                ? 'bg-[#EEF2FF] text-[#5557D9]'
                : 'text-[#475569] hover:bg-[#F3F4F6]'
            }`}
          >
            <Plus className="h-4 w-4" />
          </button>
        </aside>

        {showToolsDrawer && (
          <>
            <div
              className="fixed inset-0 z-20"
              onClick={() => setShowToolsDrawer(false)}
              aria-hidden="true"
            />
            <ToolsDrawer
            canEdit={canEdit}
            activeTool={tool}
            onSelectTool={setTool}
            onOpenPanel={setPanelTab}
            onExport={(fmt) => {
              if (fmt === 'png') exportStageAsPNG(stageRef.current, board?.title ?? 'mirro-board');
              else if (fmt === 'svg') exportObjectsAsSVG(collab.objects, board?.title ?? 'mirro-board');
              else exportStageAsPDF(stageRef.current, board?.title ?? 'mirro-board');
            }}
            onInsertPack={(packId) => {
              const cx = Math.round(-stagePos.x / scale + 120);
              const cy = Math.round(-stagePos.y / scale + 100);
              const items = buildTeamPack(packId, cx, cy);
              for (const obj of items) {
                collab.createObject({ ...obj, createdBy: user?.id ?? 'local' });
              }
            }}
            onImportImage={() => imageInputRef.current?.click()}
            onClose={() => setShowToolsDrawer(false)}
          />
          </>
        )}

        {/* Contextual Selection Toolbar */}
        {canEdit && selectedObjects.length > 0 && (
          <div className="absolute left-1/2 top-28 z-20 flex max-w-[94vw] -translate-x-1/2 items-center gap-1.5 overflow-x-auto rounded-2xl border border-[#DDD8FF] bg-white/95 px-3 py-1.5 shadow-lg shadow-indigo-900/5 backdrop-blur-md sm:top-20 sm:gap-2">
            <span className="text-xs font-medium text-[#697386]">
              {selectedObjects.length} selected
            </span>
            <button
              type="button"
              onClick={handleSelectAll}
              className="rounded-lg px-2 py-0.5 text-[11px] font-medium text-[#5B4DFF] hover:bg-[#F4F3FF]"
              title="Select all objects (Ctrl+A)"
            >
              All
            </button>
            <div className="h-4 w-px bg-[#E3E7ED]" />
            {STICKY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  for (const o of selectedObjects) {
                    collab.updateObject(o.id, { style: { ...o.style, fill: c } });
                  }
                }}
                style={{ backgroundColor: c }}
                className="h-5 w-5 rounded-full border border-black/15 transition hover:scale-110"
                aria-label={`Set color ${c}`}
              />
            ))}
            <div className="h-4 w-px bg-[#E3E7ED]" />
            {/* Adjustable Text Size */}
            <div className="flex shrink-0 items-center gap-1 rounded-lg bg-[#F6F5FF] px-1 py-0.5" title="Text size">
              <button
                type="button"
                onClick={() => {
                  for (const o of selectedObjects) {
                    const current = o.style?.fontSize ?? (o.type === 'text' ? 18 : 14);
                    const next = Math.max(10, current - 2);
                    collab.updateObject(o.id, { style: { ...o.style, fontSize: next } });
                  }
                }}
                className="flex h-6 w-6 items-center justify-center rounded text-xs font-bold text-[#475569] transition hover:bg-white hover:text-[#5B4DFF]"
                title="Decrease text size"
                aria-label="Decrease text size"
              >
                A-
              </button>
              <span className="min-w-[24px] text-center font-mono text-[11px] font-semibold text-[#1E2235]">
                {selectedObjects[0]?.style?.fontSize ?? (selectedObjects[0]?.type === 'text' ? 18 : 14)}
              </span>
              <button
                type="button"
                onClick={() => {
                  for (const o of selectedObjects) {
                    const current = o.style?.fontSize ?? (o.type === 'text' ? 18 : 14);
                    const next = Math.min(64, current + 2);
                    collab.updateObject(o.id, { style: { ...o.style, fontSize: next } });
                  }
                }}
                className="flex h-6 w-6 items-center justify-center rounded text-xs font-bold text-[#475569] transition hover:bg-white hover:text-[#5B4DFF]"
                title="Increase text size"
                aria-label="Increase text size"
              >
                A+
              </button>
            </div>
            {/* Adjustable Text Color */}
            <div className="flex shrink-0 items-center gap-1" title="Text color">
              <span className="text-[11px] font-bold text-[#697386]">A</span>
              {TEXT_COLORS.map((tc) => (
                <button
                  key={tc}
                  type="button"
                  onClick={() => {
                    for (const o of selectedObjects) {
                      collab.updateObject(o.id, { style: { ...o.style, textColor: tc } });
                    }
                  }}
                  style={{ backgroundColor: tc }}
                  className="h-4 w-4 rounded-full border border-black/20 transition hover:scale-110"
                  title={`Text color ${tc}`}
                  aria-label={`Set text color ${tc}`}
                />
              ))}
            </div>
            <div className="h-4 w-px bg-[#E3E7ED]" />
            <button
              type="button"
              onClick={handleDuplicate}
              className="rounded p-1 text-[#475569] hover:bg-[#F3F4F6]"
              title="Duplicate"
            >
              <Copy className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                collab.deleteObjects(selectedIds);
                setSelectedIds([]);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-xs font-medium text-[#C2413B] hover:bg-red-100"
              title="Delete selected (Delete / Backspace)"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          </div>
        )}

        {/* Canvas */}
        <div className="min-w-0 flex-1">
          <CanvasStage
            objects={collab.objects}
            tool={tool}
            bgMode={bgMode}
            canEdit={canEdit}
            selectedIds={selectedIds}
            participants={collab.participants}
            localUserId={user?.id ?? 'guest'}
            stagePos={stagePos}
            scale={scale}
            commentCounts={commentCounts}
            stageRef={stageRef}
            onStagePosChange={(pos) => {
              if (followingUserId) setFollowingUserId(null);
              setStagePos(pos);
            }}
            onScaleChange={(s) => {
              if (followingUserId) setFollowingUserId(null);
              setScale(s);
            }}
            onSelect={(ids) => {
              setSelectedIds(ids);
              collab.updateSelection(ids);
            }}
            onCreateObject={collab.createObject}
            onUpdateObject={collab.updateObject}
            onCursorMove={collab.updateCursor}
            onToolUsed={() => setTool('select')}
          />
        </div>

        {/* Presentation Mode Notice (e.g., no frames yet) */}
        {presentationNotice && (
          <div className="pointer-events-auto fixed left-1/2 top-32 z-40 flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 shadow-lg lg:top-[78px]">
            <span>{presentationNotice}</span>
            <button
              type="button"
              onClick={() => setPresentationNotice(null)}
              className="rounded p-0.5 hover:bg-amber-200/60"
              aria-label="Dismiss notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Presentation Mode Floating Controls Overlay */}
        {presenting && activeSlideFrame && (
          <div
            className="pointer-events-auto fixed bottom-5 left-1/2 z-40 flex max-w-[95vw] -translate-x-1/2 items-center gap-2 rounded-2xl border border-[#DDD8FF] bg-white/95 px-3 py-2 shadow-2xl shadow-indigo-900/15 backdrop-blur-md sm:gap-3 sm:px-4"
            role="region"
            aria-label="Presentation controls"
          >
            <div className="hidden min-w-0 max-w-[200px] sm:block">
              <div className="truncate text-[10px] font-semibold uppercase tracking-wide text-[#5B4DFF]">
                {board?.title ?? 'Presentation'}
              </div>
              <div className="truncate text-xs font-semibold text-[#1E2235]">
                {activeSlideFrame.title || `Frame ${slideIndex + 1}`}
              </div>
            </div>

            <div className="hidden h-7 w-px bg-[#E6E8F2] sm:block" />

            <button
              type="button"
              disabled={slideIndex <= 0}
              onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-[#E6E8F2] bg-white px-2.5 text-xs font-medium text-[#1E2235] transition hover:bg-[#F4F3FF] disabled:opacity-40"
              title="Previous slide (←)"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Previous</span>
            </button>

            <span className="whitespace-nowrap px-1 font-mono text-xs font-semibold text-[#1E2235]">
              Slide {slideIndex + 1} / {presentationFrames.length}
            </span>

            <button
              type="button"
              disabled={slideIndex >= presentationFrames.length - 1}
              onClick={() => setSlideIndex((i) => Math.min(presentationFrames.length - 1, i + 1))}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-[#E6E8F2] bg-white px-2.5 text-xs font-medium text-[#1E2235] transition hover:bg-[#F4F3FF] disabled:opacity-40"
              title="Next slide (→)"
            >
              <span className="hidden sm:inline">Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>

            <div className="h-7 w-px bg-[#E6E8F2]" />

            <button
              type="button"
              onClick={toggleFullscreen}
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#E6E8F2] bg-white text-[#475569] transition hover:bg-[#F4F3FF]"
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={exitPresentation}
              className="inline-flex h-8 items-center gap-1 rounded-xl bg-[#5B4DFF] px-3 text-xs font-semibold text-white transition hover:bg-[#4A3CE6]"
              title="Exit presentation (Esc)"
            >
              Exit
            </button>
          </div>
        )}

        {/* Follow-Me Active Banner */}
        {followingParticipant && (
          <div className="pointer-events-auto fixed left-1/2 top-[72px] z-30 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-[#5B4DFF]/40 bg-white/95 px-4 py-1.5 shadow-xl shadow-indigo-900/10 backdrop-blur-md">
            <span
              className="h-2.5 w-2.5 animate-pulse rounded-full"
              style={{ backgroundColor: followingParticipant.color }}
            />
            <span className="text-xs font-semibold text-[#1E2235]">
              Following {followingParticipant.name}
            </span>
            <button
              type="button"
              onClick={() => setFollowingUserId(null)}
              className="rounded-full bg-[#EEF2FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#5B4DFF] transition hover:bg-[#5B4DFF] hover:text-white"
            >
              Stop
            </button>
          </div>
        )}

        {/* Bottom Controls */}
        <div className="absolute bottom-4 left-4 z-20 flex items-center gap-1 rounded-xl border border-[#E3E7ED] bg-white p-1 shadow-md">
          <button
            type="button"
            disabled={!collab.canUndo || !canEdit}
            onClick={collab.undo}
            className="rounded-lg p-1.5 text-[#475569] hover:bg-[#F3F4F6] disabled:opacity-40"
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!collab.canRedo || !canEdit}
            onClick={collab.redo}
            className="rounded-lg p-1.5 text-[#475569] hover:bg-[#F3F4F6] disabled:opacity-40"
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <div className="mx-1 h-4 w-px bg-[#E3E7ED]" />
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.15, s / 1.15))}
            className="rounded-lg p-1.5 text-[#475569] hover:bg-[#F3F4F6]"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="min-w-[44px] text-center text-xs font-medium text-[#20242C]">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(4, s * 1.15))}
            className="rounded-lg p-1.5 text-[#475569] hover:bg-[#F3F4F6]"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomToFit}
            className="rounded-lg p-1.5 text-[#475569] hover:bg-[#F3F4F6]"
            title="Zoom to fit"
            aria-label="Zoom to fit"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>

        {/* Right Floating Side Panel (click anywhere outside on screen to close) */}
        {panelTab && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/15 sm:bg-transparent"
              onClick={() => setPanelTab(null)}
              aria-hidden="true"
            />
            <aside className="fixed bottom-3 right-3 top-32 z-40 flex w-[calc(100vw-24px)] max-w-[340px] flex-col overflow-hidden rounded-2xl border border-[#DDD8FF] bg-white/98 shadow-2xl shadow-indigo-900/15 backdrop-blur-md sm:bottom-4 sm:right-4 sm:top-28 sm:w-80 lg:top-[76px]">
            <div className="flex items-center justify-between border-b border-[#E3E7ED] px-4 py-3">
              <h2 className="text-sm font-semibold text-[#20242C]">
                {panelTab === 'ai'
                  ? 'AI Facilitator'
                  : panelTab === 'comments'
                    ? 'Comments'
                    : panelTab === 'tasks'
                      ? `Action Items (${actionItems.length})`
                      : 'Version History'}
              </h2>
              <button
                type="button"
                onClick={() => setPanelTab(null)}
                className="rounded p-1 text-[#697386] hover:bg-[#F3F4F6]"
                aria-label="Close panel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {panelTab === 'ai' && (
                <div className="space-y-4">
                  {aiError && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-[#C2413B]">
                      {aiError}
                    </div>
                  )}

                  {/* Sticky clustering */}
                  <div className="rounded-xl border border-[#E3E7ED] p-3.5">
                    <h3 className="text-xs font-semibold text-[#20242C]">Cluster Sticky Notes</h3>
                    <p className="mt-1 text-xs text-[#697386]">
                      Select 2+ sticky notes on the canvas to group them into themed frames.
                    </p>
                    <button
                      type="button"
                      disabled={!canEdit || aiBusy || selectedStickyIds.length < 2}
                      onClick={() =>
                        void triggerAIJob({
                          type: 'cluster_stickies',
                          selectedIds: selectedStickyIds,
                        })
                      }
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#5557D9] px-3 py-2 text-xs font-medium text-white hover:bg-[#4446C2] disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Cluster ({selectedStickyIds.length} selected)
                    </button>
                  </div>

                  {/* Text to diagram */}
                  <div className="rounded-xl border border-[#E3E7ED] p-3.5">
                    <h3 className="text-xs font-semibold text-[#20242C]">Text to Editable Diagram</h3>
                    <textarea
                      rows={3}
                      value={diagramPrompt}
                      onChange={(e) => setDiagramPrompt(e.target.value)}
                      placeholder="e.g. Design a URL shortener with API gateway, app server, cache, and database"
                      className="mt-2 w-full rounded-lg border border-[#E3E7ED] p-2 text-xs focus:border-[#5557D9] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!canEdit || aiBusy || diagramPrompt.trim().length < 5}
                      onClick={() =>
                        void triggerAIJob({
                          type: 'text_to_diagram',
                          prompt: diagramPrompt.trim(),
                          anchorX: Math.round(-stagePos.x / scale + 120),
                          anchorY: Math.round(-stagePos.y / scale + 120),
                        })
                      }
                      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#5557D9] px-3 py-2 text-xs font-medium text-white hover:bg-[#4446C2] disabled:opacity-50"
                    >
                      {aiBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      Generate diagram
                    </button>
                  </div>

                  {/* Board summary */}
                  <div className="rounded-xl border border-[#E3E7ED] p-3.5">
                    <h3 className="text-xs font-semibold text-[#20242C]">Board Summary</h3>
                    <p className="mt-1 text-xs text-[#697386]">
                      Extract key themes, decisions, and action items from this board.
                    </p>
                    <button
                      type="button"
                      disabled={aiBusy}
                      onClick={() =>
                        void triggerAIJob({
                          type: 'board_summary',
                          writeToBoard: false,
                        })
                      }
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E3E7ED] bg-white px-3 py-2 text-xs font-medium text-[#20242C] hover:bg-[#F3F4F6]"
                    >
                      Summarize board
                    </button>
                  </div>

                  {/* Critique my system design (Bonus feature) */}
                  <div className="rounded-xl border border-[#DDD8FF] bg-[#F8F7FF] p-3.5">
                    <h3 className="text-xs font-semibold text-[#20242C]">
                      Critique My System Design
                    </h3>
                    <p className="mt-1 text-xs text-[#697386]">
                      AI reviews your diagram for scaling, reliability &amp; security gaps and
                      leaves real comments on your shapes.
                    </p>
                    <button
                      type="button"
                      disabled={aiBusy || collab.objects.length === 0}
                      onClick={() =>
                        void triggerAIJob({
                          type: 'critique_design',
                        })
                      }
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#5B4DFF] to-[#7C5BFF] px-3 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-105 disabled:opacity-50"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Critique design &amp; comment
                    </button>
                  </div>

                  {/* Extract Action Items */}
                  <div className="rounded-xl border border-[#DDD8FF] bg-[#F4F3FF]/60 p-3.5">
                    <h3 className="text-xs font-semibold text-[#1E2235]">Extract Action Items</h3>
                    <p className="mt-1 text-[11px] text-[#5B5F7B]">
                      Turn board discussions and comments into assignable tasks for your team.
                    </p>
                    <button
                      type="button"
                      disabled={!canEdit || aiBusy}
                      onClick={() => void triggerAIJob({ type: 'extract_action_items' })}
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#5557D9] px-3 py-2 text-xs font-medium text-white hover:bg-[#4446C2] disabled:opacity-50"
                    >
                      {aiBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckSquare className="h-3.5 w-3.5" />
                      )}
                      Extract Action Items
                    </button>
                  </div>

                  {/* Recent AI Jobs */}
                  {aiJobs.length > 0 && (
                    <div className="space-y-2 pt-2">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[#697386]">
                        Recent AI Jobs
                      </h4>
                      {aiJobs.slice(0, 6).map((job) => (
                        <div
                          key={job.id}
                          className="rounded-lg border border-[#E3E7ED] bg-[#F7F8FA] p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-medium capitalize text-[#20242C]">
                              {job.type.replace(/_/g, ' ')}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${
                                job.status === 'completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : job.status === 'failed'
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-indigo-100 text-indigo-700'
                              }`}
                            >
                              {job.status} {job.status === 'processing' ? `${job.progress}%` : ''}
                            </span>
                          </div>
                          {job.status === 'queued' && (
                            <p className="mt-1 flex items-center gap-1.5 text-[11px] text-[#697386]">
                              <Loader2 className="h-3 w-3 animate-spin" />
                              Waiting for AI worker (may take ~15–30s if waking)...
                            </p>
                          )}
                          {job.error && (
                            <p className="mt-1 text-[11px] text-[#C2413B]">{job.error}</p>
                          )}
                          {job.status === 'completed' &&
                            job.type === 'board_summary' &&
                            job.result && (
                              <div className="mt-2 space-y-1.5 border-t border-[#E3E7ED] pt-2 text-[11px] text-[#20242C]">
                                <p>{(job.result as unknown as AISummaryOutput).overview}</p>
                                {Array.isArray((job.result as unknown as AISummaryOutput).actionItems) && (
                                  <ul className="list-disc pl-4 text-[#475569]">
                                    {(job.result as unknown as AISummaryOutput).actionItems.map((a, i) => (
                                      <li key={i}>{a.task}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                          {job.status === 'completed' &&
                            job.type === 'critique_design' &&
                            job.result && (
                              <div className="mt-2 space-y-1.5 border-t border-[#E3E7ED] pt-2 text-[11px] text-[#20242C]">
                                <p>{String((job.result as { summary?: string }).summary ?? '')}</p>
                                <button
                                  type="button"
                                  onClick={() => setPanelTab('comments')}
                                  className="font-semibold text-[#5B4DFF] hover:underline"
                                >
                                  View {Number((job.result as { commentsAdded?: number }).commentsAdded ?? 0)} AI review comments →
                                </button>
                              </div>
                            )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {panelTab === 'tasks' && (
                <ActionItemsPanel
                  items={actionItems}
                  suggestions={aiActionSuggestions}
                  members={members}
                  currentUserId={user?.id ?? ''}
                  canEdit={canEdit}
                  aiBusy={aiBusy}
                  onExtractAI={() => void triggerAIJob({ type: 'extract_action_items' })}
                  onConfirmSuggestions={async (confirmed) => {
                    const res = await apiFetch<{ actionItems: ActionItemDTO[] }>(
                      `/api/boards/${boardId}/action-items`,
                      {
                        method: 'POST',
                        body: JSON.stringify({ items: confirmed }),
                      }
                    );
                    setActionItems((prev) => [...res.actionItems, ...prev]);
                    setAiActionSuggestions([]);
                  }}
                  onDismissSuggestions={() => setAiActionSuggestions([])}
                  onUpdateItem={async (id, patch) => {
                    const res = await apiFetch<{ actionItem: ActionItemDTO }>(
                      `/api/boards/${boardId}/action-items/${id}`,
                      {
                        method: 'PATCH',
                        body: JSON.stringify(patch),
                      }
                    );
                    setActionItems((prev) =>
                      prev.map((item) => (item.id === id ? res.actionItem : item))
                    );
                  }}
                  onDeleteItem={async (id) => {
                    await apiFetch(`/api/boards/${boardId}/action-items/${id}`, {
                      method: 'DELETE',
                    });
                    setActionItems((prev) => prev.filter((item) => item.id !== id));
                  }}
                />
              )}

              {panelTab === 'comments' && (
                <div className="flex h-full flex-col gap-3">
                  <div className="text-[11px] text-[#697386]">
                    {selectedIds.length === 1
                      ? 'Showing comments for selected object.'
                      : 'Showing all board comments. Select an object to attach a comment.'}
                  </div>
                  <div className="flex-1 space-y-2.5 overflow-y-auto">
                    {filteredComments.length === 0 && (
                      <div className="rounded-xl border border-dashed border-[#E3E7ED] py-8 text-center text-xs text-[#697386]">
                        No comments yet.
                      </div>
                    )}
                    {filteredComments.map((c) => {
                      const canDeleteComment = c.authorId === user?.id || canManage;
                      const reactions = commentReactions[c.id] ?? {};
                      const activeReactions = Object.entries(reactions).filter(([, count]) => count > 0);
                      const isMenuOpen = openCommentMenuId === c.id;
                      return (
                        <div key={c.id} className="relative rounded-xl border border-[#E3E7ED] bg-[#F7F8FA] p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-[#20242C]">
                              {c.authorName}
                            </span>
                            <div className="flex shrink-0 items-center gap-1">
                              <span className="text-[10px] text-[#94A3B8]">
                                {new Date(c.createdAt).toLocaleTimeString()}
                              </span>
                              <button
                                type="button"
                                onClick={() => setOpenCommentMenuId(isMenuOpen ? null : c.id)}
                                title="Comment actions"
                                aria-label="Comment actions"
                                className={`flex h-6 w-6 items-center justify-center rounded-lg transition ${
                                  isMenuOpen
                                    ? 'bg-[#EEF2FF] text-[#5B4DFF]'
                                    : 'text-[#697386] hover:bg-white hover:text-[#20242C]'
                                }`}
                              >
                                <MoreVertical className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {isMenuOpen && (
                            <>
                              <div
                                className="fixed inset-0 z-30"
                                onClick={() => setOpenCommentMenuId(null)}
                              />
                              <div className="absolute right-2 top-9 z-40 w-44 rounded-xl border border-[#DDD8FF] bg-white p-1.5 shadow-xl shadow-indigo-900/10">
                                <div className="flex items-center justify-between gap-1 px-1 py-1">
                                  {(['👏', '😂', '👍', '🎉'] as const).map((emoji) => (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={() => {
                                        toggleCommentReaction(c.id, emoji);
                                        setOpenCommentMenuId(null);
                                      }}
                                      title={`React with ${emoji}`}
                                      className="flex h-8 w-8 items-center justify-center rounded-lg text-base transition hover:scale-110 hover:bg-[#F4F3FF]"
                                    >
                                      {emoji}
                                    </button>
                                  ))}
                                </div>
                                {canDeleteComment && (
                                  <>
                                    <div className="my-1 h-px bg-[#EEF0F6]" />
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setOpenCommentMenuId(null);
                                        try {
                                          await apiFetch(`/api/boards/${boardId}/comments/${c.id}`, {
                                            method: 'DELETE',
                                          });
                                          setComments((prev) =>
                                            prev.filter((x) => x.id !== c.id && x.parentId !== c.id)
                                          );
                                        } catch (err) {
                                          alert((err as Error).message);
                                        }
                                      }}
                                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-[#C2413B] transition hover:bg-red-50"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                      Delete
                                    </button>
                                  </>
                                )}
                              </div>
                            </>
                          )}

                          <p className="mt-1 whitespace-pre-wrap text-xs text-[#20242C]">{c.body}</p>

                          {activeReactions.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {activeReactions.map(([emoji, count]) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => toggleCommentReaction(c.id, emoji)}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#DDD8FF] bg-white px-2 py-0.5 text-[11px] font-medium text-[#20242C] shadow-sm transition hover:bg-[#F4F3FF]"
                                >
                                  <span>{emoji}</span>
                                  <span>{count}</span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {canComment ? (
                    <form onSubmit={handleAddComment} className="space-y-2 border-t border-[#E3E7ED] pt-3">
                      {members.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {members
                            .filter((m) => m.userId !== user?.id)
                            .slice(0, 5)
                            .map((m) => {
                              const active = commentMentions.includes(m.userId);
                              return (
                                <button
                                  key={m.userId}
                                  type="button"
                                  onClick={() => {
                                    setCommentMentions((prev) =>
                                      active
                                        ? prev.filter((id) => id !== m.userId)
                                        : [...prev, m.userId]
                                    );
                                    if (!active && !commentBody.includes(`@${m.name}`)) {
                                      setCommentBody((b) => `${b}${b ? ' ' : ''}@${m.name} `);
                                    }
                                  }}
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                    active
                                      ? 'bg-[#5557D9] text-white'
                                      : 'bg-[#F3F4F6] text-[#475569] hover:bg-[#E3E7ED]'
                                  }`}
                                >
                                  @{m.name.split(' ')[0]}
                                </button>
                              );
                            })}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <input
                          value={commentBody}
                          onChange={(e) => setCommentBody(e.target.value)}
                          placeholder="Write a comment..."
                          className="flex-1 rounded-lg border border-[#E3E7ED] px-3 py-2 text-xs focus:border-[#5557D9] focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#5557D9] text-white hover:bg-[#4446C2]"
                          aria-label="Send comment"
                        >
                          <Send className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="rounded-lg bg-[#F3F4F6] px-3 py-2 text-center text-xs text-[#697386]">
                      Viewer role cannot post comments.
                    </div>
                  )}
                </div>
              )}

              {panelTab === 'history' && (
                <div className="space-y-3">
                  {canEdit && (
                    <div className="flex gap-2">
                      <input
                        value={versionLabel}
                        onChange={(e) => setVersionLabel(e.target.value)}
                        placeholder="Version label..."
                        className="flex-1 rounded-lg border border-[#E3E7ED] px-2.5 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCreateVersion()}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#5557D9] px-2.5 py-1.5 text-xs font-medium text-white"
                      >
                        <Save className="h-3.5 w-3.5" /> Save
                      </button>
                    </div>
                  )}

                  <div className="space-y-2">
                    {versions.length === 0 && (
                      <div className="rounded-xl border border-dashed border-[#E3E7ED] py-8 text-center text-xs text-[#697386]">
                        No saved versions yet.
                      </div>
                    )}
                    {versions.map((v) => (
                      <div key={v.id} className="rounded-xl border border-[#E3E7ED] p-3 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#20242C]">
                            v{v.versionNumber} {v.label ? `— ${v.label}` : ''}
                          </span>
                          <span className="text-[10px] text-[#697386]">{v.objectCount} objs</span>
                        </div>
                        <div className="mt-1 text-[10px] text-[#94A3B8]">
                          {new Date(v.createdAt).toLocaleString()}
                          {v.createdByName ? ` · ${v.createdByName}` : ''}
                        </div>
                        {canRestore && (
                          <button
                            type="button"
                            onClick={() => void handleRestoreVersion(v)}
                            className="mt-2 inline-flex items-center gap-1 rounded-md border border-[#E3E7ED] px-2 py-1 text-[11px] font-medium text-[#5557D9] hover:bg-[#EEF2FF]"
                          >
                            <RotateCcw className="h-3 w-3" /> Restore version
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </aside>
          </>
        )}
      </div>

      {showShare && board && (
        <ShareModal
          boardId={board.id}
          boardTitle={board.title}
          canManage={canManage}
          onClose={() => setShowShare(false)}
        />
      )}

      {showLeaveConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
          onClick={() => {
            if (!leavingBoard) setShowLeaveConfirm(false);
          }}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-[#DDD8FF] bg-white p-6 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-room-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-[#C2413B]">
              <LogOut className="h-5 w-5" />
            </div>
            <h3 id="leave-room-title" className="text-base font-semibold text-[#1E2235]">
              {role === 'owner' && collab.participants.length > 1
                ? 'End the meeting for everyone?'
                : 'Want to leave the meeting?'}
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#5B5F7B]">
              {role === 'owner' && collab.participants.length > 1 ? (
                <>
                  This will end the live session on{' '}
                  <span className="font-semibold text-[#1E2235]">
                    {board?.title ?? 'this board'}
                  </span>{' '}
                  for all {collab.participants.length} participants and return everyone to the
                  dashboard. All saved board work stays safe.
                </>
              ) : role === 'owner' ? (
                <>
                  You will leave{' '}
                  <span className="font-semibold text-[#1E2235]">
                    {board?.title ?? 'this board'}
                  </span>{' '}
                  and return to your dashboard. Your board will remain saved.
                </>
              ) : (
                <>
                  You will leave{' '}
                  <span className="font-semibold text-[#1E2235]">
                    {board?.title ?? 'this board'}
                  </span>{' '}
                  and return to your dashboard. You&apos;ll need a new invite or share link to
                  rejoin.
                </>
              )}
            </p>
            {leaveError && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-[#C2413B]">
                {leaveError}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={leavingBoard}
                onClick={() => setShowLeaveConfirm(false)}
                className="rounded-xl border border-[#E3E7ED] bg-white px-4 py-2 text-xs font-semibold text-[#20242C] transition hover:bg-[#F4F3FF] disabled:opacity-50"
              >
                Stay
              </button>
              <button
                type="button"
                disabled={leavingBoard}
                onClick={async () => {
                  setLeavingBoard(true);
                  setLeaveError(null);
                  try {
                    if (role === 'owner' && collab.participants.length > 1) {
                      await apiFetch(`/api/boards/${boardId}/end-meeting`, { method: 'POST' });
                      setShowLeaveConfirm(false);
                      navigate('/dashboard');
                    } else if (role === 'owner') {
                      setShowLeaveConfirm(false);
                      navigate('/dashboard');
                    } else if (user) {
                      await apiFetch(`/api/boards/${boardId}/leave`, { method: 'POST' });
                      setShowLeaveConfirm(false);
                      navigate('/dashboard');
                    } else {
                      setShowLeaveConfirm(false);
                      navigate('/auth');
                    }
                  } catch (err) {
                    setLeaveError((err as Error).message || 'Could not leave this room.');
                  } finally {
                    setLeavingBoard(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C2413B] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#A63530] disabled:opacity-50"
              >
                {leavingBoard && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {role === 'owner' && collab.participants.length > 1
                  ? 'Yes, end meeting'
                  : 'Yes, leave'}
              </button>
            </div>
          </div>
        </div>
      )}

      {meetingEndedBy && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
          <div
            className="w-full max-w-sm rounded-2xl border border-[#DDD8FF] bg-white p-6 text-center shadow-2xl"
            role="alertdialog"
            aria-modal="true"
          >
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-[#5B4DFF]">
              <LogOut className="h-6 w-6" />
            </div>
            <h3 className="text-base font-bold text-[#1E2235]">Meeting ended</h3>
            <p className="mt-1.5 text-xs text-[#5B5F7B]">
              <span className="font-semibold text-[#1E2235]">{meetingEndedBy}</span> ended this
              meeting for everyone. Returning to your dashboard...
            </p>
            <button
              type="button"
              onClick={() => navigate(user ? '/dashboard' : '/auth')}
              className="mt-5 w-full rounded-xl bg-[#5B4DFF] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#493CE6]"
            >
              Back to dashboard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
