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

export interface SkillRecord {
  _id?: string;
  id?: string;
  name: string;
  description: string;
  category: string;
  version: string;
  status?: 'enabled' | 'disabled' | 'draft';
  prompt?: string;
  config?: Record<string, any>;
  author?: string;
  userId?: string;
}

interface SkillsContextValue {
  skills: SkillRecord[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createSkill: (input: Partial<SkillRecord>) => Promise<SkillRecord | null>;
  updateSkill: (
    id: string,
    input: Partial<SkillRecord>,
  ) => Promise<SkillRecord | null>;
  deleteSkill: (id: string) => Promise<boolean>;
}

const SkillsContext = createContext<SkillsContextValue | undefined>(undefined);

export function SkillsProvider({ children }: { children: ReactNode }) {
  const { getIdToken, isAuthenticated, loading: authLoading } = useFirebaseAuth();
  const [skills, setSkills] = useState<SkillRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setSkills([]);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/customize/skills', {
        cache: 'no-store',
        headers: await getAuthHeaders(getIdToken),
      });
      if (!response.ok) {
        throw new Error('Unable to load skills');
      }
      const result = (await response.json()) as {
        items?: Array<{
          id: string;
          name: string;
          description: string;
          category: string;
          author: string;
          content?: string;
          status?: string;
        }>;
      };
      setSkills(
        (result.items ?? []).map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description,
          category: item.category,
          author: item.author,
          version: '1.0.0',
          prompt: item.content,
          status: item.status === 'installed' ? 'enabled' : 'draft',
        })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load skills');
      setSkills([]);
    } finally {
      setLoading(false);
    }
  }, [authLoading, getIdToken, isAuthenticated]);

  const createSkill = useCallback(async (input: Partial<SkillRecord>) => {
    const payload = {
      name: input.name ?? 'New skill',
      description: input.description ?? '',
      category: input.category ?? 'General',
      version: input.version ?? '1.0.0',
      status: input.status ?? 'draft',
      prompt: input.prompt ?? '',
      config: input.config ?? {},
      author: input.author ?? 'PXI',
    };

    const response = await fetch('/api/customize/skills', {
      method: 'POST',
      headers: await getAuthHeaders(getIdToken, true),
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || 'Unable to create skill');
    }

    const result = (await response.json()) as {
      item?: {
        id: string;
        name: string;
        description: string;
        category: string;
        author: string;
        content?: string;
      };
    };
    const nextSkill: SkillRecord = result.item
      ? {
          id: result.item.id,
          name: result.item.name,
          description: result.item.description,
          category: result.item.category,
          author: result.item.author,
          version: payload.version,
          prompt: result.item.content,
          status: 'enabled',
        }
      : payload;
    setSkills((current) => [nextSkill, ...current]);
    return nextSkill;
  }, [getIdToken]);

  const updateSkill = useCallback(
    async (id: string, input: Partial<SkillRecord>) => {
      const response = await fetch(`/api/customize/skills/${id}`, {
        method: 'PATCH',
        headers: await getAuthHeaders(getIdToken, true),
        body: JSON.stringify({
          ...input,
          content: input.prompt,
          status: input.status === 'enabled' ? 'installed' : input.status,
        }),
      });

      if (!response.ok) {
        const message = await response.text();
        throw new Error(message || 'Unable to update skill');
      }

      const result = (await response.json()) as {
        item?: {
          id: string;
          name: string;
          description: string;
          category: string;
          author: string;
          content?: string;
        };
      };
      const skill: SkillRecord = result.item
        ? {
            id: result.item.id,
            name: result.item.name,
            description: result.item.description,
            category: result.item.category,
            author: result.item.author,
            version: input.version ?? '1.0.0',
            prompt: result.item.content,
            status: 'enabled',
          }
        : { ...(input as SkillRecord), _id: id };
      setSkills((current) =>
        current.map((item) =>
          item._id === id || item.id === id ? skill : item,
        ),
      );
      return skill;
    },
    [getIdToken],
  );

  const deleteSkill = useCallback(async (id: string) => {
    const response = await fetch(
      `/api/customize/skills?id=${encodeURIComponent(id)}`,
      {
        method: 'DELETE',
        headers: await getAuthHeaders(getIdToken),
      },
    );
    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || 'Unable to delete skill');
    }

    setSkills((current) =>
      current.filter((item) => item._id !== id && item.id !== id),
    );
    return true;
  }, [getIdToken]);

  useEffect(() => {
    if (authLoading) return;
    void refresh();
  }, [authLoading, isAuthenticated, refresh]);

  const value = useMemo<SkillsContextValue>(
    () => ({
      skills,
      loading,
      error,
      refresh,
      createSkill,
      updateSkill,
      deleteSkill,
    }),
    [skills, loading, error, refresh, createSkill, updateSkill, deleteSkill],
  );

  return (
    <SkillsContext.Provider value={value}>{children}</SkillsContext.Provider>
  );
}

export function useSkillsContext() {
  const context = useContext(SkillsContext);
  if (!context) {
    throw new Error('useSkillsContext must be used within SkillsProvider');
  }
  return context;
}
