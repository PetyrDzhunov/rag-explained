# RAG, explained by running it

Ask a question and watch how a retrieval-augmented generation (RAG) system finds the answer: keyword search, vector embeddings, fusion, re-ranking and the final prompt, with every score explained. It all runs in your browser, with no server and no API key.

**[Open the live demo](https://rag-explained-lxuz.onrender.com/)** · **[PDF guide](public/rag-explained-guide.pdf)** · [System design](docs/system-design.md) · [Data and licences](data/README.md)

![One question followed through keyword search, vector search, merging and re-ranking](docs/screenshot.png)

## What it shows

- **The whole pipeline, visible.** A line follows each passage from one ranking to the next. Select a passage to see why it landed there.
- **Each idea as something to play with.** Change the chunk size, explore the map of embeddings, move the fusion constant, mark results as right or wrong and watch the metrics change.
- **Measured, not claimed.** Two labelled question sets, separate tuning and test questions, and confidence intervals.
- **It can say "I don't know".** Most off-topic questions (92% in our test) are refused instead of answered badly.

## Results

How often the right passage comes first (Hit@1), and MRR, on questions that were not used for tuning:

| Pipeline | Our articles, Hit@1 | MRR | SQuAD, Hit@1 | MRR |
|---|---|---|---|---|
| Keyword search (BM25) | 45% | 0.50 | 77% | 0.84 |
| Vector search | 42% | 0.51 | 67% | 0.77 |
| Both, merged by rank | 46% | 0.56 | 77% | 0.85 |
| **Merged, then re-ranked** | 55% | 0.62 | 88% | 0.92 |

Re-ranking improves MRR on both sets, by more than chance would explain. Merging beats keyword search on our articles but not measurably on SQuAD. Questions that avoid the articles' own words are still the weak spot. The page and the guide show the intervals and explain why.

The 69 test questions about our articles were written by a Claude model, which never saw the search system. The 300 from SQuAD were written by people.

## How it works

```mermaid
flowchart LR
  subgraph once [Once, before publishing]
    A[72 articles] --> B[1,289 chunks] --> C[Embeddings] --> D[(484 kB index)]
  end
  subgraph live [For every question, in the browser]
    Q[Question] --> K[Keyword search]
    Q --> V[Vector search]
    K --> F[Merge by rank]
    V --> F
    F --> R[Re-rank the best 20] --> P[Answer from the best 4]
  end
  D --> V
```

The search code in `src/core` is plain TypeScript without a RAG framework. The page and the evaluation import the same files, so the numbers describe the demo you are using.

| Path | Contents |
|---|---|
| `src/core` | Chunking, BM25, vector index, fusion, re-ranking, metrics, prompt |
| `src/ui`, `src/figures` | The page and its interactive figures |
| `scripts` | Data preparation, evaluation, PDF guide, browser test |
| `data` | Articles, questions and their licences |

## Run it

Needs Node 22.

```sh
npm ci
npm run dev        # the page
npm test           # unit tests
npm run build && npm run test:e2e   # asks real questions in a real browser
```

To rebuild the results from scratch:

```sh
npm run data:articles && npm run data:questions
npm run data:index
npm run eval       # a few minutes, writes public/data/results.json
npm run guide      # the PDF, with the new numbers
```

## Written answers

By default the page quotes the best sentence, so nothing can be made up. You can also enter your own Claude API key to have Claude Haiku 5.5 write an answer with citations. The key goes from your browser to the Claude API and is never stored.

## Built with

TypeScript, React, Vite and [Transformers.js](https://github.com/huggingface/transformers.js), with the open models `bge-small-en-v1.5` (embeddings) and `ms-marco-MiniLM-L-6-v2` (re-ranking). Hosted as a static site on Render.

Code: MIT. The articles and question sets keep [their own licences](data/README.md).
