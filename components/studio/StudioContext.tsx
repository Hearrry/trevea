'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  authFetch,
  createClient,
  handleUnauthorizedRedirect,
} from '@/lib/supabase/client';
import {
  DEFAULT_STUDIO_SETTINGS,
  type Product,
  type SmoothScrollMode,
  type Store,
  type StudioProfile,
  type StudioTheme,
} from '@/lib/types';

interface StudioContextValue {
  loading: boolean;
  products: Product[];
  stores: Store[];
  profile: StudioProfile;
  theme: StudioTheme;
  commandOpen: boolean;
  setCommandOpen: (v: boolean) => void;
  refreshAll: () => Promise<void>;
  refreshProducts: () => Promise<void>;
  upsertProducts: (items: Product | Product[]) => void;
  removeProducts: (ids: string[]) => void;
  runQueueAction: (payload: Record<string, unknown>) => Promise<boolean>;
  updateSettings: (
    payload: Record<string, unknown>
  ) => Promise<{ ok: boolean; appliedCount?: number; error?: string }>;
  setQuickTheme: (t: StudioTheme) => void;
  /** Explains that items were added while the queue is paused. */
  queueNotice: QueueNotice | null;
  showPausedNotice: (count: number) => void;
  dismissQueueNotice: () => void;
  /** Global "Replace product photo" dialog. */
  replaceTargetId: string | null;
  openReplaceImage: (productId: string) => void;
  closeReplaceImage: () => void;
}

export interface QueueNotice {
  kind: 'paused';
  count: number;
  at: number;
}

const DEFAULT_PROFILE: StudioProfile = {
  email: null,
  studio_name: null,
  queue_paused: false,
  concurrency_limit: 2,
  settings: DEFAULT_STUDIO_SETTINGS,
};

const StudioContext = createContext<StudioContextValue | null>(null);

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error('useStudio must be used inside StudioProvider');
  }
  return ctx;
}

