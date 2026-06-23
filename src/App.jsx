import { useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Moon,
  Music,
  Pause,
  Play,
  Sun,
  Timer,
  Volume2,
} from "lucide-react";

const signatures = ["2/4", "3/4", "4/4", "5/4", "6/8", "7/8", "9/8", "12/8"];

const subdivisions = [
  { id: "quarter", label: "Quarter", glyph: "\u2669", durationBeats: 1 },
  { id: "eighth", label: "Eighth", glyph: "\u266A", durationBeats: 0.5 },
  { id: "sixteenth", label: "Sixteenth", glyph: "\u266C", durationBeats: 0.25 },
  { id: "triplet", label: "Triplet", glyph: "\u266A\u00B3", durationBeats: 1 / 3 },
  { id: "eighthTriplet", label: "8th Triplet", glyph: "\u266C\u00B3", durationBeats: 1 / 6 },
  { id: "dotted", label: "Dotted", glyph: "\u2669.", durationBeats: 1.5 },
  { id: "rest", label: "Rest", glyph: "z", durationBeats: 1, silent: true },
];

const sounds = [
  { id: "wood", label: "Wood" },
  { id: "click", label: "Click" },
  { id: "bell", label: "Bell" },
  { id: "soft", label: "Soft" },
];

const modes = [
  { id: "normal", label: "Normal" },
  { id: "countin", label: "Count-in" },
  { id: "timer", label: "Timer" },
  { id: "trainer", label: "Speed Trainer" },
  { id: "gap", label: "Gap Click" },
];

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function parseSignature(signature) {
  const [top, bottom] = signature.split("/").map(Number);
  return { beats: top, unit: bottom };
}

function createAccentPattern(beats) {
  return Array.from({ length: beats }, (_, index) => (index === 0 ? "accent" : "normal"));
}

function formatTime(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(" : ");
}

function getInitialTheme() {
  if (typeof window === "undefined") {
    return "light";
  }

  const storedTheme = window.localStorage.getItem("metronome-theme");
  if (storedTheme === "light" || storedTheme === "dark") {
    return storedTheme;
  }

  return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
}

