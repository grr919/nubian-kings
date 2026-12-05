import { createHash, randomBytes } from "node:crypto";
import { createClient, type Session, type User } from "@supabase/supabase-js";
import { validateNileSouthProfile } from "../../../lib/nile-south-profile";
import { gameQuery, nileSouthGame, nileSouthHome, playAccountQuery } from "../../../lib/nile-south-sign-in-games";

const authOrigin = "https://auth.nilesouth.app";
const kingsOrigin = "https://kings.nilesouth.app";
const path = "/oauth/authorize";
const sessionCookie = "__Host-nile-south-pilot";
const refreshCookie = "__Host-nile-south-pilot-refresh";
const refreshMaxAge = 30 * 86400;
const requiredCallbacks = [
  { ...nileSouthGame("nubian-kings")!, id: () => process.env.NILE_SOUTH_KINGS_CLIENT_ID },
  { ...nileSouthGame("coptic-wizards-hoard")!, id: () => process.env.NILE_SOUTH_HOARD_CLIENT_ID },
];

const publicCallbacks = [
  { ...nileSouthGame("a-mighty-herd")!, id: () => process.env.NILE_SOUTH_HERD_CLIENT_ID },
  { ...nileSouthGame("adwa")!, id: () => process.env.NILE_SOUTH_ADWA_CLIENT_ID },
  { ...nileSouthGame("shared-cloth")!, id: () => process.env.NILE_SOUTH_CLOTH_CLIENT_ID },
  { ...nileSouthGame("quest-for-the-nile")!, id: () => process.env.NILE_SOUTH_QUEST_CLIENT_ID },
];

const otherCallbacks = [
  { ...nileSouthGame("lord-of-horses")!, id: () => process.env.NILE_SOUTH_HORSES_CLIENT_ID },
  { ...nileSouthGame("khufu")!, id: () => process.env.NILE_SOUTH_GIZA_CLIENT_ID },
  { ...nileSouthGame("aksum-fields")!, id: () => process.env.NILE_SOUTH_AKSUM_CLIENT_ID },
];

function activeCallbacks() {
  return [...requiredCallbacks, ...publicCallbacks, ...otherCallbacks].filter(game => game.id());
}

function gameFrom(url: URL) {
  const from = url.searchParams.getAll("from");
  return from.length === 1 ? activeCallbacks().find(game => game.key === from[0]) : undefined;
}

function response(status: number, body: string | null = null, extra: Record<string, string> = {}) {
  return new Response(body, { status, headers: {
    "Cache-Control": "no-store",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    ...extra,
  } });
}

