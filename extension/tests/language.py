"""flock .git/subline-zip.lock python3 extension/tests/language.py ZIP"""
import csv
import json
from pathlib import Path
import re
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
# In the preview every size of the English is one visible step larger, and the names and meanings stay as they are.
CHECK_SIZES = '''doc => {
  const steps = [28,32,36,40,44,48].map(size => {
    const select = doc.querySelector('#mainSize');
    select.value = size;
    select.dispatchEvent(new Event('change'));
    return ['.sl-row button','.above','.below'].map(name => {
      const e = doc.querySelector('.sl-layer '+name);
      return parseFloat(getComputedStyle(e).fontSize)*e.currentCSSZoom;
    });
  });
  if (steps.some((step,i) => i && (step[0] < steps[i-1][0]*1.06 || step.some((px,n) => n && Math.abs(px/steps[0][n]-1) > .03))))
    throw Error('Preview hides the sizes: '+JSON.stringify(steps));
}'''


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
                 *(dictionary / name for name in [profile['notice'], profile['general'], profile['tenses'], profile['choices'], profile['expressions'], *profile['corrections']])]:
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
    # Language, theme, reset and about live in the system window, which is available before the first setup ends.
    ui.locator('#system').click()
    expect(ui.locator('#systemWindow')).to_be_visible()
    expect(ui.locator('#language')).to_have_value('ko')
    expect(ui.locator(f'#language option[value={TAG}]')).to_have_text('[TEST NAME]')
    expect(ui.locator('#version')).to_have_text(worker.evaluate('chrome.runtime.getManifest().version'))
    expect(ui.locator('#sheet a')).to_have_count(3)
    ui.locator('#closeSystem').click()
    expect(ui.locator('#system')).to_be_focused()
    ui.locator('#sample').select_option(label='커피 끊기')
    expect(ui.locator('.above').filter(has_text='현재완료')).to_be_visible()
    player.evaluate("show('She has given up coffee.')")
    layer = player.locator('.sl-layer')
    expect(layer.locator('.above').filter(has_text='현재완료')).to_be_visible()
    # The status speaks of the open video, whichever tab was in front before the settings.
    other = context.new_page()
    ui.bring_to_front()
    expect(ui.locator('#status')).to_have_text('영어 자막 표시 중')
    other.close()
    expect(ui.locator('#status')).to_have_text('영어 자막 표시 중')
    old = layer.locator('.below').filter(has_text='포기하다')
    # The sense that the words beside it pick leads, and the others follow.
    player.evaluate("show('I am sick of waiting.')")
    expect(layer.locator('.below').filter(has_text='질린 · 아픈')).to_be_visible()
    player.evaluate("show('She has given up coffee.')")
    expect(old).to_be_visible()
    player.bring_to_front()
    layer.get_by_role('button',name='given up',exact=True).click()
    expect(layer.get_by_role('button',name='given up',exact=True)).to_have_attribute('aria-pressed','true')
    saved = worker.evaluate("chrome.storage.local.get('saved:give up').then(rows => rows['saved:give up'])")
    assert '포기하다' in saved['meaning']
    ui.bring_to_front()
    ui.locator('#system').click()
    ui.locator('#language').select_option(TAG)
    expect(ui.locator('html')).to_have_attribute('lang','ko')
    assert worker.evaluate("chrome.storage.local.get('language')") == {}
    ui.locator('#saveSystem').click()
    expect(ui.locator('html')).to_have_attribute('lang',TAG)
    # The reload that applies the language keeps the system window open.
    expect(ui.locator('#systemWindow')).to_be_visible()
    ui.locator('#closeSystem').click()
    expect(ui).to_have_title('[TEST TITLE]')
    expect(ui.get_by_role('button',name='[TEST TAB]',exact=True)).to_be_visible()
    expect(ui.locator('.above').filter(has_text='[TEST GRAMMAR]')).to_be_visible()
    expect(layer.locator('.above').filter(has_text='[TEST GRAMMAR]')).to_be_visible()
    expect(layer.locator('.below').filter(has_text='[TEST MEANING]')).to_be_visible()
    expect(old).to_have_count(0)
    expect(layer.get_by_role('button',name='given up',exact=True)).to_have_attribute('aria-pressed','true')
    ui.locator('nav button').last.click()
    ui.locator('#saved').click()
    expect(ui.locator('#list')).to_contain_text('포기하다')
    expect(ui.locator('#list')).not_to_contain_text('[TEST MEANING]')
    expect(ui.locator('#exportLabel')).to_have_text('외울 단어 1개 내보내기')
    with ui.expect_download() as download:
        ui.locator('#csv').click()
    with download.value.path().open(encoding='utf-8-sig',newline='') as stream:
        header, row = list(csv.reader(stream))
        assert header[0] == '[TEST HEADER]' and row == [saved[k] for k in ('word','meaning','sentence','title')], row
    ui.keyboard.press('Escape')
    expect(ui.locator('#saved')).to_be_focused()
    ui.locator('nav button').nth(3).click()
    ui.locator('#background').check()
    expect(ui.locator('.sl-backdrop')).to_be_visible()
    expect(player.locator('.sl-backdrop')).to_have_count(0)
    ui.locator('#done').click()
    expect(player.locator('.sl-backdrop')).to_be_visible()
    ui = context.new_page()
    ui.goto(worker.url.rsplit('/',1)[0]+'/settings.html')
    expect(ui.locator('#language')).to_have_value(TAG)
    expect(ui.locator('#done')).to_be_hidden()
    ui.locator('nav button').nth(3).click()
    ui.locator('#reset').click()
    ui.locator('nav button').last.click()
    ui.locator('#system').click()
    ui.locator('#language').select_option('ko')
    ui.locator('#saveSystem').click()
    expect(ui.locator('html')).to_have_attribute('lang','ko')
    expect(ui.locator('nav button').last).to_have_attribute('aria-pressed','true')
    expect(ui.locator('#systemWindow')).to_be_visible()
    ui.locator('#closeSystem').click()
    expect(ui.locator('#save')).to_be_enabled()
    expect(player.locator('.sl-backdrop')).to_be_visible()
    ui.locator('#save').click()
    expect(player.locator('.sl-backdrop')).to_have_count(0)
    ui.locator('#saved').click()
    expect(ui.locator('#list')).to_contain_text('포기하다')
    expect(old).to_be_visible()
    assert worker.evaluate("chrome.storage.local.get('language')") == {'language':'ko'}
    assert saved['addedAt'] > 0
    ui.locator('#list button').click()
    # Nothing left to export: the buttons switch off and the tab explains how to save.
    expect(ui.locator('#csv')).to_be_disabled()
    expect(ui.locator('#anki')).to_be_disabled()
    # The row keeps its place, and its own button brings back the sentence, title and date.
    ui.locator('#list .add').click()
    expect(ui.locator('#list .remove')).to_be_visible()
    assert worker.evaluate('key => chrome.storage.local.get(key)','saved:'+saved['word']) == {'saved:'+saved['word']:saved}
    ui.locator('#list button').dblclick()
    expect(ui.locator('#list .add')).to_be_visible()
    ui.locator('#closeList').click()
    expect(ui.locator('#recent .row')).to_have_count(0)
    # The hint opens the dictionary it speaks of.
    ui.locator('#recent p button').click()
    search = ui.locator('#search')
    expect(search).to_be_focused()
    search.fill('not a real dictionary phrase xyz')
    expect(ui.locator('#empty')).to_contain_text('사전')
    expect(ui.locator('#list .line')).to_have_count(0)
    search.fill('bee')
    expect(ui.locator('#list b').first).to_have_text('bee')
    search.fill('GIVE  U')
    expect(ui.locator('#list')).to_contain_text('포기하다')
    # Words and expressions are found by the beginning, by a later word (up -> give up) and by a fragment.
    search.fill('give u')
    expect(ui.locator('#list b').filter(has_text=re.compile('^give up$'))).to_have_count(1)
    search.fill('tower')
    expect(ui.locator('#list b').filter(has_text=re.compile('^ivory tower$'))).to_have_count(1)
    search.fill('inship')
    expect(ui.locator('#list b').filter(has_text=re.compile('^kinship$'))).to_have_count(1)
    search.fill('Given')
    expect(ui.locator('#list b').first).to_have_text('give')
    search.press('ArrowDown')
    expect(ui.get_by_role('button',name='give 담기',exact=True)).to_be_focused()
    ui.keyboard.press('ArrowUp')
    expect(search).to_be_focused()
    search.press('Enter')
    expect(ui.get_by_role('button',name='give 담기',exact=True)).to_be_focused()
    ui.keyboard.press('Enter')
    # The same row stays in place and now offers to take the word out.
    remove = ui.locator('#list').get_by_role('button',name='give 빼기',exact=True)
    expect(search).to_be_focused()
    ui.keyboard.press('Enter')
    expect(remove).to_have_text('−')
    expect(remove).to_have_attribute('title','give 빼기')
    expect(ui.locator('#list b').first).to_have_text('give')
    row = worker.evaluate("chrome.storage.local.get('saved:give').then(d => d['saved:give'])")
    assert row['addedAt'] > 0 and row['meaning'] and row['sentence'] == row['title'] == ''
    search.fill('give')
    words_found = ui.locator('#list b').all_text_contents()
    assert words_found[0] == 'give' and len(words_found) == len(set(words_found)) > 1, words_found
    expect(ui.get_by_role('button',name='give 담기',exact=True)).to_have_count(0)
    search.press('Enter')
    expect(search).to_be_focused()
    remove.click()
    undo = ui.get_by_role('button',name='give 담기',exact=True)
    expect(undo).to_be_visible()
    assert worker.evaluate("chrome.storage.local.get('saved:give')") == {}
    undo.click()
    expect(remove).to_be_visible()
    assert worker.evaluate("chrome.storage.local.get('saved:give')") == {'saved:give':row}
    ui.keyboard.press('Escape')
    expect(search).to_have_value('')
    for button, sep in [('csv',','),('anki','\t')]:
        with ui.expect_download() as download:
            ui.locator('#'+button).click()
        with download.value.path().open(encoding='utf-8-sig',newline='') as stream:
            expected = ['give',row['meaning']]
            assert list(csv.reader(stream,delimiter=sep))[-1] == (expected if button == 'anki' else expected+['',''])
    ui.locator('#list button').click()
    expect(ui.locator('#list .add')).to_be_visible()
    ui.keyboard.press('Escape')
    check_preview(ui,worker)
    check_keyboard(ui,player,worker)
    check_player(context,url,worker)
    ui.bring_to_front()
    check_capitals(ui,player,worker)
    check_lists(ui,worker,saved)
    check_list_meanings(ui,worker)
    check_bulk(ui,worker)
    check_save(ui,player,worker)
    check_toggles(ui,worker)
    check_second(player,worker)
    check_phrases(ui,player,worker)
    check_readings(ui)
    check_grammar(ui)
    check_overlap(ui)
    check_theme(ui,player,worker)
    worker.evaluate('chrome.action.openPopup()')
    ui.evaluate('async () => { const checkSizes = '+CHECK_SIZES+''';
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
        const note = doc.querySelector('#preview .below'), layer = doc.querySelector('.sl-layer');
        if (doc.querySelectorAll('.sl-row').length !== 2 ||
            parseFloat(getComputedStyle(note).fontSize)*layer.style.zoom < 16) throw Error('Popup shrank the meanings');
        const sample = doc.querySelector('#sample');
        sample.selectedIndex = 1;
        sample.dispatchEvent(new Event('change'));
        await wait(() => doc.querySelectorAll('.sl-row').length === 2 && doc.querySelector('.sl-slash'));
        if (doc.querySelector('.sl-layer').style.zoom*32 < 20) throw Error('Popup shrank the dialogue');
        // A preview that pushes the size of the popup would draw itself without end.
        let sizes = 0;
        popup.addEventListener('resize',() => sizes++);
        for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
        if (sizes) throw Error(`Popup changed its size ${sizes} times`);
        doc.querySelector('#levels input[value="2"]').click();
        await wait(() => !doc.querySelector('#save').disabled);
        for (const tab of doc.querySelectorAll('nav button')) {
            tab.click();
            await wait(() => doc.body.offsetHeight === popup.innerHeight &&
                doc.documentElement.scrollHeight === popup.innerHeight && popup.innerWidth === 650);
        }
        // Not even a dialogue, which fills the popup, hides a size.
        doc.querySelectorAll('nav button')[3].click();
        await wait(() => doc.querySelectorAll('.sl-row').length === 1);
        sample.selectedIndex = 1;
        sample.dispatchEvent(new Event('change'));
        await wait(() => doc.querySelectorAll('.sl-row').length === 2);
        checkSizes(doc);
        doc.querySelector('#revert').click();
        // The list window sits inside the popup and does not resize it.
        doc.querySelector('#saved').click();
        await new Promise(requestAnimationFrame);
        const box = doc.querySelector('dialog').getBoundingClientRect();
        if (box.top < 0 || box.bottom > popup.innerHeight || doc.documentElement.scrollHeight !== popup.innerHeight) throw Error('Popup list overflow');
        doc.querySelector('#choose').click();
        doc.querySelector('#chooseAll').click();
        if (!doc.querySelector('#list input:checked') || doc.documentElement.scrollHeight !== popup.innerHeight) throw Error('Popup selection overflow');
        doc.querySelector('#closeList').click();
        // So does the system window, which scrolls inside itself.
        doc.querySelector('#system').click();
        await new Promise(requestAnimationFrame);
        const system = doc.querySelector('#systemWindow').getBoundingClientRect();
        if (system.top < 0 || system.bottom > popup.innerHeight || doc.documentElement.scrollHeight !== popup.innerHeight) throw Error('Popup system window overflow');
        doc.querySelector('#closeSystem').click();
        popup.close();
    }''')
    assert 'level' not in worker.evaluate('chrome.storage.local.get()')
    base = worker.url.rsplit('/',1)[0]
    for path in ('settings.mjs', 'assets/WritingLint.LICENSE', 'assets/model/tokenizer/tokenizer_config.json'):
        assert not player.evaluate('url => fetch(url).then(r => r.ok, () => false)', f'{base}/{path}'), path
    check_reset(ui,player,worker)


def check_preview(ui,worker):
    before = worker.evaluate('chrome.storage.local.get()')
    coffee = ui.get_by_role('button',name='coffee',exact=True)
    box = ui.locator('#preview .sl-lookup')
    # Nothing is saved yet, so nothing looks saved. With a word the preview does not show, coffee shows the mark.
    # The give in given up is not a word of its own there.
    expect(ui.locator('#preview [aria-pressed=true]')).to_have_count(0)
    for word, meaning in [('zoo','동물원'), ('give','주다')]:
        worker.evaluate('row => chrome.storage.local.set({["saved:"+row.word]:row})',{'word':word,'meaning':meaning})
        expect(ui.locator('#preview [aria-pressed=true]')).to_have_text(['coffee'])
        worker.evaluate('word => chrome.storage.local.remove("saved:"+word)',word)
        expect(coffee).to_have_attribute('aria-pressed','false')
    coffee.click(modifiers=['Shift'])
    expect(box.locator('strong')).to_have_text('coffee')
    # The lookup covers the heading, so it bears the practice note itself.
    expect(box.locator('.practice')).to_have_text(ui.locator('aside h2 small').inner_text())
    coffee.click()
    expect(box.locator('.save')).to_have_text('−')
    coffee.click()
    expect(box.locator('.save')).to_have_text('+')
    box.locator('.save').click()
    expect(coffee).to_have_attribute('aria-pressed','true')
    assert worker.evaluate('chrome.storage.local.get()') == before
    gloss = ui.locator('#preview .below').filter(has_text='커피')
    gloss.click()
    expect(box.locator('strong')).to_have_text('coffee')
    box.locator('select').select_option('hide')
    expect(gloss).to_have_count(0)
    expect(ui.locator('#listWindow')).not_to_be_visible()
    assert worker.evaluate('chrome.storage.local.get()') == before
    for tab, opener, title in [(0,'#rules','단어 예외 0개'),(4,'#saved','외울 단어 0개')]:
        ui.locator('nav button').nth(tab).click()
        ui.locator(opener).click()
        expect(ui.locator('#listTitle')).to_have_text(title)
        ui.locator('#search').fill('coffee')
        expect(ui.locator('#list b').first).to_have_text('coffee')
        ui.locator('#closeList').click()
    expect(gloss).to_be_visible()
    ui.locator('#demoSave').click()
    expect(ui.locator('.sl-group')).to_have_text(['given up'])
    expect(ui.locator('.sl-group')).to_have_attribute('aria-pressed','true')
    expect(ui.locator('#demoSave')).to_contain_text('빼기')
    for method in ['Shift + 클릭','뜻 클릭']:
        ui.get_by_role('button',name='단어 창 '+method,exact=True).click()
        expect(box).to_have_accessible_name('단어 창')
        expect(box.locator('strong')).to_have_text('give up')
        expect(box.locator('.close')).to_be_focused()
        ui.keyboard.press('Tab')
        expect(box.locator('select')).to_be_focused()
        ui.keyboard.press('Escape')
        expect(box).not_to_be_visible()
    # The first English word has no gloss. Both demos should still open coffee.
    ui.locator('nav button').first.click()
    expect(ui.locator('#preview .sl-row').first).to_contain_text('letter')
    for demo in ['#demoShift','#demoMeaning']:
        ui.locator(demo).click()
        expect(box.locator('strong')).to_have_text('coffee')
        ui.keyboard.press('Escape')
    assert worker.evaluate('chrome.storage.local.get()') == before
    data = {'saved:'+word:{'word':word,'meaning':word} for word in ['letter','coffee','shadow','throne','give up']}
    data.update({'level':'none','option:noun':False})
    worker.evaluate('d => chrome.storage.local.set(d)',data)
    expect(ui.locator('#recent b')).to_have_count(5)
    viewport = ui.viewport_size
    ui.set_viewport_size({'width':320,'height':700})
    # As a function: the extension's page may not evaluate a string again once the first look comes too early.
    ui.wait_for_function('() => innerWidth === 320 && document.documentElement.scrollWidth <= innerWidth')
    for i, sample in enumerate(['단어 수준','커피 끊기','단어 뜻','커피 끊기']):
        ui.locator('nav button').nth(i).click()
        expect(ui.locator('#sample option:checked')).to_have_text(sample)
        expect(ui.locator('.sl-row [aria-pressed=true]')).to_have_count(0)
        if i == 0:
            expect(ui.locator('.sl-row').nth(1)).to_be_visible()
        expect(ui.locator('.below')).to_have_count(0)
        expect(ui.locator('#demoMeaning')).to_be_disabled()
        if i in (0,2):
            # With every gloss hidden, practice still takes a word that has one.
            word = ui.get_by_role('button',name=['Books','','Beasts'][i],exact=True)
            for pressed in ['true','false']:
                ui.locator('#demoSave').click()
                expect(word).to_have_attribute('aria-pressed',pressed)
                expect(ui.locator('.sl-row [aria-pressed=true]')).to_have_count(int(pressed == 'true'))
    # Without its underline, an expression is still saved and taken out as one.
    ui.locator('nav button').nth(1).click()
    ui.locator('#idiom').uncheck()
    expect(ui.locator('#sample option:checked')).to_have_text('관용구')
    for pressed in [['made','fun','of'],[]]*2:
        ui.locator('#demoSave').click()
        expect(ui.locator('.sl-row [aria-pressed=true]')).to_have_text(pressed)
    ui.locator('#revert').click()
    ui.locator('nav button').last.click()
    expect(ui.locator('.sl-group')).to_have_attribute('aria-pressed','true')
    expect(ui.locator('#demoSave')).to_contain_text('빼기')
    ui.locator('#demoSave').click()
    expect(ui.locator('.sl-group')).to_have_attribute('aria-pressed','false')
    assert worker.evaluate('chrome.storage.local.get()') == {**before,**data}
    ui.set_viewport_size(viewport)
    worker.evaluate('keys => chrome.storage.local.remove(keys)',list(data))
    expect(ui.locator('#recent .row')).to_have_count(0)


