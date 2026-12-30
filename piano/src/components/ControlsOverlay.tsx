'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  Play,
  Pause,
  Trash2,
  Image as ImageIcon,
  X,
  Loader2,
  Bolt,
  Minus,
  Plus,
  SlidersHorizontal,
  Palette,
  ArrowUpDown,
  FileMusic,
  Volume2,
  RotateCcw,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { TimelineScrubber } from './controls/TimelineScrubber';
import { SustainTrail } from './controls/SustainTrail';
import { createCooldownGate } from '@/lib/debounce';
import { isLightColor } from '@/lib/pianoGeometry';

type SettingsGroupId = 'modes' | 'audio' | 'appearance' | 'transpose' | 'midi';

const SETTINGS_GROUPS: Array<{
  id: SettingsGroupId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'modes', label: 'Modes', Icon: SlidersHorizontal },
  { id: 'audio', label: 'Audio', Icon: Volume2 },
  { id: 'appearance', label: 'Appearance', Icon: Palette },
  { id: 'transpose', label: 'Transpose', Icon: ArrowUpDown },
  { id: 'midi', label: 'MIDI', Icon: FileMusic },
];

interface ControlsOverlayProps {
  isSongActive: boolean;
  isPlaying: boolean;
  leftSustain: boolean;
  rightSustain: boolean;
  hasBackground: boolean;
  isSamplerLoaded: boolean;
  fadeJankoMode: boolean;
  showKeyLabels: boolean;
  touchscreenMode: boolean;
  isFullscreen: boolean;
  portraitMode: boolean;
  hideMidiBar: boolean;
  leftNoteColor: string;
  rightNoteColor: string;
  jankoTranspose: number;
  midiTranspose: number;
  midiInputTranspose: number;
  lowPassIntensity: number;
  reverbIntensity: number;
  echoIntensity: number;
  onMidiFileSelected: (file: File) => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onClearSong: () => void;
  onToggleLeftSustain: () => void;
  onToggleRightSustain: () => void;
  onBackgroundSelected: (file: File) => void;
  onClearBackground: () => void;
  onToggleFadeJankoMode: () => void;
  onToggleShowKeyLabels: () => void;
  onEnableTouchscreenMode: () => void;
  onToggleFullscreen: () => void;
  onTogglePortraitMode: () => void;
  onToggleHideMidiBar: () => void;
  onLeftNoteColorChange: (color: string) => void;
  onRightNoteColorChange: (color: string) => void;
  onJankoTransposeChange: (semitones: number) => void;
  onMidiTransposeChange: (semitones: number) => void;
  onMidiInputTransposeChange: (semitones: number) => void;
  onLowPassIntensityChange: (intensity: number) => void;
  onReverbIntensityChange: (intensity: number) => void;
  onEchoIntensityChange: (intensity: number) => void;
  onResetAll: () => void;
}

interface ToggleRowProps {
  label: string;
  checked: boolean;
  onToggle: () => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, checked, onToggle }) => {
  const gateRef = useRef(createCooldownGate(250));
  return (
    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
      <span className="text-xs font-medium text-white">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => gateRef.current(onToggle)}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
          checked ? 'bg-white' : 'bg-zinc-700'
        }`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 rounded-full transition-transform ${
            checked ? 'translate-x-4.5 bg-black' : 'translate-x-1 bg-zinc-300'
          }`}
        />
      </button>
    </div>
  );
};

interface TransposeRowProps {
  label: string;
  value: number;
  onChange: (semitones: number) => void;
  downLabel: string;
  upLabel: string;
  resetTitle: string;
}

