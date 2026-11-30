import React from 'react';
import { resolveBranchColors } from '../utils/branchColors';
import { Card, Group } from '../types';
import { linkEndpoints, trimLinkEndpoints } from '../utils/linkEndpoints';
import type { OriginGeometries } from '../utils/originGeometry';
import { ConnectionLine } from './ConnectionLine';
import { buildParentLinkTopology, projectParentLinks } from '../utils/parentLinkProjection';

export interface DragPreviewState {
  cardDx: number;
  cardDy: number;
  groupDx: number;
  groupDy: number;
  nodeOffsets: Map<string, { dx: number; dy: number }>;
}

export interface InteractiveWire {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  sourceCardId: string;
  isSnapping?: boolean;
}

interface ParentLinkLinesProps {
  groups: Group[];
  branchColors?: ReadonlyMap<string, string>;
  origins: OriginGeometries;
  cards: Card[];
  selectedGroupIds: Set<string>;
  selectedCardIds: Set<string>;
  dragOverGroupId: string | null;
  interactiveWire?: InteractiveWire | null;
  waveNodes?: ReadonlyMap<string, HTMLElement>;
  visibleCardIdSet?: Set<string>;
  dragPreviewRef?: React.MutableRefObject<DragPreviewState>;
  dragPreviewActive?: boolean;
}

type RenderLink = { parentId: string; childId: string; gx: number; gy: number; cx: number; cy: number; isHighlighted: boolean };

function renderLink(link: RenderLink, colors: ReadonlyMap<string, string>, keepMounted = false) {
  return <ConnectionLine key={`${link.parentId}-${link.childId}`}
    child={{ x: link.cx, y: link.cy }} parent={{ x: link.gx, y: link.gy }}
    color={colors.get(link.parentId) || '#1d1d1d'} strokeWidth={link.isHighlighted ? 4 : 2}
    parentId={link.parentId} childId={link.childId} keepMounted={keepMounted} />;
}

