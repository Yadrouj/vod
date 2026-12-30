// Network-free public API fixture. Fail closed for every unlisted request.
globalThis.fetch = async (value, options = {}) => {
  const url = new URL(value);
  if (url.hostname === "bamabin.com") {
    const page = (body, status = 200) => Object.defineProperty(new Response(body, { status }), "url", { value: url.href });
    if (url.pathname === "/robots.txt") return page("User-agent: *\nAllow: /");
    if (url.pathname === "/wp-json/wp/v2/types") return page("", 404);
    if (url.pathname === "/") return page('<a href="/movies/">Movies</a><a href="https://other.example/movies/wrong">Wrong</a><a href="/movies/fixture-film-2026/">Film</a>');
    if (url.pathname === "/movies/fixture-film-2026/") return page('<h1>Fixture Film</h1><a href="https://www.imdb.com/title/tt6543210/">IMDb</a><a href="https://cdn.example/Fixture.Film.2026.1080p.mkv">1080p</a>');
    throw new Error("Unexpected archive request");
  }
  if (url.hostname === "nightmovie.org" && url.pathname === "/robots.txt") return new Response("", { status: 403 });
  if (url.hostname !== "familymovie.tr" || (options.method && options.method !== "GET")) throw new Error("Unexpected fixture request");
  if (url.pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /api/auth/\n", { status: 200 });
  if (url.pathname === "/api/media") {
    const offset = Number(url.searchParams.get("offset"));
    const items = [1,2,3].slice(offset, offset + 2).map(id => ({ id: String(id), title: `Fixture Film ${id}`, type: "movie", year: "2026", updatedAt: "2026-10-31T00:00:00Z" }));
    return Response.json({ items, total: 3, hasMore: offset + items.length < 3 });
  }
  if (url.pathname === "/api/media/single") {
    const id = url.searchParams.get("id");
    if (id === process.env.PUBLIC_VOD_FIXTURE_FAIL_ID) return new Response("Temporarily unavailable", { status: 503 });
    return Response.json({ id, title: `Fixture Film ${id}`, type: "movie", year: "2026", updatedAt: "2026-10-31T00:00:00Z", downloads: [
      { quality: "1080p", url: `https://cdn.example/Fixture.Film.${id}.2026.1080p.SoftSub.mkv?md5=fixture&expires=${Math.floor(Date.now()/1000) + 86400}` },
      { quality: "720p", url: `https://cdn.example/Fixture.Film.${id}.2026.Trailer.mp4` },
    ] });
  }
  throw new Error(`Unexpected fixture path: ${url.pathname}`);
};
