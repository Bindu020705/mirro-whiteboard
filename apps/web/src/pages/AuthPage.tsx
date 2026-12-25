import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckSquare,
  CloudOff,
  Eye,
  EyeOff,
  Infinity as InfinityIcon,
  LayoutGrid,
  Lightbulb,
  Loader2,
  Lock,
  Mail,
  Moon,
  MousePointer2,
  Sparkles,
  Square,
  Sun,
  Type,
  User,
  X,
  Zap,
  Circle,
  ArrowUpRight,
  History,
  MessageSquare,
  Download,
  ShieldCheck,
  Server,
  Cpu,
  Layers,
  GitBranch,
  Map,
  RotateCcw,
} from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { CursorShimmer } from '../components/CursorShimmer';

type InfoTab = 'features' | 'templates' | 'about' | null;

const INFO_CONTENT: Record<
  Exclude<InfoTab, null>,
  {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: Array<{ title: string; desc: string; icon: typeof Zap }>;
  }
> = {
  features: {
    eyebrow: 'Enhance Your Workflow',
    title: 'Built for real-time teams',
    subtitle: 'Everything needed to brainstorm, design, and ship ideas together.',
    items: [
      {
        title: 'Live Yjs CRDT Sync',
        desc: 'Concurrent editing, live cursors, and zero merge conflicts.',
        icon: Zap,
      },
      {
        title: 'Gemini AI Facilitator',
        desc: 'Cluster sticky notes, generate editable diagrams, and summarize boards.',
        icon: Sparkles,
      },
      {
        title: 'Offline-First Editing',
        desc: 'Local changes persist in IndexedDB and sync automatically on reconnect.',
        icon: CloudOff,
      },
      {
        title: 'Version History',
        desc: 'Save named checkpoints, preview older states, and restore safely.',
        icon: History,
      },
      {
        title: 'Comments & @Mentions',
        desc: 'Discuss objects in threads, reply, mention teammates, and get notifications.',
        icon: MessageSquare,
      },
      {
        title: 'PNG, SVG & PDF Export',
        desc: 'Download high-quality snapshots of any board layout in one click.',
        icon: Download,
      },
    ],
  },
  templates: {
    eyebrow: 'Start Faster',
    title: 'Starter templates',
    subtitle: 'Launch new boards with editable shapes, sticky notes, and connectors.',
    items: [
      {
        title: 'Brainstorming',
        desc: 'Collect and group raw team ideas with color-coded sticky notes.',
        icon: Lightbulb,
      },
      {
        title: 'Retrospective',
        desc: 'Run sprint retros across Went Well, To Improve, and Action Items.',
        icon: RotateCcw,
      },
      {
        title: 'User Journey',
        desc: 'Map customer stages, touchpoints, pain points, and opportunities.',
        icon: Map,
      },
      {
        title: 'System Design',
        desc: 'Start with a ready-made architecture diagram and live connectors.',
        icon: GitBranch,
      },
    ],
  },
  about: {
    eyebrow: 'Under the Hood',
    title: 'About Mirro',
    subtitle: 'A full-stack collaborative whiteboard with an asynchronous AI facilitator.',
    items: [
      {
        title: 'Frontend',
        desc: 'React 18, TypeScript, Vite, Tailwind CSS v4, React Konva, Yjs.',
        icon: Layers,
      },
      {
        title: 'Backend & Realtime',
        desc: 'Node.js, Express, WebSockets, MongoDB Atlas, Upstash Redis.',
        icon: Server,
      },
      {
        title: 'AI Worker',
        desc: 'BullMQ background queue powered by Google Gemini.',
        icon: Cpu,
      },
      {
        title: 'Security',
        desc: 'bcrypt hashing, JWT + refresh-token rotation, server-enforced RBAC.',
        icon: ShieldCheck,
      },
    ],
  },
};

