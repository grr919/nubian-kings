"use client";

import { useEffect, useState } from "react";

type Entry = { rank: number; name: string; wins: number };

export default function Standings({ level, opponent }: { level: string; opponent: "people" | "computer" }) {
  const [rows, setRows] = useState<Entry[]>([]);
  const [status, setStatus] = useState("Loading standings…");
  const titleId = `${level}-${opponent}`;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
        if (!base || !key) throw new Error("Standings unavailable");
        const rpc = opponent === "computer" ? "nk_computer_leaderboard" : "nk_leaderboard";
        const url = new URL("/rest/v1/rpc/" + rpc, base);
        url.searchParams.set("p_level", level);
        const response = await fetch(url, { headers: { apikey: key }, signal });
        if (!response.ok) throw new Error("Standings unavailable");
        const entries: Entry[] = await response.json();
        if (signal.aborted) return;
        setRows(entries);
        setStatus(entries.length ? "" : "No ranked wins yet.");
      } catch {
        if (!signal.aborted) setStatus("Standings are temporarily unavailable.");
      }
    }

    void load();
    return () => controller.abort();
  }, [level, opponent]);

  return (
    <section>
      <h3 id={titleId}>{opponent === "people" ? "Against people" : "Against the computer"}</h3>
      <p role="status" hidden={!status}>{status}</p>
      {rows.length > 0 && (
        <table aria-labelledby={`${level} ${titleId}`}>
          <thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Wins</th></tr></thead>
          <tbody>{rows.map((entry, index) => (
            <tr key={index}><td>{entry.rank}</td><td>{entry.name}</td><td>{entry.wins}</td></tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}
