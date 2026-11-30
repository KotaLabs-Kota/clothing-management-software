import { useEffect, useState } from 'react';
import { Button, ErrorBox } from '../components/ui';
import type { DesignPhoto } from './model';
import * as api from './repository';
import { PhotoView, useBlobURL } from './Photos';

function SavedDesignCard({ photo, onOpen }: { photo: DesignPhoto; onOpen: () => void }) {
  const [blob, setBlob] = useState<Blob>(),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  const url = useBlobURL(blob);
  useEffect(() => {
    let live = true;
    setError('');
    api
      .photoBlob(photo.id, 'designs')
      .then((b) => {
        if (live) setBlob(b);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [photo.id, retry]);
  return (
    <div className="nb-saved-design-card">
      <div className="nb-saved-design-image">
        {url ? (
          <img src={url} alt={`Saved order design ${photo.position + 1}`} />
        ) : (
          <p>{error ? 'Preview unavailable' : `Loading design ${photo.position + 1}…`}</p>
        )}
      </div>
      <ErrorBox error={error} />
      {error && (
        <Button variant="secondary" onClick={() => setRetry((n) => n + 1)}>
          Retry design {photo.position + 1}
        </Button>
      )}
      <Button variant="secondary" onClick={onOpen}>
        Open saved design {photo.position + 1}
      </Button>
    </div>
  );
}
export default function SavedDesigns({ orderId }: { orderId: string | null }) {
  const [rows, setRows] = useState<DesignPhoto[]>([]),
    [page, setPage] = useState(0),
    [hasMore, setHasMore] = useState(false),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0),
    [view, setView] = useState<DesignPhoto>();
  useEffect(() => {
    let live = true;
    setRows([]);
    setPage(0);
    setBusy(true);
    setError('');
    setView(undefined);
    if (!orderId) {
      setBusy(false);
      return;
    }
    api
      .orderDesigns(orderId)
      .then((result) => {
        if (live) {
          setRows(result);
          setHasMore(result.length === 20);
        }
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [orderId, retry]);
  return (
    <section aria-label="Saved order designs">
      <h3>Saved designs</h3>
      {!orderId ? (
        <p>This bill has no linked order. No order designs are attached.</p>
      ) : (
        <>
          {busy && !rows.length && <p>Loading saved designs…</p>}
          <ErrorBox error={error} />
          {error && (
            <Button variant="secondary" disabled={busy} onClick={() => setRetry((n) => n + 1)}>
              Retry saved designs
            </Button>
          )}
          {!busy && !error && !rows.length && (
            <p>
              No designs were saved with this order. Earlier temporary designs cannot be recovered.
            </p>
          )}
          <div className="nb-saved-design-grid">
            {rows.map((photo) => (
              <SavedDesignCard key={photo.id} photo={photo} onOpen={() => setView(photo)} />
            ))}
          </div>
          {hasMore && !error && (
            <Button
              variant="secondary"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  const result = await api.orderDesigns(orderId, page + 1);
                  setRows((r) => [...r, ...result]);
                  setPage((p) => p + 1);
                  setHasMore(result.length === 20);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Load more designs
            </Button>
          )}
        </>
      )}
      {view && <PhotoView photo={view} onClose={() => setView(undefined)} />}
    </section>
  );
}
