/* eslint-disable @next/next/no-img-element */
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';

type AuthMode = 'signin' | 'activate' | 'reset';

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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

      const { data: inviteCheck, error: rpcErr } = await supabase.rpc('check_staff_invitation', {
        p_email: cleanEmail,
      });

      if (rpcErr) {
        setError(rpcErr.message);
        setLoading(false);
        return;
      }

      const check = inviteCheck as { invited?: boolean } | null;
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
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-major via-major to-[#1D263E] px-4 py-8">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-white/15 bg-white shadow-2xl">
        {/* Crisp Brand Header Strip */}
        <div className="border-b-4 border-minor bg-white px-6 pt-7 pb-5 text-center">
          <img
            src="/ethswitch-logo.png"
            alt="EthSwitch Logo"
            className="mx-auto h-14 w-auto object-contain"
          />
          <h1 className="mt-3 text-xl font-extrabold tracking-tight text-major">
            EthSwitch <span className="text-minor">FieldForce</span>
          </h1>
          <p className="mt-1 text-xs text-slate-500 sm:text-sm">
            {mode === 'signin'
              ? 'Sign in with your authorized staff email.'
              : mode === 'activate'
              ? 'First time here? Set a password for your authorized email.'
              : 'Enter your staff email to receive a password reset link.'}
          </p>
        </div>

        <div className="p-6">
          {/* Mode Switcher */}
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-major-soft p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfo(null);
              }}
              className={`min-h-[40px] rounded-lg py-2 transition ${
                mode === 'signin'
                  ? 'bg-major text-white shadow-sm'
                  : 'text-major hover:bg-white/70'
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
              className={`min-h-[40px] rounded-lg py-2 transition ${
                mode === 'activate'
                  ? 'bg-minor text-white shadow-sm'
                  : 'text-major hover:bg-white/70'
              }`}
            >
              First-Time Activation
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {/* Email Input */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                Staff Email
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3 pl-9 text-sm text-major focus:border-minor focus:outline-none"
                  placeholder="name@ethswitch.com"
                />
              </div>
            </div>

            {/* Password Input with Show / Hide Eye Toggle */}
            {mode !== 'reset' && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  {mode === 'activate' ? 'Create Password (min 8 chars)' : 'Password'}
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={mode === 'activate' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-12 pl-9 text-sm text-major focus:border-minor focus:outline-none"
                    placeholder="Enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    title={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-major-soft hover:text-major"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            {/* Confirm Password Input with Show / Hide Eye Toggle */}
            {mode === 'activate' && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Confirm Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-12 pl-9 text-sm text-major focus:border-minor focus:outline-none"
                    placeholder="Re-enter your password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    title={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-major-soft hover:text-major"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-minor/30 bg-minor-soft p-3 text-xs font-semibold text-minor-dark">
                {error}
              </div>
            )}

            {info && (
              <div className="rounded-xl border border-major/20 bg-major-soft p-3 text-xs font-semibold text-major">
                {info}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="min-h-[48px] w-full rounded-xl bg-minor py-3 text-sm font-bold text-white shadow-sm transition hover:bg-minor-dark disabled:opacity-50"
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
              className="text-xs font-semibold text-major hover:text-minor hover:underline"
            >
              {mode === 'reset' ? '← Back to Sign In' : 'Forgot your password?'}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}