function applySmoothModeToBrowser(mode?: SmoothScrollMode) {
  if (!mode || typeof window === 'undefined') return;
  try {
    localStorage.setItem('trevea_smooth_scroll', mode);
    window.dispatchEvent(
      new CustomEvent('trevea-smooth-change', { detail: mode })
    );
  } catch {
    /* ignore */
  }
}

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [stores, setStores] = useState<Store[]>([]);
  const [profile, setProfile] = useState<StudioProfile>(DEFAULT_PROFILE);
  const [theme, setTheme] = useState<StudioTheme>('alabaster');
  const [commandOpen, setCommandOpen] = useState(false);
  const [queueNotice, setQueueNotice] = useState<QueueNotice | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null);
  const initialLoadedRef = useRef(false);
  const profileRef = useRef<StudioProfile>(DEFAULT_PROFILE);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const showPausedNotice = useCallback((count: number) => {
    if (count <= 0) return;
    setQueueNotice({ kind: 'paused', count, at: Date.now() });
  }, []);
  const dismissQueueNotice = useCallback(() => setQueueNotice(null), []);
  const openReplaceImage = useCallback((id: string) => setReplaceTargetId(id), []);
  const closeReplaceImage = useCallback(() => setReplaceTargetId(null), []);

  // Read cached theme immediately to avoid flash
  useEffect(() => {
    try {
      const cached = (localStorage.getItem('trevea_studio_theme') ?? localStorage.getItem('threedify_studio_theme'));
      if (
        cached === 'alabaster' ||
        cached === 'limestone' ||
        cached === 'obsidian'
      ) {
        setTheme(cached);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const upsertProducts = useCallback((items: Product | Product[]) => {
    const incoming = Array.isArray(items) ? items : [items];
    if (incoming.length === 0) return;
    setProducts((prev) => {
      const map = new Map(prev.map((p) => [p.id, p]));
      const prepended: Product[] = [];
      for (const item of incoming) {
        if (!item?.id) continue;
        if (map.has(item.id)) {
          map.set(item.id, { ...map.get(item.id)!, ...item });
        } else {
          prepended.push(item);
        }
      }
      const merged = [
        ...prepended,
        ...prev.map((p) => map.get(p.id) || p),
      ];
      return merged;
    });
  }, []);

  const removeProducts = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const drop = new Set(ids);
    setProducts((prev) => prev.filter((p) => !drop.has(p.id)));
  }, []);

  const refreshProducts = useCallback(async () => {
    try {
      const pRes = await authFetch('/api/products');
      if (pRes.status === 401) {
        await handleUnauthorizedRedirect(router);
        return;
      }
      if (pRes.ok) {
        const pj = await pRes.json();
        setProducts(pj.products ?? []);
      }
    } catch {
      /* ignore transient poll error */
    }
  }, [router]);

  const refreshAll = useCallback(async () => {
    const [pRes, sRes, stRes] = await Promise.all([
      authFetch('/api/products'),
      authFetch('/api/stores'),
      authFetch('/api/settings'),
    ]);

    if (pRes.status === 401 || stRes.status === 401) {
      await handleUnauthorizedRedirect(router);
      return;
    }

    if (pRes.ok) {
      const pj = await pRes.json();
      setProducts(pj.products ?? []);
    }
    if (sRes.ok) {
      const sj = await sRes.json();
      setStores(sj.stores ?? []);
    }
    if (stRes.ok) {
      const stj = await stRes.json();
      if (stj.profile) {
        setProfile(stj.profile);
        const serverTheme = stj.profile.settings?.theme as
          | StudioTheme
          | undefined;
        if (serverTheme) {
          setTheme(serverTheme);
          try {
            localStorage.setItem('trevea_studio_theme', serverTheme);
          } catch {
            /* ignore */
          }
        }
        applySmoothModeToBrowser(stj.profile.settings?.smoothScroll);
      }
    }
    initialLoadedRef.current = true;
    setLoading(false);
  }, [router]);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) {
        router.replace('/login');
        return;
      }
      setUserId(data.session.user.id);
      setProfile((prev) => ({
        ...prev,
        email: data.session?.user?.email ?? prev.email,
      }));
      refreshAll();
    });
  }, [router, refreshAll]);

  // Live Supabase Realtime subscription on `products` and `stores`
  useEffect(() => {
    if (!userId) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`studio-live-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'products',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as any)?.id;
            if (oldId) removeProducts([oldId]);
          } else if (payload.new) {
            upsertProducts(payload.new as Product);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'stores',
          filter: `user_id=eq.${userId}`,
        },
        () => {
          authFetch('/api/stores')
            .then((r) => (r.ok ? r.json() : null))
            .then((j) => {
              if (j?.stores) setStores(j.stores);
            })
            .catch(() => {});
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, upsertProducts, removeProducts]);

  // Re-sync products on client-side route navigation (e.g. ProductView -> Queue Center)
  useEffect(() => {
    if (!initialLoadedRef.current || !userId) return;
    refreshProducts();
  }, [pathname, userId, refreshProducts]);

  // Re-sync when tab regains visibility / window focus
  useEffect(() => {
    if (!userId) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshProducts();
      }
    };
    window.addEventListener('focus', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('focus', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [userId, refreshProducts]);

  // Fast 2.5s poll whenever queue/processing tasks are active (kicks server worker too)
  useEffect(() => {
    const hasPending = products.some(
      (p) => p.status === 'queued' || p.status === 'processing'
    );
    if (!hasPending) return;
    const id = setInterval(() => {
      refreshProducts();
    }, 2500);
    return () => clearInterval(id);
  }, [products, refreshProducts]);

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCommandOpen(false);
        setQueueNotice(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const runQueueAction = useCallback(
    async (payload: Record<string, unknown>) => {
      const action = String(payload.action || 'enqueue');
      const rawIds = Array.isArray(payload.productIds)
        ? (payload.productIds as string[])
        : Array.isArray(payload.ids)
          ? (payload.ids as string[])
          : [];
      const idSet = new Set(rawIds);

      // Snapshot previous state in case we need to roll back on error
      let snapshotProducts: Product[] = [];
      let snapshotProfile: StudioProfile | null = null;

      setProducts((prev) => {
        snapshotProducts = prev;
        const nowIso = new Date().toISOString();

        if (action === 'pause' || action === 'resume') {
          return prev;
        }
        if (action === 'bulk_delete' && idSet.size > 0) {
          return prev.filter((p) => !idSet.has(p.id));
        }
        if (
          (action === 'bulk_publish' || action === 'bulk_unpublish') &&
          idSet.size > 0
        ) {
          const pub = action === 'bulk_publish';
          return prev.map((p) =>
            idSet.has(p.id) ? { ...p, published: pub, updated_at: nowIso } : p
          );
        }
        if (action === 'stop' || action === 'cancel') {
          return prev.map((p) => {
            const matchTarget =
              idSet.size > 0
                ? idSet.has(p.id)
                : payload.storeId
                  ? p.store_id === payload.storeId
                  : true;
            if (
              matchTarget &&
              (p.status === 'queued' || p.status === 'processing')
            ) {
              return {
                ...p,
                status: 'imported',
                task_id: null,
                progress: 0,
                updated_at: nowIso,
              };
            }
            return p;
          });
        }
        if (action === 'enqueue') {
          const allowed = payload.regenerate
            ? new Set(['imported', 'failed', 'ready'])
            : new Set(['imported', 'failed']);
          return prev.map((p) => {
            let match = false;
            if (idSet.size > 0) {
              match = idSet.has(p.id) && allowed.has(p.status);
            } else if (payload.retryAllFailed) {
              match =
                p.status === 'failed' &&
                (!payload.storeId || p.store_id === payload.storeId);
            } else if (payload.allImported) {
              match =
                p.status === 'imported' &&
                (!payload.storeId || p.store_id === payload.storeId);
            }
            if (!match) return p;
            return {
              ...p,
              status: 'queued',
              task_id: null,
              progress: 0,
              error_message: null,
              updated_at: nowIso,
            };
          });
        }
        return prev;
      });

      if (action === 'pause' || action === 'resume') {
        setProfile((prev) => {
          snapshotProfile = prev;
          return { ...prev, queue_paused: action === 'pause' };
        });
      }

      try {
        const res = await authFetch('/api/products/queue', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          if (snapshotProducts.length) setProducts(snapshotProducts);
          if (snapshotProfile) setProfile(snapshotProfile);
          return false;
        }

        const json = await res.json().catch(() => ({}));
        if (Array.isArray(json.products) && json.products.length > 0) {
          upsertProducts(json.products);
        }
        // Items were added while the queue is paused -> explain why nothing starts
        if (
          action === 'enqueue' &&
          Number(json.queued) > 0 &&
          (json.queuePaused ?? profileRef.current.queue_paused)
        ) {
          setQueueNotice({ kind: 'paused', count: Number(json.queued), at: Date.now() });
        }
        if (action === 'resume') {
          setQueueNotice(null);
        }
        if (Array.isArray(json.deletedIds) && json.deletedIds.length > 0) {
          removeProducts(json.deletedIds);
        }

        // Refresh full state + schedule quick follow-up tick so worker dispatch (`queued` -> `processing`) shows immediately
        await refreshAll();
        if (action === 'enqueue' || action === 'resume') {
          setTimeout(() => {
            refreshProducts();
          }, 1400);
        }
        return true;
      } catch {
        if (snapshotProducts.length) setProducts(snapshotProducts);
        if (snapshotProfile) setProfile(snapshotProfile);
        return false;
      }
    },
    [refreshAll, refreshProducts, upsertProducts, removeProducts]
  );

  const updateSettings = useCallback(
    async (payload: Record<string, unknown>) => {
      const res = await authFetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: json.error || 'Failed to save settings.' };
      }
      if (json.profile) {
        setProfile(json.profile);
        const nextTheme = json.profile.settings?.theme as
          | StudioTheme
          | undefined;
        if (nextTheme) {
          setTheme(nextTheme);
          try {
            localStorage.setItem('trevea_studio_theme', nextTheme);
          } catch {
            /* ignore */
          }
        }
        applySmoothModeToBrowser(json.profile.settings?.smoothScroll);
      }
      if (payload.applyViewerConfigToAll) {
        await refreshAll();
      }
      return { ok: true, appliedCount: json.appliedCount };
    },
    [refreshAll]
  );

  const setQuickTheme = useCallback(
    (nextTheme: StudioTheme) => {
      setTheme(nextTheme);
      try {
        localStorage.setItem('trevea_studio_theme', nextTheme);
      } catch {
        /* ignore */
      }
      setProfile((prev) => ({
        ...prev,
        settings: { ...prev.settings, theme: nextTheme },
      }));
      updateSettings({ settings: { theme: nextTheme } });
    },
    [updateSettings]
  );

  return (
    <StudioContext.Provider
      value={{
        loading,
        products,
        stores,
        profile,
        theme,
        commandOpen,
        setCommandOpen,
        refreshAll,
        refreshProducts,
        upsertProducts,
        removeProducts,
        runQueueAction,
        updateSettings,
        setQuickTheme,
        queueNotice,
        showPausedNotice,
        dismissQueueNotice,
        replaceTargetId,
        openReplaceImage,
        closeReplaceImage,
      }}
    >
      {children}
    </StudioContext.Provider>
  );
}
