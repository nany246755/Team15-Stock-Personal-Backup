import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../../hooks/useAuth.js';
import { canOpen, homeFor } from '../../../routes/roleHome.js';
import Icon from '../../../components/ui/Icon.jsx';
import LoginArt from './LoginArt.jsx';

const FEATURES = [['box', 'Manage Stock'], ['receipt', 'Process Sales'], ['chart', 'View Reports']];
const MIN_PASSWORD = 8;

const field = 'mt-2 h-14 w-full rounded-xl border-2 border-line bg-white px-4 text-lg placeholder:text-muted/80 focus:border-midnight aria-invalid:border-error disabled:opacity-60';

function Label({ htmlFor, icon, children }) {
  return (
    <label htmlFor={htmlFor} className="flex items-center gap-2.5 text-lg font-semibold">
      <Icon name={icon} className="size-6" />{children}
    </label>
  );
}

function PasswordField({ id, label, value, onChange, autoComplete, placeholder, disabled, invalid, describedBy }) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <Label htmlFor={id} icon="lock">{label}</Label>
      <div className="relative">
        <input id={id} type={visible ? 'text' : 'password'} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder}
          autoComplete={autoComplete} disabled={disabled} required aria-invalid={invalid} aria-describedby={describedBy} className={`${field} pr-14`} />
        <button type="button" onClick={() => setVisible((shown) => !shown)} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible}
          className="press absolute top-1/2 right-1.5 mt-1 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-midnight/70 hover:bg-counter hover:text-midnight">
          <Icon name={visible ? 'eyeOff' : 'eye'} className="size-6" />
        </button>
      </div>
    </div>
  );
}

function Problem({ id, children }) {
  return (
    <p id={id} role="alert" className="flex items-start gap-3 rounded-xl border border-error/30 bg-error/5 px-4 py-3 font-semibold text-error empty:hidden">
      {children && <><Icon name="alert" className="mt-0.5 size-5" />{children}</>}
    </p>
  );
}

function Heading({ children, text, headingRef }) {
  return (
    <div>
      <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="text-4xl font-extrabold tracking-tight focus-visible:outline-none sm:text-5xl">{children}</h1>
      <span aria-hidden="true" className="mt-4 block h-1.5 w-16 rounded-full bg-marigold" />
      <p className="mt-5 text-lg text-muted">{text}</p>
    </div>
  );
}

