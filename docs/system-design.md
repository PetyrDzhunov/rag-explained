# System design

## Goal

Show how retrieval-augmented generation works to someone who has never seen it, let them use it, and prove with numbers what each stage adds. It must cost nothing to host.

## Shape

There are two pipelines, and one shared core.

1. **Offline** (`scripts/`): fetch articles at pinned commits, clean, chunk, embed, compress to int8, evaluate. The output is four static files in `public/data`.
2. **Online** (`src/worker.ts`): for each question, BM25 top 50 and vector top 50, merge by rank, re-rank the best 20, take 4 for the prompt. This runs in a web worker so the page stays responsive.
3. **Core** (`src/core`): the search code, imported by both.

Saved traces of a few questions ship with the page. It is useful at once, before any model is downloaded, and still works if the download fails.

## What a visitor downloads

| What | Size | From | When |
|---|---|---|---|
| Page, fonts, index, saved runs | about 0.8 MB compressed | Render | On opening |
| Two models | about 59 MB | Hugging Face | On the first own question, then cached |
| WebAssembly runtime | about 7 MB compressed | jsDelivr | Same |

The models come from their own host's CDN, so the site stays inside the free bandwidth of a static host.

## Decisions

| Decision | Alternative | Why | What it costs |
|---|---|---|---|
| Models in the browser | API server | Free, private, no cold start | First download, small models only |
| Exact vector search | HNSW or a vector database | A few milliseconds for 1,289 passages, and never misses | Time grows with the collection |
| No RAG framework | LangChain, LlamaIndex | Every idea can be read and tested | No ready-made connectors |
| Rank fusion, k = 60 | Weighted scores | No scales to calibrate, common default | Ignores how confident a score was |
| Re-rank 20 | Re-rank 50 | Under 2 seconds on a laptop | Misses what sits below place 20 |
| Chunks of up to 120 words, one repeated sentence | Other sizes | Tuning showed no clear winner, and four chunks make a short prompt | Long arguments get split |
| Index the passage only | Add the article title | The title did not help on the tuning questions | Some passages lack context |
| Quote by default, Claude optional | Always generate | Works without a key, cannot invent | Cannot combine passages |

## Trust and privacy

- Questions never leave the device, unless the visitor chooses to have Claude write the answer.
- No key is in the code or the build. A visitor's own key stays in memory and goes only to the Claude API.
- Passages are shown as text, never as HTML, and the prompt tells the model to treat them as reference text.

## Evaluation

- **Own set:** 109 questions with exact quotes as evidence, 40 for tuning and 69 for testing. Relevance is "the chunk contains the quote", stored as character positions, so it survives any change of chunk size.
- **SQuAD:** 200 tuning and 300 test questions written by people.
- **Label check:** two agents read the 635 unlabelled passages that any method had ranked in its top 3, without knowing which method found them. They proposed three additions. Two were right and were added; one answered only part of its question.
- **Uncertainty:** bootstrap intervals over questions, and paired differences between pipelines.
- **Refusal:** the cut-off comes from tuning questions and is tested on SQuAD questions, which our articles cannot answer. These are far off topic. Near misses are harder and are not measured.

## At a larger scale

- Move search to a server, with an approximate vector index next to a keyword engine.
- Queue re-indexing of changed documents only, and store the model version with each vector.
- Apply permissions inside the search, not after it.
- Rewrite unclear questions before searching.
- Run the evaluation on every change, with questions sampled from real use, and check written answers against their sources.
