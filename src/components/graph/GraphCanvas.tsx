/**
 * The interactive Trace Map canvas.
 *
 * Keyboard: nodes and edges are focusable React Flow elements; Enter opens the
 * inspector (React Flow exposes selection via click and keyboard natively, and
 * we mirror selection into the side panel).
 *
 * An empty state is rendered instead of an empty canvas so the user always
 * knows what to do next.
 */
import { useCallback, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type NodeMouseHandler,
  type EdgeMouseHandler,
  type Node,
} from '@xyflow/react';
import { Network } from 'lucide-react';
import type { TraceEdge, TraceNode } from '../../lib/graph';
import { TraceNodeView } from './TraceNode';
import { TraceEdgeView } from './TraceEdge';

const nodeTypes = { trace: TraceNodeView };
const edgeTypes = { trace: TraceEdgeView };

export interface GraphCanvasProps {
  nodes: TraceNode[];
  edges: TraceEdge[];
  /** Rendered inside the canvas card, bottom-left, where it cannot overlap. */
  legend?: React.ReactNode;
  selectedNodeId?: string;
  selectedEdgeId?: string;
  onSelectNode: (node: TraceNode) => void;
  onSelectEdge: (edge: TraceEdge) => void;
  onClearSelection: () => void;
  emptyTitle?: string;
  emptyBody?: string;
  emptyAction?: React.ReactNode;
  ariaLabel: string;
}

function minimapColor(node: Node): string {
  const kind = (node.data as Record<string, unknown> | undefined)?.kind;
  switch (kind) {
    case 'wallet':
      return '#b48a3f';
    case 'project':
      return '#16202e';
    case 'organization':
      return '#3a4b5c';
    case 'contributor':
      return '#aebbc8';
    default:
      return '#8798a8';
  }
}

function CanvasInner(props: GraphCanvasProps) {
  const {
    nodes,
    edges,
    legend,
    selectedNodeId,
    selectedEdgeId,
    onSelectNode,
    onSelectEdge,
    onClearSelection,
    emptyTitle,
    emptyBody,
    emptyAction,
    ariaLabel,
  } = props;
  const { fitView } = useReactFlow();

  // Reflect external selection into React Flow's own selected state so the
  // built-in focus ring follows the inspector.
  const decoratedNodes = useMemo(
    () => nodes.map((node) => ({ ...node, selected: node.id === selectedNodeId })),
    [nodes, selectedNodeId],
  );
  const decoratedEdges = useMemo(
    () => edges.map((edge) => ({ ...edge, selected: edge.id === selectedEdgeId })),
    [edges, selectedEdgeId],
  );

  const handleNodeClick = useCallback<NodeMouseHandler<TraceNode>>(
    (_event, node) => {
      onSelectNode(node);
    },
    [onSelectNode],
  );

  const handleEdgeClick = useCallback<EdgeMouseHandler<TraceEdge>>(
    (_event, edge) => {
      onSelectEdge(edge);
    },
    [onSelectEdge],
  );

  const isEmpty = nodes.length === 0;

  return (
    <div className="graph-card">
      {isEmpty ? (
        <div className="graph-empty">
          <Network size={26} className="graph-empty-icon" aria-hidden="true" />
          <div className="graph-empty-title">{emptyTitle ?? 'Nothing to trace yet'}</div>
          <p className="graph-empty-body">{emptyBody ?? 'Add funding, organisations and contributors to build the map.'}</p>
          {emptyAction}
        </div>
      ) : (
        <>
          <ReactFlow<TraceNode, TraceEdge>
            className="graph-canvas"
            nodes={decoratedNodes}
            edges={decoratedEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodeClick={handleNodeClick}
            onEdgeClick={handleEdgeClick}
            onPaneClick={onClearSelection}
            nodesDraggable
            nodesConnectable={false}
            elementsSelectable
            fitView
            fitViewOptions={{ padding: 0.16, maxZoom: 1.1 }}
            minZoom={0.14}
            maxZoom={1.8}
            proOptions={{ hideAttribution: false }}
            aria-label={ariaLabel}
            onInit={() => {
              // Second fit after Dagre layout settles on narrow screens.
              window.setTimeout(() => fitView({ padding: 0.16, maxZoom: 1.1 }), 60);
            }}
          >
            <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#dfe4e9" />
            <Controls showInteractive={false} position="top-right" />
            <MiniMap
              pannable
              zoomable
              position="bottom-right"
              nodeColor={minimapColor}
              nodeStrokeWidth={0}
              maskColor="rgba(251, 251, 249, 0.72)"
              style={{ width: 118, height: 78 }}
              ariaLabel="Trace map overview"
            />
          </ReactFlow>
          <div className="graph-hint">Drag to pan · scroll to zoom · click a node or edge to inspect</div>
          {legend}
        </>
      )}
    </div>
  );
}

export function GraphCanvas(props: GraphCanvasProps) {
  return (
    <ReactFlowProvider>
      <CanvasInner {...props} />
    </ReactFlowProvider>
  );
}
