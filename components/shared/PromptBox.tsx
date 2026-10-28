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
  LoaderCircle,
  Plus,
  X,
} from 'lucide-react';
import VoiceInputModal from '@/components/shared/Voice';
import toast from 'react-hot-toast';
import { useFirebaseAuth } from '@/context/AuthContext';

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
  const [isUploadingImages, setIsUploadingImages] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const { getIdToken, isAuthenticated } = useFirebaseAuth();
  const promptTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!previewImage) return;

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewImage(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewImage]);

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
          const response = await fetch('/api/upload/image', {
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
      if (isUploadingImages || (!prompt.trim() && uploadedImages.length === 0))
        return;

      const data = {
        prompt:
          prompt.trim() ||
          (uploadedImages.length
            ? 'Please analyze the attached image(s) and describe their contents.'
            : ''),
        images: uploadedImages,
      };

      sendPrompt(
        e,
        JSON.stringify(data),
        projectId ? { projectId } : undefined,
      );
      setPrompt('');
      setUploadedImages([]);
    },
    [prompt, uploadedImages, isUploadingImages, sendPrompt],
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
        {(uploadedImages.length > 0 || isUploadingImages) && (
          <div className="flex flex-wrap gap-2 mb-4">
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
                  className="absolute top-1 right-1 bg-red-500/20 hover:bg-red-600/20 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
            {isUploadingImages && (
              <LoaderCircle className="animate-spin" size={16} />
            )}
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
            <label
              title="Upload image"
              aria-label="Attach files"
              className="group relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full hover:bg-[#242424] text-white/90 transition hover:bg-[#303030] focus-within:ring-2 focus-within:ring-white/30"
              htmlFor="image-upload"
            >
              <input
                id="image-upload"
                type="file"
                multiple
                accept="image/*"
                onChange={handleImageUpload}
                className="hidden"
                title="Upload images"
                disabled={isUploadingImages}
              />
              <Plus size={24} strokeWidth={1.8} />
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-4 -translate-x-1/2 whitespace-nowrap rounded-lg bg-black p-2 font-serif text-sm text-white/90 opacity-0 shadow-lg transition group-hover:opacity-100">
                Attach
                <span className="absolute left-1/2 top-full h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-black" />
              </span>
            </label>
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
