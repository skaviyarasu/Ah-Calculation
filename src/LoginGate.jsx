import React, { useEffect, useState } from 'react';
import { auth, supabase, inventory } from './lib/supabase';
import { KindNotice } from './components/vehicleService/ui.tsx';
import { installHelpNotice, useInstallPrompt } from './lib/installPrompt.ts';
import { signInProblem } from './lib/signInProblem.ts';
import { readResetLink } from './lib/passwordReset.ts';
import { ForgotPassword, NewPassword, SignInFrame } from './components/PasswordReset.tsx';

/** "Forgot password?" is shown only once Supabase can send email to the team (own email sender set up). */
const RESET_EMAIL_ON = import.meta.env.VITE_PASSWORD_RESET_EMAIL === 'on';
/** Read before Supabase clears the address (it does so after its first request). */
const openedWith = readResetLink(window.location.hash);

export default function LoginGate({ children }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true); // Start with loading true
  
  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [resetLink, setResetLink] = useState(openedWith);
  // Sign-in problem shown on the page, not in a pop-up (NFR-APP-009 rules 9 and 11, KAN-107).
  const [problem, setProblem] = useState(null);
  // KAN-119: install from the sign-in screen too (Android Chrome offers it before anyone signs in).
  const { canInstall, help: installHelp, install } = useInstallPrompt();
  const [installSteps, setInstallSteps] = useState(null);

  // The email link, also when Genie is already open in this tab. The code does not stay in the address or history.
  useEffect(() => {
    const read = () => {
      const link = readResetLink(window.location.hash);
      if (!link) return;
      setResetLink(link);
      if (link.kind !== 'session') window.history.replaceState(null, '', window.location.pathname + window.location.search);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  // Initialize Supabase authentication
useEffect(() => {
    // Check if Supabase is properly configured
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    
    if (!supabaseUrl || !supabaseAnonKey || supabaseUrl.includes('placeholder')) {
      console.error('Supabase not configured. Please set environment variables.');
      setLoading(false);
      return;
    }

    // Clear old auth state if URL changed (one-time cleanup)
    const currentUrlPattern = supabaseUrl.replace(/https?:\/\//, '').replace(/\/$/, '')
    
    // Clear any localStorage keys that don't match current URL
    const storageKeys = Object.keys(localStorage)
    storageKeys.forEach(key => {
      if (key.includes('supabase') && key.includes('supabase.co') && !key.includes(currentUrlPattern)) {
        localStorage.removeItem(key)
      }
    })
    // Clear sessionStorage too
    const sessionKeys = Object.keys(sessionStorage)
    sessionKeys.forEach(key => {
      if (key.includes('supabase') && key.includes('supabase.co') && !key.includes(currentUrlPattern)) {
        sessionStorage.removeItem(key)
      }
    })

    // Get initial session
    supabase.auth.getSession().then(async ({ data: { session }, error }) => {
      if (error) {
        console.error('Session error:', error);
        // If error is due to old URL or network issues, clear and retry
        if (error.message?.includes('ERR_NAME_NOT_RESOLVED') || error.message?.includes('Failed to fetch')) {
          console.log('🔄 Clearing auth state due to connection error')
          await supabase.auth.signOut()
        }
      }
      setIsAuthenticated(!!session);
      setCurrentUser(session?.user ?? null);
      setLoading(false);
    }).catch((error) => {
      console.error('Failed to get session:', error);
      // Clear auth state on connection errors
      if (error.message?.includes('ERR_NAME_NOT_RESOLVED') || error.message?.includes('Failed to fetch')) {
        supabase.auth.signOut().catch(() => {})
      }
      setLoading(false);
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      setIsAuthenticated(!!session);
      setCurrentUser(session?.user ?? null);
      setLoading(false);
    });

    return () => subscription?.unsubscribe();
}, []);

  async function handleLogin(e) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setProblem({ title: 'Email and password are both needed', next: 'Next: type your email and your password, then tap Sign in.' });
      return;
    }

    setProblem(null);
    setSubmitting(true);
    try {
      await auth.signIn(email.trim(), password);
      // Success handled by auth state change listener
    } catch (error) {
      console.error('Login error:', error);
      setProblem(signInProblem(error.message, RESET_EMAIL_ON));
    }
    setSubmitting(false);
  }

  const frame = (content) => <SignInFrame>{content}</SignInFrame>;

  // Before the signed-in check: the code signs the person in before the new password is saved.
  if (resetLink) {
    const close = () => setResetLink(null);
    const leave = async () => {
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      close();
    };
    return frame(
      <NewPassword
        key={resetLink.code ?? resetLink.kind}
        api={auth}
        link={resetLink}
        canAskAgain={RESET_EMAIL_ON}
        onDone={close}
        onCancel={resetLink.kind === 'expired' ? close : leave}
        onAskAgain={() => {
          setForgot(true);
          close();
        }}
      />,
    );
  }

  // Show loading spinner while checking authentication
  if (loading) {
    return frame(
      <div role="status" className="flex items-center gap-3 leading-[1.4]">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-genie-border border-t-genie-primary" aria-hidden="true" />
        <span className="text-base text-genie-text">Checking your sign-in…</span>
      </div>,
    );
  }

  if (!isAuthenticated && forgot) return frame(<ForgotPassword api={auth} initialEmail={email} onBack={() => setForgot(false)} />);

  if (!isAuthenticated) {
    return frame(
      <>
        <div className="leading-[1.4]">
          <h1 className="text-[22px] font-semibold text-genie-text">Sign in</h1>
          <p className="text-sm text-genie-text-secondary">Use the email and password your administrator gave you.</p>
        </div>
        {problem && (
          <KindNotice title={problem.title} next={problem.next}>
            {problem.why}
          </KindNotice>
        )}
        <form onSubmit={handleLogin} className="flex flex-col gap-4" noValidate>
          <label className="flex flex-col gap-1">
            <span className="genie-label">Type your email</span>
            <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="genie-field" required autoFocus />
          </label>
          <label className="flex flex-col gap-1">
            <span className="genie-label">Type your password</span>
            <input type={showPassword ? 'text' : 'password'} autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} className="genie-field" required />
          </label>
          <label className="flex min-h-12 cursor-pointer items-center gap-3 text-sm text-genie-text">
            <input type="checkbox" className="h-5 w-5" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
            Show password
          </label>
          <button type="submit" disabled={submitting} className="genie-btn-primary h-14 w-full lg:h-12">
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
          {RESET_EMAIL_ON && (
            <button
              type="button"
              className="genie-btn-secondary h-14 w-full lg:h-12"
              onClick={() => {
                setProblem(null);
                setForgot(true);
              }}
            >
              Forgot password?
            </button>
          )}
        </form>
        <p className="text-xs leading-[1.4] text-genie-text-secondary">Accounts are created by an administrator. Ask your administrator if you need access.</p>
        {canInstall && (
          <button
            type="button"
            className="genie-btn-secondary h-14 w-full lg:h-12"
            onClick={() => (installHelp ? setInstallSteps(installHelpNotice(installHelp)) : install())}
          >
            Install app
          </button>
        )}
        {installSteps && <KindNotice title={installSteps.title} next={installSteps.next} />}
      </>,
    );
  }

  // Authenticated: the app shell (Genie sidebar) shows the user and Sign out.
  return <>{children}</>;
}