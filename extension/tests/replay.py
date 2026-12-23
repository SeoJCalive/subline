"""Usage: python3 extension/tests/replay.py /absolute/path/to/probe-results ZIP

Requires private development subtitles and a cue list, neither tracked here.
See CONTRIBUTING.md for checks using only public inputs.
"""
import csv
import json
import math
from pathlib import Path
import re
from statistics import median
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from zipfile import ZipFile

from playwright.sync_api import sync_playwright, expect

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'probe-tests'))
from smoke import HTTPServer, Player

ROOT = Path(sys.argv[1])
OUT = ROOT / '확장1단계'
STYLE = """
body { background:#363636; margin:0; color:#eee; font:18px sans-serif; }
main { padding:32px; } video,button,a {display:none}
.player-timedtext-text-container {position:fixed;left:0;right:0;bottom:16%;text-align:center;font:600 32px/1.4 Arial;}
"""


def recorded():
    allowed = set((ROOT / '묶음재표시/dev-cue-ids.txt').read_text().splitlines())
    for path in sorted((ROOT / '조정').glob('1화-*.json')):
        events = json.loads(path.read_text())['events']
        yield [e['visibleText'] for e in events if e['type'] == 'cue-start' and e['cueId'] in allowed]


def measure(page, cues):
    # Each replacement starts at the DOM insertion, not after analysis.
    timings = page.evaluate('''async lines => {
      const samples = [];
      for (const text of lines) {
        show('');
        await Promise.resolve();
        const start = performance.now();
        show(text);
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('No paint at '+samples.length)), 1500);
          const observer = new MutationObserver(() => {
            if (!visible.hasAttribute('data-subline-covered')) return;
            observer.disconnect();
            const write = performance.now()-start;
            requestAnimationFrame(() => requestAnimationFrame(() => {
              clearTimeout(timer);
              samples.push([write,performance.now()-start]); resolve();
            }));
          });
          observer.observe(visible,{attributes:true});
        });
      }
      return samples;
    }''', cues)
    for stage, series in zip(('write','frame'),zip(*timings)):
        p95 = sorted(series)[math.ceil(len(series)*.95)-1]
        print(stage, len(series), 'median',median(series),'p95',p95,'max',max(series),'over',sum(n >= 100 for n in series))
    (OUT / 'latency.json').write_text(json.dumps(timings))


