import Prism from 'prismjs';
import 'prismjs/themes/prism-okaidia.css';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-markup';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-bash';
import Image from 'next/image';
import toast from 'react-hot-toast';
import Markdown from 'react-markdown';
import { assets } from '@/public/assets/assets';
import {
  Copy,
  Check,
  Volume2,
  RotateCcw,
  Eye,
  X,
  Download,
  FileCode2,
  FileText,
  Info,
} from 'lucide-react';
import React, {
  useEffect,
  useState,
  ReactNode,
  ChangeEvent,
  MouseEvent,
  useCallback,
  useMemo,
} from 'react';
import { useAppContext } from '@/context/AppContext';
import { useVoiceConversation } from '@/hooks/useConversation';
import type { ProjectFileArtifact } from '@/components/cards/CodePreview';
interface TooltipProps {
  text: string;
  children: ReactNode;
}
const Tooltip: React.FC<TooltipProps> = ({ text, children }) => {
  return (
    <div className="relative group/tooltip">
      {children}
      <div className="absolute top-8 left-1/2 transform -translate-x-1/2 p-2 bg-black text-white text-sm font-serif rounded opacity-0 group-hover/tooltip:opacity-100 transition-opacity duration-200 whitespace-nowrap z-10 shadow-lg">
        {text}
        <div className="absolute left-1/2 bottom-full -translate-x-1/2 translate-y-1/2 w-2.5 h-2.5 bg-black rotate-45"></div>
      </div>
    </div>
  );
};

interface ChatMessage {
  role: string;
  content: string;
}
interface SelectedChat {
  messages: Array<ChatMessage & { images?: string[] }>;
}
interface AppContextType {
  editAndResendMessage: (index: number, content: string) => void;
  selectedChat: SelectedChat | null;
  setSelectedCodeFile: (file: ProjectFileArtifact | null) => void;
  user: {
    displayName: string | null;
    photoURL: string | null;
  } | null;
  speak: (text: string) => void;
  isSpeaking: boolean;
  setIsSpeaking: React.Dispatch<React.SetStateAction<boolean>>;
}
interface MessageProps {
  role: string;
  content: string;
  images?: string[];
  index: number;
  messageId: string;
  isWriting: boolean;
  isVoiceMessage?: boolean;
  expand: boolean;
  setExpand: (expand: boolean) => void;
  showGeneratedFiles?: boolean;
}

