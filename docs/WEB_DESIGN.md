# Mirro — Web Design and UI Specification

## 1. Design direction

**Product feel:** calm, focused, modern collaborative workspace. The board is the main product; controls should stay visually quiet so the canvas remains the focus.

**Visual principles**
- Light neutral application background with a high-contrast canvas.
- Dark charcoal text; one clear primary accent for main actions.
- Sticky notes use a restrained set of soft colours.
- Rounded panels and compact controls; avoid excessive cards on the canvas.
- Clear focus, selection, hover, disabled, loading, and permission states.
- Responsive dashboard; desktop-first canvas because precision editing needs space.

## 2. Information architecture

```text
Authentication
├── Sign in
└── Create account

Application
├── Workspace dashboard
│   ├── Workspace switcher
│   ├── Recent boards
│   ├── Board list
│   └── Create workspace / board
└── Board workspace
    ├── Top bar: board title, save/sync status, collaborators, share
    ├── Left toolbar: select, hand/pan, sticky, text, shapes, connector, frame
    ├── Main infinite canvas
    ├── Contextual selection toolbar
    ├── Right panel: comments / AI facilitator / board details
    └── Bottom controls: zoom, minimap or fit-to-screen, undo/redo
```

## 3. Core screens

### A. Sign in / Create account
- Mirro logo and short product description.
- Email and password fields.
- Sign-in and registration actions.
- Inline validation and clear error messages.
- Do not expose authentication tokens in the UI.

### B. Workspace dashboard
- Sidebar: workspace switcher, boards, members/settings.
- Main area: welcome heading, “Create board” primary action, recent boards.
- Board rows/cards: board name, workspace, last updated, member avatars.
- Empty state explains how to create the first board.
- Workspace and board creation should be simple dialogs or focused forms.

### C. Collaborative board — primary screen

**Top bar**
- Back to workspace.
- Editable board title.
- Sync state: `Connected`, `Reconnecting`, `Offline`, `Syncing`.
- Collaborator avatars/names.
- Share button with role selection.
- Board menu: history, export (if implemented), settings.

**Left toolbar**
- Select tool.
- Pan/hand tool.
- Sticky note.
- Text.
- Rectangle.
- Ellipse.
- Connector.
- Frame.

**Canvas**
- Infinite pan/zoom surface.
- Subtle dot/grid background.
- Sticky notes, text, shapes, connectors, and frames.
- Selected objects show selection outline and resize handles.
- Multi-selection shows a combined selection boundary.
- Collaborator cursors show pointer plus participant name.
- Keep cursor overlays separate from persisted board objects.

**Context toolbar**
- Appears when an object is selected.
- Relevant actions: edit text, colour, duplicate, delete, arrange, connect.
- Only show actions allowed by the current role.

**Right side panel**
- Tabs: `AI facilitator`, `Comments`, optionally `Board info`.
- AI facilitator actions:
  1. Cluster selected notes.
  2. Generate diagram from prompt.
  3. Summarise board.
- Show job progress and completion/error state.
- Comments panel lists comments for selected object and supports mentions.

**Bottom controls**
- Zoom percentage and plus/minus.
- Fit board to screen.
- Undo and redo.
- Connection status may also be shown here if the top bar is crowded.

### D. Version history
- Timeline/list of saved versions with timestamp and author when available.
- Preview selected version.
- Restore action with confirmation.
- Clearly distinguish preview from the current live board.

### E. Share and permissions dialog
- Invite by email or share link.
- Assign one of: Owner, Editor, Commenter, Viewer.
- Show existing participants and their roles.
- Owner-only permission changes.
- Explain that viewer cannot edit and commenter can comment but not edit objects.

## 4. Key interaction rules

| User action | UI response |
|---|---|
| Create sticky | Place a note on canvas and focus its text |
| Select object | Show selection border and contextual actions |
| Move/resize | Update object visually and synchronise through CRDT |
| Add connector | Select source and target or draw connector endpoints |
| Pan | Drag empty canvas or use hand tool |
| Zoom | Zoom around pointer/viewport centre |
| Lose connection | Show offline/reconnecting state; keep local work |
| Reconnect | Show syncing, then connected when pending changes sync |
| Run AI | Show queued/running progress; keep board usable |
| AI finishes | Insert validated editable objects/changes into shared board |
| Undo AI result | Undo the AI operation as a grouped action |
| Viewer attempts edit | Controls are disabled/hidden and backend rejects direct writes |

## 5. Visual tokens (initial proposal)

| Token | Suggested value |
|---|---|
| App background | `#F7F8FA` |
| Canvas background | `#FFFFFF` with subtle `#E8EBF0` dots |
| Primary text | `#20242C` |
| Secondary text | `#697386` |
| Border | `#E3E7ED` |
| Primary action | `#5557D9` |
| Success/synced | `#21865B` |
| Warning/reconnecting | `#B7791F` |
| Error/offline | `#C2413B` |
| Panel radius | 12px |
| Control radius | 8px |

Use these as a starting point, not as fixed challenge requirements.

## 6. Responsive behaviour

- Desktop: full toolbar, canvas, and right panel.
- Tablet: collapse right panel into a drawer; retain essential canvas tools.
- Mobile: support viewing and basic navigation first; editing controls may use a compact bottom toolbar. The challenge does not specify mobile feature parity, so prioritise desktop collaboration.

## 7. Accessibility and usability
- Keyboard focus visible on all controls.
- Tooltips and accessible labels for icon-only tools.
- Keyboard shortcuts should not conflict with text editing.
- Provide non-colour indicators for connection states.
- Ensure sticky-note text has sufficient contrast.
- Confirm destructive actions such as delete and restore.
- Respect reduced-motion preferences.

## 8. UI acceptance checklist
- [ ] User can sign in and reach the workspace dashboard.
- [ ] User can create/open a board.
- [ ] Canvas tools are discoverable and distinguishable.
- [ ] Board title, collaborators, share, and sync status are visible.
- [ ] Selected objects show handles and contextual controls.
- [ ] AI jobs show progress and clear results/errors.
- [ ] Comments are tied to the selected object.
- [ ] History preview and restore are understandable.
- [ ] Role restrictions are reflected in UI and enforced by backend.
