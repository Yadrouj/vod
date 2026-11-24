import asyncio
import os
import importlib.util
from pathlib import Path
import tempfile
import subprocess
from types import SimpleNamespace as NS
import unittest

spec = importlib.util.spec_from_file_location('queue_service', Path(__file__).parents[1] / 'telegram_youtube_queue.py')
service = importlib.util.module_from_spec(spec)
spec.loader.exec_module(service)


class DocumentAttributeVideo:
    def __init__(self, duration):
        self.duration = duration


def message(**changes):
    values = dict(out=False, id=11, document=NS(mime_type='video/mp4', attributes=[DocumentAttributeVideo(4616)]),
                  noforwards=False, raw_text='A film', reply_to_msg_id=None)
    values.update(changes)
    return NS(**values)


class QueueTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.conn = service.database(Path(self.folder.name))
        service.enqueue(self.conn, service.SAMPLE, 'Water')
        service.update(self.conn, 'w0gb4C2jIwo', 'waiting', request_id=10, sent_at=100)
        self.job = self.conn.execute('SELECT * FROM jobs').fetchone()

    def tearDown(self):
        self.conn.close()
        self.folder.cleanup()

    def test_url_validation_and_duplicate_video_ids(self):
        self.assertFalse(service.enqueue(self.conn, 'https://youtu.be/w0gb4C2jIwo?t=15', 'Copy'))
        for url in ('https://evil.test/watch?v=w0gb4C2jIwo', 'http://youtube.com/watch?v=w0gb4C2jIwo',
                    'https://youtube.com/results?search_query=film', 'https://user:pass@youtube.com/watch?v=w0gb4C2jIwo'):
            with self.assertRaises(ValueError):
                service.video_id(url)

    @unittest.skipUnless(os.name == 'nt' and (service.PRIVATE / '.venv/Scripts/python.exe').exists(), 'Windows initialized launcher only')
    def test_launcher_refuses_send_without_both_explicit_flags(self):
        result = subprocess.run([os.environ['COMSPEC'], '/d', '/c', 'telegram-archive.cmd', 'run'],
                                cwd=service.ROOT, capture_output=True, text=True, timeout=20)
        self.assertEqual(result.returncode, 2)
        self.assertIn('--execute and --rights-confirmed', result.stderr)

    def test_ad_video_and_unthreaded_caption_are_not_automatically_forwarded(self):
        self.assertEqual(service.inspect_reply(message(raw_text='Water - 720p'), self.job), 'review')
        self.assertEqual(service.inspect_reply(message(raw_text='Try another downloader!'), self.job), 'review')

    def test_exact_url_or_reply_correlates_but_short_clip_still_needs_review(self):
        self.assertEqual(service.inspect_reply(message(reply_to_msg_id=10), self.job), 'match')
        self.assertEqual(service.inspect_reply(message(raw_text=service.SAMPLE), self.job), 'match')
        self.assertEqual(service.inspect_reply(message(reply_to_msg_id=10, document=NS(mime_type='video/mp4', attributes=[DocumentAttributeVideo(240)])), self.job), 'review')

    def test_hidden_youtube_caption_link_matches_exact_video_only(self):
        self.assertEqual(service.inspect_reply(message(raw_text='YouTube', entities=[NS(url=service.SAMPLE)]), self.job), 'match')
        self.assertEqual(service.inspect_reply(message(raw_text='YouTube', entities=[NS(url='https://youtu.be/aaaaaaaaaaa')]), self.job), 'review')

    def test_one_worker_lock_and_read_only_database_status(self):
        folder = Path(self.folder.name)
        with service.worker_lock(folder):
            with self.assertRaises(OSError):
                with service.worker_lock(folder):
                    self.fail('Second worker entered')
            reader = service.database(folder)
            self.assertEqual(reader.execute('SELECT COUNT(*) FROM jobs').fetchone()[0], 1)
            reader.close()

    def test_stale_outgoing_and_non_video_are_ignored_and_protection_is_respected(self):
        for changes in ({'out': True}, {'id': 9}, {'document': None}, {'document': NS(mime_type='image/jpeg')}):
            self.assertEqual(service.inspect_reply(message(**changes), self.job), 'ignore')
        self.assertEqual(service.inspect_reply(message(noforwards=True), self.job), 'protected')

    def test_forward_intent_is_durable_before_network_and_success_is_saved(self):
        conn = self.conn
        class Client:
            async def forward_messages(self, channel, ident, from_peer):
                assert conn.execute('SELECT state FROM jobs').fetchone()[0] == 'forwarding'
                return NS(id=99)
        self.assertTrue(asyncio.run(service.forward_one(Client(), self.conn, self.job, 'bot', 'channel', message())))
        row = self.conn.execute('SELECT * FROM jobs').fetchone()
        self.assertEqual(row['state'], 'done')
        self.assertEqual(row['channel_message_id'], 99)

    def test_network_failure_stops_uncertain_instead_of_duplicate_retry(self):
        class Client:
            async def forward_messages(self, *args, **kwargs):
                raise ConnectionError('simulated')
        with self.assertRaises(ConnectionError):
            asyncio.run(service.forward_one(Client(), self.conn, self.job, 'bot', 'channel', message()))
        self.assertEqual(self.conn.execute('SELECT state FROM jobs').fetchone()[0], 'uncertain')

    def test_timeout_does_not_resend(self):
        class Client:
            async def get_messages(self, *args, **kwargs):
                raise AssertionError('No network needed for expired jobs')
        result = asyncio.run(service.wait_for_file(Client(), self.conn, self.job, 'bot', 'channel', 60))
        self.assertFalse(result)
        self.assertEqual(self.conn.execute('SELECT state FROM jobs').fetchone()[0], 'blocked')

    def test_history_review_stops_before_any_forward(self):
        service.update(self.conn, 'w0gb4C2jIwo', 'waiting', sent_at=service.time.time())
        job = self.conn.execute('SELECT * FROM jobs').fetchone()
        class Client:
            async def get_messages(self, *args, **kwargs):
                return [message()]
        self.assertFalse(asyncio.run(service.wait_for_file(Client(), self.conn, job, 'bot', 'channel', 1800)))
        self.assertEqual(self.conn.execute('SELECT state FROM jobs').fetchone()[0], 'review')


if __name__ == '__main__':
    unittest.main()
