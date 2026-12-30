# Data

| File | What it is | Made by |
|---|---|---|
| `sources.json` | The articles we use, pinned to a commit of each source repository | by hand |
| `articles.json` | The same articles reduced to prose | `scripts/fetch-articles.ts` |
| `questions.draft.json` | 110 questions with exact quotes that answer them, written by a Claude model that never saw the search system | an agent, then machine-checked |
| `questions.json` | The same questions with quotes turned into character offsets | `scripts/build-questions.ts` |
| `squad-articles.json`, `squad-questions.json` | 48 Wikipedia articles and a fixed random sample of 600 questions written and answered by people | `scripts/build-squad.ts` |

## Licences

- OpenSearch documentation, Milvus documentation and Sentence Transformers documentation: Apache License 2.0. The text was shortened: code samples, tables and navigation were removed.
- [SQuAD 1.1](https://rajpurkar.github.io/SQuAD-explorer/) (Rajpurkar et al., 2016): CC BY-SA 4.0. The passages come from Wikipedia. The files derived from it stay under CC BY-SA 4.0.
