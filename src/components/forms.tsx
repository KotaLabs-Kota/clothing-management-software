import { shortId } from '../types';
import { useState } from 'react';
import {
  Plus,
  Trash2,
  Copy,
  Ruler,
  MessageCircle,
  Download,
  Share2,
  FileImage,
  ShieldCheck,
} from 'lucide-react';
import { useStore } from '../store';
import CustomerPicker from './CustomerPicker';
import { nativeAndroid, shareNativeDesign, exportNativeFile } from '../native';
import {
  base,
  today,
  validPhone,
  phoneDigits,
  validateFields,
  defaultTemplates,
  orderMessage,
  statuses,
  type Customer,
  type Measurement,
  type Tailor,
  type Order,
  type Field as MField,
} from '../types';
import { Modal, Field, SaveFooter, ErrorBox, Button, useSubmit } from './ui';
export function CustomerForm({
  customer,
  onClose,
  onSaved,
}: {
  customer?: Customer;
  onClose: () => void;
  onSaved?: (c: Customer) => void;
}) {
  const { data, customerById, save, toast } = useStore();
  const [name, setName] = useState(customer?.name || ''),
    [phone, setPhone] = useState(customer?.phone || ''),
    [address, setAddress] = useState(customer?.address || ''),
    [notes, setNotes] = useState(customer?.notes || '');
  const { saving, error, run } = useSubmit();
  const duplicate = data.customers.find(
    (c) => c.phone === phoneDigits(phone) && c.id !== customer?.id,
  );
  return (
    <Modal
      title={customer ? 'Edit customer' : 'A new relationship starts here'}
      subtitle={
        customer
          ? 'Keep customer information up to date.'
          : 'Add a customer. Their measurements and orders stay together.'
      }
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            if (!name.trim()) throw new Error('Enter a customer name.');
            if (!validPhone(phone)) throw new Error('Enter a valid 10-digit Indian mobile number.');
            if (duplicate)
              throw new Error(
                `This number belongs to ${duplicate.name}. Open their existing record instead.`,
              );
            const c: Customer = {
              ...(customer || base('CUS')),
              name: name.trim(),
              phone: phoneDigits(phone),
              address: address.trim(),
              notes: notes.trim(),
            };
            await save('customers', c);
            toast(customer ? 'Customer updated' : 'Customer added successfully');
            onSaved?.(c);
            onClose();
          });
        }}
      >
        <div className="form-body">
          <ErrorBox error={error} />
          <Field label="Full name *">
            <input
              autoFocus
              required
              maxLength={120}
              placeholder="e.g. Rahul Sharma"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field
            label="Mobile number *"
            hint="Used to find previous records and prevent duplicates."
          >
            <div className="phone-input">
              <span>+91</span>
              <input
                required
                inputMode="tel"
                type="tel"
                placeholder="98765 43210"
                maxLength={16}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </Field>
          {duplicate && (
            <div className="notice amber">
              Already registered as {duplicate.name} ({duplicate.id}). Please use that customer
              record.
            </div>
          )}
          <Field label="Address">
            <input
              maxLength={300}
              placeholder="Area, city (optional)"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </Field>
          <Field label="Customer notes">
            <textarea
              maxLength={2000}
              rows={3}
              placeholder="Fit preferences, special requests…"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </div>
        <SaveFooter
          onClose={onClose}
          loading={saving}
          label={customer ? 'Update customer' : 'Add customer'}
        />
      </form>
    </Modal>
  );
}
export function MeasurementForm({
  customerId,
  previous,
  onClose,
  onSaved,
}: {
  customerId?: string;
  previous?: Measurement;
  onClose: () => void;
  onSaved?: (m: Measurement) => void;
}) {
  const { data, customerById, save, toast } = useStore();
  const templates = data.settings[0]?.templates || defaultTemplates;
  const [cid, setCid] = useState(customerId || previous?.customerId || ''),
    [garment, setGarment] = useState(previous?.garmentType || 'Shirt'),
    [unit, setUnit] = useState<'in' | 'cm'>(previous?.unit || 'in'),
    [date, setDate] = useState(today()),
    [fields, setFields] = useState<MField[]>(
      previous?.fields.map((f) => ({ ...f })) ||
        templates[0].fields.map((f) => ({ ...f, value: '' })),
    ),
    [notes, setNotes] = useState(previous?.notes || '');
  const { saving, error, run } = useSubmit();
  const prior = data.measurements
    .filter((m) => m.customerId === cid && m.garmentType === garment)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  function chooseGarment(g: string) {
    setGarment(g);
    setFields(
      (templates.find((t) => t.garment === g) || defaultTemplates[0]).fields.map((f) => ({
        ...f,
        value: '',
      })),
    );
  }
  function update(i: number, patch: Partial<MField>) {
    setFields(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  }
  return (
    <Modal
      title={previous ? 'Revise measurements' : 'Take a perfect fit'}
      subtitle="Every save creates a new version. Previous measurements are never overwritten."
      onClose={onClose}
      wide
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            if (!data.customers.some((c) => c.id === cid)) throw new Error('Select a customer.');
            validateFields(fields);
            const m: Measurement = {
              ...base('MSR'),
              customerId: cid,
              garmentType: garment,
              unit,
              date,
              fields: fields.map((f) => ({ ...f, label: f.label.trim() })),
              notes,
              source: 'manual',
              ...(previous ? { previousId: previous.id } : {}),
            };
            await save('measurements', m);
            toast('Measurements saved as a new record');
            onSaved?.(m);
            onClose();
          });
        }}
      >
        <div className="form-body">
          <ErrorBox error={error} />
          <CustomerPicker value={cid} onChange={setCid} />
          <div className="form-grid three">
            <Field label="Garment">
              <select value={garment} onChange={(e) => chooseGarment(e.target.value)}>
                {templates.map((t) => (
                  <option key={t.garment}>{t.garment}</option>
                ))}
              </select>
            </Field>
            <Field label="Unit">
              <select value={unit} onChange={(e) => setUnit(e.target.value as 'in' | 'cm')}>
                <option value="in">Inches (in)</option>
                <option value="cm">Centimetres (cm)</option>
              </select>
            </Field>
            <Field label="Measurement date">
              <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </div>
          {prior.length > 0 && (
            <div className="copy-measure">
              <Copy size={18} />
              <select
                aria-label="Copy previous measurements"
                defaultValue=""
                onChange={(e) => {
                  const m = prior.find((m) => m.id === e.target.value);
                  if (m) {
                    setFields(m.fields.map((f) => ({ ...f })));
                    setUnit(m.unit);
                    setNotes(m.notes);
                    toast('Previous values copied. Review before saving.');
                  }
                }}
              >
                <option value="" disabled>
                  Copy a previous measurement…
                </option>
                {prior.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.date} · {m.garmentType} · {shortId(m.id)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="measurement-fields-head">
            <h3>
              <Ruler size={17} /> Measurements <small>({unit})</small>
            </h3>
            <span>Rename fields to suit the garment</span>
          </div>
          <div className="measurement-edit-grid">
            {fields.map((f, i) => (
              <div key={i} className="measurement-edit">
                <div>
                  <input
                    aria-label={`Field ${i + 1} name`}
                    className="field-name"
                    value={f.label}
                    maxLength={40}
                    onChange={(e) => update(i, { label: e.target.value })}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Remove ${f.label}`}
                    onClick={() => setFields(fields.filter((_, j) => i !== j))}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
                <div className="unit-input">
                  <input
                    aria-label={`${f.label} value`}
                    placeholder="0.0"
                    type="number"
                    step="0.125"
                    min="0.125"
                    max="1000"
                    required={f.required}
                    value={f.value}
                    onChange={(e) => update(i, { value: e.target.value })}
                  />
                  <span>{unit}</span>
                </div>
                <label className="check-label">
                  <input
                    type="checkbox"
                    checked={f.required}
                    onChange={(e) => update(i, { required: e.target.checked })}
                  />{' '}
                  Required
                </label>
              </div>
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={() =>
              setFields([
                ...fields,
                { label: `Custom ${fields.length + 1}`, value: '', required: false },
              ])
            }
          >
            <Plus size={16} />
            Add measurement field
          </Button>
          <Field label="Fit & stitching notes">
            <textarea
              rows={3}
              value={notes}
              maxLength={2000}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Slim fit, extra sleeve allowance…"
            />
          </Field>
        </div>
        <SaveFooter onClose={onClose} loading={saving} label="Save measurements" />
      </form>
    </Modal>
  );
}
export function TailorForm({ tailor, onClose }: { tailor?: Tailor; onClose: () => void }) {
  const { data, customerById, save, toast } = useStore();
  const [name, setName] = useState(tailor?.name || ''),
    [phone, setPhone] = useState(tailor?.phone || ''),
    [specialty, setSpecialty] = useState(tailor?.specialty || '');
  const { saving, error, run } = useSubmit();
  return (
    <Modal
      title={tailor ? 'Edit tailor' : 'Add a tailor'}
      subtitle="Your trusted people, one tap away."
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            if (!name.trim()) throw new Error('Enter the tailor’s name.');
            if (!validPhone(phone)) throw new Error('Enter a valid Indian mobile number.');
            if (data.tailors.some((t) => t.phone === phoneDigits(phone) && t.id !== tailor?.id))
              throw new Error('A tailor with this number already exists.');
            await save('tailors', {
              ...(tailor || base('TLR')),
              name: name.trim(),
              phone: phoneDigits(phone),
              specialty,
            });
            toast('Tailor saved');
            onClose();
          });
        }}
      >
        <div className="form-body">
          <ErrorBox error={error} />
          <Field label="Full name *">
            <input
              autoFocus
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Mobile number *">
            <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </Field>
          <Field label="Specialty">
            <input
              value={specialty}
              maxLength={150}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder="Shirts, suits, alterations…"
            />
          </Field>
        </div>
        <SaveFooter onClose={onClose} loading={saving} label="Save tailor" />
      </form>
    </Modal>
  );
}
export function OrderForm({
  order,
  customerId,
  measurementId,
  onClose,
}: {
  order?: Order;
  customerId?: string;
  measurementId?: string;
  onClose: () => void;
}) {
  const { data, customerById, save, toast } = useStore();
  const [cid, setCid] = useState(order?.customerId || customerId || ''),
    [mid, setMid] = useState(order?.measurementId || measurementId || ''),
    [tailor, setTailor] = useState(order?.tailorId || ''),
    [delivery, setDelivery] = useState(order?.deliveryDate || ''),
    [date, setDate] = useState(order?.orderDate.slice(0, 10) || today()),
    [status, setStatus] = useState(order?.status || 'New'),
    [instructions, setInstructions] = useState(order?.instructions || '');
  const { saving, error, run } = useSubmit();
  const measures = data.measurements
    .filter((m) => m.customerId === cid)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Modal
      title={order ? 'Order details' : 'Create an order'}
      subtitle="A clear handoff, from the first measurement to the final stitch."
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const measurement = measures.find((m) => m.id === mid);
            if (!measurement) throw new Error('Select saved measurements for this customer.');
            if (delivery < date) throw new Error('Delivery cannot be before the order date.');
            await save('orders', {
              ...(order || base('ORD')),
              customerId: cid,
              measurementId: mid,
              garmentType: measurement.garmentType,
              tailorId: tailor,
              orderDate: date,
              deliveryDate: delivery,
              status,
              instructions,
            });
            toast(order ? 'Order updated' : 'Order created');
            onClose();
          });
        }}
      >
        <div className="form-body">
          <ErrorBox error={error} />
          <CustomerPicker
            value={cid}
            onChange={(id) => {
              setCid(id);
              setMid('');
            }}
          />
          <Field
            label="Measurement record *"
            hint={
              !measures.length
                ? 'Add measurements for this customer first.'
                : 'The exact measurement version is attached to this order.'
            }
          >
            <select required value={mid} onChange={(e) => setMid(e.target.value)}>
              <option value="">Select measurements</option>
              {measures.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.garmentType} · {m.date} · {shortId(m.id)}
                </option>
              ))}
            </select>
          </Field>
          <div className="form-grid">
            <Field label="Order date">
              <input required type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Expected delivery *">
              <input
                required
                type="date"
                min={date}
                value={delivery}
                onChange={(e) => setDelivery(e.target.value)}
              />
            </Field>
          </div>
          <div className="form-grid">
            <Field label="Assigned tailor">
              <select value={tailor} onChange={(e) => setTailor(e.target.value)}>
                <option value="">Unassigned</option>
                {data.tailors.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Order status">
              <select value={status} onChange={(e) => setStatus(e.target.value as Order['status'])}>
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Special instructions">
            <textarea
              maxLength={2000}
              rows={3}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </Field>
        </div>
        <SaveFooter
          onClose={onClose}
          loading={saving}
          label={order ? 'Update order' : 'Create order'}
        />
      </form>
    </Modal>
  );
}
export function downloadBlob(blob: Blob, name: string) {
  if (nativeAndroid()) {
    void exportNativeFile(blob, name).catch((e) =>
      alert(`Export was not saved: ${(e as Error).message}`),
    );
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function ShareDialog({
  measurement,
  order,
  image,
  designInstructions,
  onClose,
}: {
  measurement?: Measurement;
  order?: Order;
  image?: Blob;
  designInstructions?: string;
  onClose: () => void;
}) {
  const { data, customerById, toast } = useStore();
  const [mid, setMid] = useState(measurement?.id || order?.measurementId || ''),
    [tid, setTid] = useState(order?.tailorId || ''),
    [error, setError] = useState(''),
    [measureSearch, setMeasureSearch] = useState('');
  const available = data.measurements
    .filter((m) =>
      `${customerById.get(m.customerId)?.name} ${customerById.get(m.customerId)?.phone} ${m.garmentType} ${shortId(m.id)}`
        .toLowerCase()
        .includes(measureSearch.toLowerCase()),
    )
    .slice(0, 100);
  const selected = data.measurements.find((m) => m.id === mid);
  if (selected && !available.some((m) => m.id === mid)) available.unshift(selected);
  const m = selected,
    c = customerById.get(m?.customerId || ''),
    tailor = data.tailors.find((t) => t.id === tid);
  const message =
    (m && c
      ? orderMessage(c, m, order)
      : 'Please prepare according to the attached clothing design.') +
    (designInstructions ? `\n\nDESIGN DETAILS\n${designInstructions.trim()}` : '');
  async function share(withImage: boolean) {
    setError('');
    try {
      if (image && withImage && nativeAndroid()) {
        await shareNativeDesign(image, message);
        toast('Android share sheet opened. Choose WhatsApp and your tailor.');
        return;
      }
      const files =
        image && withImage
          ? [new File([image], `KotaLabs-design-${today()}.png`, { type: 'image/png' })]
          : undefined;
      if (files && navigator.canShare?.({ files })) {
        await navigator.share({ files, text: message, title: 'Customer order details' });
        toast('Share sheet opened. Select WhatsApp and the tailor.');
      } else if (files) {
        downloadBlob(image!, 'KotaLabs-design.png');
        toast('Image downloaded. Attach it in WhatsApp after sending the message.');
      } else if (tailor) {
        window.open(
          `https://wa.me/91${tailor.phone}?text=${encodeURIComponent(message)}`,
          '_blank',
          'noopener,noreferrer',
        );
      } else throw new Error('Select a tailor for the WhatsApp message.');
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message);
    }
  }
  return (
    <Modal
      title="Send to tailor"
      subtitle="The right measurements. The right instructions. All together."
      onClose={onClose}
    >
      <div className="form-body">
        <ErrorBox error={error} />
        <Field label="Find measurements">
          <input
            aria-label="Search measurements for sharing"
            value={measureSearch}
            onChange={(e) => setMeasureSearch(e.target.value)}
            placeholder="Customer, mobile or garment…"
          />
        </Field>
        <Field label="Measurement record">
          <select value={mid} onChange={(e) => setMid(e.target.value)}>
            <option value="">Design only</option>
            {available.map((m) => (
              <option key={m.id} value={m.id}>
                {customerById.get(m.customerId || '')?.name} · {m.garmentType} · {m.date}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tailor">
          <select value={tid} onChange={(e) => setTid(e.target.value)}>
            <option value="">Choose a saved tailor</option>
            {data.tailors.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} · {t.phone}
              </option>
            ))}
          </select>
        </Field>
        {!data.tailors.length && (
          <p className="muted">Add a contact in Tailors to open a direct WhatsApp conversation.</p>
        )}
        <pre className="message-preview">{message}</pre>
        {image && (
          <div className="attachment">
            <FileImage size={21} />
            <span>
              Clothing design.png<small>PNG image · ready to attach</small>
            </span>
            <ShieldCheck size={18} />
          </div>
        )}
        <p className="help-text">
          Native sharing lets you choose WhatsApp and the recipient. Browsers cannot preselect a
          contact for image attachments. Confirm delivery in WhatsApp, then update the order status.
        </p>
        <Button className="full" onClick={() => void share(false)}>
          <MessageCircle size={18} />
          Open WhatsApp message
        </Button>
        {image && (
          <Button className="full" variant="secondary" onClick={() => void share(true)}>
            <Share2 size={18} />
            Share image + message
          </Button>
        )}
        <Button
          className="full"
          variant="ghost"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(message);
              toast('Message copied');
            } catch {
              setError('Clipboard unavailable. Select and copy the preview text.');
            }
          }}
        >
          <Copy size={16} />
          Copy message
        </Button>
      </div>
    </Modal>
  );
}
