/**
 * Custom edge renderer.
 *
 * The edge carries a small text badge with its provenance ("On-chain",
 * "Source", "Inferred") plus a dashed/dotted pattern for non-executed
 * relationships. That satisfies the requirement that provenance be inspectable
 * and not conveyed by colour alone — and hovering or clicking the edge opens the
 * full inspector with evidence, transaction and calculation details.
 */
import { memo } from 'react';
import { EdgeLabelRenderer, getBezierPath, type EdgeProps } from '@xyflow/react';
import clsx from 'clsx';
import type { TraceEdgeData } from '../../lib/graph';
import { provenanceShort } from '../../lib/provenance';

export const TraceEdgeView = memo(function TraceEdgeView({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
  style,
  selected,
}: EdgeProps) {
  const d = data as TraceEdgeData | undefined;
  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: 0.28,
  });

  const provenance = d?.provenance ?? 'inferred';
  const showBadge = Boolean(d?.label) && d?.kind !== 'contribution';

  return (
    <>
      <path
        id={id}
        className="react-flow__edge-path"
        d={edgePath}
        markerEnd={markerEnd as string | undefined}
        style={{
          ...style,
          ...(selected ? { strokeWidth: 3, stroke: 'var(--ink-900)' } : {}),
        }}
      />
      {/* Wide invisible hit area so thin edges are still clickable. */}
      <path d={edgePath} fill="none" strokeWidth={16} stroke="transparent" className="react-flow__edge-interaction" />
      {showBadge ? (
        <EdgeLabelRenderer>
          <div
            className={clsx('edge-label', selected && 'edge-label--selected')}
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: 'all',
            }}
            data-provenance={provenance}
          >
            <span className="edge-label-kind">{d?.label}</span>
            <span className={clsx('edge-label-prov', `edge-prov--${provenance}`)}>
              {provenanceShort(provenance)}
            </span>
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
});