const logoUrl = "https://nilesouth.app/highland-logo.jpg";
const pageStyles = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    min-height: 100svh;
    display: grid;
    place-items: center;
    padding: clamp(1rem, 5vw, 4rem);
    background: radial-gradient(ellipse at 12% 9%, #356f65 0%, transparent 52%),
                radial-gradient(ellipse at 96% 100%, #854735 0%, transparent 56%), #172f37;
    color: #253b36;
    font: 1rem/1.55 system-ui, sans-serif;
  }
  main {
    width: min(100%, 29rem);
    padding: clamp(1.5rem, 6vw, 3rem);
    border: 1px solid #e8d8b9;
    border-top: 5px solid #d5a759;
    border-radius: 1.25rem;
    background: #fff9ed;
    box-shadow: 0 24px 70px #101d2b55;
    text-align: center;
  }
  img {
    display: block;
    width: min(100%, 13.5rem);
    height: auto;
    margin: 0 auto 1.35rem;
    border-radius: .65rem;
  }
  h1 {
    margin: 0 0 1.55rem;
    color: #183e38;
    font: 600 clamp(1.8rem, 6vw, 2.45rem)/1.15 Georgia, serif;
  }
  p { margin: 0 0 1.25rem; }
  p:last-child { margin-bottom: 0; }
  form { display: grid; gap: 1.05rem; }
  .sign-in-links { margin-top: .75rem; }
  label { display: grid; gap: .4rem; text-align: left; font-weight: 650; }
  input, button { font: inherit; border-radius: .55rem; min-height: 3rem; }
  input {
    width: 100%;
    padding: .65rem .8rem;
    border: 1px solid #90836c;
    background: #fffdfa;
    color: #213732;
  }
  button {
    margin-top: .4rem;
    padding: .65rem 1rem;
    border: 1px solid transparent;
    background: #245c50;
    color: #fff9ed;
    font-weight: 700;
    cursor: pointer;
  }
  button:hover { background: #19483e; }
  a { color: #245c50; text-underline-offset: .18em; }
  :focus-visible { outline: 3px solid #a65432; outline-offset: 3px; }
  [role="alert"] {
    padding: .65rem .85rem;
    border-radius: .55rem;
    background: #f8e3d8;
    color: #792f20;
  }
`;
const styleHash = createHash("sha256").update(pageStyles).digest("base64");

function page(body: string, status = 200, options: {
  title?: string;
  scriptNonce?: string;
  connectOrigins?: string;
  cookiesToSet?: string[];
} = {}) {
  const title = options.title ?? "Nile South sign-in";
  const scriptPolicy = options.scriptNonce ? ` script-src 'nonce-${options.scriptNonce}';` : "";
  const connectPolicy = options.connectOrigins ? ` connect-src ${options.connectOrigins};` : "";
  const result = response(status, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>${pageStyles}</style>
</head>
<body>
<main>
<a href="https://nilesouth.app/" aria-label="Nile South Games home"><img src="${logoUrl}" alt="Nile South Games" width="420" height="280"></a>
<h1>${title}</h1>
${body}
</main>
</body>
</html>`, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": `default-src 'none'; style-src 'sha256-${styleHash}'; img-src ${logoUrl};${scriptPolicy}${connectPolicy} form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
  });
  return withCookies(result, options.cookiesToSet);
}

function idFrom(url: URL) {
  const ids = url.searchParams.getAll("authorization_id");
  return ids.length === 1 && /^[a-zA-Z0-9_-]{1,128}$/.test(ids[0]) ? ids[0] : null;
}

function entry(id: string, game?: ReturnType<typeof gameFrom>) {
  return authOrigin + path + "?authorization_id=" + id + gameQuery(game, "&");
}

function restartSignIn(game?: ReturnType<typeof gameFrom>) {
  if (!game) return response(303, null, { Location: nileSouthHome });
  return page('<p><a href="' + game.start + '">Return to ' + game.name + '</a></p>');
}

async function beginSignIn(url: URL, game?: ReturnType<typeof gameFrom>) {
  const settings = config();
  if (!settings) return response(404);
  const states = url.searchParams.getAll("state");
  const challenges = url.searchParams.getAll("code_challenge");
  const validPkceValue = /^[A-Za-z0-9_-]{43}$/;
  const clientId = game?.id();
  if (!game || !clientId || states.length !== 1 || challenges.length !== 1 ||
      !validPkceValue.test(states[0]) || !validPkceValue.test(challenges[0])) return response(400);

  const authorize = new URL("/auth/v1/oauth/authorize", settings.url);
  authorize.search = new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: game.callback,
    state: states[0], code_challenge: challenges[0], code_challenge_method: "S256",
  }).toString();
  if (game.key === "aksum-fields") authorize.searchParams.set("scope", "openid profile");

  // Supabase supplies the authorization ID in its redirect. Attach the game before
  // sending the browser to the sign-in page, where that ID can expire or be consumed.
  const result = await fetch(authorize, {
    cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  const location = result?.headers.get("location");
  if (location && URL.canParse(location, authorize)) {
    const destination = new URL(location, authorize);
    const id = idFrom(destination);
    if (id && [authOrigin, kingsOrigin].includes(destination.origin) && destination.pathname === path) {
      return response(303, null, { Location: entry(id, game) });
    }
  }
  return response(303, null, { Location: authorize.href });
}

function loginForm(id: string, game?: ReturnType<typeof gameFrom>, failed = false) {
  return page((failed ? '<p role="alert">Sign-in was unsuccessful.</p>' : "") +
    (game ? '<p>Sign in to return to ' + game.name + '.</p>' : "") +
    '<form method="post" action="' + entry(id, game).replaceAll("&", "&amp;") + '">' +
    '<label>Email <input type="email" name="email" autocomplete="username" required></label>' +
    '<label>Password <input type="password" name="password" autocomplete="current-password" required></label>' +
    '<button name="action" value="login">Sign in</button></form>' +
    (process.env.NILE_SOUTH_SSO_ACCESS === "public"
      ? '<p class="sign-in-links"><a href="/account?mode=create' + playAccountQuery(game, "&").replaceAll("&", "&amp;") + '">Create account</a> · <a href="/account/recover' + playAccountQuery(game).replaceAll("&", "&amp;") + '">Forgot password?</a></p>' : ""),
    failed ? 401 : 200);
}

function config() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const pilotUserIds = (process.env.NILE_SOUTH_SSO_PILOT_USER_ID ?? "").split(",").map(id => id.trim()).filter(Boolean);
  const publicAccess = process.env.NILE_SOUTH_SSO_ACCESS === "public";
  const clientsReady = requiredCallbacks.every(game => game.id()) && (!publicAccess || publicCallbacks.every(game => game.id()));
  return url && key && (pilotUserIds.length || publicAccess) && clientsReady ? { url, key, pilotUserIds, publicAccess } : null;
}

