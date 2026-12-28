// KAN-256: Admin Studio → Users → Manage → Account. Disable (anyone but yourself: no sign-in, roles removed and kept,
// history keeps the name), Enable (sign-in and roles back), Delete (only when the account was never used).
import React, { useEffect, useState } from 'react';
import { ConfirmButton, KindNotice, errorText } from '../vehicleService/ui.tsx';
import { usageText } from '../../../supabase/functions/admin-manage-user/check.ts';

export interface ManageAccountApi {
  disable(userId: string): Promise<unknown>;
  enable(userId: string): Promise<unknown>;
  remove(userId: string): Promise<unknown>;
  usage(userId: string): Promise<{ record: string; n: number }[]>;
}

export type DisabledInfo = { disabled_at: string | null; disabled_roles: string[] } | null;

export default function ManageAccount({
  api,
  userId,
  userLabel,
  disabled,
  isSelf,
  onChanged,
}: {
  api: ManageAccountApi;
  userId: string;
  userLabel: string;
  disabled: DisabledInfo;
  isSelf: boolean;
  onChanged: (message: string) => unknown;
}) {
  const [usage, setUsage] = useState<{ record: string; n: number }[] | null>(null);
  const [usageError, setUsageError] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isSelf) return;
    let cancelled = false;
    api
      .usage(userId)
      .then((u) => !cancelled && setUsage(u))
      .catch((e) => !cancelled && setUsageError(errorText(e)));
    return () => {
      cancelled = true;
    };
  }, [api, userId, isSelf]);

  async function run(fn: () => Promise<unknown>, message: string) {
    setBusy(true);
    setError('');
    try {
      await fn();
      await onChanged(message);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-blue-100 pt-3">
      <span className="text-xs font-semibold uppercase tracking-wide text-blue-800">Account</span>
      {isSelf ? (
        <p className="text-sm text-genie-text-secondary">This is your own account. Another administrator can disable it.</p>
      ) : (
        <>
          {disabled ? (
            <KindNotice
              title={`Disabled${disabled.disabled_at ? ` on ${new Date(disabled.disabled_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}: ${userLabel} cannot sign in.`}
              next={disabled.disabled_roles.length ? `Enable gives back: ${disabled.disabled_roles.join(', ')}.` : 'They had no roles; give roles after enabling.'}
            />
          ) : (
            <p className="text-sm text-genie-text-secondary">Disable blocks sign-in and removes the roles at once. Their history keeps their name. You can enable them again.</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {disabled ? (
              <ConfirmButton
                disabled={busy}
                question={`Enable ${userLabel}? They can sign in again with their roles back.`}
                confirmLabel="Enable"
                onConfirm={() => run(() => api.enable(userId), `${userLabel} is enabled and can sign in again.`)}
              >
                Enable user
              </ConfirmButton>
            ) : (
              <ConfirmButton
                disabled={busy}
                question={`Disable ${userLabel}? They cannot sign in and lose their roles now.`}
                confirmLabel="Disable"
                onConfirm={() => run(() => api.disable(userId), `${userLabel} is disabled.`)}
              >
                Disable user
              </ConfirmButton>
            )}
            {usage && usage.length === 0 && (
              <ConfirmButton
                className="genie-btn-secondary text-genie-danger-fg"
                disabled={busy}
                question={`Delete ${userLabel} for good? This cannot be undone.`}
                confirmLabel="Delete"
                onConfirm={() => run(() => api.remove(userId), `${userLabel} is deleted.`)}
              >
                Delete user
              </ConfirmButton>
            )}
          </div>
          {usage === null && !usageError && <p className="text-xs text-genie-text-secondary">Checking whether the account can be deleted…</p>}
          {usage && usage.length > 0 && (
            <p className="text-xs text-genie-text-secondary">
              Cannot be deleted: the account has records ({usageText(usage)}).{disabled ? '' : ' Disable it instead.'}
            </p>
          )}
          {usage && usage.length === 0 && <p className="text-xs text-genie-text-secondary">Never used, so it can be deleted.</p>}
          {usageError && <p className="text-xs text-genie-text-secondary">Delete is not available yet ({usageError}).</p>}
          {error && <KindNotice title="Not done">{error}</KindNotice>}
        </>
      )}
    </div>
  );
}