function WaveLines({ links, nodes, colors }: {
  links: RenderLink[];
  nodes: ReadonlyMap<string, HTMLElement>;
  colors: ReadonlyMap<string, string>;
}) {
  const groupRef = React.useRef<SVGGElement>(null);

  React.useLayoutEffect(() => {
    const elements = new Map(Array.from(groupRef.current!.querySelectorAll<SVGLineElement>('[data-connection-line]'),
      (element) => [element.dataset.childId, element]));
    const targets = links.flatMap((link) => {
      const element = elements.get(link.childId);
      return element ? [{ link, element, parentY: NaN, childY: NaN }] : [];
    });
    if (!targets.length) return;
    const ids = new Set(links.flatMap(({ parentId, childId }) => [parentId, childId]));
    const animated = [...nodes].filter(([id]) => ids.has(id));
    const offsets = new Map<string, number>();
    let frame: number;
    const tick = () => {
      // Sample the same animation that paints the card. Read all positions
      // first, then update only attached SVG segments that changed.
      for (const [id, node] of animated) {
        offsets.set(id, node.isConnected ? parseFloat(getComputedStyle(node).translate.split(' ')[1]) || 0 : 0);
      }
      for (const target of targets) {
        const { link, element } = target;
        const parentY = link.gy + (offsets.get(link.parentId) ?? 0);
        const childY = link.cy + (offsets.get(link.childId) ?? 0);
        if (target.parentY === parentY && target.childY === childY) continue;
        target.parentY = parentY;
        target.childY = childY;
        const points = trimLinkEndpoints({ x: link.cx, y: childY }, { x: link.gx, y: parentY });
        element.style.visibility = points ? 'visible' : 'hidden';
        if (!points) continue;
        element.x1.baseVal.value = points.start.x;
        element.y1.baseVal.value = points.start.y;
        element.x2.baseVal.value = points.end.x;
        element.y2.baseVal.value = points.end.y;
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [links, nodes]);

  return <g ref={groupRef}>{links.map((link) => renderLink(link, colors, true))}</g>;
}

export const ParentLinkLines = React.memo(function ParentLinkLines({
  groups,
  branchColors,
  origins,
  cards,
  selectedGroupIds,
  selectedCardIds,
  dragOverGroupId,
  interactiveWire,
  waveNodes,
  visibleCardIdSet,
  dragPreviewRef,
  dragPreviewActive = false,
}: ParentLinkLinesProps) {
  const fallbackColors = React.useMemo(() => branchColors || resolveBranchColors(cards, groups), [branchColors, cards, groups]);
  // Dragging uses direct DOM transforms for cards/groups to keep image-heavy
  // canvases responsive. Keep the lightweight link layer in sync through its
  // own frame loop instead of forcing the whole canvas through React renders.
  const [previewTick, setPreviewTick] = React.useState(0);
  const previewOffsets = dragPreviewActive && dragPreviewRef?.current.nodeOffsets.size
    ? dragPreviewRef.current.nodeOffsets : null;
  React.useEffect(() => {
    if (!dragPreviewActive || !dragPreviewRef) return;
    let frame: number | null = null;
    let lastOffsets = previewOffsets;
    const tick = () => {
      const offsets = dragPreviewRef.current.nodeOffsets;
      const nextOffsets = offsets.size ? offsets : null;
      if (nextOffsets !== lastOffsets) {
        lastOffsets = nextOffsets;
        setPreviewTick((value) => value + 1);
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => { if (frame !== null) window.cancelAnimationFrame(frame); };
  }, [dragPreviewActive, dragPreviewRef]);

  const topology = React.useMemo(() => buildParentLinkTopology(cards, groups), [cards, groups]);
  const { cards: renderCards, groups: renderGroups, origins: renderOrigins, lookup } = React.useMemo(() =>
    projectParentLinks(topology, origins, previewOffsets), [topology, origins, previewOffsets, previewTick]);
  const { parentById, links: baseLinks } = topology;

  const selectedBranches = React.useMemo(() => {
    const selected = new Set<string>();
    for (const link of baseLinks) {
      const seen = new Set<string>();
      let current: string | null = link.childId;
      while (current && !seen.has(current)) {
        if (selectedCardIds.has(current) || selectedGroupIds.has(current)) { selected.add(link.childId); break; }
        seen.add(current);
        current = parentById.get(current) || null;
      }
    }
    return selected;
  }, [baseLinks, parentById, selectedCardIds, selectedGroupIds]);

  const links = React.useMemo(() => baseLinks.filter((link) => link.bundleMemberCount !== undefined || !visibleCardIdSet ||
    visibleCardIdSet.has(link.childId) || selectedCardIds.has(link.childId) ||
    selectedCardIds.has(link.parentId) || selectedGroupIds.has(link.parentId)).map((link) => {
      const endpoints = linkEndpoints(link.parentId, link.childId, renderCards, renderGroups, renderOrigins, lookup);
      if (!endpoints) return null;
      return {
        ...link,
        gx: endpoints.start.x,
        gy: endpoints.start.y,
        cx: endpoints.end.x,
        cy: endpoints.end.y,
        isHighlighted: selectedBranches.has(link.childId) || dragOverGroupId === link.parentId || dragOverGroupId === link.childId,
      };
    }).filter((link): link is NonNullable<typeof link> => link !== null),
  [baseLinks, visibleCardIdSet, selectedCardIds, selectedGroupIds, renderCards, renderGroups, renderOrigins,
    lookup, selectedBranches, dragOverGroupId]);

  const waveLinks = React.useMemo(() => waveNodes
    ? links.filter(({ parentId, childId }) => waveNodes.has(parentId) || waveNodes.has(childId))
    : [], [links, waveNodes]);
  const wavingChildren = React.useMemo(() => new Set(waveLinks.map(({ childId }) => childId)), [waveLinks]);

  if (links.length === 0 && !interactiveWire) return null;

  return (
    <svg className="absolute inset-0 pointer-events-none overflow-visible w-full h-full z-0">
      {links.map((link) => !wavingChildren.has(link.childId) && renderLink(link, fallbackColors))}
      {waveNodes && waveLinks.length > 0 && <WaveLines links={waveLinks} nodes={waveNodes} colors={fallbackColors} />}

      {interactiveWire && (
        <ConnectionLine child={{ x: interactiveWire.startX, y: interactiveWire.startY }}
          parent={{ x: interactiveWire.targetX, y: interactiveWire.targetY }}
          color={fallbackColors.get(interactiveWire.sourceCardId) || '#1d1d1d'}
          strokeWidth={interactiveWire.isSnapping ? 4 : 2} freeEnd={!interactiveWire.isSnapping} />
      )}
    </svg>
  );
});
