import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { Logo } from "../components/Shell";
import { RemainingAccess } from "../components/Assistants";
import { Button, ErrorBox, Field, Loading } from "../components/ui";
import { api, useApi } from "../lib/api";
import { url } from "../lib/base";
import { useAuth } from "../lib/context";
import { nextPathFrom } from "../lib/next-path";
import { ExampleCard, SplitPage } from "../setup/SplitPage";
import { mayRedirectToLogin, proxyLoginHref, redirectToProxyLogin, type ProxyAuth } from "../lib/proxy-auth";

/** `wide`: a page that needs reading, without the example beside it. */
export function AuthCard({ title, subtitle, children, wide }: { title: ReactNode; subtitle?: ReactNode; children?: ReactNode; wide?: boolean }) {
  const page = (
    <>
      <h1 className="text-2xl font-semibold break-words">{title}</h1>
      {subtitle && <p className="mt-2 text-sm break-words text-muted">{subtitle}</p>}
      {children && <div className="mt-6">{children}</div>}
    </>
  );
  if (!wide) return <SplitPage aside={<ExampleCard />}>{page}</SplitPage>;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-app px-4 py-12">
      <Logo className="mb-8 h-7 w-auto" />
      <div className="card w-full max-w-md p-6">{page}</div>
    </main>
  );
}

/** Where to go after signing in: `?next=` when it's a page on this site, else the dashboard. */
export const nextPath = () => nextPathFrom(window.location.search, window.location.origin);

export function LoginPage() {
  const { refresh, instance } = useAuth();
  const [, navigate] = useLocation();
  // Read once: signing in leaves this page, and `next` with it, before the line that goes there.
  const [next] = useState(nextPath);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/login", { body: { email, password } });
      await refresh();
      navigate(next, { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthCard title="Sign in">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </Field>
        <Field label="Password">
          <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorBox error={error} />
        <Button variant="money" loading={busy} type="submit">
          Sign in
        </Button>
      </form>
      {instance?.passwordReset && (
        <p className="mt-4 text-sm">
          <Link href="/forgot-password" className="font-medium text-ink underline underline-offset-2">
            Forgot your password?
          </Link>
        </p>
      )}
      {instance?.signupEnabled && (
        <p className="mt-5 text-sm text-zinc-500">
          No account?{" "}
          <Link href="/signup" className="font-medium text-ink underline underline-offset-2">
            Create one
          </Link>
        </p>
      )}
    </AuthCard>
  );
}

const backToSignIn = (
  <Link href="/login" className="text-sm font-medium text-ink underline underline-offset-2">
    Back to sign in
  </Link>
);

/** "Forgot password?": emails a reset link. The answer is the same whether or not the account exists. */
export function ForgotPasswordPage() {
  const { instance } = useAuth();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  if (instance && !instance.passwordReset) {
    // Opened directly on an instance that can't email links: asking would only look like it worked.
    return (
      <AuthCard title="Reset your password" subtitle="No email is set up on this server, so Essy can't send you a link. Ask the person who runs it: they can make one for you under Settings, Updates.">
        <p className="">{backToSignIn}</p>
      </AuthCard>
    );
  }

  if (sentTo) {
    return (
      <AuthCard title="Check your email" subtitle={`If an account uses ${sentTo}, we sent it a link to choose a new password. The link works for 1 hour.`}>
        {backToSignIn}
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Reset your password" subtitle="We will email you a link that works for one hour.">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api("/api/auth/password-reset", { body: { email } });
            setSentTo(email.trim());
          } catch (err) {
            setError(err);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </Field>
        <ErrorBox error={error} />
        <Button variant="money" loading={busy} type="submit">
          Email me a link
        </Button>
      </form>
      <p className="mt-5 text-center">{backToSignIn}</p>
    </AuthCard>
  );
}

/**
 * Sets a new password with a one-time link: from "Forgot password?", from an admin, or for a new owner account. The
 * token is in the link's fragment (`/reset-password#<token>`), which the browser never sends to the server.
 */
export function ResetPasswordPage() {
  const { refresh, instance } = useAuth();
  const [, navigate] = useLocation();
  const [token] = useState(() => window.location.hash.slice(1));
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const newLink = instance?.passwordReset ? (
    <Link href="/forgot-password" className="font-medium text-ink underline underline-offset-2">
      Get a new link
    </Link>
  ) : (
    "Ask an admin for a new link."
  );

  if (!token) {
    return (
      <AuthCard title="Link incomplete" subtitle="Open the whole link from the message you got, or ask for a new one.">
        <p className="text-sm text-zinc-500">{newLink}</p>
      </AuthCard>
    );
  }
  if (saved) {
    return (
      <AuthCard title="Password saved" subtitle="You're signed in here, and signed out everywhere else. Your assistants are disconnected.">
        <div className="space-y-4">
          <RemainingAccess />
          <Button variant="money" className="w-full" onClick={() => navigate("/")}>
            Go to Essy
          </Button>
        </div>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Choose a new password" subtitle="You'll be signed out everywhere else, and your assistants are disconnected.">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api("/api/auth/password-reset/confirm", { body: { token, password } });
          } catch (err) {
            setError(err);
            setBusy(false);
            return;
          }
          // The password is set and the link used up: never back to this form. If loading the session fails, a full
          // page load signs them in with the new session cookie.
          try {
            await refresh();
            // Without an answer, that page says so.
            const access = await api<{ keys: number }>("/api/assistants").catch(() => null);
            if (!access || access.keys) setSaved(true);
            else navigate("/");
          } catch {
            window.location.assign(url("/"));
          }
        }}
      >
        <Field label="New password" help="At least 8 characters. A short sentence works well.">
          <input className="input" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        </Field>
        <ErrorBox error={error} />
        <Button variant="money" loading={busy} type="submit">
          Save password
        </Button>
      </form>
      {error ? <p className="mt-5 text-sm text-zinc-500">{newLink}</p> : null}
    </AuthCard>
  );
}

