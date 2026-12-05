"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { endLocalPilotSession, pilotAccessToken } from "@/lib/nile-south-pilot";
import { browserSupabase } from "@/lib/supabase-browser";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountGameFrom, gameQuery, nileSouthHome, playAccountQuery } from "@/lib/nile-south-sign-in-games";

type Player = { id: string; email?: string; is_anonymous?: boolean; email_confirmed_at?: string | null };
type Mode = "create" | "login" | "guest";
function sharedAccountRequest(action: "account" | "save-profile" | "sign-in", fields: Record<string, string> = {}) {
  return fetch("/oauth/authorize?account-session=1", {
    method: "POST", cache: "no-store", body: new URLSearchParams({ action, ...fields }),
  });
}

export default function AccountPage() {
  const [user, setUser] = useState<Player | null>(null);
  const [pilot, setPilot] = useState(false);
  const [sharedAccount, setSharedAccount] = useState(false);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const sharedCheck = useRef<Promise<Response> | null>(null);
  const [publicAccess, setPublicAccess] = useState(false);
  const [accountHost, setAccountHost] = useState<"shared" | "kings" | null>(null);
  const [accountGame, setAccountGame] = useState<ReturnType<typeof accountGameFrom>>();
  const [playFlow, setPlayFlow] = useState(false);
  const returnGame = playFlow ? accountGame : undefined;
  const accountQuery = playFlow ? playAccountQuery(accountGame) : gameQuery(accountGame);
  const [profileReady, setProfileReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [signupSubmitted, setSignupSubmitted] = useState(false);
  const client = browserSupabase();
  const profileDb = client as SupabaseClient<any> | undefined;

  async function refresh() {
    if (!client) { setLoading(false); return; }
    try {
      let sharedUnavailable = false;
      if (window.location.hostname === "auth.nilesouth.app") {
        try {
          sharedCheck.current ??= sharedAccountRequest("account").finally(() => { sharedCheck.current = null; });
          const response = (await sharedCheck.current).clone();
          sharedUnavailable = !response.ok && response.status !== 401 && response.status !== 404;
          if (response.ok) {
            const { user: player, profile, profileError } = await response.json();
            setSharedAccount(true);
            setSessionUnavailable(false);
            setUser(player);
            setUsername(profile?.username ?? "");
            setDisplayName(profile?.display_name ?? "");
            setProfileReady(Boolean(profile?.display_name?.trim()));
            if (profileError) setMessage("Your player profile could not be loaded.");
            return;
          }
        } catch { sharedUnavailable = true; }
      }

      let token: string | null;
      if (window.location.hostname === "kings.nilesouth.app") {
        const response = await fetch("/oauth/callback", {
          method: "POST", headers: { "x-nile-south-session": "1" }, cache: "no-store",
        }).catch(() => null);
        const shared = response?.status === 200 ? await response.json().catch(() => null) : null;
        setPublicAccess(shared?.publicAccess === true);
        token = typeof shared?.accessToken === "string" ? shared.accessToken : null;
      } else {
        token = await pilotAccessToken();
      }
      setPilot(Boolean(token));
      const { data } = await client.auth.getUser(token ?? undefined);
      setUser(data.user);
      setSharedAccount(false);
      setSessionUnavailable(sharedUnavailable && !data.user);
      setProfileReady(false);
      if (data.user && !data.user.is_anonymous && data.user.email_confirmed_at) {
        if (token) {
          const response = await fetch("/api/account/profile", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
          if (!response.ok) { setMessage("Could not load your player profile."); return; }
          const { profile } = await response.json();
          if (profile) {
            setUsername(profile.username);
            setDisplayName(profile.display_name);
            setProfileReady(Boolean(profile.display_name?.trim()));
          }
          return;
        }
        const { data: profile, error } = await profileDb!.from("nsg_player_profiles")
          .select("username,display_name")
          .eq("user_id", data.user.id)
          .maybeSingle();
        if (error) setMessage("Could not load your profile: " + error.message);
        if (profile) {
          setUsername(profile.username);
          setDisplayName(profile.display_name);
          setProfileReady(Boolean(profile.display_name?.trim()));
        }
      }
    } catch {
      setSessionUnavailable(true);
    } finally { setLoading(false); }
  }

  useEffect(() => {
    const hostname = window.location.hostname;
    if (hostname === "auth.nilesouth.app") {
      setAccountHost("shared");
      const params = new URLSearchParams(window.location.search);
      const game = accountGameFrom(params.get("from"), document.referrer);
      setAccountGame(game);
      setPlayFlow(params.get("flow") === "play" ||
        (!params.has("flow") && params.get("from") === "lord-of-horses" && params.get("mode") === "create"));
      document.title = "Nile South Games | Player account";
      if (params.get("mode") === "create") setMode("create");
    } else if (hostname === "kings.nilesouth.app") {
      setAccountHost("kings");
    }
    void refresh();
    const subscription = client?.auth.onAuthStateChange(event => {
      if (event !== "INITIAL_SESSION") window.setTimeout(() => { void refresh(); }, 0);
    });
    return () => subscription?.data.subscription.unsubscribe();
  }, []);

  async function run(work: () => Promise<{ error: { message: string } | null }>, success: string) {
    setBusy(true); setMessage("");
    try {
      const result = await work();
      setMessage(result.error?.message || success);
      await refresh();
    } catch { setMessage("The account service could not be reached."); }
    finally { setBusy(false); }
  }

  async function saveProfile() {
    if (!client || !user) { setMessage("Sign in again to save your profile."); return; }
    setBusy(true); setMessage("");
    try {
      if (sharedAccount) {
        const response = await sharedAccountRequest("save-profile", { username, displayName });
        const { profile, error } = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(error || (response.status === 401 ? "Your session expired. Sign in again to save your profile." : "Could not save your player profile."));
        setUsername(profile.username);
        setDisplayName(profile.display_name);
        setMessage("Profile saved successfully.");
        setProfileReady(true);
        return;
      }
      const { data: auth, error: authError } = await client.auth.getUser();
      if (authError || !auth.user || auth.user.is_anonymous || !auth.user.email_confirmed_at) {
        throw new Error("Your verified account session has expired. Please sign in again.");
      }
      const normalized = username.trim().toLowerCase();
      const shownName = displayName.trim().replace(/\s+/g, " ");
      if (!/^[a-z][a-z0-9_]{2,23}$/.test(normalized)) {
        throw new Error("Account username must be 3–24 characters, start with a letter, and contain only letters, numbers, or underscores.");
      }
      if (shownName.length < 1 || shownName.length > 40) {
        throw new Error("Public player name must be between 1 and 40 characters.");
      }
      const { error } = await profileDb!.from("nsg_player_profiles")
        .upsert({
          user_id: auth.user.id,
          username: normalized,
          display_name: shownName,
          updated_at: new Date().toISOString(),
        }, { onConflict: "user_id" });
      if (error) throw new Error(error.code === "23505" ? "That account username is already taken." : "Profile save failed: " + error.message);
      setUsername(normalized);
      setDisplayName(shownName);
      setMessage("Profile saved successfully.");
      setProfileReady(true);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Profile save failed."); }
    finally { setBusy(false); }
  }

  async function signIn() {
    if (!client) return;
    await run(async () => {
      if (accountHost !== "shared") return client.auth.signInWithPassword({ email: email.trim(), password });
      const response = await sharedAccountRequest("sign-in", { email: email.trim(), password });
      if (response.ok) {
        setPassword("");
        return { error: null };
      }
      const message = response.status === 429 ? "Too many attempts. Wait a moment, then try again."
        : response.status === 401 ? "Sign-in failed. Check your email and password and make sure your email is verified."
        : response.status === 400 ? "Enter a valid email and password."
        : "The account service is temporarily unavailable.";
      return { error: { message } };
    }, "Signed in.");
  }

  async function signOut() {
    if (!client) return;
    if (sharedAccount) {
      setBusy(true);
      try {
        const { data } = await client.auth.getSession();
        if (data.session && data.session.user.id === user?.id) await client.auth.signOut({ scope: "local" });
      } finally {
        window.location.assign("/oauth/authorize?logout=1");
      }
      return;
    }
    await run(async () => {
      if (pilot) await endLocalPilotSession();
      return client.auth.signOut();
    }, "Signed out.");
  }

  async function createAccount() {
    if (!client) { setMessage("The authentication service is unavailable."); return; }
    const address = email.trim();
    if (!address) { setMessage("Enter your email address before registering."); return; }
    if (password.length < 12) { setMessage("Choose a password with at least 12 characters."); return; }
    await run(
      async () => {
        const result = await client.auth.signUp({ email: address, password, options: { emailRedirectTo: window.location.origin + "/account" + accountQuery } });
        if (!result.error) setSignupSubmitted(true);
        return result;
      },
      "Signup request accepted. Check your email (including spam) for a verification message. If no email arrives, registration email delivery or redirect settings need administrator attention."
    );
  }

  const permanent = Boolean(user && !user.is_anonymous && user.email_confirmed_at);
  useEffect(() => {
    if (returnGame && permanent && (profileReady || returnGame.key === "lord-of-horses")) {
      window.location.replace(returnGame.start);
    }
  }, [returnGame, permanent, profileReady]);

  return <main className="landing levelLanding"><section className="panel levelSelectPanel nileSouthAccountPanel" style={{ maxWidth: 680 }}>
    {accountHost === "shared" ? (
      <a className="nileSouthAccountLogo" href={nileSouthHome} aria-label="Nile South Games home">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/highland-logo.png" alt="Nile South Games" width="114" height="76" />
      </a>
    ) : <p className="kicker">NILE SOUTH GAMES</p>}
    <h1 className="nileSouthAccountTitle">Player account</h1>
    <p className="subtitle">{accountHost === "shared" ? "Manage the account you use across Nile South Games." : "Use your Nile South player account to sign in and resume games."}</p>
    {(accountGame || accountHost === "kings") && <p className="nileSouthAccountLinks">
      {accountHost === "kings" ? <><Link href="/">Return to Nubian Kings</Link>{" · "}<Link href="/account/games">My Nubian Kings games</Link></>
        : returnGame ? <><a href={returnGame.home}>Return to {returnGame.name}</a>{returnGame.key === "lord-of-horses" && <> · <a href="https://prototypes.nilesouth.app/">Return to prototypes</a></>}</>
        : accountGame?.key === "shared-cloth" ? <a href="https://cloth.nilesouth.app/#nsg-account-ui">My Shared Cloth games</a>
        : accountGame && <a href={accountGame.home}>Return to {accountGame.name}</a>}
    </p>}
    {accountHost === "kings" && !loading && !pilot && !user?.is_anonymous && <p style={{ margin: "1.25rem 0" }}>
      <a href="/oauth/callback?start=1" style={{ display: "inline-block", padding: "0.85rem 1.25rem", borderRadius: "0.5rem", background: "#24584c", color: "#fffaf0", fontSize: "1.125rem", fontWeight: 700, textDecoration: "none" }}>{publicAccess ? "Sign in" : "Use shared Nile South sign-in"}</a>
      {!publicAccess && <small style={{ display: "block", marginTop: "0.5rem" }}>Shared sign-in is currently available to the pilot account.</small>}
    </p>}
    {!client ? <p role="alert">Account preview is not configured. Please check its Vercel Supabase environment variables.</p>
      : loading ? <p>Checking your player session…</p>
      : sessionUnavailable ? <p role="status">Could not check your Nile South session. <button type="button" onClick={() => { setLoading(true); void refresh(); }}>Try again</button></p>
      : <>
      {user?.is_anonymous && <section aria-label="Upgrade guest account"><h2>Upgrade your guest account</h2>
        <p>Your current guest player ID will be kept, including any multiplayer seats tied to it. Add your email and verify it before setting a password.</p>
        <label htmlFor="guest-email">Email address</label>
        <input id="guest-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} />
        <button disabled={busy || !email.trim()} onClick={() => void run(() => client.auth.updateUser({ email: email.trim() }, { emailRedirectTo: window.location.origin + "/account" }), "Check your email for the verification link; return here in the same browser.")}>Send guest upgrade verification</button>
        <p>Do not sign out, clear browser data, or switch devices before verification. If the email already belongs to an account, this does not merge their multiplayer seats.</p>
      </section>}
      {!user && publicAccess && <p><a href="https://auth.nilesouth.app/account?mode=create&amp;from=nubian-kings&amp;flow=play">Create account</a> · <a href="https://auth.nilesouth.app/account/recover?from=nubian-kings&amp;flow=play">Forgot your password?</a></p>}
      {!user && !publicAccess && <>
        <nav aria-label="Account options">
          {accountHost === "kings" ? <a href="https://auth.nilesouth.app/account?mode=create&amp;from=nubian-kings&amp;flow=play">Create account</a> : <button type="button" disabled={busy} aria-pressed={mode === "create"} onClick={() => { setMode("create"); setMessage("Create account selected. Enter an email address and a password of at least 12 characters below."); }}>Create account</button>}{" "}
          <button type="button" disabled={busy} aria-pressed={mode === "login"} onClick={() => { setMode("login"); setMessage("Sign in selected. Enter your existing email and password below."); }}>{accountHost === "shared" ? "Manage your account" : "Sign in to Nubian Kings"}</button>{" "}
          <button type="button" disabled={busy} aria-pressed={mode === "guest"} onClick={() => { setMode("guest"); setMessage("Guest mode selected. Start a guest session below."); }}>Continue as guest</button>
        </nav>
        {mode === "guest" && <section><h2>Play without an account</h2><p>You can register later without changing this new guest's ID.</p>
          <button disabled={busy} onClick={() => void run(() => client.auth.signInAnonymously(), "Guest session created. You can now upgrade your guest account.")}>Start guest session</button>
        </section>}
        {mode === "create" && signupSubmitted && <section aria-live="polite"><h2>Check your email</h2><p>We have accepted your registration request. Open the confirmation email to activate your account. Check your spam or junk folder if it does not arrive.</p><button type="button" onClick={() => { setMode("login"); setMessage(""); }}>Return to sign in</button></section>}
        {(mode === "create" && !signupSubmitted || mode === "login") && <section><h2>{mode === "create" ? "Create Nile South account" : accountHost === "shared" ? "Sign in to manage your account" : "Sign in to Nubian Kings"}</h2>
          {mode === "create" && <p>Enter a valid email and a password of at least 12 characters. Already playing as a guest on another domain? Upgrade on that original domain to preserve the existing seat.</p>}
          <label htmlFor="login-email">Email</label>
          <input id="login-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} />
          <label htmlFor="login-password">Password</label>
          <input id="login-password" type="password" autoComplete={mode === "create" ? "new-password" : "current-password"} minLength={mode === "create" ? 12 : undefined} value={password} onChange={event => setPassword(event.target.value)} />
          {mode === "create" && <p aria-live="polite">{password.length === 0 ? "Password required: minimum 12 characters." : password.length < 12 ? `Password needs ${12 - password.length} more character(s).` : "Password length requirement met."}</p>}
          {mode === "login" && <p><Link href={"https://auth.nilesouth.app/account/recover" + accountQuery}>Forgot your password?</Link></p>}
          {mode === "create" ? busy ? <p role="status">Creating your account…</p> : <button type="button" onClick={() => void createAccount()}>Create account and verify email</button> :
            <button disabled={busy || !email.trim() || !password} onClick={() => void signIn()}>Sign in</button>}
        </section>}
      </>}
      {user && !permanent && !user.is_anonymous && <p>Verify your email address to finish creating your permanent account. Check the inbox for {user.email}.</p>}
      {permanent && pilot && <><h2>Your player profile</h2><p>Signed in as {user?.email}</p><p>{displayName}{username ? " · " + username : ""}</p>{publicAccess && <p><a href="https://auth.nilesouth.app/account?from=nubian-kings">Manage account</a></p>}</>}
      {permanent && !pilot && <><h2>Your player profile</h2><p>Signed in as {user?.email}</p>
        {returnGame && <p>Save your player profile to continue to {returnGame.name}.</p>}
        <label htmlFor="player-name">Account username</label>
        <p id="player-name-help">Choose a unique handle for your Nile South account. Use 3–24 letters, numbers, or underscores, starting with a letter.</p>
        <input id="player-name" maxLength={24} autoComplete="username" aria-describedby="player-name-help" value={username} onChange={event => setUsername(event.target.value)} />
        <label htmlFor="display-name">Public player name</label>
        <p id="display-name-help">Other players see this name in games and on leaderboards. You can use your account username or choose a different name (up to 40 characters).</p>
        <input id="display-name" maxLength={40} aria-describedby="display-name-help" value={displayName} onChange={event => setDisplayName(event.target.value)} />
        <div className="nileSouthAccountActions">
          <button type="button" disabled={busy} onClick={() => void saveProfile()}>Save profile</button>
          <Link className="buttonLink" href={"/account/recover" + accountQuery}>Reset your password</Link>
          <button type="button" disabled={busy} onClick={() => void signOut()}>Sign out</button>
        </div>
        {!sharedAccount && <>
        <h2>Change password</h2>
        <p>After verifying your email, set a password of at least 12 characters if you upgraded from a guest account.</p>
        <label htmlFor="new-password">New password</label>
        <input id="new-password" type="password" minLength={12} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} />
        <button disabled={busy || password.length < 12} onClick={() => void run(() => client.auth.updateUser({ password }), "Password updated.")}>Save password</button>
        </>}
      </>}
      {user && !user.is_anonymous && (!permanent || pilot) && <p><button type="button" disabled={busy} onClick={() => void signOut()}>Sign out</button></p>}
    </>}
    {message && <p role="status" aria-live="polite" style={{ padding: "0.75rem", border: "1px solid currentColor", borderRadius: "0.5rem", marginTop: "1rem" }}>{message}</p>}
  </section></main>;
}