function eligibleAccount(user: User | null, settings: NonNullable<ReturnType<typeof config>>): user is User {
  return Boolean(user?.id && !user.is_anonymous && user.email_confirmed_at &&
    (settings.publicAccess || settings.pilotUserIds.includes(user.id)));
}

function supabase(settings: NonNullable<ReturnType<typeof config>>) {
  return createClient(settings.url, settings.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

function cookie(name: string, value: string, age: number) {
  return `${name}=${value}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax`;
}

function readCookie(request: Request, name: string) {
  const prefix = name + "=";
  return request.headers.get("cookie")?.split(";").map(value => value.trim())
    .find(value => value.startsWith(prefix))?.slice(prefix.length);
}

function withCookies(result: Response, cookies: string[] = []) {
  for (const value of cookies) result.headers.append("Set-Cookie", value);
  return result;
}

function sessionCookies(session: { access_token: string; refresh_token: string; expires_in: number }) {
  return [
    cookie(sessionCookie, session.access_token, Math.max(1, Math.floor(Math.min(session.expires_in, 900)) - 30)),
    cookie(refreshCookie, session.refresh_token, refreshMaxAge),
  ];
}

async function sharedSession(request: Request, settings: NonNullable<ReturnType<typeof config>>) {
  const jwt = readCookie(request, sessionCookie);
  const refreshToken = readCookie(request, refreshCookie);
  try {
    const client = supabase(settings);
    if (jwt && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(jwt)) {
      const { data: { user }, error } = await client.auth.getUser(jwt);
      if (!error && eligibleAccount(user, settings)) return { jwt, user, cookies: [] };
      if (error && (error.status === 0 || error.status === undefined || error.status >= 500)) return { unavailable: true };
    }
    if (!refreshToken || !/^[\w-]{8,512}$/.test(refreshToken)) return null;
    const { data: { session, user }, error } = await client.auth.refreshSession({ refresh_token: refreshToken });
    if (error && (error.status === 0 || error.status === undefined || error.status >= 500)) return { unavailable: true };
    if (!session || !eligibleAccount(user, settings)) return null;
    return { jwt: session.access_token, user, cookies: sessionCookies(session) };
  } catch {
    return { unavailable: true };
  }
}

async function manageSharedAccount(request: Request, settings: NonNullable<ReturnType<typeof config>>, form: FormData) {
  const action = form.get("action");
  if (action !== "account" && action !== "save-profile") return response(400);

  const session = await sharedSession(request, settings);
  if (session?.unavailable) return response(503);
  if (!session?.jwt) return response(401);

  const json = (body: unknown, status = 200) => withCookies(response(status, JSON.stringify(body), {
    "Content-Type": "application/json; charset=utf-8",
  }), session.cookies);
  const profileDb = createClient(settings.url, settings.key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: "Bearer " + session.jwt } },
  });

  if (action === "save-profile") {
    const fields = validateNileSouthProfile({ username: form.get("username"), displayName: form.get("displayName") });
    if ("error" in fields) return json(fields, 400);
    const { data, error } = await profileDb.from("nsg_player_profiles")
      .upsert({ user_id: session.user.id, username: fields.username, display_name: fields.displayName, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
      .select("username,display_name").single();
    if (error?.code === "23505") return json({ error: "That account username is already taken." }, 409);
    if (error) return json({ error: "Could not save your player profile." }, 503);
    return json({ profile: data });
  }

  const { data, error } = await profileDb.from("nsg_player_profiles")
    .select("username,display_name").eq("user_id", session.user.id).maybeSingle();
  const { id, email, email_confirmed_at } = session.user;
  return json({
    user: { id, email, email_confirmed_at, is_anonymous: false },
    profile: data,
    profileError: Boolean(error),
  });
}

async function checkSharedSession(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !activeCallbacks().some(game => new URL(game.callback).origin === origin)) return response(403);
  const cors = {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
  };
  const settings = config();
  const session = settings && await sharedSession(request, settings);
  if (session?.unavailable) return response(503, null, cors);
  if (!session?.jwt) return response(401, null, cors);
  return withCookies(response(204, null, cors), session.cookies);
}

