import React, {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  ChangeEvent,
  KeyboardEvent,
  FormEvent,
  MouseEvent,
  useCallback,
} from 'react';
import { mirage } from 'ldrs';
import Image from 'next/image';
import { assets } from '@/public/assets/assets';
import type { StaticImageData } from 'next/image';
import { useAppContext } from '@/context/AppContext';
import SpeechRecognition, {
  useSpeechRecognition,
} from 'react-speech-recognition';
import {
  ArrowUp,
  AudioLines,
  CircleStop,
  ChevronDown,
  FileText,
  LoaderCircle,
  Plug,
  Plus,
  X,
} from 'lucide-react';
import VoiceInputModal from '@/components/shared/Voice';
import toast from 'react-hot-toast';
import { useFirebaseAuth } from '@/context/AuthContext';
import { usePluginContext } from '@/context/PluginContext';
import AttachmentMenu, {
  type SelectedPlugin,
} from '@/components/cards/Menu';
import type { PreviewFile } from '@/components/cards/Preview';

interface AppContextType {
  selectedChat: {
    _id?: string;
    projectId?: string;
    messages: Array<{ role?: string; content: string; images?: string[] }>;
  } | null;
  isLoading: boolean;
  isWriting: boolean;
  setIsLoading: (loading: boolean) => void;
  sendPrompt: (
    e: FormEvent | MouseEvent | undefined,
    prompt: string,
    options?: { projectId?: string },
  ) => void;
  toggleContinuousListening: () => Promise<void>;
  isSpeaking: boolean;
  isContinuousListening: boolean;
  user: unknown;
  isClient: boolean;
  setSelectedPreviewFile: React.Dispatch<
    React.SetStateAction<PreviewFile | null>
  >;
  stopTextGeneration: () => void;
  selectedModel: string;
  setSelectedModel: (model: string) => void;
  availableModels: Array<{
    id: string;
    name: string;
    image: StaticImageData | string;
  }>;
}

interface PromptBoxProps {
  initialPrompt?: string;
  chatId?: string;
  projectId?: string;
  enableVoiceMode?: boolean;
}

const homePlaceholderHints = [
  'What would you like to create today?',
  'Ask a question or share an idea...',
  'Plan, write, code, or explore...',
];

const guestPlaceholderHints = [
  'Ask anything to get started...',
  'Explore an idea or learn something new...',
  'Try a question, draft, or quick plan...',
];

const chatPlaceholderHints = [
  'Continue this chat with a follow-up...',
  'Ask for a summary or clarification...',
  'Explore a related idea...',
];

const projectPlaceholderHints = [
  'Plan the next step for this project...',
  'Refine a feature or implementation...',
  'Review project structure or code...',
];

const supportedTextFileExtensions = new Set([
  'c',
  'cc',
  'cfg',
  'conf',
  'cpp',
  'cs',
  'css',
  'csv',
  'go',
  'h',
  'hpp',
  'html',
  'ini',
  'java',
  'js',
  'json',
  'jsx',
  'kt',
  'log',
  'md',
  'php',
  'py',
  'rb',
  'rs',
  'sh',
  'sql',
  'svg',
  'toml',
  'ts',
  'tsx',
  'txt',
  'xml',
  'yaml',
  'yml',
]);

const supportedOfficeFileExtensions = new Set([
  'docx',
  'epub',
  'odg',
  'odp',
  'ods',
  'odt',
  'pdf',
  'pptx',
  'rtf',
  'tex',
  'xlsx',
  'zip',
]);

const legacyOfficeFileExtensions = new Set(['doc', 'ppt', 'xls']);

interface AttachedTextFile {
  name: string;
  content: string;
  previewUrl?: string;
  mimeType?: string;
}

