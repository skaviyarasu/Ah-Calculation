import React from 'react';
import type { JobCardStatus } from '../../lib/vehicleService/index.ts';
import { STATUS_LABEL } from '../../lib/vehicleService/index.ts';

export const field = 'genie-field';

const STATUS_CLASS: Record<JobCardStatus, string> = {
  open: 'border-genie-info-border bg-genie-info-bg text-genie-info-fg',
  completed: 'border-genie-warning-border bg-[#fff6e5] text-genie-warning-fg',
  closed: 'border-genie-success-border bg-genie-success-bg text-genie-success-fg',
};

export function StatusPill({ status }: { status: JobCardStatus }) {
  return <span className={`genie-pill ${STATUS_CLASS[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function ErrorBox({ message }: { message: string | null }) {
  if (!message) return null;
  return <div className="rounded-genie-md border border-[rgba(211,47,47,0.4)] bg-[#fdecec] px-4 py-3 text-sm text-genie-danger-fg">{message}</div>;
}

export function Field({ label, children, className = 'basis-56' }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 ${className}`}>
      <span className="genie-label">{label}</span>
      {children}
    </label>
  );
}

export function LinkButton({ children, onClick, disabled, danger }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`mr-3 underline-offset-2 hover:underline disabled:opacity-40 ${danger ? 'text-genie-danger-fg' : 'text-genie-primary'}`}
    >
      {children}
    </button>
  );
}

export const formatDateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : '—');

/** ISO string -> value for <input type="datetime-local"> (local time). */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> value -> ISO string (null when empty). */
export const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : String(e));
