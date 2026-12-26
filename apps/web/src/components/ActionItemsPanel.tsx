import { useMemo, useState } from 'react';
import {
  CheckSquare,
  Sparkles,
  Loader2,
  Trash2,
  Calendar,
  User,
  Check,
  X,
} from 'lucide-react';
import type {
  ActionItemDTO,
  ActionItemPriority,
  ActionItemStatus,
  AIActionItemSuggestion,
  BoardMemberDTO,
} from '@mirro/shared';

interface DraftSuggestion extends AIActionItemSuggestion {
  localId: string;
  assigneeId: string | null;
}

interface ActionItemsPanelProps {
  items: ActionItemDTO[];
  suggestions: AIActionItemSuggestion[];
  members: BoardMemberDTO[];
  currentUserId: string;
  canEdit: boolean;
  aiBusy: boolean;
  onExtractAI: () => void;
  onConfirmSuggestions: (
    confirmed: Array<{
      title: string;
      description: string;
      assigneeId: string | null;
      priority: ActionItemPriority;
      dueDate: string | null;
      sourceObjectIds: string[];
    }>
  ) => Promise<void>;
  onDismissSuggestions: () => void;
  onUpdateItem: (
    id: string,
    patch: {
      status?: ActionItemStatus;
      assigneeId?: string | null;
      priority?: ActionItemPriority;
      dueDate?: string | null;
    }
  ) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
}

type FilterKey = 'all' | 'mine' | 'todo' | 'in_progress' | 'done';

