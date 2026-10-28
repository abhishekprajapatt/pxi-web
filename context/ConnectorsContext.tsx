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
import { getAuthHeaders } from '@/lib/authHeaders';

export interface ConnectorRecord {
  _id?: string;
  id?: string;
  name: string;
  description: string;
  type: string;
  status?: 'connected' | 'disconnected' | 'pending';
  config?: Record<string, any>;
  icon?: string;
  userId?: string;
}

interface ConnectorsContextValue {
  connectors: ConnectorRecord[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createConnector: (
    input: Partial<ConnectorRecord>,
  ) => Promise<ConnectorRecord | null>;
  updateConnector: (
    id: string,
    input: Partial<ConnectorRecord>,
  ) => Promise<ConnectorRecord | null>;
  deleteConnector: (id: string) => Promise<boolean>;
}

const ConnectorsContext = createContext<ConnectorsContextValue | undefined>(
  undefined,
);

export function ConnectorsProvider({ children }: { children: ReactNode }) {
  const { getIdToken, isAuthenticated, loading: authLoading } = useFirebaseAuth();
  const [connectors, setConnectors] = useState<ConnectorRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setConnectors([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/connectors', {
        cache: 'no-store',
        headers: await getAuthHeaders(getIdToken),
      });
      if (!response.ok) {
        throw new Error('Unable to load connectors');
      }
      const result = (await response.json()) as {
        connectors?: ConnectorRecord[];
        items?: Array<{
          id: string;
          name: string;
          description: string;
          category: string;
          remoteUrl?: string;
          iconUrl?: string;
          status: string;
        }>;
      };
      setConnectors(
        result.connectors ??
          (result.items ?? []).map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description,
            type: item.category,
            status: item.status === 'connected' ? 'connected' : 'disconnected',
            config: { websiteUrl: item.remoteUrl },
            icon: item.iconUrl,
          })),
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load connectors',
      );
      setConnectors([]);
    } finally {
      setLoading(false);
    }
  }, [authLoading, getIdToken, isAuthenticated]);

  const createConnector = useCallback(
    async (input: Partial<ConnectorRecord>) => {
      const payload = {
        name: input.name ?? 'New connector',
        description: input.description ?? '',
        type: input.type ?? 'generic',
        status: input.status ?? 'pending',
        config: input.config ?? {},
        icon: input.icon ?? '',
      };

      const response = await fetch('/api/connectors', {
        method: 'POST',
        headers: await getAuthHeaders(getIdToken, true),
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || 'Unable to create connector');
      }

      const result = (await response.json()) as {
        connector?: ConnectorRecord;
        item?: {
          id: string;
          name: string;
          description: string;
          category: string;
          status: string;
          remoteUrl?: string;
          iconUrl?: string;
        };
      };
      const nextConnector: ConnectorRecord = result.connector ??
        (result.item
          ? {
              id: result.item.id,
              name: result.item.name,
              description: result.item.description,
              type: result.item.category,
              status:
                result.item.status === 'connected'
                  ? 'connected'
                  : 'disconnected',
              config: { websiteUrl: result.item.remoteUrl },
              icon: result.item.iconUrl,
            }
          : payload);
      setConnectors((current) => [nextConnector, ...current]);
      return nextConnector;
    },
    [getIdToken],
  );

  const updateConnector = useCallback(
    async (id: string, input: Partial<ConnectorRecord>) => {
      const response = await fetch(`/api/customize/connectors?id=${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: await getAuthHeaders(getIdToken, true),
        body: JSON.stringify({
          ...input,
          category: input.type,
          remoteUrl: input.config?.websiteUrl,
          iconUrl: input.icon,
        }),
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || 'Unable to update connector');
      }

      const result = (await response.json()) as {
        item?: {
          id: string;
          name: string;
          description: string;
          category: string;
          status: string;
          remoteUrl?: string;
          iconUrl?: string;
        };
      };
      const connector: ConnectorRecord = result.item
        ? {
            id: result.item.id,
            name: result.item.name,
            description: result.item.description,
            type: result.item.category,
            status:
              result.item.status === 'connected' ? 'connected' : 'disconnected',
            config: { websiteUrl: result.item.remoteUrl },
            icon: result.item.iconUrl,
          }
        : { ...(input as ConnectorRecord), _id: id };
      setConnectors((current) =>
        current.map((item) =>
          item._id === id || item.id === id ? connector : item,
        ),
      );
      return connector;
    },
    [getIdToken],
  );

  const deleteConnector = useCallback(async (id: string) => {
    const response = await fetch(
      `/api/customize/connectors?id=${encodeURIComponent(id)}`,
      {
      method: 'DELETE',
      headers: await getAuthHeaders(getIdToken),
      },
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || 'Unable to delete connector');
    }

    setConnectors((current) =>
      current.filter((item) => item._id !== id && item.id !== id),
    );
    return true;
  }, [getIdToken]);

  useEffect(() => {
    if (authLoading) return;
    void refresh();
  }, [authLoading, isAuthenticated, refresh]);

  const value = useMemo<ConnectorsContextValue>(
    () => ({
      connectors,
      loading,
      error,
      refresh,
      createConnector,
      updateConnector,
      deleteConnector,
    }),
    [
      connectors,
      loading,
      error,
      refresh,
      createConnector,
      updateConnector,
      deleteConnector,
    ],
  );

  return (
    <ConnectorsContext.Provider value={value}>
      {children}
    </ConnectorsContext.Provider>
  );
}

export function useConnectorsContext() {
  const context = useContext(ConnectorsContext);
  if (!context) {
    throw new Error(
      'useConnectorsContext must be used within ConnectorsProvider',
    );
  }
  return context;
}