function SignInForm({ onChallenge }) {
  const { signIn, notice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!email.trim() || !password) return setError('Enter your email and password.');
    setBusy(true);
    setError('');
    try {
      const { challenge } = await signIn(email, password);
      if (challenge) onChallenge(challenge);
    } catch (problem) {
      setError(problem.message);
      setPassword('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6">
      <Heading text="Sign in to manage your shop.">Welcome back</Heading>
      {notice && !error && <p role="status" className="rounded-xl bg-marigold-wash px-4 py-3 font-semibold">{notice}</p>}
      <div>
        <Label htmlFor="email" icon="mail">Email address</Label>
        <input id="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Enter your email"
          autoComplete="username" inputMode="email" autoFocus required disabled={busy} aria-invalid={Boolean(error)} aria-describedby="sign-in-problem" className={field} />
      </div>
      <PasswordField id="password" label="Password" value={password} onChange={setPassword} placeholder="Enter your password"
        autoComplete="current-password" disabled={busy} invalid={Boolean(error)} describedBy="sign-in-problem" />
      <Problem id="sign-in-problem">{error}</Problem>
      <button disabled={busy} className="btn-marigold min-h-16 w-full rounded-2xl text-xl">
        <Icon name="signIn" />{busy ? 'Signing in…' : 'Sign in'}
      </button>
      <p className="text-center text-muted">Forgot your password? Ask the Owner to reset it.</p>
    </form>
  );
}

function NewPasswordForm({ challenge, onBack }) {
  const { completeNewPassword } = useAuth();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef(null);

  useEffect(() => heading.current?.focus(), []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (!password || !again) return setError('Enter your new password twice.');
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (password !== again) return setError('The two passwords are different.');
    setBusy(true);
    setError('');
    try {
      await completeNewPassword(challenge, password);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-6">
      <Heading headingRef={heading} text={`You signed in with a temporary password for ${challenge.email}. Choose your own to continue.`}>Choose your password</Heading>
      <div>
        <PasswordField id="new-password" label="New password" value={password} onChange={setPassword} placeholder="Enter a new password"
          autoComplete="new-password" disabled={busy} invalid={Boolean(error)} describedBy="password-rules new-password-problem" />
        <p id="password-rules" className="mt-2 text-sm text-muted">At least {MIN_PASSWORD} characters, with capital and small letters and a number.</p>
      </div>
      <PasswordField id="new-password-again" label="New password again" value={again} onChange={setAgain} placeholder="Enter it again"
        autoComplete="new-password" disabled={busy} invalid={Boolean(error)} describedBy="new-password-problem" />
      <Problem id="new-password-problem">{error}</Problem>
      <button disabled={busy} className="btn-marigold min-h-16 w-full rounded-2xl text-xl">
        <Icon name="signIn" />{busy ? 'Saving…' : 'Save and sign in'}
      </button>
      <button type="button" onClick={onBack} disabled={busy} className="btn-outline min-h-14 text-lg">Back to sign in</button>
    </form>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-4">
      <Icon name="cart" className="size-16 shrink-0 text-marigold sm:size-20" />
      <div>
        <p className="text-3xl font-extrabold tracking-tight sm:text-4xl">Shop Inventory</p>
        <p className="text-white/80 sm:text-lg">Small-Shop Inventory Management System</p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const { status, user } = useAuth();
  const location = useLocation();
  const [challenge, setChallenge] = useState(null);

  // After signing in, go back to the page that asked for it, or to the role's start page.
  if (status === 'signedIn') {
    const from = location.state?.from;
    return <Navigate to={from && canOpen(user.role, from) ? from : homeFor(user.role)} replace />;
  }

  return (
    <div className="relative isolate grid min-h-dvh overflow-hidden bg-cream lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <span aria-hidden="true" className="absolute -top-40 -right-40 -z-10 size-[34rem] rounded-full bg-peach/70" />
      <span aria-hidden="true" className="absolute -right-24 -bottom-48 -z-10 size-[30rem] rounded-full bg-peach/50" />

      <section aria-label="About Shop Inventory" className="relative z-0 flex flex-col bg-midnight px-6 pt-8 pb-10 text-white max-lg:rounded-b-[2.5rem] max-lg:border-b-8 max-lg:border-marigold sm:px-12 lg:bg-transparent lg:py-14 lg:pr-28 lg:pl-16">
        {/* The curved edge, drawn behind the content on large screens. */}
        <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 -z-10 hidden size-full lg:block">
          <path d="M0 0 H86 C100 30 100 66 80 100 H0 Z" fill="var(--color-midnight)" />
          <path d="M86 0 C100 30 100 66 80 100" fill="none" stroke="var(--color-marigold)" strokeWidth="14" vectorEffect="non-scaling-stroke" />
        </svg>
        <Brand />
        <LoginArt className="my-10 hidden w-full max-w-2xl flex-1 self-center lg:block" />
        <ul className="hidden max-w-xl grid-cols-3 divide-x divide-white/25 lg:grid">
          {FEATURES.map(([icon, label]) => (
            <li key={label} className="flex flex-col items-center gap-3 px-3 text-center text-lg font-semibold">
              <Icon name={icon} className="size-10 text-marigold" />{label}
            </li>
          ))}
        </ul>
      </section>

      <main className="flex items-center justify-center px-4 py-10 sm:px-10">
        <div className="w-full max-w-xl rounded-[1.75rem] border border-peach bg-white/85 p-7 shadow-[0_30px_70px_-40px_rgb(20_33_61_/_0.45)] backdrop-blur-sm sm:p-12">
          {status === 'loading'
            ? <p role="status" className="py-16 text-center text-lg font-semibold">Signing you in…</p>
            : challenge
              ? <NewPasswordForm challenge={challenge} onBack={() => setChallenge(null)} />
              : <SignInForm onChallenge={setChallenge} />}
        </div>
      </main>
    </div>
  );
}
