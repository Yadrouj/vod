# Torrent transfers in SarvNema

Open **Torrents → Send to Telegram**, or use the Telegram button on a result. The picker accepts a public BitTorrent v1 or hybrid .torrent file up to 4 MiB. Archive items and distribution releases are looked up again at the publisher. Generic directory URLs stay in the browser.

For a public magnet, paste it and select **List files**. Opening the panel alone does not contact trackers. The browser discards custom trackers, credentials, web seeds and peer addresses. The lookup shares the public v1 info hash with the approved trackers and requests metadata from peers using [BEP 9](https://www.bittorrent.org/beps/bep_0009.html) and [BEP 10](https://www.bittorrent.org/beps/bep_0010.html). The server checks the returned dictionary against the magnet, including the second hash for hybrid links, before running the same file checks used for uploads.

If no peer responds within 24 seconds, try a publisher-provided .torrent. Pure v2 magnets need a v1 or hybrid alternative. The file transfer starts only after the selected file and Telegram destination are confirmed.

Choose a file and sign in with Telegram, or open the bot's Mini App and select Torrents. The server verifies the signed Telegram login or Mini App data and sends only to that user's private chat. Permission to transfer the file must be confirmed before a job can start. The user can close the dialog and check progress again in the same browser tab. Cancellation is available until uploading begins.

## Switching from a browser to Telegram

After picking a file in SarvNema, request a five-minute transfer code. Open @Sarvnema_bot in a private chat and tap its menu button or use /app to launch the Mini App. Enter the code inside the Mini App. Never post it as a chat message. Confirm the selected file and authorize delivery there. The app can also start transfers directly when already authenticated.

The server verifies Mini App login data before accepting a code. Redemption replaces the browser ticket with an account-bound ticket for the single selected file. It does not start a download. Replacing a code, using the original ticket directly, or successfully redeeming invalidates the previous code. Codes expire after five minutes and remain in memory only. A restart or a full queue of inspections can evict a ticket sooner.

## Runtime

The app process runs one active transfer and keeps up to three waiting jobs. Each user has one outstanding job and can start four jobs per hour. The global limit is 15 starts per hour. Inspection and progress polling are separately limited. Inspection tickets last ten minutes. Status is a random capability held in session storage. Finished status expires after 30 minutes. The queue lives in memory and restarts interrupt transfers. An uncertain Telegram upload is never automatically resent.

The app uses BOT_API_TOKEN and the configured TELEGRAM_API_BASE_URL. getMe identifies the receiving bot. The UI expects Sarvnema_bot. No polling, second bot instance, public channel or user-specified chat ID is involved. Telegram's [hosted document limit](https://core.telegram.org/bots/api#senddocument) is 50 MB. Files up to 1.5 GB are split into numbered parts where needed. Keep all parts in the same folder and use 7-Zip to combine them starting at .001. See [Telegram's Mini App validation guidance](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app).

## Source and storage boundaries

Only public torrents with supported publisher web seeds or approved tracker endpoints are accepted. Private trackers, DHT, incoming peers, seeding, executable path handling and audio collections are excluded. The app verifies the original v1 piece hashes, including file boundaries, before writing the selected bytes. It makes no claim that a listing has live seeds. EXT observations are dated and counts expire after a week.

The worker reserves 10 GB of free space and uses one randomly named private temporary directory. It removes the payload on success, failed upload, cancel and timeout. The app sweeps its own abandoned directories at startup and every 15 minutes. A transfer has a 45-minute overall timeout. No submitted media is placed under public or a data volume.

Run `node --import tsx --test scripts/tests/torrent-transfers.test.ts scripts/tests/torrent-peers.test.ts` for isolated tests. These tests use synthetic peers and a mock Telegram response. They never message a user.