def check_keyboard(ui,player,worker):
    before = worker.evaluate('chrome.storage.local.get()')

    def pick(page, select):
        choices = page.get_by_role('listbox').get_by_role('option')
        select.press('Enter')
        expect(choices).to_have_text(['항상 뜻 보기','설정대로 뜻 보기','뜻 숨기기'])
        expect(choices.nth(1)).to_be_focused()
        page.keyboard.press('ArrowDown')
        page.keyboard.press('Enter')
        expect(select).to_have_value('hide')
        expect(choices).to_have_count(0)

    # Enter opens the same list over the video, in the preview and in the lists.
    ui.bring_to_front()
    ui.locator('nav button').first.click()
    ui.locator('#demoShift').focus()
    ui.keyboard.press('Shift+Tab')
    ui.keyboard.press('Tab')
    ui.keyboard.press('Enter')
    pick(ui,ui.locator('#preview .sl-lookup select'))
    ui.keyboard.press('Escape')
    expect(ui.locator('#demoShift')).to_be_focused()
    ui.locator('#rules').click()
    ui.locator('#search').fill('castle')
    pick(ui,ui.locator('#list select').first)
    ui.locator('#choose').click()
    ui.locator('#chooseAll').check()
    ui.locator('#changeRule').press('Enter')
    # Escape closes the list and nothing else.
    expect(ui.get_by_role('listbox').get_by_role('option',name='항상 뜻 보기',exact=True)).to_be_focused()
    ui.keyboard.press('Escape')
    expect(ui.get_by_role('listbox')).to_have_count(0)
    expect(ui.locator('#changeRule')).to_be_focused()
    ui.keyboard.press('Alt+ArrowDown')
    ui.keyboard.press('Enter')
    expect(ui.locator('#list .line > span')).to_have_text(['항상 뜻 보기'])
    # Every other select of the settings opens a list of the same kind.
    ui.locator('#stopChoosing').click()
    ui.locator('#search').fill('')
    ui.locator('#sort').click()
    ui.get_by_role('listbox').get_by_role('option',name='최신순',exact=True).click()
    expect(ui.locator('#sort')).to_have_value('new')
    ui.locator('#sort').press('Enter')
    ui.keyboard.press('Home')
    ui.keyboard.press('Enter')
    expect(ui.locator('#sort')).to_have_value('word')
    ui.locator('#closeList').click()
    for select in ui.locator('select').all():
        if not select.is_visible(): continue
        select.press('Enter')
        expect(ui.get_by_role('listbox').get_by_role('option')).to_have_text(select.locator('option').all_text_contents())
        ui.keyboard.press('Escape')

    player.bring_to_front()
    player.evaluate("show('He carried a lantern.')")
    layer, box = player.locator('.sl-layer'), player.locator('.sl-lookup')
    word = layer.get_by_role('button',name='lantern',exact=True)
    gloss = layer.locator('.below').last
    expect(gloss).to_be_visible()
    ring = 'e => e.matches(":focus-visible") && getComputedStyle(e).outlineStyle !== "none"'
    player.evaluate('''() => {
      window.spaces = 0;
      addEventListener('keydown',e => { if (e.key === ' ') spaces++; });
    }''')
    layer.evaluate('e => { e.tabIndex = -1; e.focus(); }')
    for opener, keys in [(word,'Shift+Enter'),(gloss,'Enter')]:
        while not opener.evaluate(ring):
            player.keyboard.press('Tab')
        for close in ['Escape','Enter']:
            player.keyboard.press(keys)
            expect(box.locator('.close')).to_be_focused()
            player.keyboard.press(close)
            expect(box).to_have_count(0)
            assert opener.evaluate(ring)
            # Space goes on to the player. It neither saves the word nor opens the lookup again.
            player.keyboard.press('Space')
            expect(box).to_have_count(0)
            expect(word).to_have_attribute('aria-pressed','false')
    assert player.evaluate('spaces') == 4
    # The words are redrawn while the lookup is open, and the gloss it came from is gone.
    player.keyboard.press('Enter')
    pick(player,box.locator('select'))
    expect(layer.locator('.below').filter(has_text='등')).to_have_count(0)
    player.keyboard.press('Escape')
    expect(word).to_be_focused()
    assert word.evaluate(ring)
    # After the mouse, keys belong to the player.
    word.click(modifiers=['Shift'])
    expect(box).to_be_visible()
    player.keyboard.press('Escape')
    player.mouse.move(0,0)
    player.evaluate("show('We saw a ferry.')")
    ferry = layer.get_by_role('button',name='ferry',exact=True)
    ferry.click(modifiers=['Shift'])
    player.keyboard.press('Escape')
    expect(layer).to_be_focused()

    # Without a meaning there is nothing for a part of speech to name.
    player.evaluate("show('Zorbak is here.')")
    layer.get_by_role('button',name='Zorbak',exact=True).click(modifiers=['Shift'])
    expect(box.locator('.reading-summary')).to_have_text('등록된 한국어 뜻이 없습니다.')
    expect(box.locator('.practice')).to_have_count(0)
    player.keyboard.press('Escape')

    # The lookup shows what saving keeps, with the other part of speech apart from the one it names.
    player.evaluate("show('He opened the safe.')")
    layer.get_by_role('button',name='safe',exact=True).click(modifiers=['Shift'])
    expect(box.locator('.reading-summary')).to_have_text('명사 금고')
    expect(box.locator('.reading-rest')).to_be_hidden()
    box.locator('summary').click()
    expect(box.locator('.reading-rest')).to_have_text('안전한 · 무사한')
    expect(box.locator('.reading-rest')).to_be_visible()
    box.locator('.save').click()
    expect(box.locator('.save')).to_have_text('−')
    assert worker.evaluate('chrome.storage.local.get("saved:safe")')['saved:safe']['meaning'] == '금고 · 안전한 · 무사한'
    box.locator('.save').click()
    expect(box.locator('.save')).to_have_text('+')
    box.locator('.close').click()
    # The expression told below a word is saved from its own line as the word is. Whoever came to over by Tab finds it in there.
    player.evaluate("show('They came over last night.')")
    over, whole = [layer.get_by_role('button',name=name,exact=True) for name in ('over','came over')]
    layer.evaluate('e => { e.tabIndex = -1; e.focus(); }')
    while not over.evaluate(ring):
        player.keyboard.press('Tab')
    player.keyboard.press('Shift+Enter')
    word_save, phrase_save = box.locator('.actions .save'), box.locator('.also .save')
    phrase_save.press('Enter')
    expect(whole).to_have_attribute('aria-pressed','true')
    expect(phrase_save).to_be_focused()
    expect(phrase_save).to_have_text('−')
    expect(word_save).to_have_text('+')
    word_save.press('Enter')
    expect(word_save).to_have_text('−')
    first, second = [worker.evaluate('key => chrome.storage.local.get(key).then(rows => rows[key])','saved:'+word) for word in ('come over','over')]
    assert first['word'] == 'come over' and '놀러 오다' in first['meaning'] and first['addedAt'] > 0
    assert [first[key] for key in ('sentence','title','language')] == [second[key] for key in ('sentence','title','language')]
    player.keyboard.press('Escape')
    expect(whole).to_be_focused()
    player.keyboard.press('Shift+Enter')
    expect(box.locator('.save')).to_have_text('−')
    box.locator('.save').press('Enter')
    expect(whole).to_have_count(0)
    player.keyboard.press('Escape')
    player.evaluate("show('We saw a ferry.')")
    expect(ferry).to_be_visible()

    # Between subtitles, a resized window keeps the lookup above where they appear.
    viewport = player.viewport_size
    player.evaluate("visible.style.cssText = 'position:fixed;left:0;right:0;bottom:16%;text-align:center'")
    player.wait_for_function('document.querySelector("subline-view").shadowRoot.querySelector(".sl-layer").getBoundingClientRect().top > innerHeight/2')
    ferry.click(modifiers=['Shift'])
    top = layer.bounding_box()['y']/viewport['height']
    player.evaluate("show('')")
    expect(layer).to_have_count(0)
    for width, height in [(1000,560),(420,720),(1920,1080)]:
        player.set_viewport_size({'width':width,'height':height})
        player.wait_for_function('''([width,height,top]) => {
          const box = document.querySelector('subline-view').shadowRoot.querySelector('.sl-lookup').getBoundingClientRect();
          return innerWidth === width && box.left >= 0 && box.right <= width && box.top >= 0 && Math.abs(box.bottom-(top*height-8)) < 1;
        }''',arg=[width,height,top])
    player.keyboard.press('Escape')
    # On the lowest pictures the name and the first meaning come before the buttons.
    player.evaluate("show('We saw a ferry.\\n- They took it.')")
    for width, height in [(500,281),(380,214)]:
        player.set_viewport_size({'width':width,'height':height})
        player.wait_for_function('([width,height]) => innerWidth === width && innerHeight === height',arg=[width,height])
        ferry.click(modifiers=['Shift'])
        assert box.evaluate('''box => [box.querySelector('strong'),box.querySelector('.reading-summary')].every(e => {
          const {left,top,bottom} = e.getBoundingClientRect();
          return [top+2,bottom-2].every(y => e.contains(box.getRootNode().elementFromPoint(left+2,y)));
        })'''), (width,height)
        player.keyboard.press('Escape')
    player.set_viewport_size(viewport)
    player.evaluate("visible.style.cssText = ''; show('She has given up coffee.')")
    expect(layer).to_be_visible()
    # Closed between subtitles, the lookup leaves the next words within reach of Tab.
    player.evaluate('document.activeElement.blur()')
    for _ in range(30):
        player.keyboard.press('Tab')
        if layer.locator(':focus-visible').count():
            break
    assert layer.locator(':focus-visible').count() == 1
    added = [key for key in worker.evaluate('chrome.storage.local.get()') if key not in before]
    worker.evaluate('keys => chrome.storage.local.remove(keys)',added)
    assert worker.evaluate('chrome.storage.local.get()') == before
    ui.bring_to_front()
    ui.locator('nav button').last.click()


def check_reset(ui,player,worker):
    worker.evaluate("chrome.storage.local.remove('saved:coffee')")
    player.bring_to_front()
    player.evaluate("show('She has given up coffee.')")
    word = player.get_by_role('button',name='coffee',exact=True)
    word.click()
    expect(word).to_have_attribute('aria-pressed','true')
    first = worker.evaluate("chrome.storage.local.get('saved:coffee')")['saved:coffee']
    word.click()
    expect(word).to_have_attribute('aria-pressed','false')
    ui.bring_to_front()
    worker.evaluate('chrome.storage.local.set({configured:true,level:3,"option:count":1,enabled:false,unrelated:1})')
    expect(ui.locator('#done')).to_be_hidden()
    before = worker.evaluate('chrome.storage.local.get()')
    ui.locator('#system').click()
    ui.locator('#resetAll').click()
    expect(ui.locator('#cancel')).to_be_focused()
    for prefix, label in [('saved:', '외울 단어'), ('rule:', '단어 예외')]:
        count = sum(key.startswith(prefix) for key in before)
        assert count > 0
        expect(ui.locator('#scope')).to_contain_text(f'{label} {count}개')
    ui.locator('#cancel').click()
    expect(ui.locator('#confirmation')).to_be_hidden()
    assert worker.evaluate('chrome.storage.local.get()') == before
    # Escape closes the question alone. A key left to Chrome closes the popup too.
    ui.evaluate("addEventListener('keydown',e => { window.taken = e.key === 'Escape' && e.defaultPrevented; })")
    ui.locator('#resetAll').click()
    ui.keyboard.press('Escape')
    expect(ui.locator('#confirmation')).to_be_hidden()
    expect(ui.locator('#systemWindow')).to_be_visible()
    assert ui.evaluate('taken')
    ui.locator('#resetAll').click()
    ui.locator('#confirm').click()
    expect(ui.locator('#done')).to_be_visible()
    expect(ui.locator('#enabled')).to_be_checked()
    expect(ui.locator('#count')).to_have_value('2')
    expect(ui.locator('#levels input[value="1"]')).to_be_checked()
    expect(ui.locator('#csv')).to_be_disabled()
    assert worker.evaluate('chrome.storage.local.get()') == {'unrelated':1}
    # A word taken out before the reset starts anew.
    player.bring_to_front()
    word.click()
    expect(word).to_have_attribute('aria-pressed','true')
    assert worker.evaluate("chrome.storage.local.get('saved:coffee')")['saved:coffee']['addedAt'] > first['addedAt']