const autoSignInScript = "(() => {\n  const entryPaths = {\n    \"kings.nilesouth.app\": [\"/\", \"/account\"],\n    \"herd.nilesouth.app\": [\"/\"],\n    \"hoard.nilesouth.app\": [\"/\", \"/index.html\", \"/play.html\"],\n    \"adwa.nilesouth.app\": [\"/\", \"/index.html\", \"/multiplayer.html\"],\n    \"cloth.nilesouth.app\": [\"/\", \"/index.html\"],\n    \"nile.nilesouth.app\": [\"/\", \"/index.html\", \"/quest-for-the-nile-game.html\"],\n  };\n  const paths = entryPaths[location.hostname];\n  if (!paths || !paths.includes(location.pathname)) return;\n  const callback = \"/oauth/callback\";\n  const pending = \"nile-south-auto-sign-in\";\n  const failure = new URLSearchParams(location.search).get(\"sso\") === \"failed\";\n  if (!failure && location.search && location.search !== \"?online=1\") return;\n  if (location.hash && location.hash !== \"#nsg-account-ui\") return;\n\n  async function recognizeSession() {\n    const previous = JSON.parse(sessionStorage.getItem(pending) || \"null\");\n    if (failure) {\n      sessionStorage.removeItem(pending);\n      return;\n    }\n\n    const local = await fetch(callback, {\n      method: \"POST\",\n      headers: { \"x-nile-south-session\": \"1\" },\n      cache: \"no-store\",\n      signal: AbortSignal.timeout(5000),\n    });\n    const session = local.status === 200 ? await local.json() : null;\n    if (session?.accessToken) {\n      sessionStorage.removeItem(pending);\n      if (!previous || Date.now() - previous.started > 600000) return;\n      const target = new URL(previous.href, location.origin);\n      if (target.origin === location.origin && paths.includes(target.pathname) && target.href !== location.href) {\n        location.replace(target.href);\n      }\n      return;\n    }\n\n    if (previous && Date.now() - previous.started < 600000) return;\n    const shared = await fetch(\"https://auth.nilesouth.app/oauth/authorize?session-check=1\", {\n      credentials: \"include\",\n      cache: \"no-store\",\n      redirect: \"error\",\n      signal: AbortSignal.timeout(5000),\n    });\n    if (shared.status !== 204 || document.visibilityState === \"hidden\") return;\n    sessionStorage.setItem(pending, JSON.stringify({\n      started: Date.now(),\n      href: location.pathname + location.search + location.hash,\n    }));\n    location.replace(callback + \"?start=1\");\n  }\n\n  function start() {\n    if (document.visibilityState === \"hidden\") return;\n    document.removeEventListener(\"visibilitychange\", start);\n    void recognizeSession().catch(() => {});\n  }\n\n  document.addEventListener(\"visibilitychange\", start);\n  start();\n})();\n";

async function authorization(request: Request, id: string, approve: boolean, originGame?: ReturnType<typeof gameFrom>) {
  const settings = config();
  if (!settings) return response(404);
  const session = await sharedSession(request, settings);
  if (session?.unavailable) return page("<p>The sign-in service is temporarily unavailable. Please try again.</p>", 503);
  if (!session?.jwt || !session.user) return loginForm(id, originGame);
  const { jwt, user, cookies } = session;
  const finish = (result: Response) => withCookies(result, cookies);

  const endpoint = settings.url + "/auth/v1/oauth/authorizations/" + id;
  const headers = { apikey: settings.key, Authorization: "Bearer " + jwt, "Content-Type": "application/json" };
  const details = await fetch(endpoint, { headers, cache: "no-store", redirect: "error" });
  if (!details.ok) {
    if (details.status >= 500 || details.status === 429) {
      return finish(page("<p>The sign-in service is temporarily unavailable. Please try again.</p>", 503));
    }
    return finish(restartSignIn(originGame));
  }
  const data = await details.json();

  if (typeof data.redirect_url === "string") return finish(callbackRedirect(data.redirect_url, originGame?.callback));
  const game = activeCallbacks().find(game => game.id() === data.client?.id && game.callback === data.redirect_uri);
  if (!game || (originGame && originGame.key !== game.key) || data.authorization_id !== id || data.user?.id !== user.id) {
    return finish(response(403));
  }
  if (!approve && (game.key === "quest-for-the-nile" || game.key === "lord-of-horses")) {
    return finish(page('<p>Continue to ' + game.name + ' with your Nile South account.</p><form method="post" action="' +
      entry(id, game).replaceAll("&", "&amp;") + '"><button name="action" value="approve">Continue</button></form>'));
  }

  const consent = await fetch(endpoint + "/consent", {
    method: "POST", headers, body: JSON.stringify({ action: "approve" }), cache: "no-store", redirect: "error",
  });
  if (!consent.ok) {
    if (consent.status >= 500 || consent.status === 429) {
      return finish(page("<p>The sign-in service is temporarily unavailable. Please try again.</p>", 503));
    }
    return finish(restartSignIn(game));
  }
  return finish(callbackRedirect((await consent.json()).redirect_url, game.callback));
}

