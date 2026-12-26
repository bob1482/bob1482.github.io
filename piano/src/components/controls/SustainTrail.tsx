'use client';

import React, { useEffect, useRef, useState } from 'react';

const TRAIL_SPEED = 195; // px/s (matches SynthesiaCanvas upwardSpeed = FALL_SPEED * 0.75)

interface TrailSegment {
  id: number;
  startTime: number;
  endTime: number | null;
}

interface SustainTrailProps {
  direction: 'left' | 'right';
  active: boolean;
  color: string;
}

export const SustainTrail: React.FC<SustainTrailProps> = ({ direction, active, color }) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const segmentsRef = useRef<TrailSegment[]>([]);
  const nextIdRef = useRef(1);
  const prevActiveRef = useRef(active);
  const rafRef = useRef<number | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    const wasActive = prevActiveRef.current;
    prevActiveRef.current = active;
    const nowSec = performance.now() / 1000;

    if (active && !wasActive) {
      segmentsRef.current.push({
        id: nextIdRef.current++,
        startTime: nowSec,
        endTime: null,
      });
    } else if (!active && wasActive) {
      for (let i = segmentsRef.current.length - 1; i >= 0; i--) {
        if (segmentsRef.current[i].endTime === null) {
          segmentsRef.current[i].endTime = nowSec;
          break;
        }
      }
    } else {
      return;
    }

    if (rafRef.current !== null) return;

    const getMaxDist = () => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (rect && typeof window !== 'undefined') {
        return direction === 'left'
          ? Math.max(0, rect.right)
          : Math.max(0, window.innerWidth - rect.left);
      }
      return typeof window !== 'undefined' ? window.innerWidth * 0.5 : 800;
    };

    const step = () => {
      const now = performance.now() / 1000;
      const maxLifetime = getMaxDist() / TRAIL_SPEED + 0.2;

      segmentsRef.current = segmentsRef.current.filter(
        (seg) => seg.endTime === null || now - seg.endTime < maxLifetime
      );

      setTick((t) => (t + 1) % 1000000);

      if (segmentsRef.current.length > 0) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [active, direction]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const nowSec = typeof performance !== 'undefined' ? performance.now() / 1000 : 0;
  const rect = trackRef.current?.getBoundingClientRect();
  const maxDist =
    rect && typeof window !== 'undefined'
      ? direction === 'left'
        ? Math.max(0, rect.right)
        : Math.max(0, window.innerWidth - rect.left)
      : 800;
  const trackHeight = trackRef.current?.clientHeight || 40;

  return (
    <div
      ref={trackRef}
      className={`absolute top-0 bottom-0 w-[50vw] pointer-events-none ${
        direction === 'left' ? 'right-full mr-1' : 'left-full ml-1'
      }`}
    >
      {segmentsRef.current.map((seg) => {
        const startAgo = Math.max(0, nowSec - seg.startTime);
        const endAgo = seg.endTime !== null ? Math.max(0, nowSec - seg.endTime) : 0;
        const rawWidth = (startAgo - endAgo) * TRAIL_SPEED;
        const unclampedWidth = seg.endTime !== null ? Math.max(10, rawWidth) : Math.max(2, rawWidth);
        const rawStart = endAgo * TRAIL_SPEED;
        const clampedStart = Math.max(0, rawStart);
        const clampedEnd = Math.min(maxDist, rawStart + unclampedWidth);
        const visibleWidth = clampedEnd - clampedStart;
        if (visibleWidth <= 0) return null;

        const drawWidth = Math.max(2, visibleWidth);
        const radius = Math.min(trackHeight * 0.32, drawWidth / 2);

        return (
          <div
            key={seg.id}
            className="absolute top-0 bottom-0"
            style={{
              ...(direction === 'left' ? { right: `${clampedStart}px` } : { left: `${clampedStart}px` }),
              width: `${drawWidth}px`,
              borderRadius: `${radius}px`,
              backgroundColor: color,
            }}
          />
        );
      })}
    </div>
  );
};
