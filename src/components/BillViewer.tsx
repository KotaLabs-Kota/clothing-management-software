import { useEffect, useState } from 'react';
import { Download, ShieldCheck, FileImage } from 'lucide-react';
import { getBill } from '../db';
import { Modal, Button, ErrorBox } from './ui';
import { downloadBlob } from './forms';
export default function BillViewer({ id, onClose }: { id: string; onClose: () => void }) {
  const [bill, setBill] = useState<Blob>(),
    [url, setUrl] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void getBill(id)
      .then((b) => {
        if (!active) return;
        if (b) setBill(b.blob);
        else
          setError(
            'This original bill is not on this device. Restore its image ZIP backup from Settings. Structured measurements are still available.',
          );
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      });
    return () => {
      active = false;
    };
  }, [id]);
  useEffect(() => {
    if (!bill) return;
    const u = URL.createObjectURL(bill);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [bill]);
  return (
    <Modal
      title="Original bill photograph"
      subtitle={`${id.slice(0, 8)} · Kept locally on this device`}
      onClose={onClose}
      wide
    >
      <div className="form-body">
        <ErrorBox error={error} />
        {url && (
          <img
            src={url}
            style={{
              width: '100%',
              maxHeight: '65vh',
              objectFit: 'contain',
              borderRadius: 8,
              background: '#f5f8fc',
            }}
            alt="Original scanned bill"
          />
        )}
        <div className="notice">
          <ShieldCheck size={18} />
          This photograph has never been uploaded to Firebase. Back up local images regularly.
        </div>
        {bill && (
          <Button
            variant="secondary"
            onClick={() =>
              downloadBlob(
                bill,
                `KotaLabs-bill-${id}.${bill.type === 'image/png' ? 'png' : bill.type === 'image/webp' ? 'webp' : 'jpg'}`,
              )
            }
          >
            <Download size={17} />
            Download original
          </Button>
        )}
      </div>
    </Modal>
  );
}