def check(ctx, url):
    ctx.set_default_timeout(6000)
    page = ctx.pages[0]
    page.on('console',lambda msg: print('player',msg.text) if msg.type in ('warning','error') else None)
    page.on('pageerror',lambda err: print('error',err))
    page.goto(url,wait_until='networkidle')
    page.add_style_tag(content=STYLE)
    worker = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
    ui = next((p for p in ctx.pages if p.url.endswith('settings.html')),None)
    if not ui:
        ui = ctx.wait_for_event('page',predicate=lambda p:p != page)
    ui.on('console',lambda msg: print('settings',msg.text) if msg.type == 'error' else None)
    ui.on('pageerror',lambda err: print('error',err))
    ui.bring_to_front()
    expect(ui.locator('.sl-layer')).to_be_visible()
    def capture(p,name):
        p.screenshot(path=OUT/(name+'.png'),full_page=True)
    def tab(index):
        ui.locator('nav button').nth(index).click()
    capture(ui,'01-첫설정')
    for level, count in zip(['all','0','1','2','3','none'],[5,4,3,2,1,0]):
        ui.locator(f'#levels input[value="{level}"]').check()
        expect(ui.locator('.below')).to_have_count(count)
    ui.locator('#levels input[value="1"]').check()
    ui.locator('#sample').select_option(label='커피 끊기')
    expect(ui.locator('.sl-group')).to_have_text(['given up'])
    expect(ui.locator('.above').filter(has_text='현재완료')).to_be_visible()
    expect(ui.locator('.sl-slash').first).to_be_visible()
    for i,name in [(1,'02-문법'),(2,'03-뜻'),(3,'04-모양'),(4,'05-빈목록')]:
        tab(i); capture(ui,name)
    tab(1)
    ui.locator('#phrasal').uncheck()
    expect(ui.locator('.sl-group')).to_have_count(0)
    pair = ui.locator('#pair')
    expect(pair).to_be_checked()
    pair.uncheck()
    expect(ui.locator('#sample option:checked')).to_have_text('짝꿍 표현')
    expect(ui.locator('.sl-group')).to_have_count(0)
    pair.check()
    expect(ui.locator('.sl-group').first).to_be_visible()
    idiom = ui.locator('#idiom')
    expect(idiom).to_be_checked()
    ui.locator('#sample').select_option(label='관용구')
    expect(ui.locator('.sl-group').first).to_be_visible()
    capture(ui,'22-관용구-기본-켬')
    idiom.uncheck()
    expect(ui.locator('.sl-group')).to_have_count(0)
    idiom.check()
    expect(ui.locator('.sl-group').first).to_be_visible()
    ui.locator('#phrasal').check()
    expect(ui.locator('.sl-group')).to_have_text(['given up'])
    capture(ui,'16-밑줄켜기')
    tab(0)
    ui.locator('#rules').click()
    ui.locator('#search').fill('coffee')
    ui.get_by_role('combobox',name='coffee 단어 예외',exact=True).select_option('show')
    expect(ui.locator('#list select').first).to_have_value('show')
    ui.locator('#closeList').click()
    ui.locator('input[value="3"]').check()
    expect(ui.locator('.below').filter(has_text='커피')).to_be_visible()
    ui.locator('#rules').click()
    expect(ui.locator('#list select')).to_have_value('show')
    capture(ui,'17-예외')
    ui.locator('#list button').click()
    ui.locator('#closeList').click()
    expect(ui.locator('.below').filter(has_text='커피')).to_have_count(0)
    ui.locator('input[value="1"]').check()
    tab(2)
    ui.locator('#count').select_option('3')
    expect(ui.locator('.below').filter(has_text='짐승 · 괴물 · 야수')).to_be_visible()
    ui.locator('#posName').check()
    expect(ui.locator('.below').filter(has_text='명사 · 짐승')).to_be_visible()
    ui.locator('#posName').uncheck()
    ui.locator('#count').select_option('2')
    tab(0)
    ui.locator('input[value="all"]').check()
    expect(ui.locator('.below').filter(has_text='책')).to_be_visible()
    capture(ui,'19-첫설정-모두')
    ui.set_viewport_size({'width':390,'height':844})
    capture(ui,'20-첫설정-모두-좁은화면')
    ui.set_viewport_size({'width':1366,'height':768})
    ui.locator('input[value="none"]').check()
    expect(ui.locator('.below')).to_have_count(0)
    capture(ui,'21-첫설정-안띄움')
    tab(2)
    expect(ui.locator('#preview .sl-row').first).to_contain_text('Beasts')
    expect(ui.locator('.below')).to_have_count(0)
    capture(ui,'18-안띄움-단어뜻')
    expect(ui.locator('#pauseOnLookup')).to_be_enabled()
    expect(ui.locator('#noun')).to_be_disabled()
    tab(0)
    ui.locator('input[value="1"]').check()
    tab(3)
    ui.locator('#position').select_option('up')
    ui.locator('#background').check()
    expect(ui.locator('.sl-raised.sl-backdrop')).to_be_visible()
    ui.locator('#mainSize').select_option('48')
    expect(ui.locator('.sl-row')).to_have_css('font-size','48px')
    ui.locator('#reset').click()
    expect(ui.locator('.sl-row')).to_have_css('font-size','32px')
    expect(ui.locator('#position')).to_have_value('original')
    expect(ui.locator('#background')).not_to_be_checked()
    expect(ui.locator('.sl-raised,.sl-backdrop')).to_have_count(0)
    ui.locator('#done').click()
    ui.wait_for_event('close') if not ui.is_closed() else None
    page.bring_to_front()
    layer = page.locator('.sl-layer')
    source = page.locator('.player-timedtext-text-container')
    def show(line):
        page.evaluate('s => show(s)',line)
        expect(layer).to_be_visible()
        expect(layer.locator('.sl-row')).to_have_count(line.count('\n')+1)
        expect(source).to_have_css('clip-path','inset(100%)')
    def resize(width, height):
        page.set_viewport_size({'width':width,'height':height})
        # innerWidth changes before the resize event, which redraws, and that event comes before any frame is drawn.
        # Until then the rows are those of the size before.
        page.evaluate('''async ([width,height]) => {
          do await new Promise(requestAnimationFrame); while (innerWidth !== width || innerHeight !== height);
        }''',[width,height])
    def original():
        expect(layer).to_have_count(0)
        expect(source).to_have_css('clip-path','none')
    first,second = recorded()
    print('browser',ctx.browser.version)
    page.evaluate('showMetadata("기묘한 이야기")')
    sample = next(t for t in second if t.startswith('Mornings are for coffee'))
    show(sample)
    def center(box):
        return box['y'] + box['height']/2
    assert abs(center(source.bounding_box()) - center(layer.bounding_box())) < 2
    capture(page,'06-녹화')
    page.evaluate('video.play()')
    coffee = layer.get_by_text('coffee',exact=True).first
    coffee.click(modifiers=['Shift'])
    expect(page.locator('.sl-lookup')).to_be_visible()
    assert not page.evaluate('video.paused')
    page.locator('.close').click()
    prefs = ctx.new_page()
    prefs.goto(worker.url.rsplit('/',1)[0]+'/settings.html')
    expect(prefs.locator('.sl-layer')).to_be_visible()
    expect(prefs.locator('#status')).to_have_text('영어 자막 표시 중')
    prefs.locator('nav button').nth(2).click()
    prefs.locator('#pauseOnLookup').check()
    prefs.locator('nav button').nth(3).click()
    prefs.locator('#position').select_option('up')
    expect(page.locator('.sl-raised')).to_have_count(0)
    prefs.locator('#save').click()
    expect(page.locator('.sl-raised')).to_be_visible()
    lift = page.viewport_size['height'] * .1
    assert abs(center(source.bounding_box()) - center(layer.bounding_box()) - lift) < 2
    prefs.locator('#reset').click()
    expect(page.locator('.sl-raised')).to_be_visible()
    prefs.locator('#save').click()
    expect(page.locator('.sl-raised')).to_have_count(0)
    prefs.close(); page.bring_to_front()
    coffee.click()
    expect(coffee).to_have_attribute('aria-pressed','true')
    assert not page.evaluate('video.paused')
    coffee.click()
    expect(coffee).to_have_attribute('aria-pressed','false')
    coffee.click(modifiers=['Shift'])
    expect(page.locator('.sl-lookup')).to_be_visible()
    coffee.click()
    save = page.locator('.sl-lookup .save')
    expect(save).to_have_text('−')
    row = worker.evaluate('chrome.storage.local.get("saved:coffee")')
    save.click()
    expect(coffee).to_have_attribute('aria-pressed','false')
    expect(save).to_have_text('+')
    # Undone in place, a removal keeps the sentence, the title and the date.
    coffee.click()
    expect(save).to_have_text('−')
    assert worker.evaluate('chrome.storage.local.get("saved:coffee")') == row
    save.click()
    expect(save).to_have_text('+')
    assert page.evaluate('video.paused')
    page.locator('.close').click()
    page.keyboard.press('Space')
    expect(coffee).to_have_attribute('aria-pressed','false')
    expect(layer).to_be_focused()
    assert page.evaluate('video.paused')
    page.evaluate('video.play()')
    layer.locator('.below').first.click()
    assert page.evaluate('video.paused')
    page.locator('.close').click()
    page.mouse.move(0,0)
    show(next(t for t in second if t.startswith('A shadow grows')))
    capture(page,'07-두줄')
    show('She gave it up.')
    expect(layer.locator('.sl-group')).to_have_text(['gave','up'])
    expect(layer.locator('.above').filter(has_text='과거')).to_have_count(1)
    capture(page,'08-분리')
    layer.locator('.sl-group').first.click()
    expect(layer.locator('[aria-pressed=true]')).to_have_count(2)
    expect(layer.locator('[aria-pressed=true]')).to_have_text(['gave','up'])
    expect(layer.get_by_role('button',name='it',exact=True)).to_have_attribute('aria-pressed','false')
    before = layer.bounding_box()
    layer.locator('.sl-group').last.click(modifiers=['Shift'])
    expect(page.locator('.sl-lookup')).to_be_visible()
    assert before == layer.bounding_box()
    capture(page,'09-조회')
    page.locator('.close').click()
    show("They play rock 'n' roll.")
    expect(layer.locator('.sl-group')).to_have_text(["rock 'n' roll"])
    show('"Zzxq, hello.\n- Is that coffee?"')
    layer.get_by_text('Zzxq',exact=True).click()
    show('She has given up coffee.')
    expect(layer.locator('.above').filter(has_text='현재완료')).to_be_visible()
    expect(layer.locator('[aria-pressed=true]')).to_have_text(['given up'])
    capture(page,'10-예시')
    resize(650,430)
    show('She has given up coffee.\n- We have been waiting here.')
    assert layer.bounding_box()['width'] <= 650
    capture(page,'11-좁은창')
    resize(1366,768)
    for line, tense in [("He's gone home.",'현재완료'), ("I'm tired.",'현재'), ("I'll call you.",'미래'),
                        ("Who's that?",'현재'), ("There's no time.",'현재'), ("My dad's hurt his back.",'현재완료')]:
        show(line)
        expect(layer.locator('.above').filter(has_text='동사 · '+tense)).to_be_visible()
    show('Merry Christmas.')
    expect(layer.locator('.below')).to_be_visible()
    show('The lazy guard ignored the loud alarm.')
    expect(layer.locator('.below').filter(has_text='경보')).to_be_visible()
    dense = {'option:other':True, 'option:posName':True, 'option:background':True, 'option:count':3}
    worker.evaluate('options => chrome.storage.local.set(options)',dense)
    show('We both are.')
    expect(layer.locator('.below').filter(has_text='품사')).to_have_count(2)
    left,right = sorted((note.bounding_box() for note in layer.locator('.below').all()),key=lambda box:box['x'])
    assert left['x']+left['width'] <= right['x']
    worker.evaluate('options => chrome.storage.local.remove(options)',list(dense))
    show('I watched the waves crash against the shore.')
    expect(layer.locator('[aria-pressed]')).to_have_text('I watched the waves crash against the shore'.split())
    expect(layer).not_to_have_class(re.compile('sl-backdrop'))
    for width in [500,380]:
        resize(width,720)
        expect(layer.locator('[aria-pressed]')).to_have_text('I watched the waves crash against the shore'.split())
        expect(layer.locator('.sl-slash')).to_have_count(0)
        # A row is there because the English grows by a visible step (10%) over the best layout with one row less, and
        # one more would not add such a step. The rows cover at most half the picture.
        rows,size,fewer,more,height = layer.evaluate('''e => {
          const rows = [...e.querySelectorAll('.sl-row')], ruler = document.createElement('canvas').getContext('2d');
          ruler.font = getComputedStyle(rows[0]).font;
          const width = words => Math.ceil(ruler.measureText(words.join(' ')).width+24);
          const widest = (words,n) => n < 2 ? width(words) : Math.min(...words.slice(1).map((_,i) =>
            Math.max(width(words.slice(0,i+1)),widest(words.slice(i+1),n-1))));
          const best = n => Math.min(1,(innerWidth-24)/widest('I watched the waves crash against the shore.'.split(' '),n));
          return [rows.length,Number(e.style.zoom),best(rows.length-1),best(rows.length+1),e.getBoundingClientRect().height];
        }''')
        print('rows',width,rows,'size',size,'one row less',round(fewer,3),'one more',round(more,3))
        assert rows > 1 and size >= 1.1*fewer and more < 1.1*size and height <= 360, (width,rows,size,fewer,more,height)
    # A second row must leave half the picture clear and the English larger.
    resize(500,281)
    expect(layer.locator('.sl-row')).to_have_count(2)
    page.wait_for_function('document.querySelector("subline-view").shadowRoot.querySelector(".sl-layer")?.getBoundingClientRect().height <= 141')
    resize(600,200)
    expect(layer.locator('.sl-row')).to_have_count(1)
    expect(layer.locator('.sl-slash')).to_have_count(0)
    # Rows break between phrases, and each phrase keeps its one name.
    show('He put down the heavy black bag.')
    resize(380,720)
    expect(layer.locator('.sl-row').first.locator('[aria-pressed]')).to_have_text(['He','put','down'])
    expect(layer.locator('.above').filter(has_text='목적어')).to_have_count(1)
    # A line that nearly fits stays whole: another row has to make the English clearly larger.
    resize(500,281)
    show('And look how that turned out.')
    expect(layer.locator('.sl-row')).to_have_count(1)
    # On a low picture the notes give way before the English, down to a legible size.
    resize(1366,768)
    show('I found a letter in the drawer this morning.\n- I saw a shadow behind the curtain last night.')
    resize(380,214)
    page.wait_for_function('''() => {
        const layer = document.querySelector("subline-view").shadowRoot.querySelector(".sl-layer");
        const notes = [...layer?.querySelectorAll(".sl-note") || []];
        return layer?.getBoundingClientRect().width <= 380 && notes.length &&
            notes.every(e => layer.style.zoom*parseFloat(getComputedStyle(e).fontSize) > 9.9);
    }''')
    resize(1366,768)
    show('I watched the waves crash against the shore.')
    expect(layer.locator('.sl-row')).to_have_count(1)
    show('Yes.')
    expect(layer.locator('.above')).to_have_count(0)
    capture(page,'12-불완전')
    show('30,000 bees gather around the queen,')
    expect(layer.get_by_role('button',name='벌',exact=True)).to_be_visible()
    expect(layer.locator('.below').filter(has_text='밀봉')).to_have_count(0)
    for caption,word,meaning in [('midwife','midwife','산파'),('stage manager','stage manager','무대감독')]:
        show(f'[{caption}] Breathe, Your Grace.')
        button = layer.get_by_role('button',name=word,exact=True)
        expect(layer.locator('.below').filter(has_text=meaning)).to_have_count(0)
        button.click(modifiers=['Shift'])
        expect(page.locator('.sl-lookup .meaning')).to_contain_text(meaning)
        page.locator('.sl-lookup').get_by_role('button',name='외울 단어에 담기').click()
        expect(button).to_have_attribute('aria-pressed','true')
        page.locator('.sl-lookup select').select_option('show')
        expect(layer.locator('.below').filter(has_text=meaning)).to_be_visible()
        page.locator('.sl-lookup select').select_option('')
        expect(layer.locator('.below').filter(has_text=meaning)).to_have_count(0)
        page.locator('.close').click()
    ui = ctx.new_page()
    ui.goto(worker.url.rsplit('/',1)[0]+'/settings.html')
    ui.set_viewport_size({'width':650,'height':600})
    expect(ui.locator('.sl-layer')).to_be_visible()
    tab(1); capture(ui,'13-팝업')
    tab(4); ui.locator('#saved').click(); capture(ui,'14-단어장')
    for fmt in ['csv','anki']:
        with ui.expect_download() as download:
            ui.locator('#'+fmt).click()
        with download.value.path().open(encoding='utf-8-sig',newline='') as f:
            for _ in range(1 if fmt == 'csv' else 2): next(f)
            rows = list(csv.reader(f,delimiter=',' if fmt == 'csv' else '\t'))
            if fmt == 'anki':
                assert dict(rows) == {word:'\n'.join(filter(None,fields)) for word,fields in saved.items()}
                continue
            assert all(len(row)==4 for row in rows)
            saved = {row[0]:row[1:] for row in rows}
            assert saved['give up'][1:] == ['She gave it up.','기묘한 이야기'] and saved['give up'][0]
            assert saved['zzxq'] == ['', '"Zzxq, hello.\n- Is that coffee?"','기묘한 이야기']
            assert '산파' in saved['midwife'][0]
            assert saved['stage manager'][0] == '무대감독'
    ui.locator('#closeList').click()
    ui.locator('#system').click(); capture(ui,'14-시스템설정')
    ui.locator('#closeSystem').click()
    tab(1)
    ui.locator('#phrasal').uncheck()
    ui.locator('#save').click()
    ui.locator('#enabled').uncheck(); original()
    page.evaluate('s => show(s)',sample)
    capture(page,'15-원문')
    ui.locator('#enabled').check()
    ui.close(); page.bring_to_front()
    expect(layer).to_be_visible()
    page.evaluate('document.querySelector("button[lang=en]").lang="ko"'); original()
    page.evaluate('document.querySelector("button[lang=ko]").lang="en"'); expect(layer).to_be_visible()
    page.evaluate('document.querySelector("[data-uia=subtitle-item-off]").click()'); original()
    page.evaluate('document.querySelector("[data-uia=subtitle-item-english]").click()')
    show('English captions are back.')
    show('They served 김치 with rice.')
    expect(layer.get_by_role('button',name='rice',exact=True)).to_be_visible()
    page.evaluate('visible.style.display="none"'); original()
    page.evaluate('visible.style.display=""'); expect(layer).to_be_visible()
    page.evaluate('show("")'); original()
    status_tab = ctx.new_page()
    status_tab.goto(worker.url.rsplit('/',1)[0]+'/settings.html')
    status = status_tab.locator('#status')
    expect(status).to_have_text('영어 자막 대기 중')
    page.evaluate('document.querySelector("button[lang=en]").lang="ko"')
    expect(status).to_have_text('영어 자막에서만 학습 자막 표시')
    page.evaluate('document.querySelector("[data-uia=subtitle-item-off]").click()')
    expect(status).to_have_text('영상 자막 꺼짐 · 영어 자막을 켜세요')
    page.evaluate('document.querySelector("[data-uia=subtitle-item-english]").click(); document.querySelector("[data-uia=subtitle-item-english]").lang="en"')
    # Without the menu, the next episode has only its captions to tell the language.
    page.evaluate("""() => {
        window.menu = document.querySelector('[data-uia=subtitle-menu]');
        menu.remove();
        history.pushState(null,'','/watch/21');
    }""")
    for lines in [['TV 좀 꺼 줘.','OK, 알겠어요.'], ['TVを消して。'], ['Это FBI.']]:
        show('We are waiting.')
        page.evaluate('show(""); history.pushState(null,"",location.pathname+"1")')
        for line in lines:
            page.evaluate('s => show(s)',line)
            expect(status).to_have_text('영어 자막에서만 학습 자막 표시')
            original()
        page.evaluate('show(""); history.pushState(null,"",location.pathname+"1")')
        # The next episode of a Korean series can open with a name.
        for line in ['Tom!', 'New York, 1987']:
            page.evaluate('s => show(s)',line)
            expect(status).to_have_text('영어 자막에서만 학습 자막 표시')
            original()
        show('She whispered 안녕 to the guard.')
    page.evaluate('document.querySelector("main").append(menu); history.pushState(null,"","/watch/2")')
    page.bring_to_front()
    page.wait_for_function('Number.isFinite(video.duration)')
    page.evaluate('''async () => {
        video.currentTime = video.duration - 0.05;
        await video.play();
    }''')
    page.wait_for_function('video.ended')
    status_tab.bring_to_front()
    expect(status).to_have_text('재생 종료')
    page.evaluate('video.currentTime = 0')
    page.evaluate("show('Trigger read failure.')")
    expect(status).to_have_text('잠시 원래 자막을 표시 중')
    show('Recovered.')
    expect(status).to_have_text('영어 자막 표시 중')
    status_tab.close()
    page.bring_to_front()
    remount = page.evaluate('''async () => {
        show('A remounted line.');
        const start = performance.now();
        while (!document.documentElement.dataset.remountStarts) {
          if (performance.now()-start > 1000) throw Error('Remounted cue did not start');
          await new Promise(r => setTimeout(r, 1));
        }
        const node = visible.cloneNode(true);
        visible.replaceWith(node);
        return await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error('Remounted cue was not painted')), 1000);
          const observer = new MutationObserver(() => {
            if (!node.hasAttribute('data-subline-covered')) return;
            observer.disconnect();
            const ms = performance.now()-start;
            const next = node.cloneNode(true);
            next.removeAttribute('data-subline-covered');
            node.replaceWith(next);
            const reattach = new MutationObserver(() => {
              if (!next.hasAttribute('data-subline-covered')) return;
              clearTimeout(timer);
              reattach.disconnect();
              next.replaceWith(visible);
              resolve([Number(document.documentElement.dataset.remountStarts), ms, performance.now()-start]);
            });
            reattach.observe(next,{attributes:true});
          });
          observer.observe(node,{attributes:true});
        });
    }''')
    print('same-cue remount: analysis starts, first write ms, reattach ms',remount)
    assert remount[0] == 1
    page.evaluate('''() => {
        window.paints = [];
        const root = document.querySelector('subline-view').shadowRoot;
        new MutationObserver(() => {
          const line = root.querySelector('.sl-row');
          if (line) paints.push(line.textContent);
        }).observe(root,{childList:true,subtree:true});
        show('A delayed line.');
        setTimeout(() => show('We moved on.'),10);
    }''')
    expect(layer.get_by_text('moved',exact=True)).to_be_visible()
    assert not page.evaluate('paints.some(s => s.includes("delayed"))')
    page.evaluate("show('Trigger read failure.')"); original()
    show('Recovered.')
    page.evaluate('history.pushState(null,"","/browse")'); original()
    page.evaluate('history.pushState(null,"","/watch/2")')
    expect(layer).to_be_visible()
    lines = [s for cues in (first,second) for s in cues[:50] if any(c.isascii() and c.isalpha() for c in s)]
    measure(page,lines)
    page.evaluate('history.pushState(null,"","/watch/31"); showMetadata("")')
    show('She polished the violin.')
    layer.get_by_role('button',name='violin',exact=True).click(modifiers=['Shift'])
    expect(page.locator('.sl-lookup')).to_be_visible()
    page.evaluate('showMetadata("달빛 항구")')
    # The lookup stays through the episode, and the next one closes it.
    show('We can see the ocean.')
    page.locator('.sl-lookup .save').click()
    page.evaluate('history.pushState(null,"","/watch/32"); showMetadata("")')
    show('He carried a lantern.')
    expect(page.locator('.sl-lookup')).to_have_count(0)
    page.evaluate('showMetadata("새벽 등대")')
    layer.get_by_role('button',name='lantern',exact=True).click()
    expect(layer.get_by_role('button',name='lantern',exact=True)).to_have_attribute('aria-pressed','true')
    prefs = ctx.new_page()
    prefs.goto(worker.url.rsplit('/',1)[0]+'/settings.html')
    stored = prefs.evaluate('chrome.storage.local.get(["saved:violin","saved:lantern"])')
    assert (stored['saved:violin']['sentence'], stored['saved:violin']['title']) == ('She polished the violin.', '달빛 항구')
    assert (stored['saved:lantern']['sentence'], stored['saved:lantern']['title']) == ('He carried a lantern.', '새벽 등대')
    prefs.close()
    page.evaluate('window.dispatchEvent(new PageTransitionEvent("pagehide"))'); original()
    # Switching the extension off and on strands the tab, in the next episode too, until it is reloaded or leaves the player.
    page.goto(url)
    show('We are waiting.')
    settings = worker.url.rsplit('/',1)[0]+'/settings.html'
    manager = ctx.new_page()
    manager.goto('chrome://extensions')
    for on in (False,True):
        manager.evaluate('([id,on]) => chrome.management.setEnabled(id,on)',[settings.split('/')[2],on])
    status_tab = ctx.new_page()
    status_tab.goto(settings)
    page.bring_to_front(); status_tab.bring_to_front()
    status = status_tab.locator('#status')
    expect(status).to_have_text('넷플릭스 탭을 새로고침하세요')
    page.evaluate('history.pushState(null,"","/watch/3")')
    status_tab.reload()
    expect(status).to_have_text('넷플릭스 탭을 새로고침하세요')
    page.goto('about:blank')
    expect(status).to_have_text('넷플릭스를 영어 자막으로 열거나 새로고침')