/** With an invitation, the email is the invited address and can't be changed: the invitation only works for it. */
function SignupForm({ invite, onDone, lockedEmail }: { invite?: string; onDone: () => void | Promise<void>; lockedEmail?: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState(lockedEmail ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/signup", { body: { name, email: lockedEmail ?? email, password, invite } });
      await onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Name">
        <input className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      <Field label="Email" help={lockedEmail ? "The invitation was sent to this address." : undefined}>
        {lockedEmail ? (
          <input className="input cursor-not-allowed bg-zinc-50 text-zinc-600 dark:bg-zinc-800/50 dark:text-zinc-400" type="email" autoComplete="email" value={lockedEmail} readOnly aria-readonly />
        ) : (
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        )}
      </Field>
      <Field label="Password" help="At least 8 characters. A short sentence works well.">
        <input className="input" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <ErrorBox error={error} />
      <Button variant="money" loading={busy} type="submit">
        Create account
      </Button>
    </form>
  );
}

export function SignupPage() {
  const { refresh, instance } = useAuth();
  const [, navigate] = useLocation();
  const first = !instance?.hasUsers;
  // An instance with PROVISIONING_SECRET gets its first account from POST /api/setup/owner, not from sign-up.
  if (first && !instance?.signupEnabled) {
    return <AuthCard title="Not set up yet" subtitle="This copy of Essy isn't ready. Try again later." />;
  }
  if (!first && !instance?.signupEnabled) {
    return (
      <AuthCard title="Sign-ups are closed" subtitle="Ask the person who runs this copy of Essy to invite you.">
        <Link href="/login" className="text-sm font-medium text-ink underline underline-offset-2">
          Back to sign in
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title="Create your account"
      subtitle={first ? "You are the first person here, so you will own this copy of Essy. After you, people can only join when you invite them." : undefined}
    >
      <SignupForm
        onDone={async () => {
          await refresh();
          navigate(first ? "/sites/new" : "/");
        }}
      />
      {first && <p className="mt-5 text-[13px] text-muted">Your data stays on your own server.</p>}
      {!first && (
        <p className="mt-5 text-sm text-zinc-500">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-ink underline underline-offset-2">
            Sign in
          </Link>
        </p>
      )}
    </AuthCard>
  );
}

export function InvitePage({ token }: { token: string }) {
  const { user, refresh } = useAuth();
  const [, navigate] = useLocation();
  const invite = useApi<{ site: { name: string; domain: string } | null; role: string; email: string }>(`/api/invites/${token}`);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  if (invite.loading) return <Loading className="min-h-screen" />;
  if (invite.error || !invite.data)
    return (
      <AuthCard title="Invitation not found" subtitle={invite.error?.message}>
        <Link href="/" className="text-sm font-medium text-ink underline underline-offset-2">
          Go to Essy
        </Link>
      </AuthCard>
    );
  const { site, role, email } = invite.data;
  const title = `Join ${site?.name ?? "a website"} on Essy`;
  const access = `${role === "viewer" ? "You can look at" : "You can change"} ${site?.domain ?? "it"}.`;
  const invited = (
    <div className="mb-4 rounded-lg bg-zinc-50 px-3 py-2 text-sm dark:bg-zinc-800/50">
      <div className="text-xs text-zinc-500">Invitation for</div>
      <div className="font-medium">{email}</div>
    </div>
  );

  // Signed in with another account: the invitation only works for the address it was sent to.
  if (user && user.email.toLowerCase() !== email.toLowerCase()) {
    return (
      <AuthCard
        title="This invitation isn't for you"
        subtitle={
          <>
            It was sent to <b>{email}</b>, and you're signed in as <b>{user.email}</b>. To accept it, sign out, then sign in or create an account with{" "}
            {email}.
          </>
        }
      >
        <ErrorBox error={error} />
        <Button
          variant="money"
          className="w-full"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await api("/api/auth/logout", { method: "POST", body: {} });
              // Stays on this page, which then offers to sign up or sign in with the invited address.
              await refresh();
            } catch (err) {
              setError(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          Sign out
        </Button>
        <p className="mt-5 text-sm">
          <Link href="/" className="font-medium text-ink underline underline-offset-2">
            Back to Essy
          </Link>
        </p>
      </AuthCard>
    );
  }

  if (user) {
    return (
      <AuthCard title={title} subtitle={access}>
        {invited}
        <ErrorBox error={error} />
        <Button
          variant="money"
          className="mt-2 w-full"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await api<{ siteId: string }>(`/api/invites/${token}/accept`, { body: {} });
              navigate(`/sites/${r.siteId}`);
            } catch (err) {
              setError(err);
            } finally {
              setBusy(false);
            }
          }}
        >
          Accept invitation
        </Button>
      </AuthCard>
    );
  }
  return (
    <AuthCard title={title} subtitle={`${access} Create your account to accept the invitation.`}>
      <SignupForm
        invite={token}
        lockedEmail={email}
        onDone={async () => {
          await refresh();
          navigate("/");
        }}
      />
      <p className="mt-5 text-sm text-zinc-500">
        Already have an account with {email}?{" "}
        <Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`} className="font-medium text-ink underline underline-offset-2">
          Sign in
        </Link>{" "}
        to accept.
      </p>
    </AuthCard>
  );
}

/**
 * With proxy sign-in, for people who aren't signed in: the login page of the proxy, or this page when going there
 * again right away would loop (the proxy signed them in but Essy didn't accept it) or there's no login page.
 */
export function ProxySignInPage({ proxy }: { proxy: ProxyAuth }) {
  // Decided once, on the first render, so the redirect started below isn't undone by a re-render. When the tab can't
  // note the time of the trip, it doesn't go on its own and shows the button instead.
  const [redirecting, setRedirecting] = useState(() => !!proxyLoginHref(proxy) && mayRedirectToLogin());
  useEffect(() => {
    if (redirecting && !redirectToProxyLogin(proxy, { auto: true })) setRedirecting(false);
  }, [redirecting, proxy]);
  if (redirecting) return <Loading className="min-h-screen" />;
  const href = proxyLoginHref(proxy);
  return (
    <AuthCard
      title="Sign in to continue"
      subtitle={
        href
          ? "This copy of Essy signs people in through your organization's sign-in page."
          : "This copy of Essy signs people in through your organization's sign-in page. Ask your administrator for its address."
      }
    >
      {href && (
        <Button variant="money" className="w-full" onClick={() => redirectToProxyLogin(proxy, { auto: false })}>
          Sign in
        </Button>
      )}
    </AuthCard>
  );
}
