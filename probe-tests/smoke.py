"""Real unpacked MV3 extension against a local player; requires Playwright Chromium."""
import csv
from functools import partial
from http.server import BaseHTTPRequestHandler, HTTPServer
from io import BytesIO
import json
from pathlib import Path
from shutil import copytree
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import wave

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / 'probe-tests/player.html').read_bytes()
with BytesIO() as buffer:
    with wave.open(buffer, 'wb') as stream:
        stream.setparams((1, 1, 8000, 0, 'NONE', 'not compressed'))
        stream.writeframes(bytes([128]) * 160000)
    WAV = buffer.getvalue()


class Player(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/silence.wav':
            body, kind = WAV, 'audio/wav'
        elif self.path in ('/watch/1', '/watch/2', '/watch/3'):
            body, kind = HTML, 'text/html; charset=utf-8'
        else:
            self.send_error(404)
            return
        # Chrome seeks media only when the server answers byte ranges.
        start = int(self.headers['Range'].split('=')[1].split('-')[0]) if self.headers.get('Range') else None
        self.send_response(200 if start is None else 206)
        self.send_header('Content-Type', kind)
        self.send_header('Accept-Ranges', 'bytes')
        if start is not None:
            self.send_header('Content-Range', f'bytes {start}-{len(body) - 1}/{len(body)}')
        self.send_header('Content-Length', str(len(body) - (start or 0)))
        self.end_headers()
        self.wfile.write(body[start or 0:])

    def log_message(self, *_args):
        pass


def wait_for_record(popup, episode, event_type, **event):
    popup.evaluate('''([episode, event]) => new Promise((resolve, reject) => {
        const matches = (actual, expected) => Object.entries(expected).every(([key, value]) => actual[key] === value);
        const check = entries => {
            if (Object.entries(entries).some(([key, rows]) => key.startsWith('log:') && rows?.some(
                row => matches(row.episode, episode) && matches(row.event, event)))) finish(resolve);
        };
        const changed = changes => check(Object.fromEntries(Object.entries(changes).map(([key, change]) => [key, change.newValue])));
        const finish = (done, value) => {
            clearTimeout(deadline);
            chrome.storage.local.onChanged.removeListener(changed);
            done(value);
        };
        const deadline = setTimeout(() => finish(reject, new Error('Missing capture: ' + JSON.stringify([episode, event]))), 5000);
        chrome.storage.local.onChanged.addListener(changed);
        chrome.storage.local.get(null).then(check, error => finish(reject, error));
    })''', [episode, dict(type=event_type, **event)])


def browser_smoke(url, extension):
    output = extension.parent
    with TemporaryDirectory() as profile, sync_playwright() as playwright:
        context = playwright.chromium.launch_persistent_context(profile, channel='chromium', headless=True,
            accept_downloads=True, args=[f'--disable-extensions-except={extension}', f'--load-extension={extension}'])
        try:
            page = context.pages[0]
            page.goto(url)
            page.wait_for_function('document.querySelector("video").readyState >= 1')
            worker = context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
            with context.expect_page() as popup_event:
                worker.evaluate('chrome.tabs.create({url: chrome.runtime.getURL("popup.html"), active: false})')
            popup = popup_event.value
            expect(popup.get_by_role('status')).to_have_text('기록 정지')
            popup.screenshot(path=output / 'popup.png')
            popup.get_by_role('button', name='시작').click()
            expect(popup.get_by_role('status')).to_have_text('기록 중')
            wait_for_record(popup, dict(id='local-1', title='임시 작품', episodeLabel='1화', episodeTitle='임시 제목'), 'episode-start')
            page.evaluate("showMetadata('<span>유리 정원</span><span><span>시즌 2: 1화</span></span><span>달빛 우편</span>')")
            first_episode = dict(id='local-1', title='유리 정원', episodeLabel='시즌 2: 1화', episodeTitle='달빛 우편')
            wait_for_record(popup, first_episode, 'episode-metadata')

            page.evaluate('document.querySelector("video").play()')
            page.evaluate("show('She gave it up.', 'She gave it up!')")
            wait_for_record(popup, first_episode, 'cue-start', visibleText='She gave it up.')
            page.evaluate("show('We have been waiting.\\n- I can wait.')")
            page.evaluate("showMetadata('유리 정원 - 광고 후 시작됩니다', '유리 정원 - 광고 후 시작됩니다 | Netflix')")
            page.evaluate('document.querySelector("video").pause()')
            wait_for_record(popup, first_episode, 'pause')
            page.evaluate('document.querySelector("video").play()')
            page.evaluate('document.querySelector("video").currentTime = 6')
            page.wait_for_function('!document.querySelector("video").seeking && document.querySelector("video").currentTime >= 6')
            page.evaluate('window.fullscreenEvents = []; document.addEventListener("fullscreenchange", () => fullscreenEvents.push(Boolean(document.fullscreenElement)))')
            page.get_by_role('button', name='Fullscreen').click()
            page.wait_for_function('fullscreenEvents[0] === true')
            page.evaluate('document.exitFullscreen()')
            page.wait_for_function('fullscreenEvents[1] === false')
            page.get_by_role('menuitemradio', name='Off').click()
            page.get_by_role('menuitemradio', name='English').click()
            page.get_by_role('button', name='Next episode').click()
            wait_for_record(popup, dict(id='local-2', title=None, episodeLabel=None, episodeTitle=None), 'episode-change')
            page.evaluate("showMetadata('<span>2화</span><span>별빛 정류장</span>', '유리 정원 | Netflix')")
            second_episode = dict(id='local-2', title='유리 정원', episodeLabel='2화', episodeTitle='별빛 정류장')
            wait_for_record(popup, second_episode, 'episode-metadata')
            page.evaluate("show('They sent her a letter.')")
            wait_for_record(popup, second_episode, 'cue-start', visibleText='They sent her a letter.')
            page.get_by_role('link', name='Open episode 3').click()
            page.wait_for_url('**/watch/3')
            page.evaluate("show('Do they turn the light off?')")
            page.bring_to_front()
            popup.reload()
            expect(popup.get_by_role('status')).to_have_text('기록 중')
            popup.get_by_role('button', name='정지').click()
            expect(popup.get_by_role('status')).to_have_text('기록 정지')
            page.evaluate("show('Do not record me.')")

            downloads = []
            popup.on('download', lambda download: downloads.append(download))
            # Chromium reports the Blob URL name to Playwright, not the requested Chrome download path.
            popup.evaluate('''() => {
                window.requestedFilenames = [];
                const download = chrome.downloads.download.bind(chrome.downloads);
                chrome.downloads.download = options => {
                    requestedFilenames.push(options.filename);
                    return download(options);
                };
            }''')
            popup.get_by_role('button', name='내보내기').click()
            expect(popup.get_by_role('status')).to_have_text('3편 다운로드 요청')
            assert len(downloads) == 3, downloads
            assert sorted(popup.evaluate('requestedFilenames')) == sorted([
                'subline/유리 정원 - 시즌 2_ 1화-local-1.json',
                'subline/유리 정원 - 2화-local-2.json',
                'subline/유리 정원 - 시즌 2 _ 3화-local-3.json',
            ])
            expected_episodes = {episode['id']: episode for episode in (first_episode, second_episode,
                dict(id='local-3', title='유리 정원', episodeLabel='시즌 2 · 3화', episodeTitle='안개 지도'))}
            captures = {}
            for download in downloads:
                data = json.loads(download.path().read_text(encoding='utf-8'))
                episode_id = data['episode']['id']
                assert data['schemaVersion'] == 1 and data['episode'] == expected_episodes[episode_id], data['episode']
                target = output / f'episode-{episode_id}.json'
                download.save_as(target)
                captures[episode_id] = (target, data['events'])
        finally:
            context.close()
    return captures


def inspect(captures):
    first, changes, last = [captures[f'local-{number}'][1] for number in range(1, 4)]
    types = {event['type'] for event in first}
    assert {'play', 'pause', 'seeking', 'seeked', 'fullscreen-enter', 'fullscreen-exit', 'subtitles-off', 'left-episode'} <= types, types
    assert any(e['type'] == 'prefetch-observation' and e['futureCuesExposed'] and e['fullEpisode'] == 'not-verified' for e in first)
    cues = [event for event in first if event['type'] == 'cue-start']
    assert [e['visibleText'] for e in cues] == ['She gave it up.', 'We have been waiting.\n- I can wait.'], cues
    initial = cues[0]
    assert initial['accessibilityText'] == 'She gave it up!'
    assert cues[1]['visibleLines'] == ['We have been waiting.', '- I can wait.']
    end = next(e for e in first if e['type'] == 'cue-end' and e['cueId'] == initial['cueId'])
    assert end['reason'] == 'replaced' and end['positionSec'] >= initial['positionSec'] and end['atMs'] >= initial['atMs']
    assert all(0 <= initial['timingMs'][stage] <= initial['timingMs']['total'] for stage in ('read', 'analyze', 'lookup'))
    assert initial['lookup']['hits'][0]['meanings'] == ['포기하다', '그만두다']
    assert initial['lookup']['hits'][0]['ranges'] == [[4, 8], [12, 14]]
    assert cues[1]['lookup']['hits'][0]['meanings'] == ['기다리다']
    inputs = captures['local-1'][0].with_name('cues.csv')
    with inputs.open('w', encoding='utf-8-sig', newline='') as file:
        writer = csv.writer(file)
        writer.writerow(['cue_id', 'text'])
        writer.writerows((e['cueId'], e['visibleText']) for e in cues)
    data = inputs.parent / 'extension/data'
    output = subprocess.check_output(['node', ROOT / 'probe/meanings.cjs', inputs,
        '--expressions', data / 'expressions.json', '--meanings', data / 'meanings.json'], text=True)
    assert [(r['cue_id'], r['ranges'], r['meaning1'], r['meaning2'], r['meaning3'])
            for r in csv.DictReader(output.splitlines())] == [
        (e['cueId'], '+'.join(f'{a}:{b}' for a,b in h['ranges']), *h['meanings'], *([''] * (3 - len(h['meanings']))))
        for e in cues for h in e['lookup']['hits']]
    assert {'kind': 'expression', 'label': 'give up', 'ranges': [[4, 8], [12, 14]]} in initial['analysis']['items']
    for events, previous, expected in [(changes, 'local-1', 'They sent her a letter.'), (last, 'local-2', 'Do they turn the light off?')]:
        assert any(e['type'] == 'episode-change' and e['previousEpisodeId'] == previous for e in events), events
        assert [e['visibleText'] for e in events if e['type'] == 'cue-start'] == [expected], events
    assert any(e['type'] == 'cue-end' and e['reason'] == 'recording-stop' for e in last)
    assert any(e['type'] == 'cue-end' and e['reason'] in ('seek', 'subtitles-off', 'cleared') for e in first)


def labeling(captures, output, dictionary):
    labels = output / 'labels-test.csv'
    with labels.open('w', encoding='utf-8', newline='') as file:
        subprocess.run(['node', ROOT / 'probe/label.cjs', '--expressions', dictionary,
                        *[file for file, _ in captures.values()]], stdout=file, check=True)
    with labels.open(encoding='utf-8', newline='') as file:
        reader = csv.DictReader(file)
        headers, rows = reader.fieldnames, list(reader)
    for row in rows:
        text, category = row['text'], row['category']
        if text == 'She gave it up.' and category == 'expression':
            row['gold'] = 'give up@4:8+12:14'
        if text.startswith('We have') and category == 'expression':
            row['gold'] = '-'
        if text == 'Do they turn the light off?' and category == 'expression':
            row['gold'] = 'turn off@8:12+23:26;fixture-extra@0:2'
        if text == 'They sent her a letter.' and category == 'verb':
            row['gold'] = '-'
    with labels.open('w', encoding='utf-8', newline='') as file:
        writer = csv.DictWriter(file, headers)
        writer.writeheader()
        writer.writerows(rows)
    metrics = json.loads(subprocess.check_output([sys.executable, ROOT / 'probe/score.py', labels]))
    assert metrics['expression'] == dict(reviewed=3, unreviewed=1, correct=2, predicted=2, gold=3, precision=1, recall=2/3), metrics
    assert metrics['verb']['precision'] == 0 and metrics['verb']['recall'] is None
    for row in rows:
        if row['gold'] == 'give up@4:8+12:14':
            row['gold'] = 'renamed@4:8+12:14'
    with labels.open('w', encoding='utf-8', newline='') as file:
        writer = csv.DictWriter(file, headers)
        writer.writeheader()
        writer.writerows(rows)
    range_metrics = json.loads(subprocess.check_output([sys.executable, ROOT / 'probe/score.py', labels, '--expression-range-only']))
    assert range_metrics['expression'] == metrics['expression'], range_metrics


def grammar_examples():
    subprocess.run(['node', '-e', r'''
const assert = require('node:assert/strict');
const {analyze} = require('./probe/analysis.js');
const item = (text, kind, label, ranges) => assert.ok(analyze(text).items.some(item =>
  item.kind === kind && item.label === label && JSON.stringify(item.ranges) === JSON.stringify(ranges)), text);
item("I've lost it.", 'role', 'subject', [[0, 1]]);
item("I've lost it.", 'form', 'present-perfect', [[1, 9]]);
item("We won't have been waiting long.", 'form', 'future-perfect-progressive', [[3, 26]]);
item('My bags were taken.', 'form', 'passive-past', [[8, 18]]);
item('I sent him a letter.', 'role', 'indirect-object', [[7, 10]]);
item('I sent him a letter.', 'chunk', 'object', [[11, 19]]);
item('I sent him a letter.', 'boundary', '/', [[11, 11]]);
item('I have\nbeen waiting.', 'form', 'present-perfect-progressive', [[2, 19]]);
assert.ok(!analyze('Yes.').items.some(item => item.kind === 'verb'));
'''], cwd=ROOT, check=True)


if __name__ == '__main__':
    with TemporaryDirectory() as directory, HTTPServer(('127.0.0.1', 0), Player) as server:
        output = Path(directory)
        extension = copytree(ROOT / 'probe', output / 'extension', ignore=lambda _path, names: {'data'} & set(names))
        dictionary = extension / 'data/expressions.json'
        dictionary.parent.mkdir()
        dictionary.write_text(json.dumps(dict(schemaVersion=3,
            entries=[['give up', 'verb', '포기하다', 'particle', 'both', False],
                     ['turn off', 'verb', None, 'particle', 'object', False]],
            forms=[['give', 'gave']])), encoding='utf-8')
        dictionary.with_name('meanings.json').write_text(json.dumps(dict(schemaVersion=1, forms={},
            entries={'give up|verb': ['포기하다', '그만두다', '양보하다'], 'wait|verb': ['기다리다']})), encoding='utf-8')
        thread = Thread(target=partial(server.serve_forever, poll_interval=0.1))
        thread.start()
        try:
            captures = browser_smoke(f'http://127.0.0.1:{server.server_port}/watch/1', extension)
        finally:
            server.shutdown()
            thread.join()
        inspect(captures)
        labeling(captures, output, dictionary)
    grammar_examples()
    print('Chrome MV3: 3 episode downloads; episode metadata, ad overlays, cue lifecycle, ARIA, timing, seek, pause/play, fullscreen, subtitle off, SPA and navigation; CSV precision and recall passed.')
