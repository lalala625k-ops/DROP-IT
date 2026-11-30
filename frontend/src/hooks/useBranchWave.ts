import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Card, Group } from '../types';
import { getParentLinkage } from '../utils/groupRelations';

const MAX_WAVE_DELAY_MS = 540;
const WAVE_STEP_MS = 90;
const MAX_WAVE_NODES = 128;

export function useBranchWave(surfaceRef: RefObject<HTMLElement>, cardsRef: RefObject<Card[]>,
  groupsRef: RefObject<Group[]>, selectedCardIds: ReadonlySet<string>) {
  const [wave, setWave] = useState<{ rootId: string; nodes: ReadonlyMap<string, HTMLElement> } | null>(null);
  const active = useRef(new Set<Animation>());
  const cancelAnimations = useCallback(() => {
    active.current.forEach((animation) => animation.cancel());
    active.current.clear();
  }, []);

  const stopBranchWave = useCallback(() => {
    cancelAnimations();
    setWave(null);
  }, [cancelAnimations]);

  useEffect(() => cancelAnimations, [cancelAnimations]);
  useLayoutEffect(() => {
    if (wave && !selectedCardIds.has(wave.rootId)) stopBranchWave();
  }, [wave, selectedCardIds, stopBranchWave]);

  const playBranchWave = useCallback((rootId: string) => {
    stopBranchWave();
    const surface = surfaceRef.current;
    if (!surface || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const { depthById } = getParentLinkage(cardsRef.current || [], rootId, groupsRef.current || []);
    if (depthById.size < 2) return;

    const nodes = new Map<string, HTMLElement>();
    // Only the mounted card and bundle roots are direct children of the surface.
    for (const node of surface.children) {
      if (nodes.size >= MAX_WAVE_NODES) break;
      if (!(node instanceof HTMLElement)) continue;
      const id = node.dataset.cardId || node.dataset.bundleId || '';
      const depth = depthById.get(id);
      if (!depth) continue;

      // Individual translate keeps the stored position and drag transform intact.
      const animation = node.animate([
        { translate: 'none', easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        { translate: '0 -16px', offset: 0.36, easing: 'cubic-bezier(0.45, 0, 0.65, 1)' },
        { translate: '0 2px', offset: 0.78, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
        { translate: 'none' },
      ], { delay: Math.min((depth - 1) * WAVE_STEP_MS, MAX_WAVE_DELAY_MS), duration: 360 });
      nodes.set(id, node);
      active.current.add(animation);
      animation.onfinish = () => {
        if (active.current.delete(animation) && !active.current.size) setWave(null);
      };
      animation.oncancel = animation.onfinish;
    }
    if (nodes.size) setWave({ rootId, nodes });
  }, [surfaceRef, cardsRef, groupsRef, stopBranchWave]);

  return { playBranchWave, stopBranchWave, waveNodes: wave?.nodes };
}
