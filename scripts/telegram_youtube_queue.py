"""Private sequential Telegram archive queue. Never run inside the web container.

python scripts/telegram_youtube_queue.py init
python scripts/telegram_youtube_queue.py login
python scripts/telegram_youtube_queue.py sample
python scripts/telegram_youtube_queue.py run --execute --rights-confirmed

No network during status/import/sample. Actual sends require --execute AND
--rights-confirmed. Login codes/passwords are entered locally, never in chat.
Only rehost/forward material you have the rights or permission to distribute.
"""
import argparse
import asyncio
import contextlib
import getpass
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
import time
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parents[1]
PRIVATE = ROOT / '.media-cache' / 'telegram-youtube'
BOT = 'wsavebot'
CHANNEL = 'yadroujarchive'
SAMPLE = 'https://www.youtube.com/watch?v=w0gb4C2jIwo'
class QueueError(ValueError):
    """Only these controlled messages may be printed; never echo auth input."""



def video_id(url):
    u = urlparse(url.strip())
    if u.scheme != 'https' or u.username or u.password:
        raise QueueError('Use a public HTTPS YouTube video link.')
    if u.hostname in ('youtube.com', 'www.youtube.com', 'm.youtube.com'):
        ident = parse_qs(u.query).get('v', [''])[0] if u.path == '/watch' else u.path.split('/')[-1] if u.path.startswith(('/shorts/', '/embed/')) else ''
    elif u.hostname == 'youtu.be':
        ident = u.path.strip('/')
    else:
        ident = ''
    if not re.fullmatch(r'[A-Za-z0-9_-]{11}', ident):
        raise QueueError('Not a direct YouTube video link.')
    return ident


def database(folder=PRIVATE):
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    conn = sqlite3.connect(folder / 'queue.sqlite')
    conn.row_factory = sqlite3.Row
    conn.execute('''CREATE TABLE IF NOT EXISTS jobs (
      video_id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL,
      state TEXT NOT NULL DEFAULT 'pending', request_id INTEGER,
      bot_message_id INTEGER, channel_message_id INTEGER, candidate_id INTEGER,
      sent_at REAL, note TEXT, updated_at REAL NOT NULL)''')
    conn.commit()
    return conn


def enqueue(conn, url, title):
    ident = video_id(url)
    before = conn.total_changes
    conn.execute('INSERT OR IGNORE INTO jobs(video_id,title,url,updated_at) VALUES(?,?,?,?)',
                 (ident, title.strip() or ident, f'https://www.youtube.com/watch?v={ident}', time.time()))
    conn.commit()
    return conn.total_changes > before


def update(conn, ident, state, **fields):
    allowed = {'request_id', 'bot_message_id', 'channel_message_id', 'candidate_id', 'sent_at', 'note'}
    if not set(fields) <= allowed:
        raise QueueError('Unknown queue field')
    fields.update(state=state, updated_at=time.time())
    conn.execute('UPDATE jobs SET ' + ','.join(key + '=?' for key in fields) + ' WHERE video_id=?',
                 [*fields.values(), ident])
    conn.commit()  # Journal intent BEFORE a network write. Never blindly resend.


@contextlib.contextmanager
def worker_lock(folder=PRIVATE):
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    with (folder / 'worker.lock').open('a+b') as handle:
        handle.seek(0)
        if not handle.read(1):
            handle.write(b'0')
            handle.flush()
        handle.seek(0)
        if os.name == 'nt':
            import msvcrt
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        try:
            yield
        finally:
            if os.name == 'nt':
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(handle, fcntl.LOCK_UN)


def inspect_reply(message, job):
    """A caption/title or arrival time alone cannot prove which video this is."""
    if message.out or message.id <= (job['request_id'] or 0):
        return 'ignore'
    if not message.document:
        return 'ignore'
    mime = getattr(message.document, 'mime_type', '') or ''
    if not mime.startswith('video/'):
        return 'ignore'
    if getattr(message, 'noforwards', False):
        return 'protected'
    durations = [getattr(a, 'duration', 0) for a in getattr(message.document, 'attributes', [])
                 if type(a).__name__ == 'DocumentAttributeVideo']
    if not durations or not isinstance(durations[0], (int, float)) or not 3600 <= durations[0] <= 86400:
        return 'review'
    reply = getattr(message, 'reply_to_msg_id', None)
    links = re.findall(r'https://(?:www\.)?(?:youtube\.com/watch\?[^\s<>]+|youtu\.be/[^\s<>]+)', message.raw_text or '')
    # Downloader captions often hide the source URL behind a "YouTube" text
    # link. Prefer this exact ID over guessing from a translated film title.
    links += [entity.url for entity in (getattr(message, 'entities', None) or []) if getattr(entity, 'url', None)]
    linked = False
    for link in links:
        try:
            linked |= video_id(link.rstrip(').,')) == job['video_id']
        except ValueError:
            pass
    return 'match' if reply == job['request_id'] or linked else 'review'


