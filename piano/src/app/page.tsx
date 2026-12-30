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
  compressImageFile,
} from '@/lib/backgroundStorage';
import { QWERTY_TO_MIDI, QWERTY_TO_SIDE } from '@/lib/pianoGeometry';
import { createCooldownGate, debounce, type DebouncedFn } from '@/lib/debounce';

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
  const [isSamplerLoaded, setIsSamplerLoaded] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [fadeJankoMode, setFadeJankoMode] = useState(true);
  const [showKeyLabels, setShowKeyLabels] = useState(true);
  const [touchscreenMode, setTouchscreenMode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [portraitMode, setPortraitMode] = useState(false);
  const [isPortrait, setIsPortrait] = useState(false);
  const [hideMidiBar, setHideMidiBar] = useState(false);
  const [leftNoteColor, setLeftNoteColor] = useState('#ffffff');
  const [rightNoteColor, setRightNoteColor] = useState('#ffffff');
  const [jankoTranspose, setJankoTranspose] = useState(0);
  const [midiTranspose, setMidiTranspose] = useState(0);
  const [midiInputTranspose, setMidiInputTranspose] = useState(0);
  const [lowPassIntensity, setLowPassIntensity] = useState(0.5);
  const [reverbIntensity, setReverbIntensity] = useState(0.8);
  const [echoIntensity, setEchoIntensity] = useState(0.2);

  const pressedKeysRef = useRef<Map<string, { midi: number; side: 'left' | 'right' }>>(new Map());
  const leftSustainKeyHeldRef = useRef(false);
  const rightSustainKeyHeldRef = useRef(false);
  const spaceSustainKeyHeldRef = useRef(false);
  const lastSustainKeyUpTimeRef = useRef<{ left: number; right: number; space: number }>({
    left: 0,
    right: 0,
    space: 0,
  });
  const playGateRef = useRef(createCooldownGate(200));
  const seekGateRef = useRef(createCooldownGate(150));
  const transposeGateRef = useRef(createCooldownGate(120));
  const storageDebouncersRef = useRef<Map<string, DebouncedFn<(val: string) => void>>>(new Map());

  const persistSettingDebounced = useCallback((key: string, value: string) => {
    let fn = storageDebouncersRef.current.get(key);
    if (!fn) {
      fn = debounce((val: string) => {
        window.localStorage.setItem(key, val);
      }, 250);
      storageDebouncersRef.current.set(key, fn);
    }
    fn(value);
  }, []);

  useEffect(() => {
    const debouncers = storageDebouncersRef.current;
    return () => {
      debouncers.forEach((fn) => fn.cancel());
      debouncers.clear();
    };
  }, []);
  const autoPortraitRef = useRef(false);
  const orientationLockedRef = useRef(false);
  const portraitModeRef = useRef(portraitMode);
  portraitModeRef.current = portraitMode;
  const touchscreenModeRef = useRef(touchscreenMode);
  touchscreenModeRef.current = touchscreenMode;
  const leftSustainRef = useRef(leftSustain);
  leftSustainRef.current = leftSustain;
  const rightSustainRef = useRef(rightSustain);
  rightSustainRef.current = rightSustain;
  const fadeJankoModeRef = useRef(fadeJankoMode);
  fadeJankoModeRef.current = fadeJankoMode;
  const preTouchStateRef = useRef<{
    leftSustain: boolean;
    rightSustain: boolean;
    fadeJankoMode: boolean;
  } | null>(null);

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
    const savedPortraitMode =
      window.localStorage.getItem('piano:portraitMode') ??
      window.localStorage.getItem('piano:mobileMode');
    if (savedPortraitMode !== null && window.innerHeight <= window.innerWidth) {
      setPortraitMode(savedPortraitMode === 'true');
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
    const savedLowPassIntensity = window.localStorage.getItem('piano:lowPassIntensity');
    const savedShowKeyLabels = window.localStorage.getItem('piano:showKeyLabels');
    if (savedShowKeyLabels !== null) {
      setShowKeyLabels(savedShowKeyLabels === 'true');
    }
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

  const handleToggleFadeJankoMode = useCallback(() => {
    setFadeJankoMode((prev) => {
      const next = !prev;
      window.localStorage.setItem('piano:fadeJankoMode', String(next));
      return next;
    });
  }, []);

  const handleToggleShowKeyLabels = useCallback(() => {
    setShowKeyLabels((prev) => {
      const next = !prev;
      window.localStorage.setItem('piano:showKeyLabels', String(next));
      return next;
    });
  }, []);

  const requestFullscreen = useCallback((): Promise<void> => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      return Promise.resolve();
    }
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    if (el.requestFullscreen) {
      return el.requestFullscreen().catch(() => {});
    }
    if (el.webkitRequestFullscreen) {
      return Promise.resolve(el.webkitRequestFullscreen()).catch(() => {});
    }
    return Promise.resolve();
  }, []);

  const unlockOrientation = useCallback(() => {
    if (!orientationLockedRef.current) return;
    orientationLockedRef.current = false;
    try {
      window.screen?.orientation?.unlock?.();
    } catch {
      // Ignore browsers that throw on unlock
    }
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    if (doc.fullscreenElement || doc.webkitFullscreenElement) {
      if (doc.exitFullscreen) {
        void doc.exitFullscreen().catch(() => {});
      } else if (doc.webkitExitFullscreen) {
        void Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
      }
    } else {
      void requestFullscreen();
    }
  }, [requestFullscreen]);

  const snapshotPreTouchState = useCallback(() => {
    if (preTouchStateRef.current) return;
    preTouchStateRef.current = {
      leftSustain: leftSustainRef.current,
      rightSustain: rightSustainRef.current,
      fadeJankoMode: fadeJankoModeRef.current,
    };
  }, []);

  const applyTouchPerformanceAndSustain = useCallback(() => {
    snapshotPreTouchState();
    setFadeJankoMode(false);
    setLeftSustain(true);
    audioEngine.setSustainPedal(true, 'left');
    setRightSustain(true);
    audioEngine.setSustainPedal(true, 'right');
  }, [snapshotPreTouchState]);

  const restorePreTouchState = useCallback(() => {
    const saved = preTouchStateRef.current ?? {
      leftSustain: window.localStorage.getItem('piano:leftSustain') === 'true',
      rightSustain: window.localStorage.getItem('piano:rightSustain') === 'true',
      fadeJankoMode:
        window.localStorage.getItem('piano:fadeJankoMode') !== null
          ? window.localStorage.getItem('piano:fadeJankoMode') === 'true'
          : true,
    };
    preTouchStateRef.current = null;
    setFadeJankoMode(saved.fadeJankoMode);
    setLeftSustain(saved.leftSustain);
    audioEngine.setSustainPedal(saved.leftSustain, 'left');
    setRightSustain(saved.rightSustain);
    audioEngine.setSustainPedal(saved.rightSustain, 'right');
  }, []);

  const handleTogglePortraitMode = useCallback(() => {
    autoPortraitRef.current = false;
    const next = !portraitMode;
    if (next) {
      applyTouchPerformanceAndSustain();
    } else if (!touchscreenModeRef.current) {
      restorePreTouchState();
    }
    setPortraitMode(next);
    window.localStorage.setItem('piano:portraitMode', String(next));
  }, [portraitMode, applyTouchPerformanceAndSustain, restorePreTouchState]);

  const handleToggleHideMidiBar = useCallback(() => {
    setHideMidiBar((prev) => {
      const next = !prev;
      window.localStorage.setItem('piano:hideMidiBar', String(next));
      return next;
    });
  }, []);

  const handleEnableTouchscreenMode = useCallback(() => {
    applyTouchPerformanceAndSustain();
    touchscreenModeRef.current = true;
    setTouchscreenMode(true);
    void requestFullscreen().then(() => {
      if (!touchscreenModeRef.current) return;
      if (window.innerHeight <= window.innerWidth) return;
      const orientation = window.screen?.orientation as
        | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
        | undefined;
      if (orientation?.lock) {
        void orientation
          .lock('landscape')
          .then(() => {
            orientationLockedRef.current = true;
          })
          .catch(() => {});
      }
    });
  }, [requestFullscreen, applyTouchPerformanceAndSustain]);

  const exitTouchscreenMode = useCallback(() => {
    touchscreenModeRef.current = false;
    setTouchscreenMode(false);
    unlockOrientation();
    if (!portraitModeRef.current) {
      restorePreTouchState();
    }
  }, [unlockOrientation, restorePreTouchState]);

  useEffect(() => {
    const updateOrientation = () => {
      const portrait = window.innerHeight > window.innerWidth;
      setIsPortrait(portrait);
      if (portrait) {
        autoPortraitRef.current = true;
        if (!portraitModeRef.current) {
          applyTouchPerformanceAndSustain();
          setPortraitMode(true);
        }
      } else if (autoPortraitRef.current) {
        autoPortraitRef.current = false;
        if (!touchscreenModeRef.current) {
          restorePreTouchState();
        }
        setPortraitMode(false);
      }
    };
    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    return () => window.removeEventListener('resize', updateOrientation);
  }, [applyTouchPerformanceAndSustain, restorePreTouchState]);

  useEffect(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    };
    syncFullscreen();
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  useEffect(() => {
    if (!touchscreenMode) return;
    const handleFullscreenChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
        exitTouchscreenMode();
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, [touchscreenMode, exitTouchscreenMode]);

  const handleLeftNoteColorChange = useCallback((color: string) => {
    setLeftNoteColor(color);
    persistSettingDebounced('piano:leftNoteColor', color);
  }, [persistSettingDebounced]);

  const handleRightNoteColorChange = useCallback((color: string) => {
    setRightNoteColor(color);
    persistSettingDebounced('piano:rightNoteColor', color);
  }, [persistSettingDebounced]);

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

  const handleLowPassIntensityChange = useCallback((intensity: number) => {
    const clamped = Math.max(0, Math.min(1, intensity));
    setLowPassIntensity(clamped);
    audioEngine.setLowPassIntensity(clamped);
    persistSettingDebounced('piano:lowPassIntensity', String(clamped));
  }, [persistSettingDebounced]);

  const handleReverbIntensityChange = useCallback((intensity: number) => {
    const clamped = Math.max(0, Math.min(1, intensity));
    setReverbIntensity(clamped);
    audioEngine.setReverbIntensity(clamped);
    persistSettingDebounced('piano:reverbIntensity', String(clamped));
  }, [persistSettingDebounced]);

  const handleEchoIntensityChange = useCallback((intensity: number) => {
    const clamped = Math.max(0, Math.min(1, intensity));
    setEchoIntensity(clamped);
    audioEngine.setEchoIntensity(clamped);
    persistSettingDebounced('piano:echoIntensity', String(clamped));
  }, [persistSettingDebounced]);

  const handleResetAll = useCallback(async () => {
    storageDebouncersRef.current.forEach((fn) => fn.cancel());
    storageDebouncersRef.current.clear();

    pressedKeysRef.current.forEach((entry, code) => {
      midiManager.triggerLiveNoteOff(entry.midi, `kbd:${code}`, entry.side);
    });
    pressedKeysRef.current.clear();
    leftSustainKeyHeldRef.current = false;
    rightSustainKeyHeldRef.current = false;
    spaceSustainKeyHeldRef.current = false;
    preTouchStateRef.current = null;
    autoPortraitRef.current = false;

    midiManager.clearSong();
    setCurrentSong(null);
    setIsPlaying(false);
    setSongSustain(false);
    audioEngine.releaseAll();

    setLeftSustain(false);
    audioEngine.setSustainPedal(false, 'left');
    setRightSustain(false);
    audioEngine.setSustainPedal(false, 'right');

    setFadeJankoMode(true);
    setShowKeyLabels(true);
    touchscreenModeRef.current = false;
    setTouchscreenMode(false);
    unlockOrientation();
    setPortraitMode(false);
    setHideMidiBar(false);

    setLeftNoteColor('#ffffff');
    setRightNoteColor('#ffffff');

    setJankoTranspose(0);
    setMidiTranspose(0);
    midiManager.setSongTranspose(0);
    setMidiInputTranspose(0);
    midiManager.setMidiInputTranspose(0);

    setLowPassIntensity(0.5);
    audioEngine.setLowPassIntensity(0.5);
    setReverbIntensity(0.8);
    audioEngine.setReverbIntensity(0.8);
    setEchoIntensity(0.2);
    audioEngine.setEchoIntensity(0.2);

    [
      'piano:leftSustain',
      'piano:rightSustain',
      'piano:fadeJankoMode',
      'piano:showKeyLabels',
      'piano:portraitMode',
      'piano:mobileMode',
      'piano:hideMidiBar',
      'piano:leftNoteColor',
      'piano:rightNoteColor',
      'piano:jankoBoardColor',
      'piano:jankoTranspose',
      'piano:midiTranspose',
      'piano:midiInputTranspose',
      'piano:sustainTime',
      'piano:lowPassIntensity',
      'piano:lowPassEnabled',
      'piano:reverbIntensity',
      'piano:echoIntensity',
    ].forEach((key) => window.localStorage.removeItem(key));

    await removeCustomBackgroundFromDB();
    setBackgroundImage('');
  }, [unlockOrientation]);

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

      if (e.code === 'Escape' && touchscreenMode) {
        e.preventDefault();
        exitTouchscreenMode();
        return;
      }

      if (e.key === "'" || e.key === '/') {
        e.preventDefault();
      }

      if (e.code === 'Digit1') {
        e.preventDefault();
        const now = performance.now();
        if (
          !e.repeat &&
          !leftSustainKeyHeldRef.current &&
          now - lastSustainKeyUpTimeRef.current.left >= 60
        ) {
          leftSustainKeyHeldRef.current = true;
          handleToggleLeftSustain();
        }
        return;
      }
      if (e.code === 'Backslash') {
        e.preventDefault();
        const now = performance.now();
        if (
          !e.repeat &&
          !rightSustainKeyHeldRef.current &&
          now - lastSustainKeyUpTimeRef.current.right >= 60
        ) {
          rightSustainKeyHeldRef.current = true;
          handleToggleRightSustain();
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        if (currentSong) {
          if (!e.repeat) {
            playGateRef.current(handleTogglePlay);
          }
          return;
        }
        const now = performance.now();
        if (
          !e.repeat &&
          !spaceSustainKeyHeldRef.current &&
          now - lastSustainKeyUpTimeRef.current.space >= 60
        ) {
          spaceSustainKeyHeldRef.current = true;
          handleToggleLeftSustain();
          handleToggleRightSustain();
        }
        return;
      }
      if (e.code === 'ArrowLeft' && currentSong) {
        e.preventDefault();
        if (!e.repeat) {
          seekGateRef.current(() => midiManager.seek(midiManager.getPlaybackTime() - 5));
        }
        return;
      }
      if (e.code === 'ArrowRight' && currentSong) {
        e.preventDefault();
        if (!e.repeat) {
          seekGateRef.current(() => midiManager.seek(midiManager.getPlaybackTime() + 5));
        }
        return;
      }
      if (e.code === 'ArrowUp') {
        e.preventDefault();
        if (!e.repeat) {
          transposeGateRef.current(() =>
            handleMidiInputTransposeChange(midiManager.getMidiInputTranspose() + 1)
          );
        }
        return;
      }
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        if (!e.repeat) {
          transposeGateRef.current(() =>
            handleMidiInputTransposeChange(midiManager.getMidiInputTranspose() - 1)
          );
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
          lastSustainKeyUpTimeRef.current.left = performance.now();
          handleToggleLeftSustain();
        }
        return;
      }
      if (e.code === 'Backslash') {
        e.preventDefault();
        if (rightSustainKeyHeldRef.current) {
          rightSustainKeyHeldRef.current = false;
          lastSustainKeyUpTimeRef.current.right = performance.now();
          handleToggleRightSustain();
        }
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (spaceSustainKeyHeldRef.current) {
          spaceSustainKeyHeldRef.current = false;
          lastSustainKeyUpTimeRef.current.space = performance.now();
          handleToggleLeftSustain();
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
      if (spaceSustainKeyHeldRef.current) {
        spaceSustainKeyHeldRef.current = false;
        handleToggleLeftSustain();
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
  }, [
    currentSong,
    touchscreenMode,
    exitTouchscreenMode,
    handleTogglePlay,
    handleToggleLeftSustain,
    handleToggleRightSustain,
    handleMidiInputTransposeChange,
  ]);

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
      {!touchscreenMode && (
        <ControlsOverlay
          isSongActive={Boolean(currentSong)}
          isPlaying={isPlaying}
          leftSustain={leftSustain || songSustain}
          rightSustain={rightSustain || songSustain}
          hasBackground={Boolean(backgroundImage)}
          isSamplerLoaded={isSamplerLoaded}
          fadeJankoMode={fadeJankoMode}
          showKeyLabels={showKeyLabels}
          touchscreenMode={touchscreenMode}
          isFullscreen={isFullscreen}
          portraitMode={portraitMode}
          hideMidiBar={hideMidiBar}
          leftNoteColor={leftNoteColor}
          rightNoteColor={rightNoteColor}
          jankoTranspose={jankoTranspose}
          midiTranspose={midiTranspose}
          midiInputTranspose={midiInputTranspose}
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
          onToggleFadeJankoMode={handleToggleFadeJankoMode}
          onToggleShowKeyLabels={handleToggleShowKeyLabels}
          onEnableTouchscreenMode={handleEnableTouchscreenMode}
          onToggleFullscreen={handleToggleFullscreen}
          onTogglePortraitMode={handleTogglePortraitMode}
          onToggleHideMidiBar={handleToggleHideMidiBar}
          onLeftNoteColorChange={handleLeftNoteColorChange}
          onRightNoteColorChange={handleRightNoteColorChange}
          onJankoTransposeChange={handleJankoTransposeChange}
          onMidiTransposeChange={handleMidiTransposeChange}
          onMidiInputTransposeChange={handleMidiInputTransposeChange}
          onLowPassIntensityChange={handleLowPassIntensityChange}
          onReverbIntensityChange={handleReverbIntensityChange}
          onEchoIntensityChange={handleEchoIntensityChange}
          onResetAll={handleResetAll}
        />
      )}

      {/* Falling / Rising Note Canvas & Side Wicki Boards */}
      <div className="relative flex-1 w-full overflow-hidden z-10">
          {!touchscreenMode && !portraitMode && (
            <SynthesiaCanvas
              isPlaying={isPlaying}
              mobileMode={portraitMode}
              jankoTranspose={jankoTranspose}
              leftNoteColor={leftNoteColor}
              rightNoteColor={rightNoteColor}
            />
          )}

          {portraitMode && !touchscreenMode ? (
            <div
              className="absolute inset-[2px] z-20 flex items-center justify-center pointer-events-none"
              style={{ containerType: 'size' }}
            >
              <WickiBoard
                side="right"
                mobileMode
                isFullscreen={isFullscreen}
                fadeJankoMode={fadeJankoMode}
                showKeyLabels={showKeyLabels}
                leftNoteColor={leftNoteColor}
                rightNoteColor={rightNoteColor}
                boardColor={rightNoteColor}
                midiInputTranspose={midiInputTranspose}
                onNoteOn={handleNoteOn}
                onNoteOff={handleNoteOff}
              />
            </div>
          ) : (
            (touchscreenMode || !isPortrait) && (
              <div
                className={
                  touchscreenMode
                    ? 'w-full h-full flex items-center justify-between px-[2px]'
                    : 'absolute inset-x-[2px] bottom-[2px] z-20 flex items-end justify-between pointer-events-none'
                }
                style={
                  touchscreenMode
                    ? undefined
                    : {
                        top: 'calc(clamp(36px, calc(30vw / 6.5 - 4px), 64px) + 4px)',
                        containerType: 'size',
                      }
                }
              >
                <div className="z-20">
                  <WickiBoard
                    side="left"
                    fadeJankoMode={fadeJankoMode}
                    showKeyLabels={showKeyLabels}
                    leftNoteColor={leftNoteColor}
                    rightNoteColor={rightNoteColor}
                    boardColor={leftNoteColor}
                    midiInputTranspose={midiInputTranspose}
                    maximized={touchscreenMode}
                    onNoteOn={handleNoteOn}
                    onNoteOff={handleNoteOff}
                  />
                </div>

                <div className="z-20">
                  <WickiBoard
                    side="right"
                    fadeJankoMode={fadeJankoMode}
                    showKeyLabels={showKeyLabels}
                    leftNoteColor={leftNoteColor}
                    rightNoteColor={rightNoteColor}
                    boardColor={rightNoteColor}
                    midiInputTranspose={midiInputTranspose}
                    maximized={touchscreenMode}
                    onNoteOn={handleNoteOn}
                    onNoteOff={handleNoteOff}
                  />
                </div>
              </div>
            )
          )}
      </div>

      {/* Jankó Piano */}
      {!touchscreenMode && !portraitMode && !isPortrait && (
        <PianoKeyboard
          mobileMode={portraitMode}
          showKeyLabels={showKeyLabels}
          leftNoteColor={leftNoteColor}
          rightNoteColor={rightNoteColor}
          jankoTranspose={jankoTranspose}
          midiInputTranspose={midiInputTranspose}
          onNoteOn={handleNoteOn}
          onNoteOff={handleNoteOff}
        />
      )}
    </main>
  );
}
