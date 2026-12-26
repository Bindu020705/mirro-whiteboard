import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Stage,
  Layer,
  Rect,
  Ellipse,
  Text,
  Group,
  Arrow,
  Image as KonvaImage,
  Transformer,
} from 'react-konva';
import type Konva from 'konva';
import type { BoardObject, PresenceState } from '@mirro/shared';

export type CanvasTool =
  | 'select'
  | 'hand'
  | 'sticky'
  | 'rect'
  | 'ellipse'
  | 'text'
  | 'connector'
  | 'frame';

export type CanvasBgMode = 'dots' | 'plain' | 'grid' | 'small-grid';

interface CanvasStageProps {
  objects: BoardObject[];
  tool: CanvasTool;
  bgMode?: CanvasBgMode;
  canEdit: boolean;
  selectedIds: string[];
  participants: PresenceState[];
  localUserId: string;
  stagePos: { x: number; y: number };
  scale: number;
  commentCounts: Record<string, number>;
  stageRef: React.MutableRefObject<Konva.Stage | null>;
  onStagePosChange: (pos: { x: number; y: number }) => void;
  onScaleChange: (scale: number) => void;
  onSelect: (ids: string[]) => void;
  onCreateObject: (obj: BoardObject) => void;
  onUpdateObject: (id: string, patch: Partial<BoardObject>) => void;
  onCursorMove: (pos: { x: number; y: number } | null) => void;
  onToolUsed: () => void;
}

function getObjectCenter(obj: BoardObject) {
  return { x: obj.x + obj.w / 2, y: obj.y + obj.h / 2 };
}

function CanvasImageNode({
  src,
  width,
  height,
  isSelected,
}: {
  src: string;
  width: number;
  height: number;
  isSelected: boolean;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    const el = new window.Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => setImg(el);
    el.src = src;
  }, [src]);

  return (
    <>
      <Rect
        width={width}
        height={height}
        fill={img ? 'transparent' : '#F1F5F9'}
        stroke={isSelected ? '#5557D9' : 'rgba(15,23,42,0.12)'}
        strokeWidth={isSelected ? 2.5 : 1}
        cornerRadius={8}
      />
      {img && (
        <KonvaImage
          image={img}
          width={width}
          height={height}
          cornerRadius={8}
        />
      )}
    </>
  );
}

