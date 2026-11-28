import { useEffect, useId, useRef, useState } from 'react';
import { Search, Check, X } from 'lucide-react';
import { useStore } from '../store';
import { Avatar } from './ui';
/** Bounded DOM output for workspaces with 20,000+ locally indexed customer records. */
export default function CustomerPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (id: string) => void;
}) {
  const { data, customerById } = useStore();
  const [term, setTerm] = useState(''),
    [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    id = useId();
  const selected = customerById.get(value);
  const matches = data.customers
    .filter((c) => `${c.name} ${c.phone} ${c.id}`.toLowerCase().includes(term.toLowerCase()))
    .slice(0, 40);
  useEffect(() => {
    const listener = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', listener);
    return () => document.removeEventListener('mousedown', listener);
  }, []);
  function choose(cid: string) {
    onChange(cid);
    setTerm('');
    setOpen(false);
  }
  return (
    <div className="field customer-picker" ref={root}>
      <label htmlFor={id}>Customer *</label>
      <div className="picker-input">
        <Search size={16} />
        <input
          id={id}
          type="text"
          required={!selected}
          autoComplete="off"
          value={selected ? `${selected.name} · ${selected.phone}` : term}
          placeholder="Find a customer by name or mobile…"
          onFocus={(e) => {
            e.currentTarget.select();
            setOpen(true);
          }}
          onChange={(e) => {
            setTerm(e.target.value);
            if (selected) onChange('');
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
            if (e.key === 'Enter' && open) {
              e.preventDefault();
              if (matches[0]) choose(matches[0].id);
            }
          }}
        />
        {selected && (
          <button
            className="icon-btn"
            type="button"
            aria-label="Clear selected customer"
            onClick={() => {
              onChange('');
              setTerm('');
              setOpen(true);
            }}
          >
            <X size={15} />
          </button>
        )}
      </div>
      {open && (
        <div className="picker-results">
          <div className="dropdown-label">
            {term ? 'MATCHING CUSTOMERS' : 'SELECT A CUSTOMER'} · SHOWING UP TO 40
          </div>
          {matches.map((c, i) => (
            <button key={c.id} type="button" onClick={() => choose(c.id)}>
              <Avatar name={c.name} index={i} small />
              <span>
                <b>{c.name}</b>
                <small>
                  {c.phone} · {c.id}
                </small>
              </span>
              {value === c.id && <Check size={15} />}
            </button>
          ))}
          {!matches.length && <p>No matching customer. Add them from Customers first.</p>}
        </div>
      )}
    </div>
  );
}
