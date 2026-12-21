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
