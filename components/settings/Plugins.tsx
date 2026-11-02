'use client';

import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { usePluginContext } from '@/context/PluginContext';
import toast from 'react-hot-toast';

interface MarketplacePlugin {
  id: string;
  name: string;
  description: string;
  remoteUrl?: string;
  author?: string;
  category?: string;
}

export default function PluginsPanel() {
  const { plugins, loading, error, createPlugin, deletePlugin } =
    usePluginContext();
  const [isAdding, setIsAdding] = useState(false);
  const [name, setName] = useState('');
  const [endpoint, setEndpoint] = useState('');
  const [bearerToken, setBearerToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [marketplaceQuery, setMarketplaceQuery] = useState('');
  const [marketplaceItems, setMarketplaceItems] = useState<MarketplacePlugin[]>([]);
  const [marketplaceLoading, setMarketplaceLoading] = useState(false);
  const [marketplaceError, setMarketplaceError] = useState<string | null>(null);
  const [marketplaceToken, setMarketplaceToken] = useState('');
  const [connectingItemId, setConnectingItemId] = useState<string | null>(null);
  const [marketplaceCursor, setMarketplaceCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      setMarketplaceLoading(true);
      setMarketplaceError(null);
      setMarketplaceCursor(null);
      try {
        const response = await fetch(
          `/api/customize/plugins?catalog=live&search=${encodeURIComponent(marketplaceQuery)}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error('Marketplace is temporarily unavailable');
        const result = (await response.json()) as {
          items?: MarketplacePlugin[];
          nextCursor?: string | null;
        };
        setMarketplaceItems(result.items ?? []);
        setMarketplaceCursor(result.nextCursor ?? null);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setMarketplaceError(
          error instanceof Error ? error.message : 'Could not load marketplace',
        );
        setMarketplaceItems([]);
      } finally {
        if (!controller.signal.aborted) setMarketplaceLoading(false);
      }
    }, 300);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [marketplaceQuery]);

  const loadMoreMarketplace = async () => {
    if (!marketplaceCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const response = await fetch(
        `/api/customize/plugins?catalog=live&search=${encodeURIComponent(marketplaceQuery)}&cursor=${encodeURIComponent(marketplaceCursor)}`,
      );
      if (!response.ok) throw new Error('Could not load more marketplace plugins');
      const result = (await response.json()) as {
        items?: MarketplacePlugin[];
        nextCursor?: string | null;
      };
      setMarketplaceItems((current) => {
        const byId = new Map(current.map((item) => [item.id, item]));
        (result.items ?? []).forEach((item) => byId.set(item.id, item));
        return [...byId.values()];
      });
      setMarketplaceCursor(result.nextCursor ?? null);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Could not load more plugins',
      );
    } finally {
      setLoadingMore(false);
    }
  };

  const connectMarketplacePlugin = async (item: MarketplacePlugin) => {
    if (!item.remoteUrl) return;
    setConnectingItemId(item.id);
    try {
      const plugin = await createPlugin({
        name: item.name,
        description: item.description,
        category: item.category || 'MCP',
        status: 'installed',
        sourceUrl: item.remoteUrl,
        mcpEndpoint: item.remoteUrl,
        mcpBearerToken: marketplaceToken,
        config: { mcpEndpoint: item.remoteUrl },
      });
      if (!plugin) throw new Error('Unable to connect this MCP plugin');
      const tools = plugin.config?.mcpTools;
      toast.success(
        Array.isArray(tools) && tools.length
          ? `${plugin.name} connected with ${tools.length} tools`
          : `${plugin.name} connected`,
      );
      setMarketplaceToken('');
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Unable to connect plugin',
      );
    } finally {
      setConnectingItemId(null);
    }
  };

  const connectedEndpoints = useMemo(
    () =>
      new Set(
        plugins
          .map((plugin) => plugin.config?.mcpEndpoint)
          .filter((endpoint): endpoint is string => typeof endpoint === 'string'),
      ),
    [plugins],
  );
  const availableMarketplaceItems = marketplaceItems.filter(
    (item) => !connectedEndpoints.has(item.remoteUrl || ''),
  );

  const addPlugin = async () => {
    if (!name.trim() || !endpoint.trim()) return;
    setSaving(true);
    try {
      const plugin = await createPlugin({
        name: name.trim(),
        description: 'MCP-powered plugin',
        category: 'MCP',
        status: 'installed',
        mcpEndpoint: endpoint.trim(),
        mcpBearerToken: bearerToken,
        config: { mcpEndpoint: endpoint.trim() },
      });
      if (!plugin) throw new Error('Unable to add plugin');
      const tools = plugin.config?.mcpTools;
      toast.success(
        Array.isArray(tools) && tools.length
          ? `${plugin.name} connected with ${tools.length} tools`
          : `${plugin.name} connected`,
      );
      setName('');
      setEndpoint('');
      setBearerToken('');
      setIsAdding(false);
    } catch (addError) {
      toast.error(
        addError instanceof Error ? addError.message : 'Unable to add plugin',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-8 text-white sm:px-6">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Plugins</h1>
          <p className="mt-2 text-sm text-white/55">
            Connect MCP servers and make their tools available in PXI chats.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIsAdding((current) => !current)}
          className="shrink-0 rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-950 hover:bg-white/90"
        >
          {isAdding ? 'Cancel' : 'Add plugin'}
        </button>
      </header>

      {isAdding && (
        <div className="mb-6 space-y-4 rounded-xl border border-white/10 bg-white/[.03] p-5">
          <h2 className="font-medium">Connect an MCP plugin</h2>
          <label className="block">
            <span className="mb-2 block text-sm text-white/65">Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 outline-none focus:border-white/30"
              placeholder="Workspace tools"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm text-white/65">
              MCP endpoint URL
            </span>
            <input
              type="url"
              value={endpoint}
              onChange={(event) => setEndpoint(event.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 outline-none focus:border-white/30"
              placeholder="https://example.com/mcp"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-sm text-white/65">
              Bearer token (optional)
            </span>
            <input
              type="password"
              autoComplete="new-password"
              value={bearerToken}
              onChange={(event) => setBearerToken(event.target.value)}
              className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 outline-none focus:border-white/30"
              placeholder="Access token"
            />
          </label>
          <p className="text-xs leading-5 text-white/45">
            PXI verifies the endpoint and discovers tools before saving.
            Credentials are encrypted on the server.
          </p>
          <button
            type="button"
            disabled={!name.trim() || !endpoint.trim() || saving}
            onClick={addPlugin}
            className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? 'Connecting…' : 'Connect plugin'}
          </button>
        </div>
      )}

      <section className="mb-6 border-t border-white/10 pt-6">
        <div className="mb-4">
          <h2 className="text-xl font-semibold">Plugin marketplace</h2>
          <p className="mt-1 text-sm text-white/55">
            Browse MCP servers from the registry and connect one directly
            without entering its URL manually.
          </p>
        </div>
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-white/10 bg-white/[.03] px-3 py-2.5">
          <Search size={16} className="text-white/50" />
          <input
            value={marketplaceQuery}
            onChange={(event) => setMarketplaceQuery(event.target.value)}
            placeholder="Search plugin marketplace"
            className="w-full bg-transparent text-sm outline-none placeholder:text-white/40"
          />
        </div>
        <label className="mb-4 block max-w-xl">
          <span className="mb-2 block text-xs text-white/50">
            Bearer token (only if the server requires one)
          </span>
          <input
            type="password"
            autoComplete="new-password"
            value={marketplaceToken}
            onChange={(event) => setMarketplaceToken(event.target.value)}
            placeholder="Optional access token"
            className="w-full rounded-lg border border-white/10 bg-white/[.03] px-3 py-2 text-sm outline-none focus:border-white/25"
          />
        </label>
        {marketplaceError && (
          <p role="alert" className="py-4 text-sm text-red-300">
            {marketplaceError}
          </p>
        )}
        {marketplaceLoading ? (
          <p className="py-8 text-center text-sm text-white/50">
            Searching plugin marketplace…
          </p>
        ) : availableMarketplaceItems.length ? (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              {availableMarketplaceItems.map((item) => (
                <article
                  key={item.id}
                  className="flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-white/[.02] p-4"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/[.06] text-sm font-semibold text-white/70">
                    {item.name.trim().charAt(0).toUpperCase() || 'M'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-medium">{item.name}</h3>
                    <p className="mt-1 line-clamp-2 text-xs text-white/50">
                      {item.description}
                    </p>
                    {!item.remoteUrl && (
                      <p className="mt-1 text-xs text-amber-200/75">
                        No remote endpoint listed
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={!item.remoteUrl || connectingItemId === item.id}
                    onClick={() => void connectMarketplacePlugin(item)}
                    className="shrink-0 rounded-lg bg-white px-3 py-2 text-xs font-medium text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {connectingItemId === item.id ? 'Connecting…' : 'Connect'}
                  </button>
                </article>
              ))}
            </div>
          </>
        ) : (
          !marketplaceError && (
            <p className="py-8 text-center text-sm text-white/50">
              No matching MCP plugins with an available connection.
            </p>
          )
        )}
        {!marketplaceLoading && marketplaceCursor && (
          <button
            type="button"
            disabled={loadingMore}
            onClick={() => void loadMoreMarketplace()}
            className="mt-4 w-full rounded-lg border border-white/10 px-4 py-2 text-sm text-white/75 disabled:opacity-40"
          >
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
        )}
      </section>

      {error && (
        <p role="alert" className="mb-4 text-sm text-red-300">
          {error}
        </p>
      )}
      {loading ? (
        <p className="py-8 text-center text-sm text-white/50">
          Loading plugins…
        </p>
      ) : plugins.length ? (
        <div className="divide-y divide-white/10 rounded-xl border border-white/10">
          {plugins.map((plugin) => {
            const id = plugin._id ?? plugin.id ?? plugin.name;
            const tools = Array.isArray(plugin.config?.mcpTools)
              ? plugin.config.mcpTools
              : [];
            return (
              <article
                key={id}
                className="flex items-center justify-between gap-4 p-4"
              >
                <div className="min-w-0">
                  <h2 className="truncate font-medium">{plugin.name}</h2>
                  <p className="mt-1 truncate text-sm text-white/50">
                    {tools.length
                      ? `${tools.length} MCP tools available`
                      : plugin.description}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={removingId === id}
                  onClick={async () => {
                    setRemovingId(id);
                    try {
                      await deletePlugin(id);
                      toast.success('Plugin disconnected');
                    } catch (removeError) {
                      toast.error(
                        removeError instanceof Error
                          ? removeError.message
                          : 'Unable to disconnect plugin',
                      );
                    } finally {
                      setRemovingId(null);
                    }
                  }}
                  className="shrink-0 rounded-lg border border-white/10 px-3 py-2 text-sm text-white/80 disabled:opacity-50"
                >
                  {removingId === id ? 'Removing…' : 'Disconnect'}
                </button>
              </article>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-white/50">
          No plugins connected yet.
        </p>
      )}
    </section>
  );
}
