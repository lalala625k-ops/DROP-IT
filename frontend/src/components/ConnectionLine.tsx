import React from 'react';
import { trimLinkEndpoints, type LinkPoint } from '../utils/linkEndpoints';

interface Props {
  child: LinkPoint;
  parent: LinkPoint;
  color: string;
  strokeWidth: number;
  parentId?: string;
  childId?: string;
  freeEnd?: boolean;
  keepMounted?: boolean;
}

export function ConnectionLine({ child, parent, color, strokeWidth, parentId, childId, freeEnd, keepMounted }: Props) {
  const endpoints = trimLinkEndpoints(child, parent, freeEnd);
  if (!endpoints && !keepMounted) return null;
  return <line data-connection-line data-parent-id={parentId} data-child-id={childId}
    visibility={endpoints ? undefined : 'hidden'}
    x1={endpoints?.start.x} y1={endpoints?.start.y} x2={endpoints?.end.x} y2={endpoints?.end.y}
    stroke={color} strokeWidth={strokeWidth} strokeLinecap="butt" />;
}
