import React, { useState, useEffect, useRef } from 'react';
import {
  BioscienceAnalysisResult,
  MolecularRenderStyle,
  MolecularColorScheme,
  MusicTrackSpec,
  ImageStudioSpec,
  MapsGroundingResult,
  SearchGroundingResult,
  detectMultilingualSpeechAndText,
} from '../utils/multimodalSuite';
import {
  buildPhase3ArtifactUrl,
  formatPhase3OfflineError,
  submitAndPollPhase3Job,
  type Phase3OfflineErrorInfo,
} from '../utils/phase3MultimodalRuntime';
import {
  Dna,
  Music,
  Download,
  MapPin,
  Search,
  ExternalLink,
  Mic,
  MicOff,
  Volume2,
  X,
  Sparkles,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
} from 'lucide-react';

export const BioscienceLabCard: React.FC<{
  analysis: BioscienceAnalysisResult;
}> = ({ analysis }) => {
  const [renderStyle, setRenderStyle] = useState<MolecularRenderStyle>('cartoon');
  const [colorScheme, setColorScheme] = useState<MolecularColorScheme>('plddt');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;

    // Draw covalent bonds
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.lineWidth = renderStyle === 'stick' ? 3 : 1.5;
    for (const [aIdx, bIdx] of (analysis.bonds || []).slice(0, 80)) {
      const a = analysis.atoms?.[aIdx];
      const b = analysis.atoms?.[bIdx];
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(cx + a.x * 8, cy + a.y * 8);
      ctx.lineTo(cx + b.x * 8, cy + b.y * 8);
      ctx.stroke();
    }

    // Draw 3D atoms
    for (const atom of (analysis.atoms || []).slice(0, 90)) {
      const ax = cx + atom.x * 8;
      const ay = cy + atom.y * 8;
      const radius =
        renderStyle === 'sphere'
          ? 7
          : renderStyle === 'surface'
          ? 9
          : 4.5;
      ctx.fillStyle =
        colorScheme === 'plddt'
          ? atom.plddtScore >= 90
            ? '#38bdf8'
            : atom.plddtScore >= 70
            ? '#34d399'
            : '#fbbf24'
          : atom.isActiveSite
          ? '#f43f5e'
          : '#a78bfa';
      ctx.beginPath();
      ctx.arc(ax, ay, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [analysis, renderStyle, colorScheme]);

  return (
    <div
      data-testid="bioscience-lab-card"
      className="rounded-xl border border-emerald-500/30 bg-slate-900/90 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Dna className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-semibold text-emerald-300">
            3D Molecular & Genomic Structure Studio — {analysis.proteinName} ({analysis.pdbId})
          </span>
        </div>
        <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/30">
          UniProt: {analysis.uniprotAccession} · Mean pLDDT: {analysis.meanPlddtScore.toFixed(1)}
        </span>
      </div>

      <p className="text-xs text-slate-300 leading-relaxed">{analysis.plainEnglishSummary}</p>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {(['cartoon', 'stick', 'sphere', 'surface'] as MolecularRenderStyle[]).map((style) => (
          <button
            key={style}
            type="button"
            onClick={() => setRenderStyle(style)}
            className={`px-2.5 py-1 rounded font-mono text-[11px] border ${
              renderStyle === style
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
          >
            {style.toUpperCase()}
          </button>
        ))}
        {(['plddt', 'spectrum', 'element', 'active_site'] as MolecularColorScheme[]).map((scheme) => (
          <button
            key={scheme}
            type="button"
            onClick={() => setColorScheme(scheme)}
            className={`px-2.5 py-1 rounded font-mono text-[11px] border ${
              colorScheme === scheme
                ? 'bg-sky-500/20 text-sky-200 border-sky-500/50'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
          >
            Color: {scheme}
          </button>
        ))}
      </div>

      <canvas
        ref={canvasRef}
        width={640}
        height={240}
        className="w-full h-48 rounded-lg border border-slate-800 bg-slate-950"
      />
    </div>
  );
};

export const MusicSynthStudioCard: React.FC<{
  initialTrack: MusicTrackSpec;
}> = ({ initialTrack }) => {
  const [track, setTrack] = useState<MusicTrackSpec>(initialTrack);

  useEffect(() => {
    setTrack(initialTrack);
  }, [initialTrack]);

  const audioSrc = track.masterAudioUrl || track.wavDataUrl;

  return (
    <div
      data-testid="music-synth-studio-card"
      className="rounded-xl border border-violet-500/30 bg-slate-900/90 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Music className="w-4 h-4 text-violet-400" />
          <span className="text-sm font-semibold text-slate-100">{track.title}</span>
        </div>
        <span
          data-testid="musicgen-model-badge"
          className="px-2 py-0.5 rounded text-[11px] font-mono bg-violet-500/20 text-violet-200 border border-violet-500/40"
        >
          Local MusicGen · {track.durationSec}s WAV
        </span>
      </div>

      {audioSrc ? (
        <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3 space-y-2">
          <audio
            data-testid="model-generated-audio"
            controls
            src={audioSrc}
            className="w-full h-10"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
            <span className="truncate max-w-md">{track.prompt}</span>
            <a
              data-testid="download-musicgen-wav-btn"
              href={audioSrc}
              download={`${(track.id || 'panini-musicgen').replace(/[^a-zA-Z0-9_-]/g, '_')}.wav`}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-violet-500/20 text-violet-200 border border-violet-500/40 hover:bg-violet-500/30"
            >
              <Download className="w-3.5 h-3.5" />
              Download Music (.WAV)
            </a>
          </div>
        </div>
      ) : (
        <div
          data-testid="musicgen-audio-unavailable"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100"
        >
          No generated MusicGen audio artifact is available.
        </div>
      )}
    </div>
  );
};

export const ImageCreateAndEditCard: React.FC<{
  initialImageSpec: ImageStudioSpec;
}> = ({ initialImageSpec }) => {
  const [imageSpec, setImageSpec] = useState<ImageStudioSpec>(initialImageSpec);

  useEffect(() => {
    setImageSpec(initialImageSpec);
  }, [initialImageSpec]);

  const artifactSrc = imageSpec.renderedImageDataUrl || imageSpec.photographicPlateUrl || '';
  const downloadFilename = `${(imageSpec.prompt || 'panini-flux1-image')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)}.png`;

  return (
    <div
      data-testid="image-create-edit-card"
      className="rounded-xl border border-sky-500/30 bg-slate-900/90 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-sky-400" />
          <span className="text-xs font-semibold text-slate-100">
            Model-Generated Image (ComfyUI FLUX.1-schnell)
          </span>
        </div>
        <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-slate-800 text-slate-300">
          {imageSpec.modelUsed} · {imageSpec.resolution}
        </span>
      </div>

      {artifactSrc ? (
        <div className="space-y-1" data-testid="image-studio-generated-image-container">
          <div className="text-[10px] font-mono text-slate-400">
            ComfyUI artifact · {imageSpec.resolution}
          </div>
          <img
            src={artifactSrc}
            alt={imageSpec.prompt}
            data-testid="image-studio-generated-image"
            className="w-full max-h-[720px] object-contain rounded-lg border border-slate-700 bg-slate-950"
          />
        </div>
      ) : (
        <div
          data-testid="image-studio-no-generated-image"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100"
        >
          No model-generated image artifact is available for this result.
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-300">
          <span>Prompt: &ldquo;{imageSpec.prompt.slice(0, 64)}&rdquo;</span>
        </div>
        {artifactSrc && (
          <a
            data-testid="download-generated-image-png-btn"
            href={artifactSrc}
            download={downloadFilename}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-sky-500 text-slate-950 font-semibold hover:bg-sky-400"
          >
            <Download className="w-3.5 h-3.5" />
            Download generated PNG
          </a>
        )}
      </div>
    </div>
  );
};

export const SpatialMapsAndSearchCard: React.FC<{
  mapsGrounding?: MapsGroundingResult;
  searchGrounding?: SearchGroundingResult;
}> = ({ mapsGrounding, searchGrounding }) => {
  return (
    <div
      data-testid="spatial-maps-search-card"
      className="rounded-xl border border-sky-500/30 bg-slate-900/80 p-4 space-y-3 text-xs"
    >
      {mapsGrounding && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sky-300 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              Spatial Atlas Grounding — {mapsGrounding.primaryLocationName} (
              {mapsGrounding.regionOrCountry})
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              {mapsGrounding.centerLat.toFixed(4)}°N, {mapsGrounding.centerLng.toFixed(4)}°E
            </span>
          </div>
          <p className="text-slate-300">{mapsGrounding.spatialSummaryPlainEnglish}</p>
        </div>
      )}

      {searchGrounding && (
        <div className="space-y-1.5 pt-2 border-t border-slate-800">
          <div className="font-semibold text-emerald-300 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5" />
            Verified Search Index Grounding ({searchGrounding.modelUsed})
          </div>
          <p className="text-slate-300">{searchGrounding.synthesizedFactSummary}</p>
          <div className="space-y-1">
            {searchGrounding.citations.map((cit) => (
              <div
                key={cit.id}
                className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400 bg-slate-950/60 px-2.5 py-1 rounded"
              >
                <span className="truncate">
                  [{cit.domainOrSource}] {cit.title}
                </span>
                <a
                  href={cit.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sky-400 hover:underline inline-flex items-center gap-1 shrink-0"
                >
                  Source <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export const LiveVoiceConversationDrawer: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSendVoiceTurnToWorkspace: (voicePrompt: string) => void;
  enableMultilingual?: boolean;
  preferredChatModel?: string;
  ttsVoice?: string;
  ttsSpeed?: number;
}> = ({
  isOpen,
  onClose,
  onSendVoiceTurnToWorkspace,
  enableMultilingual = true,
  preferredChatModel,
  ttsVoice = 'af_heart',
  ttsSpeed = 1.0,
}) => {
  const [spokenInput, setSpokenInput] = useState<string>(
    'Summarize how VRAM eviction prevents GPU out-of-memory errors in local multimodal clusters.'
  );
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isRunningTurn, setIsRunningTurn] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [offlineError, setOfflineError] = useState<Phase3OfflineErrorInfo | null>(null);
  const [replyText, setReplyText] = useState<string>('');
  const [replyModel, setReplyModel] = useState<string>('');
  const [replyAudioUrl, setReplyAudioUrl] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  if (!isOpen) return null;

  const langDetection = detectMultilingualSpeechAndText(spokenInput);

  const runVoiceTurn = async (promptText: string) => {
    const cleanPrompt = promptText.trim();
    if (!cleanPrompt) return;
    setIsRunningTurn(true);
    setOfflineError(null);
    setReplyText('');
    setReplyAudioUrl(null);
    setStatusMessage('Querying local Ollama LLM for spoken response…');

    try {
      const chatRes = await fetch('/api/onprem/phase1/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          feature: 'chat',
          preferredModel: preferredChatModel || undefined,
          messages: [
            {
              role: 'system',
              content:
                'You are a concise, accurate voice assistant. Answer clearly in 2 to 4 plain sentences suitable for speech synthesis.',
            },
            { role: 'user', content: cleanPrompt },
          ],
        }),
      });
      const chatJson = (await chatRes.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        result?: { response?: string; model?: string };
      };
      if (!chatRes.ok || !chatJson.ok || !chatJson.result?.response) {
        throw new Error(
          chatJson.error || `Local Ollama voice reasoning returned HTTP ${chatRes.status}.`
        );
      }
      const answer = chatJson.result.response.trim();
      setReplyText(answer);
      setReplyModel(chatJson.result.model || preferredChatModel || 'local-ollama');

      setStatusMessage('Synthesizing speech via local Kokoro-82M worker…');
      const ttsJob = await submitAndPollPhase3Job({
        jobType: 'audio_kokoro_tts',
        payload: {
          text: answer.slice(0, 1200),
          voice: ttsVoice,
          speed: ttsSpeed,
        },
        waitForCompletion: true,
      });
      const artifactUrl =
        typeof ttsJob.result?.artifactUrl === 'string' && ttsJob.result.artifactUrl
          ? ttsJob.result.artifactUrl
          : buildPhase3ArtifactUrl(ttsJob.jobId);
      setReplyAudioUrl(artifactUrl);
      setStatusMessage(`Spoken reply synthesized via ${ttsJob.modelName} (Job ${ttsJob.jobId}).`);
    } catch (err) {
      setStatusMessage(null);
      setOfflineError(
        formatPhase3OfflineError(
          'TTS',
          err instanceof Error ? err.message : 'Local Ollama / Kokoro-82M voice pipeline unavailable.',
          'audio_kokoro_tts'
        )
      );
    } finally {
      setIsRunningTurn(false);
    }
  };

  const handleToggleMic = async () => {
    if (isTranscribing || isRunningTurn) return;
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      setIsTranscribing(true);
      setOfflineError(null);
      setStatusMessage('Transcribing microphone audio via local faster-whisper worker…');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setOfflineError(
        formatPhase3OfflineError(
          'STT',
          'Microphone capture is not supported in this browser.',
          'audio_whisper_stt'
        )
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) audioChunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (!blob.size) {
          setIsTranscribing(false);
          setStatusMessage(null);
          return;
        }
        try {
          const audioBase64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const res = String(reader.result || '');
              const idx = res.indexOf(',');
              if (idx < 0) reject(new Error('Failed to encode audio recording.'));
              else resolve(res.slice(idx + 1));
            };
            reader.onerror = () => reject(new Error('Could not read audio recording.'));
            reader.readAsDataURL(blob);
          });
          const sttJob = await submitAndPollPhase3Job({
            jobType: 'audio_whisper_stt',
            payload: { audioBase64 },
            waitForCompletion: true,
          });
          const transcript = String(sttJob.result?.transcript || '').trim();
          if (!transcript) {
            throw new Error('faster-whisper returned an empty transcript.');
          }
          setSpokenInput(transcript);
          setIsTranscribing(false);
          await runVoiceTurn(transcript);
        } catch (err) {
          setIsTranscribing(false);
          setStatusMessage(null);
          setOfflineError(
            formatPhase3OfflineError(
              'STT',
              err instanceof Error ? err.message : 'faster-whisper worker is unavailable.',
              'audio_whisper_stt'
            )
          );
        }
      };
      recorder.start();
      setIsRecording(true);
      setOfflineError(null);
      setStatusMessage('Listening from microphone… click Stop Mic when finished.');
    } catch (err) {
      setOfflineError(
        formatPhase3OfflineError(
          'STT',
          err instanceof Error ? err.message : 'Microphone permission denied or unavailable.',
          'audio_whisper_stt'
        )
      );
    }
  };

  return (
    <div
      data-testid="live-voice-conversation-drawer"
      className="rounded-xl border border-emerald-500/40 bg-slate-900/95 p-4 space-y-3 text-xs shadow-xl"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Mic className="w-4 h-4 text-emerald-400" />
          <span className="font-semibold text-emerald-300">
            Live Voice Duplex (faster-whisper STT → Local Ollama → Kokoro-82M TTS)
          </span>
        </div>
        <button
          type="button"
          aria-label="Close Live Voice Drawer"
          onClick={onClose}
          className="p-1 rounded hover:bg-slate-800 text-slate-400"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {enableMultilingual && (
        <div className="text-[11px] font-mono text-sky-300">
          Detected Language: {langDetection.detectedLanguageLabel} ({langDetection.speechSynthesisBcp47})
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <button
          type="button"
          data-testid="live-voice-mic-btn"
          onClick={handleToggleMic}
          disabled={isTranscribing || isRunningTurn}
          className={`px-3 py-2 rounded-lg font-semibold inline-flex items-center gap-1.5 whitespace-nowrap border ${
            isRecording
              ? 'border-rose-500 bg-rose-500/20 text-rose-200 animate-pulse'
              : 'border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
          } disabled:opacity-50`}
        >
          {isRecording ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
          <span>{isTranscribing ? 'Transcribing…' : isRecording ? 'Stop Mic' : 'Record Mic'}</span>
        </button>
        <input
          type="text"
          data-testid="off-the-hook-voice-input"
          value={spokenInput}
          onChange={(e) => setSpokenInput(e.target.value)}
          placeholder="Speak or type voice prompt for local Whisper → Ollama → Kokoro turn..."
          className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-slate-100"
        />
        <button
          type="button"
          data-testid="off-the-hook-build-usecase-btn"
          onClick={() => runVoiceTurn(spokenInput)}
          disabled={isRunningTurn || isTranscribing || !spokenInput.trim()}
          className="px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 font-semibold whitespace-nowrap disabled:opacity-50"
        >
          {isRunningTurn ? 'Running Voice Turn…' : 'Send Voice Turn'}
        </button>
        <button
          type="button"
          data-testid="live-voice-send-to-chat-btn"
          onClick={() => {
            if (spokenInput.trim()) onSendVoiceTurnToWorkspace(spokenInput.trim());
          }}
          disabled={!spokenInput.trim()}
          className="px-3 py-2 rounded-lg border border-slate-700 bg-slate-800 text-slate-200 font-semibold whitespace-nowrap hover:border-sky-500/50 disabled:opacity-50"
        >
          Send to Chat
        </button>
      </div>

      {statusMessage && (
        <div
          data-testid="live-voice-status"
          className="text-[11px] font-mono text-sky-300 flex items-center gap-1.5"
        >
          {isRunningTurn || isTranscribing ? (
            <RefreshCw className="w-3 h-3 animate-spin" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          )}
          <span>{statusMessage}</span>
        </div>
      )}

      {offlineError && (
        <div
          role="alert"
          data-testid="live-voice-offline-error"
          className="rounded-lg border border-rose-500/40 bg-rose-950/35 p-3 space-y-1.5 text-rose-200"
        >
          <div className="flex items-center gap-1.5 font-semibold text-rose-300">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{offlineError.message}</span>
          </div>
          <div className="font-mono text-[11px] text-slate-300 bg-slate-950/80 px-2.5 py-1.5 rounded border border-slate-800">
            {offlineError.remedialCommand}
          </div>
        </div>
      )}

      {replyText && (
        <div
          data-testid="off-the-hook-report-back-panel"
          className="rounded-lg border border-emerald-500/30 bg-slate-950/90 p-3 space-y-2"
        >
          <div className="flex items-center justify-between font-mono text-[11px] text-emerald-400">
            <span>Local Voice Response · {replyModel}</span>
            <span>Kokoro-82M Voice: {ttsVoice}</span>
          </div>
          <p className="text-slate-200 leading-relaxed whitespace-pre-line">{replyText}</p>
          {replyAudioUrl && (
            <div className="flex items-center gap-2 pt-1">
              <Volume2 className="w-4 h-4 text-violet-400 shrink-0" />
              <audio
                data-testid="live-voice-tts-audio"
                controls
                autoPlay
                src={replyAudioUrl}
                className="w-full h-8"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
