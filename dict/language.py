"""Select the learner language; the source vocabulary is always English."""
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
DEFAULT_LANGUAGE = 'ko'


def load_language(tag=DEFAULT_LANGUAGE):
    if not re.fullmatch(r'[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*', tag):
        raise ValueError(f'Invalid language tag: {tag}')
    profile = json.loads((ROOT / 'locales' / f'{tag}.json').read_bytes())
    # Preserve the pinned Korean schema; readers use column order, not its old name.
    column = profile.get('glossColumn', 'meaning')
    if not re.fullmatch(r'[a-z_]+', column):
        raise ValueError(f'Invalid gloss column: {column}')
    return dict(profile, tag=tag, glossColumn=column)


def translations(db, language, preference=None):
    """Map (lemma, pos) to [(gloss, marked)], plain uses first and otherwise in source order.

    A regional spelling, an obsolete word or a slur never stands beside a plain translation. A third
    synonym of one sense waits behind the other senses, so a short list does not spend itself on synonyms.
    The optional preference(lemma, pos, gloss) only orders the synonyms within one sense.
    """
    cleanup = [(re.compile(pattern), new) for pattern, new in language.get('glossCleanup', ())]
    omit, later = (set(language.get(name, ())) for name in ('omitTags', 'laterTags'))
    entries = {}
    for lemma, pos, _, gloss, sense, tags in db.execute('SELECT * FROM gloss ORDER BY lemma,pos,position'):
        for pattern, new in cleanup:
            gloss = pattern.sub(new, gloss)
        tags = set(tags.split())
        tier = 2 if tags & omit else 1 if tags & later else 0
        if gloss := gloss.strip():
            entries.setdefault((lemma, pos), {}).setdefault(sense, []).append((tier, gloss))
    result = {}
    for key, senses in entries.items():
        ranked = []
        for synonyms in senses.values():
            synonyms.sort(key=lambda row: (row[0], preference(*key, row[1]) if preference else 0))
            ranked += [(tier, i // 2, gloss) for i, (tier, gloss) in enumerate(synonyms)]
        ranked.sort(key=lambda row: row[:2])
        found = {}
        for tier, _, gloss in ranked:
            # "~에서" and "에서" are one particle; keep the first notation.
            if tier < 2 or ranked[0][0] == 2:
                found.setdefault(gloss.lstrip('~'), (gloss, tier > 0))
        result[key] = list(found.values())
    return result
