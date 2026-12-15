import { useEffect, useState } from 'react';
import { Video, Play, Pause, Download, Film, Clock, Volume2, VolumeX } from 'lucide-react';
import { apiFetch } from '../../lib/api';

interface ContentPackage {
  id: string;
  title: string;
  platform: string;
  format: string;
  scriptText: string;
  thumbnailSvg: string | null;
  subtitlesSrt: string | null;
}

interface Scene {
  index: number;
  label: string;
  narration: string;
  durationSec: number;
}

function parseScenes(scriptText: string): Scene[] {
  const lines = scriptText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.map((line, i) => ({
    index: i + 1,
    label: `Scene ${i + 1}`,
    narration: line,
    durationSec: 5,
  }));
}

export function VideoCreationPage() {
  const [packages, setPackages] = useState<ContentPackage[]>([]);
  const [selected, setSelected] = useState<ContentPackage | null>(null);
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [aspect, setAspect] = useState<'9:16' | '16:9' | '1:1'>('9:16');
  const [playing, setPlaying] = useState(false);
  const [activeSceneIdx, setActiveSceneIdx] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speechRate, setSpeechRate] = useState(1);

  useEffect(() => {
    apiFetch<{ packages: ContentPackage[] }>('/studio/packages')
      .then((res) => {
        setPackages(res.packages);
        if (res.packages.length > 0) {
          setSelected(res.packages[0]);
          setScenes(parseScenes(res.packages[0].scriptText));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!playing || scenes.length === 0) {
      window.speechSynthesis?.cancel();
      return;
    }
    if (voiceEnabled && 'speechSynthesis' in window && scenes[activeSceneIdx]) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(scenes[activeSceneIdx].narration);
      utter.rate = speechRate;
      window.speechSynthesis.speak(utter);
    }
    const timer = setInterval(() => {
      setActiveSceneIdx((prev) => {
        if (prev + 1 >= scenes.length) {
          setPlaying(false);
          window.speechSynthesis?.cancel();
          return 0;
        }
        return prev + 1;
      });
    }, 4000);
    return () => {
      clearInterval(timer);
      window.speechSynthesis?.cancel();
    };
  }, [playing, activeSceneIdx, scenes.length, voiceEnabled, speechRate]);

  const totalDuration = scenes.reduce((s, sc) => s + sc.durationSec, 0);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Video className="h-6 w-6 text-indigo-600" />
            Video Creation &amp; Storyboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Convert Content Studio scripts into scene-by-scene video projects with live subtitle preview.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(['9:16', '16:9', '1:1'] as const).map((r) => (
            <button
              key={r}
              onClick={() => setAspect(r)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border ${
                aspect === r
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {packages.length === 0 ? (
        <div className="p-12 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center">
          <Film className="h-9 w-9 text-indigo-500 mx-auto mb-2" />
          <h3 className="text-base font-semibold text-slate-900 dark:text-white">No scripts available yet</h3>
          <p className="text-sm text-slate-500 mt-1">
            Generate a content package in <strong>Content Studio</strong> first to assemble a video storyboard.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Project Selector & Scenes */}
          <div className="lg:col-span-7 space-y-4">
            <select
              value={selected?.id || ''}
              onChange={(e) => {
                const pkg = packages.find((p) => p.id === e.target.value) || null;
                setSelected(pkg);
                setScenes(pkg ? parseScenes(pkg.scriptText) : []);
                setActiveSceneIdx(0);
                setPlaying(false);
              }}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.platform})
                </option>
              ))}
            </select>

            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span className="font-semibold uppercase">Storyboard Scenes ({scenes.length})</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> Est. {totalDuration}s
                </span>
              </div>
              <div className="space-y-2 max-h-[420px] overflow-y-auto">
                {scenes.map((sc, idx) => (
                  <div
                    key={sc.index}
                    onClick={() => setActiveSceneIdx(idx)}
                    className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                      activeSceneIdx === idx
                        ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-medium mb-1">
                      <span className="text-indigo-600">{sc.label}</span>
                      <span className="text-slate-400">{sc.durationSec}s</span>
                    </div>
                    <p className="text-sm text-slate-700 dark:text-slate-300">{sc.narration}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right: Live Video Storyboard Player */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col items-center gap-4">
              <div
                className={`w-full rounded-xl bg-gradient-to-br from-slate-900 to-indigo-950 text-white p-6 flex flex-col justify-between items-center text-center relative overflow-hidden ${
                  aspect === '9:16'
                    ? 'max-w-[260px] aspect-[9/16]'
                    : aspect === '1:1'
                      ? 'max-w-[340px] aspect-square'
                      : 'aspect-video'
                }`}
              >
                <div className="text-[11px] uppercase tracking-wider text-indigo-300">
                  {selected?.platform} · Scene {activeSceneIdx + 1}/{scenes.length || 1}
                </div>
                <div className="text-sm sm:text-base font-semibold leading-snug px-2">
                  {scenes[activeSceneIdx]?.narration || selected?.title}
                </div>
                <div className="px-3 py-1 rounded bg-black/50 text-[11px] text-amber-300">
                  [Subtitles ON]
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full justify-center">
                <button
                  onClick={() => setPlaying(!playing)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  {playing ? 'Pause Preview' : 'Play Storyboard'}
                </button>
                <button
                  onClick={() => setVoiceEnabled(!voiceEnabled)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                  title="Toggle AI Voiceover"
                >
                  {voiceEnabled ? <Volume2 className="h-3.5 w-3.5 text-indigo-600" /> : <VolumeX className="h-3.5 w-3.5 text-slate-400" />}
                  {voiceEnabled ? 'Voice ON' : 'Muted'}
                </button>
                <select
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="px-2 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value={0.85}>0.85x</option>
                  <option value={1}>1.0x</option>
                  <option value={1.25}>1.25x</option>
                </select>
                {selected?.subtitlesSrt && (
                  <a
                    href={`/api/studio/packages/${selected.id}/subtitles.srt`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    <Download className="h-3.5 w-3.5" /> .SRT
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
