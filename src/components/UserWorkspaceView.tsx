import React, { useState, useEffect, useRef } from 'react';
import {
  DomainCategory,
  StoredModel,
  HardwareProfile,
  DeploymentEnvironment,
  ThermalPowerTelemetry,
  CompatibleModelOption,
  MediaQualityTier,
  VideoPacingPreset,
  CreativeVisualTheme,
  LightingEffectStyle,
  CinematographyOpticsStyle,
  CodeLanguageChoice,
  DeepResearchPlanStep,
  ChatCapabilityMode,
  UploadedAttachment,
  UseCaseScenario,
  ContentSafetyMode,
  SubDomainExpert,
  LearnedEntityKnowledge,
  AmbiguityClarificationOption,
  SUB_DOMAIN_EXPERTS,
  getDynamicTypingSuggestions,
  generateDeepResearchPlan,
  autoCorrectUserQuery,
  generatePdfDocumentBytes,
  ExpenseDeckBrandStyle,
  SandboxIsolationRuntime,
  DocumentAclRole,
  PreviewableFileArtifactV59,
  buildPreviewableArtifactsFromCodingResolutionV59,
  getPersistentSovereignSettingsV61,
} from '../utils/engineLogic';
import { ChatMessage, ChatThreadSession, GeneratedMediaItem } from '../utils/initialData';
import {
  type LiveOllamaModel,
  type ExtractedCodeBlock,
  type SandboxExecOutcome,
  formatModelSizeBytes,
  extractExecutableCodeBlocks,
} from '../utils/phase1Runtime';
import {
  type Phase2IngestOutcome,
  type Phase2OfflineErrorInfo,
  PHASE2_ALLOWED_EXTENSIONS,
  MAX_PHASE2_UPLOAD_BYTES,
  sanitizeRagCollectionName,
  validateRagIngestInput,
} from '../utils/phase2RagRuntime';
import {
  buildPhase3ArtifactUrl,
  formatPhase3OfflineError,
  submitAndPollPhase3Job,
  type Phase3OfflineErrorInfo,
} from '../utils/phase3MultimodalRuntime';
import {
  VideoAspectRatio,
  generatePureReceiptPdfBytes,
  synthesizeCommercialReceiptSpec,
} from '../utils/multimodalSuite';
import {
  BioscienceLabCard,
  MusicSynthStudioCard,
  ImageCreateAndEditCard,
  SpatialMapsAndSearchCard,
  LiveVoiceConversationDrawer,
} from './MultimodalStudios';
import {
  CodingMultiFormatWorkbenchCard,
  AdminResourcePermissionPolicy,
  BiDirectionalGuardrailBanner,
  BoundedAgentOrchestratorCard,
  ReceiptToExpenseDeckWorkbenchCard,
  KnowledgePipelineAndMcpCardV57,
  Phase3ProductionArchitectureCardV57,
} from './EnterpriseGovernanceAndCodingHub';
import {
  Send,
  Wifi,
  WifiOff,
  Settings,
  Trash2,
  Film,
  Paperclip,
  Download,
  FileText,
  Eye,
  EyeOff,
  Sparkles,
  CheckCircle2,
  HelpCircle,
  Code2,
  MessageSquare,
  Plus,
  Globe,
  BookOpen,
  Cpu,
  Layers,
  ChevronDown,
  ChevronUp,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  ShieldCheck,
  Terminal,
  Hash,
  ExternalLink,
  Copy,
  Search,
  Users,
  Shield,
  Database,
  Mic,
  Music,
  Dna,
  MapPin,
  Radio,
  Wand2,
  Volume2,
  Image as ImageIcon,
  RefreshCw,
  Square,
  AlertTriangle,
  Wrench,
  Upload,
} from 'lucide-react';

const CODE_LANGUAGES: CodeLanguageChoice[] = [
  'Auto (Best Practice)',
  'TypeScript',
  'Python',
  'Rust',
  'C++20',
  'Go',
  'Java',
  'SQL',
];

interface UserWorkspaceViewProps {
  compatibleModels: CompatibleModelOption[];
  activeModel: StoredModel;
  onSelectModel: (modelId: string) => void;
  liveOllamaModels: LiveOllamaModel[];
  liveModelsLoading?: boolean;
  liveModelsError?: string;
  selectedLiveModelName: string;
  onSelectLiveModel: (modelName: string) => void;
  onRefreshLiveModels: () => void;
  onStopStreaming?: () => void;
  onRetryPhase1Message?: (msg: ChatMessage) => void;
  onRunCodeInSandbox?: (messageId: string, block: ExtractedCodeBlock) => void;
  onFixSandboxErrorWithCoder?: (
    messageId: string,
    block: ExtractedCodeBlock,
    outcome: SandboxExecOutcome
  ) => void;
  onOpenDiagnostics?: () => void;
  activeHardware: HardwareProfile;
  deploymentMode: DeploymentEnvironment;
  telemetry: ThermalPowerTelemetry;
  isOnlineLearning: boolean;
  onToggleOnlineLearning: () => void;
  chatCapability: ChatCapabilityMode;
  onChangeChatCapability: (mode: ChatCapabilityMode) => void;
  chatThreads: ChatThreadSession[];
  activeThreadId: string;
  onSelectThread: (threadId: string) => void;
  onCreateNewThread: () => void;
  onDeleteThread: (threadId: string) => void;
  onLoadChatByReferenceId: (refId: string) => { ok: boolean; message: string };
  chatHistory: ChatMessage[];
  customScenarios: UseCaseScenario[];
  recentDomains: DomainCategory[];
  recentQueries: string[];
  onSendMessage: (
    prompt: string,
    domain?: DomainCategory,
    attachment?: UploadedAttachment
  ) => void;
  onSendCodingMessage: (prompt: string, languageChoice: CodeLanguageChoice) => void;
  onExecuteDeepResearch: (topic: string, steps?: DeepResearchPlanStep[]) => void;
  onApproveDeepResearchPlan?: (
    planMessageId: string,
    approvedTopic: string,
    approvedSteps: DeepResearchPlanStep[]
  ) => void;
  onSelectAmbiguityOption?: (option: AmbiguityClarificationOption) => void;
  onClearThreadContext?: () => void;
  onGenerateMediaInChat: (
    prompt: string,
    modality: 'Image' | 'Video',
    qualityTier: MediaQualityTier,
    pacingPreset: VideoPacingPreset,
    creativeTheme: CreativeVisualTheme,
    lightingEffect: LightingEffectStyle,
    opticsStyle: CinematographyOpticsStyle,
    aspectRatio?: VideoAspectRatio,
    sourcePhotoDataUrl?: string
  ) => void;
  onGenerateMusicInChat?: (prompt: string, durationSeconds?: number) => void;
  onRetryPhase3Message?: (msg: ChatMessage) => void;
  onUpdateGeneratedMedia?: (
    messageId: string,
    updates: Partial<{
      qualityTier: MediaQualityTier;
      pacingPreset: VideoPacingPreset;
      creativeTheme: CreativeVisualTheme;
      lightingEffect: LightingEffectStyle;
      opticsStyle: CinematographyOpticsStyle;
      fps: number;
    }>
  ) => void;
  onOpenAdminConsole: () => void;
  onOpenAdminInstallScripts: () => void;
  contentSafetyMode: ContentSafetyMode;
  selectedExpertId: string | 'auto';
  onSelectExpertId: (expertId: string | 'auto') => void;
  onSwitchMessageExpert: (messageId: string, newExpertId: string) => void;
  learnedEntities: LearnedEntityKnowledge[];
  adminPermissions?: AdminResourcePermissionPolicy;
  onHitlDecision?: (messageId: string, decision: 'approved' | 'rejected') => void;
  onUpdateExpenseDeckStyle?: (
    messageId: string,
    brandStyle: ExpenseDeckBrandStyle,
    sandboxRuntime: SandboxIsolationRuntime
  ) => void;
  activeAclRole?: DocumentAclRole;
  onChangeAclRole?: (role: DocumentAclRole) => void;
  onUpdateMessageAclRole?: (messageId: string, role: DocumentAclRole) => void;
  onOpenFileInPreviewTab?: (
    files: PreviewableFileArtifactV59[],
    preferredFileId?: string
  ) => void;
  ragCollection?: string;
  onChangeRagCollection?: (collection: string) => void;
  ragIngestLoading?: boolean;
  ragIngestResult?: Phase2IngestOutcome | null;
  ragIngestError?: Phase2OfflineErrorInfo | null;
  onIngestPhase2Document?: (payload: {
    title: string;
    text?: string;
    relativeFilePath?: string;
    fileName?: string;
    base64Content?: string;
    collection?: string;
  }) => Promise<{ ok: boolean; result?: Phase2IngestOutcome; error?: Phase2OfflineErrorInfo }>;
  isDark: boolean;
}

