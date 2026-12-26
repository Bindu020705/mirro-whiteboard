import { useMemo, useState } from 'react';
import {
  Search,
  Pin,
  MousePointer2,
  Hand,
  StickyNote,
  Type,
  Square,
  Circle,
  ArrowRight,
  Frame,
  Sparkles,
  MessageSquare,
  History,
  Download,
  X,
  LayoutGrid,
  GitBranch,
  CheckSquare,
  RotateCcw,
  Scale,
  ImagePlus,
} from 'lucide-react';
import type { BoardObject } from '@mirro/shared';
import type { CanvasTool } from './CanvasStage';

export type TeamPackId = 'sticky_pack' | 'pros_cons' | 'flowchart' | 'action_card' | 'retro_set';

export interface ToolDrawerAction {
  id: string;
  label: string;
  desc: string;
  icon: React.ReactNode;
  editable?: boolean;
  kind: 'tool' | 'panel' | 'export' | 'pack' | 'image';
  toolId?: CanvasTool;
  panelId?: 'ai' | 'comments' | 'history';
  exportFormat?: 'png' | 'svg' | 'pdf';
  packId?: TeamPackId;
}

const DEFAULT_PINNED = ['sticky', 'text', 'rect', 'ellipse', 'connector', 'frame', 'import-image'];
const STORAGE_KEY = 'mirro_pinned_tools_v1';

function loadPinned(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PINNED;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((x) => typeof x === 'string')) return parsed;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PINNED;
}

