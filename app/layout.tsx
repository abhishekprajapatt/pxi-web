import './globals.css';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { cn } from '@/lib/utils/utils';
import { Inter, Syne, Geist } from 'next/font/google';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from '@/context/AuthContext';
import { AppContextProvider } from '@/context/AppContext';
import { AIModelsProvider } from '@/context/AIModelsContext';
import { ChatsProvider } from '@/context/ChatsContext';
import { ProjectsProvider } from '@/context/ProjectsContext';
import { SkillsProvider } from '@/context/SkillsContext';
import { ConnectorsProvider } from '@/context/ConnectorsContext';
import { PluginProvider } from '@/context/PluginContext';
import CookieConsent from '@/components/auth/Cookie';
import { Spinner } from '@/components/ui/spinner';

// Optimized font loading with display: 'swap' for faster rendering
const geist = Geist({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin'],
  display: 'swap',
});

const syne = Syne({
  variable: '--font-syne',
  subsets: ['latin'],
  display: 'swap',
  weight: ['400', '500', '600', '700', '800'],
});

export const metadata: Metadata = {
  metadataBase: new URL('https://pxi.prajapatt.tech'),
  title: {
    default: 'PXI | Prajapatt',
    template: '%s | PXI',
  },
  description: 'PXI by Prajapatt — intelligence built for what comes next.',
  applicationName: 'PXI',
  authors: [{ name: 'Prajapatt', url: 'https://prajapatt.tech' }],
  creator: 'Prajapatt',
  publisher: 'Prajapatt',
  keywords: [
    'PXI',
    'Prajapatt',
    'AI assistant',
    'AI chat',
    'image analysis',
    'file analysis',
    'AI productivity',
  ],
  openGraph: {
    type: 'website',
    siteName: 'PXI by Prajapatt',
    title: 'PXI | Prajapatt',
    description: 'PXI by Prajapatt — intelligence built for what comes next.',
    url: 'https://pxi.prajapatt.tech',
    images: ['/assets/icons/pai.png'],
  },
  twitter: {
    card: 'summary',
    title: 'PXI | Prajapatt',
    description: 'PXI by Prajapatt — intelligence built for what comes next.',
    images: ['/assets/icons/pai.png'],
  },
  icons: {
    icon: '/favicon.ico',
    apple: '/assets/icons/pai.png',
  },
  manifest: '/site.webmanifest',
};

interface RootLayoutProps {
  children: React.ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" className={cn('font-sans', geist.variable)}>
      <body className={`${inter.variable} ${syne.variable} antialiased`}>
        <AuthProvider>
          <AIModelsProvider>
            <ChatsProvider>
              <ProjectsProvider>
                <ConnectorsProvider>
                  <SkillsProvider>
                    <PluginProvider>
                      <AppContextProvider>
                        <Toaster
                          toastOptions={{
                            success: {
                              style: { background: 'black', color: 'white' },
                            },
                            error: {
                              style: { background: 'black', color: 'white' },
                            },
                          }}
                        />
                        <Suspense
                          fallback={
                            <div className="w-screen h-screen flex items-center justify-center bg-black">
                              <Spinner className="w-6 h-6" />
                            </div>
                          }
                        >
                          {children}
                        </Suspense>
                        <CookieConsent />
                      </AppContextProvider>
                    </PluginProvider>
                  </SkillsProvider>
                </ConnectorsProvider>
              </ProjectsProvider>
            </ChatsProvider>
          </AIModelsProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
