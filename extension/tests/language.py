"""flock .git/subline-zip.lock python3 extension/tests/language.py ZIP"""
import csv
import json
from pathlib import Path
from shutil import copy2, copytree, rmtree
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'extension'), str(ROOT / 'probe-tests')]
import build
from smoke import HTTPServer, Player

TAG = 'qaa-XA'  # ISO 639 reserved for local use, created only under TemporaryDirectory.


def add_fixture(ext, dictionary, work):
    source = work / 'source'
    probe = work / 'probe'
    data = work / 'dictionary'
    copytree(ROOT / 'extension/locales', source / 'locales')
    (source / 'settings-body.html').symlink_to(ROOT / 'extension/settings-body.html')
    (probe / 'locales').mkdir(parents=True)
    lexical = (ROOT / 'probe/locales/ko.json').read_text()
    (probe / 'locales/ko.json').write_text(lexical)
    (probe / f'locales/{TAG}.json').write_text(lexical)
    page = json.loads((source / 'locales/ko.page.json').read_bytes())
    page.update(languageName='[TEST NAME]', languageLabel='[TEST LANGUAGE]',
                levelTab='[TEST TAB]', title='[TEST TITLE]')
    (source / f'locales/{TAG}.page.json').write_text(json.dumps(page))
    (source / f'locales/{TAG}.mjs').write_text('''
export * from './ko.mjs';
import {grammarText as ko, preferencesText as prefs} from './ko.mjs';
export const grammarText = {...ko, labels:{...ko.labels, perfect:'[TEST GRAMMAR]'}};
export const preferencesText = {...prefs, columns:['[TEST HEADER]', ...prefs.columns.slice(1)]};
''')
    (data / 'locales').mkdir(parents=True)
    (data / 'locales/ko.json').symlink_to(dictionary / 'locales/ko.json')
    profile = json.loads((dictionary / 'locales/ko.json').read_bytes())
    for name in ('meanings.py','language.py'):
        copy2(dictionary / name,data / name)
    for path in [dictionary / 'release',
                 *(dictionary / name for name in [profile['notice'], profile['general'], *profile['corrections']])]:
        (data / path.name).symlink_to(path)
    correction = data / 'fixture.csv'
    correction.write_text('pos,lemma,first,second,third\nverb,give up,[TEST MEANING],[TEST ALTERNATIVE],\n')
    profile['corrections'].append(correction.name)
    (data / f'locales/{TAG}.json').write_text(json.dumps(profile))
    build.HERE, build.PROBE = source, probe
    rmtree(ext / 'locales')
    build.bundle_languages(ext, data)
    manifest = ext / 'manifest.json'
    manifest.write_text(manifest.read_text().replace('https://www.netflix.com','http://127.0.0.1'))
    content = ext / 'content.js'
    content.write_text(content.read_text().replace("mode:'closed'", "mode:'open'"))


