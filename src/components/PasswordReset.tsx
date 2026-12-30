import React, { useRef, useState } from 'react';
import wordmark from '../assets/genie/genie-wordmark-reversed.png';
import type { ResetLink, ResetNotice } from '../lib/passwordReset.ts';
import { LINK_EXPIRED, newPasswordProblem, saveProblem, sendProblem } from '../lib/passwordReset.ts';
import { KindNotice, errorText } from './vehicleService/ui.tsx';

export interface PasswordResetApi {
  sendPasswordReset(email: string): Promise<unknown>;
  /** Uses the one-time code of the email link: signs the person in. */
  openResetLink(code: string): Promise<unknown>;
  setNewPassword(password: string): Promise<unknown>;
}

/** Genie look of the pages before signing in; phone first: one column, 56 px main button (NFR-APP-008, 009). */
export function SignInFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-genie-app p-4 font-body text-genie-text">
      <div className="w-full max-w-md overflow-hidden rounded-genie-lg border border-genie-border bg-genie-surface">
        <div className="bg-genie-primary px-6 py-5">
          <img src={wordmark} alt="Genie" className="h-8 w-auto" />
        </div>
        <div className="flex flex-col gap-4 p-6">{children}</div>
      </div>
    </div>
  );
}

const Heading = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="leading-[1.4]">
    <h1 className="text-[22px] font-semibold text-genie-text">{title}</h1>
    <p className="text-sm text-genie-text-secondary">{children}</p>
  </div>
);
const Notice = ({ notice }: { notice: ResetNotice | null }) => notice && <KindNotice title={notice.title} next={notice.next}>{notice.why}</KindNotice>;
const MAIN = 'genie-btn-primary h-14 w-full lg:h-12';
const SECOND = 'genie-btn-secondary h-14 w-full lg:h-12';

/** Ask for the email. Says the same whether the account exists or not, so nobody can find out who has one. */
export function ForgotPassword({ api, initialEmail = '', initialSent = false, onBack }: { api: PasswordResetApi; initialEmail?: string; initialSent?: boolean; onBack: () => void }) {
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(initialSent);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ResetNotice | null>(null);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return setProblem({ title: 'Your email is needed', next: 'Next: type the email you sign in with.' });
    setBusy(true);
    setProblem(null);
    try {
      await api.sendPasswordReset(email.trim());
      setSent(true);
    } catch (err) {
      setProblem(sendProblem(errorText(err)));
    }
    setBusy(false);
  };
  if (sent)
    return (
      <>
        <Heading title="Look in your email">
          If <span className="break-all font-semibold">{email.trim()}</span> has a Genie account, an email is on its way.
        </Heading>
        <ol className="list-decimal pl-5 text-sm leading-[1.6]">
          <li>Open the newest email from Genie. Look in the spam folder too.</li>
          <li>Tap the link and choose a new password.</li>
          <li>Sign in with the new password.</li>
        </ol>
        <p className="text-xs leading-[1.4] text-genie-text-secondary">Nothing after 10 minutes? Ask your administrator to reset your password.</p>
        <button type="button" className={MAIN} onClick={onBack}>
          Back to sign in
        </button>
        <button type="button" className={SECOND} onClick={() => setSent(false)}>
          Send again
        </button>
      </>
    );
  return (
    <>
      <Heading title="Forgot password">Type the email you sign in with. We send you a link to choose a new password.</Heading>
      <Notice notice={problem} />
      <form onSubmit={send} className="flex flex-col gap-4" noValidate>
        <label className="flex flex-col gap-1">
          <span className="genie-label">Type your email</span>
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="genie-field" autoFocus />
        </label>
        <button type="submit" disabled={busy} className={MAIN}>
          {busy ? 'Sending…' : 'Send the email'}
        </button>
        <button type="button" className={SECOND} onClick={onBack}>
          Back to sign in
        </button>
      </form>
    </>
  );
}

/** Opened from the email link: choose the new password. */
export function NewPassword({ api, link, canAskAgain, onAskAgain, onCancel, onDone, initialDone = false }: { api: PasswordResetApi; link: ResetLink; canAskAgain: boolean; onAskAgain: () => void; onCancel: () => void; onDone: () => void; initialDone?: boolean }) {
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(initialDone);
  const [over, setOver] = useState(link.kind === 'expired');
  const [problem, setProblem] = useState<ResetNotice | null>(link.kind === 'expired' ? LINK_EXPIRED : null);
  // The code works once: after it is used, a second try only saves the password.
  const opened = useRef(link.kind === 'session');
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const wrong = newPasswordProblem(password, again);
    if (wrong) return setProblem({ title: 'Not saved yet', next: wrong });
    setBusy(true);
    setProblem(null);
    try {
      if (!opened.current && link.kind === 'code') await api.openResetLink(link.code);
      opened.current = true;
      await api.setNewPassword(password);
      setSaved(true);
    } catch (err) {
      const p = saveProblem(errorText(err));
      setProblem(p);
      if (p.linkOver) setOver(true);
    }
    setBusy(false);
  };
  if (saved)
    return (
      <>
        <Heading title="New password saved">You are signed in here. In the installed Genie app, sign in with your new password.</Heading>
        <button type="button" className={MAIN} onClick={onDone}>
          Open Genie
        </button>
      </>
    );
  if (over)
    return (
      <>
        <Heading title="Choose a new password">The link from your email could not be used.</Heading>
        <Notice notice={canAskAgain ? problem : { ...LINK_EXPIRED, next: 'Next: ask your administrator to reset your password.' }} />
        {canAskAgain && (
          <button type="button" className={MAIN} onClick={onAskAgain}>
            Ask for a new email
          </button>
        )}
        <button type="button" className={SECOND} onClick={onCancel}>
          Back to sign in
        </button>
      </>
    );
  const input = (label: string, value: string, set: (v: string) => void) => (
    <label className="flex flex-col gap-1">
      <span className="genie-label">{label}</span>
      <input type={show ? 'text' : 'password'} autoComplete="new-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={(e) => set(e.target.value)} className="genie-field" />
    </label>
  );
  return (
    <>
      <Heading title="Choose a new password">At least 8 characters. Your old password stops working.</Heading>
      <Notice notice={problem} />
      <form onSubmit={save} className="flex flex-col gap-4" noValidate>
        {input('New password', password, setPassword)}
        {input('Type it again', again, setAgain)}
        <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm text-genie-text">
          <input type="checkbox" className="h-5 w-5" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Show password
        </label>
        <button type="submit" disabled={busy} className={MAIN}>
          {busy ? 'Saving…' : 'Save new password'}
        </button>
        <button type="button" className={SECOND} disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </form>
    </>
  );
}