def check_player(context,url,worker):
    # Netflix keeps the controls, menus and ads in clear boxes after the subtitle, takes focus back by itself, hears only
    # the keys inside its player and marks the chosen subtitle by the name of its row.
    before = worker.evaluate('chrome.storage.local.get()')
    page = context.new_page()
    page.goto(url)
    page.evaluate('''() => {
      document.querySelector('[data-uia=subtitle-menu]').remove();
      document.body.insertAdjacentHTML('beforeend',`<div id="player" tabindex="0" style="position:fixed;inset:0">
        <div style="position:absolute;inset:0;will-change:opacity"></div><div id="over"></div></div>`);
      video.controls = false;
      window.player = document.querySelector('#player');
      player.firstElementChild.append(video,document.querySelector('.player-timedtext'));
      visible.style.cssText = 'position:absolute;left:0;right:0;bottom:16%;text-align:center;font:32px Arial';
      window.heard = [];
      player.onclick = () => heard.push('click');
      player.onkeydown = e => heard.push(e.key);
      const all = 'position:absolute;inset:0';
      window.over = (controls,menu='') => {
        document.querySelector('#over').innerHTML = !controls ? '' : `<div style="${all}"><div style="${all}"></div>
          <div data-uia="controls-standard" tabindex="0" style="${all};top:75%"></div>${menu}</div>`;
        return new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      };
      show('He carried a lantern.');
    }''')
    layer, box = page.locator('.sl-layer'), page.locator('.sl-lookup')
    word = layer.get_by_role('button',name='lantern',exact=True)
    expect(word).to_be_visible()
    # One place, above the controls, whether they show or not. A word must not leave the pointer that comes for it.
    page.evaluate('over(true)')
    place = layer.bounding_box()
    assert place['y']+place['height'] <= .75*page.viewport_size['height'], place
    page.evaluate('over(false)')
    assert layer.bounding_box() == place
    page.evaluate('over(true)')
    at = word.bounding_box()
    x, y = at['x']+at['width']/2, at['y']+at['height']/2
    page.mouse.move(5,5)
    page.mouse.move(x,y,steps=3)
    page.mouse.click(x,y)
    expect(word).to_have_attribute('aria-pressed','true')
    page.keyboard.press('Space')
    assert page.evaluate('heard') == [' ']
    # What opens over the subtitle takes the press, even where the pointer already rests on a word.
    page.evaluate('over(true,`<div id="menu" style="position:absolute;inset:0;background:#262626"></div>`)')
    page.mouse.click(x,y)
    assert page.evaluate('heard') == [' ','click']
    expect(word).to_have_attribute('aria-pressed','true')
    page.evaluate('over(true)')
    # A reader on the keyboard stays on the word when the player takes focus, and the video keeps its keys.
    page.evaluate('player.focus()')
    page.keyboard.press('Tab')
    first = layer.get_by_role('button',name='He',exact=True)
    expect(first).to_be_focused()
    page.evaluate('''async () => {
      player.focus();
      await over(false);
      const again = visible.cloneNode(true);
      again.removeAttribute('data-subline-covered');
      visible.replaceWith(again);
      await over(true);
      again.replaceWith(visible);
    }''')
    expect(first).to_be_focused()
    assert first.evaluate('e => e.matches(":focus-visible")')
    page.keyboard.press('Shift+Enter')
    expect(box.locator('.close')).to_be_focused()
    page.evaluate('player.focus()')
    expect(box.locator('.close')).to_be_focused()
    page.keyboard.press('Escape')
    expect(first).to_be_focused()
    page.keyboard.press('Enter')
    expect(first).to_have_attribute('aria-pressed','true')
    page.keyboard.press('Space')
    assert page.evaluate('heard') == [' ','click','Tab','Shift',' ']
    page.evaluate("show('We saw a ferry.')")
    expect(page.locator('#player')).to_be_focused()
    # The lookup stands above all of it and gives the keys back.
    ferry = layer.get_by_role('button',name='ferry',exact=True)
    at = ferry.bounding_box()
    page.keyboard.down('Shift')
    page.mouse.move(at['x']+at['width']/2,at['y']+at['height']/2)
    page.mouse.click(at['x']+at['width']/2,at['y']+at['height']/2)
    page.keyboard.up('Shift')
    expect(box).to_be_visible()
    front = '''e => {
      const {left,top,height} = e.getBoundingClientRect();
      return document.elementFromPoint(left+5,top+height/2).localName;
    }'''
    assert box.evaluate(front) == 'subline-view'
    page.evaluate('''document.body.insertAdjacentHTML('beforeend','<div id="pane" style="position:fixed;inset:0;z-index:9"></div>')''')
    assert box.evaluate(front) == 'subline-view'
    page.evaluate('() => document.querySelector("#pane").remove()')
    page.evaluate('''async () => {
      const changed = new Promise(done => document.addEventListener('fullscreenchange',() => done(),{once:true}));
      await document.documentElement.requestFullscreen();
      await changed;
    }''')
    assert box.evaluate(front) == 'subline-view'
    page.evaluate('() => document.exitFullscreen()')
    page.wait_for_function('!document.fullscreenElement')
    # An open list of exceptions stays when the player takes focus, and the video hears none of its keys.
    select, choices = box.locator('select'), page.get_by_role('listbox').get_by_role('option')
    page.evaluate('heard.length = 0')
    for opened in ['mouse','keyboard']:
        select.click() if opened == 'mouse' else select.press('Space')
        expect(choices).to_have_count(3)
        assert choices.first.evaluate(front) == 'subline-view'
        at, words = page.get_by_role('listbox').bounding_box(), layer.bounding_box()
        assert at['y'] >= 0 and at['y']+at['height'] <= words['y'], (at,words)
        page.evaluate('async () => { player.focus(); await over(false); }')
        expect(choices.nth(1)).to_be_focused()
        page.keyboard.press('Escape')
        expect(choices).to_have_count(0)
        expect(select).to_be_focused()
        expect(select).to_have_value('')
    select.click()
    page.evaluate('player.focus()')
    page.keyboard.press('ArrowDown')
    page.keyboard.press('Enter')
    expect(choices).to_have_count(0)
    expect(select).to_have_value('hide')
    expect(layer.locator('.below')).to_have_count(0)
    assert page.evaluate('heard') == []
    # A press outside closes it and does there what it always does.
    select.click()
    page.mouse.click(5,5)
    expect(choices).to_have_count(0)
    expect(box).to_be_visible()
    assert page.evaluate('heard') == ['click']
    # What is pressed inside the lookup stays under the pointer.
    select.click()
    box.locator('strong').click()
    expect(choices).to_have_count(0)
    expect(box).to_be_visible()
    assert page.evaluate('heard') == ['click']
    page.keyboard.press('Escape')
    expect(page.locator('#player')).to_be_focused()
    # What the mouse presses in the lookup leaves the keys to the player. Whoever comes by Tab presses with a key.
    page.evaluate("show('He opened the safe.')")
    safe = layer.get_by_role('button',name='safe',exact=True)
    safe.click(modifiers=['Shift'])
    presses = [lambda: None, box.locator('.save').click, box.locator('summary').click,
               lambda: (select.click(),choices.last.click()), lambda: (select.click(),select.click()), box.locator('.close').click]
    for press in presses:
        press()
        page.evaluate('heard.length = 0')
        page.keyboard.press('Space')
        assert page.evaluate('heard') == [' ']
        expect(choices).to_have_count(0)
        expect(safe).to_have_attribute('aria-pressed',str(press != presses[0]).lower())
    expect(box).to_have_count(0)
    safe.focus()
    page.keyboard.press('Shift+Enter')
    box.locator('.save').focus()
    page.keyboard.press('Space')
    expect(safe).to_have_attribute('aria-pressed','false')
    page.keyboard.press('Escape')
    worker.evaluate('chrome.storage.local.remove(["rule:safe","ruleAdded:safe"])')
    # The menu tells the language at once, after any number of captions in another.
    choose = '''([label,...lines]) => {
      document.documentElement.lang = 'ko';
      const row = name => `<li data-uia="subtitle-item-${name === label ? 'selected-' : ''}${name}">${name}</li>`;
      const change = over(true,`<ul>${['끄기','영어(CC)','한국어'].map(row).join('')}</ul>`);
      return lines.reduce((wait,line) => wait.then(() => show(line)).then(() => new Promise(requestAnimationFrame)),change);
    }'''
    status = '''async () => {
      const {netflix} = await chrome.storage.session.get('netflix');
      return chrome.tabs.sendMessage(netflix.at(-1),'status');
    }'''
    page.evaluate(choose,['한국어',*[f'그 사람은 등불을 {n}번 들었다.' for n in range(12)]])
    expect(layer).to_have_count(0)
    assert worker.evaluate(status) == 'nonEnglish'
    # Between two captions it is still the same language.
    page.evaluate(choose,['한국어',''])
    assert worker.evaluate(status) == 'nonEnglish'
    page.evaluate(choose,['영어(CC)',''])
    assert worker.evaluate(status) == 'waitingEnglish'
    page.evaluate(choose,['영어(CC)','We are waiting.','김치!',''])
    assert worker.evaluate(status) == 'waitingEnglish'
    page.evaluate(choose,['영어(CC)','We are waiting.'])
    expect(layer).to_be_visible()
    page.evaluate(choose,['끄기',''])
    assert worker.evaluate(status) == 'subtitlesOff'
    # Until the menu opens in the next episode, the captions tell the language, and before those the last episode.
    follow = '''async ([episode,...lines]) => {
      await over(false);
      history.replaceState(null,'','/watch/'+episode);
      for (const line of lines) { show(line); await new Promise(requestAnimationFrame); }
    }'''
    for episode, lines, expected in [(4,['♪',''],'waitingEnglish'),(4,['그 사람은 등불을 들었다.',''],'nonEnglish'),
                                     (5,['♪',''],'nonEnglish'),(5,['We are waiting for him.','김치!',''],'waitingEnglish')]:
        page.evaluate(follow,[episode,*lines])
        assert worker.evaluate(status) == expected, (episode,lines)
    page.close()
    # A tab that has just opened knows no language before its first words. The second one is ready no sooner than the first.
    fresh = [context.new_page() for _ in range(2)]
    for tab in fresh:
        tab.route(url,lambda route: route.fulfill(content_type='text/html; charset=utf-8',
            body=re.sub('<div data-uia="subtitle-menu".*?</div>','',(ROOT / 'probe-tests/player.html').read_text(),flags=re.S)))
        tab.goto(url)
    fresh[1].evaluate("show('We are waiting.')")
    expect(fresh[1].locator('.sl-layer')).to_be_visible()
    said = status.replace('at(-1)','at(-2)')
    assert worker.evaluate(said) == 'preparing'
    for line, expected in [('그 사람은 등불을 들었다.','nonEnglish'),('','nonEnglish'),('We are waiting for him.','showing'),('','waitingEnglish')]:
        fresh[0].evaluate('line => show(line)',line)
        if expected == 'showing': expect(fresh[0].locator('.sl-layer')).to_be_visible()
        assert worker.evaluate(said) == expected, line
    for tab in fresh:
        tab.close()
    added = [key for key in worker.evaluate('chrome.storage.local.get()') if key not in before]
    worker.evaluate('keys => chrome.storage.local.remove(keys)',added)


def check_capitals(ui,player,worker):
    # Every place shows a name with its capital, while the word stays the same one to look up and to save.
    before = worker.evaluate('chrome.storage.local.get()')
    player.bring_to_front()
    layer, box = player.locator('.sl-layer'), player.locator('.sl-lookup')
    for line, word, shown in [('Coffee is on Tuesday.','coffee','coffee'),('Coffee is on Tuesday.','tuesday','Tuesday'),('I moved to Lisbon.','i','I'),
                              ('I moved to Lisbon.','lisbon','Lisbon'),('We married in May.','may','May'),('It may rain.','may','may'),
                              ('Yes, Captain, she is Turkish.','captain','captain'),('Yes, Captain, she is Turkish.','turkish','Turkish'),
                              ('THE CAPTAIN IS LATE.','captain','captain')]:
        player.evaluate('line => show(line)',line)
        button = layer.locator('[aria-pressed]').filter(has_text=re.compile(f'^{word}$',re.I))
        expect(button).to_have_attribute('title',re.compile('^'+shown+' '))
        button.click(modifiers=['Shift'])
        expect(box.locator('strong')).to_have_text(shown)
        if f'saved:{word}' not in worker.evaluate('chrome.storage.local.get()'):
            box.locator('.save').click()
            expect(box.locator('.save')).to_have_text('−')
            assert worker.evaluate('word => chrome.storage.local.get("saved:"+word)',word)[f'saved:{word}']['word'] == word
        box.locator('.close').click()
    # One was saved by an earlier version, whose rows are the same. An exception has no sentence of its own.
    worker.evaluate('() => chrome.storage.local.set({"rule:tuesday":"hide","rule:lisbon":"hide"})')
    names = ['captain','coffee','I','Lisbon','May','Tuesday','Turkish']
    ui.bring_to_front()
    ui.locator('nav button').last.click()
    expect(ui.locator('#recent b')).to_have_text(['Turkish','captain','May','Lisbon','I'])
    ui.locator('#saved').click()
    expect(ui.locator('#list b')).to_have_text(names)
    with ui.expect_download() as download:
        ui.locator('#csv').click()
    with download.value.path().open(encoding='utf-8-sig',newline='') as stream:
        assert [row[0] for row in csv.reader(stream)][1:] == names
    ui.locator('#search').fill('tuesday')
    expect(ui.locator('#list b').first).to_have_text('Tuesday')
    expect(ui.locator('#list .line:not(.new)')).to_have_count(1)
    ui.locator('#search').fill('')
    ui.locator('#choose').click()
    ui.locator('#chooseAll').check()
    ui.locator('#removeSelected').click()
    expect(ui.locator('#removals li')).to_have_text(names)
    ui.locator('#cancel').click()
    ui.locator('#closeList').click()
    ui.locator('nav button').first.click()
    ui.locator('#rules').click()
    expect(ui.locator('#list b')).to_have_text(['Lisbon','Tuesday'])
    ui.locator('#closeList').click()
    added = [key for key in worker.evaluate('chrome.storage.local.get()') if key not in before]
    worker.evaluate('keys => chrome.storage.local.remove(keys)',added)
    player.evaluate("show('She has given up coffee.')")
    ui.locator('nav button').last.click()


def check_theme(ui,player,worker):
    background = lambda: ui.evaluate('getComputedStyle(document.body).backgroundColor')
    expect(ui.locator('html')).to_have_attribute('data-theme','auto')
    ui.emulate_media(color_scheme='dark')
    assert background() == 'rgb(19, 21, 25)'
    ui.emulate_media(color_scheme='light')
    assert background() == 'rgb(243, 244, 246)'
    ui.locator('#system').click()
    ui.locator('#theme').select_option('dark')
    expect(ui.locator('html')).to_have_attribute('data-theme','dark')
    assert background() == 'rgb(19, 21, 25)'
    expect(player.locator('subline-view')).to_have_attribute('data-theme','auto')
    assert worker.evaluate('chrome.storage.local.get("option:theme")') == {}
    ui.locator('#revertSystem').click()
    expect(ui.locator('#theme')).to_have_value('auto')
    ui.locator('#theme').select_option('dark')
    expect(ui.locator('#saveSystem')).to_be_enabled()
    worker.evaluate('() => chrome.storage.local.set({"option:theme":"dark"})')
    expect(ui.locator('#saveSystem')).to_be_disabled()
    worker.evaluate('() => chrome.storage.local.remove("option:theme")')
    expect(ui.locator('#theme')).to_have_value('auto')
    ui.locator('#theme').select_option('dark')
    ui.locator('#saveSystem').click()
    assert worker.evaluate('() => chrome.storage.local.get("option:theme")') == {'option:theme':'dark'}
    expect(player.locator('subline-view')).to_have_attribute('data-theme','dark')
    # An explicit choice also overrides the system theme inside the player's shadow root.
    player.bring_to_front()
    player.locator('.sl-layer').get_by_role('button',name='given up',exact=True).click(modifiers=['Shift'])
    box = player.locator('.sl-lookup')
    expect(box).to_be_visible()
    expect(box).to_have_accessible_name('단어 창')
    expect(box.locator('.save')).to_have_text('−')
    expect(box.locator('.save')).to_have_accessible_name('외울 단어에서 빼기')
    expect(player.locator('.sl-group').first).to_have_attribute('title',re.compile(r'Shift \+ 클릭 또는 뜻 클릭: 단어 창 열기'))
    assert box.evaluate('e => getComputedStyle(e).backgroundColor') == 'rgb(25, 28, 34)'
    box.locator('.close').click()
    ui.bring_to_front()
    ui.locator('#closeSystem').click()
    ui.locator('nav button').nth(3).click()
    ui.locator('#reset').click()
    ui.locator('#system').click()
    expect(ui.locator('#theme')).to_have_value('dark')
    ui.locator('#theme').select_option('auto')
    ui.locator('#saveSystem').click()
    expect(player.locator('subline-view')).to_have_attribute('data-theme','auto')
    ui.locator('#closeSystem').click()
    ui.emulate_media(color_scheme=None)
    ui.locator('nav button').first.click()
    # Turning SubLine off greys out the subtitle controls and the preview, like turning off the meanings does.
    worker.evaluate('() => chrome.storage.local.set({enabled:false})')
    expect(ui.locator('#status')).to_have_text('학습 자막 꺼짐')
    expect(ui.locator('#levels input').first).to_be_disabled()
    expect(ui.locator('#reset')).to_be_disabled()
    expect(ui.locator('aside')).to_have_attribute('inert','')
    expect(ui.locator('#rules')).to_be_enabled()
    worker.evaluate('() => chrome.storage.local.remove("enabled")')
    expect(ui.locator('#levels input').first).to_be_enabled()
    expect(ui.locator('aside')).not_to_have_attribute('inert','')


def check_lists(ui,worker,saved):
    legacy = {k:v for k,v in saved.items() if k != 'addedAt'}
    data = {'saved:'+w:{**legacy,'word':w} for w in ['zoo','bee','bear','apple']}
    data['saved:zoo']['meaning'] = ''
    data.update({'rule:'+w:'hide' for w in ['bee','bear','apple','zoo','run','walk','read','book','fish']})
    worker.evaluate('data => chrome.storage.local.set(data)',data)
    ui.locator('#saved').click()
    search, sort = ui.locator('#search'), ui.locator('#sort')
    words = ui.locator('#list b')
    expect(search).to_be_visible()
    worker.evaluate('row => chrome.storage.local.set({"saved:give up":row})',saved)
    expect(words).to_have_count(5)
    expect(ui.locator('#list .line').filter(has_text='zoo')).to_contain_text('동물원')
    assert worker.evaluate('chrome.storage.local.get("saved:zoo")')['saved:zoo'] == data['saved:zoo']
    # Every saved word goes out, as the label says, whatever is searched or chosen in the window.
    ui.locator('#choose').click()
    search.fill('be')
    ui.locator('#list input').first.check()
    expect(ui.locator('#exportLabel')).to_have_text('외울 단어 5개 내보내기')
    with ui.expect_download() as download:
        ui.locator('#anki').click()
    with download.value.path().open(encoding='utf-8') as stream:
        rows = list(csv.reader(stream,delimiter='\t'))[2:]
        assert [row[0] for row in rows] == ['apple','bear','bee','give up','zoo'] and all(len(row) == 2 for row in rows)
    expect(ui.locator('#selected')).to_have_text('1개 선택')
    ui.locator('#stopChoosing').click()
    search.fill('')
    sort.select_option('new')
    expect(words).to_have_text(['give up','apple','bear','bee','zoo'])
    # The file keeps the order of the list.
    with ui.expect_download() as download:
        ui.locator('#csv').click()
    with download.value.path().open(encoding='utf-8-sig',newline='') as stream:
        assert [row[0] for row in csv.reader(stream)][1:] == ['give up','apple','bear','bee','zoo']
    search.fill('BE')
    mine = ui.locator('#list .line:not(.new) b')
    expect(mine).to_have_text(['bee','bear'])
    expect(ui.locator('#list .new b').first).to_be_visible()
    assert sort.is_disabled()
    ui.locator('#list').get_by_role('button',name='bear 빼기',exact=True).click()
    expect(mine).to_have_text(['bee'])
    expect(ui.get_by_role('button',name='bear 담기',exact=True)).to_be_visible()
    expect(ui.locator('#exportLabel')).to_have_text('외울 단어 4개 내보내기')
    ui.keyboard.press('Escape')
    expect(words).to_have_count(4)
    expect(sort).to_be_visible()
    # The row that was taken out is gone, so the word comes back without its old sentence and date.
    search.fill('bear')
    ui.locator('#list').get_by_role('button',name='bear 담기',exact=True).click()
    expect(ui.locator('#list').get_by_role('button',name='bear 빼기',exact=True)).to_be_visible()
    assert worker.evaluate('() => chrome.storage.local.get("saved:bear")')['saved:bear']['sentence'] == ''
    ui.locator('#list').get_by_role('button',name='bear 빼기',exact=True).click()
    # Escape ends one thing at a time. Ask nothing in between, for that counts as a click to Chrome.
    ui.evaluate("addEventListener('keydown',e => { window.taken = e.key === 'Escape' && e.defaultPrevented; })")
    ui.locator('#choose').click()
    ui.keyboard.press('Escape')
    ui.keyboard.press('Escape')
    expect(search).to_have_value('')
    expect(ui.locator('#listWindow')).to_be_visible()
    expect(ui.locator('#bulk')).to_be_hidden()
    ui.keyboard.press('Escape')
    expect(ui.locator('#listWindow')).to_be_hidden()
    assert ui.evaluate('taken')
    # The tab previews the five newest words, then undated rows alphabetically.
    worker.evaluate('data => chrome.storage.local.set(data)',{'saved:'+w:{**legacy,'word':w,'addedAt':i+2} for i,w in enumerate(['cat','dog','eel'])})
    ui.locator('nav button').last.click()
    expect(ui.locator('#recent b')).to_have_text(['give up','eel','dog','cat','apple'])
    expect(ui.locator('#saved')).to_have_text('외울 단어 7개 보기')
    worker.evaluate('keys => chrome.storage.local.remove(keys)',['saved:cat','saved:dog','saved:eel'])
    expect(ui.locator('#saved')).to_have_text('외울 단어 4개 보기')
    ui.locator('nav button').first.click()
    ui.locator('#rules').click()
    expect(ui.locator('#export')).to_be_hidden()
    search.fill('Coffee')
    expect(words.first).to_have_text('coffee')
    expect(ui.locator('#list select').first).to_have_value('')
    search.press('ArrowDown')
    ui.keyboard.press('ArrowDown')
    expect(ui.locator('#list select').nth(1)).to_be_focused()
    assert worker.evaluate('chrome.storage.local.get("rule:coffee")') == {}
    search.press('Enter')
    expect(ui.get_by_role('combobox',name='coffee 단어 예외',exact=True)).to_be_focused()
    ui.get_by_role('combobox',name='coffee 단어 예외',exact=True).select_option('show')
    expect(ui.get_by_role('combobox',name='coffee 단어 예외',exact=True)).to_have_value('show')
    expect(ui.get_by_role('button',name='coffee 빼기',exact=True)).to_be_visible()
    ui.keyboard.press('Escape')
    expect(search).to_have_value('')
    assert worker.evaluate('() => chrome.storage.local.get("rule:coffee")')['rule:coffee'] == 'show'
    worker.evaluate('() => chrome.storage.local.set({"rule:tea":"hide","ruleAdded:tea":1})')
    sort.select_option('old')
    expect(words.first).to_have_text('tea')
    sort.select_option('new')
    expect(words.first).to_have_text('coffee')
    key = 'ruleAdded:coffee'
    stamp = worker.evaluate('key => chrome.storage.local.get(key)',key)
    assert stamp[key] > 1
    search.fill('COF')
    rule = ui.get_by_role('combobox',name='coffee 단어 예외',exact=True)
    rule.select_option('hide')
    expect(rule).to_have_value('hide')
    assert worker.evaluate('key => chrome.storage.local.get(key)',key) == stamp
    ui.get_by_role('button',name='coffee 빼기',exact=True).click()
    # Taking the exception out leaves the row where it was, with no exception.
    expect(rule).to_have_value('')
    expect(ui.get_by_role('button',name='coffee 빼기',exact=True)).to_have_count(0)
    assert worker.evaluate('key => chrome.storage.local.get(key)',key) == {}
    search.fill('')
    sort.select_option('word')
    expect(words.first).to_have_text('apple')
    ui.keyboard.press('Escape')
    expect(ui.locator('#rules')).to_be_focused()
    assert worker.evaluate('() => chrome.storage.local.get("saved:apple")')['saved:apple'] == data['saved:apple']


