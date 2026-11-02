'use client';
import Image from 'next/image';
import Link from 'next/link';
import { assets } from '@/public/assets/assets';
import Message from '@/components/chats/Message';
import { ChevronDown } from 'lucide-react';
import { useParams, useRouter } from 'next/navigation';
import PromptBox from '@/components/shared/PromptBox';
import { useAppContext } from '@/context/AppContext';
import { BsLayoutSidebarInset } from 'react-icons/bs';
import { useFirebaseAuth } from '@/context/AuthContext';
import Footer from '@/components/shared/Footer';
import axios from 'axios';
import { useEffect, useRef, useState, MouseEvent, FormEvent } from 'react';

interface MessageType {
  _id?: string;
  role: string;
  content: string;
  images?: string[];
  files?: Array<{
    name: string;
    content: string;
    previewUrl?: string;
    mimeType?: string;
  }>;
  plugins?: Array<{ id: string; name: string }>;
  isVoiceMessage?: boolean;
}

interface SelectedChat {
  _id: string;
  name: string;
  messages: MessageType[];
}

interface AppContextType {
  expand: boolean;
  setExpand: (expand: boolean | ((current: boolean) => boolean)) => void;
  selectedChat: SelectedChat | null;
  chats: SelectedChat[];
  setSelectedChat: (chat: SelectedChat | null) => void;
  sendPrompt: (
    e: FormEvent<HTMLFormElement> | MouseEvent | undefined,
    prompt: string,
  ) => void;
  user: any;
  isLoading: boolean;
  setIsLoading: (loading: boolean) => void;
  isWriting: boolean;
  setIsWriting: (writing: boolean) => void;
  isClient: boolean;
}