export function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [dark, setDark] = useState(false);
  const [infoTab, setInfoTab] = useState<InfoTab>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);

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

  const switchToRegister = () => {
    setMode('register');
    setError(null);
    setTimeout(() => nameInputRef.current?.focus(), 40);
  };

  const switchToLogin = () => {
    setMode('login');
    setError(null);
    setTimeout(() => emailInputRef.current?.focus(), 40);
  };

  return (
    <div
      className={`relative min-h-screen w-full overflow-x-hidden transition-colors duration-300 ${
        dark
          ? 'bg-[#0F1020] text-white'
          : 'bg-gradient-to-br from-[#F4F3FF] via-[#E3E1FF] to-[#C8C3FF] text-[#17182B]'
      }`}
    >
      <CursorShimmer dark={dark} />
      {/* Decorative glowing orbs (pure radial gradients — zero expensive blur-3xl repaints) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full"
          style={{
            background: dark
              ? 'radial-gradient(circle, rgba(79,70,229,0.28) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(255,255,255,0.75) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute left-1/3 top-1/4 h-[560px] w-[560px] -translate-x-1/2 rounded-full"
          style={{
            background: dark
              ? 'radial-gradient(circle, rgba(124,58,237,0.28) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(111,91,255,0.3) 0%, transparent 70%)',
          }}
        />
        <div
          className="absolute -bottom-24 right-0 h-[520px] w-[520px] rounded-full"
          style={{
            background: dark
              ? 'radial-gradient(circle, rgba(37,99,235,0.22) 0%, transparent 70%)'
              : 'radial-gradient(circle, rgba(129,112,255,0.32) 0%, transparent 70%)',
          }}
        />
        {/* Subtle dot accent */}
        <div
          className="absolute right-8 top-20 h-32 w-32 opacity-30"
          style={{
            backgroundImage: dark
              ? 'radial-gradient(rgba(255,255,255,0.45) 1.5px, transparent 1.5px)'
              : 'radial-gradient(rgba(79,70,229,0.5) 1.5px, transparent 1.5px)',
            backgroundSize: '14px 14px',
          }}
        />
        {/* Sweeping translucent bottom ribbon */}
        <svg
          className="absolute bottom-0 left-0 w-full opacity-40"
          viewBox="0 0 1440 200"
          preserveAspectRatio="none"
        >
          <path
            d="M0,120 C280,190 520,50 860,115 C1120,165 1290,90 1440,120 L1440,200 L0,200 Z"
            fill={dark ? 'rgba(99,102,241,0.18)' : 'rgba(255,255,255,0.55)'}
          />
          <path
            d="M0,155 C320,90 660,195 1040,130 C1220,100 1350,145 1440,155 L1440,200 L0,200 Z"
            fill={dark ? 'rgba(79,70,229,0.2)' : 'rgba(129,112,255,0.22)'}
          />
        </svg>
      </div>

      {/* Top Navigation */}
      <header className="relative z-20 mx-auto flex max-w-[1380px] items-center justify-between px-5 py-4 sm:px-8">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => setInfoTab(null)}
            className="flex items-center gap-2.5 focus:outline-none"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-[#6C5BFF] to-[#4E46E5] text-lg font-extrabold text-white shadow-lg shadow-indigo-500/30">
              M
            </div>
            <span className="text-xl font-bold tracking-tight">Mirro</span>
          </button>

          <nav
            className={`hidden items-center gap-1 border-l pl-6 text-sm font-medium md:flex ${
              dark ? 'border-white/15' : 'border-indigo-900/15'
            }`}
          >
            {(['features', 'templates', 'about'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setInfoTab((curr) => (curr === tab ? null : tab))}
                className={`rounded-lg px-3 py-1.5 capitalize transition ${
                  infoTab === tab
                    ? dark
                      ? 'bg-white/15 text-white'
                      : 'bg-white/75 text-[#4E46E5] shadow-sm'
                    : dark
                      ? 'text-slate-300 hover:bg-white/10 hover:text-white'
                      : 'text-[#2B2E48] hover:bg-white/50'
                }`}
              >
                {tab}
              </button>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDark((d) => !d)}
            aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            className={`flex items-center gap-1.5 rounded-full border p-1 transition ${
              dark
                ? 'border-white/20 bg-white/10 text-indigo-200'
                : 'border-white/80 bg-white/60 text-indigo-700 backdrop-blur-md'
            }`}
          >
            <span
              className={`rounded-full p-1 transition ${
                !dark ? 'bg-white text-amber-500 shadow-sm' : 'text-slate-400'
              }`}
            >
              <Sun className="h-3.5 w-3.5" />
            </span>
            <span
              className={`rounded-full p-1 transition ${
                dark ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400'
              }`}
            >
              <Moon className="h-3.5 w-3.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={switchToRegister}
            className={`hidden items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition sm:flex ${
              dark
                ? 'border-white/20 bg-white/10 text-white hover:bg-white/20'
                : 'border-white/80 bg-white/70 text-[#4E46E5] shadow-sm backdrop-blur-md hover:bg-white'
            }`}
          >
            Join a Workspace
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Mobile Navigation Strip (Features / Templates / About) */}
      <nav
        aria-label="Mobile navigation"
        className="relative z-20 mx-auto flex max-w-[1380px] items-center gap-2 px-5 pb-3 md:hidden"
      >
        {(['features', 'templates', 'about'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setInfoTab((curr) => (curr === tab ? null : tab))}
            className={`flex-1 rounded-full border px-3 py-1.5 text-xs font-semibold capitalize backdrop-blur-md transition ${
              infoTab === tab
                ? 'border-transparent bg-gradient-to-r from-[#5B4DFF] to-[#7C5BFF] text-white shadow-sm shadow-indigo-500/30'
                : dark
                  ? 'border-white/15 bg-white/10 text-slate-200 hover:bg-white/20'
                  : 'border-white/80 bg-white/65 text-[#2B2E48] shadow-sm hover:bg-white'
            }`}
          >
            {tab}
          </button>
        ))}
      </nav>

      {/* Main Hero + Preview + Auth Grid */}
      <main className="relative z-10 mx-auto grid max-w-[1380px] grid-cols-1 items-center gap-8 px-5 pb-12 pt-2 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)_380px] lg:gap-6 lg:pt-6 xl:gap-10">
        {/* Left Hero Column */}
        <section className="order-1 space-y-6">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-medium backdrop-blur-md ${
              dark
                ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-200'
                : 'border-white/80 bg-white/65 text-[#2E3150] shadow-sm'
            }`}
          >
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Real-Time Collaboration
          </div>

          <div>
            <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl xl:text-[54px]">
              Think. Plan. Create.
              <span className="relative mt-1 block bg-gradient-to-r from-[#5D4DFF] via-[#7C5BFF] to-[#9B51E0] bg-clip-text text-transparent">
                Together.
                <svg
                  className="mt-1 h-3 w-48 sm:w-56"
                  viewBox="0 0 220 14"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 10C62 2.5 148 2.5 217 8.5"
                    stroke="url(#mirro-underline)"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  <defs>
                    <linearGradient id="mirro-underline" x1="0" y1="0" x2="220" y2="0">
                      <stop stopColor="#6D5BFF" />
                      <stop offset="1" stopColor="#A78BFA" />
                    </linearGradient>
                  </defs>
                </svg>
              </span>
            </h1>

            <p
              className={`mt-4 max-w-md text-sm leading-relaxed sm:text-[15px] ${
                dark ? 'text-slate-300' : 'text-[#3F4362]'
              }`}
            >
              Mirro is a real-time collaborative whiteboard with an AI Facilitator. Turn ideas into
              action — together, anytime, anywhere.
            </p>
          </div>

          {/* 3 Feature rows */}
          <div className="space-y-3.5 pt-1">
            {[
              {
                icon: Zap,
                title: 'Live Collaboration',
                desc: 'See changes and cursors instantly',
              },
              {
                icon: Sparkles,
                title: 'AI Facilitator',
                desc: 'Cluster, diagram & summarize with Gemini',
              },
              {
                icon: CloudOff,
                title: 'Offline Support',
                desc: 'Keep working, even without internet',
              },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="flex items-center gap-3.5">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border backdrop-blur-md ${
                    dark
                      ? 'border-white/15 bg-white/10 text-indigo-300'
                      : 'border-white/90 bg-white/75 text-[#5D4DFF] shadow-sm'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-semibold">{title}</div>
                  <div className={`text-xs ${dark ? 'text-slate-400' : 'text-[#555A7A]'}`}>
                    {desc}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Honest capability bar */}
          <div
            className={`inline-flex flex-wrap items-center gap-5 rounded-2xl border px-4 py-3 backdrop-blur-md ${
              dark
                ? 'border-white/15 bg-white/5'
                : 'border-white/80 bg-white/60 shadow-sm'
            }`}
          >
            <div>
              <div className="text-sm font-bold">10+</div>
              <div className={`text-[11px] ${dark ? 'text-slate-400' : 'text-[#555A7A]'}`}>
                Live Editors
              </div>
            </div>
            <div className={`h-7 w-px ${dark ? 'bg-white/15' : 'bg-indigo-900/15'}`} />
            <div>
              <div className="text-sm font-bold">Gemini AI</div>
              <div className={`text-[11px] ${dark ? 'text-slate-400' : 'text-[#555A7A]'}`}>
                Facilitator
              </div>
            </div>
            <div className={`h-7 w-px ${dark ? 'bg-white/15' : 'bg-indigo-900/15'}`} />
            <div className="flex items-center gap-1.5">
              <InfinityIcon className="h-4 w-4 text-[#5D4DFF]" />
              <div>
                <div className="text-sm font-bold leading-none">Infinite</div>
                <div className={`text-[11px] ${dark ? 'text-slate-400' : 'text-[#555A7A]'}`}>
                  Canvas
                </div>
              </div>
            </div>
          </div>

          {/* Team avatars pill */}
          <div
            className={`inline-flex items-center gap-3 rounded-full border py-1.5 pl-2 pr-4 text-xs font-medium backdrop-blur-md ${
              dark
                ? 'border-white/15 bg-white/5 text-slate-300'
                : 'border-white/80 bg-white/55 text-[#3B3F5E]'
            }`}
          >
            <div className="flex -space-x-2">
              {[
                { label: 'A', bg: 'bg-indigo-500' },
                { label: 'S', bg: 'bg-emerald-500' },
                { label: 'M', bg: 'bg-pink-500' },
                { label: 'R', bg: 'bg-amber-500' },
              ].map((p) => (
                <div
                  key={p.label}
                  className={`flex h-6 w-6 items-center justify-center rounded-full border-2 text-[10px] font-bold text-white ${p.bg} ${
                    dark ? 'border-[#0F1020]' : 'border-white'
                  }`}
                >
                  {p.label}
                </div>
              ))}
            </div>
            <span>Collaborate with your team in real time</span>
          </div>
        </section>

        {/* Center Interactive Floating Whiteboard Preview */}
        <section className="relative order-2 flex min-h-[340px] items-center justify-center py-8 sm:min-h-[410px] lg:order-2 lg:min-h-[430px] lg:py-0">
          {/* Floating AI Summary Card */}
          <div
            className={`animate-mirro-float absolute -top-1 right-0 z-20 w-44 rounded-2xl border p-2.5 shadow-xl backdrop-blur-xl sm:-top-2 sm:right-2 sm:w-52 sm:p-3 ${
              dark
                ? 'border-white/20 bg-[#1B1D36]/90 text-white'
                : 'border-white bg-white/85 text-[#1F233A]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5D4DFF]">
              <Sparkles className="h-3.5 w-3.5" />
              AI Summary
            </div>
            <p className={`mt-1 text-[10px] sm:text-[11px] ${dark ? 'text-slate-300' : 'text-[#555A7A]'}`}>
              Key points: 3 themes found...
            </p>
          </div>

          {/* Tilted Mini Whiteboard Window */}
          <div
            className={`relative w-full max-w-[340px] -rotate-2 rounded-3xl border p-2.5 shadow-2xl shadow-indigo-900/20 backdrop-blur-xl transition-transform duration-500 hover:rotate-0 sm:max-w-[440px] sm:p-3 ${
              dark ? 'border-white/20 bg-[#191B30]/95' : 'border-white bg-white/90'
            }`}
          >
            {/* Window dots */}
            <div className="mb-2 flex items-center gap-1.5 px-1">
              <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F56]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#FFBD2E]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#27C93F]" />
            </div>

            <div
              className={`relative flex h-[280px] overflow-hidden rounded-2xl border ${
                dark
                  ? 'border-white/10 bg-[#14162A]'
                  : 'border-[#E6E8F2] bg-[#FAFBFD]'
              }`}
              style={{
                backgroundImage: dark
                  ? 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)'
                  : 'radial-gradient(#DFE3EE 1px, transparent 1px)',
                backgroundSize: '18px 18px',
              }}
            >
              {/* Mini vertical toolbar */}
              <div
                className={`flex w-10 flex-col items-center justify-center gap-3 border-r py-3 ${
                  dark ? 'border-white/10 bg-white/5 text-slate-300' : 'border-[#EAECEF] bg-white/90 text-[#4B5066]'
                }`}
              >
                <MousePointer2 className="h-3.5 w-3.5 text-[#5D4DFF]" />
                <Square className="h-3.5 w-3.5" />
                <Type className="h-3.5 w-3.5" />
                <ArrowUpRight className="h-3.5 w-3.5" />
                <Circle className="h-3.5 w-3.5" />
                <LayoutGrid className="h-3.5 w-3.5" />
              </div>

              {/* Sticky notes & lightbulb diagram */}
              <div className="relative flex-1 p-3">
                {/* Yellow sticky */}
                <div className="animate-mirro-sticky-a absolute left-4 top-6 w-[100px] rounded-lg bg-[#FFE66D] p-2.5 text-[#2C2810] shadow-md">
                  <div className="text-xs font-bold leading-tight">Great Ideas!</div>
                  <div className="mt-1 text-[10px] opacity-75">Sprint brainstorm</div>
                </div>

                {/* Blue sticky */}
                <div className="animate-mirro-sticky-b absolute bottom-6 left-6 w-[104px] rounded-lg bg-[#BFD8FF] p-2.5 text-[#13294B] shadow-md">
                  <div className="text-xs font-bold leading-tight">Dream Big ✨</div>
                  <div className="mt-1 text-[10px] opacity-75">Next milestone</div>
                </div>

                {/* Center Lightbulb + flow arrows */}
                <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center">
                  <div className="animate-mirro-glow flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-500">
                    <Lightbulb className="h-9 w-9" strokeWidth={2.2} />
                  </div>
                </div>

                {/* Animated curved connector arrows */}
                <svg
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  viewBox="0 0 360 280"
                  fill="none"
                >
                  <path
                    className="animate-mirro-dash"
                    d="M115 70 C145 50, 175 50, 195 75"
                    stroke={dark ? '#A5B4FC' : '#5D4DFF'}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <path
                    className="animate-mirro-dash"
                    d="M210 175 C230 165, 245 155, 255 140"
                    stroke={dark ? '#A5B4FC' : '#5D4DFF'}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <path
                    className="animate-mirro-dash"
                    d="M135 215 C165 225, 200 220, 225 200"
                    stroke={dark ? '#A5B4FC' : '#5D4DFF'}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>

                {/* Pink sticky checklist */}
                <div className="animate-mirro-sticky-c absolute bottom-9 right-4 w-[106px] rounded-lg bg-[#F5B7FF] p-2.5 text-[#3B1245] shadow-md">
                  <div className="space-y-1 text-[11px] font-semibold">
                    <div className="flex items-center gap-1">
                      <CheckSquare className="h-3 w-3" /> Plan
                    </div>
                    <div className="flex items-center gap-1">
                      <CheckSquare className="h-3 w-3" /> Design
                    </div>
                    <div className="flex items-center gap-1">
                      <CheckSquare className="h-3 w-3" /> Launch
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Live gliding collaborator cursors */}
            <div className="animate-mirro-cursor-you pointer-events-none absolute -top-2 left-16 z-10 flex items-center gap-1">
              <MousePointer2 className="h-4 w-4 fill-[#6D4AFF] text-white drop-shadow" />
              <span className="rounded-full bg-[#6D4AFF] px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-md">
                You
              </span>
            </div>

            <div className="animate-mirro-cursor-alex pointer-events-none absolute bottom-10 left-4 z-10 flex items-center gap-1">
              <MousePointer2 className="h-4 w-4 fill-[#3B82F6] text-white drop-shadow" />
              <span className="rounded-full bg-[#3B82F6] px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-md">
                Alex
              </span>
            </div>

            <div className="animate-mirro-cursor-sarah pointer-events-none absolute bottom-12 right-4 z-10 flex items-center gap-1">
              <MousePointer2 className="h-4 w-4 fill-[#22C55E] text-white drop-shadow" />
              <span className="rounded-full bg-[#22C55E] px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-md">
                Sarah
              </span>
            </div>
          </div>

          {/* Caption accent */}
          <div
            className={`absolute bottom-0 left-4 -rotate-3 font-serif text-base italic tracking-wide sm:bottom-2 sm:left-10 sm:text-lg ${
              dark ? 'text-indigo-200/80' : 'text-[#2D2F5E]'
            }`}
          >
            Build Better Together ↗
          </div>
        </section>

        {/* Right Glassmorphic Auth Card */}
        <section className="order-3 w-full lg:order-3">
          <div
            data-no-shimmer
            className={`mx-auto w-full max-w-[380px] rounded-3xl border p-7 shadow-2xl shadow-indigo-900/15 backdrop-blur-xl ${
              dark
                ? 'border-white/15 bg-[#191B30]/85 text-white'
                : 'border-white/90 bg-white/80 text-[#1B1E32]'
            }`}
          >
            {/* Card Logo Badge */}
            <div className="flex flex-col items-center text-center">
              <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#6C5BFF] to-[#4E46E5] text-xl font-extrabold text-white shadow-lg shadow-indigo-500/35">
                M
                <Sparkles className="absolute -right-2.5 -top-2 h-4 w-4 text-[#6C5BFF]" />
              </div>

              <h2 className="mt-4 text-2xl font-bold tracking-tight">
                {mode === 'login' ? 'Welcome back!' : 'Create your account'}
              </h2>
              <p className={`mt-1 text-xs ${dark ? 'text-slate-400' : 'text-[#626884]'}`}>
                {mode === 'login'
                  ? 'Sign in to access your workspaces and boards.'
                  : 'Start collaborating with your team in seconds.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-[#C2413B]"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label htmlFor="name" className="sr-only">
                    Full name
                  </label>
                  <div className="relative">
                    <User
                      className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                        dark ? 'text-slate-400' : 'text-[#7C829D]'
                      }`}
                    />
                    <input
                      ref={nameInputRef}
                      id="name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Full name"
                      className={`w-full rounded-xl border py-2.5 pl-10 pr-3.5 text-sm transition focus:outline-none focus:ring-2 focus:ring-[#5D4DFF]/30 ${
                        dark
                          ? 'border-white/15 bg-white/5 text-white placeholder:text-slate-400 focus:border-[#7C5BFF]'
                          : 'border-[#E2E5F1] bg-white text-[#1B1E32] placeholder:text-[#8E94AE] focus:border-[#5D4DFF]'
                      }`}
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="email" className="sr-only">
                  Email address
                </label>
                <div className="relative">
                  <Mail
                    className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                      dark ? 'text-slate-400' : 'text-[#7C829D]'
                    }`}
                  />
                  <input
                    ref={emailInputRef}
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className={`w-full rounded-xl border py-2.5 pl-10 pr-3.5 text-sm transition focus:outline-none focus:ring-2 focus:ring-[#5D4DFF]/30 ${
                      dark
                        ? 'border-white/15 bg-white/5 text-white placeholder:text-slate-400 focus:border-[#7C5BFF]'
                        : 'border-[#E2E5F1] bg-white text-[#1B1E32] placeholder:text-[#8E94AE] focus:border-[#5D4DFF]'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="sr-only">
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className={`pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 ${
                      dark ? 'text-slate-400' : 'text-[#7C829D]'
                    }`}
                  />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
                    className={`w-full rounded-xl border py-2.5 pl-10 pr-10 text-sm transition focus:outline-none focus:ring-2 focus:ring-[#5D4DFF]/30 ${
                      dark
                        ? 'border-white/15 bg-white/5 text-white placeholder:text-slate-400 focus:border-[#7C5BFF]'
                        : 'border-[#E2E5F1] bg-white text-[#1B1E32] placeholder:text-[#8E94AE] focus:border-[#5D4DFF]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className={`absolute right-3 top-1/2 -translate-y-1/2 transition ${
                      dark
                        ? 'text-slate-400 hover:text-white'
                        : 'text-[#7C829D] hover:text-[#1B1E32]'
                    }`}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#5B4DFF] via-[#6D4AFF] to-[#874BFF] px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/30 transition hover:brightness-105 disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                <span>{mode === 'login' ? 'Sign in' : 'Create account'}</span>
                {!loading && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>

            <div className="mt-5 flex items-center gap-3">
              <div className={`h-px flex-1 ${dark ? 'bg-white/15' : 'bg-[#E3E6F2]'}`} />
              <span className={`text-[11px] ${dark ? 'text-slate-400' : 'text-[#7C829D]'}`}>
                {mode === 'login' ? 'New to Mirro?' : 'Already joined?'}
              </span>
              <div className={`h-px flex-1 ${dark ? 'bg-white/15' : 'bg-[#E3E6F2]'}`} />
            </div>

            <div className="mt-4 text-center text-xs">
              {mode === 'login' ? (
                <button
                  type="button"
                  onClick={switchToRegister}
                  className="font-semibold text-[#5D4DFF] hover:underline"
                >
                  Create one
                </button>
              ) : (
                <button
                  type="button"
                  onClick={switchToLogin}
                  className="font-semibold text-[#5D4DFF] hover:underline"
                >
                  Sign in
                </button>
              )}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer
        className={`relative z-10 mt-6 border-t backdrop-blur-md transition-colors ${
          dark
            ? 'border-white/10 bg-[#0F1020]/70 text-slate-300'
            : 'border-white/60 bg-white/40 text-[#3B3F5E]'
        }`}
      >
        <div className="mx-auto max-w-[1380px] px-5 py-8 sm:px-8">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {/* Brand */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#6C5BFF] to-[#4E46E5] text-sm font-extrabold text-white shadow-md shadow-indigo-500/25">
                  M
                </div>
                <span className={`text-base font-bold ${dark ? 'text-white' : 'text-[#17182B]'}`}>
                  Mirro
                </span>
              </div>
              <p className={`max-w-xs text-xs leading-relaxed ${dark ? 'text-slate-400' : 'text-[#555A7A]'}`}>
                Real-time collaborative whiteboard with an AI Facilitator. Turn ideas into action
                together.
              </p>
            </div>

            {/* Product */}
            <div>
              <h4
                className={`text-xs font-semibold uppercase tracking-wider ${
                  dark ? 'text-slate-200' : 'text-[#20243D]'
                }`}
              >
                Product
              </h4>
              <ul className="mt-3 space-y-2 text-xs">
                {(['features', 'templates', 'about'] as const).map((tab) => (
                  <li key={tab}>
                    <button
                      type="button"
                      onClick={() => setInfoTab(tab)}
                      className={`capitalize transition ${
                        dark ? 'hover:text-white' : 'hover:text-[#5D4DFF]'
                      }`}
                    >
                      {tab}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Links */}
            <div>
              <h4
                className={`text-xs font-semibold uppercase tracking-wider ${
                  dark ? 'text-slate-200' : 'text-[#20243D]'
                }`}
              >
                Resources
              </h4>
              <ul className="mt-3 space-y-2 text-xs">
                <li>
                  <button
                    type="button"
                    onClick={switchToRegister}
                    className={`transition ${dark ? 'hover:text-white' : 'hover:text-[#5D4DFF]'}`}
                  >
                    Create an Account
                  </button>
                </li>
                <li>
                  <a
                    href="https://github.com/Bindu020705/mirro-whiteboard"
                    target="_blank"
                    rel="noreferrer"
                    className={`transition ${dark ? 'hover:text-white' : 'hover:text-[#5D4DFF]'}`}
                  >
                    GitHub Repository
                  </a>
                </li>
                <li>
                  <a
                    href="https://mirro-api-7lt2.onrender.com/health"
                    target="_blank"
                    rel="noreferrer"
                    className={`transition ${dark ? 'hover:text-white' : 'hover:text-[#5D4DFF]'}`}
                  >
                    API Status
                  </a>
                </li>
              </ul>
            </div>

            {/* Built with */}
            <div>
              <h4
                className={`text-xs font-semibold uppercase tracking-wider ${
                  dark ? 'text-slate-200' : 'text-[#20243D]'
                }`}
              >
                Powered By
              </h4>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {['React Konva', 'Yjs CRDT', 'MongoDB Atlas', 'Upstash Redis', 'Gemini AI'].map(
                  (tech) => (
                    <span
                      key={tech}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        dark
                          ? 'border-white/15 bg-white/5 text-slate-300'
                          : 'border-white/80 bg-white/70 text-[#3F4362]'
                      }`}
                    >
                      {tech}
                    </span>
                  )
                )}
              </div>
            </div>
          </div>

          <div
            className={`mt-7 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs ${
              dark
                ? 'border-white/10 text-slate-400'
                : 'border-indigo-900/10 text-[#555A7A]'
            }`}
          >
            <span>© {new Date().getFullYear()} Mirro. Real-time collaboration, simplified.</span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Cloud Deployment Live
            </span>
          </div>
        </div>
      </footer>

      {/* Interactive Showcase Modal (Features / Templates / About) */}
      {infoTab && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-3 backdrop-blur-md sm:p-6 ${
            dark ? 'bg-[#06040D]/75' : 'bg-[#2E2A5A]/30'
          }`}
          onClick={() => setInfoTab(null)}
        >
          <div
            className={`relative max-h-[92vh] w-full max-w-5xl overflow-y-auto rounded-3xl border px-5 pb-8 pt-4 sm:px-10 sm:pb-10 ${
              dark
                ? 'border-violet-500/25 bg-[#090714] text-white shadow-[0_0_80px_rgba(124,58,237,0.35)]'
                : 'border-white/90 bg-gradient-to-br from-[#F7F6FF] via-[#ECE9FF] to-[#DFDAFF] text-[#17182B] shadow-[0_24px_80px_rgba(79,70,229,0.22)]'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Ambient glow + subtle grid */}
            <div
              className={`pointer-events-none absolute inset-0 rounded-3xl ${
                dark ? 'opacity-30' : 'opacity-45'
              }`}
              style={{
                backgroundImage: dark
                  ? 'linear-gradient(rgba(139,92,246,0.12) 1px, transparent 1px), linear-gradient(90deg, rgba(139,92,246,0.12) 1px, transparent 1px)'
                  : 'linear-gradient(rgba(99,102,241,0.10) 1px, transparent 1px), linear-gradient(90deg, rgba(99,102,241,0.10) 1px, transparent 1px)',
                backgroundSize: '42px 42px',
              }}
            />
            <div
              className={`pointer-events-none absolute -top-24 left-1/2 h-72 w-[520px] -translate-x-1/2 rounded-full blur-3xl ${
                dark ? 'bg-violet-600/30' : 'bg-white/80'
              }`}
            />

            {/* Modal top nav (shows only the selected section, not combined tabs) */}
            <div
              className={`relative z-10 flex flex-wrap items-center justify-between gap-3 border-b pb-4 ${
                dark ? 'border-white/10' : 'border-indigo-900/10'
              }`}
            >
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#6C5BFF] to-[#4E46E5] text-sm font-extrabold text-white shadow-lg shadow-indigo-500/30">
                  M
                </div>
                <span
                  className={`text-sm font-bold tracking-tight ${
                    dark ? 'text-white' : 'text-[#17182B]'
                  }`}
                >
                  Mirro
                </span>
                <span
                  className={`ml-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                    dark
                      ? 'bg-violet-500/15 text-violet-200'
                      : 'bg-white/75 text-[#5B4DFF] shadow-sm'
                  }`}
                >
                  {infoTab}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setInfoTab(null);
                    switchToRegister();
                  }}
                  className="hidden rounded-full bg-gradient-to-r from-[#5B4DFF] to-[#7C5BFF] px-4 py-1.5 text-xs font-semibold text-white shadow-lg shadow-indigo-500/30 transition hover:brightness-105 sm:inline-flex"
                >
                  Try for free
                </button>
                <button
                  type="button"
                  onClick={() => setInfoTab(null)}
                  aria-label="Close"
                  className={`rounded-full border p-1.5 transition ${
                    dark
                      ? 'border-white/10 bg-white/[0.05] text-slate-300 hover:bg-white/15 hover:text-white'
                      : 'border-white/80 bg-white/70 text-[#4B506B] hover:bg-white hover:text-[#17182B]'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Centered heading */}
            <div className="relative z-10 mx-auto mt-8 max-w-2xl text-center">
              <span
                className={`inline-flex items-center rounded-full border px-3.5 py-1 text-[11px] font-semibold ${
                  dark
                    ? 'border-violet-400/25 bg-violet-500/10 text-violet-200'
                    : 'border-white/90 bg-white/75 text-[#5B4DFF] shadow-sm'
                }`}
              >
                {INFO_CONTENT[infoTab].eyebrow}
              </span>
              <h3
                className={`mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl ${
                  dark ? 'text-white' : 'text-[#17182B]'
                }`}
              >
                {INFO_CONTENT[infoTab].title}
              </h3>
              <p
                className={`mx-auto mt-3 max-w-xl text-xs leading-relaxed sm:text-sm ${
                  dark ? 'text-slate-400' : 'text-[#4B506B]'
                }`}
              >
                {INFO_CONTENT[infoTab].subtitle}
              </p>
            </div>

            {/* Glowing Card Grid */}
            <div
              className={`relative z-10 mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 ${
                INFO_CONTENT[infoTab].items.length >= 6 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
              }`}
            >
              {INFO_CONTENT[infoTab].items.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className={`group flex flex-col items-center rounded-2xl border px-5 py-6 text-center backdrop-blur-md transition duration-300 ${
                      dark
                        ? 'border-white/10 bg-white/[0.03] hover:border-violet-400/45 hover:bg-violet-500/[0.08] hover:shadow-[0_0_28px_rgba(139,92,246,0.18)]'
                        : 'border-white/90 bg-white/75 shadow-sm hover:-translate-y-0.5 hover:border-[#6C5BFF]/40 hover:bg-white hover:shadow-[0_14px_34px_rgba(93,77,255,0.15)]'
                    }`}
                  >
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-xl border transition group-hover:scale-105 ${
                        dark
                          ? 'border-violet-400/30 bg-gradient-to-br from-violet-600/35 to-indigo-600/20 text-violet-300 shadow-[0_0_20px_rgba(139,92,246,0.35)] group-hover:text-white'
                          : 'border-[#DDD8FF] bg-gradient-to-br from-[#EFECEB]/40 via-[#ECE9FF] to-[#DFD9FF] text-[#5B4DFF] shadow-[0_6px_18px_rgba(93,77,255,0.18)] group-hover:bg-gradient-to-br group-hover:from-[#5B4DFF] group-hover:to-[#7C5BFF] group-hover:text-white'
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </div>
                    <div
                      className={`mt-4 text-sm font-bold ${
                        dark ? 'text-white' : 'text-[#1B1E32]'
                      }`}
                    >
                      {item.title}
                    </div>
                    <div
                      className={`mt-2 text-xs leading-relaxed ${
                        dark ? 'text-slate-400' : 'text-[#555A7A]'
                      }`}
                    >
                      {item.desc}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