def check_bulk(ui,worker):
    before = worker.evaluate('chrome.storage.local.get()')
    for rules in (True, False):
        ui.locator('nav button').nth(0 if rules else 4).click()
        ui.locator('#rules' if rules else '#saved').click()
        ui.locator('#choose').click()
        ui.locator('#chooseAll').check()
        boxes = ui.locator('#list input')
        assert boxes.count() == len([key for key in before if key.startswith('rule:' if rules else 'saved:')])
        expect(ui.locator('#list input:not(:checked)')).to_have_count(0)
        ui.locator('#search').fill('e')
        expect(ui.locator('#removeSelected')).to_be_disabled()
        expect(ui.locator('#list .new')).to_have_count(0)
        boxes.first.check()
        assert ui.locator('#chooseAll').evaluate('e => e.indeterminate')
        boxes.nth(1).check()
        expect(ui.locator('#selected')).to_have_text('2개 선택')
        ui.locator('#chooseAll').check()
        words = ui.locator('#list b').all_text_contents()
        assert len(words) >= 2 and 'zoo' not in words
        if rules:
            assert 'tea' in words and 'ruleAdded:tea' in before
            expect(ui.locator('#changeRule')).to_have_value('')
            ui.locator('#changeRule').press('ArrowDown')
            expect(ui.locator('#changeRule')).to_have_value('')
            ui.locator('#changeRule').select_option('show')
            expect(ui.locator('#list input:checked')).to_have_count(len(words))
            expect(ui.locator('#list .line > span')).to_have_text(['항상 뜻 보기']*len(words))
            assert worker.evaluate('chrome.storage.local.get()') == {**before,**{'rule:'+w:'show' for w in words}}
        else:
            expect(ui.locator('#changeRule')).to_be_hidden()
        state = worker.evaluate('chrome.storage.local.get()')
        ui.locator('#removeSelected').click()
        expect(ui.locator('#scope')).to_have_text(('단어 예외 ' if rules else '외울 단어 ')+str(len(words))+'개')
        expect(ui.locator('#removals li')).to_have_text(words)
        expect(ui.locator('#cancel')).to_be_focused()
        ui.locator('#cancel').click()
        assert worker.evaluate('chrome.storage.local.get()') == state
        ui.locator('#removeSelected').click()
        ui.locator('#confirm').click()
        expect(ui.locator('#bulk')).to_be_hidden()
        prefixes = ['rule:', 'ruleAdded:'] if rules else ['saved:']
        removed = {p+w for p in prefixes for w in words}
        assert worker.evaluate('chrome.storage.local.get()') == {k:v for k,v in before.items() if k not in removed}
        ui.locator('#closeList').click()
        worker.evaluate('data => chrome.storage.local.set(data)',before)
    # With nothing left to choose from, the keys go on to the search.
    for rules in (True, False):
        ui.locator('nav button').nth(0 if rules else 4).click()
        ui.locator('#rules' if rules else '#saved').click()
        ui.locator('#choose').click()
        ui.locator('#chooseAll').check()
        ui.locator('#removeSelected').click()
        ui.locator('#confirm').click()
        expect(ui.locator('#choose')).to_be_disabled()
        ui.keyboard.type('tea')
        expect(ui.locator('#search')).to_have_value('tea')
        ui.locator('#closeList').click()
        worker.evaluate('data => chrome.storage.local.set(data)',before)
    # A word without a meaning does not hold the others back from showing theirs, and the choice names it.
    worker.evaluate('() => chrome.storage.local.set({"rule:zorblex":"hide"})')
    ui.locator('nav button').first.click()
    ui.locator('#rules').click()
    ui.locator('#choose').click()
    ui.locator('#chooseAll').check()
    show = ui.locator('#changeRule option[value=show]')
    expect(show).to_contain_text('zorblex')
    ui.locator('#changeRule').select_option('show')
    rows = ui.locator('#list .line')
    expect(rows.filter(has_text='zorblex').locator('> span')).to_have_text('뜻 숨기기')
    expect(rows.filter(has_not_text='zorblex').locator('> span')).to_have_text(['항상 뜻 보기']*(rows.count()-1))
    ui.locator('#chooseAll').uncheck()
    ui.locator('#list input[value=zorblex]').check()
    expect(show).to_be_disabled()
    ui.locator('#closeList').click()
    worker.evaluate('data => chrome.storage.local.remove("rule:zorblex").then(() => chrome.storage.local.set(data))',before)
    ui.locator('nav button').nth(4).click()
    ui.locator('#recent').get_by_role('button',name='give up 빼기',exact=True).click()
    undo = ui.locator('#recent').get_by_role('button',name='give up 담기',exact=True)
    expect(undo).to_be_visible()
    assert worker.evaluate('chrome.storage.local.get("saved:give up")') == {}
    undo.click()
    expect(ui.locator('#recent .add')).to_have_count(0)
    assert worker.evaluate('chrome.storage.local.get()') == before


def check_save(ui,player,worker):
    before = worker.evaluate('chrome.storage.local.get()')
    tab = ui.context.new_page()
    tab.goto(ui.url)
    tab.locator('nav button').nth(3).click()
    tab.locator('#background').check()
    expect(tab.locator('.sl-backdrop')).to_be_visible()
    tab.close()
    assert worker.evaluate('chrome.storage.local.get()') == before
    expect(player.locator('.sl-backdrop')).to_have_count(0)
    save = ui.locator('#save')
    expect(save).to_be_disabled()
    # What was closed without saving waits in the next view, until it is chosen back or another view saves that setting.
    def reopen(background, size, waiting):
        tab = ui.context.new_page()
        tab.goto(ui.url)
        tab.locator('nav button').nth(3).click()
        expect(tab.locator('#background')).to_be_checked(checked=background)
        expect(tab.locator('#mainSize')).to_have_value(size)
        expect(tab.locator('#save')).to_be_enabled(enabled=waiting)
        return tab
    tab = reopen(True,'32',True)
    tab.locator('#background').uncheck()
    tab.close()
    tab = reopen(False,'32',False)
    tab.locator('#mainSize').select_option('40')
    tab.close()
    assert worker.evaluate('chrome.storage.local.get()') == before
    ui.locator('nav button').nth(3).click()
    ui.locator('#mainSize').select_option('44')
    save.click()
    expect(save).to_be_disabled()
    reopen(False,'44',False).close()
    worker.evaluate('chrome.storage.local.remove("option:mainSize")')
    ui.locator('nav button').first.click()
    ui.locator('#levels input[value="2"]').check()
    ui.locator('nav button').nth(1).click()
    ui.locator('#roles').uncheck()
    ui.locator('nav button').nth(2).click()
    ui.locator('#count').select_option('1')
    ui.locator('nav button').nth(3).click()
    ui.locator('#background').check()
    expect(ui.locator('.sl-backdrop')).to_be_visible()
    expect(player.locator('.sl-backdrop')).to_have_count(0)
    assert worker.evaluate('chrome.storage.local.get()') == before
    ui.locator('#topColor').fill('#225588')
    expect(ui.locator('#verbColor')).to_have_value('#ffaac1')
    ui.locator('#topColor').fill('#8ed6ff')
    marked = ui.locator('nav button[title]')
    expect(marked).to_have_count(4)
    # The dot of what is not saved yet is not the dot of subtitles that work.
    expect(ui.locator('#status')).to_have_class('active')
    for scheme in ('dark','light'):
        ui.emulate_media(color_scheme=scheme)
        assert ui.evaluate("""() => new Set(['#status','#revert'].map(id =>
          getComputedStyle(document.querySelector(id),'::before').backgroundColor)).size""") == 2, scheme
    ui.locator('#revert').click()
    expect(marked).to_have_count(0)
    expect(save).to_be_disabled()
    # A choice that another view stores is no longer unsaved. One it leaves alone stays.
    ui.locator('#topColor').fill('#225588')
    worker.evaluate('() => chrome.storage.local.set({"option:verbColor":"#00ff00"})')
    expect(ui.locator('#verbColor')).to_have_value('#00ff00')
    expect(ui.locator('#topColor')).to_have_value('#225588')
    expect(marked).to_have_count(1)
    worker.evaluate('() => chrome.storage.local.set({"option:topColor":"#225588"})')
    expect(marked).to_have_count(0)
    expect(save).to_be_disabled()
    worker.evaluate('() => chrome.storage.local.remove(["option:topColor","option:verbColor"])')
    expect(ui.locator('#topColor')).to_have_value('#8ed6ff')
    expect(ui.locator('#levels input[value="1"]')).to_be_checked()
    expect(ui.locator('#roles')).to_be_checked()
    expect(ui.locator('#count')).to_have_value('2')
    expect(ui.locator('.sl-backdrop')).to_have_count(0)
    ui.locator('#background').check()
    ui.locator('nav button').first.click()
    ui.locator('#rules').click()
    ui.locator('#search').fill('coffee')
    ui.locator('#list select').first.select_option('hide')
    expect(player.locator('.below').filter(has_text='커피')).to_have_count(0)
    assert worker.evaluate('chrome.storage.local.get("rule:coffee")') == {'rule:coffee':'hide'}
    ui.locator('#list .remove').first.click()
    ui.locator('#closeList').click()
    expect(player.locator('.below').filter(has_text='커피')).to_be_visible()
    assert worker.evaluate('chrome.storage.local.get()') == before
    save.click()
    expect(player.locator('.sl-backdrop')).to_be_visible()
    assert worker.evaluate('chrome.storage.local.get()') == {**before,'option:background':True}
    ui.locator('nav button').nth(3).click()
    ui.locator('#reset').click()
    expect(player.locator('.sl-backdrop')).to_be_visible()
    save.click()
    expect(player.locator('.sl-backdrop')).to_have_count(0)
    before = {**before,'option:background':False}
    assert worker.evaluate('chrome.storage.local.get()') == before
    legacy = {'option:topColor':'#123456','option:mainSize':40,'option:topFont':'serif'}
    worker.evaluate('data => chrome.storage.local.set(data)',legacy)
    expect(ui.locator('#verbColor')).to_have_value('#123456')
    ui.locator('#topColor').fill('#ab4321')
    expect(ui.locator('#verbColor')).to_have_value('#123456')
    save.click()
    expect(save).to_be_disabled()
    ui.locator('#verbColor').fill('#ffaac1')
    save.click()
    expect(save).to_be_disabled()
    assert worker.evaluate('chrome.storage.local.get()') == {**before,**legacy,'option:topColor':'#ab4321','option:verbColor':'#ffaac1'}
    worker.evaluate('keys => chrome.storage.local.remove(keys)',[*legacy,'option:verbColor'])
    check_full(ui,player,worker)


def check_full(ui,player,worker):
    # Fill the real storage. Every failed write is announced, and nothing already saved is lost.
    worker.evaluate('data => chrome.storage.local.set(data)',{'option:mainSize':48,'option:topColor':'#123456'})
    expect(ui.locator('#mainSize')).to_have_value('48')
    worker.evaluate('''async () => {
        const local = chrome.storage.local;
        await local.set({pad:'x'.repeat(local.QUOTA_BYTES-await local.getBytesInUse()-5)});
    }''')
    before = worker.evaluate('chrome.storage.local.get()')
    applied, status = ui.locator('#applied'), ui.locator('#listStatus')
    look = '''e => { const s = getComputedStyle(e), mark = getComputedStyle(e,'::before');
      return [s.color,s.fontSize,s.fontWeight,mark.content,mark.backgroundColor]; }'''
    looks = []
    ui.locator('#reset').click()
    ui.locator('nav button').nth(2).click()
    ui.locator('#pauseOnLookup').check()
    ui.locator('#save').click()
    expect(applied).to_have_text('저장 실패')
    looks.append(applied.evaluate(look))
    ui.locator('#revert').click()
    expect(applied).to_have_text('')
    ui.locator('#enabled').click()
    expect(applied).to_have_text('저장 실패')
    expect(ui.locator('#enabled')).to_be_checked()
    ui.locator('nav button').first.click()
    ui.locator('#rules').click()
    ui.locator('#search').fill('castle')
    ui.locator('#list select').first.select_option('hide')
    expect(status).to_have_text('저장 실패')
    looks.append(status.evaluate(look))
    expect(ui.locator('#list select').first).to_have_value('')
    ui.locator('#closeList').click()
    word = player.locator('.sl-layer').get_by_role('button',name='coffee',exact=True)
    word.click()
    expect(player.locator('.sl-result')).to_have_text('저장 실패')
    looks.append(player.locator('.sl-result').evaluate(look))
    word.click(modifiers=['Shift'])
    player.locator('.sl-lookup select').select_option('hide')
    expect(player.locator('.sl-lookup .sl-result')).to_have_text('저장 실패')
    looks.append(player.locator('.sl-lookup .sl-result').evaluate(look))
    # A failure looks the same wherever it is announced.
    assert all(each == looks[0] for each in looks), looks
    expect(player.locator('.sl-lookup select')).to_have_value('')
    player.locator('.sl-lookup .save').click()
    expect(player.locator('.sl-lookup .save')).to_have_text('+')
    expect(word).to_have_attribute('aria-pressed','false')
    player.locator('.sl-lookup .close').click()
    assert worker.evaluate('chrome.storage.local.get()') == before
    worker.evaluate("chrome.storage.local.remove(['pad','option:mainSize','option:topColor'])")