def load_settings():
    file = PRIVATE / 'account.json'
    if not file.exists():
        raise QueueError('First run: python scripts/telegram_youtube_queue.py init')
    return json.loads(file.read_text('utf-8'))


def client_from(settings):
    from telethon import TelegramClient
    proxy = None
    if settings.get('proxy'):
        u = urlparse(settings['proxy'])
        if u.scheme not in ('socks5', 'http') or not u.hostname or not u.port or u.username or u.password:
            raise QueueError('Use a socks5://host:port or http://host:port proxy without credentials.')
        proxy = {'proxy_type': u.scheme, 'addr': u.hostname, 'port': u.port, 'rdns': True}
    return TelegramClient(str(PRIVATE / 'account'), int(settings['api_id']), settings['api_hash'],
                          proxy=proxy, flood_sleep_threshold=0, request_retries=0, auto_reconnect=True)


def initialize():
    PRIVATE.mkdir(parents=True, exist_ok=True, mode=0o700)
    file = PRIVATE / 'account.json'
    if file.exists():
        raise QueueError('Private configuration already exists; edit it locally if needed. Never paste it in chat.')
    print('Obtain your own api_id/api_hash at https://my.telegram.org/apps . Enter them ONLY in this terminal.')
    api_id = int(input('API ID: ').strip())
    api_hash = getpass.getpass('API hash (hidden): ').strip()
    if api_id <= 0 or not re.fullmatch('[A-Fa-f0-9]{32}', api_hash):
        raise QueueError('Invalid API ID/hash; no credentials saved.')
    proxy = input('Optional proxy, e.g. socks5://127.0.0.1:10808 (Enter for none): ').strip()
    fd = os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'w', encoding='utf-8') as handle:
        json.dump({'api_id': api_id, 'api_hash': api_hash, 'proxy': proxy}, handle)
    print('Saved privately; excluded from Git. Next command: login')


async def login():
    client = client_from(load_settings())
    try:
        await client.start(phone=lambda: input('Your Telegram phone number (local terminal only): '),
                           code_callback=lambda: getpass.getpass('Telegram login code (hidden): '),
                           password=lambda: getpass.getpass('Two-step verification password (hidden): '))
        me = await client.get_me()
        if me.bot:
            raise QueueError('A user account is required, not a bot token.')
        for suffix in ('.session', '.session-journal'):
            p = PRIVATE / ('account' + suffix)
            if p.exists():
                os.chmod(p, 0o600)
        print('Account connected locally. No messages sent; no channel posts created.')
    finally:
        await client.disconnect()


async def preflight(client):
    if not await client.is_user_authorized():
        raise QueueError('Login required. Run login yourself in a local terminal.')
    me = await client.get_me()
    if me.bot:
        raise QueueError('Connect your user account, not a bot.')
    bot = await client.get_entity(BOT)
    channel = await client.get_entity(CHANNEL)
    if not getattr(bot, 'bot', False) or not getattr(channel, 'broadcast', False):
        raise QueueError('Configured downloader/channel has an unexpected entity type.')
    rights = getattr(channel, 'admin_rights', None)
    if not (getattr(channel, 'creator', False) or (rights and rights.post_messages)):
        raise QueueError('Your account needs permission to publish in @' + CHANNEL)
    return bot, channel


async def forward_one(client, conn, job, bot, channel, message):
    if inspect_reply(message, job) == 'protected':
        update(conn, job['video_id'], 'blocked', note='Protected content: forwarding is not allowed.')
        return False
    update(conn, job['video_id'], 'forwarding', bot_message_id=message.id,
           note='Forward requested. If interrupted, reconcile channel history before any retry.')
    try:
        result = await client.forward_messages(channel, message.id, from_peer=bot)
    except BaseException:
        update(conn, job['video_id'], 'uncertain', note='Forward outcome uncertain. Inspect destination manually; do not blindly retry.')
        raise
    if not result:
        raise QueueError('No forward confirmation; queue remains blocked for reconciliation.')
    update(conn, job['video_id'], 'done', channel_message_id=result.id, note='Forwarded with original attribution.')
    print(json.dumps({'video_id': job['video_id'], 'state': 'done', 'channel_message_id': result.id}))
    return True


