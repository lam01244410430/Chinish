import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { glyphHighlight, playSpeech, speak, stopSpeech, voicesReady, type PlaybackHandle, type PlaybackState } from "@/lib/speech";

type TestUtterance = {
  text: string;
  rate: number;
  voice: SpeechSynthesisVoice | null;
  lang: string;
  onstart: (() => void) | null;
  onboundary: ((event: { charIndex: number; charLength: number }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

describe("speech playback", () => {
  let utterances: TestUtterance[];
  let handles: PlaybackHandle[];
  let cancel: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    utterances = [];
    handles = [];
    cancel = vi.fn();
    class Utterance implements TestUtterance {
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;
      lang = "";
      onstart: (() => void) | null = null;
      onboundary: TestUtterance["onboundary"] = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    vi.stubGlobal("window", {
      speechSynthesis: {
        getVoices: () => [{ lang: "zh-CN" }],
        cancel,
        speak: (utterance: TestUtterance) => utterances.push(utterance),
      },
    });
    vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
  });

  afterEach(() => {
    for (const handle of handles.reverse()) handle.stop();
    vi.unstubAllGlobals();
  });

  const play = (text: string, onState: (state: PlaybackState) => void = () => {}) => {
    const handle = playSpeech(text, 1, onState);
    if (handle) handles.push(handle);
    return handle;
  };

  it("highlights no glyphs while idle and every glyph for an unknown range", () => {
    expect(glyphHighlight("你好", { status: "idle" })).toEqual([
      { text: "你", active: false }, { text: "好", active: false },
    ]);
    expect(glyphHighlight("你好", { status: "playing", range: null }).every((g) => g.active)).toBe(true);
  });

  it("highlights single and multi-glyph ranges by UTF-16 offsets", () => {
    const state = (start: number, end: number): PlaybackState => ({ status: "playing", range: { start, end } });
    expect(glyphHighlight("你好", state(1, 2))).toEqual([
      { text: "你", active: false }, { text: "好", active: true },
    ]);
    expect(glyphHighlight("你好呀", state(0, 2)).map((g) => g.active)).toEqual([true, true, false]);
    expect(glyphHighlight("只只", state(1, 2)).map((g) => g.active)).toEqual([false, true]);
    expect(glyphHighlight("𠀀好", state(0, 2))).toEqual([
      { text: "𠀀", active: true }, { text: "好", active: false },
    ]);
  });

  it("notifies the previous owner synchronously and ignores its late events", () => {
    const firstStates: PlaybackState[] = [];
    const first = play("你好", (state) => firstStates.push(state));
    const oldUtterance = utterances[0]!;
    oldUtterance.onstart?.();
    const secondStates: PlaybackState[] = [];
    play("再见", (state) => secondStates.push(state));
    expect(firstStates.at(-1)).toEqual({ status: "idle" });
    oldUtterance.onboundary?.({ charIndex: 0, charLength: 1 });
    oldUtterance.onend?.();
    expect(firstStates).toHaveLength(2);
    utterances[1]!.onstart?.();
    expect(secondStates.at(-1)).toEqual({ status: "playing", range: null });
    expect(first).not.toBeNull();
  });

  it("does not let a stale handle stop the current utterance", () => {
    const first = play("一");
    const secondStates: PlaybackState[] = [];
    const second = play("二", (state) => secondStates.push(state));
    const cancelCount = cancel.mock.calls.length;
    first?.stop();
    expect(cancel).toHaveBeenCalledTimes(cancelCount);
    expect(secondStates).toEqual([]);
    second?.stop();
    expect(secondStates.at(-1)).toEqual({ status: "idle" });
  });

  it("uses a whole-utterance cue for invalid boundaries and clears at end or error", () => {
    const states: PlaybackState[] = [];
    play("你好", (state) => states.push(state));
    const utterance = utterances[0]!;
    utterance.onboundary?.({ charIndex: 2, charLength: 1 });
    expect(states.at(-1)).toEqual({ status: "playing", range: null });
    utterance.onboundary?.({ charIndex: 0, charLength: 0 });
    expect(states.at(-1)).toEqual({ status: "playing", range: null });
    utterance.onerror?.();
    expect(states.at(-1)).toEqual({ status: "idle" });
  });

  it("keeps speak as a boolean wrapper that calls onStart once", () => {
    const onStart = vi.fn();
    expect(speak("你好", 1, onStart)).toBe(true);
    utterances[0]!.onstart?.();
    utterances[0]!.onboundary?.({ charIndex: 0, charLength: 1 });
    expect(onStart).toHaveBeenCalledTimes(1);
    utterances[0]!.onend?.();
  });

  it("returns null when no Mandarin voice is available", () => {
    window.speechSynthesis.getVoices = () => [];
    expect(playSpeech("你好", 1, vi.fn())).toBeNull();
    expect(utterances).toHaveLength(0);
  });
});

describe("Android speech playback", () => {
  type Event = { status: string; start?: number; end?: number };
  let events: Array<(event?: Event) => void>;
  let isAvailable: ReturnType<typeof vi.fn>;
  let nativeSpeak: ReturnType<typeof vi.fn>;
  let nativeStop: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    events = [];
    isAvailable = vi.fn(async () => ({ available: true }));
    nativeSpeak = vi.fn((_options: unknown, callback: (event?: Event) => void) => String(events.push(callback)));
    nativeStop = vi.fn(async () => {});
    vi.stubGlobal("window", {
      Capacitor: {
        getPlatform: () => "android",
        Plugins: { ChinishSpeech: { isAvailable, speak: nativeSpeak, stop: nativeStop } },
      },
    });
  });

  afterEach(() => {
    stopSpeech();
    vi.unstubAllGlobals();
  });

  it("finds the Android Mandarin voice without a browser speech API", async () => {
    await expect(voicesReady()).resolves.toBe(true);
    isAvailable.mockResolvedValue({ available: false });
    await expect(voicesReady()).resolves.toBe(false);
  });

  it("plays at the requested rate and highlights only the reported range", () => {
    const onState = vi.fn();
    expect(playSpeech("你好", 0.5, onState)).not.toBeNull();
    expect(nativeSpeak).toHaveBeenCalledWith({ text: "你好", rate: 0.5 }, expect.any(Function));
    expect(onState).not.toHaveBeenCalled();
    events[0]!({ status: "started" });
    events[0]!({ status: "range", start: 1, end: 2 });
    events[0]!({ status: "ended" });
    expect(onState.mock.calls).toEqual([
      [{ status: "playing", range: null }],
      [{ status: "playing", range: { start: 1, end: 2 } }],
      [{ status: "idle" }],
    ]);
  });

  it("counts an exam play at real start and not on a failed native request", () => {
    const heard = vi.fn();
    const unavailable = vi.fn();
    expect(speak("你好", 1, heard, unavailable)).toBe(true);
    expect(heard).not.toHaveBeenCalled();
    events[0]!({ status: "error" });
    expect(heard).not.toHaveBeenCalled();
    expect(unavailable).toHaveBeenCalledOnce();
    speak("你好", 1, heard, unavailable);
    events[1]!({ status: "started" });
    events[1]!({ status: "range", start: 0, end: 2 });
    expect(heard).toHaveBeenCalledOnce();
  });

  it("stops the correct native request and ignores late callbacks", () => {
    const first = playSpeech("一", 1, vi.fn());
    const onState = vi.fn();
    playSpeech("二", 1, onState);
    expect(nativeStop).toHaveBeenCalledWith({ id: "1" });
    first?.stop();
    events[0]!({ status: "started" });
    expect(onState).not.toHaveBeenCalled();
    stopSpeech();
    expect(nativeStop.mock.calls).toEqual([[{ id: "1" }], [{ id: "2" }]]);
    expect(onState).toHaveBeenCalledWith({ status: "idle" });
  });
});
