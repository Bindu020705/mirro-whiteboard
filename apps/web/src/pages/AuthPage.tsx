import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2, Sparkles, Users, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { login, register, loading } = useAuthStore();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'register' && name.trim().length < 1) {
      setError('Please enter your full name.');
      return;
    }
    if (password.length < 8 && mode === 'register') {
      setError('Password must be at least 8 characters.');
      return;
    }
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(name.trim(), email.trim(), password);
      }
      navigate('/dashboard');
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="flex min-h-screen bg-[#F7F8FA]">
      {/* Left branding panel */}
      <div className="hidden w-1/2 flex-col justify-between bg-[#1E1F2E] p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#5557D9] text-lg font-bold">
            M
          </div>
          <span className="text-xl font-semibold tracking-tight">Mirro</span>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">
            Think together on an infinite canvas.
          </h1>
          <p className="text-base text-slate-300">
            Real-time CRDT collaboration, offline editing with automatic merge, version history,
            and an AI facilitator that organizes ideas and draws editable diagrams.
          </p>

          <div className="space-y-4 pt-4">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-white/10 p-2">
                <Users className="h-5 w-5 text-indigo-300" />
              </div>
              <div>
                <div className="text-sm font-medium">Live presence & Yjs sync</div>
                <div className="text-xs text-slate-400">
                  See teammate cursors and edit concurrently without conflicts.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-white/10 p-2">
                <Sparkles className="h-5 w-5 text-indigo-300" />
              </div>
              <div>
                <div className="text-sm font-medium">AI Facilitator</div>
                <div className="text-xs text-slate-400">
                  Cluster sticky notes, generate editable diagrams, and summarize discussions.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-white/10 p-2">
                <ShieldCheck className="h-5 w-5 text-indigo-300" />
              </div>
              <div>
                <div className="text-sm font-medium">Role-based access control</div>
                <div className="text-xs text-slate-400">
                  Server-enforced owner, editor, commenter, and viewer permissions.
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500">Mirro Collaborative Whiteboard</p>
      </div>

      {/* Right form panel */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md rounded-2xl border border-[#E3E7ED] bg-white p-8 shadow-sm">
          <div className="mb-6 flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#5557D9] text-base font-bold text-white">
              M
            </div>
            <span className="text-lg font-semibold text-[#20242C]">Mirro</span>
          </div>

          <h2 className="text-2xl font-semibold text-[#20242C]">
            {mode === 'login' ? 'Welcome back' : 'Create your account'}
          </h2>
          <p className="mt-1 text-sm text-[#697386]">
            {mode === 'login'
              ? 'Sign in to access your workspaces and boards.'
              : 'Start collaborating with your team in seconds.'}
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-[#C2413B]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {mode === 'register' && (
              <div>
                <label htmlFor="name" className="mb-1.5 block text-xs font-medium text-[#20242C]">
                  Full name
                </label>
                <input
                  id="name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-lg border border-[#E3E7ED] px-3.5 py-2.5 text-sm text-[#20242C] focus:border-[#5557D9] focus:outline-none focus:ring-2 focus:ring-[#5557D9]/20"
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-[#20242C]">
                Email address
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-lg border border-[#E3E7ED] px-3.5 py-2.5 text-sm text-[#20242C] focus:border-[#5557D9] focus:outline-none focus:ring-2 focus:ring-[#5557D9]/20"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-[#20242C]">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'At least 8 characters' : '••••••••'}
                  className="w-full rounded-lg border border-[#E3E7ED] px-3.5 py-2.5 pr-10 text-sm text-[#20242C] focus:border-[#5557D9] focus:outline-none focus:ring-2 focus:ring-[#5557D9]/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#697386] hover:text-[#20242C]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#5557D9] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#4446C2] disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-[#697386]">
            {mode === 'login' ? (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                  }}
                  className="font-medium text-[#5557D9] hover:underline"
                >
                  Create one
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                  }}
                  className="font-medium text-[#5557D9] hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
