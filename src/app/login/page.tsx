/* eslint-disable @next/next/no-img-element */
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';

type AuthMode = 'signin' | 'activate' | 'reset';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Auto-fill if the rep opened a BD Manager activation link
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const m = params.get('mode');
    const e = params.get('email');
    if (m === 'activate') setMode('activate');
    if (e) setEmail(e);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);

    const supabase = createClient();
    const cleanEmail = email.trim().toLowerCase();

    if (mode === 'signin') {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }

      router.push('/dashboard');
      router.refresh();
      return;
    }

    if (mode === 'activate') {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        setLoading(false);
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        setLoading(false);
        return;
      }

      // Check that the BD Manager authorized this staff email
      const { data: inviteCheck, error: rpcErr } = await supabase.rpc('check_staff_invitation', {
        p_email: cleanEmail,
      });

      if (rpcErr) {
        setError(rpcErr.message);
        setLoading(false);
        return;
      }

      const check = inviteCheck as { invited?: boolean; status?: string } | null;
      if (!check?.invited) {
        setError(
          'This email is not registered in EthSwitch FieldForce yet. Ask your BD Manager to authorize your email under Team Control.'
        );
        setLoading(false);
        return;
      }

      const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/dashboard`,
        },
      });

      if (signUpErr) {
        setError(signUpErr.message);
        setLoading(false);
        return;
      }

      if (signUpData.session) {
        router.push('/dashboard');
        router.refresh();
        return;
      }

      setInfo(
        'Account created! Check your email inbox for the confirmation link, then return here and Sign In.'
      );
      setMode('signin');
      setPassword('');
      setConfirmPassword('');
      setLoading(false);
      return;
    }

    // Reset Password
    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/dashboard`,
    });
    if (resetErr) {
      setError(resetErr.message);
    } else {
      setInfo('Password reset link sent. Check your email inbox.');
    }
    setLoading(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 border-t-4 border-t-minor bg-white p-8 shadow-md">
        <div className="flex flex-col items-center text-center">
          <img
            src="/ethswitch-logo.png"
            alt="EthSwitch Logo"
            className="h-16 w-auto object-contain"
          />
          <h1 className="mt-4 text-xl font-bold text-major">EthQR FieldForce Portal</h1>
          <p className="mt-1 text-sm text-slate-600">
            {mode === 'signin'
              ? 'Sign in with your authorized staff email.'
              : mode === 'activate'
              ? 'First time here? Create a password for your authorized email.'
              : 'Enter your staff email to receive a password reset link.'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="mt-5 grid grid-cols-2 gap-1 rounded-lg bg-major-soft p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setError(null);
              setInfo(null);
            }}
            className={`rounded-md py-2 transition ${
              mode === 'signin' ? 'bg-major text-white' : 'text-major hover:bg-white/60'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('activate');
              setError(null);
              setInfo(null);
            }}
            className={`rounded-md py-2 transition ${
              mode === 'activate' ? 'bg-minor text-white' : 'text-major hover:bg-white/60'
            }`}
          >
            First-Time Activation
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-sm font-medium text-major">Staff Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-minor focus:outline-none"
              placeholder="name@ethswitch.com"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <label className="block text-sm font-medium text-major">
                {mode === 'activate' ? 'Create Password (min 8 chars)' : 'Password'}
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-minor focus:outline-none"
                placeholder="••••••••"
              />
            </div>
          )}

          {mode === 'activate' && (
            <div>
              <label className="block text-sm font-medium text-major">Confirm Password</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-minor focus:outline-none"
                placeholder="••••••••"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-minor-soft p-3 text-sm font-medium text-minor-dark">
              {error}
            </div>
          )}

          {info && (
            <div className="rounded-lg bg-major-soft p-3 text-sm font-medium text-major">
              {info}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-major py-2.5 text-sm font-semibold text-white hover:bg-major-dark disabled:opacity-50"
          >
            {loading
              ? 'Please wait...'
              : mode === 'signin'
              ? 'Sign In'
              : mode === 'activate'
              ? 'Activate My Staff Account'
              : 'Send Password Reset Email'}
          </button>
        </form>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'reset' ? 'signin' : 'reset');
              setError(null);
              setInfo(null);
            }}
            className="text-xs font-semibold text-minor-dark hover:underline"
          >
            {mode === 'reset' ? '← Back to Sign In' : 'Forgot your password?'}
          </button>
        </div>
      </div>
    </main>
  );
}