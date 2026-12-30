'use client';

import React, { memo, useCallback, useRef, useEffect } from 'react';
import {
  PIANO_KEYS,
  PIANO_KEYS_BY_MIDI,
  getJankoRangeBounds,
  getKeyLayoutPercent,
  isBlackMidi,
  isLightColor,
  getMidiNoteName,
  getJankoKeyboardLabel,
  type JankoRange,
} from '@/lib/pianoGeometry';
import { midiManager } from '@/lib/midiEngine';
import type { NoteSide } from '@/lib/audioEngine';

interface PianoKeyboardProps {
  trimOuterOctaves?: boolean;
  mobileMode?: boolean;
  fadeJankoMode?: boolean;
  showKeyLabels?: boolean;
  leftNoteColor?: string;
  rightNoteColor?: string;
  jankoTranspose?: number;
  midiInputTranspose?: number;
  onNoteOn: (midi: number, velocity?: number, inputId?: string, side?: 'left' | 'right') => void;
  onNoteOff: (midi: number, inputId?: string, side?: 'left' | 'right') => void;
}

export const PianoKeyboard: React.FC<PianoKeyboardProps> = memo(({
  trimOuterOctaves = true,
  mobileMode = false,
  fadeJankoMode = false,
  showKeyLabels = true,
  leftNoteColor = '#ffffff',
  rightNoteColor = '#ffffff',
  jankoTranspose = 0,
  midiInputTranspose = 0,
  onNoteOn,
  onNoteOff,
}) => {
  const keyElementsRef = useRef<Map<string, Set<HTMLDivElement>>>(new Map());
  const activeInputsPerMidiRef = useRef<Map<string, Set<string>>>(new Map());
  const activePointersRef = useRef<Map<number, { midi: number; side: 'left' | 'right' } | null>>(new Map());
  const isMouseDownRef = useRef(false);
  const fadeJankoModeRef = useRef(fadeJankoMode);
  fadeJankoModeRef.current = fadeJankoMode;
  const leftColorRef = useRef(leftNoteColor);
  leftColorRef.current = leftNoteColor;
  const rightColorRef = useRef(rightNoteColor);
  rightColorRef.current = rightNoteColor;
  const jankoTransposeRef = useRef(jankoTranspose);
  jankoTransposeRef.current = jankoTranspose;

  const applyInactiveStyle = useCallback((el: HTMLDivElement, isBlack: boolean, boardColor: string) => {
    el.style.backgroundColor = isBlack ? '' : boardColor;
    el.style.borderColor = boardColor;
  }, []);

  const resetAllKeys = useCallback(() => {
    activeInputsPerMidiRef.current.clear();
    keyElementsRef.current.forEach((elements, key) => {
      const [layerSide, midiStr] = key.split(':');
      const midi = parseInt(midiStr, 10);
      if (!PIANO_KEYS_BY_MIDI[midi]) return;
      const isBlack = isBlackMidi(midi + jankoTransposeRef.current);
      const layerColor = layerSide === 'right' ? rightColorRef.current : leftColorRef.current;
      elements.forEach((el) => {
        el.style.transition = '';
        el.style.opacity = fadeJankoModeRef.current ? '0' : '';
        applyInactiveStyle(el, isBlack, layerColor);
        el.removeAttribute('data-active');
      });
    });
  }, [applyInactiveStyle]);

  useEffect(() => {
    keyElementsRef.current.forEach((elements, key) => {
      if (activeInputsPerMidiRef.current.has(key)) return;
      const [layerSide, midiStr] = key.split(':');
      const midi = parseInt(midiStr, 10);
      const hasKey = Boolean(PIANO_KEYS_BY_MIDI[midi]);
      const isBlack = isBlackMidi(midi + jankoTranspose);
      const layerColor = layerSide === 'right' ? rightNoteColor : leftNoteColor;
      elements.forEach((el) => {
        el.style.transition = '';
        el.style.opacity = fadeJankoMode ? '0' : '';
        if (!fadeJankoMode && hasKey) {
          applyInactiveStyle(el, isBlack, layerColor);
        }
      });
    });
  }, [fadeJankoMode, leftNoteColor, rightNoteColor, jankoTranspose, applyInactiveStyle]);

  useEffect(() => {
    resetAllKeys();
  }, [jankoTranspose, mobileMode, resetAllKeys]);

  useEffect(() => {
    const handleNoteOn = (
      midi: number,
      _velocity: number,
      isLiveInput: boolean,
      inputId?: string,
      side?: NoteSide
    ) => {
      const boardMidi = midi - jankoTransposeRef.current;
      const resolvedSide: 'left' | 'right' = side === 'left' || side === 'right' ? side : (midi >= 60 ? 'right' : 'left');
      const elementKey = `${resolvedSide}:${boardMidi}`;
      const elements = keyElementsRef.current.get(elementKey);
      if (!elements || elements.size === 0) return;

      const keyId = inputId || (isLiveInput ? `live-${Date.now()}-${Math.random()}` : `song-${Date.now()}-${Math.random()}`);
      let inputs = activeInputsPerMidiRef.current.get(elementKey);
      if (!inputs) {
        inputs = new Set();
        activeInputsPerMidiRef.current.set(elementKey, inputs);
      }
      inputs.add(keyId);

      const isBlack = isBlackMidi(midi);
      const color = resolvedSide === 'right' ? rightColorRef.current : leftColorRef.current;

      elements.forEach((el) => {
        if (fadeJankoModeRef.current) {
          el.style.transition = 'none';
          el.style.borderColor = color;
          if (!isBlack) {
            el.style.backgroundColor = color;
          } else {
            el.style.backgroundColor = '';
          }
          el.style.opacity = '1';
        } else {
          el.style.transition = '';
          el.style.opacity = '0';
        }
        el.setAttribute('data-active', 'true');
      });
    };

    const handleNoteOff = (midi: number, isLiveInput: boolean, inputId?: string) => {
      const boardMidi = midi - jankoTransposeRef.current;
      if (!PIANO_KEYS_BY_MIDI[boardMidi]) return;

      for (const layerSide of ['left', 'right'] as const) {
        const elementKey = `${layerSide}:${boardMidi}`;
        const elements = keyElementsRef.current.get(elementKey);
        if (!elements || elements.size === 0) continue;

        const inputs = activeInputsPerMidiRef.current.get(elementKey);
        if (!inputs) continue;

        if (inputId) {
          if (!inputs.delete(inputId)) continue;
        } else {
          const target = Array.from(inputs).find((k) => (isLiveInput ? !k.startsWith('song') : k.startsWith('song')))
            ?? inputs.values().next().value;
          if (target === undefined) continue;
          inputs.delete(target);
        }

        if (inputs.size === 0) {
          activeInputsPerMidiRef.current.delete(elementKey);
        }

        if (!activeInputsPerMidiRef.current.has(elementKey)) {
          const isBlack = isBlackMidi(midi);
          const layerColor = layerSide === 'right' ? rightColorRef.current : leftColorRef.current;
          elements.forEach((el) => {
            if (fadeJankoModeRef.current) {
              void el.offsetWidth;
              el.style.transition = 'opacity 900ms ease-out';
              el.style.opacity = '0';
            } else {
              el.style.transition = '';
              el.style.opacity = '';
              applyInactiveStyle(el, isBlack, layerColor);
            }
            el.removeAttribute('data-active');
          });
        }

        if (!inputId) break;
      }
    };

    const unsubOn = midiManager.onNoteOn(handleNoteOn);
    const unsubOff = midiManager.onNoteOff(handleNoteOff);
    return () => {
      unsubOn();
      unsubOff();
    };
  }, []);

  const getKeyFromPoint = useCallback((clientX: number, clientY: number): { midi: number; side: 'left' | 'right' } | null => {
    const el = document.elementFromPoint(clientX, clientY);
    const keyEl = el?.closest('[data-midi][data-side]');
    const midiAttr = keyEl?.getAttribute('data-midi');
    const sideAttr = keyEl?.getAttribute('data-side');
    if (!midiAttr || (sideAttr !== 'left' && sideAttr !== 'right')) return null;
    const midi = parseInt(midiAttr, 10);
    return Number.isNaN(midi) ? null : { midi, side: sideAttr };
  }, []);

  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (e.pointerType === 'mouse') isMouseDownRef.current = true;

    const hit = getKeyFromPoint(e.clientX, e.clientY);
    const soundingMidi = hit !== null ? hit.midi + jankoTransposeRef.current : -1;
    if (hit !== null && soundingMidi >= 0 && soundingMidi <= 127) {
      activePointersRef.current.set(e.pointerId, { midi: soundingMidi, side: hit.side });
      onNoteOn(soundingMidi, 0.85, `pointer:${e.pointerId}`, hit.side);
    } else {
      activePointersRef.current.set(e.pointerId, null);
    }
  }, [getKeyFromPoint, onNoteOn]);

  useEffect(() => {
    const handleGlobalPointerMove = (e: PointerEvent) => {
      if (!activePointersRef.current.has(e.pointerId)) {
        if (!(e.pointerType === 'mouse' && (e.buttons & 1) === 1 && isMouseDownRef.current)) return;
      }

      const prev = activePointersRef.current.get(e.pointerId) ?? null;
      const hit = getKeyFromPoint(e.clientX, e.clientY);
      const nextRawMidi = hit !== null ? hit.midi + jankoTransposeRef.current : -1;
      const next =
        hit !== null && nextRawMidi >= 0 && nextRawMidi <= 127
          ? { midi: nextRawMidi, side: hit.side }
          : null;

      if (prev?.midi !== next?.midi || prev?.side !== next?.side) {
        const inputId = `pointer:${e.pointerId}`;
        if (prev) onNoteOff(prev.midi, inputId, prev.side);
        if (next) {
          activePointersRef.current.set(e.pointerId, next);
          onNoteOn(next.midi, 0.85, inputId, next.side);
        } else {
          activePointersRef.current.set(e.pointerId, null);
        }
      }
    };

    const handleGlobalPointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') isMouseDownRef.current = false;
      const prev = activePointersRef.current.get(e.pointerId);
      if (prev !== undefined) {
        if (prev) onNoteOff(prev.midi, `pointer:${e.pointerId}`, prev.side);
        activePointersRef.current.delete(e.pointerId);
      }
    };

    const handleWindowBlur = () => {
      isMouseDownRef.current = false;
      activePointersRef.current.forEach((entry, pointerId) => {
        if (entry) onNoteOff(entry.midi, `pointer:${pointerId}`, entry.side);
      });
      activePointersRef.current.clear();
      resetAllKeys();
    };

    const handleVisibility = () => {
      if (document.hidden) handleWindowBlur();
    };

    window.addEventListener('pointermove', handleGlobalPointerMove);
    window.addEventListener('pointerup', handleGlobalPointerUp);
    window.addEventListener('pointercancel', handleGlobalPointerUp);
    window.addEventListener('blur', handleWindowBlur);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('pointermove', handleGlobalPointerMove);
      window.removeEventListener('pointerup', handleGlobalPointerUp);
      window.removeEventListener('pointercancel', handleGlobalPointerUp);
      window.removeEventListener('blur', handleWindowBlur);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [getKeyFromPoint, onNoteOn, onNoteOff, resetAllKeys]);

  const rangeMode: JankoRange = mobileMode ? 'mobile' : trimOuterOctaves;
  const { minMidi, maxMidi, totalWidthUnits } = getJankoRangeBounds(rangeMode);
  const visibleKeys = PIANO_KEYS.filter((k) => k.midi >= minMidi && k.midi <= maxMidi);

  return (
    <nav
      aria-label="Jankó keyboard"
      suppressHydrationWarning
      onPointerDown={handlePointerDown}
      onContextMenu={(e) => e.preventDefault()}
      className="relative w-full bg-transparent select-none touch-none overflow-hidden z-30 shrink-0"
      style={{ height: `calc((100vw / ${totalWidthUnits}) * 4)` }}
    >
      {visibleKeys.flatMap((key) => {
        const { leftPercent, widthPercent, row } = getKeyLayoutPercent(key.midi, rangeMode);
        const soundingMidi = key.midi + jankoTranspose;
        const isBlack = isBlackMidi(soundingMidi);
        const noteName = getMidiNoteName(soundingMidi);
        return [
          { rowIndex: row, layerSide: 'right' as const },
          { rowIndex: row + 2, layerSide: 'left' as const },
        ].map(({ rowIndex, layerSide }) => {
          const elementKey = `${layerSide}:${key.midi}`;
          const layerColor = layerSide === 'right' ? rightNoteColor : leftNoteColor;
          const labelColor = isBlack
            ? layerColor
            : isLightColor(layerColor)
              ? '#09090b'
              : '#ffffff';
          const keyLabel = showKeyLabels
            ? getJankoKeyboardLabel(soundingMidi - midiInputTranspose, layerSide)
            : null;
          return (
            <div
              key={`${key.midi}-${rowIndex}`}
              role="button"
              tabIndex={-1}
              aria-label={`Key ${noteName}`}
              data-midi={key.midi}
              data-side={layerSide}
              className="absolute p-[2px] flex items-center justify-center cursor-pointer select-none"
              style={{
                left: `${leftPercent}%`,
                width: `${widthPercent}%`,
                top: `${rowIndex * 25}%`,
                height: '25%',
              }}
            >
              <div
                ref={(el) => {
                  if (el) {
                    let set = keyElementsRef.current.get(elementKey);
                    if (!set) {
                      set = new Set();
                      keyElementsRef.current.set(elementKey, set);
                    }
                    set.add(el);
                  } else {
                    keyElementsRef.current.delete(elementKey);
                  }
                }}
                className={`relative overflow-hidden w-full aspect-square rounded-[32%] transition-all duration-75 pointer-events-none flex items-center justify-center border-0 ${
                  isBlack ? 'bg-transparent' : ''
                }`}
                style={{
                  containerType: 'size',
                  backgroundColor: isBlack ? undefined : layerColor,
                  borderColor: layerColor,
                  color: labelColor,
                  opacity: fadeJankoMode ? 0 : undefined,
                }}
              >
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-[inherit] pointer-events-none"
                  style={{
                    borderStyle: 'solid',
                    borderColor: 'inherit',
                    borderWidth: isBlack ? '8cqw' : '6cqw',
                  }}
                />
                {keyLabel && (
                  <span
                    className="relative z-10 font-bold leading-none select-none pointer-events-none"
                    style={{ fontSize: '36cqw' }}
                  >
                    {keyLabel}
                  </span>
                )}
              </div>
            </div>
          );
        });
      })}
    </nav>
  );
});

PianoKeyboard.displayName = 'PianoKeyboard';
