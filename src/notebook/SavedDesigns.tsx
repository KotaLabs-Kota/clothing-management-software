import { useQueries } from '@tanstack/react-query';
import { useEffect, useState, useRef } from 'react';
import { Button, ErrorBox } from '../components/ui';
import type { DesignPhoto } from './model';
import * as api from './repository';
import { PhotoView, useBlobURL } from './Photos';

function SavedDesignCard({ photo, onOpen }: { photo: DesignPhoto; onOpen: () => void }) {
  const [blob, setBlob] = useState<Blob>(),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0);
  const url = useBlobURL(blob);
  const element = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    if (element.current) observer.observe(element.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible) return;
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
  }, [photo.id, retry, visible]);
  return (
    <div className="nb-saved-design-card" ref={element}>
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
  const [page, setPage] = useState(0),
    [view, setView] = useState<DesignPhoto>();
  const results = useQueries({
    queries: Array.from({ length: page + 1 }, (_, p) => ({
      ...api.designsOptions(orderId || '', p),
      enabled: !!orderId,
    })),
  });
  const rows = results.flatMap((r) => r.data || []);
  const busy = results.some((r) => r.isFetching),
    error = results.find((r) => r.error)?.error?.message || '';
  const hasMore = results.at(-1)?.data?.length === 20;
  useEffect(() => {
    setPage(0);
    setView(undefined);
  }, [orderId]);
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
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                results.forEach((r) => {
                  void r.refetch();
                })
              }
            >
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
            <Button variant="secondary" loading={busy} onClick={() => setPage((p) => p + 1)}>
              Load more designs
            </Button>
          )}
        </>
      )}
      {view && <PhotoView photo={view} onClose={() => setView(undefined)} />}
    </section>
  );
}