function App() {
  const [bpm, setBpm] = useState(72);
  const [isPlaying, setIsPlaying] = useState(false);
  const [signature, setSignature] = useState("4/4");
  const [subdivision, setSubdivision] = useState("quarter");
  const [accents, setAccents] = useState(() => createAccentPattern(4));
  const [activeBeat, setActiveBeat] = useState(-1);
  const [pulseCount, setPulseCount] = useState(0);
  const [lastPulseSilent, setLastPulseSilent] = useState(false);
  const [sound, setSound] = useState("wood");
  const [volume, setVolume] = useState(0.7);
  const [mode, setMode] = useState("normal");
  const [countInBars, setCountInBars] = useState(1);
  const [timerDuration, setTimerDuration] = useState(300);
  const [remainingTime, setRemainingTime] = useState(300);
  const [trainerEnabled, setTrainerEnabled] = useState(false);
  const [trainerStart, setTrainerStart] = useState(80);
  const [trainerEnd, setTrainerEnd] = useState(120);
  const [trainerStep, setTrainerStep] = useState(2);
  const [trainerEvery, setTrainerEvery] = useState(8);
  const [gapEnabled, setGapEnabled] = useState(false);
  const [gapPlay, setGapPlay] = useState(4);
  const [gapRest, setGapRest] = useState(2);
  const [theme, setTheme] = useState(getInitialTheme);

  const audioContextRef = useRef(null);
  const schedulerRef = useRef(null);
  const nextNoteTimeRef = useRef(0);
  const beatPositionRef = useRef(0);
  const barCountRef = useRef(0);
  const countInRemainingRef = useRef(0);
  const visualTimersRef = useRef([]);
  const tapTimesRef = useRef([]);
  const settingsRef = useRef({});

  const signatureParts = useMemo(() => parseSignature(signature), [signature]);
  const currentSubdivision = useMemo(
    () => subdivisions.find((item) => item.id === subdivision) ?? subdivisions[0],
    [subdivision]
  );

  useEffect(() => {
    settingsRef.current = {
      bpm,
      signature,
      subdivision,
      accents,
      sound,
      volume,
      mode,
      countInBars,
      timerDuration,
      trainerEnabled,
      trainerStart,
      trainerEnd,
      trainerStep,
      trainerEvery,
      gapEnabled,
      gapPlay,
      gapRest,
    };
  });

  useEffect(() => {
    return () => {
      window.clearInterval(schedulerRef.current);
      clearVisualTimers();
      audioContextRef.current?.close();
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    window.localStorage.setItem("metronome-theme", theme);
  }, [theme]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.code !== "Space" || event.target.matches("input, select, button")) {
        return;
      }

      event.preventDefault();
      togglePlayback();
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  useEffect(() => {
    if (!isPlaying || mode !== "timer") {
      return undefined;
    }

    const timerId = window.setInterval(() => {
      setRemainingTime((current) => {
        if (current <= 1) {
          stopMetronome();
          return 0;
        }

        return current - 1;
      });
    }, 1000);

    return () => window.clearInterval(timerId);
  }, [isPlaying, mode]);

  function clearVisualTimers() {
    visualTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    visualTimersRef.current = [];
  }

  function setTempo(value) {
    const nextBpm = clamp(Math.round(Number(value)), 30, 240);
    setBpm(nextBpm);
    settingsRef.current.bpm = nextBpm;
  }

  function updateSignature(nextSignature) {
    const { beats } = parseSignature(nextSignature);
    setSignature(nextSignature);
    setAccents(createAccentPattern(beats));
    setActiveBeat(-1);
  }

  function cycleAccent(index) {
    const order = ["accent", "normal", "mute"];
    setAccents((current) =>
      current.map((state, beatIndex) =>
        beatIndex === index ? order[(order.indexOf(state) + 1) % order.length] : state
      )
    );
  }

  function resetAccents() {
    setAccents(createAccentPattern(signatureParts.beats));
  }

  async function ensureAudioContext() {
    const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextConstructor) {
      return null;
    }

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContextConstructor();
    }

    if (audioContextRef.current.state === "suspended") {
      await audioContextRef.current.resume();
    }

    return audioContextRef.current;
  }

  async function startMetronome() {
    clearVisualTimers();

    const nextSettings = settingsRef.current;
    if (nextSettings.mode === "trainer" || nextSettings.trainerEnabled) {
      setTempo(nextSettings.trainerStart);
    }

    if (nextSettings.mode === "timer") {
      setRemainingTime(nextSettings.timerDuration);
    }

    beatPositionRef.current = 0;
    barCountRef.current = 0;
    countInRemainingRef.current = nextSettings.mode === "countin" ? nextSettings.countInBars : 0;
    setIsPlaying(true);

    let context = null;
    try {
      context = await ensureAudioContext();
    } catch {
      audioContextRef.current = null;
    }

    nextNoteTimeRef.current = (context?.currentTime ?? performance.now() / 1000) + 0.06;
    schedulerRef.current = window.setInterval(scheduleAhead, 25);
  }

  function stopMetronome() {
    window.clearInterval(schedulerRef.current);
    schedulerRef.current = null;
    clearVisualTimers();
    setIsPlaying(false);
    setActiveBeat(-1);
    setLastPulseSilent(false);
  }

  function togglePlayback() {
    if (isPlaying) {
      stopMetronome();
      return;
    }

    startMetronome();
  }

  function scheduleAhead() {
    const context = audioContextRef.current;
    const currentTime = context?.currentTime ?? performance.now() / 1000;

    while (nextNoteTimeRef.current < currentTime + 0.12) {
      const settings = settingsRef.current;
      const signatureInfo = parseSignature(settings.signature);
      const sub = subdivisions.find((item) => item.id === settings.subdivision) ?? subdivisions[0];
      const beatPosition = beatPositionRef.current;
      const beatIndex = Math.floor(beatPosition) % signatureInfo.beats;
      const beatProgress = beatPosition - Math.floor(beatPosition);
      const onBeat = beatProgress < 0.001 || 1 - beatProgress < 0.001;
      const accentState = settings.accents[beatIndex] ?? "normal";
      const isMutedBeat = accentState === "mute";
      const isAccentBeat = accentState === "accent" && onBeat;
      const isCountIn = countInRemainingRef.current > 0;
      const isGapSilent = shouldSilenceForGap(settings);
      const isRest = sub.silent || isMutedBeat || isGapSilent;
      const scheduledSound = isCountIn ? "click" : settings.sound;

      if (context) {
        playTick(context, {
          time: nextNoteTimeRef.current,
          sound: scheduledSound,
          volume: settings.volume,
          accent: isAccentBeat || isCountIn,
          secondary: !onBeat,
          silent: isRest,
        });
      }

      scheduleVisual(currentTime, nextNoteTimeRef.current, beatIndex, isRest);
      advancePosition(settings, sub, signatureInfo);
    }
  }

  function shouldSilenceForGap(settings) {
    if (settings.mode !== "gap" && !settings.gapEnabled) {
      return false;
    }

    const playBars = Number(settings.gapPlay);
    const restBars = Number(settings.gapRest);
    const cycle = playBars + restBars;
    return barCountRef.current % cycle >= playBars;
  }

  function advancePosition(settings, sub, signatureInfo) {
    const secondsPerBeat = 60 / settings.bpm;
    nextNoteTimeRef.current += secondsPerBeat * sub.durationBeats;
    beatPositionRef.current += sub.durationBeats;

    while (beatPositionRef.current >= signatureInfo.beats) {
      beatPositionRef.current -= signatureInfo.beats;
      barCountRef.current += 1;

      if (countInRemainingRef.current > 0) {
        countInRemainingRef.current -= 1;
      }

      if (settings.mode === "trainer" || settings.trainerEnabled) {
        maybeTrainSpeed(settings);
      }
    }
  }

  function maybeTrainSpeed(settings) {
    if (barCountRef.current === 0 || barCountRef.current % Number(settings.trainerEvery) !== 0) {
      return;
    }

    setBpm((current) => {
      const direction = settings.trainerEnd >= settings.trainerStart ? 1 : -1;
      const candidate = current + Number(settings.trainerStep) * direction;
      const next = direction > 0 ? Math.min(candidate, settings.trainerEnd) : Math.max(candidate, settings.trainerEnd);
      settingsRef.current.bpm = next;
      return next;
    });
  }

  function scheduleVisual(currentTime, time, beatIndex, silent) {
    const delay = Math.max(0, (time - currentTime) * 1000);
    const timerId = window.setTimeout(() => {
      setActiveBeat(beatIndex);
      setLastPulseSilent(silent);
      setPulseCount((count) => count + 1);
    }, delay);

    visualTimersRef.current.push(timerId);
  }

  function playTick(context, options) {
    if (options.silent || options.volume <= 0) {
      return;
    }

    const gain = context.createGain();
    const filter = context.createBiquadFilter();
    const oscillator = context.createOscillator();
    const baseVolume = options.accent ? 0.9 : options.secondary ? 0.28 : 0.58;
    const duration = getSoundDuration(options.sound, options.accent);

    filter.type = options.sound === "wood" ? "bandpass" : "lowpass";
    filter.frequency.setValueAtTime(options.sound === "bell" ? 2600 : 1300, options.time);
    filter.Q.setValueAtTime(options.sound === "wood" ? 10 : 1.2, options.time);

    oscillator.type = getOscillatorType(options.sound);
    oscillator.frequency.setValueAtTime(getFrequency(options.sound, options.accent, options.secondary), options.time);

    gain.gain.setValueAtTime(0.0001, options.time);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, options.volume * baseVolume), options.time + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, options.time + duration);

    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    oscillator.start(options.time);
    oscillator.stop(options.time + duration + 0.02);

    if (options.sound === "wood") {
      playWoodNoise(context, options.time, options.volume, options.accent);
    }
  }

  function playWoodNoise(context, time, volumeValue, accent) {
    const sampleRate = context.sampleRate;
    const buffer = context.createBuffer(1, sampleRate * 0.035, sampleRate);
    const data = buffer.getChannelData(0);

    for (let index = 0; index < data.length; index += 1) {
      data[index] = (Math.random() * 2 - 1) * (1 - index / data.length);
    }

    const source = context.createBufferSource();
    const gain = context.createGain();
    const filter = context.createBiquadFilter();

    filter.type = "highpass";
    filter.frequency.value = accent ? 900 : 650;
    gain.gain.setValueAtTime(volumeValue * (accent ? 0.14 : 0.09), time);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.035);

    source.buffer = buffer;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    source.start(time);
  }

  function getOscillatorType(soundId) {
    if (soundId === "bell") return "sine";
    if (soundId === "soft") return "triangle";
    if (soundId === "click") return "square";
    return "triangle";
  }

  function getFrequency(soundId, accent, secondary) {
    const frequencyMap = {
      wood: accent ? 920 : secondary ? 420 : 620,
      click: accent ? 1640 : secondary ? 780 : 1040,
      bell: accent ? 1760 : secondary ? 880 : 1320,
      soft: accent ? 720 : secondary ? 360 : 520,
    };

    return frequencyMap[soundId] ?? frequencyMap.wood;
  }

  function getSoundDuration(soundId, accent) {
    if (soundId === "bell") return accent ? 0.18 : 0.12;
    if (soundId === "soft") return 0.09;
    if (soundId === "click") return 0.035;
    return 0.055;
  }

  function tapTempo() {
    const now = performance.now();
    const recentTaps = [...tapTimesRef.current.filter((time) => now - time < 2200), now].slice(-6);
    tapTimesRef.current = recentTaps;

    if (recentTaps.length < 2) {
      return;
    }

    const intervals = recentTaps.slice(1).map((time, index) => time - recentTaps[index]);
    const average = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
    setTempo(60000 / average);
  }

  const statusText = `${currentSubdivision.label} / ${signature}`;
  const playLabel = isPlaying ? "Pause metronome" : "Start metronome";
  const activeModeLabel = modes.find((item) => item.id === mode)?.label ?? "Normal";
  const ThemeIcon = theme === "dark" ? Sun : Moon;
  const nextThemeLabel = theme === "dark" ? "Light" : "Dark";
  const tempoRangeFill = `${((bpm - 30) / 210) * 100}%`;
  const volumeRangeFill = `${volume * 100}%`;

  return (
    <>
      <div className="paper-grain" aria-hidden="true" />
      <main className={`app-shell ${isPlaying ? "is-playing" : ""}`}>
        <header className="top-bar">
          <a className="brand" href="#main">
            <span className="brand-mark" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            <span>Metronome</span>
          </a>

          <div className="top-actions">
            <span className="status-pill" aria-live="polite">
              {isPlaying ? statusText : activeModeLabel}
            </span>
            <button
              className="theme-button"
              type="button"
              onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
              aria-label={`Switch to ${nextThemeLabel.toLowerCase()} mode`}
              aria-pressed={theme === "dark"}
            >
              <ThemeIcon size={18} strokeWidth={1.7} />
              <span>{nextThemeLabel}</span>
            </button>
          </div>
        </header>

        <section className="workspace">
          <section className="tempo-panel" id="main" aria-label="Metronome controls">
            <div className="tempo-readout" aria-live="polite">
              <output>{bpm}</output>
              <span>BPM</span>
            </div>

            <button className="tap-button" type="button" onClick={tapTempo}>
              <Music size={15} strokeWidth={1.7} />
              <span>Tap tempo</span>
            </button>

            <div className="pulse-field" aria-hidden="true">
              <div
                key={pulseCount}
                className={`pulse-line ${isPlaying ? "active" : ""} ${lastPulseSilent ? "silent" : ""}`}
              />
              <span>{isPlaying ? statusText : "Ready"}</span>
            </div>

            <div className="transport-row" aria-label="Tempo step controls">
              <button className="step-button" type="button" onClick={() => setTempo(bpm - 5)}>
                -5
              </button>
              <button className="step-button" type="button" onClick={() => setTempo(bpm - 1)}>
                -1
              </button>
              <button className="play-button" type="button" onClick={togglePlayback} aria-label={playLabel}>
                {isPlaying ? <Pause size={34} fill="currentColor" /> : <Play size={36} fill="currentColor" />}
              </button>
              <button className="step-button" type="button" onClick={() => setTempo(bpm + 1)}>
                +1
              </button>
              <button className="step-button" type="button" onClick={() => setTempo(bpm + 5)}>
                +5
              </button>
            </div>

            <label className="tempo-range">
              <span>Tempo</span>
              <input
                type="range"
                min="30"
                max="240"
                value={bpm}
                style={{ "--range-fill": tempoRangeFill }}
                onChange={(event) => setTempo(event.target.value)}
              />
            </label>
          </section>

          <section className="control-grid">
            <article className="panel time-panel" id="settings">
              <div className="panel-head">
                <span>Signature</span>
                <label className="chevron-button signature-control" aria-label="Open time signature options">
                  <select value={signature} onChange={(event) => updateSignature(event.target.value)}>
                    {signatures.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={17} strokeWidth={1.5} />
                </label>
              </div>

              <div className="signature-display">
                <span>{signatureParts.beats}</span>
                <span>/</span>
                <span>{signatureParts.unit}</span>
              </div>

              <div className="chip-row" aria-label="Time signature">
                {signatures.map((item) => (
                  <button
                    className={`chip ${signature === item ? "active" : ""}`}
                    type="button"
                    key={item}
                    onClick={() => updateSignature(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </article>

            <article className="panel subdivision-panel">
              <div className="panel-head">
                <span>Subdivision</span>
              </div>

              <div className="note-grid" aria-label="Subdivision">
                {subdivisions.map((item) => (
                  <button
                    className={`note-option ${subdivision === item.id ? "active" : ""}`}
                    type="button"
                    key={item.id}
                    onClick={() => setSubdivision(item.id)}
                  >
                    <span className="note-symbol">{item.glyph}</span>
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </article>

            <article className="panel accent-panel">
              <div className="panel-head">
                <span>Accents</span>
                <button className="text-button" type="button" onClick={resetAccents}>
                  Reset
                </button>
              </div>

              <div className="accent-row" aria-label="Accent pattern">
                {accents.map((accent, index) => (
                  <button
                    className={`accent-dot ${accent} ${activeBeat === index ? "current" : ""}`}
                    type="button"
                    key={`${signature}-${index}`}
                    onClick={() => cycleAccent(index)}
                    aria-label={`Beat ${index + 1}: ${accent}`}
                  >
                    <span />
                    <small>{index + 1}</small>
                  </button>
                ))}
              </div>

              <div className="legend">
                <span>
                  <b className="dot accent" />
                  Accent
                </span>
                <span>
                  <b className="dot normal" />
                  Normal
                </span>
                <span>
                  <b className="dot mute" />
                  Mute
                </span>
              </div>
            </article>

            <article className="panel sound-panel" id="sound">
              <div className="panel-head">
                <span>Sound</span>
              </div>

              <div className="sound-select">
                <span className="wood-icon" aria-hidden="true" />
                <label className="sr-only" htmlFor="soundSelect">
                  Sound
                </label>
                <select id="soundSelect" value={sound} onChange={(event) => setSound(event.target.value)}>
                  {sounds.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="volume-control">
                <span>Volume</span>
                <Volume2 size={18} strokeWidth={1.5} />
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={volume}
                  style={{ "--range-fill": volumeRangeFill }}
                  onChange={(event) => setVolume(Number(event.target.value))}
                />
                <output>{Math.round(volume * 100)}%</output>
              </label>
            </article>
          </section>

          <section className="practice-dock" id="practice">
            <div className="section-head">
              <span>Practice</span>
              <Timer size={18} strokeWidth={1.6} />
            </div>

            <div className="practice-grid">
              <article className="practice-card">
                <span className="small-label">Mode</span>
                <div className="stacked-options">
                  {modes.map((item) => (
                    <button
                      className={`list-option ${mode === item.id ? "active" : ""}`}
                      type="button"
                      key={item.id}
                      onClick={() => setMode(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </article>

              <article className="practice-card">
                <span className="small-label">Count-in</span>
                <div className="stacked-options">
                  {[1, 2, 4, 8].map((bars) => (
                    <button
                      className={`list-option ${countInBars === bars ? "active" : ""}`}
                      type="button"
                      key={bars}
                      onClick={() => setCountInBars(bars)}
                    >
                      {bars} {bars === 1 ? "Bar" : "Bars"}
                    </button>
                  ))}
                </div>
              </article>

              <article className="practice-card timer-card">
                <div className="practice-head">
                  <span className="small-label">Timer</span>
                  <Timer size={17} strokeWidth={1.5} />
                </div>
                <output className="timer-output">{formatTime(mode === "timer" && isPlaying ? remainingTime : timerDuration)}</output>
                <div className="timer-presets">
                  {[300, 600, 1200, 1800].map((seconds) => (
                    <button
                      className={`chip ${timerDuration === seconds ? "active" : ""}`}
                      type="button"
                      key={seconds}
                      onClick={() => {
                        setTimerDuration(seconds);
                        setRemainingTime(seconds);
                      }}
                    >
                      {seconds / 60} min
                    </button>
                  ))}
                </div>
              </article>

              <article className="practice-card trainer-card">
                <div className="practice-head">
                  <span className="small-label">Speed Trainer</span>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={trainerEnabled}
                      onChange={(event) => setTrainerEnabled(event.target.checked)}
                    />
                    <span />
                  </label>
                </div>

                <CompactNumber label="Start BPM" value={trainerStart} onChange={setTrainerStart} />
                <CompactNumber label="End BPM" value={trainerEnd} onChange={setTrainerEnd} />
                <CompactNumber label="Increase" value={trainerStep} onChange={setTrainerStep} min={1} max={20} />
                <label className="compact-field">
                  <span>Every</span>
                  <select value={trainerEvery} onChange={(event) => setTrainerEvery(Number(event.target.value))}>
                    <option value="4">4 Bars</option>
                    <option value="8">8 Bars</option>
                    <option value="16">16 Bars</option>
                  </select>
                </label>
              </article>

              <article className="practice-card gap-card">
                <div className="practice-head">
                  <span className="small-label">Gap Click</span>
                  <label className="switch">
                    <input type="checkbox" checked={gapEnabled} onChange={(event) => setGapEnabled(event.target.checked)} />
                    <span />
                  </label>
                </div>

                <label className="compact-field">
                  <span>Play</span>
                  <select value={gapPlay} onChange={(event) => setGapPlay(Number(event.target.value))}>
                    <option value="2">2 Bars</option>
                    <option value="4">4 Bars</option>
                    <option value="8">8 Bars</option>
                  </select>
                </label>
                <label className="compact-field">
                  <span>Rest</span>
                  <select value={gapRest} onChange={(event) => setGapRest(Number(event.target.value))}>
                    <option value="1">1 Bar</option>
                    <option value="2">2 Bars</option>
                    <option value="4">4 Bars</option>
                  </select>
                </label>
              </article>
            </div>

          </section>
        </section>
      </main>

    </>
  );
}

function CompactNumber({ label, value, onChange, min = 30, max = 240 }) {
  return (
    <label className="compact-field">
      <span>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(event) => onChange(clamp(Number(event.target.value), min, max))}
      />
    </label>
  );
}

export default App;
