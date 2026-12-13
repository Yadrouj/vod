# Temporary access, not a domain migration

The production custom server answers public page GET/HEAD requests on the
original apex and www hosts with an uncached 307 to the fixed app origin.
Paths and raw queries survive, including episode selection and invite links.
There is no user-agent exception. APIs, WebSockets, admin, non-GET/HEAD
requests, files, ranges, framework data and health checks stay in place.

The original site owns canonical metadata, robots discovery and sitemaps.
The alternate site sends X-Robots-Tag: noindex, nofollow, noarchive and
permits crawling public pages so crawlers can see that header. Its sitemap
routes return 404. This is not access control or a ranking guarantee.
Do not submit an address change or alternate sitemap in Search Console.

Links shared by visitors on the alternate site stay there. Bot catalogue
buttons for the original public site point directly to the alternate during
the redirect. No other bot or Telegram service needs restarting for API
responses. Previously sent messages are not rewritten. Bundled APK links
are relative. Browser storage, service workers and cookies are origin-scoped.
If DNS/TLS is blocked before the original site can respond, visitors must
open a direct alternate link.

To switch off the 307 and restore original catalogue buttons, set
`SARVNEMA_TEMPORARY_REDIRECT=0` in the app's runtime environment and
recreate only the app service following the deployment guide. This setting
is read at runtime; no image rebuild or nginx change is necessary. A code
rollback still goes through Git. Verify the original homepage returns 200,
the alternate remains noindex and both hosts still serve assets directly.
