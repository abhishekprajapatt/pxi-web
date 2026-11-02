'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useFirebaseAuth } from '@/context/AuthContext';
import { getAuthHeaders } from '@/lib/clientAuth';

export interface PluginRecord {
  _id?: string;
  id?: string;
  name: string;
  description: string;
  category: string;
  version: string;
  status?: 'installed' | 'disabled' | 'pending';
  config?: Record<string, any>;
  sourceUrl?: string;
  mcpEndpoint?: string;
  mcpBearerToken?: string;
  author?: string;
  userId?: string;
}

interface PluginContextValue {
  plugins: PluginRecord[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createPlugin: (input: Partial<PluginRecord>) => Promise<PluginRecord | null>;
  updatePlugin: (
    id: string,
    input: Partial<PluginRecord>,
  ) => Promise<PluginRecord | null>;
  deletePlugin: (id: string) => Promise<boolean>;
}

const PluginContext = createContext<PluginContextValue | undefined>(undefined);

export function PluginProvider({ children }: { children: ReactNode }) {
  const { getIdToken, isAuthenticated, loading: authLoading } = useFirebaseAuth();
  const [plugins, setPlugins] = useState<PluginRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setPlugins([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/plugins', {
        cache: 'no-store',
        headers: await getAuthHeaders(getIdToken),
      });
      if (!response.ok) {
        throw new Error('Unable to load plugins');
      }
      const result = (await response.json()) as { plugins?: PluginRecord[] };
      setPlugins(result.plugins ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load plugins');
      setPlugins([]);
    } finally {
      setLoading(false);
    }
  }, [authLoading, getIdToken, isAuthenticated]);

  const createPlugin = useCallback(async (input: Partial<PluginRecord>) => {
    const payload = {
      name: input.name ?? 'New plugin',
      description: input.description ?? '',
      category: input.category ?? 'General',
      version: input.version ?? '1.0.0',
      status: input.status ?? 'installed',
      config: input.config ?? {},
      sourceUrl: input.sourceUrl ?? '',
      ...(input.mcpEndpoint ? { mcpEndpoint: input.mcpEndpoint } : {}),
      ...(input.mcpBearerToken
        ? { mcpBearerToken: input.mcpBearerToken }
        : {}),
      author: input.author ?? 'PXI',
    };

    const response = await fetch('/api/plugins', {
      method: 'POST',
      headers: await getAuthHeaders(getIdToken, true),
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const error = (await response.json().catch(() => ({}))) as {
        message?: string;
      };
      throw new Error(error.message || 'Unable to create plugin');
    }

    const result = (await response.json()) as { plugin?: PluginRecord };
    const safePayload = { ...payload };
    delete safePayload.mcpBearerToken;
    const nextPlugin = result.plugin ?? safePayload;
    setPlugins((current) => [nextPlugin, ...current]);
    return nextPlugin;
  }, [getIdToken]);

  const updatePlugin = useCallback(
    async (id: string, input: Partial<PluginRecord>) => {
      const response = await fetch(`/api/plugins/${id}`, {
        method: 'PATCH',
        headers: await getAuthHeaders(getIdToken, true),
        body: JSON.stringify(input),
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || 'Unable to update plugin');
      }

      const result = (await response.json()) as { plugin?: PluginRecord };
      const plugin = result.plugin ?? { ...(input as PluginRecord), _id: id };
      setPlugins((current) =>
        current.map((item) =>
          item._id === id || item.id === id ? plugin : item,
        ),
      );
      return plugin;
    },
    [getIdToken],
  );

  const deletePlugin = useCallback(async (id: string) => {
    const response = await fetch(`/api/plugins/${id}`, {
      method: 'DELETE',
      headers: await getAuthHeaders(getIdToken),
    });
    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || 'Unable to delete plugin');
    }

    setPlugins((current) =>
      current.filter((item) => item._id !== id && item.id !== id),
    );
    return true;
  }, [getIdToken]);

  useEffect(() => {
    if (authLoading) return;
    void refresh();
  }, [authLoading, isAuthenticated, refresh]);

  const value = useMemo<PluginContextValue>(
    () => ({
      plugins,
      loading,
      error,
      refresh,
      createPlugin,
      updatePlugin,
      deletePlugin,
    }),
    [
      plugins,
      loading,
      error,
      refresh,
      createPlugin,
      updatePlugin,
      deletePlugin,
    ],
  );

  return (
    <PluginContext.Provider value={value}>{children}</PluginContext.Provider>
  );
}

export function usePluginContext() {
  const context = useContext(PluginContext);
  if (!context) {
    throw new Error('usePluginContext must be used within PluginProvider');
  }
  return context;
}