def run():
    with TemporaryDirectory() as temp, HTTPServer(('127.0.0.1',0),Player) as server, sync_playwright() as pw:
        ext = Path(temp)/'extension'
        with ZipFile(sys.argv[2]) as z:
            z.extractall(ext)
        manifest = (ext/'manifest.json').read_text()
        (ext/'manifest.json').write_text(manifest.replace('https://www.netflix.com','http://127.0.0.1'))
        # Test-only visibility and deterministic fault injection in the disposable copy.
        script = ext/'content.js'
        source = script.read_text().replace("mode:'closed'","mode:'open'")
        source = source.replace('const next = read();', '''const next = read();
          if (next?.visibleText === 'Trigger read failure.') throw Error('Injected failure');''')
        source = source.replace('const cue = await analyze', '''if (job.visibleText === 'A delayed line.') await new Promise(resolve => setTimeout(resolve,75));
          if (job.visibleText === 'A remounted line.') {
            const data = document.documentElement.dataset;
            data.remountStarts = Number(data.remountStarts || 0) + 1;
            await new Promise(resolve => setTimeout(resolve,75));
          }
          const cue = await analyze''')
        script.write_text(source)
        thread = Thread(target=server.serve_forever,args=(.1,))
        thread.start()
        try:
            ctx = pw.chromium.launch_persistent_context(Path(temp)/'profile',channel='chromium',headless=True,
                viewport={'width':1366,'height':768},args=[f'--disable-extensions-except={ext}',f'--load-extension={ext}'])
            try:
                check(ctx,f'http://127.0.0.1:{server.server_port}/watch/2')
            finally:
                ctx.close()
        finally:
            server.shutdown(); thread.join()


if __name__ == '__main__':
    run()