def check(context, url):
    player = context.pages[0]
    player.goto(url)
    worker = context.service_workers[0] if context.service_workers else context.wait_for_event('serviceworker')
    ui = next((page for page in context.pages if page.url.endswith('/settings.html')), None)
    if ui is None:
        ui = context.wait_for_event('page', predicate=lambda page: page != player)
    ui.bring_to_front()
    expect(ui.locator('#done')).to_be_visible()
    expect(ui.locator('#language')).to_have_value('ko')
    expect(ui.locator(f'#language option[value={TAG}]')).to_have_text('[TEST NAME]')
    expect(ui.locator('.above').filter(has_text='현재완료')).to_be_visible()
    player.evaluate("show('She has given up coffee.')")
    layer = player.locator('.sl-layer')
    expect(layer.locator('.above').filter(has_text='현재완료')).to_be_visible()
    old = layer.locator('.below').filter(has_text='포기하다')
    expect(old).to_be_visible()
    player.bring_to_front()
    layer.get_by_role('button',name='given',exact=True).click()
    expect(layer.get_by_role('button',name='given',exact=True)).to_have_attribute('aria-pressed','true')
    saved = worker.evaluate("chrome.storage.local.get('saved:give up').then(rows => rows['saved:give up'])")
    assert '포기하다' in saved['meaning']
    ui.bring_to_front()
    ui.locator('#language').select_option(TAG)
    expect(ui.locator('html')).to_have_attribute('lang',TAG)
    expect(ui).to_have_title('[TEST TITLE]')
    expect(ui.get_by_role('button',name='[TEST TAB]',exact=True)).to_be_visible()
    expect(ui.locator('.above').filter(has_text='[TEST GRAMMAR]')).to_be_visible()
    expect(layer.locator('.above').filter(has_text='[TEST GRAMMAR]')).to_be_visible()
    expect(layer.locator('.below').filter(has_text='[TEST MEANING]')).to_be_visible()
    expect(old).to_have_count(0)
    expect(layer.get_by_role('button',name='given',exact=True)).to_have_attribute('aria-pressed','true')
    ui.locator('nav button').last.click()
    expect(ui.locator('#list')).to_contain_text('포기하다')
    expect(ui.locator('#list')).not_to_contain_text('[TEST MEANING]')
    with ui.expect_download() as download:
        ui.locator('#csv').click()
    with download.value.path().open(encoding='utf-8-sig',newline='') as stream:
        header, row = list(csv.reader(stream))
        assert header[0] == '[TEST HEADER]' and row == [saved[k] for k in ('word','meaning','sentence','title')], row
    ui.locator('#done').click()
    ui = context.new_page()
    ui.goto(worker.url.rsplit('/',1)[0]+'/settings.html')
    expect(ui.locator('#language')).to_have_value(TAG)
    expect(ui.locator('#done')).to_be_hidden()
    ui.locator('nav button').last.click()
    ui.locator('#language').select_option('ko')
    expect(ui.locator('html')).to_have_attribute('lang','ko')
    expect(ui.locator('nav button').last).to_have_attribute('aria-pressed','true')
    expect(ui.locator('#list')).to_contain_text('포기하다')
    expect(old).to_be_visible()
    assert worker.evaluate("chrome.storage.local.get('language')") == {'language':'ko'}
    worker.evaluate("chrome.storage.local.remove('saved:give up')")
    worker.evaluate('chrome.action.openPopup()')
    ui.evaluate('''async () => {
        const popup = chrome.extension.getViews({type:'popup'})[0];
        const doc = popup.document;
        const wait = async predicate => {
            for (let i = 0; i < 300; i++) {
                if (predicate()) return;
                await new Promise(requestAnimationFrame);
            }
            throw Error(`Popup did not fit: ${doc.body.offsetHeight}px in ${popup.innerHeight}px`);
        };
        await wait(() => doc.querySelector('.sl-layer'));
        const sample = doc.querySelector('#sample');
        sample.selectedIndex = 1;
        sample.dispatchEvent(new Event('change'));
        await wait(() => doc.querySelectorAll('.sl-row').length === 2);
        for (const tab of doc.querySelectorAll('nav button')) {
            tab.click();
            await wait(() => doc.body.offsetHeight === popup.innerHeight &&
                doc.documentElement.scrollHeight === popup.innerHeight && popup.innerWidth === 650);
        }
        popup.close();
    }''')
    base = worker.url.rsplit('/',1)[0]
    for path in ('settings.mjs', 'assets/WritingLint.LICENSE', 'assets/model/tokenizer/tokenizer_config.json'):
        assert not player.evaluate('url => fetch(url).then(r => r.ok, () => false)', f'{base}/{path}'), path


def main(zip_path):
    with TemporaryDirectory() as temp, HTTPServer(('127.0.0.1',0),Player) as server, sync_playwright() as pw:
        work = Path(temp)
        ext = work / 'extension'
        with ZipFile(zip_path) as archive:
            assert set(json.loads(archive.read('locales/index.json'))) == {'ko'}
            assert not any(TAG in name for name in archive.namelist())
            archive.extractall(ext)
        add_fixture(ext,ROOT / 'dict',work)
        thread = Thread(target=server.serve_forever,args=(.1,))
        thread.start()
        try:
            context = pw.chromium.launch_persistent_context(work / 'profile',channel='chromium',headless=True,
                viewport={'width':1366,'height':768},args=['--screen-info={1920x1080}', '--window-size=1366,768',
                    f'--disable-extensions-except={ext}',f'--load-extension={ext}'])
            try:
                check(context,f'http://127.0.0.1:{server.server_port}/watch/2')
            finally:
                context.close()
        finally:
            server.shutdown()
            thread.join()
    print('language switch, live overlay, persistence, and saved export passed')


if __name__ == '__main__':
    main(*map(Path,sys.argv[1:]))
