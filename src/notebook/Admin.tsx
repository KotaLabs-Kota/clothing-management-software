import { checkAccess, currentAccess, type Access } from './cache';
import { useEffect, useState, type ReactNode } from 'react';
import type { AppUpdates } from '../App';
import { Button, ErrorBox, Field } from '../components/ui';
import { client, checked } from './repository';
import { PhotoView } from './Photos';
import { money, type Measurement, type DesignPhoto } from './model';

export type { Access } from './cache';
export const accessStatus = () => checkAccess(true);
export function privateAdminRoute() {
  return location.hash === '#super-admin';
}
const signOut = async () => {
  await client().auth.signOut();
};
export function AccessBoundary({
  children,
  updates,
}: {
  children: ReactNode;
  updates: AppUpdates;
}) {
  const [access, setAccess] = useState<Access>(),
    [error, setError] = useState(''),
    [privateRoute, setPrivateRoute] = useState(privateAdminRoute);
  useEffect(() => {
    let live = true,
      busy = false;
    const refresh = async () => {
      if (busy) return;
      busy = true;
      try {
        const next = await accessStatus();
        if (live) {
          setAccess(next);
          setError('');
        }
      } catch {
        if (live) {
          setAccess(undefined);
          setError('Access could not be checked. Connect to the internet and retry.');
        }
      } finally {
        busy = false;
      }
    };
    const route = () => setPrivateRoute(privateAdminRoute());
    void refresh();
    // This small security heartbeat is not a data poll. Never poll hidden/offline tabs.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) void refresh();
    }, 15000);
    const visible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const changed = () => {
      const next = currentAccess();
      setAccess(next);
      if (!next) setError('Access could not be checked. Connect to the internet and retry.');
    };
    window.addEventListener('notebook-access', changed);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('offline', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('hashchange', route);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('notebook-access', changed);
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('offline', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('hashchange', route);
    };
  }, []);
  useEffect(() => {
    // A paused owner has no mounted shop drafts. Apply a waiting app update here
    // without adding any controls/text to the reason-only screen. Active shops
    // retain the existing explicit update confirmation to protect unsaved work.
    if (access?.paused && !access.is_admin && !privateRoute && updates.needRefresh)
      void updates.updateServiceWorker(true).catch(() => {
        /* Retry on the next page load. */
      });
  }, [
    access?.paused,
    access?.is_admin,
    privateRoute,
    updates.needRefresh,
    updates.updateServiceWorker,
  ]);
  if (!access)
    return (
      <div className="nb-login">
        <section className="nb-panel nb-form">
          <h1>Checking access…</h1>
          <ErrorBox error={error} />
          {error && <Button onClick={() => location.reload()}>Retry</Button>}
          <Button variant="secondary" onClick={signOut}>
            Sign out
          </Button>
        </section>
      </div>
    );
  if (privateRoute || access.is_admin) {
    if (!access.is_admin)
      return (
        <div className="nb-login">
          <section className="nb-panel nb-form">
            <h1>Access denied</h1>
            <p>This account does not have administrator access.</p>
            <Button onClick={signOut}>Sign out</Button>
          </section>
        </div>
      );
    return <Admin access={access} onAccess={setAccess} updates={updates} />;
  }
  if (access.paused)
    return (
      <main className="nb-paused-message" role="status" aria-live="polite">
        <h1>{access.pause_reason || 'Shop access is paused'}</h1>
      </main>
    );
  return children;
}
const tables = [
  'customers',
  'measurements',
  'orders',
  'bills',
  'bill_items',
  'order_designs',
] as const;
function Admin({
  access,
  onAccess,
  updates,
}: {
  access: Access;
  onAccess: (a: Access) => void;
  updates: AppUpdates;
}) {
  const [table, setTable] = useState<string>('customers'),
    [page, setPage] = useState(0),
    [rows, setRows] = useState<Record<string, unknown>[]>([]),
    [count, setCount] = useState(0),
    [error, setError] = useState(''),
    [reason, setReason] = useState(''),
    [loading, setLoading] = useState(false),
    [changing, setChanging] = useState(false),
    [reload, setReload] = useState(0),
    [photo, setPhoto] = useState<Measurement | DesignPhoto>();
  useEffect(() => {
    let live = true;
    setLoading(true);
    setRows([]);
    setCount(0);
    setError('');
    const load =
      table === 'audit'
        ? client().rpc('notebook_admin_audit', { p_page: page })
        : client().rpc('notebook_admin_records', { p_table: table, p_page: page });
    void Promise.resolve(load)
      .then((result) => {
        const data = checked(result);
        if (!live) return;
        setRows(table === 'audit' ? data : data.rows);
        setCount(
          table === 'audit'
            ? data.length === 25
              ? (page + 2) * 25
              : page * 25 + data.length
            : data.count,
        );
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [table, page, reload]);
  const toggle = async () => {
    if (
      !confirm(
        `${access.paused ? 'Resume' : 'Pause'} shop access? ${access.paused ? 'The owner will be able to use the shop again.' : 'This blocks online shop records and photo access. Already downloaded files cannot be recalled.'}`,
      )
    )
      return;
    setChanging(true);
    setError('');
    try {
      onAccess(
        checked(
          await client().rpc('notebook_admin_pause', {
            p_paused: !access.paused,
            p_reason: reason.trim(),
          }),
        ) as Access,
      );
      setReason('');
      setReload((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setChanging(false);
    }
  };
  return (
    <main className="nb-admin" style={{ maxWidth: 1200, margin: '0 auto', padding: 24 }}>
      <header className="nb-heading">
        <div>
          <span className="nb-eyebrow">RESTRICTED ADMINISTRATION</span>
          <h1>Shop access control</h1>
          <p>
            Inspection is read-only. Record and photo access and pause/resume actions are audited.
          </p>
        </div>
        <Button variant="secondary" onClick={signOut}>
          Sign out
        </Button>
      </header>
      <ErrorBox error={error} />
      {updates.needRefresh && (
        <div className="nb-notice">
          An app update is available.{' '}
          <Button
            variant="secondary"
            onClick={() => {
              if (confirm('Update the administrator page? Any unsaved reason will be discarded.'))
                void updates.updateServiceWorker(true);
            }}
          >
            Update app
          </Button>
        </div>
      )}
      <section className="nb-panel nb-form">
        <h2>{access.paused ? 'Shop paused' : 'Shop active'}</h2>
        <p>Last access change: {new Date(access.changed_at).toLocaleString()}</p>
        {!access.media_verified && (
          <p role="status">
            Pause and administrator photo viewing are locked until the updated photo Worker is
            verified. Existing shop access stays active.
          </p>
        )}
        <Field label="Reason for access change">
          <input
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Required; shown to the shop when paused"
          />
        </Field>
        <Button
          loading={changing}
          disabled={reason.trim().length < 3 || (!access.paused && !access.media_verified)}
          onClick={toggle}
        >
          {access.paused ? 'Resume shop' : 'Pause shop access'}
        </Button>
        <p>
          Pausing preserves all data. It does not stop provider billing, delete photos, or remove
          files already saved on devices. An in-flight request authorised before pause may finish.
        </p>
      </section>
      <section className="nb-panel nb-form">
        <h2>Inspect shop records</h2>
        <Field label="Records">
          <select
            aria-label="Records"
            value={table}
            onChange={(e) => {
              setTable(e.target.value);
              setPage(0);
            }}
          >
            {[...tables, 'audit'].map((t) => (
              <option key={t} value={t}>
                {t.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </Field>
        <Button variant="secondary" disabled={loading} onClick={() => setReload((n) => n + 1)}>
          Refresh records
        </Button>
        <p role="status">
          {loading
            ? 'Loading records…'
            : table === 'audit'
              ? `Audit page ${page + 1}`
              : `${count} ${table.replaceAll('_', ' ')} · page ${page + 1}`}
        </p>
        {!loading && rows.length === 0 && <p>No records on this page.</p>}
        {rows.map((row, i) => (
          <article className="nb-panel" key={String(row.id || i)}>
            <dl
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(90px, 1fr) minmax(0, 3fr)',
                gap: 8,
              }}
            >
              {Object.entries(row).map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{k.replaceAll('_', ' ')}</dt>
                  <dd style={{ margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
                    {v === null
                      ? '—'
                      : [
                            'amount',
                            'subtotal',
                            'discount',
                            'total_amount',
                            'advance_amount',
                            'balance_amount',
                          ].includes(k)
                        ? money(Number(v))
                        : String(v)}
                  </dd>
                </div>
              ))}
            </dl>
            {(table === 'measurements' || (table === 'order_designs' && Boolean(row.order_id))) &&
              row.upload_state === 'ready' && (
                <Button
                  variant="secondary"
                  disabled={!access.media_verified}
                  onClick={() => setPhoto(row as unknown as Measurement | DesignPhoto)}
                >
                  View private photo
                </Button>
              )}
          </article>
        ))}
        <div className="nb-actions">
          <Button
            variant="secondary"
            disabled={loading || page === 0}
            onClick={() => setPage((n) => n - 1)}
          >
            Previous
          </Button>
          <Button
            variant="secondary"
            disabled={loading || (page + 1) * 25 >= count}
            onClick={() => setPage((n) => n + 1)}
          >
            Next
          </Button>
        </div>
      </section>
      {photo && <PhotoView photo={photo} onClose={() => setPhoto(undefined)} />}
    </main>
  );
}
