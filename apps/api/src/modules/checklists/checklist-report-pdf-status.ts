import type PDFDocument from 'pdfkit';

export type CriterionStatus = 'full' | 'partial' | 'zero' | 'skipped' | 'unanswered';

export function criterionStatus(criterion: { state: string; score: number | null; maxScore: number | null }): CriterionStatus {
  if (criterion.state === 'skipped') return 'skipped';
  if (criterion.state !== 'answered') return 'unanswered';
  const score = criterion.score ?? 0;
  if (score <= 0) return 'zero';
  return criterion.maxScore !== null && score >= criterion.maxScore ? 'full' : 'partial';
}

/** Vector status icons: ✓ full, triangle partial, ✕ zero, dash skipped, dot unanswered. */
export function statusIcon(target: InstanceType<typeof PDFDocument>, at: { x: number; y: number }, status: CriterionStatus, color: string, size = 5) {
  const { x: cx, y: cy } = at;
  const doc = target.save().strokeColor(color).fillColor(color).lineWidth(1.6).lineCap('round').lineJoin('round');
  if (status === 'full') {
    doc.moveTo(cx - size, cy).lineTo(cx - size / 3, cy + size * 0.8).lineTo(cx + size, cy - size * 0.8).stroke();
  } else if (status === 'partial') {
    doc.lineWidth(1.4).moveTo(cx, cy - size).lineTo(cx + size, cy + size * 0.8).lineTo(cx - size, cy + size * 0.8).closePath().stroke();
    doc.lineWidth(1.4).moveTo(cx, cy - size * 0.3).lineTo(cx, cy + size * 0.2).stroke();
    doc.circle(cx, cy + size * 0.55, 0.5).fill(color);
  } else if (status === 'zero') {
    doc.moveTo(cx - size * 0.8, cy - size * 0.8).lineTo(cx + size * 0.8, cy + size * 0.8).stroke();
    doc.moveTo(cx + size * 0.8, cy - size * 0.8).lineTo(cx - size * 0.8, cy + size * 0.8).stroke();
  } else if (status === 'skipped') {
    doc.moveTo(cx - size * 0.8, cy).lineTo(cx + size * 0.8, cy).stroke();
  } else {
    doc.circle(cx, cy, 1.8).fill(color);
  }
  doc.restore();
}