const ChatPage: React.FC = () => {
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const params = useParams();
  const router = useRouter();
  const chatId = params.id as string;
  const {
    isAuthenticated,
    loading: authLoading,
    getIdToken,
  } = useFirebaseAuth();

  const {
    selectedChat,
    chats,
    setSelectedChat,
    sendPrompt,
    user,
    isLoading,
    setIsLoading,
    isWriting,
    setIsWriting,
    isClient,
    expand,
    setExpand,
  } = useAppContext() as AppContextType;
  const activeChat = selectedChat?._id === chatId ? selectedChat : null;
  const chatWasInListRef = useRef(false);

  useEffect(() => {
    const chatExists = chats.some((chat) => chat._id === chatId);
    if (chatExists) {
      chatWasInListRef.current = true;
    } else if (chatWasInListRef.current) {
      router.replace('/');
    }
  }, [chatId, chats, router]);

  useEffect(() => {
    if (!isClient || authLoading || !isAuthenticated || !chatId) return;
    if (
      chatWasInListRef.current &&
      !chats.some((chat) => chat._id === chatId)
    ) {
      return;
    }
    if (activeChat?.messages?.length) {
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const token = await getIdToken();
        if (!token) return;
        const response = await axios.get('/api/chat/get', {
          params: { id: chatId },
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!cancelled && response.data.success && response.data.data) {
          const chat = response.data.data as SelectedChat;
          setSelectedChat(chat);
        }
      } catch (error) {
        if (!cancelled) console.error('Failed to load chat:', error);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    authLoading,
    activeChat,
    chats,
    chatId,
    getIdToken,
    isAuthenticated,
    isClient,
    selectedChat,
    setSelectedChat,
  ]);

  useEffect(() => {
    if (authLoading) return;
    if (
      isAuthenticated &&
      (chatId?.startsWith('temp_') || chatId?.startsWith('local_'))
    ) {
      router.replace('/');
    }
  }, [authLoading, chatId, isAuthenticated, router]);

  useEffect(() => {
    if (chatId?.startsWith('temp_') && user) return;
    if (!chatId || !chats || chats.length === 0) return;
    if (selectedChat && selectedChat._id === chatId) return;
    const chat = chats.find((c) => c._id === chatId);
    if (chat) {
      setSelectedChat(chat);
    }
  }, [chatId, chats, selectedChat, setSelectedChat]);

  return (
    <div className="flex min-h-screen w-full min-w-0 flex-col">
      {isClient && !authLoading && !isAuthenticated && (
        <Link
          href="/login"
          className="absolute top-6 right-6 z-10 px-4 py-2 bg-primary rounded-full cursor-pointer bg-transparent border border-gray-500 hover:border-white hover:text-white transition-all"
        >
          Get Started
        </Link>
      )}
      <div
        className={`relative flex min-w-0 flex-col items-center justify-center bg-[#09090b] [#292a2d] px-6 pb-12 text-white sm:pb-8 ${
          isAuthenticated ? 'min-h-0 flex-1' : 'min-h-screen'
        }`}
      >
        {isAuthenticated && (
          <div className="md:hidden absolute px-4 top-6 flex items-center justify-between w-full">
            <button
              type="button"
              onClick={() => setExpand((prev) => !prev)}
              aria-label="Toggle sidebar"
              className="cursor-pointer text-white/80"
            >
              <BsLayoutSidebarInset
                size={24}
                aria-hidden="true"
                className="h-4 w-4 text-gray-300/60"
              />
            </button>
            <Image
              className="opacity-70"
              src={assets.chat_icon as string}
              alt="Chat"
              width={24}
              height={24}
            />
          </div>
        )}
        <>
          {!activeChat ||
          !activeChat.messages ||
          activeChat.messages.length === 0 ? (
            <>
              <div className="flex items-center gap-3">
                <Image
                  src={assets.logo_icon as string}
                  alt="PXI logo"
                  width={40}
                  height={40}
                  className="h-14 w-14 rounded-full"
                />
                <p className="text-3xl md:text-5xl font-serif font-bold font-sans text-shadow-white">
                  {isAuthenticated ? 'Let’s continue' : 'Welcome to chat'}
                </p>
              </div>
              <p className="text-xs md:text-sm text-center my-2 md:my-4 mask-b-from-neutral-50">
                {isAuthenticated
                  ? `Ask a follow-up, explore a related idea, or start a new topic${activeChat?.name ? ` in ${activeChat.name}` : ''}.`
                  : 'Ask a question or explore an idea to start chatting.'}
              </p>
            </>
          ) : (
            <>
              <div className="relative flex min-h-0 flex-1 flex-col items-center justify-start w-full max-h-screen overflow-y-auto pt-16">
                {isAuthenticated && (
                  <div
                    className={`fixed top-4 ${
                      expand ? 'hidden md:left-72' : 'left-20'
                    } z-20`}
                  >
                    <button
                      type="button"
                      onClick={() => setChatMenuOpen((value) => !value)}
                      className="flex items-center gap-2 rounded-lg border border-transparent px-2 py-1 text-sm font-semibold hover:border-gray-500/50 hover:bg-[#292a2d]"
                    >
                      {activeChat.name}
                      <ChevronDown
                        size={16}
                        className={chatMenuOpen ? 'rotate-180' : ''}
                      />
                    </button>
                    {chatMenuOpen && (
                      <div className="mt-2 max-h-80 w-64 overflow-y-auto rounded-xl border border-white/10 bg-[#151515] p-1 shadow-2xl">
                        {chats.map((chat) => (
                          <button
                            key={chat._id}
                            type="button"
                            onClick={() => {
                              setSelectedChat(chat);
                              setChatMenuOpen(false);
                              router.push(`/chat/${chat._id}`);
                            }}
                            className={`block w-full truncate rounded-lg px-3 py-2 text-left text-sm hover:bg-white/10 ${chat._id === chatId ? 'bg-white/10 text-white' : 'text-white/70'}`}
                          >
                            {chat.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {activeChat.messages.map((message, index) => (
                  <Message
                    key={message._id || index}
                    role={message.role}
                    content={message.content}
                    images={message.images}
                    files={message.files}
                    plugins={message.plugins}
                    index={index}
                    messageId={message._id || ''}
                    expand={expand}
                    setExpand={setExpand}
                    isWriting={
                      isWriting &&
                      index === activeChat.messages.length - 1 &&
                      message.role === 'assistant'
                    }
                    isVoiceMessage={message.isVoiceMessage}
                    showGeneratedFiles
                  />
                ))}
                {isLoading &&
                  activeChat.messages.at(-1)?.role !== 'assistant' && (
                    <div className="flex gap-2 max-w-3xl w-full py-3">
                      <Image
                        className="h-10 w-10 p-1 border border-white/15 rounded-full shrink-0"
                        src={assets.logo_icon as string}
                        alt="PXI logo"
                        width={40}
                        height={40}
                      />
                      <div className="loader flex justify-center items-center gap-1">
                        <div className="w-1.5 h-1.5 rounded-full bg-white animate-bounce delay-0"></div>
                        <div className="w-1.5 h-1.5 rounded-full bg-white animate-bounce delay-100"></div>
                        <div className="w-1.5 h-1.5 rounded-full bg-white animate-bounce delay-200"></div>
                      </div>
                    </div>
                  )}
              </div>
            </>
          )}
        </>

        <PromptBox chatId={chatId} />
        <p className="text-xs absolute bottom-5 sm:bottom-1 text-gray-500">
          PXI can make mistakes. Verify important information.
        </p>
      </div>
      {!authLoading && !isAuthenticated && <Footer />}
    </div>
  );
};

export default ChatPage;
