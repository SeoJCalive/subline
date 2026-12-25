# SubLine parser model: license and attribution

This notice applies to `subline-parser-v1`, the files under `model/`. The same
files are attached to the
[`parser-v1` release](https://github.com/SeoJCalive/subline/releases/tag/parser-v1)
and bundled with the extension. It does not change the MIT license for
SubLine's or WritingLint's source code.

## Trained ONNX graphs

`model/parser.onnx` and `model/relations.onnx` are distributed under the
[Creative Commons Attribution-ShareAlike 4.0 International
license](https://creativecommons.org/licenses/by-sa/4.0/) (`CC BY-SA 4.0`),
because they were trained on
[Universal Dependencies English EWT](https://universaldependencies.org/treebanks/en_ewt/),
which is published under that license.

SubLine contributors trained the graphs, exported them to ONNX, and quantized
them to INT8, 2026.

## Training data

- **UD English EWT, release `r2.19`** (CC BY-SA 4.0). The training split
  supervised the parser, the development split selected the checkpoint, and the
  test split was used only for scoring. Attribution belongs to its contributors,
  including Natalia Silveira, Timothy Dozat, Sebastian Schuster, Miriam Connor,
  Marie-Catherine de Marneffe, Nathan Schneider, Ethan Chi, Samuel Bowman,
  Christopher Manning, Hanzhi Zhu, Daniel Galbraith, and John Bauer. The
  canonical source and current contributor list are maintained by the
  [UD English EWT project](https://github.com/UniversalDependencies/UD_English-EWT).
- **Tatoeba English sentences** by [Tatoeba](https://tatoeba.org/) contributors
  ([CC BY 2.0 FR](https://creativecommons.org/licenses/by/2.0/fr/), some
  [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)). 250,000 lines
  were sampled from the
  [English export](https://downloads.tatoeba.org/exports/per_language/eng/)
  with SHA-256
  `3de4dfae557e97f78f579501f465af0623981aa51bcc56254277196c7258c347`.
- **Dialogue from 19 [Project Gutenberg](https://www.gutenberg.org/) books**
  that are in the public domain in the United States, by ebook number:
  11, 74, 76, 98, 158, 174, 345, 768, 790, 844, 885, 1097, 1342, 1400, 1661,
  2554, 2852, 3618, 3825.

The teacher model below annotated the Tatoeba and Gutenberg sentences. Some
sentences and their trees were also cut short, so that the parser sees
unfinished lines like those in subtitles. None of these texts or treebank files
are redistributed here. No Netflix subtitles were used for training.

## Encoder, tokenizer, teacher and training code

- The encoder was initialized from
  [`google/electra-small-discriminator`](https://huggingface.co/google/electra-small-discriminator),
  published under the Apache License 2.0.
- The files under `model/tokenizer/` are unchanged from
  [`writinglint-parser-node` 0.3.3](https://www.npmjs.com/package/writinglint-parser-node/v/0.3.3)
  and come from
  [`google/bert_uncased_L-4_H-256_A-4`](https://huggingface.co/google/bert_uncased_L-4_H-256_A-4),
  published under the Apache License 2.0. The license text is available from the
  [Apache Software Foundation](https://www.apache.org/licenses/LICENSE-2.0).
- [`ghotriw/deberta-v3-small-biaffine-dep-pos-en-ewt`](https://huggingface.co/ghotriw/deberta-v3-small-biaffine-dep-pos-en-ewt),
  published under MIT, was the training teacher and is not shipped.
- The parser was trained and exported with a modified version of the training
  code published by [WritingLint](https://github.com/NikhilVerma/writinglint).
  No WritingLint model weights were used.
