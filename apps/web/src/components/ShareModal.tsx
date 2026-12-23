import { useEffect, useState } from 'react';
import { X, Copy, Check, Link2, Trash2, UserPlus } from 'lucide-react';
import type { BoardMemberDTO, Role, ShareLinkDTO } from '@mirro/shared';
import { apiFetch } from '../lib/api';

interface ShareModalProps {
  boardId: string;
  boardTitle: string;
  canManage: boolean;
  onClose: () => void;
}

export function ShareModal({ boardId, boardTitle, canManage, onClose }: ShareModalProps) {
  const [members, setMembers] = useState<BoardMemberDTO[]>([]);
  const [links, setLinks] = useState<ShareLinkDTO[]>([]);
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('editor');
  const [linkRole, setLinkRole] = useState<'editor' | 'commenter' | 'viewer'>('viewer');
  const [expiryHours, setExpiryHours] = useState<number>(168);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    try {
      const m = await apiFetch<{ members: BoardMemberDTO[] }>(`/api/boards/${boardId}/members`);
      setMembers(m.members);
      if (canManage) {
        const l = await apiFetch<{ shareLinks: ShareLinkDTO[] }>(
          `/api/boards/${boardId}/share-links`
        );
        setLinks(l.shareLinks.filter((s) => !s.revokedAt));
      }
    } catch (err) {
      setError((err as Error).message);
    }
  };

  useEffect(() => {
    void loadData();
  }, [boardId, canManage]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/boards/${boardId}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), role: inviteRole }),
      });
      setEmail('');
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLink = async () => {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/boards/${boardId}/share-links`, {
        method: 'POST',
        body: JSON.stringify({ role: linkRole, expiresInHours: expiryHours }),
      });
      await loadData();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (linkId: string) => {
    try {
      await apiFetch(`/api/boards/${boardId}/share-links/${linkId}`, { method: 'DELETE' });
      setLinks((prev) => prev.filter((l) => l.id !== linkId));
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const copyLink = async (link: ShareLinkDTO) => {
    const url = `${window.location.origin}/board/${boardId}?share=${link.token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(link.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#E3E7ED] bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#E3E7ED] px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#20242C]">Share "{boardTitle}"</h2>
            <p className="text-xs text-[#697386]">
              Manage collaborators and role-based access links.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#697386] hover:bg-[#F3F4F6]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {canManage && (
            <form onSubmit={handleInvite} className="space-y-2">
              <label className="text-xs font-medium text-[#20242C]">Invite teammate by email</label>
              <div className="flex gap-2">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="teammate@company.com"
                  className="flex-1 rounded-lg border border-[#E3E7ED] px-3 py-2 text-sm focus:border-[#5557D9] focus:outline-none focus:ring-2 focus:ring-[#5557D9]/20"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as Role)}
                  className="rounded-lg border border-[#E3E7ED] bg-white px-2.5 py-2 text-sm"
                >
                  <option value="editor">Editor</option>
                  <option value="commenter">Commenter</option>
                  <option value="viewer">Viewer</option>
                  <option value="owner">Owner</option>
                </select>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#5557D9] px-3.5 py-2 text-sm font-medium text-white hover:bg-[#4446C2] disabled:opacity-50"
                >
                  <UserPlus className="h-4 w-4" />
                  Invite
                </button>
              </div>
              <p className="text-[11px] text-[#697386]">
                Viewers can only view. Commenters can comment & mention but cannot edit canvas
                objects.
              </p>
            </form>
          )}

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#697386]">
              People with access ({members.length})
            </h3>
            <div className="divide-y divide-[#F1F3F6] rounded-xl border border-[#E3E7ED]">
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

          {canManage && (
            <div className="space-y-3 border-t border-[#E3E7ED] pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#697386]">
                Shareable Links
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={linkRole}
                  onChange={(e) => setLinkRole(e.target.value as 'editor' | 'commenter' | 'viewer')}
                  className="rounded-lg border border-[#E3E7ED] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value="viewer">Can view</option>
                  <option value="commenter">Can comment</option>
                  <option value="editor">Can edit</option>
                </select>
                <select
                  value={expiryHours}
                  onChange={(e) => setExpiryHours(Number(e.target.value))}
                  className="rounded-lg border border-[#E3E7ED] bg-white px-2.5 py-1.5 text-xs"
                >
                  <option value={24}>Expires in 24h</option>
                  <option value={168}>Expires in 7 days</option>
                  <option value={720}>Expires in 30 days</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleCreateLink()}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7ED] bg-white px-3 py-1.5 text-xs font-medium text-[#20242C] hover:bg-[#F3F4F6]"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Create link
                </button>
              </div>

              {links.length > 0 && (
                <div className="space-y-2">
                  {links.map((link) => (
                    <div
                      key={link.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#E3E7ED] bg-[#F7F8FA] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-medium capitalize text-[#20242C]">
                          {link.role} link
                        </span>
                        <span className="ml-2 text-[#697386]">
                          {link.expiresAt
                            ? `Expires ${new Date(link.expiresAt).toLocaleDateString()}`
                            : 'No expiry'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyLink(link)}
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-[#5557D9] hover:bg-white"
                      >
                        {copiedId === link.id ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRevoke(link.id)}
                        className="rounded p-1 text-[#C2413B] hover:bg-red-50"
                        title="Revoke link"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