def check_toggles(ui,worker):
    sample = ui.locator('#sample option:checked')
    applied = ui.locator('#applied')
    # Every display toggle jumps to an example in which it changes something, whichever example was open.
    ui.locator('nav button').nth(1).click()
    ui.locator('#sample').select_option(label='커피 끊기')
    pair = ui.locator('#pair')
    expect(pair).to_be_checked()
    expect(ui.locator('.sl-group')).to_have_text(['given up'])
    pair.uncheck()
    expect(sample).to_have_text('짝꿍 표현')
    expect(ui.locator('.sl-group')).to_have_count(0)
    expect(applied).to_have_text('')
    ui.locator('#save').click()
    expect(applied).to_have_text('적용됨')
    pair.check()
    expect(ui.locator('.sl-group')).to_have_text(['took','a break'])
    expect(ui.locator('#preview .below')).to_have_text(['잠깐 쉬다'])
    ui.locator('#save').click()
    expect(applied).to_have_text('적용됨')
    pair.uncheck()
    ui.locator('#save').click()
    expect(applied).to_have_text('적용됨')
    expect(ui.locator('.sl-group')).to_have_count(0)
    expect(ui.locator('#preview .below')).to_have_count(0)
    # Break is no meaning of its own here, so looking it up opens the expression and says why it shows none.
    ui.locator('#preview').get_by_role('button',name='break',exact=True).click(modifiers=['Shift'])
    expect(ui.locator('#preview .sl-lookup strong')).to_have_text('take a break')
    expect(ui.locator('#preview .sl-lookup small')).to_have_text('짝꿍 표현 뜻 안 띄움')
    ui.keyboard.press('Escape')
    # Without a change, the note is gone again after a moment.
    expect(applied).to_have_text('',timeout=8000)
    # Every tab previews the same draft, saved or not.
    ui.locator('#roles').uncheck()
    ui.locator('#slash').uncheck()
    ui.locator('nav button').nth(3).click()
    ui.locator('#background').check()
    for i in range(5):
        ui.locator('nav button').nth(i).click()
        ui.locator('#sample').select_option(label='커피 끊기')
        expect(ui.locator('.above').filter(has_text='현재완료')).to_be_visible()
        expect(ui.locator('.above').filter(has_text='목적어')).to_have_count(0)
        expect(ui.locator('.sl-slash')).to_have_count(0)
        expect(ui.locator('.sl-backdrop')).to_be_visible()
    ui.locator('#revert').click()
    ui.locator('nav button').nth(1).click()
    ui.locator('#sample').select_option(label='두 줄 대화')
    ui.locator('#feeling').uncheck()
    expect(sample).to_have_text('커피 끊기')
    expect(ui.locator('.above').filter(has_text='현재완료')).to_be_visible()
    expect(ui.locator('.above').filter(has_text='지금과 이어진 일')).to_have_count(0)
    ui.locator('#feeling').check()
    expect(ui.locator('.above').filter(has_text='동사 · 현재완료 · 지금과 이어진 일')).to_be_visible()
    # The meaning goes with the name of the tense, and comes back with it as it was.
    for chosen in (False, True):
        ui.locator('#feeling').set_checked(chosen)
        ui.locator('#tense').uncheck()
        expect(ui.locator('#feeling')).to_be_disabled()
        expect(ui.locator('#feeling')).not_to_be_checked()
        expect(ui.locator('.above').filter(has_text='지금과 이어진 일')).to_have_count(0)
        ui.locator('#tense').check()
        expect(ui.locator('#feeling')).to_be_checked(checked=chosen)
        expect(ui.locator('.above').filter(has_text='지금과 이어진 일')).to_have_count(int(chosen))
    ui.locator('nav button').nth(2).click()
    ui.locator('#prep').check()
    expect(sample).to_have_text('전치사')
    expect(ui.locator('#preview .below')).to_have_text(['밑에 · 아래에'])
    ui.locator('#prep').uncheck()
    expect(ui.locator('#preview .below')).to_have_count(0)
    ui.locator('#other').check()
    expect(sample).to_have_text('그 외 품사')
    expect(ui.locator('#preview .below')).to_have_count(2)
    ui.get_by_role('button', name='She', exact=True).click(modifiers=['Shift'])
    expect(ui.locator('#preview .sl-lookup .meaning')).to_contain_text('그녀')
    ui.locator('#other').uncheck()
    expect(ui.locator('#preview .below')).to_have_count(0)
    # An expression follows its own switches, so it bears the name of no part of speech.
    ui.locator('#verb').uncheck()
    ui.locator('#posName').check()
    ui.locator('#sample').select_option(label='커피 끊기')
    expect(ui.locator('#preview .below')).to_have_text(['표현 · 포기하다 · 그만두다','명사 · 커피'])
    ui.locator('#revert').click()
    # A word with two names (that is a subject and a relative pronoun, to go an object and a to-infinitive) shows the second
    # above the first, beside it, or not at all.
    ui.locator('nav button').nth(1).click()
    second = ui.locator('#secondName')
    # Each switch shows its own example before saving, even without the other mark.
    for lines,brackets in [(True,False),(True,True),(False,True),(False,False)]:
        ui.locator('#lines').set_checked(lines)
        ui.locator('#brackets').set_checked(brackets)
        expect(ui.locator('#preview .sl-link')).to_have_count(2 if lines else 0)
        expect(ui.locator('#preview .sl-bracket')).to_have_count(4 if brackets else 0)
    assert not any(worker.evaluate('chrome.storage.local.get(["option:lines","option:brackets"])').values())
    ui.locator('#sample').select_option(label='관계대명사 · to부정사')
    expect(second).to_have_value('above')
    expect(ui.locator('#preview .sl-second.cap')).to_have_text(['관계대명사','to부정사'])
    expect(ui.locator('#preview .above').filter(has_text='to부정사')).to_contain_text('목적어')
    second.select_option('side')
    expect(ui.locator('#preview .sl-second.side')).to_have_text(['관계대명사','to부정사'])
    expect(ui.locator('#preview .sl-second.cap')).to_have_count(0)
    second.select_option('off')
    expect(ui.locator('#preview .sl-second')).to_have_count(0)
    expect(ui.locator('#preview .above').filter(has_text='주어')).to_have_count(2)
    expect(ui.locator('#preview .above').filter(has_text='목적어')).to_have_count(2)
    # Without the names of the subject and the object it has nothing to stand by.
    second.select_option('above')
    ui.locator('#roles').uncheck()
    expect(second).to_be_disabled()
    ui.locator('#sample').select_option(label='관계대명사 · to부정사')
    expect(ui.locator('#preview .sl-second')).to_have_count(0)
    ui.locator('#roles').check()
    ui.locator('#sample').select_option(label='관계대명사 · to부정사')
    expect(ui.locator('#preview .sl-second.cap')).to_have_count(2)
    # The preview keeps the marks of a video of the usual size, however large the letters. A narrow window has a narrow video.
    viewport = ui.viewport_size
    ui.locator('nav button').nth(3).click()
    ui.locator('#mainSize').select_option('48')
    for width, slashes in [(1000,2),(700,2),(360,0),(viewport['width'],2)]:
        ui.set_viewport_size({'width':width,'height':viewport['height']})
        ui.wait_for_function('''width => innerWidth === width &&
          document.querySelector('.sl-layer').getBoundingClientRect().width <= document.querySelector('#preview').clientWidth''',arg=width)
        expect(ui.locator('#preview .sl-slash')).to_have_count(slashes)
        if width in (1000,700):
            ui.evaluate(f'() => ({CHECK_SIZES})(document)')
    ui.locator('#revert').click()
    # The slash has an example to change at every width.
    ui.locator('nav button').nth(1).click()
    for width in (360,400,459,460,900):
        ui.set_viewport_size({'width':width,'height':viewport['height']})
        ui.locator('#sample').select_option(label='커피 끊기')
        for shown in (False, True):
            ui.locator('#slash').set_checked(shown)
            expect(ui.locator('#preview .sl-slash').first).to_be_visible(visible=shown)
    # Every hint of a group stands in one place, moves nothing and covers no other switch, for the pointer and for Tab.
    boxes = 'names => names.map(name => { const {x,y,right,bottom} = document.querySelector(name).getBoundingClientRect(); return [x,y,right,bottom]; })'
    for width in (viewport['width'],360):
        ui.set_viewport_size({'width':width,'height':900})
        for keys in (['tense','feeling','verbs','roles','slash','chunks','lines','brackets'],['phrasal','pair','idiom']):
            labels, places = [f'label:has(#{key})' for key in keys], set()
            ui.mouse.move(0,0)
            still = ui.evaluate(boxes,labels)
            for key in keys:
                for hover in (True, False):
                    ui.evaluate('document.activeElement.blur()')
                    ui.locator(f'label:has(#{key})').hover() if hover else ui.mouse.move(0,0)
                    if not hover: ui.locator('#'+key).focus()
                    expect(ui.locator('#grammar .hint span')).to_have_count(1)
                    [(x,y,right,bottom)] = ui.evaluate(boxes,['#grammar .hint span'])
                    # A name that the hint explains is not broken off from what it says about it.
                    if key in ('tense','roles','chunks'):
                        pieces = ui.locator('#grammar .hint p').evaluate_all('list => list.map(e => e.getClientRects().length && e.offsetHeight < 1.9*parseFloat(getComputedStyle(e).fontSize))')
                        assert len(pieces) > 1 and all(pieces), (width,key)
                    places.add((x,(y+bottom)/2))
                    assert ui.evaluate(boxes,labels) == still and right <= width, (width,key)
                    assert all(bottom <= label[1]+8 or label[3] <= y+8 for label in still), (width,key)
                    ui.keyboard.press('Shift')
            assert len(places) == 1, (width,places)
    ui.evaluate('document.activeElement.blur()')
    ui.set_viewport_size(viewport)
    # Both colours of the names above a line stand beside what they paint.
    ui.locator('nav button').nth(3).click()
    painted = ui.locator('#topColor,#verbColor').evaluate_all('list => list.map(e => e.labels[0]?.innerText.trim())')
    assert all(painted) and len(set(painted)) == 2, painted
    # Even at the level that hides the most words, each kind has a meaning to turn off.
    ui.locator('nav button').first.click()
    ui.locator('#levels input[value="3"]').check()
    ui.locator('nav button').nth(2).click()
    for kind, meaning in [('noun','짐승 · 괴물'),('verb','포위하다'),('adj','으스스한 · 섬뜩한'),('adv','부드럽게'),('prep','밑에 · 아래에')]:
        for shown in (False, True):
            ui.locator('#'+kind).set_checked(shown)
            expect(ui.locator('#preview .below').filter(has_text=meaning)).to_have_count(int(shown))
    ui.locator('#count').select_option('3')
    expect(ui.locator('#preview .below').filter(has_text='짐승 · 괴물 · 야수')).to_be_visible()
    ui.locator('#revert').click()
    # Each step to the right shows one meaning fewer, down to the words that have a rule of their own.
    worker.evaluate('chrome.storage.local.remove("rule:book").then(() => chrome.storage.local.set({"rule:coffee":"show"}))')
    ui.locator('nav button').first.click()
    for level, count in [('all',5),('0',4),('1',3),('2',3),('3',2),('none',1)]:
        ui.locator(f'#levels input[value="{level}"]').check()
        expect(ui.locator('#preview .below')).to_have_count(count)
    ui.locator('#preview').get_by_role('button',name='letters',exact=True).click(modifiers=['Shift'])
    expect(ui.locator('#preview .sl-lookup small')).to_have_text('모든 뜻 안 띄움')
    ui.keyboard.press('Escape')
    # The kinds of words to choose from are greyed out, next to the reason.
    ui.locator('nav button').nth(2).click()
    expect(ui.locator('#noun')).to_be_disabled()
    expect(ui.locator('#words h2 small')).to_have_text('모든 뜻 안 띄움')
    expect(ui.locator('#grammar h2 small').last).to_have_text('모든 뜻 안 띄움')
    expect(ui.locator('#count')).to_be_enabled()
    # The switches of earlier versions move to the scale once, and do not come back.
    ui.locator('#revert').click()
    expect(ui.locator('#words h2 small')).to_have_text('')
    # Without the kinds of words in the example, every level looks the same and says why.
    reason = ui.locator('#levels + .reason')
    worker.evaluate('() => chrome.storage.local.remove("rule:coffee")')
    ui.locator('#noun').uncheck()
    ui.locator('nav button').first.click()
    expect(ui.locator('#preview .below')).to_have_count(0)
    expect(reason).to_have_text('명사 뜻 안 띄움')
    # A lookup names the switch only if that alone brings the meaning back. Letters are too common for this level.
    for word, why in [('coffee','명사 뜻 안 띄움'),('letters','')]:
        ui.locator('#preview').get_by_role('button',name=word,exact=True).click(modifiers=['Shift'])
        expect(ui.locator('#preview .sl-lookup small')).to_have_text(why)
        ui.keyboard.press('Escape')
    ui.locator('#revert').click()
    expect(reason).to_have_text('')
    # A word that was saved under another one gets its name back from its sentence, and the other meaning goes.
    artistic = {'word':'autistic','meaning':'자폐증적','sentence':'She is artistic.','title':'Test','addedAt':1}
    worker.evaluate('row => chrome.storage.local.set({"saved:autistic":row,"rule:autistic":"show"})',artistic)
    worker.evaluate('''() => chrome.storage.local.set({'option:auto':true,'option:extraMeanings':true,level:3})
        .then(() => chrome.runtime.onInstalled.dispatch({reason:'update'}))''')
    expect(ui.locator('#levels input[value="all"]')).to_be_checked()
    assert worker.evaluate('chrome.storage.local.get(["option:auto","option:extraMeanings","level"])') == {'level':'all'}
    names = [f'{kind}:{word}' for kind in ('saved','rule') for word in ('autistic','artistic')]
    assert worker.evaluate('keys => chrome.storage.local.get(keys)',names) == {
        'saved:artistic':{**artistic,'word':'artistic','meaning':''},'rule:artistic':'show'}
    worker.evaluate('keys => chrome.storage.local.remove(keys)',names)
    # A short form moves to its whole word: with its sentence, without one, by its rule alone, and never over a row already there.
    row = lambda word, meaning, sentence: {'word':word,'meaning':meaning,'sentence':sentence,'title':'Test','addedAt':1}
    before = {'saved:cause':row('cause','원인 · 일으키다',"He quit 'cause he was tired."),'saved:em':row('em','그들을 · 그것들을',''),'saved:them':row('them','그들을','I saw them.'),
              'saved:bout':row('bout','','The bout lasted an hour.'),'saved:round':row('round','라운드',"'Round two,' he said."),'saved:til':row('til','',''),'rule:shoulda':'hide','rule:cause':'show',
              'saved:lap top':row('lap top','노트북','My lap top.'),'saved:diningroom':row('diningroom','','In the diningroom.'),'rule:cell phone':'hide','ruleAdded:cell phone':3,
              'saved:load':row('load','아주 많은',"There's loads of stuff."),'saved:his majesty':row('his majesty','폐하','His Majesty left.'),
              'saved:your majesty':row('your majesty','폐하','Your Majesty.'),'rule:your highness':'hide',
              'saved:is':row('is','',"He is late."),'saved:was':row('was','','He was late.')}
    after = {'saved:because':{**before['saved:cause'],'word':'because','meaning':''},'saved:them':before['saved:them'],'saved:bout':before['saved:bout'],
             'saved:round':before['saved:round'],'saved:until':{**before['saved:til'],'word':'until'},"rule:should've":'hide','rule:because':'show',
             'saved:laptop':{**before['saved:lap top'],'word':'laptop'},'saved:dining room':{**before['saved:diningroom'],'word':'dining room'},
             'rule:cellphone':'hide','ruleAdded:cellphone':3,'saved:loads of':{**before['saved:load'],'word':'loads of','meaning':''},
             # Of two rows for one word, the second keeps its sentence under its old name.
             'saved:majesty':{**before['saved:his majesty'],'word':'majesty','meaning':''},'saved:your majesty':before['saved:your majesty'],'rule:highness':'hide',
             'saved:be':{**before['saved:is'],'word':'be','meaning':''},'saved:was':{**before['saved:was'],'meaning':'이다 · 있다 · 되다'}}
    # The old rows go last.
    worker.evaluate('''async rows => {
      await chrome.storage.local.set(rows);
      const moved = new Promise(done => chrome.storage.onChanged.addListener(function gone(changes) {
        if (!changes['saved:cause'] || changes['saved:cause'].newValue) return;
        chrome.storage.onChanged.removeListener(gone);
        done();
      }));
      chrome.runtime.onInstalled.dispatch({reason:'update'});
      await moved;
    }''',before)
    keys = [*before,*after]
    assert worker.evaluate('keys => chrome.storage.local.get(keys)',keys) == after
    worker.evaluate('keys => chrome.storage.local.remove(keys)',keys)
    worker.evaluate('chrome.storage.local.remove(["level","rule:coffee","ruleAdded:coffee"])')
    # The practice note says what the preview does not do. It never mentions saving settings.
    expect(ui.locator('aside h2 small')).to_have_text('연습용 · 목록에 안 담김')
    worker.evaluate('keys => chrome.storage.local.remove(keys)',['option:pair','option:feeling','option:prep','option:other'])
    ui.locator('nav button').first.click()