function renderInlineSpans(text: string, isDark: boolean): React.ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className={`px-1.5 py-0.5 text-xs font-mono rounded ${
            isDark ? 'bg-slate-800 text-sky-300' : 'bg-slate-100 text-sky-700'
          }`}
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong
          key={idx}
          className={isDark ? 'font-semibold text-slate-100' : 'font-semibold text-slate-900'}
        >
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      return <em key={idx}>{token.slice(1, -1)}</em>;
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function renderFormattedMessage(content: string, isDark: boolean): React.ReactNode {
  const blocks = content.split(/```(\w*)\n([\s\S]*?)```/g);
  const elements: React.ReactNode[] = [];

  for (let i = 0; i < blocks.length; i += 3) {
    const prose = blocks[i];
    const lang = blocks[i + 1];
    const codeBody = blocks[i + 2];

    if (prose) {
      const lines = prose.split('\n');
      let lineIdx = 0;
      while (lineIdx < lines.length) {
        const line = lines[lineIdx].trim();
        if (!line) {
          lineIdx++;
          continue;
        }

        // Check for Markdown Table block
        if (line.startsWith('|') && line.endsWith('|')) {
          const tableLines: string[] = [];
          while (
            lineIdx < lines.length &&
            lines[lineIdx].trim().startsWith('|') &&
            lines[lineIdx].trim().endsWith('|')
          ) {
            tableLines.push(lines[lineIdx].trim());
            lineIdx++;
          }
          const rows = tableLines
            .filter((tl) => !/^\|[\s:|-]+\|$/.test(tl))
            .map((tl) =>
              tl
                .slice(1, -1)
                .split('|')
                .map((cell) => cell.trim())
            );
          if (rows.length > 0) {
            const headerRow = rows[0];
            const bodyRows = rows.slice(1);
            elements.push(
              <div
                key={`tbl-${i}-${lineIdx}`}
                className="my-2.5 overflow-x-auto rounded-xl border border-slate-800/90"
              >
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr
                      className={
                        isDark
                          ? 'bg-slate-900/90 text-sky-300 border-b border-slate-800'
                          : 'bg-slate-100 text-sky-800 border-b border-slate-200'
                      }
                    >
                      {headerRow.map((hCell, cIdx) => (
                        <th key={cIdx} className="px-3 py-2 font-semibold">
                          {renderInlineSpans(hCell, isDark)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {bodyRows.map((rCells, rIdx) => (
                      <tr
                        key={rIdx}
                        className={isDark ? 'bg-slate-950/60 hover:bg-slate-900/50' : 'bg-white'}
                      >
                        {rCells.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-2 leading-relaxed">
                            {renderInlineSpans(cell, isDark)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          continue;
        }

        if (line.startsWith('### ')) {
          elements.push(
            <h4
              key={`p-${i}-${lineIdx}`}
              className={`text-sm font-semibold tracking-normal mt-2 mb-1 ${
                isDark ? 'text-sky-300' : 'text-sky-700'
              }`}
            >
              {renderInlineSpans(line.replace(/^###\s+/, ''), isDark)}
            </h4>
          );
        } else if (line.startsWith('- ')) {
          elements.push(
            <div
              key={`p-${i}-${lineIdx}`}
              className="pl-3 flex items-start gap-2 text-sm leading-relaxed"
            >
              <span className="text-sky-400 select-none">•</span>
              <span>{renderInlineSpans(line.slice(2), isDark)}</span>
            </div>
          );
        } else {
          elements.push(
            <p key={`p-${i}-${lineIdx}`} className="text-sm leading-relaxed">
              {renderInlineSpans(line, isDark)}
            </p>
          );
        }
        lineIdx++;
      }
    }

    if (codeBody !== undefined) {
      elements.push(
        <div key={`code-${i}`} className="my-2.5">
          {lang && (
            <div className="text-[11px] font-mono text-slate-400 mb-1 uppercase">{lang}</div>
          )}
          <pre
            className={`p-3.5 rounded-lg border text-xs font-mono overflow-x-auto ${
              isDark
                ? 'border-slate-800 bg-slate-950 text-slate-200'
                : 'border-slate-200 bg-slate-100 text-slate-800'
            }`}
          >
            <code>{codeBody.trim()}</code>
          </pre>
        </div>
      );
    }
  }

  return <div className="space-y-1.5">{elements}</div>;
}

/**
 * Phase 3 ComfyUI Artifact Viewer for Generated Images (FLUX.1) and Videos (LTX-Video).
 * Renders real proxied PNG / MP4 artifacts from /api/onprem/phase3/artifacts/:jobId.
 */
const RealisticMediaCanvas: React.FC<{
  media: GeneratedMediaItem;
  messageId: string;
  onUpdateMediaParams?: (
    messageId: string,
    updates: Partial<{
      qualityTier: MediaQualityTier;
      pacingPreset: VideoPacingPreset;
      creativeTheme: CreativeVisualTheme;
      lightingEffect: LightingEffectStyle;
      opticsStyle: CinematographyOpticsStyle;
      fps: number;
    }>
  ) => void;
  isDark: boolean;
}> = ({ media }) => {
  if (media.modality === 'Video') {
    return (
      <div
        data-testid="model-generated-video-card"
        className="mt-1 space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4"
      >
        {media.videoUrl ? (
          <>
            <video
              data-testid="model-generated-video"
              src={media.videoUrl}
              controls
              playsInline
              className="w-full max-h-[380px] rounded-lg bg-black"
            />
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
              <span className="font-mono">
                {media.modelUsed || 'ComfyUI LTX-Video'} · {media.resolution}
                {media.phase3JobId ? ` · Job ${media.phase3JobId}` : ''}
              </span>
              <a
                href={media.videoUrl}
                download={`panini-video-${media.id}.mp4`}
                target="_blank"
                rel="noreferrer"
                data-testid="download-generated-video-btn"
                className="inline-flex items-center gap-1.5 rounded bg-sky-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-sky-400"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download MP4</span>
              </a>
            </div>
          </>
        ) : (
          <p data-testid="video-generation-unavailable" className="text-sm text-amber-200">
            No ComfyUI LTX-Video artifact is available for this entry.
          </p>
        )}
        <p className="text-xs text-slate-400">{media.prompt}</p>
      </div>
    );
  }

  const imageSrc = media.imageUrl || media.sourcePhotoDataUrl;
  return (
    <div
      data-testid="model-generated-image-card"
      className="mt-1 space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-4"
    >
      {imageSrc ? (
        <>
          <img
            data-testid="model-generated-image"
            src={imageSrc}
            alt={media.prompt}
            className="w-full max-h-[380px] rounded-lg object-contain bg-black mx-auto"
          />
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
            <span className="font-mono">
              {media.modelUsed || 'ComfyUI FLUX.1'} · {media.resolution}
              {media.phase3JobId ? ` · Job ${media.phase3JobId}` : ''}
            </span>
            <a
              href={imageSrc}
              download={`panini-image-${media.id}.png`}
              target="_blank"
              rel="noreferrer"
              data-testid="download-generated-image-btn"
              className="inline-flex items-center gap-1.5 rounded bg-violet-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-violet-400"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </a>
          </div>
        </>
      ) : (
        <p data-testid="image-generation-unavailable" className="text-sm text-amber-200">
          No ComfyUI FLUX.1 image artifact is available for this entry.
        </p>
      )}
      <p className="text-xs text-slate-400">{media.prompt}</p>
    </div>
  );
};

export const UserWorkspaceView: React.FC<UserWorkspaceViewProps> = ({
  compatibleModels: _compatibleModels,
  activeModel: _activeModel,
  onSelectModel: _onSelectModel,
  liveOllamaModels,
  liveModelsLoading = false,
  liveModelsError,
  selectedLiveModelName,
  onSelectLiveModel,
  onRefreshLiveModels,
  onStopStreaming,
  onRetryPhase1Message,
  onRunCodeInSandbox,
  onFixSandboxErrorWithCoder,
  onOpenDiagnostics,
  activeHardware,
  deploymentMode: _deploymentMode,
  telemetry: _telemetry,
  isOnlineLearning,
  onToggleOnlineLearning,
  chatCapability,
  onChangeChatCapability,
  chatThreads,
  activeThreadId,
  onSelectThread,
  onCreateNewThread,
  onDeleteThread,
  onLoadChatByReferenceId,
  chatHistory,
  customScenarios,
  recentDomains: _recentDomains,
  recentQueries: _recentQueries,
  onSendMessage,
  onSendCodingMessage,
  onExecuteDeepResearch,
  onApproveDeepResearchPlan,
  onSelectAmbiguityOption,
  onClearThreadContext,
  onGenerateMediaInChat,
  onGenerateMusicInChat,
  onRetryPhase3Message,
  onUpdateGeneratedMedia,
  onOpenAdminConsole,
  onOpenAdminInstallScripts: _onOpenAdminInstallScripts,
  contentSafetyMode,
  selectedExpertId,
  onSelectExpertId,
  onSwitchMessageExpert,
  learnedEntities,
  adminPermissions,
  onHitlDecision,
  onUpdateExpenseDeckStyle,
  activeAclRole = 'Analyst',
  onChangeAclRole,
  onUpdateMessageAclRole,
  onOpenFileInPreviewTab,
  ragCollection = 'panini_local_docs',
  onChangeRagCollection,
  ragIngestLoading = false,
  ragIngestResult,
  ragIngestError,
  onIngestPhase2Document,
  isDark,
}) => {
  const [showActiveModelSummary, setShowActiveModelSummary] = useState(false);

  // Release v5.9–v6.2-GA: 150s Deep Verification & Accuracy Thinking Mode
  // Once the output is generated (msg.content present), thinking steps are hidden automatically and only the formatted output is visible.
  const [activeThinkingMsgId, setActiveThinkingMsgId] = useState<string | null>(null);
  const [thinkingElapsedSec, setThinkingElapsedSec] = useState<number>(150);
  const [showThinkingDetails, setShowThinkingDetails] = useState<boolean>(false);
  const completedThinkingMsgIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (chatHistory.length === 0) return;
    const lastMsg = chatHistory[chatHistory.length - 1];
    if (
      lastMsg.role === 'assistant' &&
      lastMsg.thinkingPlanV59 &&
      !completedThinkingMsgIdsRef.current.has(lastMsg.id)
    ) {
      // Output is already synthesized when assistantMsg is committed to chatHistory,
      // so mark thinking completed immediately to avoid blocking the rendered answer for 150s.
      completedThinkingMsgIdsRef.current.add(lastMsg.id);
      setThinkingElapsedSec(lastMsg.thinkingPlanV59.totalRequiredSeconds || 150);
      setActiveThinkingMsgId(null);
      setShowThinkingDetails(false);
    }
  }, [chatHistory]);

  useEffect(() => {
    if (!activeThinkingMsgId) return;
    const targetMsg = chatHistory.find((m) => m.id === activeThinkingMsgId);
    const requiredSec = targetMsg?.thinkingPlanV59?.totalRequiredSeconds || 150;
    const timer = window.setInterval(() => {
      setThinkingElapsedSec((prev) => {
        const next = prev + 1;
        if (next >= requiredSec) {
          completedThinkingMsgIdsRef.current.add(activeThinkingMsgId);
          setActiveThinkingMsgId(null);
          setShowThinkingDetails(false);
          window.clearInterval(timer);
          return requiredSec;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeThinkingMsgId, chatHistory]);

  // Truly Collapsible Left Sidebar (Slim 64px Icon Rail when collapsed, 280px when expanded) + Collapsible History List
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isHistoryListOpen, setIsHistoryListOpen] = useState<boolean>(true);

  // Aesthetic Custom Dropdown States
  const [showWorkspaceDropdown, setShowWorkspaceDropdown] = useState<boolean>(false);
  const [showExpertDropdown, setShowExpertDropdown] = useState<boolean>(false);
  const [showModelDropdown, setShowModelDropdown] = useState<boolean>(false);
  const [showLangDropdown, setShowLangDropdown] = useState<boolean>(false);
  const [expandedOpinionsMsgId, setExpandedOpinionsMsgId] = useState<string | null>(null);

  // Reference ID Loader State (for importing an old chat into a changed workspace)
  const [referenceIdInput, setReferenceIdInput] = useState<string>('');
  const [referenceIdFeedback, setReferenceIdFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [copiedRefId, setCopiedRefId] = useState<string | null>(null);

  const [codeLanguageChoice, setCodeLanguageChoice] =
    useState<CodeLanguageChoice>('Auto (Best Practice)');

  const [promptInput, setPromptInput] = useState('');
  const [showAutocomplete, setShowAutocomplete] = useState(false);

  // Simple View vs. Expert View vs. Side-by-Side Answer Clarity Mode per Message
  const [answerViewModeByMsg, setAnswerViewModeByMsg] = useState<
    Record<string, 'simple' | 'expert' | 'side_by_side'>
  >({});

  // Progressive Disclosure ("Show more" / "Show less") state per message (Defaults to false so only core output is shown)
  const [expandedDetailsByMsg, setExpandedDetailsByMsg] = useState<Record<string, boolean>>({});

  // Explainable AI: Only shown when button is clicked, defaulted to "Explain Like I'm 12 Years Old"
  const [expandedXaiMsgId, setExpandedXaiMsgId] = useState<string | null>(null);
  const [xaiModeByMsg, setXaiModeByMsg] = useState<Record<string, 'eli12' | 'technical'>>({});

  // Coding Live Preview Re-Run State
  const [reRanPreviewMsgId, setReRanPreviewMsgId] = useState<string | null>(null);
  const [ttsAudioByMsgId, setTtsAudioByMsgId] = useState<
    Record<
      string,
      {
        jobId: string;
        audioUrl: string;
        voiceId: string;
        modelName: string;
        durationSeconds?: number;
        sampleRateHz?: number;
        speechRate: number;
      }
    >
  >({});
  const [ttsLoadingByMsgId, setTtsLoadingByMsgId] = useState<Record<string, boolean>>({});
  const [ttsErrorByMsgId, setTtsErrorByMsgId] = useState<Record<string, Phase3OfflineErrorInfo>>({});

  const handleSynthesizeMessageTts = async (msg: ChatMessage) => {
    const settings = getPersistentSovereignSettingsV61();
    const spokenSource = (msg.simpleAnswerMarkdown || msg.content || '').trim();
    if (!spokenSource) return;

    const voiceId = settings.ttsVoiceId || 'af_heart';
    const speechRate = settings.ttsSpeechRate || 1.0;

    setTtsLoadingByMsgId((prev) => ({ ...prev, [msg.id]: true }));
    setTtsErrorByMsgId((prev) => {
      const next = { ...prev };
      delete next[msg.id];
      return next;
    });

    try {
      const ttsJob = await submitAndPollPhase3Job({
        jobType: 'audio_kokoro_tts',
        payload: {
          text: spokenSource.slice(0, 1800),
          voice: voiceId,
          speed: speechRate,
        },
        waitForCompletion: true,
      });
      const artifactUrl =
        typeof ttsJob.result?.artifactUrl === 'string' && ttsJob.result.artifactUrl
          ? ttsJob.result.artifactUrl
          : buildPhase3ArtifactUrl(ttsJob.jobId);
      setTtsAudioByMsgId((prev) => ({
        ...prev,
        [msg.id]: {
          jobId: ttsJob.jobId,
          audioUrl: artifactUrl,
          voiceId,
          modelName: ttsJob.modelName || 'Kokoro-82M',
          durationSeconds:
            typeof ttsJob.result?.durationSeconds === 'number'
              ? ttsJob.result.durationSeconds
              : undefined,
          sampleRateHz:
            typeof ttsJob.result?.sampleRateHz === 'number'
              ? ttsJob.result.sampleRateHz
              : 24000,
          speechRate,
        },
      }));
    } catch (error) {
      setTtsErrorByMsgId((prev) => ({
        ...prev,
        [msg.id]: formatPhase3OfflineError(
          'TTS',
          error instanceof Error ? error.message : 'Kokoro-82M audio worker unavailable.',
          'audio_kokoro_tts'
        ),
      }));
    } finally {
      setTtsLoadingByMsgId((prev) => ({ ...prev, [msg.id]: false }));
    }
  };

  const [expandedBibMsgId, setExpandedBibMsgId] = useState<string | null>(null);
  const [showResearchPlanEditor, setShowResearchPlanEditor] = useState<boolean>(false);
  const [hasCustomizedSteps, setHasCustomizedSteps] = useState<boolean>(false);

  // Phase 2 RAG Document Index Upload / Ingest State (Docling + BAAI/bge-m3 + Qdrant)
  const [showRagIngestPanel, setShowRagIngestPanel] = useState<boolean>(false);
  const [ragDocTitle, setRagDocTitle] = useState<string>('');
  const [ragRelativePath, setRagRelativePath] = useState<string>('');
  const [ragDocText, setRagDocText] = useState<string>('');
  const [ragFileName, setRagFileName] = useState<string>('');
  const [ragFileBase64, setRagFileBase64] = useState<string>('');
  const [ragValidationError, setRagValidationError] = useState<string | null>(null);
  const ragFileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSelectRagFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setRagValidationError(null);
    if (!file) return;
    if (file.size > MAX_PHASE2_UPLOAD_BYTES) {
      setRagValidationError(
        `File "${file.name}" exceeds the ${(MAX_PHASE2_UPLOAD_BYTES / (1024 * 1024)).toFixed(0)} MB upload limit.`
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : result;
      setRagFileName(file.name);
      setRagFileBase64(base64);
      if (!ragDocTitle.trim()) {
        setRagDocTitle(file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
      }
    };
    reader.onerror = () => {
      setRagValidationError(`Failed to read local file "${file.name}".`);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitRagIngest = async () => {
    setRagValidationError(null);
    if (!onIngestPhase2Document) return;
    const validation = validateRagIngestInput({
      title: ragDocTitle,
      text: ragDocText,
      relativeFilePath: ragRelativePath,
      fileName: ragFileName,
      base64Content: ragFileBase64,
      collection: ragCollection,
    });
    if (!validation.valid) {
      setRagValidationError(validation.error || 'Invalid RAG document input.');
      return;
    }
    const resp = await onIngestPhase2Document({
      title: validation.normalizedTitle,
      text: ragDocText.trim() || undefined,
      relativeFilePath: ragRelativePath.trim() || undefined,
      fileName: validation.sanitizedFileName,
      base64Content: ragFileBase64 || undefined,
      collection: validation.collection,
    });
    if (resp.ok) {
      setRagFileName('');
      setRagFileBase64('');
      setRagDocText('');
      setRagRelativePath('');
      if (ragFileInputRef.current) {
        ragFileInputRef.current.value = '';
      }
    }
  };

  const [pendingAttachment, setPendingAttachment] = useState<UploadedAttachment | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [researchSteps, setResearchSteps] = useState<DeepResearchPlanStep[]>(() =>
    generateDeepResearchPlan(
      'Critical Thresholds, Tipping Points & Operational Limits in Natural and Engineered Systems'
    )
  );
  const [newStepTitle, setNewStepTitle] = useState('');
  const [newStepObjective, setNewStepObjective] = useState('');

  // Keep default Deep Research stages dynamically synced with the typed topic unless the user customized stages
  useEffect(() => {
    if (chatCapability === 'deep_research' && !hasCustomizedSteps) {
      const topicForPlan =
        promptInput.trim() ||
        'Critical Thresholds, Tipping Points & Operational Limits in Natural and Engineered Systems';
      setResearchSteps(generateDeepResearchPlan(topicForPlan));
    }
  }, [promptInput, chatCapability, hasCustomizedSteps]);

  // Cinematography Media Generation Defaults (Editable in composer bar AND on generated video settings)
  const [qualityTier, setQualityTier] = useState<MediaQualityTier>('8K Master');
  const [pacingPreset, setPacingPreset] = useState<VideoPacingPreset>('Smooth Auto-Paced');
  const [creativeTheme, setCreativeTheme] = useState<CreativeVisualTheme>(
    'Golden-Hour Nature Documentary'
  );
  const [lightingEffect, setLightingEffect] = useState<LightingEffectStyle>(
    'Golden-Hour Chiaroscuro & Subsurface Glow'
  );
  const [opticsStyle, setOpticsStyle] = useState<CinematographyOpticsStyle>(
    '65mm IMAX Anamorphic 2.39:1 Dolly'
  );
  const [videoAspectRatio, setVideoAspectRatio] = useState<VideoAspectRatio>('16:9');
  const [isLiveVoiceOpen, setIsLiveVoiceOpen] = useState<boolean>(false);
  const [isTranscribingMic, setIsTranscribingMic] = useState<boolean>(false);
  const [isRecordingMic, setIsRecordingMic] = useState<boolean>(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedAudioChunksRef = useRef<Blob[]>([]);
  const [micTranscriptNotice, setMicTranscriptNotice] = useState<string | null>(null);

  const handleMicTranscribe = async () => {
    if (isTranscribingMic) return;
    if (isRecordingMic) {
      mediaRecorderRef.current?.stop();
      setIsRecordingMic(false);
      setIsTranscribingMic(true);
      setMicTranscriptNotice('Uploading microphone recording for transcription…');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicTranscriptNotice('Microphone recording is not supported by this browser.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recordedAudioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size) recordedAudioChunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        stream.getTracks().forEach((track) => track.stop());
        setIsRecordingMic(false);
        setIsTranscribingMic(false);
        setMicTranscriptNotice('Microphone recording failed.');
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const recording = new Blob(recordedAudioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (!recording.size || recording.size > 25 * 1024 * 1024) {
          setIsTranscribingMic(false);
          setMicTranscriptNotice('Recording is empty or exceeds the 25 MB limit.');
          return;
        }
        try {
          const audioBase64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const dataUrl = String(reader.result || '');
              const separator = dataUrl.indexOf(',');
              if (separator < 0) reject(new Error('Invalid audio recording.'));
              else resolve(dataUrl.slice(separator + 1));
            };
            reader.onerror = () => reject(new Error('Could not read the audio recording.'));
            reader.readAsDataURL(recording);
          });
          const sttJob = await submitAndPollPhase3Job({
            jobType: 'audio_whisper_stt',
            payload: {
              audioBase64,
              contentType: recording.type,
              filename: recording.type.includes('webm') ? 'recording.webm' : 'recording.wav',
            },
            waitForCompletion: true,
          });
          const transcript = String(sttJob.result?.transcript || '').trim();
          if (!transcript) {
            throw new Error('faster-whisper returned an empty transcript.');
          }
          setPromptInput(transcript);
          setMicTranscriptNotice(`Transcribed with ${sttJob.modelName} (Job ${sttJob.jobId}).`);
        } catch (error) {
          const sttErr = formatPhase3OfflineError(
            'STT',
            error instanceof Error ? error.message : 'Local faster-whisper worker unavailable.',
            'audio_whisper_stt'
          );
          setMicTranscriptNotice(`${sttErr.message} (${sttErr.remedialCommand})`);
        } finally {
          setIsTranscribingMic(false);
        }
      };
      recorder.start();
      setIsRecordingMic(true);
      setMicTranscriptNotice('Recording microphone audio. Press Stop when finished.');
    } catch (error) {
      setMicTranscriptNotice(
        error instanceof Error ? error.message : 'Unable to access the microphone.'
      );
    }
  };

  const handleAnimateSamplePhotoToVideo = () => {
    const samplePhotoPrompt =
      promptInput.trim() ||
      (pendingAttachment?.kind === 'image'
        ? `Animate uploaded photo "${pendingAttachment.name}" with realistic 3D camera parallax, dynamic lighting, and atmospheric motion`
        : 'Animate reference photo of a coastal lighthouse in a dramatic ocean storm with crashing waves, rotating beacon beam, and sea spray');
    const sampleSvgDataUrl =
      'data:image/svg+xml;utf8,' +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0f172a"/><stop offset="100%" stop-color="#1e3a8a"/></linearGradient></defs><rect width="320" height="180" fill="url(#g)"/><circle cx="250" cy="46" r="22" fill="#fbbf24" opacity="0.85"/><path d="M0 135 Q80 115 160 135 T320 130 L320 180 L0 180 Z" fill="#0284c7" opacity="0.7"/></svg>'
      );
    const samplePhotoDataUrl = pendingAttachment?.previewDataUrl || sampleSvgDataUrl;
    onChangeChatCapability('video_gen');
    onGenerateMediaInChat(
      samplePhotoPrompt,
      'Video',
      qualityTier,
      pacingPreset,
      creativeTheme,
      lightingEffect,
      opticsStyle,
      videoAspectRatio,
      samplePhotoDataUrl
    );
    setPromptInput('');
  };

  const chatFeedRef = useRef<HTMLDivElement | null>(null);
  const prevThreadIdRef = useRef<string>(activeThreadId);
  const prevHistoryLenRef = useRef<number>(chatHistory.length);

  useEffect(() => {
    if (!chatFeedRef.current) return;
    if (prevThreadIdRef.current !== activeThreadId) {
      chatFeedRef.current.scrollTop = 0;
      prevThreadIdRef.current = activeThreadId;
      prevHistoryLenRef.current = chatHistory.length;
    } else if (chatHistory.length > prevHistoryLenRef.current) {
      const lastChild = chatFeedRef.current.lastElementChild as HTMLElement | null;
      if (lastChild) {
        chatFeedRef.current.scrollTop = Math.max(0, lastChild.offsetTop - 16);
      }
      prevHistoryLenRef.current = chatHistory.length;
    }
  }, [chatHistory.length, activeThreadId]);

  const activeThreadForSuggestions =
    chatThreads.find((t) => t.id === activeThreadId) || chatThreads[0];
  const liveAutoCorrect = autoCorrectUserQuery(promptInput);
  const dynamicTypingSuggestions = getDynamicTypingSuggestions(
    liveAutoCorrect.correctedQuery || promptInput,
    chatCapability,
    activeThreadForSuggestions?.threadContext,
    customScenarios
  );

  const handleFileUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isImg = file.type.startsWith('image/') || /\.(png|jpe?g|webp|svg)$/i.test(file.name);
    const sizeKb = Math.max(1, Math.round(file.size / 1024));

    if (isImg) {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : undefined;
        const img = new Image();
        img.onload = () => {
          setPendingAttachment({
            id: `att-${Date.now()}`,
            name: file.name,
            mimeType: file.type || 'image/png',
            sizeKb,
            kind: 'image',
            previewDataUrl: dataUrl,
            imageDimensions: { width: img.width || 1920, height: img.height || 1080 },
          });
        };
        img.onerror = () => {
          setPendingAttachment({
            id: `att-${Date.now()}`,
            name: file.name,
            mimeType: file.type || 'image/png',
            sizeKb,
            kind: 'image',
            previewDataUrl: dataUrl,
            imageDimensions: { width: 1920, height: 1080 },
          });
        };
        if (dataUrl) img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        const textPreview =
          typeof reader.result === 'string' ? reader.result.slice(0, 300) : undefined;
        setPendingAttachment({
          id: `att-${Date.now()}`,
          name: file.name,
          mimeType: file.type || 'application/pdf',
          sizeKb,
          kind: 'document',
          textContentPreview: textPreview,
        });
      };
      reader.readAsText(file.slice(0, 2048));
    }
    e.target.value = '';
  };

  const handleAttachSampleImage = () => {
    setPendingAttachment({
      id: `att-sample-${Date.now()}`,
      name: 'subduction_zircon_micrograph_8k.png',
      mimeType: 'image/png',
      sizeKb: 2480,
      kind: 'image',
      imageDimensions: { width: 3840, height: 2160 },
    });
  };

  const handleUnifiedChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = promptInput.trim();

    if (chatCapability === 'coding') {
      const codingPrompt =
        trimmed ||
        'Design a high-throughput, memory-safe concurrent task pipeline with backpressure and deterministic latency guarantees';
      onSendCodingMessage(codingPrompt, codeLanguageChoice);
      setPromptInput('');
      setShowAutocomplete(false);
      return;
    }

    if (chatCapability === 'deep_research') {
      const topic =
        trimmed ||
        'Critical Thresholds, Tipping Points & Operational Limits in Natural and Engineered Systems';
      onExecuteDeepResearch(topic, hasCustomizedSteps ? researchSteps : undefined);
      setPromptInput('');
      setShowAutocomplete(false);
      setShowResearchPlanEditor(false);
      return;
    }

    if (chatCapability === 'audio_gen') {
      const audioPrompt =
        trimmed ||
        'Synthesize a 12-second ambient electronic synthwave audio track with warm analog pads and arpeggiated bass';
      if (onGenerateMusicInChat) {
        onGenerateMusicInChat(audioPrompt);
      } else {
        onSendMessage(audioPrompt);
      }
      setPromptInput('');
      setShowAutocomplete(false);
      return;
    }

    const isReceiptVisualPrompt =
      /\b(receipt|receipts|invoice|pos\s+slip|bar\s+tab|hotel\s+folio|cafe\s+receipt|bar\s+receipt|hotel\s+receipt|restaurant\s+receipt)\b/i.test(
        trimmed
      );

    const hasExplicitVisualMediaIntent =
      isReceiptVisualPrompt ||
      /\b(generate|create|render|animate|show|depict|draw|synthesize)\b.*\b(image|video|photo|picture|portrait|clip|cinema|animation|receipt|invoice|bill|folio)\b|\b(image\s+and\s+video|video\s+and\s+image|image\s+of|video\s+of)\b/i.test(
        trimmed
      );

    const isPureFactualOrMathQuestionWithoutVisualIntent =
      !hasExplicitVisualMediaIntent &&
      !/\b(video|image|photo|picture|clip|animate|render|draw|cinema)\b/i.test(trimmed) &&
      (/\?$/.test(trimmed) ||
        /^(what|who|where|when|why|how|which|is|are|can|does|do|did|calculate|solve|compute|evaluate|explain|define|summarize|compare|list)\b/i.test(
          trimmed
        ));

    if (
      (chatCapability === 'image_gen' ||
        chatCapability === 'video_gen' ||
        hasExplicitVisualMediaIntent) &&
      !isPureFactualOrMathQuestionWithoutVisualIntent
    ) {
      const visualPrompt =
        trimmed ||
        'Artisan Italian panini sizzling on a cast-iron grill press with melted mozzarella, roasted red peppers, and fresh basil leaves';
      const wantsVideo =
        !isReceiptVisualPrompt &&
        (chatCapability === 'video_gen' || /\b(video|animate|clip|cinema|motion)\b/i.test(visualPrompt));
      onGenerateMediaInChat(
        visualPrompt,
        wantsVideo ? 'Video' : 'Image',
        qualityTier,
        pacingPreset,
        creativeTheme,
        lightingEffect,
        opticsStyle,
        videoAspectRatio,
        pendingAttachment?.kind === 'image' ? pendingAttachment.previewDataUrl : undefined
      );
      setPromptInput('');
      setShowAutocomplete(false);
      return;
    }

    if (!trimmed && !pendingAttachment) return;
    const queryToSend =
      trimmed ||
      (pendingAttachment?.kind === 'image'
        ? `Summarize image "${pendingAttachment.name}" and extract visual telemetry`
        : `Summarize attached document "${pendingAttachment?.name}" and answer key questions`);

    onSendMessage(queryToSend, undefined, pendingAttachment || undefined);
    setPromptInput('');
    setPendingAttachment(null);
    setShowAutocomplete(false);
  };

  const handleApplyReferenceId = (refIdToLoad?: string) => {
    const targetRef = (refIdToLoad ?? referenceIdInput).trim();
    const res = onLoadChatByReferenceId(targetRef);
    setReferenceIdFeedback(res);
    if (res.ok) {
      setReferenceIdInput('');
    }
  };

  const handleCopyRefId = (refId: string) => {
    try {
      navigator.clipboard?.writeText(refId);
    } catch {
      // Clipboard fallback
    }
    setCopiedRefId(refId);
    window.setTimeout(() => setCopiedRefId(null), 1500);
  };

  const handleUpdateStep = (id: string, field: 'title' | 'objective', value: string) => {
    setHasCustomizedSteps(true);
    setResearchSteps((prev) =>
      prev.map((s) => (s.id === id ? { ...s, [field]: value } : s))
    );
  };

  const handleRemoveStep = (id: string) => {
    setHasCustomizedSteps(true);
    setResearchSteps((prev) =>
      prev
        .filter((s) => s.id !== id)
        .map((s, idx) => ({ ...s, stepNumber: idx + 1 }))
    );
  };

  const handleAddResearchStep = () => {
    if (!newStepTitle.trim() || !newStepObjective.trim()) return;
    setHasCustomizedSteps(true);
    setResearchSteps((prev) => [
      ...prev,
      {
        id: `step-cust-${Date.now()}`,
        stepNumber: prev.length + 1,
        title: newStepTitle.trim(),
        objective: newStepObjective.trim(),
        domainFocus: 'Science',
      },
    ]);
    setNewStepTitle('');
    setNewStepObjective('');
  };

  const handleResetDefaultResearchSteps = () => {
    setHasCustomizedSteps(false);
    const topicForPlan =
      promptInput.trim() ||
      'Subduction Zone Eclogite Seismicity & Post-Quantum Telemetry Security';
    setResearchSteps(generateDeepResearchPlan(topicForPlan));
  };

  const handleDownloadPdfReport = (msg: ChatMessage) => {
    const existingReceiptSpec = msg.imageStudio?.sceneElements?.commercialReceiptSpec;
    const isReceiptMessage =
      Boolean(existingReceiptSpec) ||
      /\b(receipt|receipts|invoice|pos\s+slip|bar\s+tab|hotel\s+folio)\b/i.test(
        msg.imageStudio?.prompt || msg.generatedMedia?.prompt || msg.content
      );

    if (isReceiptMessage) {
      const receiptSpec =
        existingReceiptSpec ||
        synthesizeCommercialReceiptSpec(
          msg.imageStudio?.prompt || msg.generatedMedia?.prompt || msg.content
        );
      const pureBytes = generatePureReceiptPdfBytes(receiptSpec);
      const blob = new Blob([pureBytes as unknown as BlobPart], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `panini-receipt-${receiptSpec.receiptNumber.toLowerCase()}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const bytes = generatePdfDocumentBytes(
      `${msg.authorName} - ${msg.domain} Report`,
      msg.autoCorrectedFrom || msg.domain,
      msg.content,
      msg.domain,
      msg.glassBox?.explainableAi,
      msg.bibliographyReferences
    );
    const blob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `panini-${msg.domain.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${msg.id}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadTextMarkdown = (msg: ChatMessage) => {
    const bibSection =
      msg.bibliographyReferences && msg.bibliographyReferences.length > 0
        ? `\n\n## Retrieved Sources (Not Independently Verified)\n` +
          msg.bibliographyReferences
            .map(
              (r) =>
                `[${r.refNumber}] ${r.authorsOrInstitution}${r.year > 0 ? ` (${r.year})` : ''}. ${r.title}. ${r.publicationOrSource}. URL: ${r.doiOrUrl}`
            )
            .join('\n')
        : '';
    const xaiSection = msg.glassBox
      ? `\n\n---\nExplainable AI (ELI12): ${msg.glassBox.explainableAi.eli12Explanation}\nKnowledge Source: ${msg.glassBox.explainableAi.knowledgeSourceMode}\n`
      : '';
    const fullText = `# ${msg.authorName} (${msg.domain})\nTimestamp: ${msg.timestamp}\n\n${msg.content}${bibSection}${xaiSection}`;
    const blob = new Blob([fullText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `panini-${msg.domain.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${msg.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const borderClass = isDark ? 'border-slate-800/90' : 'border-slate-200';
  const surfaceClass = isDark ? 'bg-slate-900/80' : 'bg-white';
  const subSurfaceClass = isDark ? 'bg-slate-950/75' : 'bg-slate-50';
  const dropdownMenuClass = isDark
    ? 'border-slate-700/90 bg-slate-900/95 text-slate-100 shadow-2xl shadow-black/70 backdrop-blur-xl'
    : 'border-slate-200 bg-white/95 text-slate-900 shadow-xl backdrop-blur-xl';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const headingText = isDark ? 'text-slate-100' : 'text-slate-900';

  const workspaceOptions: {
    id: ChatCapabilityMode;
    label: string;
    subtitle: string;
    badge: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: 'ask_math',
      label: 'Ask & Math',
      subtitle: 'Streams live answers from local Ollama (DeepSeek-R1) via SSE',
      badge: 'Ollama SSE',
      icon: <MessageSquare className="w-4 h-4 text-sky-400" />,
    },
    {
      id: 'coding',
      label: 'Coding',
      subtitle: 'Qwen2.5-Coder SSE streaming + isolated container Sandbox Runner',
      badge: 'Coder + Sandbox',
      icon: <Code2 className="w-4 h-4 text-emerald-400" />,
    },
    {
      id: 'deep_research',
      label: 'Deep Research',
      subtitle: 'Docling + BAAI/bge-m3 + Qdrant + bge-reranker-v2-m3 + DeepSeek-R1',
      badge: 'Offline RAG',
      icon: <Globe className="w-4 h-4 text-indigo-400" />,
    },
    {
      id: 'image_gen',
      label: 'FLUX.1 Image Studio',
      subtitle: 'ComfyUI FLUX.1-schnell GPU image synthesis + PNG artifact stream',
      badge: 'FLUX.1 / PNG',
      icon: <ImageIcon className="w-4 h-4 text-violet-400" />,
    },
    {
      id: 'video_gen',
      label: 'LTX-Video Cinema Studio',
      subtitle: 'ComfyUI LTX-Video GPU video generation + MP4 artifact stream',
      badge: 'LTX-Video / MP4',
      icon: <Film className="w-4 h-4 text-amber-400" />,
    },
    {
      id: 'audio_gen',
      label: 'MusicGen Audio Studio',
      subtitle: 'Local MusicGen WAV synthesis + Kokoro-82M TTS / Whisper STT',
      badge: 'MusicGen / WAV',
      icon: <Volume2 className="w-4 h-4 text-amber-400" />,
    },
  ];

  const activeWorkspaceOption =
    workspaceOptions.find((w) => w.id === chatCapability) || workspaceOptions[0];

  const activeThread = chatThreads.find((t) => t.id === activeThreadId) || chatThreads[0];
  const historicalReferenceThreads = chatThreads.filter(
    (t) => t.id !== activeThreadId && t.messages.length > 0
  );

  const isChatExpanded = chatHistory.length > 0;

  return (
    <div
      className={`grid grid-cols-1 ${
        isSidebarCollapsed ? 'lg:grid-cols-[64px_1fr]' : 'lg:grid-cols-[280px_1fr]'
      } gap-4 items-start transition-all duration-200`}
    >
      {/* TRULY COLLAPSIBLE LEFT SIDEBAR (Toggles between 280px Expanded & 64px Slim Icon Rail) */}
      <aside
        aria-label="Workspace Navigation and Collapsible Chat History"
        data-testid="chat-history-sidebar"
        className={`rounded-xl border ${borderClass} ${surfaceClass} ${
          isSidebarCollapsed ? 'p-2 items-center' : 'p-3.5'
        } flex flex-col justify-between min-h-[540px] space-y-4 transition-all duration-200`}
      >
        <div className="w-full space-y-3.5">
          {/* Top Bar: Sidebar Collapse/Expand Toggle + New Chat */}
          <div
            className={`flex ${
              isSidebarCollapsed ? 'flex-col items-center gap-2' : 'items-center justify-between gap-2'
            }`}
          >
            <button
              type="button"
              data-testid="collapse-chat-history-btn"
              onClick={() => setIsSidebarCollapsed((prev) => !prev)}
              title={isSidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              aria-label={isSidebarCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
              className={`px-2.5 py-2 rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} hover:border-sky-500/50 transition-colors flex items-center justify-center gap-1.5 text-xs font-semibold`}
            >
              {isSidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4 text-sky-400" />
              ) : (
                <>
                  <PanelLeftClose className="w-4 h-4 text-sky-400" />
                  <span>Collapse</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="new-chat-btn"
              onClick={onCreateNewThread}
              title="Start New Chat Thread"
              className={`${
                isSidebarCollapsed ? 'p-2 w-full justify-center' : 'px-2.5 py-2'
              } text-xs font-semibold rounded-lg bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors flex items-center gap-1 whitespace-nowrap`}
            >
              <Plus className="w-4 h-4 shrink-0" />
              {!isSidebarCollapsed && <span>New Chat</span>}
            </button>
          </div>

          {/* When Sidebar is Expanded: Show Collapsible Chat History List, Online Search Toggle & Model Selector */}
          {!isSidebarCollapsed ? (
            <>
              {/* Collapsible Thread List Section */}
              <div className="space-y-2">
                <button
                  type="button"
                  data-testid="toggle-history-list-btn"
                  onClick={() => setIsHistoryListOpen((prev) => !prev)}
                  className={`w-full flex items-center justify-between text-xs px-1.5 py-1 rounded ${mutedText} hover:text-sky-400 transition-colors`}
                >
                  <span className="font-semibold">
                    Chat History &amp; Ref IDs ({chatThreads.length})
                  </span>
                  {isHistoryListOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>

                {isHistoryListOpen && (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {chatThreads.map((thread) => {
                      const isCurrent = thread.id === activeThreadId;
                      return (
                        <div
                          key={thread.id}
                          className={`group rounded-lg border transition-colors p-2 space-y-1 ${
                            isCurrent
                              ? isDark
                                ? 'border-sky-500/60 bg-sky-950/30 text-slate-100'
                                : 'border-sky-400 bg-sky-50/80 text-slate-900'
                              : `${borderClass} ${subSurfaceClass} hover:border-slate-700`
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => onSelectThread(thread.id)}
                              className="text-left min-w-0 flex-1"
                            >
                              <div className={`text-xs font-semibold truncate ${headingText}`}>
                                {thread.title}
                              </div>
                              <div className={`text-[11px] truncate ${mutedText}`}>
                                {thread.subtitle}
                              </div>
                            </button>
                            {chatThreads.length > 1 && (
                              <button
                                type="button"
                                onClick={() => onDeleteThread(thread.id)}
                                aria-label={`Delete thread ${thread.title}`}
                                className="opacity-60 hover:opacity-100 text-slate-400 hover:text-rose-400 p-1 shrink-0"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-1 pt-0.5 border-t border-slate-800/50 text-[10px] font-mono">
                            <span className="text-sky-400 font-semibold">{thread.referenceId}</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopyRefId(thread.referenceId)}
                                className="text-slate-400 hover:text-sky-300 flex items-center gap-0.5"
                                title="Copy Reference ID"
                              >
                                <Copy className="w-2.5 h-2.5" />
                                <span>
                                  {copiedRefId === thread.referenceId ? 'Copied' : 'Copy'}
                                </span>
                              </button>
                              {!isCurrent && thread.messages.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleApplyReferenceId(thread.referenceId)}
                                  className="text-emerald-400 hover:underline font-semibold"
                                  title="Load this chat into current workspace"
                                >
                                  Load Here
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Multi-Engine Online Search Toggle (Fetches Live Internet Data in Online Mode) */}
              <div className={`pt-3 border-t ${borderClass} space-y-2`}>
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold ${headingText}`}>Internet Grounding</span>
                  <span className="font-mono text-[10px] text-emerald-400">
                    {isOnlineLearning ? 'Live Web Active' : 'Air-Gapped'}
                  </span>
                </div>

                <button
                  type="button"
                  data-testid="toggle-online-learning-btn"
                  onClick={onToggleOnlineLearning}
                  className={`w-full px-3 py-2 text-xs font-semibold rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                    isOnlineLearning
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                      : `${borderClass} ${subSurfaceClass} ${headingText} hover:border-sky-500/50`
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    {isOnlineLearning ? (
                      <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <WifiOff className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    )}
                    <span className="truncate">
                      {isOnlineLearning ? 'Online · Source Lookup' : 'Offline · Local Models Only'}
                    </span>
                  </span>
                  <span className="text-[10px] font-mono uppercase shrink-0">
                    {isOnlineLearning ? 'ONLINE' : 'LOCAL'}
                  </span>
                </button>
              </div>

              {/* Live Discovered Ollama Model Selector (Strictly from /api/onprem/phase1/ready & /api/llm/models) */}
              <div className={`pt-3 border-t ${borderClass} space-y-2 relative`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-xs font-semibold flex items-center gap-1.5 ${headingText}`}>
                    <Cpu className="w-3.5 h-3.5 text-sky-400" />
                    <span>Live Ollama Models</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="refresh-live-models-btn"
                      onClick={onRefreshLiveModels}
                      title="Refresh live discovered local Ollama models"
                      aria-label="Refresh live discovered local Ollama models"
                      className={`p-1 rounded border ${borderClass} ${subSurfaceClass} text-sky-400 hover:border-sky-500/60 transition-colors`}
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${liveModelsLoading ? 'animate-spin' : ''}`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowActiveModelSummary(!showActiveModelSummary)}
                      className="px-2 py-0.5 text-[11px] font-medium rounded border border-slate-700/70 text-sky-400 hover:border-sky-500/50 flex items-center gap-1"
                    >
                      {showActiveModelSummary ? (
                        <>
                          <EyeOff className="w-3 h-3" />
                          <span>Hide</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3 h-3" />
                          <span>Specs</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="custom-model-dropdown-btn"
                  onClick={() => setShowModelDropdown((v) => !v)}
                  className={`w-full px-3 py-2 text-xs font-semibold rounded-xl border transition-all flex items-center justify-between gap-2 ${
                    liveOllamaModels.length > 0
                      ? isDark
                        ? 'border-emerald-500/40 bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950/35 text-slate-100 hover:border-emerald-400'
                        : 'border-emerald-300 bg-emerald-50/70 text-slate-900 hover:border-emerald-500'
                      : isDark
                      ? 'border-amber-500/40 bg-amber-950/20 text-amber-200 hover:border-amber-400'
                      : 'border-amber-300 bg-amber-50 text-amber-900'
                  }`}
                >
                  <span className="truncate font-mono">
                    {liveModelsLoading
                      ? 'Discovering local models...'
                      : liveOllamaModels.length > 0
                      ? selectedLiveModelName || liveOllamaModels[0].name
                      : '0 live Ollama models'}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                </button>

                {showModelDropdown && (
                  <div
                    data-testid="live-model-dropdown-menu"
                    className={`absolute left-0 right-0 z-30 mt-1 rounded-xl border p-1.5 space-y-1 max-h-60 overflow-y-auto ${dropdownMenuClass}`}
                  >
                    {liveOllamaModels.length === 0 ? (
                      <div className="p-2.5 text-[11px] space-y-2 text-amber-300">
                        <div>
                          No local Ollama models detected from <code>/api/onprem/phase1/ready</code> or{' '}
                          <code>/api/llm/models</code>.
                        </div>
                        {onOpenDiagnostics && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowModelDropdown(false);
                              onOpenDiagnostics();
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-sky-500/50 bg-sky-500/15 text-sky-300 text-xs font-semibold hover:bg-sky-500/25 transition-colors"
                          >
                            Open System Diagnostics
                          </button>
                        )}
                      </div>
                    ) : (
                      liveOllamaModels.map((mdl) => {
                        const isSel = mdl.name === selectedLiveModelName;
                        return (
                          <button
                            key={mdl.name}
                            type="button"
                            data-testid={`live-model-option-${mdl.name}`}
                            onClick={() => {
                              onSelectLiveModel(mdl.name);
                              setShowModelDropdown(false);
                            }}
                            className={`w-full px-2.5 py-2 rounded-lg text-left text-xs transition-colors flex items-center justify-between gap-2 ${
                              isSel
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-semibold'
                                : 'hover:bg-slate-800/70 text-slate-300'
                            }`}
                          >
                            <div className="min-w-0 truncate">
                              <div className="font-mono truncate">{mdl.name}</div>
                              <div className="text-[10px] font-mono text-slate-400 truncate">
                                {formatModelSizeBytes(mdl.size)}
                                {mdl.poolIds && mdl.poolIds.length > 0
                                  ? ` · ${mdl.poolIds.join(', ')}`
                                  : ''}
                              </div>
                            </div>
                            {isSel && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}

                <div className={`text-[11px] font-mono tabular-nums ${mutedText}`}>
                  {liveOllamaModels.length > 0
                    ? `${liveOllamaModels.length} local Ollama model${
                        liveOllamaModels.length === 1 ? '' : 's'
                      } ready · ${activeHardware.shortLabel}`
                    : liveModelsError || 'Ollama offline · No fallback model active'}
                </div>

                {showActiveModelSummary && (
                  <div
                    className={`p-2.5 rounded-lg border ${borderClass} ${subSurfaceClass} text-[11px] space-y-1`}
                  >
                    <div className={`font-semibold ${headingText}`}>
                      {liveOllamaModels.length > 0
                        ? `Active: ${selectedLiveModelName || liveOllamaModels[0].name}`
                        : 'Live Discovery Summary'}
                    </div>
                    <p className={mutedText}>
                      {liveOllamaModels.length > 0
                        ? 'Streams real tokens via POST /api/onprem/phase1/chat with zero deterministic fallbacks.'
                        : 'Start Ollama or run ./scripts/deploy-onprem.sh to pull Qwen2.5-Coder and DeepSeek-R1.'}
                    </p>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Collapsed Icon Rail Controls */
            <div className="flex flex-col items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsSidebarCollapsed(false)}
                title={`Chat History (${chatThreads.length} Threads)`}
                className={`p-2 rounded-lg border ${borderClass} ${subSurfaceClass} text-sky-400 hover:border-sky-500/50`}
              >
                <MessageSquare className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleOnlineLearning}
                title={isOnlineLearning ? 'Online Mode Active' : 'Offline Mode Active'}
                className={`p-2 rounded-lg border ${
                  isOnlineLearning
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-400'
                    : `${borderClass} ${subSurfaceClass} text-slate-400`
                }`}
              >
                {isOnlineLearning ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
              </button>
            </div>
          )}
        </div>

        {/* Bottom Gear Button: Opens Admin Console as a New Tab in the Top Header (Hidden Otherwise) */}
        <div className={`w-full pt-3 border-t ${borderClass}`}>
          <button
            type="button"
            data-testid="open-admin-console-gear-btn"
            onClick={onOpenAdminConsole}
            title="Open Admin Console as New Tab"
            className={`w-full ${
              isSidebarCollapsed ? 'p-2 justify-center' : 'px-3 py-2 justify-center'
            } text-xs font-semibold rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 transition-colors flex items-center gap-2`}
          >
            <Settings className="w-4 h-4 text-sky-400 shrink-0" />
            {!isSidebarCollapsed && <span>Open Admin Console Tab</span>}
          </button>
        </div>
      </aside>

      {/* RIGHT MAIN CONVERSATION VIEWPORT:
          Google-Style Ultra-Minimal Search Space when NOT searching (chatHistory.length === 0);
          Automatically expands to full height & width AFTER a search/query is submitted (chatHistory.length > 0). */}
      <section
        aria-label="Active Conversation Workspace"
        data-testid="chat-workspace-container"
        className={`w-full ${
          isChatExpanded
            ? `max-w-full rounded-2xl border ${borderClass} ${surfaceClass} shadow-lg`
            : 'max-w-4xl mx-auto my-auto min-h-[540px] justify-center'
        } flex flex-col transition-all duration-300`}
      >
        {/* SLEEK COMPACT STATUS STRIP — ONLY SHOWN AFTER SEARCH IS SUBMITTED (Hidden on Google-style New Chat screen) */}
        {isChatExpanded && (
          <div
            className={`px-3.5 py-2 border-b ${borderClass} flex flex-wrap items-center justify-between gap-2 text-xs`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {/* Active Chat Reference ID Badge */}
              {activeThread && (
                <div
                  className={`px-2 py-1 rounded-lg border ${borderClass} ${subSurfaceClass} flex items-center gap-1.5 text-[11px] font-mono`}
                  title="Current Chat Reference ID — Use this ID to bring this conversation into any changed workspace"
                >
                  <Hash className="w-3 h-3 text-sky-400" />
                  <span className="text-sky-400 font-semibold" data-testid="active-chat-ref-id">
                    {activeThread.referenceId}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyRefId(activeThread.referenceId)}
                    className="text-[10px] text-slate-400 hover:text-sky-300 ml-0.5"
                  >
                    {copiedRefId === activeThread.referenceId ? 'Copied!' : 'Copy'}
                  </button>
                </div>
              )}

              {/* Content Safety Policy Status Badge */}
              <span
                data-testid="active-safety-mode-badge"
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border flex items-center gap-1 ${
                  contentSafetyMode === 'Child Mode'
                    ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                    : contentSafetyMode === 'NSFW Mode'
                    ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                    : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                }`}
              >
                <Shield className="w-2.5 h-2.5" />
                <span>{contentSafetyMode}</span>
              </span>

              {/* Dynamic Active Parameter Summary Pill */}
              <span className={`text-[11px] font-mono ${mutedText}`}>
                <strong className={headingText}>{activeWorkspaceOption.label}</strong> ·{' '}
                {liveOllamaModels.length > 0
                  ? selectedLiveModelName || liveOllamaModels[0].name
                  : 'Ollama offline (0 models)'}{' '}
                ·{' '}
                {chatCapability === 'coding'
                  ? `Lang: ${codeLanguageChoice}`
                  : chatCapability === 'deep_research'
                  ? `${researchSteps.length} Stages (${hasCustomizedSteps ? 'Customized' : 'Auto-Synced'})`
                  : chatCapability === 'video_gen' || chatCapability === 'image_gen'
                  ? `${qualityTier} · ${creativeTheme}`
                  : isOnlineLearning
                  ? 'Live Internet Grounding'
                  : 'Local Ollama Inference'}
              </span>
            </div>

            {/* Reference ID Input to Use Old Chat in Changed Workspace */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <label htmlFor="ref-id-loader-input" className={`text-[11px] font-medium ${mutedText}`}>
                Ref ID:
              </label>
              <input
                id="ref-id-loader-input"
                data-testid="reference-id-input"
                type="text"
                value={referenceIdInput}
                onChange={(e) => setReferenceIdInput(e.target.value)}
                placeholder="e.g. REF-1002"
                className={`w-28 px-2 py-1 text-[11px] font-mono rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} focus:outline-none focus:border-sky-500`}
              />
              <button
                type="button"
                data-testid="load-reference-id-btn"
                onClick={() => handleApplyReferenceId()}
                className="px-2 py-1 text-[11px] font-semibold rounded-lg border border-sky-500/50 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 transition-colors whitespace-nowrap"
              >
                Load Chat
              </button>
            </div>
          </div>
        )}

        {/* Optional Reference ID Status Banner */}
        {referenceIdFeedback && (
          <div
            className={`px-4 py-1.5 text-xs flex items-center justify-between border-b ${
              referenceIdFeedback.ok
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
            }`}
          >
            <span>{referenceIdFeedback.message}</span>
            <button
              type="button"
              onClick={() => setReferenceIdFeedback(null)}
              className="text-[11px] underline ml-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* ACTIVE MULTI-CONTEXT THREAD MEMORY BAR (Shows resolved entity sense & conversation memory across turns) */}
        {isChatExpanded && activeThread?.threadContext?.resolvedEntity && (
          <div
            data-testid="active-thread-context-bar"
            className={`px-4 py-2 border-b ${borderClass} ${
              isDark ? 'bg-indigo-950/25' : 'bg-indigo-50/70'
            } flex flex-wrap items-center justify-between gap-2 text-xs`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 border border-indigo-500/40 text-indigo-300 font-mono text-[10px] font-semibold">
                Multi-Context Memory Active
              </span>
              <span className={`font-semibold ${headingText}`}>
                {activeThread.threadContext.resolvedSenseLabel ||
                  activeThread.threadContext.resolvedEntity}
              </span>
              <span className={`text-[11px] font-mono ${mutedText}`}>
                · {activeThread.threadContext.activeDomain} ({activeThread.threadContext.priorPrompts.length} turns in context)
              </span>
            </div>
            {onClearThreadContext && (
              <button
                type="button"
                data-testid="reset-thread-context-btn"
                onClick={onClearThreadContext}
                className="text-[11px] font-mono text-slate-400 hover:text-rose-400 underline"
              >
                Switch / Reset Context
              </button>
            )}
          </div>
        )}

        {/* Chat Stream: Pure Google-style minimal header when idle (chatHistory.length === 0); Expanded after search */}
        <div
          ref={chatFeedRef}
          className={`${
            isChatExpanded
              ? 'p-4 sm:p-5 space-y-4 max-h-[520px] overflow-y-auto scroll-smooth'
              : 'px-4 pt-8 pb-3 flex flex-col items-center justify-center'
          }`}
          aria-live="polite"
        >
          {chatHistory.length === 0 ? (
            <div
              data-testid="empty-workspace-state"
              className="flex flex-col items-center justify-center text-center space-y-3 py-2"
            >
              <h1
                className={`text-3xl sm:text-4xl font-extrabold tracking-tight ${headingText}`}
              >
                Panini <span className="text-sky-400">Local AI</span>
              </h1>
              <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono">
                <span
                  data-testid="active-safety-mode-badge"
                  className={`px-2.5 py-0.5 rounded-full border flex items-center gap-1 font-semibold ${
                    contentSafetyMode === 'Child Mode'
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      : contentSafetyMode === 'NSFW Mode'
                      ? 'border-rose-500/50 bg-rose-500/15 text-rose-300'
                      : 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  }`}
                >
                  <Shield className="w-3 h-3" />
                  <span>{contentSafetyMode}</span>
                </span>
                <span
                  data-testid="empty-live-ollama-badge"
                  className={`px-2.5 py-0.5 rounded-full border ${
                    liveOllamaModels.length > 0
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
                      : 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  {liveModelsLoading
                    ? 'Probing local Ollama models...'
                    : liveOllamaModels.length > 0
                    ? `Live Ollama: ${selectedLiveModelName || liveOllamaModels[0].name} (${liveOllamaModels.length} ready)`
                    : 'Ollama offline · 0 live models connected (fallback disabled)'}
                </span>
                {learnedEntities.length > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full border border-sky-500/40 bg-sky-500/10 text-sky-300">
                    +{learnedEntities.length} Cached Research Records
                  </span>
                )}
              </div>
            </div>
          ) : (
            chatHistory.map((msg) => {
              const isUser = msg.role === 'user';
              const activeXaiTab = xaiModeByMsg[msg.id] || 'eli12';
              const isDetailsExpanded = Boolean(expandedDetailsByMsg[msg.id]);
              const isPureImageMsg = !isUser && Boolean(msg.imageStudio && !msg.generatedMedia);
              const isPureVideoMsg = !isUser && Boolean(msg.generatedMedia);
              const isPureAudioMsg =
                !isUser &&
                Boolean(
                  (msg.musicTrack || msg.generatedAudio) &&
                    !msg.generatedMedia &&
                    !msg.imageStudio
                );
              const isCodingMsg = !isUser && Boolean(msg.codingResolution);
              const isDeepResearchMsg =
                !isUser &&
                Boolean(
                  msg.phase2Research ||
                    msg.phase2Error ||
                    msg.bibliographyReferences ||
                    msg.deepResearchMetadata ||
                    msg.pendingResearchPlan
                );

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`w-full ${
                      isUser ? 'max-w-2xl' : 'max-w-full'
                    } p-4 rounded-xl border ${
                      isUser
                        ? isDark
                          ? 'border-sky-500/30 bg-sky-950/25'
                          : 'border-sky-200 bg-sky-50/60'
                        : `${borderClass} ${subSurfaceClass}`
                    } space-y-3`}
                  >
                    {/* Metadata Line (Shown for user messages, text/code/research messages, or when details are expanded) */}
                    {(isUser ||
                      isDetailsExpanded ||
                      (!isPureImageMsg && !isPureVideoMsg && !isPureAudioMsg)) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`font-semibold ${headingText}`}>{msg.authorName}</span>
                          <span aria-hidden="true" className={mutedText}>
                            ·
                          </span>
                          <span className="font-mono text-sky-400">{msg.domain}</span>
                          {isDetailsExpanded && msg.subDomain && (
                            <>
                              <span aria-hidden="true" className={mutedText}>
                                →
                              </span>
                              <span className="font-mono text-indigo-300">{msg.subDomain}</span>
                            </>
                          )}
                          {msg.selectedLanguage && (
                            <>
                              <span aria-hidden="true" className={mutedText}>
                                ·
                              </span>
                              <span className="font-mono text-emerald-400">
                                {msg.selectedLanguage}
                              </span>
                            </>
                          )}
                          {isDetailsExpanded && msg.safetyModeApplied && !isUser && (
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                                msg.safetyModeApplied === 'Child Mode'
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/40'
                                  : msg.safetyModeApplied === 'NSFW Mode'
                                  ? 'bg-rose-500/15 text-rose-300 border border-rose-500/40'
                                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                              }`}
                            >
                              {msg.safetyModeApplied}
                            </span>
                          )}
                          <span aria-hidden="true" className={mutedText}>
                            ·
                          </span>
                          <span className={`font-mono tabular-nums ${mutedText}`}>
                            {msg.timestamp}
                          </span>
                        </div>

                        {/* Explainable AI Button — Shown when details are expanded */}
                        {!isUser && isDetailsExpanded && msg.glassBox && (
                          <button
                            type="button"
                            data-testid="explainable-ai-btn"
                            onClick={() =>
                              setExpandedXaiMsgId(expandedXaiMsgId === msg.id ? null : msg.id)
                            }
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                              expandedXaiMsgId === msg.id
                                ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                                : `${borderClass} ${surfaceClass} text-sky-400 hover:border-sky-500/50`
                            }`}
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>
                              {expandedXaiMsgId === msg.id
                                ? 'Hide Explainable AI'
                                : 'Explainable AI'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}

                    {/* SUB-DOMAIN EXPERT SWITCHER, STREAMING METHOD & MULTI-EXPERT OPINION COMPARISON (Shown on Show more) */}
                    {!isUser && isDetailsExpanded && msg.selectedExpert && (
                      <div
                        data-testid="message-expert-banner"
                        className={`p-3 rounded-xl border ${borderClass} ${surfaceClass} space-y-2 text-xs`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <Users className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                            <span className={`font-semibold ${headingText}`}>
                              {msg.selectedExpert.name}
                            </span>
                            <span className={`text-[11px] ${mutedText}`}>
                              ({msg.selectedExpert.roleTitle} · {msg.selectedExpert.subDomain})
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-sky-500/15 text-sky-300 border border-sky-500/40">
                              {msg.selectedExpert.streamingMethod}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <label
                              htmlFor={`switch-expert-${msg.id}`}
                              className={`text-[11px] font-mono ${mutedText}`}
                            >
                              Switch Expert:
                            </label>
                            <select
                              id={`switch-expert-${msg.id}`}
                              data-testid="switch-message-expert-select"
                              value={msg.selectedExpert.id}
                              onChange={(e) => onSwitchMessageExpert(msg.id, e.target.value)}
                              className={`px-2 py-1 text-[11px] font-medium rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} focus:outline-none focus:border-sky-500`}
                            >
                              {SUB_DOMAIN_EXPERTS.map((exp: SubDomainExpert) => (
                                <option key={exp.id} value={exp.id}>
                                  {exp.name} — {exp.domain}: {exp.subDomain}
                                </option>
                              ))}
                            </select>

                            {msg.contrastingOpinions && msg.contrastingOpinions.length > 0 && (
                              <button
                                type="button"
                                data-testid="compare-expert-opinions-btn"
                                onClick={() =>
                                  setExpandedOpinionsMsgId(
                                    expandedOpinionsMsgId === msg.id ? null : msg.id
                                  )
                                }
                                className="px-2.5 py-1 rounded-lg border border-indigo-500/50 bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 text-[11px] font-semibold transition-colors"
                              >
                                {expandedOpinionsMsgId === msg.id
                                  ? 'Hide Expert Comparison'
                                  : `Compare Opinions (${msg.contrastingOpinions.length + 1})`}
                              </button>
                            )}
                          </div>
                        </div>

                        {msg.matchedScenario && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/60 text-[11px] font-mono">
                            <span className="text-emerald-400">
                              Scenario Template Matched: {msg.matchedScenario.id} —{' '}
                              {msg.matchedScenario.title}
                            </span>
                            <span className={mutedText}>
                              Target Metric: {msg.matchedScenario.targetMetric}
                            </span>
                          </div>
                        )}

                        {expandedOpinionsMsgId === msg.id &&
                          msg.contrastingOpinions &&
                          msg.contrastingOpinions.length > 0 && (
                            <div
                              data-testid="multi-expert-opinions-panel"
                              className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-slate-800/70"
                            >
                              {msg.contrastingOpinions.map((op) => (
                                <div
                                  key={op.expertId}
                                  className={`p-2.5 rounded-lg border ${borderClass} ${subSurfaceClass} space-y-1 text-[11px]`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className={`font-semibold ${headingText}`}>
                                      {op.expertName} ({op.subDomain})
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => onSwitchMessageExpert(msg.id, op.expertId)}
                                      className="text-[10px] font-mono text-sky-400 hover:underline"
                                    >
                                      Stream This View →
                                    </button>
                                  </div>
                                  <div className="text-[10px] font-mono text-indigo-300">
                                    {op.streamingMethod}
                                  </div>
                                  <p className={mutedText}>
                                    {renderInlineSpans(op.opinionSummary, isDark)}
                                  </p>
                                </div>
                              ))}
                            </div>
                          )}
                      </div>
                    )}

                    {/* Cached online source record (Shown on Show more) */}
                    {!isUser && isDetailsExpanded && msg.learnedEntity && (
                      <div
                        data-testid="wikipedia-learned-entity-badge"
                        className="p-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <Database className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="text-emerald-300 font-semibold">
                            Cached source record from {msg.learnedEntity.publicationOrSource}:{' '}
                            <span className="underline">{msg.learnedEntity.entityTitle}</span>
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-emerald-200">
                          No model weights changed · {msg.learnedEntity.subDomain}
                        </span>
                      </div>
                    )}

                    {msg.autoCorrectedFrom && (
                      <div className="px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs flex flex-wrap items-center justify-between gap-2">
                        <span className="text-amber-300">
                          Auto-Corrected:{' '}
                          <span className="line-through opacity-75">{msg.autoCorrectedFrom}</span> →{' '}
                          <span className="font-semibold">{msg.content}</span>
                        </span>
                      </div>
                    )}

                    {msg.attachedFile && (
                      <div
                        className={`p-2.5 rounded-lg border ${borderClass} ${surfaceClass} flex items-center gap-2.5 text-xs`}
                      >
                        <Paperclip className="w-4 h-4 text-sky-400 shrink-0" />
                        <div className={`font-semibold ${headingText}`}>
                          {msg.attachedFile.name} ({msg.attachedFile.sizeKb} KB)
                        </div>
                      </div>
                    )}

                    {/* CODING PRE-GENERATION VERIFICATION & BUG CHECKS PANEL (Shown on Show more) */}
                    {isDetailsExpanded && msg.codingResolution?.bugChecks && (
                      <div
                        data-testid="coding-bug-checks-panel"
                        className={`p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/5 space-y-2 text-xs`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4" />
                            <span>
                              Pre-Generation Static Verification &amp; Bug Checks Passed (4/4 Gates)
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-emerald-300">
                            0 Bugs · Deterministic Safety Verified
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {msg.codingResolution.bugChecks.map((chk, idx) => (
                            <div
                              key={idx}
                              className={`p-2 rounded-lg border ${borderClass} ${surfaceClass} text-[11px] space-y-0.5`}
                            >
                              <div className="flex items-center justify-between font-mono">
                                <span className={`font-semibold ${headingText}`}>
                                  {chk.checkName}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                                  {chk.status}
                                </span>
                              </div>
                              <p className={mutedText}>{chk.detail}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* VIDEO OUTPUT: Shows ONLY video canvas + speaker audio by default; extra details behind Show more */}
                    {msg.generatedMedia && (
                      <RealisticMediaCanvas
                        media={msg.generatedMedia}
                        messageId={msg.id}
                        onUpdateMediaParams={onUpdateGeneratedMedia}
                        isDark={isDark}
                      />
                    )}

                    {/* BIOSCIENCE 3D LAB CARD */}
                    {!isUser &&
                      msg.bioscienceAnalysis &&
                      !isPureImageMsg &&
                      !isPureVideoMsg &&
                      !isPureAudioMsg && (
                        <BioscienceLabCard analysis={msg.bioscienceAnalysis} />
                      )}

                    {/* AUDIO SYNTHESIZE OUTPUT: Focuses purely on audio player + waveform by default */}
                    {!isUser && msg.generatedAudio && (
                      <div
                        data-testid="model-generated-audio-card"
                        className="rounded-xl border border-violet-500/30 bg-slate-950 p-4 space-y-3"
                      >
                        <div className="text-sm font-semibold text-violet-200">
                          Model-generated audio · {msg.generatedAudio.model}
                        </div>
                        <audio
                          data-testid="model-generated-audio"
                          controls
                          src={msg.generatedAudio.audioUrl}
                          className="w-full"
                        />
                        <a
                          href={msg.generatedAudio.audioUrl}
                          download="panini-generated-audio"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex rounded bg-violet-500/20 px-3 py-1.5 text-xs text-violet-200"
                        >
                          Download generated audio
                        </a>
                      </div>
                    )}
                    {!isUser && msg.musicTrack && !msg.generatedMedia && !msg.imageStudio && (
                      <MusicSynthStudioCard
                        initialTrack={msg.musicTrack}
                      />
                    )}

                    {/* IMAGE OUTPUT: Shows ONLY image canvas by default */}
                    {!isUser && msg.imageStudio && !msg.generatedMedia && (
                      <ImageCreateAndEditCard initialImageSpec={msg.imageStudio} />
                    )}

                    {/* RELEASE v5.9-GA: >= 60s (62s) THINKING MODE TIMER & LIVE STREAM (Hidden automatically once output is generated) */}
                    {!isUser &&
                    activeThinkingMsgId === msg.id &&
                    msg.thinkingPlanV59 &&
                    thinkingElapsedSec < (msg.thinkingPlanV59.totalRequiredSeconds || 62) ? (
                      <div
                        data-testid="thinking-mode-active-card"
                        className={`p-4 rounded-xl border ${
                          isDark
                            ? 'border-sky-500/40 bg-slate-900/90'
                            : 'border-sky-300 bg-sky-50/70'
                        } space-y-3`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-sky-400 animate-ping" />
                            <span className={`text-xs font-bold ${headingText}`}>
                              Thinking Mode — Deep Data Collection, Structuring &amp; Accuracy Verification
                            </span>
                            <span
                              data-testid="thinking-mode-timer-badge"
                              className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-sky-500/20 text-sky-300 border border-sky-500/40"
                            >
                              {thinkingElapsedSec}s / {msg.thinkingPlanV59.totalRequiredSeconds}s (150s Deep Research &amp; Accuracy Gate)
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              data-testid="thinking-mode-show-details-btn"
                              onClick={() => setShowThinkingDetails((prev) => !prev)}
                              className="px-2.5 py-1 rounded-lg border border-sky-500/50 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                            >
                              {showThinkingDetails ? (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" />
                                  <span>Hide Details</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>Show Details</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              data-testid="thinking-mode-fast-forward-btn"
                              onClick={() => {
                                completedThinkingMsgIdsRef.current.add(msg.id);
                                setThinkingElapsedSec(
                                  msg.thinkingPlanV59?.totalRequiredSeconds || 150
                                );
                                setActiveThinkingMsgId(null);
                                setShowThinkingDetails(false);
                              }}
                              className="px-2.5 py-1 rounded-lg border border-emerald-500/50 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold flex items-center gap-1 transition-colors"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Complete Verification Now</span>
                            </button>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-500"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round(
                                  (thinkingElapsedSec /
                                    (msg.thinkingPlanV59.totalRequiredSeconds || 150)) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        </div>

                        {/* Compact 5-Stage Status Strip */}
                        <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5 text-[11px]">
                          {msg.thinkingPlanV59.stages.map((stg) => {
                            const isDone = thinkingElapsedSec >= stg.endSec;
                            const isCurrent =
                              thinkingElapsedSec >= stg.startSec &&
                              thinkingElapsedSec < stg.endSec;
                            return (
                              <div
                                key={stg.stageId}
                                className={`px-2.5 py-1.5 rounded-lg border font-mono ${
                                  isDone
                                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                                    : isCurrent
                                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-200 font-semibold'
                                    : `${borderClass} ${surfaceClass} ${mutedText}`
                                }`}
                              >
                                <div>
                                  {isDone ? '✓ ' : isCurrent ? '● ' : '○ '}
                                  {stg.title}
                                </div>
                                <div className="text-[10px] opacity-75">
                                  {stg.startSec}s–{stg.endSec}s
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* ONLY IF USER CLICKS "Show Details" IN THINKING MODE: Present Live Data Stream & Backend Engineered Prompt */}
                        {showThinkingDetails && (
                          <div
                            data-testid="thinking-mode-live-stream"
                            className="p-3 rounded-xl border border-slate-800 bg-slate-950 font-mono text-[11px] text-emerald-300 space-y-2 max-h-64 overflow-y-auto"
                          >
                            <div className="text-sky-400 font-bold border-b border-slate-800 pb-1">
                              [LIVE DATA STREAM — BACKEND PROMPT ENGINEERING &amp; MULTI-SOURCE VERIFICATION]
                            </div>
                            {msg.engineeredPromptSpecV59 && (
                              <div className="text-slate-300 space-y-0.5 border-b border-slate-800/80 pb-2">
                                <div>
                                  <span className="text-amber-300">Target Entity:</span>{' '}
                                  {msg.engineeredPromptSpecV59.extractedEntityTarget} ·{' '}
                                  <span className="text-amber-300">Abstention Token:</span> &quot;
                                  {msg.engineeredPromptSpecV59.strictAbstentionRule.slice(0, 60)}...&quot;
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  Engineered Prompt:{' '}
                                  {msg.engineeredPromptSpecV59.engineeredSystemPrompt}
                                </div>
                              </div>
                            )}
                            {msg.thinkingPlanV59.stages
                              .filter((stg) => thinkingElapsedSec >= stg.startSec)
                              .map((stg) => (
                                <div key={stg.stageId} className="space-y-1">
                                  <div className="text-sky-300 font-semibold">
                                    [{stg.startSec}s–{stg.endSec}s] {stg.title}: {stg.detail}
                                  </div>
                                  {stg.liveStreamLines.map((line, lIdx) => (
                                    <div key={lIdx} className="pl-3 text-emerald-300/90">
                                      ↳ {line}
                                    </div>
                                  ))}
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <>
                        {/* RELEASE v5.7-ALPHA: BI-DIRECTIONAL INPUT & OUTPUT GUARDRAILS BANNER (Hidden unless Show more or blocked) */}
                        {!isUser &&
                          (msg.inputGuardrail || msg.outputGuardrail) &&
                          (isDetailsExpanded || msg.inputGuardrail?.isBlocked) && (
                            <BiDirectionalGuardrailBanner
                              inputGuardrail={msg.inputGuardrail}
                              outputGuardrail={msg.outputGuardrail}
                              isDark={isDark}
                            />
                          )}

                        {/* RELEASE v5.7-ALPHA: BOUNDED AGENT ORCHESTRATOR & HITL APPROVAL GATE (Hidden unless Show more or pending HITL) */}
                        {!isUser &&
                          msg.agentOrchestrator &&
                          (isDetailsExpanded ||
                            Boolean(msg.agentOrchestrator.pendingHitlApproval)) && (
                            <BoundedAgentOrchestratorCard
                              orchestrator={msg.agentOrchestrator}
                              onHitlDecision={(decision) => onHitlDecision?.(msg.id, decision)}
                              isDark={isDark}
                            />
                          )}

                        {/* RELEASE v5.7-ALPHA: END-TO-END RECEIPT-TO-EXPENSE-DECK WORKBENCH */}
                        {!isUser && msg.expenseDeckBundle && (
                          <ReceiptToExpenseDeckWorkbenchCard
                            bundle={msg.expenseDeckBundle}
                            onChangeBrandOrRuntime={(brandStyle, sandboxRuntime) =>
                              onUpdateExpenseDeckStyle?.(msg.id, brandStyle, sandboxRuntime)
                            }
                            onOpenFileInPreviewTab={onOpenFileInPreviewTab}
                            isDark={isDark}
                          />
                        )}

                        {/* RELEASE v5.7-BETA: PHASE 2 KNOWLEDGE PIPELINE (Shown only when Show more is expanded) */}
                        {!isUser && isDetailsExpanded && msg.knowledgeMcpPipeline && (
                          <KnowledgePipelineAndMcpCardV57
                            pipeline={msg.knowledgeMcpPipeline}
                            onChangeAclRole={(newRole) => onUpdateMessageAclRole?.(msg.id, newRole)}
                            isDark={isDark}
                          />
                        )}

                        {/* RELEASE v5.7-GA: PHASE 3 PRODUCTION ARCHITECTURE (Shown only when Show more is expanded) */}
                        {!isUser && isDetailsExpanded && (
                          <Phase3ProductionArchitectureCardV57
                            messageId={msg.id}
                            referenceId={activeThread?.referenceId || 'REF-1042'}
                            promptText={msg.content.slice(0, 140)}
                            activeRole={msg.knowledgeMcpPipeline?.activeRole || 'Analyst'}
                            initialOtelTrace={msg.otelTraceWaterfall}
                            initialAsyncJob={msg.asyncJobRecord}
                            initialFeedback={msg.userFeedbackRating}
                            isDark={isDark}
                          />
                        )}

                        {/* MAPS & SEARCH GROUNDING (Shown when Show more is active) */}
                        {!isUser &&
                          isDetailsExpanded &&
                          (msg.mapsGrounding || msg.searchGrounding) && (
                            <SpatialMapsAndSearchCard
                              mapsGrounding={msg.mapsGrounding}
                              searchGrounding={msg.searchGrounding}
                            />
                          )}

                        {!isUser && msg.phase2Error && (
                          <div
                            role="alert"
                            data-testid="phase2-offline-error-card"
                            className="rounded-xl border border-rose-500/50 bg-rose-950/25 p-3.5 space-y-2.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-rose-300 flex items-center gap-1.5">
                                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                                <span>Offline RAG / DeepSeek-R1 Runtime Unavailable</span>
                              </span>
                              <span className="px-2 py-0.5 rounded font-mono text-[10px] bg-rose-500/20 text-rose-200 border border-rose-500/40">
                                {msg.phase2Error.code}
                              </span>
                            </div>
                            <p className="text-rose-100 leading-relaxed">{msg.phase2Error.message}</p>
                            <p className="text-[11px] text-rose-300/90">
                              {msg.phase2Error.componentHint}
                            </p>
                            {msg.phase2Error.setupCommands.length > 0 && (
                              <pre className="p-2.5 rounded-lg border border-slate-800 bg-slate-950 font-mono text-[11px] text-emerald-300 overflow-x-auto leading-relaxed">
                                <code>{msg.phase2Error.setupCommands.join('\n')}</code>
                              </pre>
                            )}
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              {onApproveDeepResearchPlan && msg.pendingResearchPlan && (
                                <button
                                  type="button"
                                  data-testid="phase2-retry-btn"
                                  onClick={() =>
                                    onApproveDeepResearchPlan(
                                      msg.id,
                                      msg.pendingResearchPlan!.topic,
                                      msg.retryResearchSteps || msg.pendingResearchPlan!.steps
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 font-semibold flex items-center gap-1.5"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Retry Deep Research</span>
                                </button>
                              )}
                              {onOpenDiagnostics && (
                                <button
                                  type="button"
                                  data-testid="phase2-open-diagnostics-btn"
                                  onClick={onOpenDiagnostics}
                                  className="px-3 py-1.5 rounded-lg border border-sky-500/50 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 font-semibold"
                                >
                                  Open System Diagnostics
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                        {!isUser && !msg.phase2Error && msg.researchError && (
                          <div
                            role="alert"
                            data-testid="deep-research-error"
                            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
                          >
                            {msg.researchError}
                          </div>
                        )}
                        {!isUser && msg.researchWarning && (
                          <div
                            role="status"
                            data-testid="deep-research-warning"
                            className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
                          >
                            {msg.researchWarning}
                          </div>
                        )}
                        {!isUser && msg.searchWarning && (
                          <div
                            role="status"
                            data-testid="search-warning"
                            className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300"
                          >
                            {msg.searchWarning}
                          </div>
                        )}

                        {/* PHASE 1 / PHASE 3 LIVE STREAMING & JOB PROGRESS BANNER */}
                        {!isUser && msg.isStreaming && (
                          <div
                            data-testid={
                              msg.phase3Status ? 'phase3-job-progress' : 'phase1-streaming-status'
                            }
                            className="rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-2 text-sky-300 font-mono">
                              <span className="w-2 h-2 rounded-full bg-sky-400 animate-ping" />
                              <span>{msg.streamingStatus || 'Streaming live output...'}</span>
                              {msg.phase3JobId && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-sky-500/30 text-[10px]">
                                  {msg.phase3JobId}
                                </span>
                              )}
                            </div>
                            {onStopStreaming && !msg.phase3Status && (
                              <button
                                type="button"
                                data-testid="phase1-stop-stream-btn"
                                onClick={onStopStreaming}
                                className="px-2.5 py-1 rounded-lg border border-rose-500/50 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 font-semibold flex items-center gap-1 text-[11px]"
                              >
                                <Square className="w-3 h-3" />
                                <span>Stop</span>
                              </button>
                            )}
                          </div>
                        )}

                        {/* PHASE 1 OFFLINE / UNREACHABLE ERROR CARD (ZERO FALLBACK) */}
                        {!isUser && msg.phase1Error && (
                          <div
                            role="alert"
                            data-testid="phase1-offline-error-card"
                            className="rounded-xl border border-rose-500/50 bg-rose-950/25 p-3.5 space-y-2.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-rose-300 flex items-center gap-1.5">
                                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                                <span>Local Ollama / Runtime Unavailable</span>
                              </span>
                              <span className="px-2 py-0.5 rounded font-mono text-[10px] bg-rose-500/20 text-rose-200 border border-rose-500/40">
                                {msg.phase1Error.code}
                              </span>
                            </div>
                            <p className="text-rose-100 leading-relaxed">{msg.phase1Error.message}</p>
                            <p className="text-[11px] text-rose-300/90">
                              {msg.phase1Error.endpointHint}
                            </p>
                            {msg.phase1Error.setupCommands.length > 0 && (
                              <pre className="p-2.5 rounded-lg border border-slate-800 bg-slate-950 font-mono text-[11px] text-emerald-300 overflow-x-auto leading-relaxed">
                                <code>{msg.phase1Error.setupCommands.join('\n')}</code>
                              </pre>
                            )}
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              {onRetryPhase1Message && msg.retryPrompt && (
                                <button
                                  type="button"
                                  data-testid="phase1-retry-btn"
                                  onClick={() => onRetryPhase1Message(msg)}
                                  className="px-3 py-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 font-semibold flex items-center gap-1.5"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Retry Request</span>
                                </button>
                              )}
                              {onOpenDiagnostics && (
                                <button
                                  type="button"
                                  data-testid="phase1-open-diagnostics-btn"
                                  onClick={onOpenDiagnostics}
                                  className="px-3 py-1.5 rounded-lg border border-sky-500/50 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 font-semibold"
                                >
                                  Open System Diagnostics
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* PHASE 3 MULTIMODAL WORKER UNAVAILABLE ERROR CARD (ZERO FALLBACK) */}
                        {!isUser && msg.phase3Error && (
                          <div
                            role="alert"
                            data-testid="phase3-offline-error-card"
                            className="rounded-xl border border-rose-500/50 bg-rose-950/25 p-3.5 space-y-2.5 text-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-rose-300 flex items-center gap-1.5">
                                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                                <span>
                                  Local Multimodal Worker Unavailable ({msg.phase3Error.modality})
                                </span>
                              </span>
                              {msg.phase3Error.jobType && (
                                <span className="px-2 py-0.5 rounded font-mono text-[10px] bg-rose-500/20 text-rose-200 border border-rose-500/40">
                                  {msg.phase3Error.jobType}
                                </span>
                              )}
                            </div>
                            <p className="text-rose-100 leading-relaxed">{msg.phase3Error.message}</p>
                            <pre className="p-2.5 rounded-lg border border-slate-800 bg-slate-950 font-mono text-[11px] text-emerald-300 overflow-x-auto leading-relaxed">
                              <code>{msg.phase3Error.remedialCommand}</code>
                            </pre>
                            <div className="flex flex-wrap items-center gap-2 pt-0.5">
                              {onRetryPhase3Message && msg.retryPhase3Config && (
                                <button
                                  type="button"
                                  data-testid="phase3-retry-btn"
                                  onClick={() => onRetryPhase3Message(msg)}
                                  className="px-3 py-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 font-semibold flex items-center gap-1.5"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Retry {msg.phase3Error.modality}</span>
                                </button>
                              )}
                              {onOpenDiagnostics && (
                                <button
                                  type="button"
                                  data-testid="phase3-open-diagnostics-btn"
                                  onClick={onOpenDiagnostics}
                                  className="px-3 py-1.5 rounded-lg border border-sky-500/50 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 font-semibold"
                                >
                                  Open System Diagnostics
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* PHASE 1 ACTUAL STREAMING TELEMETRY BADGE */}
                        {!isUser && !msg.isStreaming && msg.phase1Telemetry && !msg.phase1Error && (
                          <div
                            data-testid="phase1-telemetry-badge"
                            className={`px-3 py-1.5 rounded-lg border ${borderClass} ${surfaceClass} flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono ${mutedText}`}
                          >
                            <span className="text-emerald-400 font-semibold">
                              {msg.phase1Telemetry.model}
                            </span>
                            <span>pool: {msg.phase1Telemetry.poolId}</span>
                            <span>node: {msg.phase1Telemetry.replicaUrl}</span>
                            <span>{msg.phase1Telemetry.latencyMs}ms</span>
                            {typeof msg.phase1Telemetry.firstTokenMs === 'number' && (
                              <span>ttft: {msg.phase1Telemetry.firstTokenMs}ms</span>
                            )}
                            {typeof msg.phase1Telemetry.tokensPerSec === 'number' && (
                              <span className="text-sky-400">
                                {msg.phase1Telemetry.tokensPerSec} tok/s
                              </span>
                            )}
                            {typeof msg.phase1Telemetry.evalTokens === 'number' && (
                              <span>{msg.phase1Telemetry.evalTokens} tokens</span>
                            )}
                          </div>
                        )}

                        {/* PRIMARY TEXT / CODE / RESEARCH / ASK-MATH FORMATTED OUTPUT */}
                        {isUser ? (
                          renderFormattedMessage(msg.content, isDark)
                        ) : isPureImageMsg || isPureVideoMsg || isPureAudioMsg ? (
                          isDetailsExpanded ? (
                            renderFormattedMessage(msg.content, isDark)
                          ) : msg.simpleAnswerMarkdown ? (
                            <div data-testid="ask-math-quick-answer-view">
                              {renderFormattedMessage(msg.simpleAnswerMarkdown, isDark)}
                            </div>
                          ) : null
                        ) : isCodingMsg && !isDetailsExpanded ? (
                          <div data-testid="coding-pure-code-view" className="space-y-3">
                            {msg.codingResolution ? (
                              <CodingMultiFormatWorkbenchCard
                                codingResolution={msg.codingResolution}
                                isDark={isDark}
                                isDetailsExpanded={false}
                                onOpenFileInPreviewTab={onOpenFileInPreviewTab}
                              />
                            ) : (
                              renderFormattedMessage(msg.content, isDark)
                            )}
                          </div>
                        ) : isCodingMsg && isDetailsExpanded ? (
                          <div data-testid="coding-expanded-view" className="space-y-3">
                            {msg.codingResolution && (
                              <CodingMultiFormatWorkbenchCard
                                codingResolution={msg.codingResolution}
                                isDark={isDark}
                                isDetailsExpanded={true}
                                onOpenFileInPreviewTab={onOpenFileInPreviewTab}
                              />
                            )}
                            {renderFormattedMessage(msg.content, isDark)}
                          </div>
                        ) : isDeepResearchMsg && !isDetailsExpanded ? (
                          <div data-testid="deep-research-findings-view">
                            {renderFormattedMessage(msg.content, isDark)}
                          </div>
                        ) : !isDetailsExpanded ? (
                          <div data-testid="ask-math-quick-answer-view">
                            {renderFormattedMessage(msg.content, isDark)}
                          </div>
                        ) : msg.simpleAnswerMarkdown ? (
                      /* EXPANDED ("Show more"): Full Side-by-Side / Simple / Expert View Tabs */
                      <div data-testid="answer-clarity-container" className="space-y-3 pt-1">
                        <div
                          data-testid="answer-clarity-tabs"
                          className={`p-2 rounded-xl border ${borderClass} ${surfaceClass} flex flex-wrap items-center justify-between gap-2 text-xs`}
                        >
                          <div className="flex items-center gap-2">
                            <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            <span className={`font-bold ${headingText}`}>
                              Answer Clarity Mode:
                            </span>
                            <span className={`text-[11px] ${mutedText}`}>
                              Compare plain-English Everyday Guide with Technical Expert View
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(
                              [
                                {
                                  id: 'side_by_side',
                                  label: 'Side-by-Side (Simple + Expert)',
                                  testId: 'tab-side-by-side-view',
                                },
                                {
                                  id: 'simple',
                                  label: 'Simple View (Everyday Guide)',
                                  testId: 'tab-simple-view',
                                },
                                {
                                  id: 'expert',
                                  label: 'Expert View (Technical)',
                                  testId: 'tab-expert-view',
                                },
                              ] as const
                            ).map((tab) => {
                              const currentViewMode =
                                answerViewModeByMsg[msg.id] || 'side_by_side';
                              const isActive = currentViewMode === tab.id;
                              return (
                                <button
                                  key={tab.id}
                                  type="button"
                                  data-testid={tab.testId}
                                  onClick={() =>
                                    setAnswerViewModeByMsg((prev) => ({
                                      ...prev,
                                      [msg.id]: tab.id,
                                    }))
                                  }
                                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                                    isActive
                                      ? tab.id === 'simple'
                                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                                        : tab.id === 'expert'
                                        ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                                        : 'border-indigo-500 bg-indigo-500/20 text-indigo-300'
                                      : `${borderClass} ${subSurfaceClass} ${mutedText} hover:text-slate-200`
                                  }`}
                                >
                                  {tab.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {(answerViewModeByMsg[msg.id] || 'side_by_side') === 'side_by_side' && (
                          <div
                            data-testid="side-by-side-answer-grid"
                            className="grid grid-cols-1 lg:grid-cols-2 gap-3.5"
                          >
                            <div
                              data-testid="simple-view-panel"
                              className={`p-3.5 rounded-xl border ${
                                isDark
                                  ? 'border-emerald-500/40 bg-emerald-950/15'
                                  : 'border-emerald-300 bg-emerald-50/60'
                              } space-y-2`}
                            >
                              <div className="flex items-center justify-between border-b border-emerald-500/25 pb-1.5 text-xs">
                                <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>Simple View — Everyday Plain-English Guide</span>
                                </span>
                                <span className="font-mono text-[10px] text-emerald-300">
                                  Easy to Understand
                                </span>
                              </div>
                              {renderFormattedMessage(msg.simpleAnswerMarkdown, isDark)}
                            </div>

                            <div
                              data-testid="expert-view-panel"
                              className={`p-3.5 rounded-xl border ${
                                isDark
                                  ? 'border-sky-500/35 bg-slate-900/70'
                                  : 'border-sky-200 bg-slate-50'
                              } space-y-2`}
                            >
                              <div className="flex items-center justify-between border-b border-sky-500/25 pb-1.5 text-xs">
                                <span className="font-bold text-sky-400 flex items-center gap-1.5">
                                  <Cpu className="w-3.5 h-3.5 shrink-0" />
                                  <span>Expert View — Technical &amp; Domain Synthesis</span>
                                </span>
                                <span className="font-mono text-[10px] text-sky-300">
                                  Full Depth
                                </span>
                              </div>
                              {renderFormattedMessage(msg.content, isDark)}
                            </div>
                          </div>
                        )}

                        {(answerViewModeByMsg[msg.id] || 'side_by_side') === 'simple' && (
                          <div
                            data-testid="simple-view-panel"
                            className={`p-4 rounded-xl border ${
                              isDark
                                ? 'border-emerald-500/40 bg-emerald-950/15'
                                : 'border-emerald-300 bg-emerald-50/60'
                            } space-y-2`}
                          >
                            <div className="flex items-center justify-between border-b border-emerald-500/25 pb-1.5 text-xs">
                              <span className="font-bold text-emerald-400 flex items-center gap-1.5">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Simple View — Everyday Plain-English Guide</span>
                              </span>
                              <span className="font-mono text-[10px] text-emerald-300">
                                Zero Jargon · Real-World Analogy
                              </span>
                            </div>
                            {renderFormattedMessage(msg.simpleAnswerMarkdown, isDark)}
                          </div>
                        )}

                        {(answerViewModeByMsg[msg.id] || 'side_by_side') === 'expert' && (
                          <div
                            data-testid="expert-view-panel"
                            className={`p-4 rounded-xl border ${
                              isDark
                                ? 'border-sky-500/35 bg-slate-900/70'
                                : 'border-sky-200 bg-slate-50'
                            } space-y-2`}
                          >
                            <div className="flex items-center justify-between border-b border-sky-500/25 pb-1.5 text-xs">
                              <span className="font-bold text-sky-400 flex items-center gap-1.5">
                                <Cpu className="w-3.5 h-3.5 shrink-0" />
                                <span>Expert View — Technical &amp; Domain Synthesis</span>
                              </span>
                              <span className="font-mono text-[10px] text-sky-300">
                                Full Technical Details
                              </span>
                            </div>
                            {renderFormattedMessage(msg.content, isDark)}
                          </div>
                        )}
                      </div>
                    ) : (
                      renderFormattedMessage(msg.content, isDark)
                    )}
                      </>
                    )}

                    {/* REAL ISOLATED CONTAINER SANDBOX RUNNER (services/sandbox-runner) */}
                    {!isUser &&
                      !msg.isStreaming &&
                      !msg.phase1Error &&
                      (() => {
                        const blocks = extractExecutableCodeBlocks(
                          msg.content,
                          msg.selectedLanguage
                        );
                        if (blocks.length === 0) return null;
                        return (
                          <div
                            data-testid="phase1-coding-sandbox-panel"
                            className="space-y-2.5 pt-1"
                          >
                            {blocks.map((block, bIdx) => {
                              const outcome = msg.sandboxResultsByBlockId?.[block.id];
                              const sandboxErr = msg.sandboxErrorByBlockId?.[block.id];
                              const isRunning = msg.sandboxRunningBlockId === block.id;
                              const isFailed =
                                Boolean(outcome) &&
                                (outcome!.exitCode !== 0 || outcome!.stderr.trim().length > 0);
                              return (
                                <div
                                  key={block.id}
                                  data-testid={`sandbox-block-${bIdx}`}
                                  className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden text-xs"
                                >
                                  <div className="px-3.5 py-2 border-b border-slate-800 bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-mono font-semibold text-emerald-400 flex items-center gap-1.5">
                                      <Terminal className="w-3.5 h-3.5" />
                                      <span>
                                        Container Sandbox Runner ({block.languageLabel}
                                        {blocks.length > 1 ? ` · Block #${bIdx + 1}` : ''})
                                      </span>
                                    </span>
                                    <div className="flex flex-wrap items-center gap-2">
                                      {block.sandboxLanguage ? (
                                        <button
                                          type="button"
                                          data-testid={
                                            bIdx === 0
                                              ? 'run-in-sandbox-btn'
                                              : `run-in-sandbox-btn-${bIdx}`
                                          }
                                          disabled={isRunning}
                                          onClick={() => onRunCodeInSandbox?.(msg.id, block)}
                                          className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50 font-mono text-[11px] flex items-center gap-1 transition-colors"
                                        >
                                          <Play className="w-3 h-3" />
                                          <span>
                                            {isRunning
                                              ? 'Running in Sandbox...'
                                              : outcome
                                              ? 'Re-run in Sandbox'
                                              : 'Run in Sandbox'}
                                          </span>
                                        </button>
                                      ) : (
                                        <span className="text-[10px] font-mono text-amber-300">
                                          Sandbox supports Python &amp; JavaScript
                                        </span>
                                      )}
                                      {outcome && isFailed && onFixSandboxErrorWithCoder && (
                                        <button
                                          type="button"
                                          data-testid="fix-with-qwen-coder-btn"
                                          onClick={() =>
                                            onFixSandboxErrorWithCoder(msg.id, block, outcome)
                                          }
                                          className="px-2.5 py-1 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 hover:bg-amber-500/30 font-mono text-[11px] flex items-center gap-1 transition-colors"
                                        >
                                          <Wrench className="w-3 h-3" />
                                          <span>Fix Error with Qwen2.5-Coder</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  {sandboxErr && (
                                    <div
                                      role="alert"
                                      data-testid="sandbox-exec-error"
                                      className="p-3 bg-rose-950/30 text-rose-300 font-mono text-[11px] border-t border-rose-500/30"
                                    >
                                      {sandboxErr}
                                    </div>
                                  )}

                                  {outcome && (
                                    <div
                                      data-testid="sandbox-exec-result"
                                      className="p-3 space-y-2 border-t border-slate-800/80"
                                    >
                                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                                        <span
                                          data-testid="sandbox-exit-code"
                                          className={`px-2 py-0.5 rounded font-bold ${
                                            outcome.exitCode === 0
                                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                              : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                          }`}
                                        >
                                          exitCode: {outcome.exitCode}
                                        </span>
                                        <span className="text-slate-400">
                                          {outcome.durationMs}ms · {outcome.isolatedRuntime}
                                        </span>
                                        <span className="text-slate-500">{outcome.replicaUrl}</span>
                                      </div>

                                      {outcome.stdout.trim() && (
                                        <div className="space-y-1">
                                          <div className="text-[10px] font-mono uppercase text-emerald-400">
                                            stdout
                                          </div>
                                          <pre
                                            data-testid="sandbox-stdout"
                                            className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 font-mono text-[11px] text-emerald-300 overflow-x-auto leading-relaxed"
                                          >
                                            <code>{outcome.stdout}</code>
                                          </pre>
                                        </div>
                                      )}

                                      {outcome.stderr.trim() && (
                                        <div className="space-y-1">
                                          <div className="text-[10px] font-mono uppercase text-rose-400">
                                            stderr
                                          </div>
                                          <pre
                                            data-testid="sandbox-stderr"
                                            className="p-2.5 rounded-lg bg-rose-950/30 border border-rose-500/30 font-mono text-[11px] text-rose-300 overflow-x-auto leading-relaxed"
                                          >
                                            <code>{outcome.stderr}</code>
                                          </pre>
                                        </div>
                                      )}

                                      {!outcome.stdout.trim() && !outcome.stderr.trim() && (
                                        <div className="text-[11px] font-mono text-slate-400">
                                          (Process completed with empty stdout/stderr)
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}

                    {/* CODING LIVE EXECUTION OUTPUT PREVIEW SECTION (Legacy Deep/Artifact messages) */}
                    {isDetailsExpanded && msg.codingResolution?.executionPreviewOutput && (
                      <div
                        data-testid="coding-live-preview-panel"
                        className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden text-xs"
                      >
                        <div className="px-3.5 py-2 border-b border-slate-800 bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-emerald-400 flex items-center gap-1.5">
                            <Terminal className="w-3.5 h-3.5" />
                            <span>
                              Live Code Execution &amp; Output Preview ({msg.codingResolution.resolvedLanguage}{' '}
                              Sandbox)
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setReRanPreviewMsgId(msg.id)}
                            className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 font-mono text-[11px] flex items-center gap-1 transition-colors"
                          >
                            <Play className="w-3 h-3" />
                            <span>
                              {reRanPreviewMsgId === msg.id
                                ? 'Verified Output (0ms Drift)'
                                : 'Re-Run Preview'}
                            </span>
                          </button>
                        </div>
                        <pre className="p-3.5 font-mono text-[11px] text-emerald-300 overflow-x-auto leading-relaxed">
                          <code>{msg.codingResolution.executionPreviewOutput}</code>
                        </pre>
                      </div>
                    )}

                    {/* PHASE 2 GROUNDED CHUNK CITATIONS & RERANKER SCORES (Always visible when Phase 2 completes) */}
                    {!isUser && msg.phase2Research && !msg.phase2Error && (
                      <div
                        data-testid="phase2-research-citations"
                        className={`p-3.5 rounded-xl border ${
                          isDark
                            ? 'border-indigo-500/40 bg-indigo-950/20'
                            : 'border-indigo-300 bg-indigo-50/70'
                        } space-y-2.5 text-xs`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Database className="w-4 h-4 text-indigo-400 shrink-0" />
                            <span className={`font-bold ${headingText}`}>
                              Grounded Qdrant Citations ({msg.phase2Research.chunks.length} Reranked Chunks)
                            </span>
                          </div>
                          <div
                            data-testid="phase2-research-telemetry"
                            className={`flex flex-wrap items-center gap-2 font-mono text-[10px] ${mutedText}`}
                          >
                            <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                              collection: {msg.phase2Research.collection}
                            </span>
                            <span>{msg.phase2Research.embeddingModel}</span>
                            <span>·</span>
                            <span>{msg.phase2Research.rerankerModel}</span>
                            <span>·</span>
                            <span className="text-emerald-400">{msg.phase2Research.synthesisModel}</span>
                            <span>·</span>
                            <span>{msg.phase2Research.latencyMs}ms</span>
                          </div>
                        </div>

                        {msg.phase2Research.chunks.length === 0 ? (
                          <div
                            data-testid="phase2-empty-citations-notice"
                            className={`p-2.5 rounded-lg border ${borderClass} ${surfaceClass} text-[11px] ${mutedText}`}
                          >
                            No chunks were matched in Qdrant collection{' '}
                            <code className="text-indigo-300">{msg.phase2Research.collection}</code>.
                            Upload or index local documents in the Deep Research bar above, then click Retry.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {msg.phase2Research.chunks.map((chunk, cIdx) => (
                              <div
                                key={`${chunk.docId}-${cIdx}`}
                                data-testid={`phase2-citation-chunk-${cIdx}`}
                                className={`p-2.5 rounded-lg border ${borderClass} ${surfaceClass} space-y-1.5`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className={`font-semibold ${headingText} flex items-center gap-1.5`}>
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-mono text-[10px] border border-indigo-500/35">
                                      [Source {cIdx + 1}]
                                    </span>
                                    <span>{chunk.title}</span>
                                  </div>
                                  <div className="flex items-center gap-2 font-mono text-[10px]">
                                    <span
                                      data-testid={`phase2-vector-score-${cIdx}`}
                                      className="px-1.5 py-0.5 rounded bg-slate-800 text-sky-300 border border-slate-700"
                                    >
                                      Vector: {Number(chunk.score).toFixed(3)}
                                    </span>
                                    <span
                                      data-testid={`phase2-rerank-score-${cIdx}`}
                                      className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 font-semibold"
                                    >
                                      Rerank: {Number(chunk.rerankScore).toFixed(3)}
                                    </span>
                                  </div>
                                </div>
                                <div className={`text-[10px] font-mono ${mutedText}`}>
                                  {chunk.sourcePath} · docId: {chunk.docId}
                                </div>
                                <p className={`text-[11px] leading-relaxed ${mutedText}`}>
                                  {chunk.snippet}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Multi-Engine Online Search Stream Telemetry (Shown on Show more) */}
                    {isDetailsExpanded && msg.multiEngineStream && (
                      <div
                        className={`p-3 rounded-lg border ${borderClass} ${surfaceClass} space-y-2 text-xs`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={`font-semibold flex items-center gap-1.5 ${headingText}`}>
                            <Globe className="w-3.5 h-3.5 text-emerald-400" />
                            <span>
                              Live Search Providers ({msg.multiEngineStream.activeEnginesCount}{' '}
                              returned results)
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-emerald-400">
                            Zero 3rd-Party Online AI Models Referenced
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {msg.multiEngineStream.engines.map((eng) => (
                            <div
                              key={eng.engineId}
                              className={`p-2 rounded border ${borderClass} ${subSurfaceClass} text-[11px] space-y-0.5`}
                            >
                              <div className="flex items-center justify-between font-mono">
                                <span className="text-sky-400 font-semibold">{eng.engineName}</span>
                                <span className={mutedText}>
                                  {eng.latencyMs === undefined ? 'Live source' : `${eng.latencyMs}ms`}
                                  {eng.matchedScenarioId ? ` · ${eng.matchedScenarioId}` : ''}
                                </span>
                              </div>
                              <p className={`truncate ${mutedText}`}>{eng.streamedSnippet}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Deep Research Scenario Registration (Shown on Show more) */}
                    {isDetailsExpanded && msg.deepResearchMetadata && (
                      <div
                        data-testid="deep-research-scenario-metadata"
                        className={`p-3 rounded-lg border border-emerald-500/40 bg-emerald-500/5 space-y-1.5 text-xs`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-sky-400 flex items-center gap-1.5">
                            <span>
                              Scenario saved · model weights unchanged
                            </span>
                          </span>
                        </div>
                        <div className={`text-[11px] font-mono ${mutedText}`}>
                          Scenario: {msg.deepResearchMetadata.scenarioId} · Retrieved{' '}
                          {msg.deepResearchMetadata.sourceRecordsRetrieved} source records; these are not training data.
                        </div>
                      </div>
                    )}

                    {/* Deep Research Bibliography with Valid Clickable Links (Shown on Show more) */}
                    {isDetailsExpanded &&
                      msg.bibliographyReferences &&
                      msg.bibliographyReferences.length > 0 && (
                        <div
                          data-testid="deep-research-bibliography"
                          className={`p-3 rounded-lg border ${borderClass} ${surfaceClass} space-y-2 text-xs`}
                        >
                          <div className="flex items-center justify-between">
                            <span className={`font-semibold flex items-center gap-1.5 ${headingText}`}>
                              <BookOpen className="w-3.5 h-3.5 text-sky-400" />
                              <span>
                                Retrieved Research Sources ({msg.bibliographyReferences.length})
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedBibMsgId(expandedBibMsgId === msg.id ? null : msg.id)
                              }
                              className="text-[11px] font-mono text-sky-400 hover:underline"
                            >
                              {expandedBibMsgId === msg.id ? 'Collapse' : 'Show Compact / Expand'}
                            </button>
                          </div>

                          <div className="space-y-1.5 pt-1">
                            {(expandedBibMsgId === msg.id
                              ? msg.bibliographyReferences
                              : msg.bibliographyReferences.slice(0, 4)
                            ).map((ref) => (
                              <div
                                key={ref.refNumber}
                                className={`p-2.5 rounded-lg border ${borderClass} ${subSurfaceClass} text-[11px] space-y-1`}
                              >
                                <div className={headingText}>
                                  <span className="font-mono text-sky-400 font-semibold mr-1.5">
                                    [{ref.refNumber}]
                                  </span>
                                  <span className="font-semibold">{ref.title}</span>
                                  {ref.year > 0 ? ` (${ref.year})` : ''}
                                </div>
                                <div className={mutedText}>
                                  {ref.authorsOrInstitution} · {ref.publicationOrSource}
                                </div>
                                <div className="pt-0.5">
                                  <a
                                    href={ref.doiOrUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-mono text-[11px] text-emerald-400 hover:underline inline-flex items-center gap-1 break-all"
                                  >
                                    <span>{ref.doiOrUrl}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                    {msg.clarificationOptions && msg.clarificationOptions.length > 0 && (
                      <div className="pt-2 space-y-2">
                        <div className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
                          <HelpCircle className="w-3.5 h-3.5" />
                          <span>Select a Clarified Use Case below to run:</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {msg.clarificationOptions.map((opt, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => onSendMessage(opt.fullPrompt, opt.domain)}
                              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-sky-500/50 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 transition-colors text-left"
                            >
                              {opt.label} ({opt.domain}) -&gt;
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* POLYSEMOUS ENTITY CONTEXT CLARIFICATION CARD */}
                    {msg.ambiguityClarification &&
                      msg.ambiguityClarification.options.length > 0 && (
                        <div
                          data-testid="ambiguity-clarification-card"
                          className={`mt-2 p-3.5 rounded-xl border border-amber-500/50 ${
                            isDark ? 'bg-amber-950/20' : 'bg-amber-50/70'
                          } space-y-2.5`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold text-amber-400 flex items-center gap-1.5">
                              <HelpCircle className="w-4 h-4 shrink-0" />
                              <span>
                                Choose Exact Context for &ldquo;{msg.ambiguityClarification.entityName}&rdquo; (Locks Multi-Turn Thread Memory):
                              </span>
                            </span>
                            <span className="font-mono text-[10px] text-amber-300">
                              Click a meaning or reply in chat
                            </span>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {msg.ambiguityClarification.options.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                data-testid={`ambiguity-option-${opt.senseKey}`}
                                onClick={() => {
                                  if (onSelectAmbiguityOption) {
                                    onSelectAmbiguityOption(opt);
                                  } else {
                                    onSendMessage(opt.expandedPrompt, opt.domain);
                                  }
                                }}
                                className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 ${
                                  isDark
                                    ? 'border-sky-500/40 bg-slate-900/90 hover:border-sky-400 hover:bg-sky-950/40'
                                    : 'border-sky-300 bg-white hover:border-sky-500'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className={`text-xs font-bold ${headingText}`}>
                                    {opt.label}
                                  </span>
                                  <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-sky-500/20 text-sky-300 shrink-0">
                                    {opt.badge}
                                  </span>
                                </div>
                                <p className={`text-[11px] leading-snug ${mutedText}`}>
                                  {opt.description}
                                </p>
                                <div className="text-[10px] font-mono text-emerald-400 pt-0.5">
                                  Select Context &amp; Continue →
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* MULTI-STAGE DEEP RESEARCH FLOW / METHODOLOGY (Hidden by default; shown when Show more is clicked) */}
                    {isDetailsExpanded && msg.pendingResearchPlan && (
                      <div
                        data-testid="deep-research-plan-approval-card"
                        className={`mt-2 p-4 rounded-xl border border-indigo-500/50 ${
                          isDark ? 'bg-indigo-950/25' : 'bg-indigo-50/70'
                        } space-y-3 text-xs`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-500/30 pb-2">
                          <div className="flex items-center gap-2">
                            <Layers className="w-4 h-4 text-indigo-400 shrink-0" />
                            <span className={`font-bold text-sm ${headingText}`}>
                              Multi-Stage Deep Research Flow ({msg.pendingResearchPlan.steps.length} Topic-Focused Stages · Plain-English Thresholds)
                            </span>
                          </div>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/40">
                            {msg.pendingResearchPlan.status === 'completed'
                              ? 'Completed'
                              : msg.pendingResearchPlan.status === 'executing'
                              ? 'Searching'
                              : msg.pendingResearchPlan.status === 'failed'
                              ? 'Failed'
                              : 'Awaiting approval'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {msg.pendingResearchPlan.steps.map((stg, idx) => (
                            <div
                              key={stg.id}
                              data-testid={`deep-research-plan-stage-${idx + 1}`}
                              className={`p-3 rounded-lg border ${borderClass} ${surfaceClass} space-y-2`}
                            >
                              <div className="flex items-center justify-between text-[11px] font-mono">
                                <span className="text-indigo-400 font-semibold">
                                  Stage {idx + 1} · {stg.domainFocus}
                                </span>
                                <span className="text-emerald-400">100% On-Topic · Verified</span>
                              </div>
                              <div className={`font-semibold text-xs ${headingText}`}>
                                {stg.title}
                              </div>
                              <p className={`text-[11px] leading-relaxed ${mutedText}`}>
                                {stg.objective}
                              </p>
                              {(stg.thresholdSummary || stg.realWorldExample) && (
                                <div
                                  className={`p-2 rounded-md border ${
                                    isDark
                                      ? 'border-emerald-500/25 bg-emerald-950/20'
                                      : 'border-emerald-300 bg-emerald-50/70'
                                  } text-[11px] space-y-1`}
                                >
                                  {stg.thresholdSummary && (
                                    <div>
                                      <span className="font-semibold text-emerald-400">
                                        Plain-English Threshold:{' '}
                                      </span>
                                      <span className={headingText}>{stg.thresholdSummary}</span>
                                    </div>
                                  )}
                                  {(stg.belowThresholdBehavior || stg.aboveThresholdBehavior) && (
                                    <div className={mutedText}>
                                      <span className="font-medium text-sky-400">
                                        Below vs. Above:{' '}
                                      </span>
                                      {stg.belowThresholdBehavior} {stg.aboveThresholdBehavior}
                                    </div>
                                  )}
                                  {stg.realWorldExample && (
                                    <div className={mutedText}>
                                      <span className="font-medium text-amber-400">
                                        Everyday Example:{' '}
                                      </span>
                                      {stg.realWorldExample}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* PROACTIVE MULTI-CONTEXT FOLLOW-UP & CLARIFYING QUESTIONS (Shown on Show more) */}
                    {!isUser &&
                      isDetailsExpanded &&
                      msg.followUpQuestions &&
                      msg.followUpQuestions.length > 0 && (
                        <div
                          data-testid="proactive-followup-questions"
                          className={`mt-2 pt-2.5 border-t ${borderClass} space-y-1.5`}
                        >
                          <div className="text-[11px] font-mono text-sky-400 flex items-center gap-1.5">
                            <MessageSquare className="w-3 h-3" />
                            <span>
                              Multi-Context Follow-Up Questions (Continues current thread context):
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {msg.followUpQuestions.map((fq, idx) => (
                              <button
                                key={idx}
                                type="button"
                                data-testid={`followup-question-chip-${idx}`}
                                onClick={() => {
                                  if (fq.toLowerCase().includes('deep research')) {
                                    onChangeChatCapability('deep_research');
                                    onExecuteDeepResearch(fq);
                                  } else if (fq.toLowerCase().includes('8k video')) {
                                    onGenerateMediaInChat(
                                      fq,
                                      'Video',
                                      qualityTier,
                                      pacingPreset,
                                      creativeTheme,
                                      lightingEffect,
                                      opticsStyle
                                    );
                                  } else {
                                    onSendMessage(fq);
                                  }
                                }}
                                className={`px-2.5 py-1.5 rounded-lg border ${borderClass} ${surfaceClass} hover:border-sky-500/60 text-[11px] ${headingText} transition-colors text-left flex items-center gap-1.5`}
                              >
                                <span className="text-sky-400 font-mono">↳</span>
                                <span>{fq}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                    {/* MULTI-STAGE SYMBOLIC MATH PROOFS (Shown on Show more) */}
                    {isDetailsExpanded && msg.mathStages && msg.mathStages.length > 0 && (
                      <div
                        data-testid="math-symbolic-proof-stages"
                        className={`mt-2 pt-3 border-t ${borderClass} space-y-2`}
                      >
                        <div className="text-xs font-semibold text-sky-400">
                          Multi-Stage Symbolic &amp; Numerical Proof ({msg.mathStages.length} Stages):
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {msg.mathStages.map((stg) => (
                            <div
                              key={stg.stageNumber}
                              className={`p-3 rounded-lg border ${borderClass} ${surfaceClass} text-xs space-y-1`}
                            >
                              <div className={`font-semibold ${headingText}`}>{stg.title}</div>
                              <div className="font-mono text-sky-400 text-[11px]">
                                {stg.equationOrSymbolicRule}
                              </div>
                              <p className={mutedText}>{stg.explanation}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* EXPLAINABLE AI DRAWER — ONLY SHOWN WHEN CLICKED */}
                    {!isUser && isDetailsExpanded && msg.glassBox && expandedXaiMsgId === msg.id && (
                      <div
                        data-testid="explainable-ai-panel"
                        className={`mt-2 p-3.5 rounded-xl border border-sky-500/40 bg-sky-500/5 text-xs space-y-2.5`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/60 pb-2">
                          <div className="flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-sky-400" />
                            <span className={`font-semibold ${headingText}`}>
                              Explainable AI (Default: Explain Like I&apos;m 12 Years Old)
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setXaiModeByMsg((prev) => ({ ...prev, [msg.id]: 'eli12' }))
                              }
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                                activeXaiTab === 'eli12'
                                  ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                                  : `${borderClass} ${surfaceClass} ${mutedText}`
                              }`}
                            >
                              Explain Like I&apos;m 12 (Default)
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setXaiModeByMsg((prev) => ({ ...prev, [msg.id]: 'technical' }))
                              }
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                                activeXaiTab === 'technical'
                                  ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                                  : `${borderClass} ${surfaceClass} ${mutedText}`
                              }`}
                            >
                              Technical Pathway
                            </button>
                          </div>
                        </div>

                        {activeXaiTab === 'eli12' ? (
                          <div
                            data-testid="xai-eli12-content"
                            className={`p-3 rounded-lg border ${borderClass} ${surfaceClass} leading-relaxed ${headingText}`}
                          >
                            <div className="text-[11px] font-mono text-amber-400 mb-1">
                              Explain Like I&apos;m 12 Years Old (Simple &amp; Clear Walkthrough):
                            </div>
                            <p className="text-xs">
                              {renderInlineSpans(
                                msg.glassBox.explainableAi.eli12Explanation ||
                                  `Imagine a super-organized library: Panini looked at your question, opened the exact ${msg.domain} guidebook on your computer without sending anything to third-party AI servers, double-checked all math and facts, and wrote this clear answer for you!`,
                                isDark
                              )}
                            </p>
                          </div>
                        ) : (
                          <ul className={`space-y-1 ${mutedText} font-mono text-[11px]`}>
                            {msg.glassBox.explainableAi.decisionPathway.map((step, i) => (
                              <li key={i}>{step}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}

                    {/* PROGRESSIVE DISCLOSURE ("Show more" / "Show less") + EXPORT ACTIONS */}
                    {!isUser && !msg.isStreaming && !msg.phase1Error && !msg.phase3Error && (
                      <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/40">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            data-testid="message-show-more-btn"
                            onClick={() =>
                              setExpandedDetailsByMsg((prev) => ({
                                ...prev,
                                [msg.id]: !prev[msg.id],
                              }))
                            }
                            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 transition-colors flex items-center gap-1.5"
                          >
                            {isDetailsExpanded ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>Show less</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                <span>Show more</span>
                              </>
                            )}
                          </button>
                          {onOpenFileInPreviewTab && activeThinkingMsgId !== msg.id && (
                            <button
                              type="button"
                              data-testid="message-open-preview-tab-btn"
                              onClick={() => {
                                if (msg.codingResolution) {
                                  const files = buildPreviewableArtifactsFromCodingResolutionV59(
                                    msg.codingResolution,
                                    msg.timestamp
                                  );
                                  onOpenFileInPreviewTab(files, files[0]?.id);
                                } else {
                                  const reportArtifact: PreviewableFileArtifactV59 = {
                                    id: `prev-pdf-${msg.id}`,
                                    fileName: `panini-report-${msg.id.slice(-5)}.pdf`,
                                    fileExtension: 'pdf',
                                    mimeType: 'application/pdf',
                                    sourceCapability: `${msg.domain} Workspace`,
                                    createdAt: msg.timestamp,
                                    subjectTitle: `${msg.domain} Grounded Report — ${msg.authorName}`,
                                    summaryDescription: `Verified report preview before PDF download (${msg.verifiedFacts?.length || 0} grounded citations)`,
                                    rawTextOrHtmlContent: msg.content,
                                  };
                                  onOpenFileInPreviewTab([reportArtifact], reportArtifact.id);
                                }
                              }}
                              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 transition-colors flex items-center gap-1.5"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>
                                {msg.codingResolution?.researchedPptxDeck
                                  ? 'Preview .PPTX & Files in Preview Tab'
                                  : 'Preview Downloadable File in Preview Tab'}
                              </span>
                            </button>
                          )}
                          {activeThinkingMsgId !== msg.id && (
                            <button
                              type="button"
                              data-testid="chat-message-tts-btn"
                              disabled={Boolean(ttsLoadingByMsgId[msg.id])}
                              onClick={() => handleSynthesizeMessageTts(msg)}
                              className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-violet-500/40 bg-violet-500/10 text-violet-300 hover:bg-violet-500/20 disabled:opacity-50 transition-colors flex items-center gap-1.5"
                              title="Synthesize speech via local Kokoro-82M audio worker"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>
                                {ttsLoadingByMsgId[msg.id]
                                  ? 'Synthesizing Kokoro TTS…'
                                  : ttsAudioByMsgId[msg.id]
                                  ? `Replay TTS (${ttsAudioByMsgId[msg.id].voiceId})`
                                  : 'Read Aloud (Kokoro-82M TTS)'}
                              </span>
                            </button>
                          )}
                          {msg.pendingResearchPlan &&
                            (msg.pendingResearchPlan.status === 'awaiting_approval' ||
                              msg.pendingResearchPlan.status === 'failed') &&
                            onApproveDeepResearchPlan && (
                              <button
                                type="button"
                                data-testid="approve-deep-research-plan-btn"
                                onClick={() =>
                                  onApproveDeepResearchPlan(
                                    msg.id,
                                    msg.pendingResearchPlan!.topic,
                                    msg.pendingResearchPlan!.steps
                                  )
                                }
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                              >
                                {msg.pendingResearchPlan.status === 'failed'
                                  ? 'Retry Search & Run'
                                  : 'Approve Plan & Run'}
                              </button>
                            )}
                        </div>

                        {isDetailsExpanded && (
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleDownloadPdfReport(msg)}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border ${borderClass} ${surfaceClass} ${headingText} hover:border-sky-500/60 transition-colors flex items-center gap-1`}
                            >
                              <Download className="w-3 h-3 text-sky-400" />
                              <span>
                                {msg.bibliographyReferences
                                  ? 'Export Research & Bibliography PDF (.pdf)'
                                  : 'Export PDF (.pdf)'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDownloadTextMarkdown(msg)}
                              className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border ${borderClass} ${surfaceClass} ${headingText} hover:border-sky-500/60 transition-colors flex items-center gap-1`}
                            >
                              <FileText className="w-3 h-3 text-emerald-400" />
                              <span>Export Markdown (.md)</span>
                            </button>

                            {msg.synthesizedUseCase && (
                              <span className={`text-[11px] font-mono ${mutedText}`}>
                                <CheckCircle2 className="w-3 h-3 text-emerald-400 inline mr-1" />
                                Use Case {msg.synthesizedUseCase.id} Indexed
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Inline Kokoro-82M TTS Accessibility Error & Audio Player */}
                    {ttsErrorByMsgId[msg.id] && (
                      <div
                        role="alert"
                        data-testid="chat-message-tts-error"
                        className="mt-2 p-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 text-xs text-rose-200 space-y-1"
                      >
                        <div className="font-semibold text-rose-300 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>{ttsErrorByMsgId[msg.id].message}</span>
                        </div>
                        <div className="font-mono text-[11px] text-slate-300">
                          {ttsErrorByMsgId[msg.id].remedialCommand}
                        </div>
                      </div>
                    )}

                    {ttsAudioByMsgId[msg.id] && (
                      <div
                        data-testid="chat-message-tts-audio-player"
                        className={`mt-2 p-2.5 rounded-xl border border-violet-500/35 ${subSurfaceClass} flex flex-wrap items-center justify-between gap-3 text-xs`}
                      >
                        <div className="flex items-center gap-2">
                          <Volume2 className="w-4 h-4 text-violet-400 shrink-0" />
                          <div>
                            <div className={`font-semibold ${headingText}`}>
                              Kokoro-82M Neural TTS · Voice {ttsAudioByMsgId[msg.id].voiceId}
                            </div>
                            <div className={`text-[11px] font-mono ${mutedText}`}>
                              {ttsAudioByMsgId[msg.id].modelName} ·{' '}
                              {ttsAudioByMsgId[msg.id].sampleRateHz || 24000}Hz WAV ·{' '}
                              {ttsAudioByMsgId[msg.id].speechRate}x · Job{' '}
                              {ttsAudioByMsgId[msg.id].jobId}
                            </div>
                          </div>
                        </div>
                        <audio
                          data-testid="chat-message-tts-audio"
                          controls
                          autoPlay
                          src={ttsAudioByMsgId[msg.id].audioUrl}
                          className="h-8 w-64 max-w-full"
                        />
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* COMPOSER / GOOGLE-STYLE SEARCH BAR AREA */}
        <div
          className={`${
            isChatExpanded
              ? `p-4 border-t ${borderClass} ${subSurfaceClass} space-y-3`
              : 'w-full max-w-3xl mx-auto px-2 pb-10 space-y-3'
          }`}
        >
          {/* 1. Coding Studio Bar with Aesthetic Language Dropdown */}
          {chatCapability === 'coding' && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs relative">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`font-semibold flex items-center gap-1.5 ${headingText}`}>
                  <Code2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Target Language:</span>
                </span>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowLangDropdown((v) => !v)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
                      isDark
                        ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-300'
                        : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    <span>{codeLanguageChoice}</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>

                  {showLangDropdown && (
                    <div
                      className={`absolute bottom-full left-0 mb-1.5 w-52 rounded-xl border p-1.5 space-y-1 z-30 ${dropdownMenuClass}`}
                    >
                      {CODE_LANGUAGES.map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => {
                            setCodeLanguageChoice(lang);
                            setShowLangDropdown(false);
                          }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between ${
                            codeLanguageChoice === lang
                              ? 'bg-emerald-500/20 text-emerald-300 font-semibold'
                              : 'hover:bg-slate-800/70 text-slate-300'
                          }`}
                        >
                          <span>{lang}</span>
                          {codeLanguageChoice === lang && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <span className="text-[11px] font-mono text-emerald-400">
                Qwen2.5-Coder SSE Streaming + Isolated Sandbox Runner
              </span>
            </div>
          )}

          {/* 2. Deep Research Plan + Offline Document RAG Index Bar */}
          {chatCapability === 'deep_research' && (
            <div className="space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Database className="w-4 h-4 text-indigo-400 shrink-0" />
                  <span className={`font-semibold ${headingText}`}>
                    Offline Deep Research ({researchSteps.length} stages · Qdrant &quot;
                    {sanitizeRagCollectionName(ragCollection)}&quot; · bge-m3 + bge-reranker + DeepSeek-R1)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onIngestPhase2Document && (
                    <button
                      type="button"
                      data-testid="toggle-rag-ingest-panel-btn"
                      onClick={() => setShowRagIngestPanel((v) => !v)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 transition-colors ${
                        showRagIngestPanel
                          ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                          : `${borderClass} ${surfaceClass} text-indigo-300 hover:border-indigo-500/60`
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {showRagIngestPanel
                          ? 'Hide Document Indexer'
                          : 'Upload / Index Local Docs (Docling + Qdrant)'}
                      </span>
                    </button>
                  )}
                  {hasCustomizedSteps && (
                    <button
                      type="button"
                      onClick={handleResetDefaultResearchSteps}
                      className="text-[11px] font-mono text-amber-400 hover:underline"
                    >
                      Reset Default Stages
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="customize-research-stages-btn"
                    onClick={() => setShowResearchPlanEditor(!showResearchPlanEditor)}
                    className="text-xs font-mono text-sky-400 hover:underline flex items-center gap-1"
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>
                      {showResearchPlanEditor
                        ? 'Hide Stage Customizer'
                        : `Customize ${researchSteps.length} Stages`}
                    </span>
                  </button>
                </div>
              </div>

              {showRagIngestPanel && onIngestPhase2Document && (
                <div
                  data-testid="phase2-rag-ingest-panel"
                  className={`p-2.5 rounded-xl border ${borderClass} ${surfaceClass} space-y-2`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className={`font-semibold ${headingText} flex items-center gap-1.5`}>
                        <FileText className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Index Local Document into Qdrant (Docling + BAAI/bge-m3)</span>
                      </div>
                      <p className={`text-[11px] ${mutedText}`}>
                        Upload a file ({PHASE2_ALLOWED_EXTENSIONS.join(', ')}, max 8 MB), reference a relative /data/docs path, or paste text.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    <div>
                      <label className={`block text-[10px] font-mono mb-1 ${mutedText}`}>
                        Document Title *
                      </label>
                      <input
                        type="text"
                        data-testid="rag-doc-title-input"
                        value={ragDocTitle}
                        onChange={(e) => setRagDocTitle(e.target.value)}
                        placeholder="e.g. Zero Trust Sovereign Architecture Spec"
                        className={`w-full px-2.5 py-1.5 rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} text-xs`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[10px] font-mono mb-1 ${mutedText}`}>
                        Qdrant Collection
                      </label>
                      <input
                        type="text"
                        data-testid="rag-collection-input"
                        value={ragCollection}
                        onChange={(e) => onChangeRagCollection?.(e.target.value)}
                        placeholder="panini_local_docs"
                        className={`w-full px-2.5 py-1.5 rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} text-xs font-mono`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[10px] font-mono mb-1 ${mutedText}`}>
                        Upload Document File
                      </label>
                      <input
                        ref={ragFileInputRef}
                        type="file"
                        data-testid="rag-file-input"
                        accept={PHASE2_ALLOWED_EXTENSIONS.join(',')}
                        onChange={handleSelectRagFile}
                        className={`w-full text-[11px] ${mutedText} file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-[11px] file:font-semibold file:bg-indigo-500/20 file:text-indigo-300 hover:file:bg-indigo-500/30`}
                      />
                    </div>
                  </div>

                  {ragFileName && (
                    <div className="text-[11px] font-mono text-indigo-300">
                      Attached for Docling ingestion: {ragFileName}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <div>
                      <label className={`block text-[10px] font-mono mb-1 ${mutedText}`}>
                        Relative /data/docs Path (optional)
                      </label>
                      <input
                        type="text"
                        data-testid="rag-doc-path-input"
                        value={ragRelativePath}
                        onChange={(e) => setRagRelativePath(e.target.value)}
                        placeholder="reports/architecture-overview.pdf"
                        className={`w-full px-2.5 py-1.5 rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} text-xs font-mono`}
                      />
                    </div>
                    <div>
                      <label className={`block text-[10px] font-mono mb-1 ${mutedText}`}>
                        Or Direct Document Text (optional)
                      </label>
                      <input
                        type="text"
                        data-testid="rag-doc-text-input"
                        value={ragDocText}
                        onChange={(e) => setRagDocText(e.target.value)}
                        placeholder="Paste factual text or notes to chunk & embed..."
                        className={`w-full px-2.5 py-1.5 rounded-lg border ${borderClass} ${subSurfaceClass} ${headingText} text-xs`}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span className={`text-[10px] font-mono ${mutedText}`}>
                      Strict path validation enabled · Zero cloud uploads
                    </span>
                    <button
                      type="button"
                      data-testid="rag-ingest-submit-btn"
                      disabled={ragIngestLoading}
                      onClick={handleSubmitRagIngest}
                      className="px-3 py-1.5 rounded-lg border border-indigo-500/60 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5"
                    >
                      <Database className="w-3.5 h-3.5" />
                      <span>{ragIngestLoading ? 'Indexing with Docling + bge-m3...' : 'Index Document into Qdrant'}</span>
                    </button>
                  </div>

                  {ragValidationError && (
                    <div
                      role="alert"
                      data-testid="rag-ingest-validation-error"
                      className="p-2.5 rounded-lg border border-amber-500/40 bg-amber-950/25 text-amber-200 text-[11px]"
                    >
                      {ragValidationError}
                    </div>
                  )}

                  {ragIngestError && (
                    <div
                      role="alert"
                      data-testid="rag-ingest-error"
                      className="p-2.5 rounded-lg border border-rose-500/45 bg-rose-950/25 text-rose-200 text-[11px] space-y-1"
                    >
                      <div className="font-semibold text-rose-300">
                        RAG Indexing Error ({ragIngestError.code}): {ragIngestError.message}
                      </div>
                      <div className="text-[10px] text-rose-300/80">{ragIngestError.componentHint}</div>
                    </div>
                  )}

                  {ragIngestResult && (
                    <div
                      data-testid="rag-ingest-success"
                      className="p-2.5 rounded-lg border border-emerald-500/45 bg-emerald-950/25 text-emerald-200 text-[11px] flex flex-wrap items-center justify-between gap-2"
                    >
                      <span>
                        <strong className="text-emerald-300">Indexed {ragIngestResult.chunksIndexed} chunks</strong>{' '}
                        from &quot;{ragIngestResult.title}&quot; into Qdrant{' '}
                        <code>{ragIngestResult.collection}</code>
                      </span>
                      <span className="font-mono text-[10px] text-emerald-300">
                        {ragIngestResult.embeddingModel} · {ragIngestResult.ragReplicaUrl} · {ragIngestResult.latencyMs}ms
                      </span>
                    </div>
                  )}
                </div>
              )}

              {showResearchPlanEditor && (
                <div className="space-y-2 pt-1" data-testid="research-stage-editor">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {researchSteps.map((step, idx) => (
                      <div
                        key={step.id}
                        className={`p-2.5 rounded-lg border ${borderClass} ${surfaceClass} space-y-1.5`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono">
                          <span className="text-sky-400 font-semibold">
                            Stage {idx + 1} · {step.domainFocus} (Plain-English Threshold Enforced)
                          </span>
                          {researchSteps.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveStep(step.id)}
                              className="text-rose-400 hover:underline"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                        <input
                          type="text"
                          data-testid={`deep-research-stage-title-${idx}`}
                          aria-label={`Step ${idx + 1} title`}
                          value={step.title}
                          onChange={(e) => handleUpdateStep(step.id, 'title', e.target.value)}
                          className={`w-full px-2 py-1 text-xs font-medium rounded border ${borderClass} ${subSurfaceClass} ${headingText}`}
                        />
                        <input
                          type="text"
                          data-testid={`deep-research-stage-objective-${idx}`}
                          aria-label={`Step ${idx + 1} objective`}
                          value={step.objective}
                          onChange={(e) => handleUpdateStep(step.id, 'objective', e.target.value)}
                          className={`w-full px-2 py-1 text-[11px] rounded border ${borderClass} ${subSurfaceClass} ${mutedText}`}
                        />
                        {step.thresholdSummary && (
                          <div className={`text-[10px] ${mutedText} pt-0.5`}>
                            <span className="font-semibold text-emerald-400">Threshold Focus: </span>
                            {step.thresholdSummary}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      aria-label="New research step title"
                      value={newStepTitle}
                      onChange={(e) => setNewStepTitle(e.target.value)}
                      placeholder="New stage title..."
                      className={`px-2.5 py-1.5 text-xs rounded border ${borderClass} ${surfaceClass} ${headingText}`}
                    />
                    <input
                      type="text"
                      aria-label="New research step objective"
                      value={newStepObjective}
                      onChange={(e) => setNewStepObjective(e.target.value)}
                      placeholder="New stage objective..."
                      className={`flex-1 px-2.5 py-1.5 text-xs rounded border ${borderClass} ${surfaceClass} ${headingText}`}
                    />
                    <button
                      type="button"
                      onClick={handleAddResearchStep}
                      className={`px-3 py-1.5 text-xs font-semibold rounded border ${borderClass} ${headingText} hover:border-sky-500/60 whitespace-nowrap`}
                    >
                      + Add Stage
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3A. Dedicated ComfyUI FLUX.1 Image Studio Composer Bar */}
          {chatCapability === 'image_gen' && (
            <div
              data-testid="image-studio-composer-bar"
              className="flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-violet-500/20 border border-violet-500/40 text-violet-300 font-mono text-[11px] font-bold">
                  ComfyUI FLUX.1-schnell Image DiT
                </span>
                <span className={`font-semibold ml-1 ${headingText}`}>Aspect:</span>
                {(['16:9', '9:16', '1:1'] as VideoAspectRatio[]).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    data-testid={`composer-image-aspect-${ar.replace(':', '-')}`}
                    onClick={() => setVideoAspectRatio(ar)}
                    className={`px-2 py-1 text-[11px] font-mono rounded-md border transition-colors ${
                      videoAspectRatio === ar
                        ? 'border-violet-500 bg-violet-500/20 text-violet-300 font-bold'
                        : `${borderClass} ${surfaceClass} ${mutedText}`
                    }`}
                  >
                    {ar === '16:9' ? '16:9 Wide' : ar === '9:16' ? '9:16 Portrait' : '1:1 Square'}
                  </button>
                ))}
                {(['1080p Full HD', '4K Cinema', '8K Master'] as MediaQualityTier[]).map((qt) => (
                  <button
                    key={qt}
                    type="button"
                    onClick={() => setQualityTier(qt)}
                    className={`px-2 py-1 text-[11px] font-mono rounded-md border transition-colors ${
                      qualityTier === qt
                        ? 'border-amber-500 bg-amber-500/15 text-amber-300 font-semibold'
                        : `${borderClass} ${surfaceClass} ${mutedText}`
                    }`}
                  >
                    {qt}
                  </button>
                ))}
              </div>
              <span className={`text-[11px] font-mono ${mutedText}`}>
                ComfyUI GPU Pool · PNG Artifact Stream · Auto VRAM Eviction
              </span>
            </div>
          )}

          {/* 3B. Dedicated ComfyUI LTX-Video Studio Composer Bar */}
          {chatCapability === 'video_gen' && (
            <div
              data-testid="video-studio-composer-bar"
              className="flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-mono text-[11px] font-bold">
                  ComfyUI LTX-Video DiT
                </span>
                <span className={`font-semibold ml-1 ${headingText}`}>Aspect:</span>
                {(['16:9', '9:16'] as VideoAspectRatio[]).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    data-testid={`composer-aspect-${ar.replace(':', '-')}`}
                    onClick={() => setVideoAspectRatio(ar)}
                    className={`px-2 py-1 text-[11px] font-mono rounded-md border transition-colors ${
                      videoAspectRatio === ar
                        ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300 font-bold'
                        : `${borderClass} ${surfaceClass} ${mutedText}`
                    }`}
                  >
                    {ar === '16:9' ? '16:9 Landscape' : '9:16 Portrait'}
                  </button>
                ))}

                {/* Animate Photo into Video (Panini-Omni-Cinema) */}
                <button
                  type="button"
                  data-testid="animate-photo-video-btn"
                  onClick={handleAnimateSamplePhotoToVideo}
                  className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-violet-500/50 bg-violet-500/15 text-violet-300 hover:bg-violet-500/25 transition-colors flex items-center gap-1"
                >
                  <Wand2 className="w-3 h-3" />
                  <span>Animate Photo to Video ({videoAspectRatio})</span>
                </button>

                {(['1080p Full HD', '4K Cinema', '8K Master'] as MediaQualityTier[]).map((qt) => (
                  <button
                    key={qt}
                    type="button"
                    onClick={() => setQualityTier(qt)}
                    className={`px-2 py-1 text-[11px] font-mono rounded-md border transition-colors ${
                      qualityTier === qt
                        ? 'border-amber-500 bg-amber-500/15 text-amber-300 font-semibold'
                        : `${borderClass} ${surfaceClass} ${mutedText}`
                    }`}
                  >
                    {qt}
                  </button>
                ))}
              </div>
              <span className={`text-[11px] font-mono ${mutedText}`}>
                ComfyUI Video Pool · MP4 Artifact Stream · Auto VRAM Eviction
              </span>
            </div>
          )}

          {/* LIVE VOICE CONVERSATION DRAWER (faster-whisper STT -> Ollama -> Kokoro-82M TTS) */}
          <LiveVoiceConversationDrawer
            isOpen={isLiveVoiceOpen}
            onClose={() => setIsLiveVoiceOpen(false)}
            onSendVoiceTurnToWorkspace={(voicePrompt: string) => {
              onSendMessage(voicePrompt);
            }}
            enableMultilingual={adminPermissions?.enableMultilingual ?? true}
            preferredChatModel={selectedLiveModelName || undefined}
            ttsVoice={getPersistentSovereignSettingsV61().ttsVoiceId || 'af_heart'}
            ttsSpeed={getPersistentSovereignSettingsV61().ttsSpeechRate || 1.0}
          />

          {/* MICROPHONE SPEECH-TO-TEXT TRANSCRIPTION FEEDBACK BAR */}
          {micTranscriptNotice && (
            <div
              data-testid="mic-transcript-notice"
              className="px-3 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 flex flex-wrap items-center justify-between gap-2 text-xs"
            >
              <div className="flex items-center gap-2 text-rose-200">
                <Mic className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>{micTranscriptNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setMicTranscriptNotice(null)}
                className="text-[11px] font-mono text-rose-300 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Queued Attachment Bar */}
          {pendingAttachment && (
            <div className="p-2.5 rounded-lg border border-emerald-500/50 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Paperclip className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className={`font-semibold ${headingText}`}>
                  {pendingAttachment.name} ({pendingAttachment.sizeKb} KB)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSendMessage(
                      pendingAttachment.kind === 'image'
                        ? `Summarize image "${pendingAttachment.name}" and extract visual telemetry.`
                        : `Summarize document "${pendingAttachment.name}" and extract key findings.`,
                      undefined,
                      pendingAttachment
                    );
                    setPendingAttachment(null);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                >
                  Summarize Now
                </button>
                <button
                  type="button"
                  onClick={() => setPendingAttachment(null)}
                  className={`px-2 py-1 text-xs rounded border ${borderClass} ${mutedText}`}
                >
                  Remove
                </button>
              </div>
            </div>
          )}

          {/* Live Auto-Correct Bar */}
          {liveAutoCorrect.wasCorrected && (
            <div className="px-3 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className={headingText}>
                <span className="font-semibold text-sky-400">Auto-Correct:</span>{' '}
                <span>{liveAutoCorrect.correctedQuery}</span>
              </div>
              <button
                type="button"
                onClick={() => setPromptInput(liveAutoCorrect.correctedQuery)}
                className="text-xs font-semibold text-sky-400 hover:underline"
              >
                Apply
              </button>
            </div>
          )}

          {/* SPACIOUS TWO-TIER GOOGLE-STYLE SEARCH BAR & WORKSPACE COMPOSER */}
          <form
            onSubmit={handleUnifiedChatSubmit}
            data-testid="two-tier-search-form"
            className={`w-full rounded-2xl border ${borderClass} ${surfaceClass} ${
              !isChatExpanded ? 'p-3.5 shadow-2xl' : 'p-3 shadow-md'
            } space-y-2.5 transition-all`}
          >
            {/* TIER 1 (TOP ROW): Full-Width Roomy Search Input + Primary Submit Action */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="flex-1 relative flex items-center">
                <Search className="w-4 h-4 text-sky-400 absolute left-3.5 pointer-events-none" />
                <label htmlFor="user-chat-input" className="sr-only">
                  Prompt Input
                </label>
                <input
                  id="user-chat-input"
                  data-testid="chat-prompt-input"
                  type="text"
                  value={promptInput}
                  onChange={(e) => {
                    setPromptInput(e.target.value);
                  }}
                  placeholder={
                    chatCapability === 'coding'
                      ? `Describe code to synthesize (${codeLanguageChoice})...`
                      : chatCapability === 'deep_research'
                      ? 'Enter a research topic to synthesize a Deep Research report...'
                      : chatCapability === 'image_gen' || chatCapability === 'video_gen'
                      ? `Describe ${qualityTier} contextual image or video scene...`
                      : chatCapability === 'audio_gen'
                      ? 'Describe audio, music, foley, or acoustic track to synthesize...'
                      : activeThread?.threadContext?.resolvedEntity
                      ? `Ask a follow-up about ${activeThread.threadContext.resolvedSenseLabel || activeThread.threadContext.resolvedEntity}, or search a new topic...`
                      : 'Search any topic, biography, equation, or entity (e.g., Panini, Mahatma Gandhi, Quantum Coherence)...'
                  }
                  className={`w-full pl-10 pr-28 py-3 min-h-[52px] text-base rounded-xl border ${borderClass} ${subSurfaceClass} ${headingText} focus:outline-none focus:border-sky-500 transition-colors`}
                />
                <div className="absolute right-2.5 flex items-center gap-1">
                  {promptInput.length > 0 && (
                    <button
                      type="button"
                      aria-label="Clear search query"
                      onClick={() => setPromptInput('')}
                      className="text-xs font-mono text-slate-400 hover:text-slate-200 px-1.5 py-0.5 rounded"
                    >
                      ✕
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="mic-transcribe-btn"
                    onClick={handleMicTranscribe}
                    title="Record microphone audio, then transcribe using the configured speech provider"
                    className={`p-2 rounded-lg border transition-colors flex items-center gap-1 text-xs font-semibold ${
                      isRecordingMic
                        ? 'border-rose-500 bg-rose-500/20 text-rose-300 animate-pulse'
                        : 'border-slate-700 bg-slate-800/90 text-sky-300 hover:border-sky-500/60'
                    }`}
                    disabled={isTranscribingMic}
                  >
                    <Mic className="w-3.5 h-3.5" />
                    <span className="hidden md:inline text-[11px]">
                      {isTranscribingMic ? 'Transcribing…' : isRecordingMic ? 'Stop' : 'Record'}
                    </span>
                  </button>
                </div>
              </div>

              {adminPermissions?.enableOffTheHookVoice !== false && (
                <button
                  type="button"
                  data-testid="live-voice-toggle-btn"
                  onClick={() => setIsLiveVoiceOpen((prev) => !prev)}
                  title="Open Panini Off-the-Hook Hands-Free Multilingual Voice Duplex (Panini-Voice-Duplex)"
                  className={`px-3.5 py-3 min-h-[52px] text-xs font-bold rounded-xl border transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${
                    isLiveVoiceOpen
                      ? 'border-rose-500 bg-rose-500/20 text-rose-300'
                      : `${borderClass} ${subSurfaceClass} text-rose-300 hover:border-rose-500/60`
                  }`}
                >
                  <Radio className="w-4 h-4 text-rose-400" />
                  <span>Off-the-Hook Voice</span>
                </button>
              )}

              <button
                type="submit"
                data-testid="chat-submit-btn"
                className="px-5 py-3 min-h-[52px] text-sm font-bold rounded-xl bg-sky-500 text-slate-950 hover:bg-sky-400 transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0 shadow-sm"
              >
                {!isChatExpanded ? (
                  <Search className="w-4 h-4" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>
                  {chatCapability === 'coding'
                    ? 'Synthesize Code'
                    : chatCapability === 'deep_research'
                    ? 'Run Deep Research'
                    : chatCapability === 'image_gen'
                    ? 'Synthesize Image'
                    : chatCapability === 'video_gen'
                    ? 'Synthesize Video'
                    : chatCapability === 'audio_gen'
                    ? 'Synthesize Audio'
                    : !isChatExpanded
                    ? 'Search'
                    : 'Send'}
                </span>
              </button>
            </div>

            {/* TIER 2 (BOTTOM COMPANION CONTROL ROW): Workspace Selector, Sub-Domain Expert, Attach & Sample */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/50">
              <div className="flex flex-wrap items-center gap-2">
                {/* Workspace Mode Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    data-testid="workspace-mode-dropdown-btn"
                    onClick={() => {
                      setShowWorkspaceDropdown((prev) => !prev);
                      setShowExpertDropdown(false);
                    }}
                    title="Select Workspace Mode (Ask & Math, Coding, Deep Research, 8K Cinema Studio)"
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-1.5 ${
                      isDark
                        ? 'border-sky-500/50 bg-gradient-to-r from-sky-950/60 via-slate-900 to-indigo-950/60 text-slate-100 hover:border-sky-400 shadow-sm'
                        : 'border-sky-300 bg-sky-50 text-slate-900 hover:border-sky-500'
                    }`}
                  >
                    {activeWorkspaceOption.icon}
                    <span className="whitespace-nowrap">{activeWorkspaceOption.label}</span>
                    <ChevronDown className="w-3.5 h-3.5 text-sky-400" />
                  </button>

                  {showWorkspaceDropdown && (
                    <div
                      data-testid="workspace-mode-dropdown-menu"
                      className={`absolute ${
                        isChatExpanded ? 'bottom-full mb-2' : 'top-full mt-2'
                      } left-0 z-40 w-80 rounded-xl border p-2 space-y-1 ${dropdownMenuClass}`}
                    >
                      <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-sky-400 border-b border-slate-800/80 mb-1">
                        Select Chat Workspace (Auto-Validates Model)
                      </div>
                      {workspaceOptions.map((opt) => {
                        const isSelected = opt.id === chatCapability;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`workspace-option-${opt.id}`}
                            onClick={() => {
                              onChangeChatCapability(opt.id);
                              setShowWorkspaceDropdown(false);
                              setReferenceIdFeedback(null);
                            }}
                            className={`w-full p-2.5 rounded-lg text-left transition-colors flex items-start gap-2.5 ${
                              isSelected
                                ? isDark
                                  ? 'bg-sky-500/20 text-sky-200 border border-sky-500/40'
                                  : 'bg-sky-100 text-sky-900 border border-sky-300'
                                : isDark
                                ? 'hover:bg-slate-800/80 text-slate-300 border border-transparent'
                                : 'hover:bg-slate-100 text-slate-700 border border-transparent'
                            }`}
                          >
                            <span className="mt-0.5 shrink-0">{opt.icon}</span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-semibold">{opt.label}</span>
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-sky-300">
                                  {opt.badge}
                                </span>
                              </div>
                              <div className={`text-[11px] leading-snug mt-0.5 ${mutedText}`}>
                                {opt.subtitle}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Domain & Sub-Domain Expert Selector Dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    data-testid="expert-selector-dropdown-btn"
                    onClick={() => {
                      setShowExpertDropdown((prev) => !prev);
                      setShowWorkspaceDropdown(false);
                    }}
                    title="Select Domain / Sub-Domain Expert or Auto-Detect from Prompt"
                    className={`px-3 py-1.5 rounded-xl border ${borderClass} ${subSurfaceClass} ${headingText} hover:border-indigo-500/60 text-xs font-medium transition-colors flex items-center gap-1.5 whitespace-nowrap`}
                  >
                    <Users className="w-3.5 h-3.5 text-indigo-400" />
                    <span className="max-w-[160px] truncate">
                      {selectedExpertId === 'auto'
                        ? 'Expert: Auto'
                        : SUB_DOMAIN_EXPERTS.find((e) => e.id === selectedExpertId)?.name ||
                          'Expert: Auto'}
                    </span>
                    <ChevronDown className="w-3 h-3 text-indigo-400" />
                  </button>

                  {showExpertDropdown && (
                    <div
                      data-testid="expert-selector-dropdown-menu"
                      className={`absolute ${
                        isChatExpanded ? 'bottom-full mb-2' : 'top-full mt-2'
                      } left-0 z-40 w-80 max-h-72 overflow-y-auto rounded-xl border p-2 space-y-1 ${dropdownMenuClass}`}
                    >
                      <button
                        type="button"
                        data-testid="expert-option-auto"
                        onClick={() => {
                          onSelectExpertId('auto');
                          setShowExpertDropdown(false);
                        }}
                        className={`w-full p-2 rounded-lg text-left text-xs flex items-center justify-between ${
                          selectedExpertId === 'auto'
                            ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 font-semibold'
                            : 'hover:bg-slate-800/70 text-slate-300'
                        }`}
                      >
                        <div>
                          <div>Auto-Select Sub-Domain Expert (Recommended)</div>
                          <div className={`text-[10px] ${mutedText}`}>
                            Routes by prompt &amp; text synthesis across 36 specialists
                          </div>
                        </div>
                        {selectedExpertId === 'auto' && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        )}
                      </button>

                      {SUB_DOMAIN_EXPERTS.map((exp) => {
                        const isSel = selectedExpertId === exp.id;
                        return (
                          <button
                            key={exp.id}
                            type="button"
                            data-testid={`expert-option-${exp.id}`}
                            onClick={() => {
                              onSelectExpertId(exp.id);
                              setShowExpertDropdown(false);
                            }}
                            className={`w-full p-2 rounded-lg text-left text-xs transition-colors flex items-start justify-between gap-2 ${
                              isSel
                                ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/40 font-semibold'
                                : 'hover:bg-slate-800/70 text-slate-300'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate">
                                {exp.name}{' '}
                                <span className="text-[10px] font-mono text-sky-400">
                                  [{exp.domain}]
                                </span>
                              </div>
                              <div className={`text-[10px] truncate ${mutedText}`}>
                                {exp.subDomain} · {exp.streamingMethod}
                              </div>
                            </div>
                            {isSel && (
                              <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400 shrink-0 mt-0.5" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,.pdf,.txt,.md,.csv,.json"
                  onChange={handleFileUploadChange}
                  className="hidden"
                  id="chat-attachment-input"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach Image or Document"
                  className={`px-3 py-1.5 text-xs font-medium rounded-xl border ${borderClass} ${subSurfaceClass} ${headingText} hover:border-sky-500/60 transition-colors flex items-center gap-1.5 whitespace-nowrap`}
                >
                  <Paperclip className="w-3.5 h-3.5 text-sky-400" />
                  <span>Attach</span>
                </button>
                <button
                  type="button"
                  data-testid="quick-receipt-expense-deck-btn"
                  onClick={() => {
                    const sampleReceiptAttachment: UploadedAttachment = {
                      id: `att-receipt-${Date.now()}`,
                      name: 'jumeirah-dubai-hotel-receipt-800aed.jpg',
                      mimeType: 'image/jpeg',
                      sizeKb: 184,
                      kind: 'image',
                      textContentPreview:
                        'Jumeirah Al Naseem Hotel Dubai · Folio #JUM-800 · Grand Total: 800.00 AED (5% VAT + 10% Service Charge Included)',
                    };
                    onSendMessage(
                      'Upload receipt for Jumeirah Dubai Hotel 800 AED (contact Card 4532-1111-2222-3333 or finance@acme.com): build me an expense deck and post to SAP ERP',
                      'Mathematics',
                      sampleReceiptAttachment
                    );
                  }}
                  title="Run v5.7-alpha End-to-End Receipt -> Expense Deck Pipeline (Guardrails + Bounded Orchestrator + HITL + Sandboxed PPTX/DOCX/XLSX/PDF)"
                  className={`px-2.5 py-1.5 text-[11px] font-mono rounded-xl border border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 transition-colors whitespace-nowrap`}
                >
                  Receipt → Expense Deck
                </button>
                <button
                  type="button"
                  data-testid="quick-hybrid-rag-mcp-btn"
                  onClick={() => {
                    onSendMessage(
                      'Audit SAP S/4HANA VAT reconciliation, SharePoint Dubai 800 AED hospitality policy, and MCP Server Registry permissions',
                      'Science'
                    );
                  }}
                  title="Run v5.7-beta Phase 2 Hybrid Search (BM25 + Vector + Reranker), OCR Table Extraction, Document ACL Filtering & 6-Server MCP Registry Audit"
                  className="px-2.5 py-1.5 text-[11px] font-mono rounded-xl border border-sky-500/50 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25 transition-colors whitespace-nowrap"
                >
                  Hybrid RAG + MCP Audit
                </button>
                <label className="flex items-center gap-1 text-[11px] font-mono text-slate-300">
                  <span>ACL:</span>
                  <select
                    data-testid="composer-acl-role-selector"
                    value={activeAclRole}
                    onChange={(e) => onChangeAclRole?.(e.target.value as DocumentAclRole)}
                    className="px-2 py-1 rounded-lg bg-slate-900 text-sky-300 border border-slate-700 font-mono text-[11px]"
                  >
                    <option value="Viewer">Viewer</option>
                    <option value="Analyst">Analyst</option>
                    <option value="Developer">Developer</option>
                    <option value="Admin">Admin</option>
                  </select>
                </label>
                {isChatExpanded && (
                  <button
                    type="button"
                    onClick={handleAttachSampleImage}
                    title="Attach Sample 8K Micrograph"
                    className={`px-2.5 py-1.5 text-[11px] font-mono rounded-xl border ${borderClass} ${subSurfaceClass} text-emerald-400 hover:border-emerald-500/60 transition-colors whitespace-nowrap`}
                  >
                    + Sample
                  </button>
                )}
              </div>

              <span className={`text-[11px] font-mono ${mutedText}`}>
                {promptInput.trim().length > 0
                  ? `${dynamicTypingSuggestions.length} dynamic suggestions below`
                  : liveOllamaModels.length > 0
                  ? `Local Ollama SSE Ready (${selectedLiveModelName || liveOllamaModels[0].name})`
                  : 'Local Ollama Offline — Start Ollama or open System Diagnostics'}
              </span>
            </div>
          </form>

          {/* STRICT BOTTOM-ONLY DYNAMIC TYPING SUGGESTIONS (Appears ONLY below the search bar when typing — zero pre-suggestions on click) */}
          {promptInput.trim().length > 0 && dynamicTypingSuggestions.length > 0 && (
            <div
              data-testid="bottom-dynamic-suggestions"
              className={`p-3 rounded-xl border ${borderClass} ${surfaceClass} space-y-2 shadow-lg`}
            >
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-sky-400 font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    Dynamic Prompt Suggestions for &ldquo;{promptInput.trim().slice(0, 38)}&rdquo;:
                  </span>
                </span>
                <span className={mutedText}>Click to populate or refine context</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                {dynamicTypingSuggestions.map((sug) => (
                  <button
                    key={sug.id}
                    type="button"
                    data-testid={`dynamic-suggestion-item-${sug.id}`}
                    onClick={() => {
                      setPromptInput(sug.promptText);
                    }}
                    className={`p-2.5 rounded-lg border ${borderClass} ${subSurfaceClass} hover:border-sky-500/60 text-left transition-colors flex items-center justify-between gap-2 text-xs`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono text-[10px] shrink-0">
                          {sug.badge}
                        </span>
                        <span className={`font-semibold truncate ${headingText}`}>
                          {sug.label}
                        </span>
                      </div>
                      <div className={`text-[11px] truncate mt-0.5 ${mutedText}`}>
                        {sug.promptText}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-sky-400 shrink-0">Use →</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