function callbackRedirect(destination: unknown, expected?: string) {
  if (typeof destination !== "string") return response(403);
  let url: URL;
  try {
    url = new URL(destination);
  } catch {
    return response(403);
  }
  const base = url.origin + url.pathname;
  if (url.username || url.password || url.hash || !activeCallbacks().some(callback => callback.callback === base) ||
      (expected && expected !== base)) return response(403);
  return response(303, null, { Location: url.href });
}

function signedOutPage() {
  const nonce = randomBytes(16).toString("base64");
  const endpoints = activeCallbacks().map(game => game.callback);
  const gameOrigins = endpoints.map(endpoint => new URL(endpoint).origin).join(" ");
  const body = `<p id="status" role="status">Clearing your shared game sessions…</p>
<noscript><p>JavaScript is required to clear the game sessions.</p></noscript>
<script nonce="${nonce}">
const statusLine = document.getElementById("status");
Promise.allSettled(${JSON.stringify(endpoints)}.map(async endpoint => {
  const result = await fetch(endpoint, {
    method: "DELETE", credentials: "include", cache: "no-store", redirect: "error",
    headers: { "x-nile-south-session": "1" }, signal: AbortSignal.timeout(8000),
  });
  if (result.status !== 204) throw new Error("Could not clear a game session.");
})).then(results => {
  statusLine.textContent = results.every(result => result.status === "fulfilled")
    ? "Signed out of the Nile South pilot in this browser."
    : "A game session could not be cleared. Reload this page to retry.";
});
</script>`;
  return page(body, 200, {
    title: "Nile South sign-out",
    scriptNonce: nonce,
    connectOrigins: gameOrigins,
    cookiesToSet: [cookie(sessionCookie, "", 0), cookie(refreshCookie, "", 0)],
  });
}

