import { pilotAccessToken } from "@/lib/nile-south-pilot";
import { browserSupabase } from "@/lib/supabase-browser";

type Level = "beginner" | "amateur" | "master";
type SoloResult = {
  phase: string;
  winnerId?: string;
  players: ReadonlyArray<{ id: string; controller: string }>;
  computerGameId?: string;
};

export function trackComputerGame(level: Level, state: SoloResult) {
  state.computerGameId ??= crypto.randomUUID();
  const human = state.players.find(player => player.controller === "human");
  if (state.phase !== "complete" || !human || state.winnerId !== human.id
    || state.players.length < 2 || state.players.some(player => player !== human && player.controller !== "npc")) return;

  const request = {
    p_game_id: state.computerGameId,
    p_level: level,
    p_result: { phase: state.phase, winnerId: state.winnerId, humanId: human.id, computerOpponents: true }
  };
  void submit(request).catch(() => {});
}

async function submit(request: object) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return;
  const client = browserSupabase();
  if (!client) return;
  const pilot = await pilotAccessToken();
  const token = pilot ?? (await client.auth.getSession()).data.session?.access_token;
  if (!token) return;
  await fetch(url + "/rest/v1/rpc/nk_record_computer_win", {
    method: "POST",
    keepalive: true,
    headers: { apikey: key, Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: JSON.stringify(request)
  });
}
