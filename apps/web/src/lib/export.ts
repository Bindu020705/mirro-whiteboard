import { jsPDF } from 'jspdf';
import type { BoardObject } from '@mirro/shared';
import type Konva from 'konva';

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportStageAsPNG(stage: Konva.Stage | null, title: string) {
  if (!stage) return;
  const dataUrl = stage.toDataURL({ pixelRatio: 2 });
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `${title.replace(/[^\w-]+/g, '_') || 'mirro-board'}.png`;
  a.click();
}

export function exportStageAsPDF(stage: Konva.Stage | null, title: string) {
  if (!stage) return;
  const dataUrl = stage.toDataURL({ pixelRatio: 2 });
  const width = stage.width();
  const height = stage.height();
  const orientation = width >= height ? 'landscape' : 'portrait';
  const pdf = new jsPDF({ orientation, unit: 'px', format: [width, height] });
  pdf.addImage(dataUrl, 'PNG', 0, 0, width, height);
  pdf.save(`${title.replace(/[^\w-]+/g, '_') || 'mirro-board'}.pdf`);
}

export function exportObjectsAsSVG(objects: BoardObject[], title: string) {
  if (objects.length === 0) {
    const emptySvg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="100%" height="100%" fill="#ffffff"/></svg>`;
    downloadBlob(new Blob([emptySvg], { type: 'image/svg+xml' }), `${title || 'mirro-board'}.svg`);
    return;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const obj of objects) {
    minX = Math.min(minX, obj.x, obj.from?.x ?? obj.x, obj.to?.x ?? obj.x);
    minY = Math.min(minY, obj.y, obj.from?.y ?? obj.y, obj.to?.y ?? obj.y);
    maxX = Math.max(maxX, obj.x + obj.w, obj.from?.x ?? obj.x, obj.to?.x ?? obj.x);
    maxY = Math.max(maxY, obj.y + obj.h, obj.from?.y ?? obj.y, obj.to?.y ?? obj.y);
  }
  const pad = 40;
  const vbX = minX - pad;
  const vbY = minY - pad;
  const vbW = Math.max(200, maxX - minX + pad * 2);
  const vbH = Math.max(200, maxY - minY + pad * 2);

  const elements = objects.map((obj) => {
    const fill = obj.style?.fill ?? (obj.type === 'sticky' ? '#FEF08A' : '#EEF2FF');
    const stroke = obj.style?.stroke ?? '#CBD5E1';
    const sw = obj.style?.strokeWidth ?? 1.5;
    const textColor = obj.style?.textColor ?? '#1E293B';

    if (obj.type === 'connector') {
      const fx = obj.from?.x ?? obj.x;
      const fy = obj.from?.y ?? obj.y;
      const tx = obj.to?.x ?? obj.x + obj.w;
      const ty = obj.to?.y ?? obj.y + obj.h;
      return `<line x1="${fx}" y1="${fy}" x2="${tx}" y2="${ty}" stroke="${escapeXml(stroke)}" stroke-width="${sw}" marker-end="url(#arrow)" />`;
    }
    if (obj.type === 'ellipse') {
      return `<g>
        <ellipse cx="${obj.x + obj.w / 2}" cy="${obj.y + obj.h / 2}" rx="${obj.w / 2}" ry="${obj.h / 2}" fill="${escapeXml(fill)}" stroke="${escapeXml(stroke)}" stroke-width="${sw}" />
        ${obj.text ? `<text x="${obj.x + obj.w / 2}" y="${obj.y + obj.h / 2}" text-anchor="middle" dominant-baseline="middle" fill="${escapeXml(textColor)}" font-size="14">${escapeXml(obj.text)}</text>` : ''}
      </g>`;
    }
    if (obj.type === 'text') {
      return `<text x="${obj.x}" y="${obj.y + 18}" fill="${escapeXml(textColor)}" font-size="${obj.style?.fontSize ?? 18}">${escapeXml(obj.text ?? '')}</text>`;
    }
    if (obj.type === 'frame') {
      return `<g>
        <rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" rx="12" fill="${escapeXml(obj.style?.fill ?? '#F8FAFC')}" stroke="${escapeXml(stroke)}" stroke-width="${sw}" />
        ${obj.title ? `<text x="${obj.x + 14}" y="${obj.y + 24}" fill="#475569" font-size="13" font-weight="600">${escapeXml(obj.title)}</text>` : ''}
      </g>`;
    }
    return `<g>
      <rect x="${obj.x}" y="${obj.y}" width="${obj.w}" height="${obj.h}" rx="${obj.style?.cornerRadius ?? (obj.type === 'sticky' ? 6 : 10)}" fill="${escapeXml(fill)}" stroke="${obj.type === 'sticky' ? 'rgba(0,0,0,0.08)' : escapeXml(stroke)}" stroke-width="${sw}" />
      ${obj.text ? `<text x="${obj.x + 12}" y="${obj.y + 26}" fill="${escapeXml(textColor)}" font-size="${obj.style?.fontSize ?? 14}">${escapeXml(obj.text)}</text>` : ''}
    </g>`;
  });

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" width="${vbW}" height="${vbH}">
  <defs>
    <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
      <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748B" />
    </marker>
  </defs>
  <rect x="${vbX}" y="${vbY}" width="${vbW}" height="${vbH}" fill="#FFFFFF" />
  ${elements.join('\n  ')}
</svg>`;

  downloadBlob(
    new Blob([svg], { type: 'image/svg+xml' }),
    `${title.replace(/[^\w-]+/g, '_') || 'mirro-board'}.svg`
  );
}