function getProjectFileArtifacts(content: string) {
  const files: ProjectFileArtifact[] = [];
  const body = content.replace(
    /```([^\r\n`]*)\r?\n([\s\S]*?)```/g,
    (block, info: string, rawCode: string) => {
      const [rawLanguage = 'text', rawPath = ''] = info.trim().split(/\s+/, 2);
      const language = rawLanguage.toLowerCase();
      const candidatePath = rawPath.replace(/^filename=/i, '');
      const normalizedPath = candidatePath.replace(/\\/g, '/');
      const hasFilePath =
        /(?:\.[a-zA-Z0-9_-]+|\/\.[a-zA-Z0-9_-]+)$/.test(normalizedPath) &&
        !/^([a-z]:)?\//i.test(normalizedPath) &&
        !normalizedPath.split('/').includes('..');
      const code = rawCode.replace(/\n$/, '');
      const isLongCode = code.length >= 1200 || code.split('\n').length >= 20;

      if (!hasFilePath && !isLongCode) return block;

      const fallbackNames: Record<string, string> = {
        bash: 'script.sh',
        css: 'styles.css',
        html: 'index.html',
        javascript: 'generated.js',
        js: 'generated.js',
        json: 'data.json',
        jsx: 'GeneratedComponent.jsx',
        markdown: 'README.md',
        md: 'README.md',
        python: 'main.py',
        py: 'main.py',
        ts: 'generated.ts',
        tsx: 'GeneratedComponent.tsx',
        typescript: 'generated.ts',
        yaml: 'config.yaml',
        yml: 'config.yml',
      };
      const fallbackName = fallbackNames[language] || 'generated-code.txt';
      const basePath = hasFilePath ? normalizedPath : fallbackName;
      const pathParts = basePath.match(/^(.*?)(\.[^./]+)?$/);
      const pathStem = pathParts?.[1] || basePath;
      const extension = pathParts?.[2] || '';
      let uniquePath = basePath;
      let duplicateIndex = 2;

      while (files.some((file) => file.path === uniquePath)) {
        uniquePath = `${pathStem}-${duplicateIndex}${extension}`;
        duplicateIndex += 1;
      }

      files.push({
        path: uniquePath,
        language,
        code,
      });
      return '';
    },
  );

  return { body, files };
}

function getFileLabel(path: string) {
  return path.split('/').at(-1) || path;
}

function getFileTypeLabel(file: ProjectFileArtifact) {
  const extension = file.path.split('.').at(-1)?.toUpperCase();
  const type = ['md', 'mdx', 'txt', 'json', 'yml', 'yaml'].includes(
    extension?.toLowerCase() || '',
  )
    ? 'Document'
    : 'Code';

  return `${type} · ${extension || file.language.toUpperCase()}`;
}

const Message: React.FC<MessageProps> = ({
  role,
  expand,
  setExpand,
  content,
  images = [],
  index,
  messageId,
  isWriting,
  isVoiceMessage,
  showGeneratedFiles = false,
}) => {
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [editedContent, setEditedContent] = useState<string>(content);
  const [isCopied, setIsCopied] = useState<boolean>(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const latestResponseEndRef = React.useRef<HTMLDivElement>(null);
  const { body: projectMessageBody, files: projectFiles } = useMemo(
    () => getProjectFileArtifacts(content),
    [content],
  );
  const {
    editAndResendMessage,
    selectedChat,
    setSelectedCodeFile,
    user,
    speak,
    isSpeaking,
    setIsSpeaking,
  } = useAppContext() as AppContextType;
  const voice = useVoiceConversation({
    language: 'en-US',
    onSpeakingStart: () => {
      setIsPlayingAudio(true);
    },
    onSpeakingEnd: () => {
      setIsPlayingAudio(false);
    },
    onError: (error) => {
      toast.error(`Voice error: ${error}`);
      setIsPlayingAudio(false);
    },
  });

  useEffect(() => {
    if (!previewImage) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewImage(null);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewImage]);

  const handleServerSpeak = useCallback(
    async (e: MouseEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (role !== 'assistant') return;
      try {
        setIsPlayingAudio(true);
        toast.loading('Converting text to speech...');
        await voice.playResponse(content, true);
        toast.dismiss();
        toast.success('Playing response...');
      } catch (error) {
        toast.dismiss();
        toast.error('Failed to play audio');
        setIsPlayingAudio(false);
      }
    },
    [role, content, voice],
  );
  useEffect(() => {
    if (typeof window !== 'undefined') {
      Prism.highlightAll();
    }
  }, [content]);
  useEffect(() => {
    setEditedContent(content);
  }, [content]);
  useEffect(() => {
    if (!isSpeaking) {
      setIsPlayingAudio(false);
    }
  }, [isSpeaking]);
  useEffect(() => {
    if (role !== 'assistant' || !isWriting) return;

    const frame = window.requestAnimationFrame(() => {
      latestResponseEndRef.current?.scrollIntoView({
        block: 'end',
        behavior: 'auto',
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [content, isWriting, role]);
  const copyMessage = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success('Message copied to clipboard');
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (err) {
      toast.error('Copy failed');
    }
  };
  const handleSpeak = (e: MouseEvent<HTMLDivElement>): void => {
    e.stopPropagation();
    if (role === 'assistant') {
      if (voice.isSupported.synthesizer) {
        speak(content);
        setIsPlayingAudio(true);
        toast.success('Speaking...');
      } else {
        handleServerSpeak(e);
      }
    }
  };
  const handleStopSpeech = (e: MouseEvent<HTMLDivElement>): void => {
    e.stopPropagation();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      setIsPlayingAudio(false);
      setIsSpeaking(false);
      toast.success('Speech stopped');
    }
  };
  const handleEdit = (e: MouseEvent<HTMLDivElement>): void => {
    e.stopPropagation();
    setIsEditing(true);
  };
  const handleCancel = (): void => {
    setIsEditing(false);
    setEditedContent(content);
  };
  const handleSend = (): void => {
    if (editedContent.trim() || images.length > 0) {
      editAndResendMessage(
        index,
        images.length > 0
          ? JSON.stringify({ prompt: editedContent, images })
          : editedContent,
      );
      setIsEditing(false);
    } else {
      toast.error('Message cannot be empty');
    }
  };
  const handleRegenerate = (e: MouseEvent<HTMLDivElement>): void => {
    e.stopPropagation();
    if (selectedChat && index > 0) {
      let userMessageIndex = index - 1;
      while (
        userMessageIndex >= 0 &&
        selectedChat.messages[userMessageIndex].role !== 'user'
      ) {
        userMessageIndex--;
      }
      if (userMessageIndex >= 0) {
        const userMessage = selectedChat.messages[userMessageIndex];
        editAndResendMessage(
          userMessageIndex,
          userMessage.images?.length
            ? JSON.stringify({
                prompt: userMessage.content,
                images: userMessage.images,
              })
            : userMessage.content,
        );
      }
    }
  };

  const copyCode = (code: string): void => {
    navigator.clipboard.writeText(code);
    toast.success('Code copied to clipboard!');
  };

  const downloadProjectFile = (file: ProjectFileArtifact): void => {
    const url = URL.createObjectURL(
      new Blob([file.code], { type: 'text/plain;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = getFileLabel(file.path);
    link.click();
    URL.revokeObjectURL(url);
  };

  const extractAllCodeBlocks = useCallback(() => {
    const codeBlockRegex = /```(\w+)\n([\s\S]*?)```/g;
    const blocks: { lang: string; code: string }[] = [];
    let match;

    while ((match = codeBlockRegex.exec(content)) !== null) {
      blocks.push({
        lang: match[1].toLowerCase(),
        code: match[2].trim(),
      });
    }

    return blocks;
  }, [content]);

  const CodeBlock = ({
    code,
    language,
  }: {
    code: string;
    language: string;
  }) => {
    const [isPreviewMode, setIsPreviewMode] = useState<boolean>(false);
    const codeRef = React.useRef<HTMLElement>(null);
    const isHtml = ['html', 'htm'].includes(language.toLowerCase());
    const allBlocks = extractAllCodeBlocks();

    let displayCode = code;
    let compiledHtml = code;
    let isPreviewable = false;

    if (isHtml && allBlocks.length > 1) {
      const cssBlock = allBlocks.find((b) => b.lang === 'css');
      const jsBlock = allBlocks.find((b) =>
        ['js', 'javascript'].includes(b.lang),
      );

      let htmlContent = code;

      if (
        !htmlContent.includes('<!DOCTYPE') &&
        !htmlContent.includes('<html')
      ) {
        htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Code Preview</title>
</head>
<body>
${htmlContent}
</body>
</html>`;
      }

      if (cssBlock && !htmlContent.includes('<style')) {
        const styleTag = `<style>\n${cssBlock.code}\n</style>`;
        htmlContent = htmlContent.replace('</head>', `${styleTag}\n</head>`);
      }

      if (jsBlock && !htmlContent.includes('<script')) {
        const scriptTag = `<script type="text/javascript">
${jsBlock.code}
</script>`;
        htmlContent = htmlContent.replace('</body>', `${scriptTag}\n</body>`);
      }

      compiledHtml = htmlContent;
      displayCode = code;
      isPreviewable = true;
    } else if (isHtml) {
      isPreviewable = true;
      compiledHtml = code;
    }

    const generateIframeContent = (): string => {
      let finalHtml = compiledHtml;

      if (!finalHtml.includes('<!DOCTYPE')) {
        finalHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body>
${finalHtml}
</body>
</html>`;
      }

      return finalHtml;
    };

    useEffect(() => {
      if (codeRef.current && !isPreviewMode) {
        Prism.highlightElement(codeRef.current);
      }
    }, [displayCode, isPreviewMode, language]);

    return (
      <div className="relative group/code rounded-lg my-2 overflow-x-auto">
        {!isPreviewMode && (
          <div className="absolute top-4 right-2 flex items-center gap-2 opacity-0 group-hover/code:opacity-100 transition-all z-20">
            <Tooltip text="Copy code">
              <div
                onClick={() => copyCode(displayCode)}
                className="cursor-pointer hover:bg-white/20 p-2 rounded-md transition"
              >
                <Copy className="w-4 h-4 text-white" />
              </div>
            </Tooltip>
            {isPreviewable && (
              <Tooltip text="Live Preview">
                <div
                  onClick={() => setIsPreviewMode(true)}
                  className="cursor-pointer hover:bg-white/20 p-2 rounded-md transition"
                >
                  <Eye className="w-4 h-4 text-white" />
                </div>
              </Tooltip>
            )}
          </div>
        )}

        {isPreviewMode ? (
          <div className="relative w-full bg-white rounded-lg overflow-hidden border-2 border-gray-300 h-96 md:h-[90vh]">
            <button
              onClick={() => setIsPreviewMode(false)}
              className="absolute top-2 text-xs right-2 z-50 cursor-pointer bg-black/70 hover:bg-black/90 text-white px-2 py-1.5 rounded-md transition flex items-center gap-1 font-head font-bold"
            >
              <X className="w-4 h-4" /> Stop
            </button>
            <iframe
              key={`preview-${isPreviewMode}`}
              srcDoc={generateIframeContent()}
              className="w-full h-full border-0 bg-white"
              title="Code Preview"
              sandbox="allow-scripts allow-same-origin allow-forms"
            />
          </div>
        ) : (
          <pre className="overflow-auto bg-[#0f0f1e] rounded-lg text-sm leading-relaxed font-mono">
            <code
              ref={codeRef}
              className={`language-${language} text-[13px] code-highlight`}
            >
              {displayCode}
            </code>
          </pre>
        )}
      </div>
    );
  };
  if (isEditing && role === 'user') {
    return (
      <div className="flex flex-col items-center w-full max-w-3xl text-sm">
        <div className="flex flex-col w-full mb-4 items-end">
          <div className="w-full max-w-2xl">
            <textarea
              value={editedContent}
              onChange={(e: ChangeEvent<HTMLTextAreaElement>) =>
                setEditedContent(e.target.value)
              }
              className="min-h-20 w-full resize-y rounded-2xl border border-white/10 bg-[#202124] p-4 text-white/90 outline-none transition focus:border-white/20"
              rows={3}
              autoFocus
              placeholder="Edit your message..."
            />
            <div className="mt-1 flex justify-end gap-2">
              <div className="group relative flex items-center justify-center">
                <div
                  role="tooltip"
                  className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-3 w-max max-w-64 -translate-x-1/2 rounded-lg bg-black p-2 text-sm text-white/90 opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                >
                  Making changes creates a new branch in the conversation.
                  <div className="absolute left-1/2 top-full h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-black" />
                </div>
                <button
                  type="button"
                  aria-label="Making changes creates a new branch in the conversation"
                  className="flex h-9 w-9 cursor-help items-center justify-center rounded-xl text-white/55 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-1 focus-visible:outline-white/50"
                >
                  <Info size={16} />
                </button>
              </div>
              <button
                type="button"
                onClick={handleCancel}
                className="px-4 py-2 rounded-xl bg-red-400/10 text-white hover:bg-red-400/20 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSend}
                className="px-4 py-2 rounded-xl bg-white/5 text-white hover:bg-white/10 cursor-pointer transition-colors"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex w-full max-w-3xl flex-col items-center text-sm">
      <div
        className={`mb-8 flex w-full flex-col ${
          role === 'user' ? 'items-end' : ''
        }`}
      >
        {role === 'user' && images.length > 0 && (
          <div className="mb-2 flex w-fit max-w-full flex-wrap justify-end gap-2 self-end">
            {images.map((imageUrl, imageIndex) => (
              <button
                key={`${imageUrl}-${imageIndex}`}
                type="button"
                onClick={() => setPreviewImage(imageUrl)}
                aria-label={`Preview attached image ${imageIndex + 1}`}
                className="overflow-hidden rounded-lg border border-white/15 transition hover:border-white/40"
              >
                <Image
                  src={imageUrl}
                  alt={`Attached image ${imageIndex + 1}`}
                  width={72}
                  height={72}
                  className="h-[72px] w-[72px] object-cover"
                />
              </button>
            ))}
          </div>
        )}
        <div
          className={`group relative flex py-3 ${
            role === 'user'
              ? 'w-fit max-w-[85%] self-end flex-col items-end gap-2'
              : 'w-full max-w-2xl gap-3'
          }`}
        >
          <div
            className={`opacity-0 group-hover:opacity-100 absolute transition-all ${
              role === 'user' ? '-left-16 top-2.5' : 'left-9 -bottom-6'
            }`}
          >
            <div className="flex items-center gap-2 opacity-70">
              {role === 'user' ? (
                <>
                  <Tooltip text={isCopied ? 'Copied!' : 'Copy'}>
                    <div
                      onClick={copyMessage}
                      className="cursor-pointer text-white w-6 h-6 flex items-center justify-center"
                    >
                      {isCopied ? (
                        <div className="hover:bg-white/10 p-1 rounded-md">
                          <Check className="w-4 h-4 text-green-500" />
                        </div>
                      ) : (
                        <div className="hover:bg-white/10 p-1 rounded-md">
                          <Copy className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                  </Tooltip>
                  <Tooltip text="Edit message">
                    <div
                      onClick={handleEdit}
                      className="hover:bg-white/10 p-1 rounded-md w-6 h-6 flex items-center justify-center cursor-pointer"
                    >
                      <Image
                        src={assets.pencil_icon as string}
                        alt="Edit"
                        width={16}
                        height={16}
                        className="w-4"
                      />
                    </div>
                  </Tooltip>
                </>
              ) : (
                <>
                  <Tooltip text={isCopied ? 'Copied!' : 'Copy'}>
                    <div
                      onClick={copyMessage}
                      className="cursor-pointer text-white w-6 h-6 flex items-center justify-center"
                    >
                      {isCopied ? (
                        <div className="hover:bg-white/10 p-1 rounded-md">
                          <Check className="w-4 h-4 text-green-500" />
                        </div>
                      ) : (
                        <div className="hover:bg-white/10 p-1 rounded-md">
                          <Copy className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                  </Tooltip>
                  <Tooltip text={isPlayingAudio ? 'Stop speech' : 'Read aloud'}>
                    <div
                      onClick={isPlayingAudio ? handleStopSpeech : handleSpeak}
                      className={`cursor-pointer w-6 h-6 flex items-center justify-center rounded-md transition ${
                        isPlayingAudio
                          ? 'bg-blue-500/30 hover:bg-blue-500/40'
                          : 'hover:bg-white/10'
                      }`}
                    >
                      {isPlayingAudio ? (
                        <RotateCcw className="w-4 h-4 text-blue-400 animate-spin" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </div>
                  </Tooltip>
                  <Tooltip text="Regenerate response">
                    <div
                      onClick={handleRegenerate}
                      className="hover:bg-white/10 p-1 rounded-md w-6 h-6 flex items-center justify-center cursor-pointer"
                    >
                      <Image
                        src={assets.regenerate_icon as string}
                        alt="Regenerate"
                        width={16}
                        height={16}
                        className="w-4"
                      />
                    </div>
                  </Tooltip>
                  <Tooltip text="Like response">
                    <div className="hover:bg-white/10 p-1 rounded-md w-6 h-6 flex items-center justify-center cursor-pointer">
                      <Image
                        src={assets.like_icon as string}
                        alt="Like"
                        width={16}
                        height={16}
                        className="w-4"
                      />
                    </div>
                  </Tooltip>
                  <Tooltip text="Dislike response">
                    <div className="hover:bg-white/10 p-1 rounded-md w-6 h-6 flex items-center justify-center cursor-pointer">
                      <Image
                        src={assets.dislike_icon as string}
                        alt="Dislike"
                        width={16}
                        height={16}
                        className="w-4"
                      />
                    </div>
                  </Tooltip>
                </>
              )}
            </div>
          </div>
          {role === 'user' ? (
            <div className="flex items-end gap-2">
              <span className="relative min-w-0 rounded-2xl rounded-tr-md border border-white/[0.06] bg-[#202124] px-5 py-3 text-sm leading-6 break-words whitespace-pre-wrap text-white/90 md:text-base">
                {content}
                <span
                  aria-hidden="true"
                  className="absolute -right-2 bottom-1 h-6 w-6 bg-[#202124] [clip-path:polygon(0_0,100%_100%,0_100%)]"
                />
              </span>
              {user && (
                <Image
                  src={user.photoURL || (assets.profile_icon as string)}
                  alt={`${user.displayName || 'User'} profile`}
                  width={36}
                  height={36}
                  unoptimized={Boolean(user.photoURL)}
                  className="h-9 w-9 shrink-0 rounded-full border border-white/15 object-cover"
                />
              )}
            </div>
          ) : (
            <>
              <Image
                src={isWriting ? assets.thinking : (assets.logo_icon as string)}
                alt="PXI logo"
                width={36}
                height={36}
                className={`h-9 w-9 p-1 border border-white/15 rounded-full shrink-0 ${
                  isWriting ? 'object-cover' : ''
                }`}
              />
              <div className="space-y-4 w-full overflow-hidden">
                <div className="prose prose-invert max-w-none">
                  <Markdown
                    components={{
                      code: ({ className, children, ...props }) => (
                        <code className={className} {...props}>
                          {children}
                        </code>
                      ),
                      pre: ({ children }) => {
                        const codeElement = React.Children.toArray(
                          children,
                        ).find(
                          (
                            child,
                          ): child is React.ReactElement<{
                            className?: string;
                            children?: React.ReactNode;
                          }> =>
                            React.isValidElement(child) &&
                            child.type === 'code',
                        );

                        if (!codeElement) {
                          return <pre>{children}</pre>;
                        }

                        const className = codeElement.props.className || '';
                        const match = /language-(\w+)/.exec(className || '');
                        const language = match ? match[1] : 'text';
                        const code = String(codeElement.props.children).replace(
                          /\n$/,
                          '',
                        );
                        return <CodeBlock code={code} language={language} />;
                      },
                    }}
                  >
                    {showGeneratedFiles
                      ? isWriting
                        ? `${projectMessageBody || ''} ▌`
                        : projectMessageBody
                      : isWriting
                        ? `${content || ''} ▌`
                        : content || ''}
                  </Markdown>
                </div>
                {showGeneratedFiles && projectFiles.length > 0 && (
                  <div
                    className="space-y-3"
                    aria-label="Generated project files"
                  >
                    {projectFiles.map((file) => (
                      <div
                        key={file.path}
                        className="flex items-center gap-4 overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-r from-amber-950/35 to-[#171717] p-3 sm:p-4"
                      >
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-amber-300/20 bg-amber-950/50 text-amber-400">
                          {['md', 'mdx', 'txt'].includes(
                            file.path.split('.').at(-1)?.toLowerCase() || '',
                          ) ? (
                            <FileText size={24} />
                          ) : (
                            <FileCode2 size={24} />
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedCodeFile(file)}
                          className="min-w-0 flex-1 text-left"
                          aria-label={`Open ${file.path}`}
                        >
                          <span className="block truncate text-base font-medium text-white">
                            {getFileLabel(file.path)}
                          </span>
                          <span className="mt-1 block truncate text-sm text-white/45">
                            {getFileTypeLabel(file)}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadProjectFile(file)}
                          className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm text-white/85 transition hover:bg-white/15"
                          aria-label={`Download ${file.path}`}
                        >
                          <Download size={16} />
                          <span className="hidden sm:inline">Download</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
        {role === 'assistant' && isWriting && (
          <div ref={latestResponseEndRef} aria-hidden="true" />
        )}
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
                  decodeURIComponent(new URL(previewImage).pathname.split('/').pop() || '') ||
                  'Attached image'
                );
              } catch {
                return 'Attached image';
              }
            })()}
          </p>
        </div>
      )}
    </div>
  );
};
export default Message;