def check_list_meanings(ui,worker):
    def row(word):
        return ui.locator('#list .line').filter(has=ui.locator('b',has_text=re.compile(f'^{word}$')))

    search = ui.locator('#search')
    ui.locator('#rules').click()
    search.fill('on')
    expect(row('on').locator('summary')).to_contain_text('위에')
    search.fill('run')
    expect(row('run').locator('.reading-rest')).to_be_hidden()
    row('run').locator('summary').press('Enter')
    expect(row('run').locator('.reading-rest')).to_be_visible()
    expect(row('run').locator('.reading-rest')).to_contain_text('운영하다')
    search.fill('bore')
    expect(ui.locator('#list b').first).to_have_text('bore')
    expect(row('bore').locator('.reading-summary')).to_contain_text('지루하게 하다')
    expect(row('bear').locator('.reading-summary')).to_contain_text('곰')
    for query, word in [('lap t','laptop'),("darlin'",'darling'),('constr','construct'),('constructor','constructor'),
                        # As a subtitle has it, around an object, inflected, hyphenated or with its punctuation.
                        ('picked him up','pick up'),('Turned the offer down.','turn down'),('kept an eye on her','keep an eye on'),
                        ('hot-dog','hot dog'),('father in law','father-in-law'),('coffee!','coffee')]:
        search.fill(query)
        expect(row(word)).to_be_visible()
    search.fill('turn the table blue')
    expect(ui.locator('#empty')).to_have_text('사전에 없는 단어나 표현입니다.')
    # So are the words of my own list.
    worker.evaluate('() => chrome.storage.local.set({"rule:pick up":"hide"})')
    ui.locator('#choose').click()
    search.fill('picked him up')
    expect(row('pick up')).to_be_visible()
    search.fill('put him up')
    expect(ui.locator('#empty')).to_have_text('목록에 없는 단어입니다.')
    ui.locator('#stopChoosing').click()
    worker.evaluate('() => chrome.storage.local.remove("rule:pick up")')
    # Names that share a line share its slot, and a list that shows every match does not promise more.
    count = ui.locator('#list > small')
    for query in ['high','bag']:
        search.fill(query)
        expect(count).to_have_text('검색 결과 · 40개 이상')
    left = ui.evaluate('''async query => {
      const index = await (await import('./locale.mjs')).loadMeanings('ko');
      const shown = new Set([...document.querySelectorAll('#list .line b')].map(b => b.textContent));
      return [...new Set(Object.keys(index.entries).map(key => key.split('|')[0]))].filter(word => word.includes(query) && !shown.has(word));
    }''','bag')
    worker.evaluate("words => chrome.storage.local.set(Object.fromEntries(words.map(word => ['rule:'+word,'hide'])))",left)
    expect(count).to_have_text(f'검색 결과 · {40+len(left)}개')
    expect(ui.locator('#list .line')).to_have_count(40+len(left))
    # My own words are not all there is when the dictionary cannot be read.
    closed = ui.context.new_page()
    closed.add_init_script("{ const read = fetch; window.fetch = (url,...rest) => String(url).endsWith('/meanings.json') ? Promise.reject(Error('closed')) : read(url,...rest); }")
    closed.goto(ui.url)
    worker.evaluate("word => chrome.storage.local.set({['saved:'+word]:{word,meaning:'',sentence:'',title:'',addedAt:1}})",left[0])
    closed.locator('nav button').last.click()
    closed.locator('#saved').click()
    closed.locator('#search').fill(left[0])
    expect(closed.locator('#list .line')).to_have_count(1)
    expect(closed.locator('#empty')).to_have_text('사전을 열지 못했습니다.')
    expect(closed.locator('#empty')).to_be_visible()
    closed.locator('#closeList').click()
    closed.locator('nav button').first.click()
    expect(closed.locator('#levels + .reason')).to_have_text('사전을 열지 못했습니다.')
    closed.close()
    worker.evaluate("words => chrome.storage.local.remove(words.flatMap(word => ['rule:'+word,'saved:'+word]))",left)
    # A line that is cut off opens too, and only then.
    search.fill('let the cat')
    expect(row('let the cat out of the bag')).to_be_visible()
    expect(row('let the cat out of the bag').locator('summary')).to_have_count(0)
    viewport = ui.viewport_size
    ui.set_viewport_size({'width':320,'height':700})
    cut = row('let the cat out of the bag').locator('summary')
    cut.click()
    expect(row('let the cat out of the bag').locator('details')).to_have_attribute('open','')
    assert cut.evaluate('e => e.scrollWidth <= e.clientWidth')
    ui.set_viewport_size(viewport)
    ui.locator('#closeList').click()

    # The number of glosses in subtitles limits neither new saves nor rows from versions that stored only the first senses.
    legacy = {'word':'run','meaning':'운영하다 · 옛 뜻','sentence':'They run a bakery.','title':'Test','addedAt':2}
    worker.evaluate('''run => chrome.storage.local.set({'option:count':1,'saved:run':run,
      'saved:trellis':{word:'trellis',meaning:'',sentence:'Paint the trellis.',title:'Test',addedAt:1}})''',legacy)
    ui.locator('nav button').last.click()
    ui.locator('#saved').click()
    search.fill('run')
    expect(row('run').locator('.reading-summary')).to_contain_text('운영하다 · 옛 뜻')
    expect(row('run').locator('.reading-rest')).to_contain_text('달리다')
    with ui.expect_download() as download:
        ui.locator('#csv').click()
    with download.value.path().open(encoding='utf-8-sig',newline='') as stream:
        exported = {line[0]:line[1:] for line in csv.reader(stream)}['run']
    assert exported[0].startswith('운영하다 · 옛 뜻 · 달리다 · ') and exported[0].count('운영하다') == 1 and exported[1:] == ['They run a bakery.','Test']
    assert worker.evaluate('() => chrome.storage.local.get("saved:run")') == {'saved:run':legacy}
    search.fill('close')
    expect(row('close').locator('summary')).to_contain_text('닫다')
    expect(row('close').locator('summary')).to_contain_text('가까운')
    row('close').locator('.add').click()
    expect(row('close').locator('.remove')).to_be_visible()
    search.fill('trellis')
    expect(row('trellis')).to_contain_text('등록된 한국어 뜻이 없습니다.')
    ui.locator('#closeList').click()
    recent = ui.locator('#recent .row').filter(has_text='close')
    expect(recent.locator('.reading-rest')).to_be_hidden()
    recent.locator('summary').click()
    expect(recent.locator('.reading-rest')).to_contain_text('끝내다')
    saved = worker.evaluate('chrome.storage.local.get(["saved:close","saved:trellis"])')
    assert {'닫다','가까운','끝내다','친한'} <= set(saved['saved:close']['meaning'].split(' · '))
    assert saved['saved:trellis']['meaning'] == ''
    worker.evaluate('chrome.storage.local.remove(["saved:close","saved:run","saved:trellis","option:count"])')


def check_phrases(ui,player,worker):
    cases = [
        ("I'm the only one\nthat cares about Will!", '', [['relative',5,8,4],['preposition',7,8,6]]),
        ('that cares about Will.', "I'm the only one", [['relative',1,4,None],['preposition',3,4,2]]),
        ("… 'cause I want to go.", '', [['clause',2,6,None],['infinitive',5,6,4]]),
        ('I think that he left.', '', [['clause',3,5,2]]),
        ('I saw a man wearing a hat.', '', []),
    ]
    found = ui.evaluate("""async cases => {
      const {prepare} = await import('./pipeline.mjs');
      const analyze = await prepare('ko', await import('./locales/ko.mjs'));
      const result = [];
      for (const [text,previous] of cases) result.push((await analyze(text,previous)).phrases()
        .map(({kind,start,end,head}) => [kind,start,end,head]));
      return result;
    }""", cases)
    assert found == [expected for _,_,expected in cases], found
    # When a narrow player wraps the English, the second arc still clears the first row's glosses.
    assert ui.evaluate("""async () => {
      const locale = await import('./locales/ko.mjs');
      const analyze = await (await import('./pipeline.mjs')).prepare('ko',locale);
      const {draw} = await import('./overlay.mjs');
      const cue = await analyze("I'm the only one that cares about Will!");
      const root = document.body.appendChild(document.createElement('div'));
      const layer = draw(root,cue,{level:'all','option:mainSize':48,'option:topSize':24,'option:belowSize':24,
        'option:lines':true,'option:brackets':true},616,locale,undefined,360);
      const note = layer.querySelector('.below').getBoundingClientRect();
      const link = layer.querySelectorAll('.sl-link')[1].getBoundingClientRect();
      root.remove();
      return link.top > note.bottom;
    }""")
    player.evaluate('text => show(text)',cases[0][0])
    layer = player.locator('.sl-layer')
    word = layer.get_by_role('button',name='cares',exact=True)
    expect(word).to_be_visible()
    before = word.bounding_box()
    worker.evaluate('chrome.storage.local.set({"option:lines":true,"option:brackets":true})')
    expect(layer.locator('.sl-link')).to_have_count(2)
    expect(layer.locator('.sl-bracket')).to_have_count(4)
    # One link stands between its two names, level with them. The other joins the rows without touching a word or a note.
    assert layer.evaluate("""layer => {
      const box = el => el.getBoundingClientRect();
      const [across,level] = [...layer.querySelectorAll('.sl-link')];
      const [verb,phrase] = [...layer.querySelectorAll('.sl-row')[1].querySelectorAll('.above')].slice(-2).map(box);
      const at = box(level), middle = (at.top+at.bottom)/2;
      const m = across.getScreenCTM(), texts = [...layer.querySelectorAll('[aria-pressed],.sl-note')].map(box);
      for (let d = 0; d < across.getTotalLength(); d++) {
        const p = across.getPointAtLength(d).matrixTransform(m);
        if (texts.some(b => p.x > b.left+2 && p.x < b.right-2 && p.y > b.top+5 && p.y < b.bottom-5)) return false;
      }
      return at.left > verb.right && at.right < phrase.left && middle > verb.top && middle < verb.bottom;
    }""")
    # The exclamation mark follows the button, but stays inside both brackets.
    assert layer.evaluate("""layer => {
      const last = [...layer.querySelectorAll('[aria-pressed]')].at(-1);
      const range = document.createRange();
      range.selectNodeContents(last.nextSibling);
      const right = range.getBoundingClientRect().right;
      return [...layer.querySelectorAll('.sl-bracket')].filter(b => b.getBoundingClientRect().right > right).length === 2;
    }""")
    after = word.bounding_box()
    assert all(abs(before[k]-after[k]) < 1 for k in ('x','width','height')), (before,after)
    word.click(modifiers=['Shift'])
    expect(player.locator('.sl-lookup')).to_be_visible()
    player.keyboard.press('Escape')
    # A content clause has a head, but only its brackets are shown.
    player.evaluate("show('I think that he left.')")
    expect(layer.locator('.sl-bracket')).to_have_count(2)
    expect(layer.locator('.sl-link')).to_have_count(0)
    worker.evaluate('chrome.storage.local.remove(["option:lines","option:brackets"])')
    expect(layer.locator('.sl-link,.sl-bracket')).to_have_count(0)
    player.evaluate("show('She has given up coffee.')")


def check_second(player,worker):
    # A second name above the first costs the English neither its size nor its place, so that the next subtitle does not jump.
    player.bring_to_front()
    worker.evaluate('() => chrome.storage.local.set({"option:secondName":"above"})')
    layer = player.locator('.sl-layer')
    def english(text, caps):
        player.evaluate(f'show({json.dumps(text)})')
        expect(layer.locator('.sl-second.cap')).to_have_count(caps)
        word = layer.get_by_role('button',name='know',exact=True)
        expect(word).to_be_visible()
        return word.bounding_box(), word.evaluate('e => parseFloat(getComputedStyle(e).fontSize)*e.currentCSSZoom')
    (capped,size), (plain,same) = english('I know a man who called.',1), english('I know a man.',0)
    assert abs(capped['y']-plain['y']) < 1 and abs(capped['height']-plain['height']) < 1 and abs(size-same) < .1, (capped,plain,size,same)
    worker.evaluate('() => chrome.storage.local.remove("option:secondName")')
    player.evaluate("show('She has given up coffee.')")