async def wait_for_file(client, conn, job, bot, channel, timeout):
    if time.time() - job['sent_at'] > timeout:
        update(conn, job['video_id'], 'blocked', note='Response deadline exceeded. Inspect downloader chat; no automatic resend.')
        return False
    # A bounded history read also finds responses received while this worker was
    # offline. Incoming messages are read ONLY from the configured downloader.
    messages = await client.get_messages(bot, limit=100, min_id=job['request_id'])
    for message in reversed(messages):
        decision = inspect_reply(message, job)
        if decision == 'ignore':
            continue
        if decision == 'match':
            return await forward_one(client, conn, job, bot, channel, message)
        update(conn, job['video_id'], 'review' if decision == 'review' else 'blocked', candidate_id=message.id,
               note='Confirm this is the requested full film before approval.' if decision == 'review' else 'Protected media; forwarding disabled.')
        print(json.dumps({'state': decision, 'video_id': job['video_id'], 'candidate_id': message.id}))
        return False
    return None


async def process_queue(conn, args):
    from telethon.errors import FloodWaitError
    client = client_from(load_settings())
    try:
        await client.connect()
        bot, channel = await preflight(client)
        completed = 0
        while completed < args.limit:
            active = conn.execute("SELECT * FROM jobs WHERE state IN ('sending','waiting','review','forwarding','uncertain','blocked') ORDER BY updated_at LIMIT 1").fetchone()
            if active and active['state'] != 'waiting':
                raise QueueError('Queue blocked: ' + active['state'] + '. Use status; reconcile/review before continuing.')
            job = active or conn.execute("SELECT * FROM jobs WHERE state='pending' ORDER BY updated_at LIMIT 1").fetchone()
            if not job:
                print('Queue finished.'); return
            if not active:
                update(conn, job['video_id'], 'sending', sent_at=time.time(), note='Send intent saved; interrupted sends require manual reconciliation.')
                sent = await client.send_message(bot, job['url'], link_preview=False)
                update(conn, job['video_id'], 'waiting', request_id=sent.id, note='Awaiting exactly one film.')
                job = conn.execute('SELECT * FROM jobs WHERE video_id=?', (job['video_id'],)).fetchone()
            outcome = None
            while outcome is None:
                outcome = await wait_for_file(client, conn, job, bot, channel, args.timeout)
                if outcome is None:
                    await asyncio.sleep(15)
            if not outcome:
                return
            completed += 1
            if completed < args.limit:
                await asyncio.sleep(args.delay)
    except FloodWaitError as error:
        print(f'Telegram rate limit: stop and wait at least {error.seconds} seconds. No limit bypass attempted.')
        raise SystemExit(3)
    finally:
        await client.disconnect()


async def approve(conn, args):
    job = conn.execute('SELECT * FROM jobs WHERE video_id=?', (args.video_id,)).fetchone()
    if not job or job['state'] != 'review' or job['candidate_id'] != args.message_id:
        raise QueueError('Approval must match the exact pending review and candidate message ID.')
    client = client_from(load_settings())
    try:
        await client.connect()
        bot, channel = await preflight(client)
        message = await client.get_messages(bot, ids=args.message_id)
        if not message or inspect_reply(message, job) in ('ignore', 'protected'):
            raise QueueError('Not a forwardable video response for this pending request.')
        await forward_one(client, conn, job, bot, channel, message)
    finally:
        await client.disconnect()