export function buildTeamPack(packId: TeamPackId, x: number, y: number): BoardObject[] {
  const uid = () => `obj_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const now = Date.now();
  const base = { createdBy: 'local', updatedAt: now };

  switch (packId) {
    case 'sticky_pack':
      return [
        { id: uid(), type: 'sticky', x, y, w: 190, h: 140, text: 'Idea 1', style: { fill: '#FEF08A' }, ...base },
        { id: uid(), type: 'sticky', x: x + 215, y, w: 190, h: 140, text: 'Idea 2', style: { fill: '#BFDBFE' }, ...base },
        { id: uid(), type: 'sticky', x: x + 430, y, w: 190, h: 140, text: 'Idea 3', style: { fill: '#BBF7D0' }, ...base },
      ];
    case 'pros_cons':
      return [
        { id: uid(), type: 'frame', x, y, w: 480, h: 280, title: 'Decision: Pros vs Cons', text: 'Decision: Pros vs Cons', style: { fill: '#F8FAFC', stroke: '#CBD5E1' }, ...base },
        { id: uid(), type: 'sticky', x: x + 24, y: y + 54, w: 205, h: 190, text: 'Pros\n• ', style: { fill: '#BBF7D0' }, ...base },
        { id: uid(), type: 'sticky', x: x + 250, y: y + 54, w: 205, h: 190, text: 'Cons\n• ', style: { fill: '#FBCFE8' }, ...base },
      ];
    case 'flowchart': {
      const a = uid();
      const b = uid();
      const c = uid();
      return [
        { id: a, type: 'ellipse', x, y: y + 40, w: 150, h: 76, text: 'Start', style: { fill: '#DCFCE7', stroke: '#16A34A' }, ...base },
        { id: b, type: 'rect', x: x + 220, y: y + 40, w: 170, h: 76, text: 'Process Step', style: { fill: '#EEF2FF', stroke: '#5557D9' }, ...base },
        { id: c, type: 'ellipse', x: x + 460, y: y + 40, w: 150, h: 76, text: 'Done', style: { fill: '#FEF3C7', stroke: '#D97706' }, ...base },
        {
          id: uid(),
          type: 'connector',
          x: x + 150,
          y: y + 78,
          w: 70,
          h: 2,
          from: { objectId: a, anchor: 'right', x: x + 150, y: y + 78 },
          to: { objectId: b, anchor: 'left', x: x + 220, y: y + 78 },
          style: { stroke: '#475569' },
          ...base,
        },
        {
          id: uid(),
          type: 'connector',
          x: x + 390,
          y: y + 78,
          w: 70,
          h: 2,
          from: { objectId: b, anchor: 'right', x: x + 390, y: y + 78 },
          to: { objectId: c, anchor: 'left', x: x + 460, y: y + 78 },
          style: { stroke: '#475569' },
          ...base,
        },
      ];
    }
    case 'action_card':
      return [
        { id: uid(), type: 'frame', x, y, w: 460, h: 210, title: 'Team Action Item', text: 'Team Action Item', style: { fill: '#F8FAFC', stroke: '#CBD5E1' }, ...base },
        { id: uid(), type: 'sticky', x: x + 20, y: y + 52, w: 135, h: 130, text: 'Task:\nWhat to do', style: { fill: '#FEF08A' }, ...base },
        { id: uid(), type: 'sticky', x: x + 165, y: y + 52, w: 135, h: 130, text: 'Owner:\n@teammate', style: { fill: '#BFDBFE' }, ...base },
        { id: uid(), type: 'sticky', x: x + 310, y: y + 52, w: 130, h: 130, text: 'Due:\nDate', style: { fill: '#DDD6FE' }, ...base },
      ];
    case 'retro_set':
      return [
        { id: uid(), type: 'frame', x, y, w: 220, h: 280, title: 'Went Well', text: 'Went Well', style: { fill: '#F0FDF4', stroke: '#86EFAC' }, ...base },
        { id: uid(), type: 'sticky', x: x + 18, y: y + 50, w: 184, h: 110, text: 'Add win...', style: { fill: '#BBF7D0' }, ...base },
        { id: uid(), type: 'frame', x: x + 240, y, w: 220, h: 280, title: 'To Improve', text: 'To Improve', style: { fill: '#FEF2F2', stroke: '#FCA5A5' }, ...base },
        { id: uid(), type: 'sticky', x: x + 258, y: y + 50, w: 184, h: 110, text: 'Add blocker...', style: { fill: '#FBCFE8' }, ...base },
        { id: uid(), type: 'frame', x: x + 480, y, w: 220, h: 280, title: 'Action Items', text: 'Action Items', style: { fill: '#EEF2FF', stroke: '#A5B4FC' }, ...base },
        { id: uid(), type: 'sticky', x: x + 498, y: y + 50, w: 184, h: 110, text: 'Add action...', style: { fill: '#BFDBFE' }, ...base },
      ];
  }
}

interface ToolsDrawerProps {
  canEdit: boolean;
  activeTool: CanvasTool;
  onSelectTool: (tool: CanvasTool) => void;
  onOpenPanel: (panel: 'ai' | 'comments' | 'history') => void;
  onExport: (format: 'png' | 'svg' | 'pdf') => void;
  onInsertPack: (packId: TeamPackId) => void;
  onImportImage?: () => void;
  onClose: () => void;
}

export function ToolsDrawer({
  canEdit,
  activeTool,
  onSelectTool,
  onOpenPanel,
  onExport,
  onInsertPack,
  onImportImage,
  onClose,
}: ToolsDrawerProps) {
  const [query, setQuery] = useState('');
  const [pinned, setPinned] = useState<string[]>(loadPinned);

  const allItems: ToolDrawerAction[] = useMemo(
    () => [
      {
        id: 'import-image',
        label: 'Import image',
        desc: 'Upload PNG, JPG, SVG or WebP from Explorer',
        icon: <ImagePlus className="h-4 w-4" />,
        editable: true,
        kind: 'image',
      },
      {
        id: 'sticky',
        label: 'Sticky note',
        desc: 'Add colorful editable sticky notes (N)',
        icon: <StickyNote className="h-4 w-4" />,
        editable: true,
        kind: 'tool',
        toolId: 'sticky',
      },
      {
        id: 'text',
        label: 'Text',
        desc: 'Selects text creation tool',
        icon: <Type className="h-4 w-4" />,
        editable: true,
        kind: 'tool',
        toolId: 'text',
      },
      {
        id: 'rect',
        label: 'Rectangle shape',
        desc: 'Draw boxes, cards, and containers',
        icon: <Square className="h-4 w-4" />,
        editable: true,
        kind: 'tool',
        toolId: 'rect',
      },
      {
        id: 'ellipse',
        label: 'Ellipse / Circle',
        desc: 'Draw circles, ovals, and nodes',
        icon: <Circle className="h-4 w-4" />,
        editable: true,
        kind: 'tool',
        toolId: 'ellipse',
      },
      {
        id: 'connector',
        label: 'Connector line',
        desc: 'Connect objects with smart arrows',
        icon: <ArrowRight className="h-4 w-4" />,
        editable: true,
        kind: 'tool',
        toolId: 'connector',
      },
      {
        id: 'frame',
        label: 'Frame',
        desc: 'Organize content into named sections',
        icon: <Frame className="h-4 w-4" />,
        editable: true,
        kind: 'tool',
        toolId: 'frame',
      },
      {
        id: 'select',
        label: 'Select',
        desc: 'Select, move, and resize objects (V)',
        icon: <MousePointer2 className="h-4 w-4" />,
        kind: 'tool',
        toolId: 'select',
      },
      {
        id: 'hand',
        label: 'Hand / Pan',
        desc: 'Move around the infinite canvas (H)',
        icon: <Hand className="h-4 w-4" />,
        kind: 'tool',
        toolId: 'hand',
      },
      {
        id: 'ai',
        label: 'AI Facilitator',
        desc: 'Cluster stickies, diagrams & summary',
        icon: <Sparkles className="h-4 w-4" />,
        kind: 'panel',
        panelId: 'ai',
      },
      {
        id: 'comments',
        label: 'Comments',
        desc: 'Add threads and @mention teammates',
        icon: <MessageSquare className="h-4 w-4" />,
        kind: 'panel',
        panelId: 'comments',
      },
      {
        id: 'history',
        label: 'Version History',
        desc: 'Save checkpoints and restore states',
        icon: <History className="h-4 w-4" />,
        kind: 'panel',
        panelId: 'history',
      },
      {
        id: 'export-png',
        label: 'Export PNG',
        desc: 'Download the board as a PNG image',
        icon: <Download className="h-4 w-4" />,
        kind: 'export',
        exportFormat: 'png',
      },
      {
        id: 'export-svg',
        label: 'Export SVG',
        desc: 'Download editable vector graphics',
        icon: <Download className="h-4 w-4" />,
        kind: 'export',
        exportFormat: 'svg',
      },
      {
        id: 'pack-stickies',
        label: 'Sticky note pack (3)',
        desc: 'Insert 3 color-coded notes for brainstorming',
        icon: <LayoutGrid className="h-4 w-4" />,
        editable: true,
        kind: 'pack',
        packId: 'sticky_pack',
      },
      {
        id: 'pack-pros-cons',
        label: 'Pros vs Cons board',
        desc: 'Insert a team decision frame with 2 columns',
        icon: <Scale className="h-4 w-4" />,
        editable: true,
        kind: 'pack',
        packId: 'pros_cons',
      },
      {
        id: 'pack-flowchart',
        label: 'Mini Flowchart',
        desc: 'Insert Start → Process → Done with arrows',
        icon: <GitBranch className="h-4 w-4" />,
        editable: true,
        kind: 'pack',
        packId: 'flowchart',
      },
      {
        id: 'pack-action',
        label: 'Action Item Card',
        desc: 'Task, Owner (@mention), and Due Date set',
        icon: <CheckSquare className="h-4 w-4" />,
        editable: true,
        kind: 'pack',
        packId: 'action_card',
      },
      {
        id: 'pack-retro',
        label: 'Sprint Retro Set',
        desc: 'Went Well, To Improve, and Action columns',
        icon: <RotateCcw className="h-4 w-4" />,
        editable: true,
        kind: 'pack',
        packId: 'retro_set',
      },
      {
        id: 'export-pdf',
        label: 'Export PDF',
        desc: 'Download a printable PDF snapshot',
        icon: <Download className="h-4 w-4" />,
        kind: 'export',
        exportFormat: 'pdf',
      },
    ],
    []
  );

  const togglePin = (id: string) => {
    setPinned((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const q = query.trim().toLowerCase();
  const filtered = q
    ? allItems.filter(
        (i) => i.label.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q)
      )
    : allItems;

  const pinnedItems = filtered.filter((i) => pinned.includes(i.id));
  const otherItems = filtered.filter((i) => !pinned.includes(i.id));

  const runItem = (item: ToolDrawerAction) => {
    if (item.editable && !canEdit) return;
    if (item.kind === 'tool' && item.toolId) {
      onSelectTool(item.toolId);
    } else if (item.kind === 'panel' && item.panelId) {
      onOpenPanel(item.panelId);
    } else if (item.kind === 'export' && item.exportFormat) {
      onExport(item.exportFormat);
    } else if (item.kind === 'pack' && item.packId) {
      onInsertPack(item.packId);
    } else if (item.kind === 'image') {
      onImportImage?.();
    }
    onClose();
  };

  const renderRow = (item: ToolDrawerAction) => {
    const disabled = Boolean(item.editable && !canEdit);
    const isPinned = pinned.includes(item.id);
    const isActive = item.kind === 'tool' && item.toolId === activeTool;
    return (
      <div
        key={item.id}
        className={`group flex items-center gap-2 rounded-xl px-2 py-2 transition ${
          isActive
            ? 'bg-[#EEF2FF]'
            : disabled
              ? 'opacity-45'
              : 'hover:bg-[#F3F4F6]'
        }`}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => runItem(item)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-not-allowed"
        >
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border bg-white ${
              isActive
                ? 'border-[#5557D9]/40 text-[#5557D9]'
                : 'border-[#E3E7ED] text-[#20242C]'
            }`}
          >
            {item.icon}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-[#20242C]">{item.label}</div>
            <div className="truncate text-xs text-[#697386]">{item.desc}</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => togglePin(item.id)}
          title={isPinned ? 'Unpin tool' : 'Pin tool'}
          aria-label={isPinned ? `Unpin ${item.label}` : `Pin ${item.label}`}
          className={`shrink-0 rounded-md p-1.5 transition ${
            isPinned
              ? 'text-[#20242C] opacity-80 hover:bg-black/5 hover:opacity-100'
              : 'text-[#94A3B8] opacity-0 hover:bg-black/5 hover:text-[#20242C] group-hover:opacity-100'
          }`}
        >
          <Pin className={`h-3.5 w-3.5 ${isPinned ? 'fill-current' : ''}`} />
        </button>
      </div>
    );
  };

  return (
    <div
      className="absolute left-16 top-1/2 z-30 flex max-h-[78vh] w-80 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-[#E3E7ED] bg-white shadow-2xl"
      role="dialog"
      aria-label="Tools picker"
    >
      {/* Search header */}
      <div className="flex items-center gap-2 border-b border-[#F1F3F6] p-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#697386]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools..."
            className="w-full rounded-xl border-2 border-[#3B5BDB] bg-[#F8FAFC] py-2 pl-9 pr-3 text-sm text-[#20242C] placeholder:text-[#697386] focus:bg-white focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close tools menu"
          className="rounded-lg p-1.5 text-[#697386] hover:bg-[#F3F4F6] hover:text-[#20242C]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tools list */}
      <div className="flex-1 overflow-y-auto px-3 pb-3 pt-2">
        {pinnedItems.length > 0 && (
          <div>
            <div className="px-2 pb-1.5 pt-1 text-xs font-semibold text-[#20242C]">Pinned</div>
            <div className="space-y-0.5">{pinnedItems.map(renderRow)}</div>
          </div>
        )}

        {otherItems.length > 0 && (
          <div className={pinnedItems.length > 0 ? 'mt-3 border-t border-[#F1F3F6] pt-2' : ''}>
            <div className="px-2 pb-1.5 pt-1 text-xs font-semibold text-[#697386]">More tools</div>
            <div className="space-y-0.5">{otherItems.map(renderRow)}</div>
          </div>
        )}

        {filtered.length === 0 && (
          <div className="py-8 text-center text-xs text-[#697386]">
            No tools match &ldquo;{query}&rdquo;
          </div>
        )}
      </div>
    </div>
  );
}