def check_readings(ui):
    # A word the parser reads as another part of speech, or as none of the main ones, still opens its entry.
    words = ui.evaluate("""async lines => {
      const {prepare} = await import('./pipeline.mjs');
      const analyze = await prepare('ko', await import('./locales/ko.mjs'));
      const out = {};
      for (const line of lines) {
        const {words,items} = await analyze(line);
        for (const w of words) if (!w.family) out[line+'|'+w.word] = w;
        out[line] = {subjects:items.filter(i => i.kind === 'chunk' && i.label === 'subject').map(i => i.ranges.map(r => line.slice(...r))),
          conjunctions:items.filter(i => i.kind === 'chunk' && i.label === 'conjunction').map(i => line.slice(...i.ranges[0])),
          forms:items.filter(i => i.kind === 'form').map(i => i.label+' '+i.ranges.map(r => line.slice(...r)).join('…')),
          groups:words.filter(w => w.family && !w.registeredOnly).map(w => w.word),
          phrases:Object.fromEntries(words.filter(w => w.family).map(w => [w.word,w.senses[0]])),
          families:words.filter(w => w.family && !w.registeredOnly).map(w => w.family)};
      }
      return out;
    }""",['Honey, wait!','Although it rained, she left with him.','Wow!','It is a glass.','Three owls flew over my house.',"That's right.",'Opposite the bank is a bar.',
         'They object to it.','They varnish it.','I-I love you.','The b-bomb is live!','He is a black sheep.','The dog slept on a wet blanket.',
         'He ran out of the house.','We ran out of milk.','Pay attention to the road.',
         'She is painting houses.','My dad is fishing.','His hobby is fishing.',"I'm willing to go.",'She set the dining table.',
         'She cracked the safe.','Is it safe?','Major Collins called.','General Hospital is closed.','The kids are missing.','You are missing the point.',
         'It freaked him out.','I freaked out.','She ground the pepper.','My parents might ground me.','He will bore her.',"Don't baby him.",'He acts like me.',
         'They were all hopped up on caffeine.','The boy hopped up on the couch.','[rock music plays]','He threw a rock.','Goal!','I work at Apple.',
         "He quit 'cause he was tired.","He's 'round the corner.",'One more round.','The bout lasted an hour.',"Lots o' luck.","I'm doin' fine.","You got no fuckin' idea.","'Round two,' he said.",
         'I was, like, obsessed with her.',"It's like you have superpowers.",'Give it back.','Later on we can talk.','I need to leave.','There is a spider.','There they are.',
         'My laptop broke.','My lap top broke.','The diningroom is dark.','They tuck away at the bottom.','You came home.',"I know what it's like to be alone.",
         'Wait, you read Italian?','Thanks for coming.','[door closes]','[train whistle]','[screeching stops]','[man on radio]','[sighs]','[cheers]','Cheers!',
         'It hurts.','He was hurt in the crash.','Daddy, look at me!',"I'm Bear.",'Did you see Faith?','Our elected leaders failed.','I have been there.','This better be good.',
         'Table the motion.','Start painting.',"He's found it.",'Turn on the TV.','Put on your coat.','They called off the wedding.','Hand over the money.','The car turned down a narrow road.',
         'She looked up at the sky.','Turn down the music.','He turned down the offer.','I slept like a log.',"We're all in the same boat.","I'm all ears.",'They played hide and seek.',
         'He ran right away.','Go over the plan.','He was put in prison.',"I've got your back.",'Check, please.','Ring the bell.','He ran into the wall.','They ran into the house.',
         'Boys, come on.','Come on, we have to go.','The boys come on at six.','What are you looking for?','The bill went through.','This place brings back memories.','He brought back a map.',
         'She let her guard down.',"Wasn't that Kevin?",'I know that he lied.','Mr. Raikes is here.','The computer charged me twice.','He served in Iraq.','Dinner is served in the hall.',
         'Turn the lamp out.','It turned out a disaster.','They hid the map.','They hid in the barn.','Ugh, gross!','Oh, sweet.','Oh, honey.','His Majesty left.',
         'Look out!','Look out at the sea.',"They play rock 'n' roll.",'Cheer her up.','We are lost.','They lost.','Have you seen it?','They have a car.',
         'Pay attention.','He took a shower.','The police officer left.','Of course.','He made fun of her.','Keep out of my room.','He broke her heart.','Get back up!',
         'This is how it is done.','The battle was lost.','Nothing is lost.',"My son's gone, my wife's gone.",'The kids are done with lunch.','Line up!',
         'They burned down the barn.','The barn burned down.','How did your sister make out?','They made out.','The pilgrims turned back at the border.','Nobody can turn back time.','She came down to eat.','It all comes down to money.','I will come down to dinner later.',"C'mon!",'Everybody look out!',"They went up 'n' down.",
         'Thanks for calling me.','He cried, for he had lost it.','We got home at noon.','What have you got here?','It got dark.','I got a letter.',"What's it called?",'He called me.','Tom said he could cover.','They covered the hole.',
         "I'm telling you, her brother's right.",'He sat right there.','Police have sealed off the street.','That story sounds made up to me.',"I'll make it up to you.",'I got a B-minus.','Ring-a-ling-ling!','She has a five-year-old son.',
         'I did it for you.','You know what I mean?','Do you know what that was?','You know what? Never mind.','Give that back.',
         'Give me that back.','She gave the coat back.','Give me back my hat.','They sent him back.','He hurt his back.','Sit down.','Keep the dog away.',
         'He lied, which hurt.','The boat which he built sank.','Which is yours?','Ask her which is hers.',
         'The twins were born in May.',"She's used to the noise.",'The rope was used to tie him.','The rope he used to climb the wall broke.','He used to climb.','Did you get my e-mail?',
         'He left without paying the bill.','She cried instead of calling him.','He was hit with his eyes shining.','Get back here!','Get over here!','Did you get your bag back?','Get him back on his feet.','I have a way in.',
         '- Have you met him?\n- I have not.','- Do you have a pen?\n- I have not.',"I'm gonna go.","It's gonna rain.",'I gotta... I gotta go.','He oughta know.',
         'We got rid\nof it.',"She's sorta shy.",'Ohhh, my God!','Get outta my car.','In the 1st place, I lied.','Lemme hold the rope.','Whatcha building?'])
    # What the words of an expression say decides its setting, not its grammar or the preposition after it.
    for kind, lines in {'pair':['Pay attention.','Pay attention to the road.','He took a shower.','The police officer left.'],
                        'idiom':['Of course.','He made fun of her.','He broke her heart.'],'phrasal':['Keep out of my room.','Get back up!']}.items():
        for line in lines:
            assert words[line]['families'] == [kind], line
    # A noun is no reading of a verb that lacks one.
    assert not words['They varnish it.|varnish']['senses'] and words['They object to it.|object']['senses'][0] == '반대하다'
    # The name of a verb group and the word say one part of speech. What a hobby is stays a noun, and willing an adjective.
    for line, word, pos in [('She is painting houses.','paint','verb'),('My dad is fishing.','fish','verb'),('His hobby is fishing.','fishing','noun'),
                            ("I'm willing to go.",'willing','adj')]:
        assert words[line+'|'+word]['pos'] == pos, line
    assert words['She set the dining table.']['groups'] == ['dining table']
    # The shape of the sentence tells the noun, the rank, the missing person and the past of another verb.
    for key, sense in {'She cracked the safe.|safe':'금고','Is it safe?|safe':'안전한','Major Collins called.|major':'소령','General Hospital is closed.|general':'일반적인',
                       'The kids are missing.|missing':'실종된','You are missing the point.|miss':'놓치다','She ground the pepper.|grind':'갈다',
                       '[rock music plays]|rock':'록','He threw a rock.|rock':'바위','Goal!|goal':'골','I work at Apple.|apple':'애플',
                       'My parents might ground me.|ground':'외출 금지하다','He will bore her.|bore':'지루하게 하다',"Don't baby him.|baby":'아기 취급하다'}.items():
        assert words[key]['senses'][0] == sense, key
    assert words['He acts like me.|like']['pos'] == 'prep'
    # Hurt is felt, done to somebody or a state. A name has no meaning of its own on screen, and family who is called has.
    for key, sense in {'It hurts.|hurt':'아프다','He was hurt in the crash.|hurt':'다친','Daddy, look at me!|daddy':'아빠','Our elected leaders failed.|elected':'선출된',
                       'I have been there.|been':'있었다','This better be good.|better':'하는 게 좋다','Table the motion.|table':'미루다','Start painting.|paint':'칠하다',"He's found it.|find":'찾다'}.items():
        assert words[key]['senses'][0] == sense, (key,words[key]['senses'])
    assert words["I'm Bear.|bear"]['lookupOnly'] and words['Did you see Faith?|faith']['lookupOnly'] and not words['Daddy, look at me!|daddy'].get('lookupOnly')
    # What follows decides whether a particle belongs to the verb, not how the parser reads it.
    for line, group in {'Turn on the TV.':'turn on','Put on your coat.':'put on','They called off the wedding.':'call off','Hand over the money.':'hand over','Turn down the music.':'turn down',
                        'I slept like a log.':'sleep like a log',"We're all in the same boat.":'in the same boat',"I'm all ears.":'be all ears','They played hide and seek.':'hide and seek',
                        'He ran right away.':'right away',"I've got your back.":"have someone's back",'Check, please.':'check please','Ring the bell.':'ring the bell',
                        'He ran into the wall.':'run into'}.items():
        assert words[line]['groups'] == [group], (line,words[line]['groups'])
    # Come on urges whoever is called, and the lights only come on. What is asked for stays with its verb.
    for line, sense in {'Boys, come on.':'어서','Come on, we have to go.':'어서','The boys come on at six.':'시작되다'}.items():
        assert words[line]['phrases']['come on'] == sense, line
    # It is said, and so stands under the words as Hang on. does.
    assert words['Boys, come on.']['groups'] == ['come on'] and words['The boys come on at six.']['groups'] == []
    assert words['Look out!']['phrases']['look out'] == '조심해' and words['Look out!']['groups'] == ['look out'] and words['Look out at the sea.']['phrases']['look out'] == '내다보다'
    assert words["They play rock 'n' roll."]['groups'] == ['rock and roll'] and words['Cheer her up.']['phrases']['cheer up'] == '기운을 북돋다'
    assert words["They went up 'n' down."]['groups'] == ['up and down'] and words['Line up!']['groups'] == ['line up']
    # Everybody can be called too. An object burns, and how somebody made out asks no kiss.
    for line, word, sense in [('Everybody look out!','look out','조심해'),('They burned down the barn.','burn down','불태우다'),('The barn burned down.','burn down','불타다'),
                              ('How did your sister make out?','make out','해 나가다'),('They made out.','make out','진하게 키스하다')]:
        assert words[line]['phrases'][word] == sense, line
    assert words["C'mon!|c'mon"]['pos'] == 'other' and not words["C'mon!|c'mon"].get('uncertain')
    # The meaning reads a word behind be as the name above it does, and a have that helps owns nothing.
    for key, sense in {'We are lost.|lost':'길을 잃은','They lost.|lose':'잃다','Have you seen it?|have':'했다','They have a car.|have':'가지고 있다','The battle was lost.|lost':'진',
                       'Nothing is lost.|lost':'잃어버린','This is how it is done.|do':'하다','The kids are done with lunch.|done':'끝난'}.items():
        assert words[key]['senses'][0] == sense, (key,words[key]['senses'])
    # A preposition stands before what somebody does, a conjunction before a clause. Where one gets, what one becomes, what
    # a thing is called and who covers without an object are other senses than those with one.
    for key, sense in {'Thanks for calling me.|for':'때문에','I did it for you.|for':'위해','He cried, for he had lost it.|for':'때문에','We got home at noon.|get':'도착하다','What have you got here?|get':'가지고 있다','It got dark.|get':'되다','I got a letter.|get':'받다',
                       "What's it called?|call":'부르다','He called me.|call':'전화하다','Tom said he could cover.|cover':'대신하다','They covered the hole.|cover':'덮다',
                       "I'm telling you, her brother's right.|right":'맞는','He sat right there.|right':'바로'}.items():
        assert words[key]['senses'][0] == sense, (key,words[key]['senses'])
    assert words['Thanks for calling me.']['conjunctions'] == [] and words['He cried, for he had lost it.']['conjunctions'] == ['for']
    # You know what calls for attention by itself, not in front of its own clause.
    assert words['You know what I mean?']['groups'] == [] and words['Do you know what that was?']['groups'] == []
    assert 'you know what' in words['You know what? Never mind.']['groups'] and words['Give that back.|back']['senses'][0] == '뒤로'
    # A verb and a particle that can mean one thing are marked wherever the object stands. Sit down still moves.
    for line, groups in {'Give me that back.':['give back'],'She gave the coat back.':['give back'],'Give me back my hat.':['give back'],'They sent him back.':['send back'],'He hurt his back.':[],'Sit down.':[]}.items():
        assert words[line]['groups'] == groups, (line,words[line]['groups'])
    assert words['Keep the dog away.']['phrases']['keep away'] == '멀리 두다'
    # Which asks, or takes up what was said. The one that belongs to a noun has no word of its own.
    for key, sense, quiet in [('He lied, which hurt.|which','그것',False),('The boat which he built sank.|which','그것',True),('Which is yours?|which','어느 것',False),('Ask her which is hers.|which','어느 것',False)]:
        assert words[key]['senses'][0] == sense and bool(words[key].get('lookupOnly')) == quiet, (key,words[key])
    # Nobody bears the born, and what one is used to is used for nothing. Whether the rope was a tool or a habit is not told.
    for key, sense in {'The twins were born in May.|born':'태어난',"She's used to the noise.|used":'익숙한','The rope was used to tie him.|use':'쓰다','He used to climb.|use':'하곤 했다','Did you get my e-mail?|email':'이메일'}.items():
        assert words[key]['senses'][0] == sense and not words[key].get('uncertain'), (key,words[key]['senses'])
    assert words['The rope he used to climb the wall broke.|use']['uncertain']
    # A preposition stays with what somebody does, and the name is that of a gerund. What shining eyes do is none.
    for line, form in {'He left without paying the bill.':'gerund-phrase without paying','She cried instead of calling him.':'gerund-phrase instead of calling','He was hit with his eyes shining.':'participle shining',
                       '- Have you met him?\n- I have not.':'present-perfect have not','- Do you have a pen?\n- I have not.':'simple-present have not'}.items():
        assert words[line]['forms'][-1] == form, (line,words[line]['forms'])
    # Get back here and get over here mean what their words do. Whoever gets somebody back on his feet gets nobody back.
    assert words['Get over here!']['groups'] == words['Get back here!']['groups'] == []
    assert words['Did you get your bag back?']['groups'] == ['get back'] and words['Did you get your bag back?']['phrases']['get back'] == '되찾다'
    assert words['Get him back on his feet.']['groups'] == words['I have a way in.']['groups'] == []
    # What only sounds made up is made up to nobody.
    assert words['Police have sealed off the street.']['groups'] == ['seal off'] and words['That story sounds made up to me.']['groups'] == ['make up']
    assert 'make it up to' in words["I'll make it up to you."]['groups']
    # A grade and a jingle are one word each, and a compound still means what its pieces do.
    assert not words['I got a B-minus.|b-minus']['senses'] and not words['Ring-a-ling-ling!|ring-a-ling-ling']['senses']
    assert words['She has a five-year-old son.|year']['senses'][0] == '해'
    assert "My son's gone, my wife's gone.|gone" in words and "My son's gone, my wife's gone.|go" not in words
    assert words['This place brings back memories.']['phrases']['bring back'] == '떠올리게 하다'
    assert words['What are you looking for?']['groups'] == ['look for'] and words['This place brings back memories.']['groups'] == ['bring back']
    assert words['The bill went through.']['groups'] == words['He brought back a map.']['groups'] == []
    assert words['The car turned down a narrow road.']['groups'] == words['She looked up at the sky.']['groups'] == words['Go over the plan.']['groups'] == words['He was put in prison.']['groups'] == []
    assert words['They ran into the house.']['groups'] == [] and 'Mr. Raikes is here.|raikes' in words and "let one's guard down" in words['She let her guard down.']['groups']
    for key, sense in {"Wasn't that Kevin?|that":'그것','I know that he lied.|that':'라고','The computer charged me twice.|charge':'청구하다','He served in Iraq.|serve':'복무하다','Dinner is served in the hall.|serve':'제공하다',
                       'They hid the map.|hide':'숨기다','They hid in the barn.|hide':'숨다','Ugh, gross!|gross':'역겨운','Oh, sweet.|sweet':'다정한','Oh, honey.|honey':'자기야'}.items():
        assert words[key]['senses'][0] == sense and not words[key].get('uncertain'), (key,words[key]['senses'])
    assert words['Turn the lamp out.']['phrases']['turn out'] == '끄다' and words['It turned out a disaster.']['phrases']['turn out'] == '판명되다'
    assert words['His Majesty left.']['phrases'] == {'majesty':'폐하'}
    assert 'turn down' not in words['The car turned down a narrow road.']['phrases']
    # Turning back with nothing to turn is going back, and somebody who comes down to eat or to dinner goes there.
    assert words['The pilgrims turned back at the border.']['phrases']['turn back'] == '돌아가다' and words['Nobody can turn back time.']['phrases']['turn back'] == '되돌리다'
    assert words['She came down to eat.']['groups'] == words['I will come down to dinner later.']['groups'] == [] and words['It all comes down to money.']['groups'] == ['come down to']
    assert words['Turn down the music.']['phrases']['turn down'] == '줄이다' and words['He turned down the offer.']['phrases']['turn down'] == '거절하다'
    assert words['Go over the plan.|go']['also']['word'] == 'go over'
    # A short form is its whole word. Without an entry for its part of speech, a word shows the closest one it has.
    for key, sense in {"He quit 'cause he was tired.|because":'왜냐하면',"He's 'round the corner.|around":'주위에','One more round.|round':'차례',"'Round two,' he said.|round":'차례','The bout lasted an hour.|bout':'한바탕',
                       "Lots o' luck.|of":'의',"I'm doin' fine.|do":'하다',"You got no fuckin' idea.|fucking":'빌어먹을','I was, like, obsessed with her.|like':'음',
                       "It's like you have superpowers.|like":'처럼','Give it back.|back':'뒤로','Later on we can talk.|on':'계속','I need to leave.|to':'하는 것','There is a spider.|there':'있다',
                       'There they are.|there':'거기에','My laptop broke.|laptop':'노트북','They tuck away at the bottom.|tuck':'밀어 넣다','You came home.|come':'오다',
                       "I know what it's like to be alone.|like":'처럼','The diningroom is dark.|dining room':'식당','Wait, you read Italian?|wait':'기다리다','Thanks for coming.|thanks':'고마워','[door closes]|close':'닫다','[train whistle]|train':'열차','[screeching stops]|stop':'멈추다','[man on radio]|on':'위에','[cheers]|cheer':'환호','Cheers!|cheer':'건배'}.items():
        assert words[key]['senses'][0] == sense, (key,words[key]['senses'])
    assert words['My lap top broke.']['groups'] == ['laptop']
    for line, sense in {'It freaked him out.':'기겁하게 하다','I freaked out.':'기겁하다'}.items():
        assert words[line]['phrases']['freak out'] == sense, line
    assert words['They were all hopped up on caffeine.']['groups'] == ['hopped up'] and words['The boy hopped up on the couch.']['groups'] == []
    assert words['I-I love you.']['subjects'] == [['I']] and words['The b-bomb is live!']['subjects'] == [['The b-bomb']]
    for line, groups in {'He is a black sheep.':['black sheep'],'The dog slept on a wet blanket.':[],'He ran out of the house.':[],
                         'We ran out of milk.':['run out of'],'Pay attention to the road.':['pay attention to']}.items():
        assert words[line]['groups'] == groups, (line,words[line]['groups'])
    for key in ['Honey, wait!|honey','Although it rained, she left with him.|although','Although it rained, she left with him.|she',
                'Although it rained, she left with him.|with','Wow!|wow','It is a glass.|be','Three owls flew over my house.|three',
                'Three owls flew over my house.|my']:
        assert words[key]['senses'], key
    assert words['It is a glass.|be']['uncertain']
    # Whether the parser calls it an auxiliary or a verb, the meaning of gonna waits for a click.
    for key in ["I'm gonna go.|gonna","It's gonna rain.|gonna",'I gotta... I gotta go.|gotta','He oughta know.|oughta']:
        assert words[key]['senses'] and words[key]['uncertain'], key
    # An expression is marked across two rows and in any spelling. Several words written as one are one word to look up.
    for line, group in {'We got rid\nof it.':'get rid of',"She's sorta shy.":'sort of','Ohhh, my God!':'oh my god','Get outta my car.':'get out of','In the 1st place, I lied.':'in the first place'}.items():
        assert group in words[line]['groups'], (line,words[line]['groups'])
    assert words['Lemme hold the rope.|lemme']['uncertain'] and words['Get outta my car.|outta']['ranges'] == [[4,9]] and words['Whatcha building?|whatcha']['ranges'] == [[0,7]]
    assert not {'Lemme hold the rope.|me','Whatcha building?|you','Get outta my car.|of'} & words.keys()
    # Readings of several parts of speech carry no single label.
    assert words['[sighs]|sigh']['mixed'] and words['Honey, wait!|honey']['pos'] == 'noun'
    # Every other noun has an article, and every other verb a to: their meanings wait for a click.
    assert words['It is a glass.|a']['senses'][0] == '하나의' and words['It is a glass.|a']['uncertain'] and words['I need to leave.|to']['uncertain']
    assert "That's right.|'s" not in words


