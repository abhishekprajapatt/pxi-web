'use client';

import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useConnectorsContext } from '@/context/ConnectorsContext';
import toast from 'react-hot-toast';

type ConnectorItem = {
  id: string;
  name: string;
  description: string;
  remoteUrl?: string;
  iconUrl?: string;
  source?: string;
  author?: string;
  category?: string;
  mcpTools?: Array<{ name: string }>;
};

function ConnectorLogo({ item }: { item: ConnectorItem }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]">
      <span className="text-sm font-semibold text-white/75">
        {item.name.trim().charAt(0).toUpperCase() || 'M'}
      </span>
    </div>
  );
}

export default function ConnectorsPanel() {
  const { connectors, createConnector, deleteConnector, loading } =
    useConnectorsContext();
  const [query, setQuery] = useState('');
  const [customOpen, setCustomOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [bearerToken, setBearerToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [marketplaceQuery, setMarketplaceQuery] = useState('');
  const [marketplaceItems, setMarketplaceItems] = useState<ConnectorItem[]>([]);
  const [marketplaceLoading, setMarketplaceLoading] = useState(false);
  const [marketplaceError, setMarketplaceError] = useState<string | null>(null);
  const [connectingItemId, setConnectingItemId] = useState<string | null>(null);
  const [marketplaceToken, setMarketplaceToken] = useState('');
  const [marketplaceCursor, setMarketplaceCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const visibleItems = useMemo(() => {
    const text = query.trim().toLowerCase();
    return connectors
      .filter((connector) => connector.status === 'connected')
      .map((connector) => ({
        ...connector,
        id: connector.id ?? connector._id ?? connector.name,
      }))
      .filter((item) =>
        `${item.name} ${item.description} ${item.remoteUrl || ''}`
          .toLowerCase()
          .includes(text),
      );
  }, [connectors, query]);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      setMarketplaceLoading(true);
      setMarketplaceError(null);
      setMarketplaceCursor(null);
      try {
        const response = await fetch(
          `/api/customize/connectors?catalog=live&search=${encodeURIComponent(marketplaceQuery)}`,
          { signal: controller.signal },
        );
        if (!response.ok) throw new Error('Marketplace is temporarily unavailable');
        const result = (await response.json()) as {
          items?: ConnectorItem[];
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
        `/api/customize/connectors?catalog=live&search=${encodeURIComponent(marketplaceQuery)}&cursor=${encodeURIComponent(marketplaceCursor)}`,
      );
      if (!response.ok) throw new Error('Could not load more marketplace servers');
      const result = (await response.json()) as {
        items?: ConnectorItem[];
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
        error instanceof Error ? error.message : 'Could not load more servers',
      );
    } finally {
      setLoadingMore(false);
    }
  };

  const connectMarketplaceItem = async (item: ConnectorItem) => {
    if (!item.remoteUrl) return;
    setConnectingItemId(item.id);
    try {
      const connector = await createConnector({
        name: item.name,
        description: item.description,
        type: 'MCP',
        remoteUrl: item.remoteUrl,
        bearerToken: marketplaceToken,
        icon: item.iconUrl,
      });
      if (!connector) throw new Error('Unable to connect this MCP server');
      toast.success(
        connector.mcpTools?.length
          ? `${connector.name} connected with ${connector.mcpTools.length} tools`
          : `${connector.name} connected`,
      );
      setMarketplaceToken('');
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Unable to connect MCP server',
      );
    } finally {
      setConnectingItemId(null);
    }
  };

  const connectedEndpoints = new Set(
    connectors
      .filter((connector) => connector.status === 'connected')
      .map((connector) => connector.remoteUrl)
      .filter((url): url is string => Boolean(url)),
  );
  const listedMarketplaceItems = marketplaceItems.filter(
    (item) => !connectedEndpoints.has(item.remoteUrl || ''),
  );

  const addCustomConnector = async () => {
    if (!customName.trim() || !customUrl.trim()) return;
    setSaving(true);
    try {
      const connector = await createConnector({
        name: customName.trim(),
        description: 'Connected MCP server',
        type: 'MCP',
        remoteUrl: customUrl.trim(),
        bearerToken,
      });
      if (!connector) throw new Error('Unable to connect MCP server');
      toast.success(
        connector.mcpTools?.length
          ? `Connected ${connector.name} with ${connector.mcpTools.length} tools`
          : `Connected ${connector.name}`,
      );
      setCustomName('');
      setCustomUrl('');
      setBearerToken('');
      setCustomOpen(false);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Unable to connect MCP server',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-4 md:px-6">
        <h2 className="text-[2rem] font-semibold leading-none text-white">
          Connectors
        </h2>

        <button
          type="button"
          onClick={() => setCustomOpen(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white/80 hover:bg-white/[0.08]"
        >
          <span>Add MCP server</span>
        </button>
      </div>

      <div className="p-4 md:p-6">
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-[#3d8bff] bg-[#0d1722] px-3 py-2.5">
          <Search size={16} className="text-white/50" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search connectors"
            className="w-full bg-transparent text-sm text-white placeholder:text-white/45 focus:outline-none"
          />
        </div>

        <div className="space-y-0">
          {visibleItems.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 border-b border-white/10 px-3 py-4 last:border-b-0"
              >
                <ConnectorLogo item={item} />

                <div className="min-w-0 flex-1">
                  <div className="truncate text-[1.05rem] font-medium text-white">
                    {item.name}
                  </div>
                  <div className="mt-1 truncate text-sm text-white/55">
                    {item.mcpTools?.length
                      ? `${item.mcpTools.length} available tools`
                      : item.remoteUrl}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={removingId === item.id}
                  onClick={async () => {
                    setRemovingId(item.id);
                    try {
                      await deleteConnector(item.id);
                      toast.success(`${item.name} disconnected`);
                    } catch (error) {
                      toast.error(
                        error instanceof Error
                          ? error.message
                          : 'Could not disconnect MCP server',
                      );
                    } finally {
                      setRemovingId(null);
                    }
                  }}
                  className="min-w-[110px] rounded-lg border border-white/10 bg-white/[0.06] px-3 py-2 text-sm font-medium text-white/85 transition disabled:opacity-50"
                >
                  {removingId === item.id ? 'Disconnecting…' : 'Disconnect'}
                </button>
              </div>
            ))}
        </div>

        {!loading && !visibleItems.length && (
          <div className="mt-4 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-8 text-center text-sm text-white/45">
            No connected MCP servers yet. Add a remote MCP endpoint to make
            its tools available in PXI chats.
          </div>
        )}
        {loading && (
          <p className="py-8 text-center text-sm text-white/45">
            Loading connected servers…
          </p>
        )}

        <section className="mt-10 border-t border-white/10 pt-6">
          <div className="mb-4">
            <h3 className="text-xl font-semibold text-white">Marketplace</h3>
            <p className="mt-1 text-sm text-white/50">
              Find a remote MCP server and connect it directly. PXI verifies
              its tools before adding it.
            </p>
          </div>
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-white/10 bg-[#0d1722] px-3 py-2.5">
            <Search size={16} className="text-white/50" />
            <input
              value={marketplaceQuery}
              onChange={(event) => setMarketplaceQuery(event.target.value)}
              placeholder="Search MCP marketplace"
              className="w-full bg-transparent text-sm text-white placeholder:text-white/45 focus:outline-none"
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
              className="w-full rounded-lg border border-white/10 bg-white/[.03] px-3 py-2 text-sm text-white outline-none focus:border-white/25"
            />
          </label>
          {marketplaceError && (
            <p role="alert" className="py-4 text-sm text-red-300">
              {marketplaceError}
            </p>
          )}
          {marketplaceLoading ? (
            <p className="py-8 text-center text-sm text-white/50">
              Searching MCP marketplace…
            </p>
          ) : listedMarketplaceItems.length ? (
            <>
              <div className="grid gap-3 md:grid-cols-2">
                {listedMarketplaceItems.map((item) => (
                  <article
                    key={item.id}
                    className="flex min-w-0 items-center gap-3 rounded-xl border border-white/10 bg-white/[.02] p-4"
                  >
                    <ConnectorLogo item={item} />
                    <div className="min-w-0 flex-1">
                      <h4 className="truncate font-medium text-white">
                        {item.name}
                      </h4>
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
                      onClick={() => void connectMarketplaceItem(item)}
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
                No matching MCP servers with an available connection. Try
                another search or add an endpoint manually.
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
      </div>

      {customOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#1b1f25] p-5 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-2xl font-semibold text-white">
                Add custom connector
              </h3>
              <button
                type="button"
                onClick={() => setCustomOpen(false)}
                className="rounded-lg border border-white/10 bg-white/[0.04] p-2 text-white/80 hover:bg-white/[0.08]"
              >
                <X size={18} />
              </button>
            </div>

            <p className="mb-5 text-base leading-7 text-white/70">
              Connect a remote MCP server. PXI will verify the endpoint and
              discover its tools before saving it.
            </p>

            <div className="space-y-4">
              <label className="block">
                <span className="mb-2 block text-sm text-white/75">Name</span>
                <input
                  value={customName}
                  onChange={(event) => setCustomName(event.target.value)}
                  placeholder="Name"
                  className="w-full rounded-xl border border-white/10 bg-[#101821] px-3 py-3 text-white placeholder:text-white/45 focus:outline-none"
                />
              </label>

              <label className="block">
                <span className="mb-2 block text-sm text-white/75">
                  Remote MCP endpoint URL
                </span>
                <input
                  value={customUrl}
                  onChange={(event) => setCustomUrl(event.target.value)}
                  placeholder="https://mcp.example.com/mcp"
                  className="w-full rounded-xl border border-white/10 bg-[#101821] px-3 py-3 text-white placeholder:text-white/45 focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm text-white/75">
                  Bearer token (optional)
                </span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={bearerToken}
                  onChange={(event) => setBearerToken(event.target.value)}
                  placeholder="Paste an access token if required"
                  className="w-full rounded-xl border border-white/10 bg-[#101821] px-3 py-3 text-white placeholder:text-white/45 focus:outline-none"
                />
              </label>
            </div>

            <p className="mt-6 text-sm leading-6 text-white/55">
              Only connect servers you trust. Tool calls use the credentials
              supplied here. Credentials are encrypted on the server and never
              sent to the AI provider.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCustomOpen(false)}
                className="rounded-xl border border-white/10 bg-transparent px-4 py-2.5 text-sm text-white/75 hover:bg-white/[0.04]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={addCustomConnector}
                disabled={!customName.trim() || !customUrl.trim() || saving}
                className="rounded-xl bg-white px-4 py-2.5 text-sm font-medium text-[#0f172a] hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {saving ? 'Connecting…' : 'Connect'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
