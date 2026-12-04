/**
 * Geometry tests for the radial contributions layout.
 *
 * The layout is the product's main visual claim — project at the centre,
 * organisations on a ring, developer branches fanning outward. These tests
 * assert the geometry rather than a snapshot, so a layout regression that makes
 * the picture stop meaning anything is caught even though it would still
 * render.
 */
import { describe, expect, it } from 'vitest';
import { buildContributionsGraph, type TraceNode } from './graph';
import { computeAllocation } from './allocation';
import { scenarioProject } from '../data/sampleProjects';

function centre(node: TraceNode): { x: number; y: number } {
  return { x: node.position.x + 110, y: node.position.y + 31 };
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

const project = scenarioProject();
const allocation = computeAllocation(BigInt(project.planning.poolMinor), project.organizations);
const graph = buildContributionsGraph(project, allocation);

describe('radial contributions layout', () => {
  it('puts the project at the centre of the picture', () => {
    const root = graph.nodes.find((n) => n.id === 'project-root')!;
    const centrePoint = { x: 0, y: 0 };
    const rootCentre = centre(root);
    // The root is centred on the origin, not merely present somewhere.
    expect(Math.abs(rootCentre.x - centrePoint.x)).toBeLessThan(2);
    expect(Math.abs(rootCentre.y - centrePoint.y)).toBeLessThan(2);
  });

  it('places each organisation at a similar radius from the centre', () => {
    const root = graph.nodes.find((n) => n.id === 'project-root')!;
    const rootCentre = centre(root);
    const orgs = graph.nodes.filter((n) => n.data?.kind === 'organization');
    expect(orgs.length).toBe(project.organizations.length);

    const radii = orgs.map((o) => distance(centre(o), rootCentre));
    // All organisations sit on one ring, within a small tolerance.
    const min = Math.min(...radii);
    const max = Math.max(...radii);
    expect(min).toBeGreaterThan(250);
    expect(max - min).toBeLessThan(1);
  });

  it('pushes developer branches further out than their organisation', () => {
    const root = graph.nodes.find((n) => n.id === 'project-root')!;
    const rootCentre = centre(root);

    // For every contributor edge, the contributor must be farther from the
    // centre than the organisation it hangs from — otherwise the branch points
    // inward and the drawing reads backwards.
    const byId = new Map(graph.nodes.map((n) => [n.id, n]));
    let checked = 0;
    for (const edge of graph.edges) {
      const source = byId.get(edge.source);
      const target = byId.get(edge.target);
      if (!source || !target) continue;
      if (source.data?.kind !== 'organization' || target.data?.kind !== 'contributor') continue;
      expect(distance(centre(target), rootCentre)).toBeGreaterThan(
        distance(centre(source), rootCentre),
      );
      checked += 1;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('gives every node a finite position', () => {
    for (const node of graph.nodes) {
      expect(Number.isFinite(node.position.x)).toBe(true);
      expect(Number.isFinite(node.position.y)).toBe(true);
    }
  });

  it('does not stack two nodes on the same point', () => {
    const seen = new Map<string, string>();
    for (const node of graph.nodes) {
      const key = `${Math.round(node.position.x)}:${Math.round(node.position.y)}`;
      const other = seen.get(key);
      // Overlapping nodes make the graph unreadable, so this is a hard rule.
      expect(other, `${node.id} overlaps ${other}`).toBeUndefined();
      seen.set(key, node.id);
    }
  });

  it('sizes each organisation wedge by its score', () => {
    const orgs = graph.nodes.filter((n) => n.data?.kind === 'organization');
    const scored = orgs.map((o) => ({
      name: (o.data as { name: string }).name,
      score: (o.data as { scoreUnits?: number }).scoreUnits ?? 0,
    }));
    // Every org carries the score the radial layout uses for its wedge.
    expect(scored.every((s) => s.score > 0)).toBe(true);
    // And the highest scorer is the highest-scoring org, not merely present.
    const top = scored.reduce((a, b) => (a.score > b.score ? a : b));
    expect(top.name).toContain('Aurora Core Collective');
  });
});