async def reconcile(conn, args):
    job = conn.execute('SELECT * FROM jobs WHERE video_id=?', (args.video_id,)).fetchone()
    if not job:
        raise QueueError('Unknown job.')
    client = client_from(load_settings())
    try:
        await client.connect()
        bot, channel = await preflight(client)
        if args.request_id:
            if job['state'] not in ('sending', 'uncertain') or job['bot_message_id']:
                raise QueueError('This job is not waiting for request reconciliation.')
            message = await client.get_messages(bot, ids=args.request_id)
            if not message or not message.out or message.raw_text.strip() != job['url']:
                raise QueueError('The outgoing bot message must contain this exact YouTube URL.')
            update(conn, job['video_id'], 'waiting', request_id=message.id,
                   sent_at=message.date.timestamp(), note='Existing outgoing request reconciled; not resent.')
        else:
            if job['state'] not in ('forwarding', 'uncertain') or not job['bot_message_id']:
                raise QueueError('This job is not waiting for forward reconciliation.')
            original = await client.get_messages(bot, ids=job['bot_message_id'])
            post = await client.get_messages(channel, ids=args.channel_message_id)
            if not original or not post or not original.document or not post.document or original.document.id != post.document.id:
                raise QueueError('The channel post must contain the exact received Telegram file.')
            update(conn, job['video_id'], 'done', channel_message_id=post.id, note='Existing channel file reconciled; not resent.')
        print('Reconciled safely. No messages sent.')
    finally:
        await client.disconnect()


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest='command', required=True)
    for name in ('init', 'login', 'status', 'sample'):
        sub.add_parser(name)
    imported = sub.add_parser('import-xlsx', help='Import primary links only; does NOT contact Telegram.')
    imported.add_argument('file', type=Path)
    resolve = sub.add_parser('reconcile', help='Read-only reconciliation after an interrupted send/forward; never resends.')
    resolve.add_argument('video_id')
    group = resolve.add_mutually_exclusive_group(required=True)
    group.add_argument('--request-id', type=int)
    group.add_argument('--channel-message-id', type=int)
    skip = sub.add_parser('skip', help='Skip an unsent/review/blocked item without posting anything.')
    skip.add_argument('video_id')
    for name in ('run', 'approve'):
        p = sub.add_parser(name)
        p.add_argument('--execute', action='store_true')
        p.add_argument('--rights-confirmed', action='store_true')
        if name == 'run':
            p.add_argument('--limit', type=int, default=1, choices=range(1, 51))
            p.add_argument('--timeout', type=int, default=1800)
            p.add_argument('--delay', type=int, default=120)
        else:
            p.add_argument('video_id')
            p.add_argument('message_id', type=int)
    args = parser.parse_args()
    if args.command in ('run', 'approve') and not (args.execute and args.rights_confirmed):
        parser.error('Actual messages require both --execute and --rights-confirmed. Otherwise nothing is sent.')
    if args.command == 'run' and (args.delay < 60 or not 60 <= args.timeout <= 7200):
        parser.error('Delay must be >=60 seconds; timeout must be 60..7200 seconds.')
    lock = contextlib.nullcontext() if args.command == 'status' else worker_lock()
    with lock, contextlib.closing(database()) as conn:
        if args.command == 'init':
            initialize()
        elif args.command == 'login':
            asyncio.run(login())
        elif args.command == 'sample':
            print('Sample queued:', enqueue(conn, SAMPLE, 'آب'))
        elif args.command == 'status':
            print(json.dumps({'target': '@' + CHANNEL, 'counts': dict(conn.execute('SELECT state,COUNT(*) FROM jobs GROUP BY state').fetchall()),
                              'active': [dict(row) for row in conn.execute("SELECT video_id,title,state,candidate_id,note FROM jobs WHERE state NOT IN ('pending','done')")]}, ensure_ascii=True, indent=2))
        elif args.command == 'import-xlsx':
            from openpyxl import load_workbook
            book = load_workbook(args.file, read_only=True, data_only=True)
            added = 0
            try:
                for title, url, *_ in book.worksheets[0].iter_rows(min_row=4, values_only=True):
                    if isinstance(url, str) and ('youtube.com/' in url or 'youtu.be/' in url):
                        added += enqueue(conn, url, str(title or ''))
            finally:
                book.close()
            print('Primary video jobs added:', added, '(no messages sent)')
        elif args.command == 'run':
            asyncio.run(process_queue(conn, args))
        elif args.command == 'approve':
            asyncio.run(approve(conn, args))
        elif args.command == 'reconcile':
            asyncio.run(reconcile(conn, args))
        elif args.command == 'skip':
            row = conn.execute('SELECT state FROM jobs WHERE video_id=?', (args.video_id,)).fetchone()
            if not row or row['state'] not in ('pending', 'review', 'blocked'):
                raise QueueError('Only an unsent/review/blocked job may be skipped; reconcile uncertain actions first.')
            update(conn, args.video_id, 'skipped', note='Skipped explicitly by operator; no messages sent.')


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        print('Stopped. Durable queue retained; interrupted send/forward actions need manual reconciliation.')
        sys.exit(130)
    except Exception as error:
        # No raw exceptions/tracebacks: network/proxy/account credentials must
        # never appear in logs. Expected actionable messages are controlled here.
        print(str(error) if isinstance(error, QueueError) else 'Stopped safely: ' + type(error).__name__, file=sys.stderr)
        sys.exit(1)
