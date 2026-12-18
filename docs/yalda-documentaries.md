# Yalda and documentary discovery

- The homepage Yalda banner runs December 18–22, 2026, Tehran time. Set SARVNEMA_YALDA=always for a preview or SARVNEMA_YALDA=off to disable it.
- The social buttons link to [Telegram](https://t.me/sarvnema) and [Instagram](https://www.instagram.com/sarvnemair/); SARVNEMA_INSTAGRAM can override the Instagram profile.
- The permanent /documentaries page combines a SarvNema genre shelf with links to original title pages and category listings. It never downloads or proxies source videos.
- Run npm run scrape-documentaries to update the independent listings file in VOD_DATA_DIR (default public/data). The job honors robots rules, only accepts same-origin title links, and preserves each source's last usable list. If every source fails, it leaves the file intact.
- Run npm run refresh-catalogs to attempt the enabled film, series and music jobs once outside the usual scheduling window. It honors the shared lock, capacity checks, and job deadlines. Exit 75 means the host was busy or already running maintenance. The nightly schedule is unchanged.

Artwork: built-in image generation; optimized WebP at public/brand/yalda-night-2026.webp.

Prompt: Use case: photorealistic-natural. Asset type: wide SarvNema homepage Yalda campaign banner, artwork only. Scene: a Persian Yalda night table, restrained still life of split jewel-red pomegranates, a couple of watermelon slices and a softly lit candle nestled on a dark handwoven Persian textile. Refined cinematic editorial photography, plum-black shadows, pomegranate red and warm amber. Focus the fruit on the left and center-left; the right third should stay dark and uncluttered for the site's right-to-left text. Keep the central fruit readable in a narrower crop, landscape. No text, letters, logos, or watermark.