def check_grammar(ui):
    cases = [
        # Whatever a word is written like, it is read as it is spelled and named where it stands.
        ("They're takin' the horses.", '', [('role', 'subject', 'They', None), ('form', 'present-progressive', "'re takin'", '하는 중'), ('role', 'object', 'the horses', None)]),
        ('Hide ’em ’til dawn.', '', [('form', 'imperative', 'Hide', None), ('role', 'object', '’em', None)]),
        ('Lemme hold the rope.', '', [('form', 'imperative', 'Lemme', None), ('form', 'bare-infinitive', 'hold', None), ('role', 'object', 'the rope', None)]),
        ('Whatcha building?', '', [('form', 'present-progressive', 'Whatcha…building', '하는 중')]),
        ("'Tis a trick.", '', [('form', 'simple-present', "'Tis", None), ('role', 'complement', 'a trick', None)]),
        ('Somebody shoulda warned us.', '', [('role', 'subject', 'Somebody', None), ('form', 'modal-perfect', 'shoulda warned', None), ('role', 'object', 'us', None)]),
        ('THE WOLVES HOWL AT NIGHT.', '', [('role', 'subject', 'THE WOLVES', None), ('form', 'simple-present', 'HOWL', None)]),
        ('Just close the curtains.', '', [('form', 'imperative', 'Just close', None), ('role', 'object', 'the curtains', None)]),
        ('I just close the curtains.', '', [('role', 'subject', 'I', None), ('form', 'simple-present', 'just close', None), ('role', 'object', 'the curtains', None)]),
        ("Wasn't this your ticket?", '', [('form', 'simple-past', "Wasn't", None), ('role', 'subject', 'this', None), ('role', 'complement', 'your ticket', None)]),
        ("You bought it, didn't you?", '', [('role', 'subject', 'You', None), ('form', 'simple-past', 'bought', None), ('role', 'object', 'it', None), ('form', 'simple-past', "didn't", None), ('role', 'subject', 'you', None)]),
        ('Drop it, you coward!', '', [('form', 'imperative', 'Drop', None), ('role', 'object', 'it', None)]),
        ('Your Honor, I object.', '', [('role', 'subject', 'I', None), ('form', 'simple-present', 'object', None)]),
        ("The window hasn't been cleaned.", '', [('role', 'subject', 'The window', None), ('form', 'passive-present-perfect', "hasn't been cleaned", None)]),
        ('Will you lend me a pen?', 'I need your answer before', [('form', 'simple-future', 'Will…lend', None), ('role', 'subject', 'you', None), ('role', 'indirect-object', 'me', None), ('role', 'object', 'a pen', None)]),
        ('Come on, are you serious?', '', [('form', 'imperative', 'Come on', None), ('form', 'simple-present', 'are', None), ('role', 'subject', 'you', None), ('role', 'complement', 'serious', None)]),
        ('Sit down, okay?', '', [('form', 'imperative', 'Sit down', None)]),
        ('Need a hand, sir?', '', [('form', 'simple-present', 'Need', None), ('role', 'object', 'a hand', None)]),
        ('You know what? He lied.', '', [('role', 'subject', 'He', None), ('form', 'simple-past', 'lied', None)]),
        ('You know what he said.', '', [('role', 'subject', 'You', None), ('form', 'simple-present', 'know', None), ('role', 'object', 'what', None), ('role', 'subject', 'he', None), ('form', 'simple-past', 'said', None)]),
        ('Look, kid, go home.', '', [('form', 'imperative', 'go', None)]),
        ('That sounds made up to me.', '', [('role', 'subject', 'That', None), ('form', 'simple-present', 'sounds', None), ('role', 'complement', 'made up', None)]),
        ("I'm telling you, her brother's right.", '', [('role', 'subject', 'I', None), ('form', 'present-progressive', "'m telling", '하는 중'), ('role', 'indirect-object', 'you', None), ('role', 'subject', 'her brother', None), ('form', 'simple-present', "'s", None), ('role', 'complement', 'right', None)]),
        ('Give that back, all right?', '', [('form', 'imperative', 'Give', None), ('role', 'object', 'that', None)]),
        ("we're getting reports of fires\nand train delays all across the county.", 'Turning now to local news,', [('role', 'subject', 'we', None), ('form', 'present-progressive', "'re getting", '하는 중'), ('role', 'object', 'reports of fires\nand train delays', None)]),
        ("we're getting reports of floods\nand power losses all across the valley.", 'Turning now to state news,', [('role', 'subject', 'we', None), ('form', 'present-progressive', "'re getting", '하는 중'), ('role', 'object', 'reports of floods\nand power losses', None)]),
        ("He's about fifty.", '', [('role', 'subject', 'He', None), ('form', 'simple-present', "'s", None), ('role', 'complement', 'about fifty', None)]),
        ('Who do you think would sing?', '', [('role', 'subject', 'Who', None), ('form', 'simple-present', 'do…think', None), ('role', 'subject', 'you', None), ('form', 'modal-infinitive', 'would sing', None)]),
        ('Who does he think he is?', '', [('role', 'complement', 'Who', None), ('form', 'simple-present', 'does…think', None), ('role', 'subject', 'he', None), ('role', 'subject', 'he', None), ('form', 'simple-present', 'is', None)]),
        ("He's worried Dad's gonna be sad.", '', [('role', 'subject', 'He', None), ('form', 'simple-present', "'s", None), ('role', 'complement', 'worried', None), ('role', 'subject', 'Dad', None), ('form', 'simple-future', "'s gonna be", None), ('role', 'complement', 'sad', None)]),
        ("I'm glad Mom's here.", '', [('role', 'subject', 'I', None), ('form', 'simple-present', "'m", None), ('role', 'complement', 'glad', None), ('role', 'subject', 'Mom', None), ('form', 'simple-present', "'s", None), ('role', 'complement', 'here', None)]),
        # What the parser reads by itself: a verb, a participle or a name that also has a noun, a name or a verb of the same form.
        ('Back the car up.', '', [('form', 'imperative', 'Back', None), ('role', 'object', 'the car', None)]),
        ('Dance with me.', '', [('form', 'imperative', 'Dance', None)]),
        ('War with them.', '', []),
        ("He's on leave.", '', [('role', 'subject', 'He', None), ('form', 'simple-present', "'s", None)]),
        ("Who's that?", '', [('role', 'complement', 'Who', None), ('form', 'simple-present', "'s", None), ('role', 'subject', 'that', None)]),
        ("It's that.", '', [('role', 'subject', 'It', None), ('form', 'simple-present', "'s", None), ('role', 'complement', 'that', None)]),
        ('She came to incubate the eggs.', '', [('role', 'subject', 'She', None), ('form', 'simple-past', 'came', None), ('form', 'to-infinitive', 'to incubate', None), ('role', 'object', 'the eggs', None)]),
        ('They went to war.', '', [('role', 'subject', 'They', None), ('form', 'simple-past', 'went', None)]),
        ('There was a blade sewn up in it.', '', [('form', 'simple-past', 'was', None), ('role', 'subject', 'a blade', None), ('form', 'participle', 'sewn up', None)]),
        ('He got elected captain.', '', [('role', 'subject', 'He', None), ('form', 'simple-past', 'got elected', None), ('role', 'complement', 'captain', None)]),
        ('Hugo finds it odd that they lied.', '', [('role', 'subject', 'Hugo', None), ('form', 'simple-present', 'finds', None), ('role', 'object', 'it', None), ('role', 'complement', 'odd', None), ('role', 'subject', 'they', None), ('form', 'simple-past', 'lied', None)]),
        ('We heard her sneezing.', '', [('role', 'subject', 'We', None), ('form', 'simple-past', 'heard', None), ('role', 'object', 'her', None), ('form', 'participle', 'sneezing', None)]),
        ('Whoever hit my truck drove off.', '', [('role', 'subject', 'Whoever', None), ('form', 'simple-past', 'hit', None), ('role', 'object', 'my truck', None), ('form', 'simple-past', 'drove off', None)]),
        ('Two girls have.', "Who's finished the test?", [('role', 'subject', 'Two girls', None), ('form', 'present-perfect', 'have', '지금과 이어진 일')]),
        ("You've met Ruth, haven't you?", '', [('role', 'subject', 'You', None), ('form', 'present-perfect', "'ve met", '지금과 이어진 일'), ('role', 'object', 'Ruth', None), ('form', 'present-perfect', "haven't", '지금과 이어진 일'), ('role', 'subject', 'you', None)]),
        ('Everyone has.', 'Has anybody in this house seen the cat?', [('role', 'subject', 'Everyone', None), ('form', 'present-perfect', 'has', '지금과 이어진 일')]),
        ("Where the hell'd my boots go?", '', [('form', 'simple-past', "'d…go", None), ('role', 'subject', 'my boots', None)]),
        ("Don't you dare run to him, Nora!", '', [('form', 'imperative', "Don't…dare run", None), ('role', 'subject', 'you', None)]),
        ('Thought you had left.', '', [('form', 'simple-past', 'Thought', None), ('role', 'subject', 'you', None), ('form', 'past-perfect', 'had left', '그보다 더 전에')]),
        ('There are six days left.', '', [('form', 'simple-present', 'are', None), ('role', 'subject', 'six days', None), ('form', 'participle', 'left', None)]),
        ("The catch is, Lionel, you pay.", '', [('role', 'subject', 'The catch', None), ('form', 'simple-present', 'is', None), ('role', 'subject', 'you', None), ('form', 'simple-present', 'pay', None)]),
        ('We should call Grandpa.', '', [('role', 'subject', 'We', None), ('form', 'modal-infinitive', 'should call', None), ('role', 'object', 'Grandpa', None)]),
        ('My only regret is leaving her.', '', [('role', 'subject', 'My only regret', None), ('form', 'simple-present', 'is', None), ('form', 'gerund-phrase', 'leaving', None), ('role', 'object', 'her', None)]),
        ('and I overslept again.', '', [('role', 'subject', 'I', None), ('form', 'simple-past', 'overslept', None)]),
        ('Which ones are?', '', [('role', 'subject', 'Which ones', None), ('form', 'simple-present', 'are', None)]),
        ('What did Will tell you?', '', [('role', 'object', 'What', None), ('form', 'simple-past', 'did…tell', None), ('role', 'subject', 'Will', None), ('role', 'indirect-object', 'you', None)]),
        ('Will Prescott? I know him.', '', [('role', 'subject', 'I', None), ('form', 'simple-present', 'know', None), ('role', 'object', 'him', None)]),
        ('She was to inherit the farm.', '', [('role', 'subject', 'She', None), ('form', 'simple-past', 'was', None), ('form', 'to-infinitive', 'to inherit', None), ('role', 'object', 'the farm', None)]),
        ('I am to be his heir.', '', [('role', 'subject', 'I', None), ('form', 'simple-present', 'am', None), ('form', 'to-infinitive', 'to be', None), ('role', 'complement', 'his heir', None)]),
        ('They saved the best of the wine.', '', [('role', 'subject', 'They', None), ('form', 'simple-past', 'saved', None), ('role', 'object', 'the best of the wine', None)]),
        ('Goddamn it, we had a deal!', '', [('role', 'subject', 'we', None), ('form', 'simple-past', 'had', None), ('role', 'object', 'a deal', None)]),
        ("I'd tell you if I knew.", '', [('role', 'subject', 'I', None), ('form', 'modal-infinitive', "'d tell", None), ('role', 'object', 'you', None), ('role', 'subject', 'I', None), ('form', 'simple-past', 'knew', None)]),
        ('Tell me why.', '', [('form', 'imperative', 'Tell', None), ('role', 'indirect-object', 'me', None)]),
        ('She told us when.', '', [('role', 'subject', 'She', None), ('form', 'simple-past', 'told', None), ('role', 'indirect-object', 'us', None)]),
        ('Tell me about it.', '', [('form', 'imperative', 'Tell', None), ('role', 'object', 'me', None)]),
        ('Call me later.', '', [('form', 'imperative', 'Call', None), ('role', 'object', 'me', None)]),
        ("That's so messed up.", '', [('role', 'subject', 'That', None), ('form', 'simple-present', "'s", None), ('role', 'complement', 'so messed up', None)]),
        ('He was beaten up by them.', '', [('role', 'subject', 'He', None), ('form', 'passive-past', 'was beaten up', '되거나 당함')]),
        ('He was really arrested.', '', [('role', 'subject', 'He', None), ('form', 'passive-past', 'was really arrested', '되거나 당함')]),
        ('It was all sold.', '', [('role', 'subject', 'It', None), ('form', 'passive-past', 'was all sold', '되거나 당함')]),
        ('Tell me if it hurts.', '', [('form', 'imperative', 'Tell', None), ('role', 'indirect-object', 'me', None), ('role', 'subject', 'it', None), ('form', 'simple-present', 'hurts', None)]),
        ('The, uh, harbor is closed.', '', [('role', 'subject', 'The, uh, harbor', None), ('form', 'simple-present', 'is', None), ('role', 'complement', 'closed', None)]),
        ('He took a, um, shortcut.', '', [('role', 'subject', 'He', None), ('form', 'simple-past', 'took', None), ('role', 'object', 'a, um, shortcut', None)]),
        ("She's, like, following me.", '', [('role', 'subject', 'She', None), ('form', 'present-progressive', "'s…following", '하는 중'), ('role', 'object', 'me', None)]),
        ('Leave the lamp where it is.', '', [('form', 'imperative', 'Leave', None), ('role', 'object', 'the lamp', None), ('role', 'complement', 'where', None), ('role', 'subject', 'it', None), ('form', 'simple-present', 'is', None)]),
        ('When the bear got closer, we ran.', '', [('role', 'subject', 'the bear', None), ('form', 'simple-past', 'got', None), ('role', 'complement', 'closer', None), ('role', 'subject', 'we', None), ('form', 'simple-past', 'ran', None)]),
        ('But instead of running, she stayed.', '', [('form', 'gerund-phrase', 'instead of running', None), ('role', 'subject', 'she', None), ('form', 'simple-past', 'stayed', None)]),
        ('We bought a do-it-yourself kit.', '', [('role', 'subject', 'We', None), ('form', 'simple-past', 'bought', None), ('role', 'object', 'a do-it-yourself kit', None)]),
        ("I'm gonna get cleaned up, call my lawyer.", '', [('role', 'subject', 'I', None), ('form', 'simple-future', "'m gonna get cleaned up", None), ('form', 'simple-future', 'call', None), ('role', 'object', 'my lawyer', None)]),
        ('She left shortly after the music stopped.', '', [('role', 'subject', 'She', None), ('form', 'simple-past', 'left', None), ('role', 'subject', 'the music', None), ('form', 'simple-past', 'stopped', None)]),
        ('Not to mention the paperwork.', '', [('form', 'to-infinitive', 'Not to mention', None), ('role', 'object', 'the paperwork', None)]),
        ('That lock is next to useless.', '', [('role', 'subject', 'That lock', None), ('form', 'simple-present', 'is', None), ('role', 'complement', 'next to useless', None)]),
        ('Tell me what it is you do.', '', [('form', 'imperative', 'Tell', None), ('role', 'indirect-object', 'me', None), ('role', 'complement', 'what', None), ('role', 'subject', 'it', None), ('form', 'simple-present', 'is', None), ('role', 'subject', 'you', None), ('form', 'simple-present', 'do', None)]),
        ('What was it made you stay?', '', [('role', 'complement', 'What', None), ('form', 'simple-past', 'was', None), ('role', 'subject', 'it', None), ('form', 'simple-past', 'made', None), ('role', 'object', 'you', None), ('form', 'bare-infinitive', 'stay', None)]),
        ('He got fried chicken.', '', [('role', 'subject', 'He', None), ('form', 'simple-past', 'got', None), ('role', 'object', 'fried chicken', None)]),
        ('You coward, he left!', '', [('role', 'subject', 'he', None), ('form', 'simple-past', 'left', None)]),
        ('You cook, he left.', '', [('role', 'subject', 'You', None), ('form', 'simple-present', 'cook', None), ('role', 'subject', 'he', None), ('form', 'simple-past', 'left', None)]),
        ("I'll page Rosa.", '', [('role', 'subject', 'I', None), ('form', 'simple-future', "'ll page", None), ('role', 'object', 'Rosa', None)]),
        ('They might have cast nets.', '', [('role', 'subject', 'They', None), ('form', 'modal-perfect', 'might have cast', None), ('role', 'object', 'nets', None)]),
        ('Did the vase crack?', '', [('form', 'simple-past', 'Did…crack', None), ('role', 'subject', 'the vase', None)]),
        ('Head straight back.', '', [('form', 'imperative', 'Head straight back', None)]),
        ('She does nothing but complain.', '', [('role', 'subject', 'She', None), ('form', 'simple-present', 'does', None), ('role', 'object', 'nothing', None), ('form', 'bare-infinitive', 'complain', None)]),
        ('He sleeps with the window open.', '', [('role', 'subject', 'He', None), ('form', 'simple-present', 'sleeps', None), ('role', 'complement', 'open', None)]),
        ("When everyone's at lunch, take the key.", '', [('role', 'subject', 'everyone', None), ('form', 'simple-present', "'s", None), ('form', 'imperative', 'take', None), ('role', 'object', 'the key', None)]),
        ('Somebody, I guess, left the gate open.', '', [('role', 'subject', 'Somebody', None), ('role', 'subject', 'I', None), ('form', 'simple-present', 'guess', None), ('form', 'simple-past', 'left', None), ('role', 'object', 'the gate', None), ('role', 'complement', 'open', None)]),
        ('What made you change your mind?', '', [('role', 'subject', 'What', None), ('form', 'simple-past', 'made', None), ('role', 'object', 'you', None), ('form', 'bare-infinitive', 'change', None), ('role', 'object', 'your mind', None)]),
        ("So the will didn't include me?", '', [('role', 'subject', 'the will', None), ('form', 'simple-past', "didn't include", None), ('role', 'object', 'me', None)]),
        ("Hasn't anyone seen my glasses?", '', [('form', 'present-perfect', "Hasn't…seen", '지금과 이어진 일'), ('role', 'subject', 'anyone', None), ('role', 'object', 'my glasses', None)]),
        ('Is that blackmail?', '', [('form', 'simple-present', 'Is', None), ('role', 'subject', 'that', None), ('role', 'complement', 'blackmail', None)]),
        ('We thought the bishop insane.', '', [('role', 'subject', 'We', None), ('form', 'simple-past', 'thought', None), ('role', 'object', 'the bishop', None), ('role', 'complement', 'insane', None)]),
        ("It's still sabotage, sir.", '', [('role', 'subject', 'It', None), ('form', 'simple-present', "'s", None), ('role', 'complement', 'sabotage', None)]),
        ('Did the girl with the broken arm dance?', '', [('form', 'simple-past', 'Did…dance', None), ('role', 'subject', 'the girl', None)]),
        ('Uncle Pete snores.', '', [('role', 'subject', 'Uncle Pete', None), ('form', 'simple-present', 'snores', None)]),
        ("Do you think it won't?", '', [('form', 'simple-present', 'Do…think', None), ('role', 'subject', 'you', None), ('role', 'subject', 'it', None), ('form', 'simple-future', "won't", None)]),
        ('What a long day it was!', '', [('role', 'complement', 'What a long day', None), ('role', 'subject', 'it', None), ('form', 'simple-past', 'was', None)]),
        ('Marcus come here!', '', [('form', 'imperative', 'come', None)]),
        ("Don't lie to me buddy.", '', [('form', 'imperative', "Don't lie", None)]),
        ('They made him captain.', '', [('role', 'subject', 'They', None), ('form', 'simple-past', 'made', None), ('role', 'object', 'him', None), ('role', 'complement', 'captain', None)]),
        ('Get away from her you creep!', '', [('form', 'imperative', 'Get away', None)]),
        ('Climb right up!', 'Okay, listen,', [('form', 'imperative', 'Climb right up', None)]),
        ('Are you glad you came out?', 'I like it', [('form', 'simple-present', 'Are', None), ('role', 'subject', 'you', None), ('role', 'complement', 'glad', None), ('role', 'subject', 'you', None), ('form', 'simple-past', 'came out', None)]),
    ]
    actual = ui.evaluate("""async cases => {
      const {prepare} = await import('./pipeline.mjs');
      const analyze = await prepare('ko', await import('./locales/ko.mjs'));
      const result = [];
      for (const [line, previous] of cases) {
        const {items} = await analyze(line, previous);
        result.push(items.filter(i => i.kind === 'form' || i.kind === 'role')
          .sort((a,b) => a.ranges[0][0] - b.ranges[0][0])
          .map(i => [i.kind,i.label,i.ranges.map(r => line.slice(...r)).join('…'),i.meaning ?? null]));
      }
      return result;
    }""", [[line, previous] for line, previous, _ in cases])
    for (line, _, expected), annotations in zip(cases, actual):
        assert annotations == [list(item) for item in expected], (line, annotations)
    # The slash is drawn before the quotation mark, not between the mark and its word.
    drawn = ui.evaluate("""async lines => {
      const locale = await import('./locales/ko.mjs');
      const {draw} = await import('./overlay.mjs');
      const analyze = await (await import('./pipeline.mjs')).prepare('ko',locale);
      const root = document.body.appendChild(document.createElement('div')), out = [];
      for (const line of lines) out.push([...draw(root,await analyze(line),{},2000,locale).querySelector('.sl-row').childNodes]
        .filter(n => n.nodeType === 3 || n.matches('[aria-pressed],.sl-slash')).map(n => n.textContent).join(''));
      root.remove();
      return out;
    }""", ['She said, "We won."',"Leave 'em outside.",'She closed the gate.','Is he "dead"?','But I-I tried.',
      'Goddamn it, we lost.','Martha dear, sit down.',"It's rare for there to be snow.",
      'We drove for, like, nine hours.','He works in the ER.'])
    assert drawn == ['She /said, /"We /won."',"Leave /'em /outside.",'She /closed /the gate.','Is /he /"dead"?','But /I-I /tried.',
      'Goddamn it, /we /lost.','Martha dear, /sit down.',"It's /rare /for there /to be /snow.",
      'We /drove /for, like, nine hours.','He /works /in the ER.'], drawn
    # Without a dictionary the structure and the slashes stay, and only the meanings are missing.
    bare = ui.evaluate("""async lines => {
      const locale = await import('./locales/ko.mjs');
      const analyze = await (await import('./pipeline.mjs')).prepare('ko',locale,Promise.resolve(null));
      const out = [];
      for (const line of lines) {
        const cue = await analyze(line);
        out.push([cue.unavailable,cue.words.some(w => w.senses.length),cue.items.filter(i => i.kind === 'role').length > 0,cue.items.filter(i => i.kind === 'boundary').length > 0]);
      }
      return out;
    }""",['Daddy, look! Drew has given up painting houses.','I was painting houses.'])
    assert bare == [[True,False,True,True]]*2, bare


def check_overlap(ui):
    # Two callers share one parser. Whichever step the second starts at, both get the reading they get alone.
    broken = ui.evaluate("""async ([first,second]) => {
      const parser = await (await import('./engine.mjs')).loadParser();
      const alone = JSON.stringify([await parser.parse(first),await parser.parse(second)]), broken = [];
      for (let steps = 0; steps < 20; steps++) {
        const run = parser.parse(first);
        for (let i = 0; i < steps; i++) await null;
        const both = await Promise.allSettled([run,parser.parse(second)]);
        if (JSON.stringify(both.map(r => r.value)) !== alone) broken.push(steps);
      }
      return broken;
    }""",['We ran out of milk.','Three owls flew over my house.'])
    assert broken == [], broken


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
