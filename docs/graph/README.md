# Code map (R17)

Made with [Graphify](https://github.com/Graphify-Labs/graphify) 0.9.130 on 2026-12-17. A dot is a file, a function or a constant. A line means, for example, "imports" or "calls".

| File | What it is |
| --- | --- |
| `graph.html` | The map. **Download it and open it in a browser:** GitHub shows only its text. It needs the internet, because it loads a drawing library from unpkg.com |
| `GRAPH_REPORT.md` | A summary: the dots with the most lines, and the groups |
| `graph.json` | The data of the map, for questions on the command line |

The map has 2,237 dots, 7,358 lines and 100 groups, from 456 JavaScript files: backend, website and tests. 93% of the lines are written in the code (`EXTRACTED`). Graphify has concluded the other 7% (`INFERRED`), so they can be wrong.

## How to read the map

1. Open `graph.html`, and wait some seconds until the dots stand still.
2. Write `createServices` into the search field, and click on the result. On the right you see all its neighbours.
3. Under "Communities", remove the check marks of the groups that you do not need.

## Ask a question

```powershell
D:\tools\graphify\Scripts\graphify.exe explain "pingDatabase" --graph docs\graph\graph.json
```

This writes a small folder `docs/graph/cache`. Delete it, and do not commit it.

## Make a new map

The map does not change by itself. Use a copy with only the files that Git knows, because the project folder also has `.env` files. Run this in Git Bash, in the project folder:

```bash
W=/d/tools/graphify/new-map
mkdir -p $W/code $W/eTrainTicket
git ls-files backend frontend/src e2e | grep -E '\.(js|jsx)$' | tar cf - -T - | tar xf - -C $W/code
export GRAPHIFY_BACKEND=none GRAPHIFY_QUERY_LOG_DISABLE=1
/d/tools/graphify/Scripts/graphify.exe extract $W/code --code-only --max-workers 1 --out $W/eTrainTicket
/d/tools/graphify/Scripts/graphify.exe cluster-only $W/eTrainTicket
cp $W/eTrainTicket/graphify-out/{graph.html,graph.json,GRAPH_REPORT.md} docs/graph/
```

`GRAPHIFY_BACKEND=none` and `--code-only` mean: no AI, and the code does not leave the computer. Do not run `graphify install`: it changes the settings of Claude Code.