const TransposeRow: React.FC<TransposeRowProps> = ({
  label,
  value,
  onChange,
  downLabel,
  upLabel,
  resetTitle,
}) => {
  const gateRef = useRef(createCooldownGate(120));
  return (
    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
      <span className="text-xs font-medium text-white">{label}</span>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => gateRef.current(() => onChange(value - 1))}
          disabled={value <= -24}
          title={downLabel}
          aria-label={downLabel}
          className="p-1 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => gateRef.current(() => onChange(0))}
          disabled={value === 0}
          title={value === 0 ? 'No transpose' : resetTitle}
          className={`min-w-8 px-1.5 py-0.5 rounded-md text-xs font-mono text-center transition-colors ${
            value === 0
              ? 'text-zinc-400 cursor-default'
              : 'text-white bg-white/10 hover:bg-white/20 cursor-pointer'
          }`}
        >
          {value > 0 ? `+${value}` : value}
        </button>
        <button
          type="button"
          onClick={() => gateRef.current(() => onChange(value + 1))}
          disabled={value >= 24}
          title={upLabel}
          aria-label={upLabel}
          className="p-1 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const ControlsOverlay: React.FC<ControlsOverlayProps> = ({
  isSongActive,
  isPlaying,
  leftSustain,
  rightSustain,
  hasBackground,
  isSamplerLoaded,
  fadeJankoMode,
  showKeyLabels,
  touchscreenMode,
  isFullscreen,
  portraitMode,
  hideMidiBar,
  leftNoteColor,
  rightNoteColor,
  jankoTranspose,
  midiTranspose,
  midiInputTranspose,
  lowPassIntensity,
  reverbIntensity,
  echoIntensity,
  onMidiFileSelected,
  onTogglePlay,
  onSeek,
  onClearSong,
  onToggleLeftSustain,
  onToggleRightSustain,
  onBackgroundSelected,
  onClearBackground,
  onToggleFadeJankoMode,
  onToggleShowKeyLabels,
  onEnableTouchscreenMode,
  onToggleFullscreen,
  onTogglePortraitMode,
  onToggleHideMidiBar,
  onLeftNoteColorChange,
  onRightNoteColorChange,
  onJankoTransposeChange,
  onMidiTransposeChange,
  onMidiInputTransposeChange,
  onLowPassIntensityChange,
  onReverbIntensityChange,
  onEchoIntensityChange,
  onResetAll,
}) => {
  const midiInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const mobileSettingsRef = useRef<HTMLDivElement>(null);
  const sustainGatesRef = useRef({
    left: createCooldownGate(300),
    right: createCooldownGate(300),
  });
  const actionGateRef = useRef(createCooldownGate(250));
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);

  const handleDebouncedSustain = (side: 'left' | 'right', cb: () => void) => {
    sustainGatesRef.current[side](cb);
  };
  const [activeGroup, setActiveGroup] = useState<SettingsGroupId>('modes');

  useEffect(() => {
    if (!isSettingsOpen) {
      setIsConfirmingReset(false);
      return;
    }
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !settingsRef.current?.contains(target) &&
        !mobileSettingsRef.current?.contains(target)
      ) {
        setIsSettingsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsSettingsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSettingsOpen]);

  useEffect(() => {
    if (!isConfirmingReset) return;
    const timer = setTimeout(() => setIsConfirmingReset(false), 4000);
    return () => clearTimeout(timer);
  }, [isConfirmingReset]);

  return (
    <>
      {!isSamplerLoaded && (
        <div
          title="Loading piano samples..."
          className="fixed top-4 right-4 z-40 p-2 text-zinc-400 flex items-center justify-center select-none"
        >
          <Loader2 className="w-4 h-4 animate-spin" />
        </div>
      )}

      {portraitMode && (
        <div
          ref={mobileSettingsRef}
          className={`fixed top-[2px] ${
            isFullscreen ? 'left-[2px]' : 'right-[2px]'
          } z-40 select-none`}
        >
          <button
            type="button"
            onClick={() => actionGateRef.current(() => setIsSettingsOpen((prev) => !prev))}
            title="Settings"
            className={`p-1 rounded-full transition-colors cursor-pointer ${
              isSettingsOpen
                ? 'bg-white/15 text-white'
                : 'text-zinc-300 hover:text-white hover:bg-white/10'
            }`}
          >
            <Bolt className="w-7 h-7" />
          </button>
        </div>
      )}

      <div
        ref={settingsRef}
        className="fixed top-[2px] left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-1 select-none"
      >
      {/* Hidden File Inputs */}
      <input
        ref={midiInputRef}
        type="file"
        accept=".mid,.midi"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onMidiFileSelected(file);
          e.target.value = '';
        }}
      />
      <input
        ref={bgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onBackgroundSelected(file);
          e.target.value = '';
        }}
      />

      {/* Primary Top Bar */}
      {!portraitMode && (
        <div className="flex items-center gap-4 px-5 py-0 bg-transparent">
          {/* L / Settings / R Sustain Controls */}
          <div className="flex items-center gap-4">
            <div className="relative flex items-center">
              <SustainTrail direction="left" active={leftSustain} color={leftNoteColor} />
              <button
                type="button"
                onClick={() => handleDebouncedSustain('left', onToggleLeftSustain)}
                title="Toggle Left Board Sustain (1)"
                aria-label="Toggle Left Board Sustain"
                aria-pressed={leftSustain}
                style={{
                  containerType: 'size',
                  width: 'clamp(36px, calc(30vw / 6.5 - 4px), 64px)',
                  height: 'clamp(36px, calc(30vw / 6.5 - 4px), 64px)',
                  backgroundColor: leftNoteColor,
                  borderColor: leftNoteColor,
                  color: isLightColor(leftNoteColor) ? '#09090b' : '#ffffff',
                }}
                className={`rounded-[32%] overflow-hidden border-[3px] transition-all cursor-pointer flex items-center justify-center ${
                  leftSustain ? 'opacity-0' : 'opacity-100'
                }`}
              >
                {showKeyLabels && (
                  <span
                    className="font-bold leading-none select-none pointer-events-none"
                    style={{ fontSize: '36cqw' }}
                  >
                    1
                  </span>
                )}
              </button>
            </div>

            {/* Settings Button */}
            <button
              type="button"
              onClick={() => actionGateRef.current(() => setIsSettingsOpen((prev) => !prev))}
              title="Settings"
              className={`p-1 rounded-full transition-colors cursor-pointer ${
                isSettingsOpen
                  ? 'bg-white/15 text-white'
                  : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Bolt className="w-7 h-7" />
            </button>

            <div className="relative flex items-center">
              <button
                type="button"
                onClick={() => handleDebouncedSustain('right', onToggleRightSustain)}
                title="Toggle Right Board Sustain (\)"
                aria-label="Toggle Right Board Sustain"
                aria-pressed={rightSustain}
                style={{
                  containerType: 'size',
                  width: 'clamp(36px, calc(30vw / 6.5 - 4px), 64px)',
                  height: 'clamp(36px, calc(30vw / 6.5 - 4px), 64px)',
                  backgroundColor: rightNoteColor,
                  borderColor: rightNoteColor,
                  color: isLightColor(rightNoteColor) ? '#09090b' : '#ffffff',
                }}
                className={`rounded-[32%] overflow-hidden border-[3px] transition-all cursor-pointer flex items-center justify-center ${
                  rightSustain ? 'opacity-0' : 'opacity-100'
                }`}
              >
                {showKeyLabels && (
                  <span
                    className="font-bold leading-none select-none pointer-events-none"
                    style={{ fontSize: '36cqw' }}
                  >
                    \
                  </span>
                )}
              </button>
              <SustainTrail direction="right" active={rightSustain} color={rightNoteColor} />
            </div>
          </div>
        </div>
      )}

      {/* Second Row: Song Transport & Timeline */}
      {isSongActive && !hideMidiBar && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-zinc-950/75 backdrop-blur-md border border-white/10 shadow-xl">
          <button
            type="button"
            onClick={() => actionGateRef.current(onTogglePlay)}
            title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
            className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>

          <div className="w-40 sm:w-56 px-1">
            <TimelineScrubber isSongActive={isSongActive} onSeek={onSeek} />
          </div>

          <button
            type="button"
            onClick={() => actionGateRef.current(onClearSong)}
            title="Clear song"
            className="p-1.5 rounded-full text-zinc-400 hover:text-red-400 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Centered Settings Popover (automatically sits below second row when a song is loaded) */}
      {isSettingsOpen && (
        <div className="absolute top-full left-1/2 -translate-x-1/2 mt-2 w-[440px] sm:w-[480px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-120px)] rounded-2xl bg-zinc-950/95 backdrop-blur-md border border-white/10 shadow-2xl flex overflow-hidden">
          {/* Left Sidebar */}
          <div className="w-36 sm:w-40 shrink-0 border-r border-white/10 bg-zinc-900/50 p-2 flex flex-col min-h-0">
            <div className="px-2.5 py-2 text-xs font-semibold text-zinc-200 tracking-wide shrink-0">
              Settings
            </div>
            <nav
              aria-label="Settings groups"
              className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-0.5 mt-1"
            >
              {SETTINGS_GROUPS.map(({ id, label, Icon }) => {
                const isActive = activeGroup === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveGroup(id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer text-left ${
                      isActive
                        ? 'bg-white/12 text-white'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="mt-auto pt-2 border-t border-white/10 shrink-0">
              <button
                type="button"
                onClick={() =>
                  actionGateRef.current(() => {
                    if (!isConfirmingReset) {
                      setIsConfirmingReset(true);
                      return;
                    }
                    setIsConfirmingReset(false);
                    onResetAll();
                  })
                }
                title={
                  isConfirmingReset
                    ? 'Click again to confirm resetting all settings'
                    : 'Reset all settings to default'
                }
                className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer text-left ${
                  isConfirmingReset
                    ? 'bg-red-500/15 text-red-400 hover:bg-red-500/25'
                    : 'text-zinc-400 hover:text-red-400 hover:bg-white/5'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {isConfirmingReset ? 'Are you sure?' : 'Reset All'}
                </span>
              </button>
            </div>
          </div>

          {/* Right Content Pane */}
          <div className="flex-1 min-w-0 flex flex-col">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10">
              <span className="text-xs font-semibold text-white">
                {SETTINGS_GROUPS.find((g) => g.id === activeGroup)?.label}
              </span>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                title="Close settings"
                aria-label="Close settings"
                className="p-1 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3 overflow-y-auto">
              <div className="rounded-xl bg-white/[0.04] border border-white/10 divide-y divide-white/10 overflow-hidden">
                {activeGroup === 'modes' && (
                  <>
                    <ToggleRow
                      label="Toggle Wicki"
                      checked={!fadeJankoMode}
                      onToggle={onToggleFadeJankoMode}
                    />
                    <ToggleRow
                      label="Key Labels"
                      checked={showKeyLabels}
                      onToggle={onToggleShowKeyLabels}
                    />
                    <ToggleRow
                      label="Portrait Mode"
                      checked={portraitMode}
                      onToggle={onTogglePortraitMode}
                    />
                    <ToggleRow
                      label="Easy Mode"
                      checked={touchscreenMode}
                      onToggle={onEnableTouchscreenMode}
                    />
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-white">Fullscreen</span>
                      <button
                        type="button"
                        onClick={onToggleFullscreen}
                        title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors cursor-pointer"
                      >
                        {isFullscreen ? (
                          <>
                            <Minimize2 className="w-3.5 h-3.5" />
                            Exit
                          </>
                        ) : (
                          <>
                            <Maximize2 className="w-3.5 h-3.5" />
                            Enter
                          </>
                        )}
                      </button>
                    </div>
                  </>
                )}

                {activeGroup === 'audio' && (
                  <>
                    {[
                      {
                        label: 'Reverb',
                        value: reverbIntensity,
                        onChange: onReverbIntensityChange,
                      },
                      {
                        label: 'Echo',
                        value: echoIntensity,
                        onChange: onEchoIntensityChange,
                      },
                      {
                        label: 'Low-Pass Filter',
                        value: lowPassIntensity,
                        onChange: onLowPassIntensityChange,
                      },
                    ].map(({ label, value, onChange }) => (
                      <div key={label} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-white">{label}</span>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.01}
                            value={value}
                            onChange={(e) => onChange(Number.parseFloat(e.target.value))}
                            aria-label={label}
                            title={`${label}: ${Math.round(value * 100)}%`}
                            className="w-28 cursor-pointer"
                          />
                          <span className="w-9 text-right text-xs font-mono text-zinc-300 tabular-nums">
                            {Math.round(value * 100)}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </>
                )}

                {activeGroup === 'appearance' && (
                  <>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-white">Note Colors</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <label
                          title="Left note block color"
                          className="flex items-center gap-1 cursor-pointer"
                        >
                          <span className="text-[10px] font-mono text-zinc-400">L</span>
                          <input
                            type="color"
                            value={leftNoteColor}
                            onChange={(e) => onLeftNoteColorChange(e.target.value)}
                            aria-label="Left note block color"
                            className="w-6 h-6 rounded-full border border-white/20 bg-transparent cursor-pointer p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-none"
                          />
                        </label>
                        <label
                          title="Right note block color"
                          className="flex items-center gap-1 cursor-pointer"
                        >
                          <span className="text-[10px] font-mono text-zinc-400">R</span>
                          <input
                            type="color"
                            value={rightNoteColor}
                            onChange={(e) => onRightNoteColorChange(e.target.value)}
                            aria-label="Right note block color"
                            className="w-6 h-6 rounded-full border border-white/20 bg-transparent cursor-pointer p-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-none"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-white">Background</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => bgInputRef.current?.click()}
                          title="Set custom background image"
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors cursor-pointer"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          {hasBackground ? 'Change' : 'Set'}
                        </button>
                        {hasBackground && (
                          <button
                            type="button"
                            onClick={onClearBackground}
                            title="Remove custom background"
                            aria-label="Remove custom background"
                            className="p-1.5 rounded-full text-zinc-400 hover:text-red-400 hover:bg-white/10 transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </>
                )}

                {activeGroup === 'transpose' && (
                  <>
                    <TransposeRow
                      label="MIDI Transpose"
                      value={midiTranspose}
                      onChange={onMidiTransposeChange}
                      downLabel="Transpose down 1 semitone"
                      upLabel="Transpose up 1 semitone"
                      resetTitle="Reset transpose to 0"
                    />
                    <TransposeRow
                      label="Input Transpose"
                      value={midiInputTranspose}
                      onChange={onMidiInputTransposeChange}
                      downLabel="Transpose MIDI inputs down 1 semitone"
                      upLabel="Transpose MIDI inputs up 1 semitone"
                      resetTitle="Reset input transpose to 0"
                    />
                    <TransposeRow
                      label="Jankó Transpose"
                      value={jankoTranspose}
                      onChange={onJankoTransposeChange}
                      downLabel="Transpose Jankó board down 1 semitone"
                      upLabel="Transpose Jankó board up 1 semitone"
                      resetTitle="Reset Jankó board transpose to 0"
                    />
                  </>
                )}

                {activeGroup === 'midi' && (
                  <>
                    <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-white">MIDI File</span>
                      <button
                        type="button"
                        onClick={() => midiInputRef.current?.click()}
                        title="Load MIDI file"
                        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition-colors cursor-pointer shrink-0"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Upload
                      </button>
                    </div>
                    <ToggleRow
                      label="Hide MIDI Bar"
                      checked={hideMidiBar}
                      onToggle={onToggleHideMidiBar}
                    />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
    </>
  );
};
