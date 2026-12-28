// KAN-254: Admin Studio → Users → Manage → Reset password. The administrator sets a new password and gives it
// to the user in person (like Register User). Asks first in place (ConfirmButton, no browser pop-ups).
import React, { useState } from 'react';
import { ConfirmButton, KindNotice, errorText } from '../vehicleService/ui.tsx';
import { MIN_PASSWORD, checkRequest } from '../../../supabase/functions/admin-set-password/check.ts';

export interface ResetPasswordApi {
  setPassword(userId: string, password: string): Promise<unknown>;
}

export default function ResetPassword({ api, userId, userLabel, initialOpen = false }: { api: ResetPasswordApi; userId: string; userLabel: string; /** UI audit */ initialOpen?: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const checked = checkRequest({ userId, password });
  const problem = !password ? '' : !checked.ok ? checked.error : again && again !== password ? 'The two passwords do not match.' : '';
  const ready = checked.ok && again === password && !saving;

  const close = () => {
    setOpen(false);
    setPassword('');
    setAgain('');
    setShow(false);
    setError('');
  };

  async function save() {
    setSaving(true);
    setError('');
    try {
      await api.setPassword(userId, password);
      close();
      setDone(`Password reset for ${userLabel}. Give them the new password in person; they sign in with it now.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-blue-100 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-blue-800">Password</span>
        {!open && (
          <button
            type="button"
            className="genie-btn-secondary"
            onClick={() => {
              setDone('');
              setOpen(true);
            }}
          >
            Reset password
          </button>
        )}
      </div>
      {done && <p className="text-sm text-genie-success-fg">{done}</p>}
      {open && (
        <div className="space-y-3 rounded-genie-md border border-genie-border bg-genie-surface p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-medium text-genie-text">
              New password
              <input
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                className="genie-field mt-1 w-full"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={`At least ${MIN_PASSWORD} characters`}
              />
            </label>
            <label className="block text-sm font-medium text-genie-text">
              Type it again
              <input
                type={show ? 'text' : 'password'}
                autoComplete="new-password"
                className="genie-field mt-1 w-full"
                value={again}
                onChange={(e) => setAgain(e.target.value)}
              />
            </label>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-genie-text-secondary">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
            Show passwords
          </label>
          {problem && <p className="text-sm text-genie-warning-fg">{problem}</p>}
          {error && <KindNotice title="Password not reset">{error}</KindNotice>}
          <div className="flex flex-wrap gap-2">
            <ConfirmButton
              className="genie-btn-primary"
              disabled={!ready}
              question={`Reset the password for ${userLabel}? Their old password stops working.`}
              confirmLabel={saving ? 'Resetting…' : 'Reset password'}
              onConfirm={save}
            >
              {saving ? 'Resetting…' : 'Set new password'}
            </ConfirmButton>
            <button type="button" className="genie-btn-secondary" disabled={saving} onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
