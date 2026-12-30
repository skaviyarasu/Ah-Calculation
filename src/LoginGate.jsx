import React, { useEffect, useState } from 'react';
import { auth, supabase, inventory } from './lib/supabase';
import wordmark from './assets/genie/genie-wordmark-reversed.png';
import { KindNotice } from './components/vehicleService/ui.tsx';
import { installHelpNotice, useInstallPrompt } from './lib/installPrompt.ts';
import { signInProblem } from './lib/signInProblem.ts';

export default function LoginGate({ children }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true); // Start with loading true
  
  // Form states
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Sign-in problem shown on the page, not in a pop-up (NFR-APP-009 rules 9 and 11, KAN-107).
  const [problem, setProblem] = useState(null);
  // KAN-119: install from the sign-in screen too (Android Chrome offers it before anyone signs in).
  const { canInstall, help: installHelp, install } = useInstallPrompt();
  const [installSteps, setInstallSteps] = useState(null);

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
      setProblem(signInProblem(error.message));
    }
    setSubmitting(false);
  }

  // Genie look (Figma Cell-Grouping-UI); phone first: one column, 56 px main button (NFR-APP-008, 009).
  const frame = (content) => (
    <div className="flex min-h-screen items-center justify-center bg-genie-app p-4 font-body text-genie-text">
      <div className="w-full max-w-md overflow-hidden rounded-genie-lg border border-genie-border bg-genie-surface">
        <div className="bg-genie-primary px-6 py-5">
          <img src={wordmark} alt="Genie" className="h-8 w-auto" />
        </div>
        <div className="flex flex-col gap-4 p-6">{content}</div>
      </div>
    </div>
  );

  // Show loading spinner while checking authentication
  if (loading) {
    return frame(
      <div role="status" className="flex items-center gap-3 leading-[1.4]">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-genie-border border-t-genie-primary" aria-hidden="true" />
        <span className="text-base text-genie-text">Checking your sign-in…</span>
      </div>,
    );
  }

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