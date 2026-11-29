import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useCallback,
  useMemo,
  type ReactNode,
} from 'react';
import type { User } from 'firebase/auth';
import {
  firebaseConfigured,
  localOnly,
  observeAuth,
  openLocal,
  loadData,
  saveEntity,
  saveBatch,
  syncCloud,
  pendingCount,
} from './db';
import {
  now,
  type Collection,
  type Entity,
  type Data,
  type Customer,
  type Measurement,
  type Tailor,
} from './types';
const empty: Data = { customers: [], measurements: [], orders: [], tailors: [], settings: [] };
interface Store {
  data: Data;
  customerById: Map<string, Customer>;
  measurementById: Map<string, Measurement>;
  tailorById: Map<string, Tailor>;
  ready: boolean;
  user: User | null;
  demo: boolean;
  localOnly: boolean;
  online: boolean;
  syncState: string;
  pending: number;
  error: string;
  save: (c: Collection, e: Entity) => Promise<void>;
  batch: (items: { c: Collection; entity: Entity }[]) => Promise<void>;
  refresh: () => Promise<void>;
  sync: () => Promise<void>;
  toast: (text: string, type?: 'success' | 'error') => void;
  notification: { text: string; type: string } | null;
}
const Context = createContext<Store>(null!);
export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Data>(empty),
    [ready, setReady] = useState(false),
    [user, setUser] = useState<User | null>(null),
    [authReady, setAuthReady] = useState(!firebaseConfigured),
    [online, setOnline] = useState(navigator.onLine),
    [syncState, setSyncState] = useState('Local workspace'),
    [pending, setPending] = useState(0),
    [error, setError] = useState(''),
    [notification, setNotification] = useState<Store['notification']>(null);
  const customerById = useMemo(
    () => new Map(data.customers.map((c) => [c.id, c])),
    [data.customers],
  );
  const measurementById = useMemo(
    () => new Map(data.measurements.map((m) => [m.id, m])),
    [data.measurements],
  );
  const tailorById = useMemo(() => new Map(data.tailors.map((t) => [t.id, t])), [data.tailors]);
  const syncing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const toast = useCallback((text: string, type: 'success' | 'error' = 'success') => {
    setNotification({ text, type });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotification(null), 5000);
  }, []);
  const refresh = useCallback(async () => {
    setData(await loadData());
    setPending(await pendingCount());
  }, []);
  const sync = useCallback(async () => {
    if (syncing.current || !navigator.onLine || !user) return;
    syncing.current = true;
    setSyncState('Syncing…');
    try {
      await syncCloud();
      await refresh();
      const remaining = await pendingCount();
      setError('');
      setSyncState(remaining ? `${remaining} changes waiting to sync` : 'All changes synced');
      if (remaining) setTimeout(() => void sync(), 1000);
    } catch (e) {
      setError((e as Error).message);
      setSyncState('Sync needs attention');
    } finally {
      syncing.current = false;
    }
  }, [user, refresh]);
  useEffect(
    () =>
      observeAuth((u) => {
        setUser(u);
        setAuthReady(true);
      }),
    [],
  );
  useEffect(() => {
    setReady(false);
    if (!authReady || (firebaseConfigured && !user)) return;
    let cancelled = false;
    (async () => {
      try {
        await openLocal(user?.uid);
        if (!cancelled) {
          await refresh();
          setReady(true);
        }
      } catch (e) {
        setError((e as Error).message);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, refresh]);
  useEffect(() => {
    const change = () => setOnline(navigator.onLine);
    window.addEventListener('online', change);
    window.addEventListener('offline', change);
    return () => {
      window.removeEventListener('online', change);
      window.removeEventListener('offline', change);
    };
  }, []);
  useEffect(() => {
    if (!ready) return;
    void sync();
    const t = setInterval(() => void sync(), 60000);
    return () => clearInterval(t);
  }, [ready, online, sync]);
  async function save(c: Collection, e: Entity) {
    await saveEntity(c, { ...e, updatedAt: now() });
    await refresh();
    void sync();
  }
  async function batch(items: { c: Collection; entity: Entity }[]) {
    await saveBatch(items.map((i) => ({ ...i, entity: { ...i.entity, updatedAt: now() } })));
    await refresh();
    void sync();
  }
  return (
    <Context.Provider
      value={{
        data,
        customerById,
        measurementById,
        tailorById,
        ready,
        user,
        demo: !firebaseConfigured && !localOnly,
        localOnly,
        online,
        syncState: localOnly
          ? 'Saved on this phone'
          : online
            ? syncState
            : 'Offline · saved on this device',
        pending,
        error,
        save,
        batch,
        refresh,
        sync,
        toast,
        notification,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export const useStore = () => useContext(Context);
