export const nileSouthHome = "https://nilesouth.app/";

const games = [
  { key: "nubian-kings", name: "Nubian Kings", home: "https://kings.nilesouth.app/" },
  { key: "coptic-wizards-hoard", name: "Coptic Wizard’s Hoard", home: "https://hoard.nilesouth.app/" },
  { key: "a-mighty-herd", name: "A Mighty Herd", home: "https://herd.nilesouth.app/" },
  { key: "adwa", name: "Adwa", home: "https://adwa.nilesouth.app/" },
  { key: "shared-cloth", name: "Shared Cloth", home: "https://cloth.nilesouth.app/" },
  { key: "quest-for-the-nile", name: "Quest for the Nile", home: "https://nile.nilesouth.app/" },
  { key: "lord-of-horses", name: "Lord of Horses", home: "https://lord-of-horses.vercel.app/", callback: "/api/nile-south" },
  { key: "khufu", name: "Khufu", home: "https://khufu.nilesouth.app/", callback: "/api/account" },
  { key: "aksum-fields", name: "The Aksum Fields", home: "https://aksum.nilesouth.app/", callback: "/auth/callback", start: "/auth/start" },
];

export function nileSouthGame(key: string | null) {
  const game = games.find(game => game.key === key);
  if (!game) return undefined;
  const callback = new URL(game.callback ?? "/oauth/callback", game.home).href;
  return { ...game, callback, start: game.start ? new URL(game.start, game.home).href : callback + "?start=1" };
}

export function accountGameFrom(from: string | null, referrer: string) {
  const explicitGame = nileSouthGame(from === "kings" ? "nubian-kings" : from);
  if (explicitGame || !referrer) return explicitGame;
  try {
    const origin = new URL(referrer).origin;
    return nileSouthGame(games.find(game => new URL(game.home).origin === origin)?.key ?? null);
  } catch {
    return undefined;
  }
}

export function gameQuery(game: ReturnType<typeof nileSouthGame>, separator = "?") {
  return game ? separator + "from=" + game.key : "";
}

export function playAccountQuery(game: ReturnType<typeof nileSouthGame>, separator = "?") {
  return game ? gameQuery(game, separator) + "&flow=play" : "";
}


