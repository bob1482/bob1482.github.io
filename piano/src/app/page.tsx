'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { audioEngine } from '@/lib/audioEngine';
import { midiManager, MidiSong } from '@/lib/midiEngine';
import { PianoKeyboard } from '@/components/PianoKeyboard';
import { WickiBoard } from '@/components/WickiBoard';
import { ControlsOverlay } from '@/components/ControlsOverlay';
import {
  loadCustomBackgroundFromDB,
  saveCustomBackgroundToDB,
  removeCustomBackgroundFromDB,
  loadButtonIconFromDB,
  saveButtonIconToDB,
  removeButtonIconFromDB,
  compressImageFile,
} from '@/lib/backgroundStorage';
import { QWERTY_TO_MIDI, QWERTY_TO_SIDE } from '@/lib/pianoGeometry';

const SynthesiaCanvas = dynamic(
  () => import('@/components/SynthesiaCanvas').then((mod) => mod.SynthesiaCanvas),
  { ssr: false }
);

export default function Home() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSong, setCurrentSong] = useState<MidiSong | null>(null);
  const [leftSustain, setLeftSustain] = useState(false);
  const [rightSustain, setRightSustain] = useState(false);
  const [songSustain, setSongSustain] = useState(false);
  const [backgroundImage, setBackgroundImage] = useState<string>('');
  const [buttonIcon, setButtonIcon] = useState<string>('');
  const [isSamplerLoaded, setIsSamplerLoaded] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [fadeJankoMode, setFadeJankoMode] = useState(false);
  const [touchscreenMode, setTouchscreenMode] = useState(false);
  const [mobileMode, setMobileMode] = useState(false);
  const [hideMidiBar, setHideMidiBar] = useState(false);
  const [leftNoteColor, setLeftNoteColor] = useState('#ffffff');
  const [rightNoteColor, setRightNoteColor] = useState('#ffffff');
  const [jankoBoardColor, setJankoBoardColor] = useState('#ffffff');
  const [jankoTranspose, setJankoTranspose] = useState(0);
  const [midiTranspose, setMidiTranspose] = useState(0);
  const [midiInputTranspose, setMidiInputTranspose] = useState(0);
  const [sustainTime, setSustainTime] = useState(1.2);
  const [lowPassIntensity, setLowPassIntensity] = useState(0.6);
  const [reverbIntensity, setReverbIntensity] = useState(0.35);
  const [echoIntensity, setEchoIntensity] = useState(0.2);

  const pressedKeysRef = useRef<Map<string, { midi: number; side: 'left' | 'right' }>>(new Map());
  const leftSustainKeyHeldRef = useRef(false);
  const rightSustainKeyHeldRef = useRef(false);

  useEffect(() => {
    const savedLeftSustain = window.localStorage.getItem('piano:leftSustain');
    if (savedLeftSustain !== null) {
      const active = savedLeftSustain === 'true';
      setLeftSustain(active);
      audioEngine.setSustainPedal(active, 'left');
    }
    const savedRightSustain = window.localStorage.getItem('piano:rightSustain');
    if (savedRightSustain !== null) {
      const active = savedRightSustain === 'true';
      setRightSustain(active);
      audioEngine.setSustainPedal(active, 'right');
    }
    const savedFadeJanko = window.localStorage.getItem('piano:fadeJankoMode');
    if (savedFadeJanko !== null) {
      setFadeJankoMode(savedFadeJanko === 'true');
    }
    const savedMobileMode = window.localStorage.getItem('piano:mobileMode');
    if (savedMobileMode !== null) {
      setMobileMode(savedMobileMode === 'true');
    }
    const savedHideMidiBar = window.localStorage.getItem('piano:hideMidiBar');
    if (savedHideMidiBar !== null) {
      setHideMidiBar(savedHideMidiBar === 'true');
    }
    const savedLeftColor = window.localStorage.getItem('piano:leftNoteColor');
    if (savedLeftColor) {
      setLeftNoteColor(savedLeftColor);
    }
    const savedRightColor = window.localStorage.getItem('piano:rightNoteColor');
    if (savedRightColor) {
      setRightNoteColor(savedRightColor);
    }
    const savedBoardColor = window.localStorage.getItem('piano:jankoBoardColor');
    if (savedBoardColor) {
      setJankoBoardColor(savedBoardColor);
    }
    const savedJankoTranspose = window.localStorage.getItem('piano:jankoTranspose');
    if (savedJankoTranspose !== null) {
      const parsed = Number.parseInt(savedJankoTranspose, 10);
      if (!Number.isNaN(parsed)) {
        setJankoTranspose(Math.max(-24, Math.min(24, parsed)));
      }
    }
    const savedTranspose = window.localStorage.getItem('piano:midiTranspose');
    if (savedTranspose !== null) {
      const parsed = Number.parseInt(savedTranspose, 10);
      if (!Number.isNaN(parsed)) {
        const clamped = Math.max(-24, Math.min(24, parsed));
        setMidiTranspose(clamped);
        midiManager.setSongTranspose(clamped);
      }
    }
    const savedInputTranspose = window.localStorage.getItem('piano:midiInputTranspose');
    if (savedInputTranspose !== null) {
      const parsed = Number.parseInt(savedInputTranspose, 10);
      if (!Number.isNaN(parsed)) {
        const clamped = Math.max(-24, Math.min(24, parsed));
        setMidiInputTranspose(clamped);
        midiManager.setMidiInputTranspose(clamped);
      }
    }
    const savedSustainTime = window.localStorage.getItem('piano:sustainTime');
    if (savedSustainTime !== null) {
      const parsed = Number.parseFloat(savedSustainTime);
      if (!Number.isNaN(parsed)) {
        const clamped = Math.max(0.1, Math.min(10.0, parsed));
        setSustainTime(clamped);
        audioEngine.setSustainTime(clamped);
      }
    }
    const savedLowPassIntensity = window.localStorage.getItem('piano:lowPassIntensity');
    if (savedLowPassIntensity !== null) {
      const parsed = Number.parseFloat(savedLowPassIntensity);
      if (!Number.isNaN(parsed)) {
        const clamped = Math.max(0, Math.min(1, parsed));
        setLowPassIntensity(clamped);
        audioEngine.setLowPassIntensity(clamped);
      }
    } else {
      const savedLowPass = window.localStorage.getItem('piano:lowPassEnabled');
      if (savedLowPass !== null) {
        const migrated = savedLowPass === 'true' ? 0.6 : 0;
        setLowPassIntensity(migrated);
        audioEngine.setLowPassIntensity(migrated);
      }
    }
    const savedReverbIntensity = window.localStorage.getItem('piano:reverbIntensity');
    if (savedReverbIntensity !== null) {
      const parsed = Number.parseFloat(savedReverbIntensity);
      if (!Number.isNaN(parsed)) {
        const clamped = Math.max(0, Math.min(1, parsed));
        setReverbIntensity(clamped);
        audioEngine.setReverbIntensity(clamped);
      }
    }
    const savedEchoIntensity = window.localStorage.getItem('piano:echoIntensity');
    if (savedEchoIntensity !== null) {
      const parsed = Number.parseFloat(savedEchoIntensity);
      if (!Number.isNaN(parsed)) {
        const clamped = Math.max(0, Math.min(1, parsed));
        setEchoIntensity(clamped);
        audioEngine.setEchoIntensity(clamped);
      }
    }
    audioEngine.preload();
    const unsubSampler = audioEngine.onSamplerReady(() => setIsSamplerLoaded(true));
    void midiManager.initWebMidi();
    void loadCustomBackgroundFromDB().then((bg) => {
      if (bg) setBackgroundImage(bg);
    });
    void loadButtonIconFromDB().then((icon) => {
      if (icon) setButtonIcon(icon);
    });

    const unsubPlay = midiManager.onPlaybackStateChange(setIsPlaying);
    const unsubSustain = midiManager.onSustainChange((active, side) => {
      if (side === 'left') {
        setLeftSustain(active);
        window.localStorage.setItem('piano:leftSustain', String(active));
      } else if (side === 'right') {
        setRightSustain(active);
        window.localStorage.setItem('piano:rightSustain', String(active));
      } else if (side === 'song') {
        setSongSustain(active);
      }
    });

    return () => {
      unsubSampler();
      unsubPlay();
      unsubSustain();
      midiManager.stop();
      audioEngine.releaseAll();
    };
  }, []);

  const handleLoadMidiFile = useCallback(async (file: File) => {
    try {
      await audioEngine.ensureAudioStarted();
      const song = await midiManager.parseMidiFile(file);
      midiManager.loadSong(song);
      setCurrentSong(song);
    } catch (err) {
      console.error('Failed to load MIDI file:', err);
    }
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (!currentSong) return;
    if (midiManager.getIsPlaying()) {
      midiManager.pause();
    } else {
      midiManager.play();
    }
  }, [currentSong]);

  const handleSeek = useCallback((time: number) => {
    midiManager.seek(time);
  }, []);

  const handleClearSong = useCallback(() => {
    midiManager.clearSong();
    setCurrentSong(null);
    setIsPlaying(false);
  }, []);

  const handleToggleLeftSustain = useCallback(() => {
    setLeftSustain((prev) => {
      const next = !prev;
      audioEngine.setSustainPedal(next, 'left');
      window.localStorage.setItem('piano:leftSustain', String(next));
      return next;
    });
  }, []);

  const handleToggleRightSustain = useCallback(() => {
    setRightSustain((prev) => {
      const next = !prev;
      audioEngine.setSustainPedal(next, 'right');
      window.localStorage.setItem('piano:rightSustain', String(next));
      return next;
    });
  }, []);

  const handleBackgroundSelected = useCallback(async (file: File) => {
    try {
      const dataUrl = await compressImageFile(file);
      await saveCustomBackgroundToDB(dataUrl);
      setBackgroundImage(dataUrl);
    } catch (err) {
      console.error('Failed to save background:', err);
    }
  }, []);

  const handleClearBackground = useCallback(async () => {
    await removeCustomBackgroundFromDB();
    setBackgroundImage('');
  }, []);

  const handleButtonIconSelected = useCallback(async (file: File) => {
    try {
      const dataUrl = await compressImageFile(file, 512, 0.9);
      await saveButtonIconToDB(dataUrl);
      setButtonIcon(dataUrl);
    } catch (err) {
      console.error('Failed to save button icon:', err);
    }
  }, []);

  const handleClearButtonIcon = useCallback(async () => {
    await removeButtonIconFromDB();
    setButtonIcon('');
  }, []);

  const handleEnableZenMode = useCallback(() => {
    setZenMode(true);
  }, []);

  const handleToggleFadeJankoMode = useCallback(() => {
    setFadeJankoMode((prev) => {
      const next = !prev;
      window.localStorage.setItem('piano:fadeJankoMode', String(next));
      return next;
    });
  }, []);

  const handleToggleMobileMode = useCallback(() => {
    setMobileMode((prev) => {
      const next = !prev;
      window.localStorage.setItem('piano:mobileMode', String(next));
      return next;
    });
  }, []);

  const handleToggleHideMidiBar = useCallback(() => {
    setHideMidiBar((prev) => {
      const next = !prev;
      window.localStorage.setItem('piano:hideMidiBar', String(next));
      return next;
    });
  }, []);

  const requestFullscreen = useCallback(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    if (doc.fullscreenElement || doc.webkitFullscreenElement) return;
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (el.requestFullscreen) {
      void el.requestFullscreen().catch(() => {});
    } else if (el.webkitRequestFullscreen) {
      void Promise.resolve(el.webkitRequestFullscreen()).catch(() => {});
    }
  }, []);

  const handleEnableTouchscreenMode = useCallback(() => {
    requestFullscreen();
    setTouchscreenMode(true);
    setFadeJankoMode(false);
    window.localStorage.setItem('piano:fadeJankoMode', 'false');
    setLeftSustain(true);
    audioEngine.setSustainPedal(true, 'left');
    window.localStorage.setItem('piano:leftSustain', 'true');
    setRightSustain(true);
    audioEngine.setSustainPedal(true, 'right');
    window.localStorage.setItem('piano:rightSustain', 'true');
  }, [requestFullscreen]);

  useEffect(() => {
    if (!touchscreenMode) return;
    const handleFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
        setTouchscreenMode(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, [touchscreenMode]);

  const handleLeftNoteColorChange = useCallback((color: string) => {
    setLeftNoteColor(color);
    window.localStorage.setItem('piano:leftNoteColor', color);
  }, []);

  const handleRightNoteColorChange = useCallback((color: string) => {
    setRightNoteColor(color);
    window.localStorage.setItem('piano:rightNoteColor', color);
  }, []);

  const handleJankoBoardColorChange = useCallback((color: string) => {
    setJankoBoardColor(color);
    window.localStorage.setItem('piano:jankoBoardColor', color);
  }, []);

  const handleJankoTransposeChange = useCallback((next: number) => {
    const clamped = Math.max(-24, Math.min(24, Math.round(next)));
    setJankoTranspose(clamped);
    window.localStorage.setItem('piano:jankoTranspose', String(clamped));
  }, []);

  const handleMidiTransposeChange = useCallback((next: number) => {
    const clamped = Math.max(-24, Math.min(24, Math.round(next)));
    setMidiTranspose(clamped);
    midiManager.setSongTranspose(clamped);
    window.localStorage.setItem('piano:midiTranspose', String(clamped));
  }, []);

  const handleMidiInputTransposeChange = useCallback((next: number) => {
    const clamped = Math.max(-24, Math.min(24, Math.round(next)));
    pressedKeysRef.current.forEach((entry, code) => {
      midiManager.triggerLiveNoteOff(entry.midi, `kbd:${code}`, entry.side);
    });
    pressedKeysRef.current.clear();
    setMidiInputTranspose(clamped);
    midiManager.setMidiInputTranspose(clamped);
    window.localStorage.setItem('piano:midiInputTranspose', String(clamped));
  }, []);

  const handleSustainTimeChange = useCallback((seconds: number) => {
    const clamped = Math.max(0.1, Math.min(10.0, seconds));
    setSustainTime(clamped);
    audioEngine.setSustainTime(clamped);
    window.localStorage.setItem('piano:sustainTime', String(clamped));
  }, []);

  const handleLowPassIntensityChange = useCallback((intensity: number) => {
    const clamped = Math.max(0, Math.min(1, intensity));
    setLowPassIntensity(clamped);
    audioEngine.setLowPassIntensity(clamped);
    window.localStorage.setItem('piano:lowPassIntensity', String(clamped));
  }, []);

  const handleReverbIntensityChange = useCallback((intensity: number) => {
    const clamped = Math.max(0, Math.min(1, intensity));
    setReverbIntensity(clamped);
    audioEngine.setReverbIntensity(clamped);
    window.localStorage.setItem('piano:reverbIntensity', String(clamped));
  }, []);

  const handleEchoIntensityChange = useCallback((intensity: number) => {
    const clamped = Math.max(0, Math.min(1, intensity));
    setEchoIntensity(clamped);
    audioEngine.setEchoIntensity(clamped);
    window.localStorage.setItem('piano:echoIntensity', String(clamped));
  }, []);

  // QWERTY Keyboard, 1 / Backslash Sustain & Transport Hotkeys
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          (target.tagName === 'INPUT' && (target as HTMLInputElement).type !== 'range'))
      ) {
        return;
      }

      if (e.code === 'Escape' && (touchscreenMode || zenMode)) {
        e.preventDefault();
        setTouchscreenMode(false);
        setZenMode(false);
        return;
      }

      if (e.key === "'" || e.key === '/') {
        e.preventDefault();
      }

      if (e.code === 'Digit1') {
        e.preventDefault();
        if (!e.repeat && !leftSustainKeyHeldRef.current) {
          leftSustainKeyHeldRef.current = true;
          handleToggleLeftSustain();
        }
        return;
      }
      if (e.code === 'Backslash') {
        e.preventDefault();
        if (!e.repeat && !rightSustainKeyHeldRef.current) {
          rightSustainKeyHeldRef.current = true;
          handleToggleRightSustain();
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          handleTogglePlay();
        }
        return;
      }
      if (e.code === 'ArrowLeft' && currentSong) {
        e.preventDefault();
        if (!e.repeat) {
          midiManager.seek(midiManager.getPlaybackTime() - 5);
        }
        return;
      }
      if (e.code === 'ArrowRight' && currentSong) {
        e.preventDefault();
        if (!e.repeat) {
          midiManager.seek(midiManager.getPlaybackTime() + 5);
        }
        return;
      }

      const baseMidi = QWERTY_TO_MIDI[e.code];
      if (baseMidi !== undefined) {
        e.preventDefault();
        if (!e.repeat && !pressedKeysRef.current.has(e.code)) {
          const midi = baseMidi + midiManager.getMidiInputTranspose();
          const side = QWERTY_TO_SIDE[e.code] ?? 'left';
          pressedKeysRef.current.set(e.code, { midi, side });
          midiManager.triggerLiveNoteOn(midi, 1.0, `kbd:${e.code}`, side);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Digit1') {
        e.preventDefault();
        if (leftSustainKeyHeldRef.current) {
          leftSustainKeyHeldRef.current = false;
          handleToggleLeftSustain();
        }
        return;
      }
      if (e.code === 'Backslash') {
        e.preventDefault();
        if (rightSustainKeyHeldRef.current) {
          rightSustainKeyHeldRef.current = false;
          handleToggleRightSustain();
        }
        return;
      }

      const entry = pressedKeysRef.current.get(e.code);
      if (entry !== undefined) {
        pressedKeysRef.current.delete(e.code);
        midiManager.triggerLiveNoteOff(entry.midi, `kbd:${e.code}`, entry.side);
      }
    };

    const handleBlur = () => {
      pressedKeysRef.current.forEach((entry, code) => {
        midiManager.triggerLiveNoteOff(entry.midi, `kbd:${code}`, entry.side);
      });
      pressedKeysRef.current.clear();
      if (leftSustainKeyHeldRef.current) {
        leftSustainKeyHeldRef.current = false;
        handleToggleLeftSustain();
      }
      if (rightSustainKeyHeldRef.current) {
        rightSustainKeyHeldRef.current = false;
        handleToggleRightSustain();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [currentSong, touchscreenMode, zenMode, handleTogglePlay, handleToggleLeftSustain, handleToggleRightSustain]);

  const handleNoteOn = useCallback((midi: number, velocity = 0.85, inputId?: string, side?: 'left' | 'right') => {
    midiManager.triggerLiveNoteOn(midi, velocity, inputId, side);
  }, []);

  const handleNoteOff = useCallback((midi: number, inputId?: string, side?: 'left' | 'right') => {
    midiManager.triggerLiveNoteOff(midi, inputId, side);
  }, []);

  return (
    <main
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file && /\.(mid|midi)$/i.test(file.name)) {
          void handleLoadMidiFile(file);
        }
      }}
      className="relative w-full h-dvh pb-[env(safe-area-inset-bottom)] overflow-hidden bg-[#050507] flex flex-col select-none"
    >
      {/* Custom Background */}
      {backgroundImage && (
        <div
          className="absolute inset-0 bg-cover bg-center pointer-events-none z-0 opacity-80"
          style={{ backgroundImage: `url(${backgroundImage})` }}
        />
      )}

      {/* Drag-and-Drop MIDI Overlay */}
      {isDragOver && (
        <div className="absolute inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center border-2 border-dashed border-white/40 pointer-events-none">
          <p className="text-white text-sm font-medium">Drop MIDI file to play</p>
        </div>
      )}

      {/* Minimal Top HUD */}
      {!touchscreenMode && !zenMode && (
        <ControlsOverlay
          isSongActive={Boolean(currentSong)}
          isPlaying={isPlaying}
          leftSustain={leftSustain || songSustain}
          rightSustain={rightSustain || songSustain}
          hasBackground={Boolean(backgroundImage)}
          buttonIcon={buttonIcon}
          isSamplerLoaded={isSamplerLoaded}
          zenMode={zenMode}
          fadeJankoMode={fadeJankoMode}
          touchscreenMode={touchscreenMode}
          mobileMode={mobileMode}
          hideMidiBar={hideMidiBar}
          leftNoteColor={leftNoteColor}
          rightNoteColor={rightNoteColor}
          jankoBoardColor={jankoBoardColor}
          jankoTranspose={jankoTranspose}
          midiTranspose={midiTranspose}
          midiInputTranspose={midiInputTranspose}
          sustainTime={sustainTime}
          lowPassIntensity={lowPassIntensity}
          reverbIntensity={reverbIntensity}
          echoIntensity={echoIntensity}
          onMidiFileSelected={handleLoadMidiFile}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onClearSong={handleClearSong}
          onToggleLeftSustain={handleToggleLeftSustain}
          onToggleRightSustain={handleToggleRightSustain}
          onBackgroundSelected={handleBackgroundSelected}
          onClearBackground={handleClearBackground}
          onButtonIconSelected={handleButtonIconSelected}
          onClearButtonIcon={handleClearButtonIcon}
          onEnableZenMode={handleEnableZenMode}
          onToggleFadeJankoMode={handleToggleFadeJankoMode}
          onEnableTouchscreenMode={handleEnableTouchscreenMode}
          onToggleMobileMode={handleToggleMobileMode}
          onToggleHideMidiBar={handleToggleHideMidiBar}
          onLeftNoteColorChange={handleLeftNoteColorChange}
          onRightNoteColorChange={handleRightNoteColorChange}
          onJankoBoardColorChange={handleJankoBoardColorChange}
          onJankoTransposeChange={handleJankoTransposeChange}
          onMidiTransposeChange={handleMidiTransposeChange}
          onMidiInputTransposeChange={handleMidiInputTransposeChange}
          onSustainTimeChange={handleSustainTimeChange}
          onLowPassIntensityChange={handleLowPassIntensityChange}
          onReverbIntensityChange={handleReverbIntensityChange}
          onEchoIntensityChange={handleEchoIntensityChange}
        />
      )}

      {/* Falling / Rising Note Canvas & Side Wicki Boards */}
      {!zenMode && (
        <div className="relative flex-1 w-full overflow-hidden z-10">
          {!touchscreenMode && !mobileMode && (
            <SynthesiaCanvas
              isPlaying={isPlaying}
              mobileMode={mobileMode}
              jankoTranspose={jankoTranspose}
              leftNoteColor={leftNoteColor}
              rightNoteColor={rightNoteColor}
              jankoBoardColor={jankoBoardColor}
              buttonIcon={buttonIcon}
            />
          )}

          {mobileMode && !touchscreenMode ? (
            <div
              className="absolute inset-x-2 top-14 bottom-2 z-20 flex items-end justify-center pointer-events-none"
              style={{ containerType: 'size' }}
            >
              <WickiBoard
                side="right"
                mobileMode
                fadeJankoMode={fadeJankoMode}
                leftNoteColor={leftNoteColor}
                rightNoteColor={rightNoteColor}
                boardColor={rightNoteColor}
                buttonIcon={buttonIcon}
                midiInputTranspose={midiInputTranspose}
                onNoteOn={handleNoteOn}
                onNoteOff={handleNoteOff}
              />
            </div>
          ) : (
            <div
              className={
                touchscreenMode
                  ? 'w-full h-full flex items-center justify-between px-2'
                  : ''
              }
            >
              <div className={touchscreenMode ? 'z-20' : 'absolute bottom-2 left-2 z-20'}>
                <WickiBoard
                  side="left"
                  fadeJankoMode={fadeJankoMode}
                  leftNoteColor={leftNoteColor}
                  rightNoteColor={rightNoteColor}
                  boardColor={leftNoteColor}
                  buttonIcon={buttonIcon}
                  midiInputTranspose={midiInputTranspose}
                  maximized={touchscreenMode}
                  onNoteOn={handleNoteOn}
                  onNoteOff={handleNoteOff}
                />
              </div>

              <div className={touchscreenMode ? 'z-20' : 'absolute bottom-2 right-2 z-20'}>
                <WickiBoard
                  side="right"
                  fadeJankoMode={fadeJankoMode}
                  leftNoteColor={leftNoteColor}
                  rightNoteColor={rightNoteColor}
                  boardColor={rightNoteColor}
                  buttonIcon={buttonIcon}
                  midiInputTranspose={midiInputTranspose}
                  maximized={touchscreenMode}
                  onNoteOn={handleNoteOn}
                  onNoteOff={handleNoteOff}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Jankó Piano */}
      {!touchscreenMode && !zenMode && (
        <PianoKeyboard
          mobileMode={mobileMode}
          leftNoteColor={leftNoteColor}
          rightNoteColor={rightNoteColor}
          jankoBoardColor={jankoBoardColor}
          jankoButtonIcon={buttonIcon}
          jankoTranspose={jankoTranspose}
          onNoteOn={handleNoteOn}
          onNoteOff={handleNoteOff}
        />
      )}
    </main>
  );
}
