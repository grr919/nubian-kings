const level = document.querySelector('#level');

for (const section of document.querySelectorAll('[data-rpc]')) {
  const status = section.querySelector('[role="status"]');
  const table = section.querySelector('table');
  const rows = table.querySelector('tbody');
  let request;

  async function load() {
    request?.abort();
    request = new AbortController();
    const { signal } = request;
    status.textContent = 'Loading standings…';
    table.hidden = true;
    try {
      const url = new URL('https://szsucxaqxxxarwwypvqh.supabase.co/rest/v1/rpc/' + section.dataset.rpc);
      if (level) url.searchParams.set('p_level', level.value);
      const response = await fetch(url, { headers: { apikey: 'sb_publishable_tzzyIrUa0Su_-ouMVibVww_XHDkYPRW' }, signal });
      if (!response.ok) throw new Error('Standings unavailable');
      const standings = await response.json();
      if (signal.aborted) return;
      rows.replaceChildren(...standings.map(({ rank, name, wins }) => {
        const row = document.createElement('tr');
        for (const value of [rank, name, wins]) row.insertCell().textContent = value;
        return row;
      }));
      table.hidden = standings.length === 0;
      status.textContent = standings.length ? '' : 'No ranked wins yet.';
    } catch {
      if (!signal.aborted) status.textContent = 'Standings are temporarily unavailable.';
    }
  }

  level?.addEventListener('change', load);
  void load();
}