const PRIORITY_STYLE: Record<ActionItemPriority, string> = {
  high: 'bg-rose-50 text-rose-700 border-rose-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  low: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function ActionItemsPanel({
  items,
  suggestions,
  members,
  currentUserId,
  canEdit,
  aiBusy,
  onExtractAI,
  onConfirmSuggestions,
  onDismissSuggestions,
  onUpdateItem,
  onDeleteItem,
}: ActionItemsPanelProps) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState<DraftSuggestion[]>([]);
  const [lastSuggestionsRef, setLastSuggestionsRef] = useState<AIActionItemSuggestion[] | null>(
    null
  );

  // Sync incoming AI suggestions into editable drafts
  if (suggestions !== lastSuggestionsRef) {
    setLastSuggestionsRef(suggestions);
    setDrafts(
      suggestions.map((s, idx) => ({
        ...s,
        localId: `draft-${idx}-${s.title.slice(0, 10)}`,
        assigneeId: null,
      }))
    );
  }

  const filteredItems = useMemo(() => {
    switch (filter) {
      case 'mine':
        return items.filter((i) => i.assigneeId === currentUserId);
      case 'todo':
      case 'in_progress':
      case 'done':
        return items.filter((i) => i.status === filter);
      default:
        return items;
    }
  }, [items, filter, currentUserId]);

  const handleConfirm = async () => {
    if (drafts.length === 0) return;
    setSaving(true);
    try {
      await onConfirmSuggestions(
        drafts.map((d) => ({
          title: d.title.trim(),
          description: d.description.trim(),
          assigneeId: d.assigneeId || null,
          priority: d.priority,
          dueDate: d.dueDate || null,
          sourceObjectIds: d.sourceObjectId ? [d.sourceObjectId] : [],
        }))
      );
      setDrafts([]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3">
      {/* Header CTA */}
      <div className="rounded-xl border border-[#DDD8FF] bg-[#F4F3FF]/70 p-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[#1E2235]">AI Action Items</div>
            <div className="text-[11px] text-[#5B5F7B]">
              Extract tasks from board notes &amp; comments.
            </div>
          </div>
        </div>
        {canEdit && (
          <button
            type="button"
            disabled={aiBusy}
            onClick={onExtractAI}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#5557D9] px-3 py-2 text-xs font-medium text-white transition hover:bg-[#4446C2] disabled:opacity-50"
          >
            {aiBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Extract Action Items
          </button>
        )}
      </div>

      {/* Review & Assign AI Suggestions */}
      {drafts.length > 0 && (
        <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[#5557D9]">
              Review Suggestions ({drafts.length})
            </span>
            <button
              type="button"
              onClick={() => {
                setDrafts([]);
                onDismissSuggestions();
              }}
              className="rounded p-0.5 text-[#697386] hover:bg-white"
              aria-label="Dismiss suggestions"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="max-h-60 space-y-2 overflow-y-auto pr-0.5">
            {drafts.map((d) => (
              <div
                key={d.localId}
                className="space-y-1.5 rounded-lg border border-white bg-white p-2.5 shadow-sm"
              >
                <div className="flex items-start gap-1.5">
                  <input
                    value={d.title}
                    onChange={(e) =>
                      setDrafts((prev) =>
                        prev.map((x) =>
                          x.localId === d.localId ? { ...x, title: e.target.value } : x
                        )
                      )
                    }
                    className="min-w-0 flex-1 rounded border border-[#E3E7ED] px-2 py-1 text-xs font-semibold text-[#1E2235] focus:border-[#5557D9] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setDrafts((prev) => prev.filter((x) => x.localId !== d.localId))}
                    className="rounded p-1 text-[#94A3B8] hover:bg-red-50 hover:text-[#C2413B]"
                    title="Remove suggestion"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>

                {d.reason && (
                  <p className="text-[10px] text-[#697386]">{d.reason}</p>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={d.priority}
                    onChange={(e) =>
                      setDrafts((prev) =>
                        prev.map((x) =>
                          x.localId === d.localId
                            ? { ...x, priority: e.target.value as ActionItemPriority }
                            : x
                        )
                      )
                    }
                    className="rounded border border-[#E3E7ED] bg-white px-2 py-1 text-[11px]"
                  >
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>

                  <select
                    value={d.assigneeId ?? ''}
                    onChange={(e) =>
                      setDrafts((prev) =>
                        prev.map((x) =>
                          x.localId === d.localId
                            ? { ...x, assigneeId: e.target.value || null }
                            : x
                        )
                      )
                    }
                    className="rounded border border-[#E3E7ED] bg-white px-2 py-1 text-[11px]"
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  type="date"
                  value={d.dueDate ?? ''}
                  onChange={(e) =>
                    setDrafts((prev) =>
                      prev.map((x) =>
                        x.localId === d.localId ? { ...x, dueDate: e.target.value || null } : x
                      )
                    )
                  }
                  className="w-full rounded border border-[#E3E7ED] px-2 py-1 text-[11px] text-[#475569]"
                />
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={saving || drafts.length === 0}
            onClick={() => void handleConfirm()}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
            Confirm &amp; Save ({drafts.length})
          </button>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-1">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'mine', label: 'My Tasks' },
            { id: 'todo', label: 'Todo' },
            { id: 'in_progress', label: 'In Progress' },
            { id: 'done', label: 'Done' },
          ] as const
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-2.5 py-1 text-[10px] font-semibold transition ${
              filter === f.id
                ? 'bg-[#5557D9] text-white'
                : 'bg-[#F1F3F6] text-[#475569] hover:bg-[#EEF2FF]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Saved Action Items List */}
      <div className="flex-1 space-y-2 overflow-y-auto pr-0.5">
        {filteredItems.length === 0 && (
          <div className="rounded-xl border border-dashed border-[#E3E7ED] py-8 text-center text-xs text-[#697386]">
            <CheckSquare className="mx-auto mb-1.5 h-5 w-5 text-[#94A3B8]" />
            No action items here yet.
          </div>
        )}
        {filteredItems.map((item) => (
          <div
            key={item.id}
            className="space-y-2 rounded-xl border border-[#E3E7ED] bg-[#F7F8FA] p-3 text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div
                  className={`font-semibold text-[#1E2235] ${
                    item.status === 'done' ? 'line-through opacity-60' : ''
                  }`}
                >
                  {item.title}
                </div>
                {item.description && (
                  <p className="mt-0.5 text-[11px] text-[#5B5F7B]">{item.description}</p>
                )}
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => void onDeleteItem(item.id)}
                  className="rounded p-1 text-[#94A3B8] hover:bg-red-50 hover:text-[#C2413B]"
                  title="Delete action item"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize ${PRIORITY_STYLE[item.priority]}`}
              >
                {item.priority}
              </span>

              {canEdit ? (
                <select
                  value={item.status}
                  onChange={(e) =>
                    void onUpdateItem(item.id, { status: e.target.value as ActionItemStatus })
                  }
                  className="rounded-full border border-[#E3E7ED] bg-white px-2 py-0.5 text-[10px] font-medium text-[#20242C]"
                >
                  <option value="todo">Todo</option>
                  <option value="in_progress">In Progress</option>
                  <option value="done">Done</option>
                </select>
              ) : (
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium capitalize text-[#475569]">
                  {item.status.replace('_', ' ')}
                </span>
              )}

              {item.dueDate && (
                <span className="inline-flex items-center gap-1 text-[10px] text-[#697386]">
                  <Calendar className="h-3 w-3" />
                  {item.dueDate}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-[#E6E8F2] pt-2">
              <span className="inline-flex items-center gap-1 text-[11px] text-[#475569]">
                <User className="h-3 w-3 text-[#697386]" />
                {canEdit ? (
                  <select
                    value={item.assigneeId ?? ''}
                    onChange={(e) =>
                      void onUpdateItem(item.id, { assigneeId: e.target.value || null })
                    }
                    className="rounded border border-transparent bg-transparent text-[11px] font-medium text-[#1E2235] hover:border-[#E3E7ED] hover:bg-white focus:border-[#5557D9] focus:bg-white focus:outline-none"
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span>{item.assigneeName ?? 'Unassigned'}</span>
                )}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