export function CanvasStage({
  objects,
  tool,
  bgMode = 'dots',
  canEdit,
  selectedIds,
  participants,
  localUserId,
  stagePos,
  scale,
  commentCounts,
  stageRef,
  onStagePosChange,
  onScaleChange,
  onSelect,
  onCreateObject,
  onUpdateObject,
  onCursorMove,
  onToolUsed,
}: CanvasStageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const [size, setSize] = useState({ width: 1200, height: 800 });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState('');
  const [connectorSourceId, setConnectorSourceId] = useState<string | null>(null);
  const [selectionBox, setSelectionBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const didDragSelectRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setSize({
          width: Math.max(300, entry.contentRect.width),
          height: Math.max(200, entry.contentRect.height),
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Attach Transformer to selected nodes
  useEffect(() => {
    const tr = trRef.current;
    const stage = stageRef.current;
    if (!tr || !stage) return;
    if (!canEdit || selectedIds.length === 0) {
      tr.nodes([]);
      tr.getLayer()?.batchDraw();
      return;
    }
    const nodes: Konva.Node[] = [];
    for (const id of selectedIds) {
      const node = stage.findOne(`#${id}`);
      if (node && node.getAttr('data-type') !== 'connector') {
        nodes.push(node);
      }
    }
    tr.nodes(nodes);
    tr.getLayer()?.batchDraw();
  }, [selectedIds, objects, canEdit, stageRef]);

  const objectMap = useMemo(() => new Map(objects.map((o) => [o.id, o])), [objects]);

  // Viewport culling for smooth 2,000+ object boards
  const visibleObjects = useMemo(() => {
    const pad = 250 / scale;
    const minX = -stagePos.x / scale - pad;
    const minY = -stagePos.y / scale - pad;
    const maxX = (size.width - stagePos.x) / scale + pad;
    const maxY = (size.height - stagePos.y) / scale + pad;

    return objects.filter((obj) => {
      if (selectedIds.includes(obj.id)) return true;
      if (obj.type === 'connector') return true;
      const right = obj.x + Math.max(obj.w, 40);
      const bottom = obj.y + Math.max(obj.h, 40);
      return right >= minX && obj.x <= maxX && bottom >= minY && obj.y <= maxY;
    });
  }, [objects, stagePos, scale, size, selectedIds]);

  const editingObject = editingId ? objectMap.get(editingId) : null;

  const toCanvasCoords = (pointer: { x: number; y: number }) => ({
    x: (pointer.x - stagePos.x) / scale,
    y: (pointer.y - stagePos.y) / scale,
  });

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    if (e.evt.ctrlKey || e.evt.metaKey) {
      const scaleBy = 1.08;
      const oldScale = scale;
      const newScale = Math.min(
        4,
        Math.max(0.15, e.evt.deltaY < 0 ? oldScale * scaleBy : oldScale / scaleBy)
      );
      const mousePointTo = {
        x: (pointer.x - stagePos.x) / oldScale,
        y: (pointer.y - stagePos.y) / oldScale,
      };
      onScaleChange(newScale);
      onStagePosChange({
        x: pointer.x - mousePointTo.x * newScale,
        y: pointer.y - mousePointTo.y * newScale,
      });
    } else {
      onStagePosChange({
        x: stagePos.x - e.evt.deltaX,
        y: stagePos.y - e.evt.deltaY,
      });
    }
  };

  const handleStageClick = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (didDragSelectRef.current) {
      didDragSelectRef.current = false;
      return;
    }
    if (e.target !== e.target.getStage()) return;

    if (tool === 'select' || tool === 'hand' || !canEdit) {
      onSelect([]);
      setConnectorSourceId(null);
      setEditingId(null);
      return;
    }

    const pointer = e.target.getStage()?.getPointerPosition();
    if (!pointer) return;
    const { x, y } = toCanvasCoords(pointer);
    const id = `obj_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

    if (tool === 'sticky') {
      const obj: BoardObject = {
        id,
        type: 'sticky',
        x: x - 100,
        y: y - 70,
        w: 200,
        h: 140,
        text: 'New idea',
        style: { fill: '#FEF08A', textColor: '#1E293B', fontSize: 15 },
        zIndex: 2,
      };
      onCreateObject(obj);
      onSelect([id]);
      setEditingId(id);
      setEditingValue('New idea');
      onToolUsed();
    } else if (tool === 'rect') {
      onCreateObject({
        id,
        type: 'rect',
        x: x - 90,
        y: y - 50,
        w: 180,
        h: 100,
        text: '',
        style: { fill: '#EEF2FF', stroke: '#5557D9', strokeWidth: 2, cornerRadius: 10 },
        zIndex: 1,
      });
      onSelect([id]);
      onToolUsed();
    } else if (tool === 'ellipse') {
      onCreateObject({
        id,
        type: 'ellipse',
        x: x - 80,
        y: y - 50,
        w: 160,
        h: 100,
        text: '',
        style: { fill: '#ECFDF5', stroke: '#10B981', strokeWidth: 2 },
        zIndex: 1,
      });
      onSelect([id]);
      onToolUsed();
    } else if (tool === 'text') {
      onCreateObject({
        id,
        type: 'text',
        x,
        y: y - 16,
        w: 220,
        h: 40,
        text: 'Double-click to edit',
        style: { textColor: '#20242C', fontSize: 20 },
        zIndex: 3,
      });
      onSelect([id]);
      setEditingId(id);
      setEditingValue('Double-click to edit');
      onToolUsed();
    } else if (tool === 'frame') {
      onCreateObject({
        id,
        type: 'frame',
        x: x - 200,
        y: y - 150,
        w: 400,
        h: 300,
        title: 'Untitled Frame',
        style: { fill: '#F8FAFC', stroke: '#CBD5E1', strokeWidth: 2, cornerRadius: 12 },
        zIndex: 0,
      });
      onSelect([id]);
      onToolUsed();
    }
  };

  const handleObjectClick = (
    e: Konva.KonvaEventObject<MouseEvent>,
    obj: BoardObject
  ) => {
    e.cancelBubble = true;
    if (tool === 'connector' && canEdit && obj.type !== 'connector') {
      if (!connectorSourceId) {
        setConnectorSourceId(obj.id);
        onSelect([obj.id]);
      } else if (connectorSourceId !== obj.id) {
        const src = objectMap.get(connectorSourceId);
        if (src) {
          const fc = getObjectCenter(src);
          const tc = getObjectCenter(obj);
          const connId = `obj_conn_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
          onCreateObject({
            id: connId,
            type: 'connector',
            x: fc.x,
            y: fc.y,
            w: tc.x - fc.x,
            h: tc.y - fc.y,
            from: { objectId: src.id, anchor: 'center', x: fc.x, y: fc.y },
            to: { objectId: obj.id, anchor: 'center', x: tc.x, y: tc.y },
            style: { stroke: '#64748B', strokeWidth: 2 },
            zIndex: 1,
          });
        }
        setConnectorSourceId(null);
        onToolUsed();
      }
      return;
    }

    if (e.evt.shiftKey) {
      if (selectedIds.includes(obj.id)) {
        onSelect(selectedIds.filter((i) => i !== obj.id));
      } else {
        onSelect([...selectedIds, obj.id]);
      }
    } else {
      onSelect([obj.id]);
    }
  };

  const handleObjectDblClick = (obj: BoardObject) => {
    if (!canEdit || obj.type === 'connector') return;
    setEditingId(obj.id);
    setEditingValue(obj.type === 'frame' ? (obj.title ?? '') : (obj.text ?? ''));
  };

  const commitEdit = () => {
    if (!editingId || !editingObject) {
      setEditingId(null);
      return;
    }
    if (editingObject.type === 'frame') {
      onUpdateObject(editingId, { title: editingValue });
    } else {
      onUpdateObject(editingId, { text: editingValue });
    }
    setEditingId(null);
  };

  const remoteCursors = participants.filter((p) => p.userId !== localUserId && p.cursor);

  const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (tool !== 'select') return;
    if (e.target !== e.target.getStage()) return;
    const pointer = e.target.getStage()?.getPointerPosition();
    if (!pointer) return;
    const pt = toCanvasCoords(pointer);
    dragStartRef.current = pt;
    didDragSelectRef.current = false;
    setSelectionBox({ x: pt.x, y: pt.y, w: 0, h: 0 });
  };

  const handleMouseUp = () => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start || !selectionBox) {
      setSelectionBox(null);
      return;
    }
    const { x, y, w, h } = selectionBox;
    setSelectionBox(null);
    if (w < 6 && h < 6) return;

    didDragSelectRef.current = true;
    const hits = objects
      .filter((obj) => {
        if (obj.type === 'connector') {
          const fromObj = obj.from?.objectId ? objectMap.get(obj.from.objectId) : undefined;
          const toObj = obj.to?.objectId ? objectMap.get(obj.to.objectId) : undefined;
          const fx = fromObj ? getObjectCenter(fromObj).x : (obj.from?.x ?? obj.x);
          const fy = fromObj ? getObjectCenter(fromObj).y : (obj.from?.y ?? obj.y);
          const tx = toObj ? getObjectCenter(toObj).x : (obj.to?.x ?? obj.x + obj.w);
          const ty = toObj ? getObjectCenter(toObj).y : (obj.to?.y ?? obj.y + obj.h);
          const cx = (fx + tx) / 2;
          const cy = (fy + ty) / 2;
          return cx >= x && cx <= x + w && cy >= y && cy <= y + h;
        }
        const right = obj.x + obj.w;
        const bottom = obj.y + obj.h;
        return right >= x && obj.x <= x + w && bottom >= y && obj.y <= y + h;
      })
      .map((o) => o.id);
    onSelect(hits);
  };

  const bgClass =
    bgMode === 'plain'
      ? 'canvas-plain'
      : bgMode === 'grid'
        ? 'canvas-grid'
        : bgMode === 'small-grid'
          ? 'canvas-small-grid'
          : 'canvas-dots';

  return (
    <div
      ref={containerRef}
      className={`${bgClass} relative h-full w-full overflow-hidden ${
        tool === 'hand'
          ? 'cursor-grab active:cursor-grabbing'
          : tool === 'select'
            ? 'cursor-default'
            : 'cursor-crosshair'
      }`}
    >
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        x={stagePos.x}
        y={stagePos.y}
        scaleX={scale}
        scaleY={scale}
        draggable={tool === 'hand'}
        onDragEnd={(e) => {
          if (e.target === e.target.getStage()) {
            onStagePosChange({ x: e.target.x(), y: e.target.y() });
          }
        }}
        onWheel={handleWheel}
        onClick={handleStageClick}
        onMouseDown={handleMouseDown}
        onMouseUp={handleMouseUp}
        onMouseMove={(e) => {
          const pointer = e.target.getStage()?.getPointerPosition();
          if (!pointer) return;
          const pt = toCanvasCoords(pointer);
          onCursorMove(pt);
          if (dragStartRef.current) {
            const s = dragStartRef.current;
            setSelectionBox({
              x: Math.min(s.x, pt.x),
              y: Math.min(s.y, pt.y),
              w: Math.abs(pt.x - s.x),
              h: Math.abs(pt.y - s.y),
            });
          }
        }}
        onMouseLeave={() => {
          onCursorMove(null);
          if (dragStartRef.current) {
            dragStartRef.current = null;
            setSelectionBox(null);
          }
        }}
      >
        <Layer>
          {/* Frames first */}
          {visibleObjects
            .filter((o) => o.type === 'frame')
            .map((obj) => (
              <Group
                key={obj.id}
                id={obj.id}
                data-type="frame"
                x={obj.x}
                y={obj.y}
                draggable={canEdit && tool === 'select'}
                onClick={(e) => handleObjectClick(e, obj)}
                onDblClick={() => handleObjectDblClick(obj)}
                onDragEnd={(e) => {
                  onUpdateObject(obj.id, { x: e.target.x(), y: e.target.y() });
                }}
                onTransformEnd={(e) => {
                  const node = e.target;
                  const sx = node.scaleX();
                  const sy = node.scaleY();
                  node.scaleX(1);
                  node.scaleY(1);
                  onUpdateObject(obj.id, {
                    x: node.x(),
                    y: node.y(),
                    w: Math.max(100, obj.w * sx),
                    h: Math.max(80, obj.h * sy),
                  });
                }}
              >
                <Rect
                  width={obj.w}
                  height={obj.h}
                  fill={obj.style?.fill ?? '#F8FAFC'}
                  stroke={selectedIds.includes(obj.id) ? '#5557D9' : (obj.style?.stroke ?? '#CBD5E1')}
                  strokeWidth={selectedIds.includes(obj.id) ? 2.5 : (obj.style?.strokeWidth ?? 2)}
                  cornerRadius={obj.style?.cornerRadius ?? 12}
                  opacity={obj.style?.opacity ?? 1}
                />
                <Text
                  x={14}
                  y={12}
                  text={obj.title ?? 'Frame'}
                  fontSize={13}
                  fontStyle="bold"
                  fill="#475569"
                  width={Math.max(60, obj.w - 28)}
                />
              </Group>
            ))}

          {/* Connectors */}
          {visibleObjects
            .filter((o) => o.type === 'connector')
            .map((obj) => {
              const fromObj = obj.from?.objectId ? objectMap.get(obj.from.objectId) : undefined;
              const toObj = obj.to?.objectId ? objectMap.get(obj.to.objectId) : undefined;
              const fx = fromObj ? getObjectCenter(fromObj).x : (obj.from?.x ?? obj.x);
              const fy = fromObj ? getObjectCenter(fromObj).y : (obj.from?.y ?? obj.y);
              const tx = toObj ? getObjectCenter(toObj).x : (obj.to?.x ?? obj.x + obj.w);
              const ty = toObj ? getObjectCenter(toObj).y : (obj.to?.y ?? obj.y + obj.h);
              const isSelected = selectedIds.includes(obj.id);
              return (
                <Arrow
                  key={obj.id}
                  id={obj.id}
                  data-type="connector"
                  points={[fx, fy, tx, ty]}
                  stroke={isSelected ? '#5557D9' : (obj.style?.stroke ?? '#64748B')}
                  fill={isSelected ? '#5557D9' : (obj.style?.stroke ?? '#64748B')}
                  strokeWidth={isSelected ? 3 : (obj.style?.strokeWidth ?? 2)}
                  pointerLength={10}
                  pointerWidth={8}
                  hitStrokeWidth={14}
                  onClick={(e) => handleObjectClick(e, obj)}
                />
              );
            })}

          {/* Sticky notes, rects, ellipses, text */}
          {visibleObjects
            .filter((o) => o.type !== 'frame' && o.type !== 'connector')
            .map((obj) => {
              const isSelected = selectedIds.includes(obj.id);
              const commentCount = commentCounts[obj.id] ?? 0;

              return (
                <Group
                  key={obj.id}
                  id={obj.id}
                  data-type={obj.type}
                  x={obj.x}
                  y={obj.y}
                  draggable={canEdit && tool === 'select'}
                  onClick={(e) => handleObjectClick(e, obj)}
                  onDblClick={() => handleObjectDblClick(obj)}
                  onDragEnd={(e) => {
                    onUpdateObject(obj.id, { x: e.target.x(), y: e.target.y() });
                  }}
                  onTransformEnd={(e) => {
                    const node = e.target;
                    const sx = node.scaleX();
                    const sy = node.scaleY();
                    node.scaleX(1);
                    node.scaleY(1);
                    onUpdateObject(obj.id, {
                      x: node.x(),
                      y: node.y(),
                      w: Math.max(40, obj.w * sx),
                      h: Math.max(30, obj.h * sy),
                    });
                  }}
                >
                  {obj.type === 'sticky' && (
                    <>
                      <Rect
                        width={obj.w}
                        height={obj.h}
                        fill={obj.style?.fill ?? '#FEF08A'}
                        stroke={isSelected ? '#5557D9' : 'rgba(15,23,42,0.08)'}
                        strokeWidth={isSelected ? 2.5 : 1}
                        cornerRadius={6}
                        shadowColor="rgba(15,23,42,0.12)"
                        shadowBlur={10}
                        shadowOffsetY={4}
                      />
                      {editingId !== obj.id && (
                        <Text
                          x={14}
                          y={14}
                          width={Math.max(20, obj.w - 28)}
                          height={Math.max(20, obj.h - 28)}
                          text={obj.text ?? ''}
                          fontSize={obj.style?.fontSize ?? 14}
                          fill={obj.style?.textColor ?? '#1E293B'}
                          lineHeight={1.4}
                          wrap="word"
                        />
                      )}
                    </>
                  )}

                  {obj.type === 'rect' && (
                    obj.src ? (
                      <CanvasImageNode
                        src={obj.src}
                        width={obj.w}
                        height={obj.h}
                        isSelected={isSelected}
                      />
                    ) : (
                    <>
                      <Rect
                        width={obj.w}
                        height={obj.h}
                        fill={obj.style?.fill ?? '#EEF2FF'}
                        stroke={isSelected ? '#5557D9' : (obj.style?.stroke ?? '#5557D9')}
                        strokeWidth={isSelected ? 2.5 : (obj.style?.strokeWidth ?? 2)}
                        cornerRadius={obj.style?.cornerRadius ?? 10}
                      />
                      {editingId !== obj.id && obj.text && (
                        <Text
                          x={10}
                          y={10}
                          width={Math.max(20, obj.w - 20)}
                          height={Math.max(20, obj.h - 20)}
                          text={obj.text}
                          fontSize={obj.style?.fontSize ?? 14}
                          fontStyle={obj.style?.fontWeight === 'bold' ? 'bold' : 'normal'}
                          fill={obj.style?.textColor ?? '#1E293B'}
                          align="center"
                          verticalAlign="middle"
                        />
                      )}
                    </>
                    )
                  )}

                  {obj.type === 'ellipse' && (
                    <>
                      <Ellipse
                        x={obj.w / 2}
                        y={obj.h / 2}
                        radiusX={obj.w / 2}
                        radiusY={obj.h / 2}
                        fill={obj.style?.fill ?? '#ECFDF5'}
                        stroke={isSelected ? '#5557D9' : (obj.style?.stroke ?? '#10B981')}
                        strokeWidth={isSelected ? 2.5 : (obj.style?.strokeWidth ?? 2)}
                      />
                      {editingId !== obj.id && obj.text && (
                        <Text
                          x={10}
                          y={10}
                          width={Math.max(20, obj.w - 20)}
                          height={Math.max(20, obj.h - 20)}
                          text={obj.text}
                          fontSize={obj.style?.fontSize ?? 14}
                          fill={obj.style?.textColor ?? '#1E293B'}
                          align="center"
                          verticalAlign="middle"
                        />
                      )}
                    </>
                  )}

                  {obj.type === 'text' && editingId !== obj.id && (
                    <Text
                      width={Math.max(40, obj.w)}
                      text={obj.text ?? ''}
                      fontSize={obj.style?.fontSize ?? 18}
                      fontStyle={obj.style?.fontWeight === 'bold' ? 'bold' : 'normal'}
                      fill={obj.style?.textColor ?? '#20242C'}
                    />
                  )}

                  {commentCount > 0 && (
                    <Group x={obj.w - 10} y={-10}>
                      <Rect width={22} height={22} cornerRadius={11} fill="#5557D9" />
                      <Text
                        width={22}
                        height={22}
                        text={String(commentCount)}
                        fontSize={11}
                        fontStyle="bold"
                        fill="#FFFFFF"
                        align="center"
                        verticalAlign="middle"
                      />
                    </Group>
                  )}
                </Group>
              );
            })}

          <Transformer
            ref={trRef}
            rotateEnabled={false}
            borderStroke="#5557D9"
            anchorStroke="#5557D9"
            anchorFill="#FFFFFF"
            anchorSize={8}
            boundBoxFunc={(oldBox, newBox) => {
              if (newBox.width < 30 || newBox.height < 24) return oldBox;
              return newBox;
            }}
          />

          {/* Drag-to-select marquee box */}
          {selectionBox && (selectionBox.w > 2 || selectionBox.h > 2) && (
            <Rect
              x={selectionBox.x}
              y={selectionBox.y}
              width={selectionBox.w}
              height={selectionBox.h}
              fill="rgba(91, 77, 255, 0.12)"
              stroke="#5B4DFF"
              strokeWidth={1.5 / scale}
              dash={[6 / scale, 4 / scale]}
              listening={false}
            />
          )}
        </Layer>
      </Stage>

      {/* Inline text editor overlay */}
      {editingObject && (
        <textarea
          autoFocus
          value={editingValue}
          onChange={(e) => setEditingValue(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setEditingId(null);
            } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
              commitEdit();
            }
          }}
          style={{
            position: 'absolute',
            left: editingObject.x * scale + stagePos.x,
            top: editingObject.y * scale + stagePos.y,
            width: Math.max(120, editingObject.w * scale),
            height: Math.max(
              editingObject.type === 'frame' ? 32 : 50,
              editingObject.type === 'frame' ? 34 : editingObject.h * scale
            ),
            fontSize: `${Math.max(12, (editingObject.style?.fontSize ?? 14) * scale)}px`,
          }}
          className="z-20 resize-none rounded-md border-2 border-[#5557D9] bg-white/95 p-2 text-[#20242C] shadow-md outline-none"
        />
      )}

      {/* Collaborator live cursors overlay */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {remoteCursors.map((p) => {
          if (!p.cursor) return null;
          const sx = p.cursor.x * scale + stagePos.x;
          const sy = p.cursor.y * scale + stagePos.y;
          return (
            <div
              key={p.userId}
              style={{ transform: `translate(${sx}px, ${sy}px)` }}
              className="absolute left-0 top-0 transition-transform duration-75"
            >
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path
                  d="M2 2L15 8.5L9.2 10.2L7.5 16L2 2Z"
                  fill={p.color}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
              </svg>
              <span
                style={{ backgroundColor: p.color }}
                className="ml-3 -mt-1 inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium text-white shadow"
              >
                {p.name}
              </span>
            </div>
          );
        })}
      </div>

      {/* Connector mode hint */}
      {tool === 'connector' && (
        <div className="pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 rounded-full bg-[#20242C] px-4 py-1.5 text-xs font-medium text-white shadow-lg">
          {connectorSourceId
            ? 'Now click the target object to connect'
            : 'Click the source object to start a connector'}
        </div>
      )}
    </div>
  );
}