const PromptBox: React.FC<PromptBoxProps> = ({
  initialPrompt = '',
  chatId,
  projectId,
  enableVoiceMode = false,
}) => {
  const [prompt, setPrompt] = useState<string>(initialPrompt);
  const [placeholderText, setPlaceholderText] = useState('');
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [isDeletingPlaceholder, setIsDeletingPlaceholder] = useState(false);
  const [isModelOpen, setIsModelOpen] = useState<boolean>(false);
  const [modelSearch, setModelSearch] = useState<string>('');
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<AttachedTextFile[]>([]);
  const [selectedPlugins, setSelectedPlugins] = useState<SelectedPlugin[]>([]);
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [isAttachmentMenuOpen, setIsAttachmentMenuOpen] = useState(false);
  const [isPluginPickerOpen, setIsPluginPickerOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { getIdToken, isAuthenticated } = useFirebaseAuth();
  const promptTextareaRef = useRef<HTMLTextAreaElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const photosInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);
  const attachmentMenuRef = useRef<HTMLDivElement>(null);
  const { plugins, loading: pluginsLoading } = usePluginContext();

  useEffect(() => {
    if (!previewImage) return;

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewImage(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewImage]);

  useEffect(() => {
    if (!isAttachmentMenuOpen) return;

    const handleClickOutside = (event: globalThis.MouseEvent) => {
      if (!attachmentMenuRef.current?.contains(event.target as Node)) {
        setIsAttachmentMenuOpen(false);
        setIsPluginPickerOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isAttachmentMenuOpen]);

  const {
    selectedChat,
    isLoading,
    isWriting,
    setIsLoading,
    sendPrompt,
    toggleContinuousListening: toggleContinuousListeningContext,
    isSpeaking,
    isContinuousListening,
    user,
    isClient,
    setSelectedPreviewFile,
    stopTextGeneration,
    selectedModel,
    setSelectedModel,
    availableModels,
  } = useAppContext() as AppContextType;

  const { listening } = useSpeechRecognition();
  const isProjectConversation =
    Boolean(projectId) && selectedChat?.projectId === projectId;
  const isChatConversation =
    Boolean(chatId) &&
    selectedChat?._id === chatId &&
    Boolean(selectedChat && !selectedChat.projectId);
  const placeholderHints = !user
    ? guestPlaceholderHints
    : isProjectConversation
      ? projectPlaceholderHints
      : isChatConversation
        ? chatPlaceholderHints
        : projectId
          ? projectPlaceholderHints
          : chatId
            ? chatPlaceholderHints
            : homePlaceholderHints;
  const placeholderHint =
    placeholderHints[placeholderIndex % placeholderHints.length];

  useEffect(() => {
    if (!mounted || prompt) {
      setPlaceholderText('');
      setIsDeletingPlaceholder(false);
      return;
    }

    const isAtEnd = placeholderText === placeholderHint;
    const isAtStart = placeholderText.length === 0;
    const delay = isAtEnd
      ? 1800
      : isAtStart && isDeletingPlaceholder
        ? 350
        : isDeletingPlaceholder
          ? 35
          : 75;

    const timer = window.setTimeout(() => {
      if (isDeletingPlaceholder) {
        if (isAtStart) {
          setIsDeletingPlaceholder(false);
          setPlaceholderIndex(
            (current) => (current + 1) % placeholderHints.length,
          );
        } else {
          setPlaceholderText((current) => current.slice(0, -1));
        }
      } else if (isAtEnd) {
        setIsDeletingPlaceholder(true);
      } else {
        setPlaceholderText((current) =>
          placeholderHint.slice(0, current.length + 1),
        );
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [
    isDeletingPlaceholder,
    mounted,
    placeholderHint,
    placeholderHints.length,
    placeholderText,
    prompt,
  ]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: Event) => {
      const target = event.target as HTMLElement;
      if (!target.closest('[data-model-selector]')) {
        setIsModelOpen(false);
      }
    };

    if (isModelOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isModelOpen]);

  const handlePromptChange = useCallback(
    (e: ChangeEvent<HTMLTextAreaElement>): void => {
      setPrompt(e.target.value);
    },
    [],
  );

  useLayoutEffect(() => {
    const textarea = promptTextareaRef.current;
    if (!textarea) return;

    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [prompt]);

  const handleImageUpload = useCallback(
    async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
      const files = Array.from(e.currentTarget.files || []);
      e.currentTarget.value = '';
      if (files.length === 0) return;
      if (!isAuthenticated) {
        toast.error('Sign in to upload images');
        return;
      }

      const remainingSlots = 10 - uploadedImages.length;
      if (remainingSlots <= 0) {
        toast.error('You can attach up to 10 images per message');
        return;
      }
      if (files.length > remainingSlots) {
        toast.error('You can attach up to 10 images per message');
      }

      const validFiles = files.slice(0, remainingSlots).filter((file) => {
        if (!file.type.startsWith('image/')) {
          toast.error(`${file.name} is not an image`);
          return false;
        }
        if (file.size === 0 || file.size > 10 * 1024 * 1024) {
          toast.error(`${file.name} must be no larger than 10 MB`);
          return false;
        }
        return true;
      });
      if (validFiles.length === 0) return;

      setIsUploadingImages(true);
      try {
        const token = await getIdToken();
        for (const file of validFiles) {
          const formData = new FormData();
          formData.append('file', file);
          formData.append('action', 'image');
          const response = await fetch('/api/upload', {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}` },
            body: formData,
          });
          const result = (await response.json().catch(() => null)) as {
            url?: string;
            error?: string;
          } | null;
          if (!response.ok || !result?.url) {
            throw new Error(result?.error || 'Unable to upload image');
          }
          const imageUrl = result.url;
          setUploadedImages((prev) => [...prev, imageUrl]);
        }
      } catch (error) {
        console.error('Image upload failed:', error);
        toast.error(
          error instanceof Error ? error.message : 'Unable to upload image',
        );
      } finally {
        setIsUploadingImages(false);
      }
    },
    [getIdToken, isAuthenticated, uploadedImages.length],
  );

  const handleTextFileUpload = useCallback(
    async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
      const input = e.currentTarget;
      const files = Array.from(input.files || []);
      input.value = '';
      if (files.length === 0) return;

      const availableSlots = 5 - attachedFiles.length;
      if (availableSlots <= 0) {
        toast.error('You can attach up to 5 text files per message');
        return;
      }

      const selectedFiles = files.slice(0, availableSlots);
      if (files.length > availableSlots) {
        toast.error('You can attach up to 5 text files per message');
      }

      const nextFiles: AttachedTextFile[] = [];
      setIsUploadingImages(true);
      try {
        let token: string | null = null;
        for (const file of selectedFiles) {
          const extension = file.name.split('.').pop()?.toLowerCase() || '';
          const isOfficeFile = supportedOfficeFileExtensions.has(extension);
          const isTextFile =
            file.type.startsWith('text/') ||
            supportedTextFileExtensions.has(extension);
          if (!isOfficeFile && !isTextFile) {
            toast.error(
              legacyOfficeFileExtensions.has(extension)
                ? `${file.name}: save this legacy Office file as a modern format first`
                : `${file.name}: this file format cannot be read yet`,
            );
            continue;
          }
          const maxBytes = isOfficeFile ? 10 * 1024 * 1024 : 2 * 1024 * 1024;
          if (file.size === 0 || file.size > maxBytes) {
            toast.error(
              `${file.name} must be smaller than ${isOfficeFile ? '10 MB' : '2 MB'}`,
            );
            continue;
          }

          try {
            let content: string;
            if (isOfficeFile) {
              if (!isAuthenticated) {
                toast.error('Sign in to attach PDF and Office documents');
                continue;
              }
              token ??= await getIdToken();
              const formData = new FormData();
              formData.append('file', file);
              formData.append('action', 'extract');
              const response = await fetch('/api/upload', {
                method: 'POST',
                headers: { Authorization: 'Bearer ' + token },
                body: formData,
              });
              const result = (await response.json().catch(() => null)) as {
                name?: string;
                content?: string;
                truncated?: boolean;
                previewUrl?: string;
                mimeType?: string;
                error?: string;
              } | null;
              if (!response.ok || !result?.content) {
                throw new Error(result?.error || `Unable to read ${file.name}`);
              }
              content = result.content;
              nextFiles.push({
                name: file.name,
                content: content.slice(0, 50_000),
                ...(result.previewUrl ? { previewUrl: result.previewUrl } : {}),
                ...(result.mimeType ? { mimeType: result.mimeType } : {}),
              });
              if (result.truncated) {
                toast.error(`${file.name} was shortened to 50,000 characters`);
              }
            } else {
              content = await file.text();
              if (content.includes('\0')) {
                toast.error(`${file.name} is not a readable text file`);
                continue;
              }
              if (content.length > 50_000) {
                toast.error(`${file.name} was shortened to 50,000 characters`);
              }
              nextFiles.push({
                name: file.name,
                content: content.slice(0, 50_000),
                mimeType: file.type || undefined,
              });
            }
          } catch (error) {
            console.error(`Unable to read attached file ${file.name}:`, error);
            toast.error(
              error instanceof Error ? error.message : `Unable to read ${file.name}`,
            );
          }
        }
      } finally {
        setIsUploadingImages(false);
      }

      if (nextFiles.length > 0) {
        setAttachedFiles((current) => [...current, ...nextFiles]);
        setIsAttachmentMenuOpen(false);
      }
    },
    [attachedFiles.length, getIdToken, isAuthenticated],
  );

  const toggleSelectedPlugin = (plugin: SelectedPlugin): void => {
    setSelectedPlugins((current) => {
      if (current.some((item) => item.id === plugin.id)) {
        return current.filter((item) => item.id !== plugin.id);
      }
      if (current.length >= 5) {
        toast.error('You can select up to 5 plugins per message');
        return current;
      }
      return [...current, plugin];
    });
  };

  const removeAttachedFile = (index: number): void => {
    setAttachedFiles((current) => current.filter((_, itemIndex) => itemIndex !== index));
  };

  const removeSelectedPlugin = (pluginId: string): void => {
    setSelectedPlugins((current) =>
      current.filter((plugin) => plugin.id !== pluginId),
    );
  };

  const removeImage = (index: number): void => {
    setUploadedImages((prev) => prev.filter((_, i) => i !== index));
  };

  const prajapattModel = availableModels.find(
    (model) => model.id === 'prajapatt',
  );
  const orderedModels = prajapattModel
    ? [
        prajapattModel,
        ...availableModels.filter((model) => model.id !== 'prajapatt'),
      ]
    : availableModels;
  const visibleModels = orderedModels.filter((model) =>
    model.name.toLowerCase().includes(modelSearch.toLowerCase()),
  );
  const selectedModelDetails =
    orderedModels.find((model) => model.id === selectedModel) ||
    orderedModels[0];
  const showModelSelector = Boolean(user && availableModels.length > 1);

  useEffect(() => {
    setPrompt(initialPrompt);
  }, [initialPrompt]);

  const handleSendPrompt = useCallback(
    (e?: FormEvent<HTMLFormElement> | MouseEvent): void => {
      if (e) e.preventDefault();
      if (
        isUploadingImages ||
        (!prompt.trim() &&
          uploadedImages.length === 0 &&
          attachedFiles.length === 0 &&
          selectedPlugins.length === 0)
      )
        return;

      const data = {
        prompt:
          prompt.trim() ||
          (uploadedImages.length
            ? 'Please analyze the attached image(s) and describe their contents.'
            : attachedFiles.length
              ? 'Please analyze the attached file(s) and summarize their contents.'
              : 'Please help me using the selected plugin(s).'),
        images: uploadedImages,
        files: attachedFiles,
        plugins: selectedPlugins,
      };

      sendPrompt(
        e,
        JSON.stringify(data),
        projectId ? { projectId } : undefined,
      );
      setPrompt('');
      setUploadedImages([]);
      setAttachedFiles([]);
      setSelectedPlugins([]);
    },
    [
      prompt,
      uploadedImages,
      attachedFiles,
      selectedPlugins,
      isUploadingImages,
      sendPrompt,
    ],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>): void => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSendPrompt();
      }
    },
    [handleSendPrompt],
  );

  const handleToggleContinuousListening =
    useCallback(async (): Promise<void> => {
      if (!isContinuousListening) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
          });
          stream.getTracks().forEach((track) => track.stop());
          await toggleContinuousListeningContext();
        } catch (error: unknown) {
          const errorName =
            error instanceof DOMException ? error.name : undefined;
          if (errorName === 'NotAllowedError') {
            toast.error(
              'Microphone permission denied. Please enable it in settings.',
            );
          } else if (errorName === 'NotFoundError') {
            toast.error('No microphone found on your device.');
          } else {
            toast.error('Unable to access microphone.');
          }
          console.error('Microphone access error:', error);
        }
      } else {
        await toggleContinuousListeningContext();
      }
    }, [toggleContinuousListeningContext, isContinuousListening]);

  useEffect(() => {
    if (!isClient) return;

    if (isContinuousListening && !listening) {
      console.log('Listening stopped unexpectedly, restarting...');
      SpeechRecognition.startListening({ continuous: true });
    }
  }, [listening, isContinuousListening, isClient]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      mirage.register();
    }
  }, []);

  if (!mounted) {
    return (
      <form className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#121212] p-4 shadow-xl shadow-gray-800">
        <textarea
          className="min-h-12.5 w-full resize-none overflow-hidden bg-transparent text-white outline-none"
          rows={2}
          placeholder={
            projectId
              ? 'What should we work on next in this project?'
              : chatId
                ? 'Ask a follow-up about this conversation...'
                : 'What would you like to create today?'
          }
          disabled
        />
        <div className="mt-2 h-10" />
      </form>
    );
  }

  return (
      <form
        onSubmit={handleSendPrompt}
        className={`w-full ${
          (selectedChat?.messages?.length ?? 0) > 0 ? 'max-w-3xl' : 'max-w-2xl'
        } bg-[#121212] p-4 border border-white/10 rounded-2xl transition-all shadow-xl shadow-gray-800`}
      >
        {(uploadedImages.length > 0 ||
          attachedFiles.length > 0 ||
          selectedPlugins.length > 0 ||
          isUploadingImages) && (
          <div className="mb-4 flex flex-wrap gap-2">
            {uploadedImages.map((img, idx) => (
              <div key={idx} className="relative">
                <button
                  type="button"
                  onClick={() => setPreviewImage(img)}
                  aria-label={`Preview attached image ${idx + 1}`}
                  className="block overflow-hidden rounded-lg border border-white/20"
                >
                  <Image
                    src={img}
                    alt={`Attached image ${idx + 1}`}
                    width={128}
                    height={128}
                    className="h-32 w-32 object-cover"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => removeImage(idx)}
                  aria-label={`Remove attached image ${idx + 1}`}
                  className="absolute -top-1 -right-2 bg-slate-800/40 hover:bg-red-600/20 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            {isUploadingImages && (
              <LoaderCircle className="animate-spin" size={16} />
            )}
            {attachedFiles.map((file, index) => (
              <div
                key={`${file.name}-${index}`}
                className="flex max-w-64 items-center gap-2 rounded-lg border border-white/15 bg-white/5 text-xs text-white/80"
              >
                <button
                  type="button"
                  onClick={() =>
                    setSelectedPreviewFile({
                      path: file.name,
                      language: file.name.split('.').pop()?.toLowerCase() || 'text',
                      code: file.content,
                      previewUrl: file.previewUrl,
                      mimeType: file.mimeType,
                    })
                  }
                  className="flex min-w-0 items-center gap-2 py-2 pl-3 text-left hover:text-white"
                  aria-label={`Preview ${file.name}`}
                >
                  <FileText size={16} className="shrink-0" />
                  <span className="truncate">{file.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => removeAttachedFile(index)}
                  aria-label={`Remove ${file.name}`}
                  className="mr-2 shrink-0 rounded-full p-0.5 hover:bg-white/10"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            {selectedPlugins.map((plugin) => (
              <div
                key={plugin.id}
                className="flex max-w-56 items-center gap-2 rounded-lg border border-blue-400/20 bg-blue-950/30 px-3 py-2 text-xs text-blue-100"
              >
                <Plug size={15} className="shrink-0" />
                <span className="truncate">{plugin.name}</span>
                <button
                  type="button"
                  onClick={() => removeSelectedPlugin(plugin.id)}
                  aria-label={`Remove ${plugin.name}`}
                  className="shrink-0 rounded-full p-0.5 hover:bg-white/10"
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        <textarea
          ref={promptTextareaRef}
          onKeyDown={handleKeyDown}
          className="outline-none w-full resize-none overflow-hidden wrap-break-word bg-transparent text-white min-h-12.5"
          rows={prompt.split('\n').length}
          placeholder={prompt ? '' : placeholderText}
          onChange={handlePromptChange}
          value={prompt}
        />

        <div className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-2">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleImageUpload}
              className="hidden"
              aria-label="Take a photo"
              disabled={isUploadingImages}
            />
            <input
              ref={photosInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleImageUpload}
              className="hidden"
              aria-label="Choose photos"
              disabled={isUploadingImages}
            />
            <input
              ref={filesInputRef}
              type="file"
              multiple
              onChange={handleTextFileUpload}
              className="hidden"
              aria-label="Choose files"
              disabled={isUploadingImages}
            />
            <div className="relative" ref={attachmentMenuRef}>
              <button
                type="button"
                title="Attach"
                aria-label="Attach files, photos, or plugins"
                aria-expanded={isAttachmentMenuOpen}
                onClick={() => {
                  setIsAttachmentMenuOpen((open) => !open);
                  setIsPluginPickerOpen(false);
                }}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-white/90 transition hover:bg-[#303030] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/40"
              >
                <Plus size={24} strokeWidth={1.8} />
              </button>
              <AttachmentMenu
                open={isAttachmentMenuOpen}
                onChooseCamera={() => {
                  setIsAttachmentMenuOpen(false);
                  cameraInputRef.current?.click();
                }}
                onChoosePhotos={() => {
                  setIsAttachmentMenuOpen(false);
                  photosInputRef.current?.click();
                }}
                onChooseFiles={() => {
                  setIsAttachmentMenuOpen(false);
                  filesInputRef.current?.click();
                }}
                isAuthenticated={isAuthenticated}
                plugins={plugins}
                pluginsLoading={pluginsLoading}
                selectedPlugins={selectedPlugins}
                onTogglePluginPicker={() =>
                  setIsPluginPickerOpen((open) => !open)
                }
                pluginPickerOpen={isPluginPickerOpen}
                onTogglePlugin={toggleSelectedPlugin}
              />
            </div>
            <div className="relative" data-model-selector>
              <div
                role={showModelSelector ? 'button' : undefined}
                tabIndex={showModelSelector ? 0 : undefined}
                aria-disabled={!showModelSelector}
                onClick={
                  showModelSelector
                    ? () => setIsModelOpen(!isModelOpen)
                    : undefined
                }
                className={`flex items-center justify-between gap-2 text-white text-xs sm:w-auto ${
                  showModelSelector
                    ? 'w-32 rounded-full border border-gray-300/40 bg-[#09090b] p-1 cursor-pointer hover:bg-gray-500/20 transition'
                    : 'w-auto rounded-md border border-transparent px-1 py-0.5'
                }`}
                title={showModelSelector ? 'Select AI Model' : 'PXI 1'}
              >
                <div className="flex items-center gap-2">
                  <Image
                    src={selectedModelDetails?.image || assets.pai_logo}
                    alt="model"
                    width={20}
                    height={20}
                    className="w-5 h-5 rounded-full"
                  />
                  <span className="truncate">
                    {selectedModelDetails?.name || 'PXI 1'}
                  </span>
                </div>
                {showModelSelector && (
                  <ChevronDown
                    size={16}
                    className={`transition-transform ${
                      isModelOpen ? 'rotate-180' : ''
                    }`}
                  />
                )}
              </div>
              {showModelSelector && isModelOpen && (
                <div className="absolute bottom-full -left-32 md:left-0 mb-2 bg-[#09090b] border border-white/10 rounded-xl shadow-lg z-50 min-w-max w-64">
                  <div className="p-3 border-b border-zinc-800">
                    <input
                      type="text"
                      placeholder="Search models..."
                      className="w-full text-white text-sm rounded-lg px-3 outline-none focus:border-zinc-600 placeholder-zinc-500"
                      value={modelSearch}
                      onChange={(e) => setModelSearch(e.target.value)}
                    />
                  </div>
                  <div className="max-h-72 overflow-y-auto p-2">
                    {visibleModels.length === 0 ? (
                      <p className="px-4 py-3 text-sm text-white/50">
                        No saved models found.
                      </p>
                    ) : (
                      visibleModels.map((model) => (
                        <button
                          key={model.id}
                          type="button"
                          onClick={() => {
                            setSelectedModel(model.id);
                            setIsModelOpen(false);
                            setModelSearch('');
                          }}
                          className={`w-full flex items-center cursor-pointer gap-3 px-4 py-2 rounded-md text-left text-sm transition ${
                            selectedModel === model.id
                              ? 'bg-[#27272a] text-white'
                              : 'text-white/80 hover:bg-white/5'
                          }`}
                        >
                          <Image
                            src={model.image}
                            alt={model.name}
                            width={24}
                            height={24}
                            className="w-6 h-6 rounded-full"
                          />
                          <span>{model.name}</span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {enableVoiceMode && (
              <div
                className={`flex items-center text-xs bord er border-gray-300/40 md:px-3 py-2.5 px-1.5 rounded-full ${
                  isSpeaking && isContinuousListening && 'border bg-gray-500/20'
                }`}
              >
                {isSpeaking &&
                  isContinuousListening &&
                  React.createElement('l-mirage', {
                    size: '20',
                    speed: '2.5',
                    color: 'white',
                  })}
                <VoiceInputModal
                  isContinuousListening={isContinuousListening}
                  toggleContinuousListening={handleToggleContinuousListening}
                  isSpeaking={isSpeaking}
                  isLoading={isLoading}
                  setIsLoading={setIsLoading}
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 px-1 sm:px-auto">
            {isWriting ? (
              <button
                type="button"
                title="Stop text generation"
                onClick={stopTextGeneration}
                className="rounded-full p-2 cursor-pointer bg-primary hover:bg-primary/80"
              >
                <CircleStop size={20} />
              </button>
            ) : prompt.trim() || uploadedImages.length > 0 ? (
              <div className="relative group flex items-center justify-center">
                <div className="absolute bottom-full mb-4 opacity-0 group-hover:opacity-100 transition bg-black text-white/90 text-sm p-2 font-serif font-sans rounded-lg shadow-lg pointer-events-none whitespace-nowrap z-10">
                  Send message
                  <div className="absolute left-1/2 top-full -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 bg-black rotate-45"></div>
                </div>
                <button
                  type="submit"
                  aria-label="Send message"
                  disabled={isUploadingImages}
                  className={`${
                    prompt ? 'bg-primary hover:bg-primary/80' : 'bg-[#71717a]'
                  } rounded-full p-2 cursor-pointer`}
                >
                  <ArrowUp size={20} />
                </button>
              </div>
            ) : user && enableVoiceMode ? (
              <div className="relative group flex items-center justify-center">
                <div className="absolute bottom-full mb-4 opacity-0 group-hover:opacity-100 transition bg-black text-white/90 text-sm p-2 font-serif font-sans rounded-lg shadow-lg pointer-events-none whitespace-nowrap z-10">
                  Use voice mode
                  <div className="absolute left-1/2 top-full -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 bg-black rotate-45"></div>
                </div>
                <button
                  type="button"
                  title="Toggle voice input"
                  onClick={handleToggleContinuousListening}
                  className={`rounded-lg p-2 cursor-pointer text-white ${
                    isContinuousListening
                      ? 'bg-slate-500'
                      : 'bg-prim ary hover:bg-primary/80'
                  }`}
                >
                  <AudioLines size={20} />
                </button>
              </div>
            ) : (
              <div className="relative group flex items-center justify-center">
                <div className="absolute bottom-full mb-4 opacity-0 group-hover:opacity-100 transition bg-black text-white/90 text-sm p-2 font-serif font-sans rounded-lg shadow-lg pointer-events-none whitespace-nowrap z-10">
                  Send message
                  <div className="absolute left-1/2 top-full -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 bg-black rotate-45" />
                </div>
                <button
                  type="submit"
                  aria-label="Send message"
                  disabled={
                    isUploadingImages ||
                    (!prompt.trim() && uploadedImages.length === 0)
                  }
                  className="rounded-full p-2 cursor-pointer bg-primary hover:bg-primary/80 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <ArrowUp size={20} />
                </button>
              </div>
            )}
          </div>
        </div>
        {previewImage && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Image preview"
            className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black/90 p-4"
            onClick={() => setPreviewImage(null)}
          >
            <button
              type="button"
              onClick={() => setPreviewImage(null)}
              aria-label="Close image preview"
              className="absolute right-4 top-4 z-10 rounded-full border border-white/20 bg-black/60 p-2 text-white transition hover:bg-white/15"
            >
              <X size={24} />
            </button>
            <div
              className="relative h-[80vh] w-[min(90vw,900px)]"
              onClick={(event) => event.stopPropagation()}
            >
              <Image
                src={previewImage}
                alt="Full-size attached image"
                fill
                sizes="90vw"
                className="object-contain"
              />
            </div>
            <p className="mt-3 max-w-[90vw] truncate text-center text-sm text-white/80">
              {(() => {
                try {
                  return (
                    decodeURIComponent(
                      new URL(previewImage).pathname.split('/').pop() || '',
                    ) || 'Attached image'
                  );
                } catch {
                  return 'Attached image';
                }
              })()}
            </p>
          </div>
        )}
      </form>
  );
};

export default PromptBox;