const directSignInScript = "(() => {\n  const paths = {\n    \"kings.nilesouth.app\": [\"/\", \"/account\"],\n    \"herd.nilesouth.app\": [\"/\"],\n    \"hoard.nilesouth.app\": [\"/\", \"/index.html\", \"/play.html\"],\n    \"adwa.nilesouth.app\": [\"/\", \"/index.html\", \"/multiplayer.html\"],\n    \"cloth.nilesouth.app\": [\"/\", \"/index.html\"],\n    \"nile.nilesouth.app\": [\"/\", \"/index.html\", \"/quest-for-the-nile-game.html\", \"/quest-for-the-nile-game.html?online=1\"],\n  };\n  const returnTo = location.pathname + location.search;\n  if (!paths[location.hostname]?.includes(returnTo)) return;\n  if (location.hash && location.hash !== \"#nsg-account-ui\") return;\n\n  const attemptKey = \"nile-south-direct-sign-in\";\n  async function checkSession() {\n    const loading = document.createElement(\"div\");\n    loading.setAttribute(\"role\", \"status\");\n    loading.textContent = \"Checking your Nile South session…\";\n    Object.assign(loading.style, {\n      position: \"fixed\", inset: \"0\", zIndex: \"2147483647\",\n      display: \"grid\", placeItems: \"center\", padding: \"1rem\",\n      textAlign: \"center\", background: \"#fff9ed\", color: \"#183e38\",\n      font: \"600 1rem system-ui, sans-serif\",\n    });\n    const show = setTimeout(() => document.body.append(loading), 100);\n    const release = setTimeout(() => loading.remove(), 2500);\n    let navigating = false;\n    try {\n      const request = { cache: \"no-store\", signal: AbortSignal.timeout(1600) };\n      const local = await fetch(\"/oauth/callback\", {\n        ...request, method: \"POST\", headers: { \"x-nile-south-session\": \"1\" },\n      });\n      if (local.status === 200 && (await local.json()).accessToken) {\n        sessionStorage.removeItem(attemptKey);\n        return;\n      }\n      if (Date.now() - Number(sessionStorage.getItem(attemptKey)) < 20000) return;\n      const shared = await fetch(\"https://auth.nilesouth.app/oauth/authorize?session-check=1\", {\n        ...request, credentials: \"include\", redirect: \"error\",\n      });\n      if (shared.status !== 204 || document.visibilityState === \"hidden\") return;\n      const query = new URLSearchParams({ start: \"1\", return_to: returnTo + location.hash });\n      sessionStorage.setItem(attemptKey, String(Date.now()));\n      location.replace(\"/oauth/callback?\" + query);\n      navigating = true;\n    } catch {\n      // Keep the game available when the sign-in service is slow or unreachable.\n    } finally {\n      if (!navigating) {\n        clearTimeout(show);\n        clearTimeout(release);\n        loading.remove();\n      }\n    }\n  }\n  function start() {\n    if (document.visibilityState === \"hidden\") return;\n    document.removeEventListener(\"visibilitychange\", start);\n    void checkSession();\n  }\n  document.addEventListener(\"visibilitychange\", start);\n  start();\n})();\n";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (process.env.NILE_SOUTH_SSO_PILOT !== "enabled" || (url.origin !== kingsOrigin && url.origin !== authOrigin)) {
    return response(404);
  }
  const scriptVersion = url.searchParams.get("client-script");
  if (url.origin === authOrigin && (scriptVersion === "1" || scriptVersion === "2")) {
    return response(200, scriptVersion === "2" ? directSignInScript : autoSignInScript, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "X-Content-Type-Options": "nosniff",
    });
  }
  if (url.origin === authOrigin && url.searchParams.get("session-check") === "1") return checkSharedSession(request);
  if (url.origin === authOrigin && url.searchParams.get("logout") === "1") {
    return page('<p>Sign out of shared Nile South sign-in in this browser.</p><form method="post" action="/oauth/authorize?logout=1"><button name="action" value="logout">Sign out</button></form>', 200, { title: "Nile South sign-out" });
  }
  const game = gameFrom(url);
  if (url.origin === authOrigin && url.searchParams.get("begin") === "1") return beginSignIn(url, game);
  const id = idFrom(url);
  if (!id) {
    if (url.origin === authOrigin && !url.searchParams.has("authorization_id")) return restartSignIn(game);
    return response(400);
  }
  if (url.origin === kingsOrigin) return response(303, null, { Location: entry(id, game) });
  return authorization(request, id, false, game);
}

async function passwordSession(settings: NonNullable<ReturnType<typeof config>>, form: FormData): Promise<{ status: 400 | 401 | 429 | 503 } | { session: Session }> {
  const email = form.get("email");
  const password = form.get("password");
  if (typeof email !== "string" || typeof password !== "string" ||
      !email.trim() || !password || email.length > 320 || password.length > 4096) {
    return { status: 400 };
  }

  try {
    const { data: { session, user }, error } = await supabase(settings).auth.signInWithPassword({ email: email.trim(), password });
    if (error?.status === 429) return { status: 429 };
    if (error && (error.status === 0 || error.status === undefined || error.status >= 500)) return { status: 503 };
    if (error || !session || !eligibleAccount(user, settings)) return { status: 401 };
    return { session };
  } catch {
    return { status: 503 };
  }
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const settings = config();
  if (process.env.NILE_SOUTH_SSO_PILOT !== "enabled" || url.origin !== authOrigin || !settings) return response(404);
  if (request.headers.get("origin") !== authOrigin) return response(403);
  const id = idFrom(url);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") return response(400);
  const form = await request.formData();
  if (url.searchParams.get("account-session") === "1") {
    if (form.get("action") !== "sign-in") return manageSharedAccount(request, settings, form);
    const result = await passwordSession(settings, form);
    if ("status" in result) return response(result.status);
    return withCookies(response(204), sessionCookies(result.session));
  }
  if (url.searchParams.get("logout") === "1" && form.get("action") === "logout") return signedOutPage();
  if (!id) return response(400);
  const game = gameFrom(url);
  if (form.get("action") === "approve") return authorization(request, id, true, game);
  if (form.get("action") !== "login") return response(400);
  const result = await passwordSession(settings, form);
  if ("status" in result) return result.status === 400 ? response(400) : loginForm(id, game, true);
  return withCookies(response(303, null, { Location: entry(id, game) }), sessionCookies(result.session));
}


