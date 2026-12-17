# Task 2: ESLint and Prettier for the backend

**Date:** 2026-12-13 · **Branch:** `feature/eslint-prettier` · **Requirement:** R28.5, "In Progress" (the checks run on your PC; the automatic CI run comes in roadmap task 4)

**One version only.** This task is configuration, so a beginner copy would be the same file (CLAUDE.md section 4).

## 1. What problem do they solve?

| | Linter (ESLint) | Formatter (Prettier) |
|---|---|---|
| Question | "Is this code probably wrong?" | "Does this code look consistent?" |
| Example | A variable is created but never used | Double quotes where we use single quotes |
| Does it understand meaning? | Yes, partly | No, only layout |
| Can it fix things? | Some of them | All layout |

Neither tool replaces tests. ESLint reads the code without running it, so it cannot know whether the answer is correct.

## 2. Files

| File | Lines | Job |
|---|---|---|
| `backend/eslint.config.js` | 1-35 | ESLint settings (new) |
| `backend/.prettierrc.json` | 1-3 | Prettier settings (new) |
| `backend/.prettierignore` | 1-4 | Files Prettier must skip (new) |
| `backend/package.json` | 12-15, 21-23, 25 | New scripts and packages |
| `backend/package-lock.json` | generated | Exact package versions |

## 3. `backend/eslint.config.js`, line by line

This format is called **flat config**: one JavaScript file that exports a list. ESLint reads the list from top to bottom and combines every object that matches a file.

- **Line 1:** loads ESLint's official rule sets.
- **Line 2:** loads lists of known global names.
- **Lines 4-11:** JSDoc. `@type` lets the editor suggest valid settings.
- **Line 12:** exports the list. We use `module.exports` because this project is CommonJS.
- **Line 14, `ignores`:** skip generated and downloaded files.
- **Line 17, `js.configs.recommended`:** turns on the rules ESLint recommends for everyone.
- **Line 20, `files`:** this object applies to every `.js` file. `**` means "any folder".
- **Line 22, `ecmaVersion: 'latest'`:** allow all modern JavaScript syntax.
- **Line 24, `sourceType: 'commonjs'`:** our files use `require`.
- **Line 26, `globals.node`:** see below.
- **Lines 30-34:** for files in `tests/` only, also allow Jest's names.

### What are globals?

A **global** is a name you can use without creating or importing it, such as `process` or `console`. The rule `no-undef` reports every unknown name, so ESLint needs a list of the real ones. Node code gets Node's names. Only tests get `describe`, `it` and `expect`, because using them in `src/` would be a mistake.

## 4. Prettier files

- **`.prettierrc.json` line 2, `singleQuote`:** write `'text'`, not `"text"`. Everything else is Prettier's default: 2 spaces, semicolons, lines up to 80 characters.
- **`.prettierignore` lines 2-4:** skip the coverage report, installed packages and the lock file. npm writes the lock file, so we leave its layout alone.

## 5. The npm scripts (`backend/package.json` lines 12-15)

| Command | Changes files? | Use it when |
|---|---|---|
| `npm run lint` | No | You want to see mistakes |
| `npm run lint:fix` | Yes | You want ESLint to fix the simple ones |
| `npm run format` | Yes | Before a commit |
| `npm run format:check` | No | You want to check only; CI will use this |

**Why will CI use `format:check` and not `format`?** CI must judge the code you pushed. If it changed files, the fix would exist only on the CI machine and your branch would still be wrong. `format:check` gives **exit code** 1 when something is wrong. An exit code is the number a program returns when it ends: 0 means success, anything else means failure. CI stops on a failure.

## 6. Real results

| Command (inside `backend/`) | Result |
|---|---|
| `npm run lint` | No problems, exit 0 |
| `npm run format:check` (first run) | 7 files reported, exit 1 (see section 7) |
| `npm run format` | Rewrote those 7 files |
| `npm run format:check` (second run) | "All matched files use Prettier code style!", exit 0 |
| `npm test` | 4 passed, 0 failed |

### Proof that ESLint catches mistakes

"No problems" could also mean "ESLint checks nothing", so we tested it with bad code. `--stdin` sends text directly to ESLint, so no file is created.

```powershell
'const unused = 1;' | npx eslint --stdin --stdin-filename src/proof.js
```

```text
E:\eTrainTicket\eTrainTicket\backend\src\proof.js
  1:7  error  'unused' is assigned a value but never used  no-unused-vars

✖ 1 problem (1 error, 0 warnings)
```

Read it as: line 1, column 7, what is wrong, rule name. The exit code was 1, as expected.

We also sent `expect(1);`. With the name `src/proof.js` it failed (`'expect' is not defined`, rule `no-undef`). With `tests/proof.js` it passed. So the globals are separated correctly.

## 7. A surprise: Windows line endings

Every line of a text file ends with an invisible mark. Linux and Mac use **LF**; Windows traditionally uses **CRLF**. Git on this PC (`core.autocrlf=true`) stores LF in the repo but writes CRLF to your disk when you pull or switch branches. Prettier expects LF, so it reported 7 files.

The code style itself was already right: with line endings ignored, the check passed. `npm run format` wrote LF to disk. `git diff` shows no change in the 6 Task 1 code files, because the repo already had LF. `git status` still lists them as "modified", because their size on disk changed. Running `git add` on them clears that, and nothing from them enters the commit.

**This can come back** after a pull or a branch switch on Windows. If `format:check` suddenly reports many files you did not touch, run `npm run format`. A permanent fix would be a small `.gitattributes` file that tells Git to always use LF. It is not part of this task; Sakib decides.

## 8. Packages (all devDependencies)

| Package | Version | Why |
|---|---|---|
| `eslint` | 10.17.0 | The linter |
| `@eslint/js` | 10.0.1 | ESLint's recommended rules (approved by Sakib 2026-12-13) |
| `globals` | 17.15.0 | Lists of Node and Jest names (approved by Sakib 2026-12-13) |
| `prettier` | 3.10.2 | The formatter |

**Not added:** `eslint-config-prettier`. It turns off ESLint's layout rules so they do not fight with Prettier. ESLint's recommended set has no layout rules, so there is nothing to turn off.

They are development-only: the running server never loads them. `npm audit` still shows the same 18 moderate warnings from Jest's packages as in Task 1, and `npm audit --omit=dev` shows 0.

## 9. Alternatives

- **Biome:** one fast tool for both jobs, but ESLint and Prettier are our agreed stack and more common in tutorials and jobs.
- **Only ESLint:** possible, but layout rules must then be chosen one by one.
- **Checking automatically before each commit (Git hooks):** useful later, but it needs more packages. CI will do this check in task 4.

`docs/learn/` is not linted or formatted, because both tools run inside `backend/` only.

## 10. Check it yourself

```powershell
cd E:\eTrainTicket\eTrainTicket\backend
npm run lint
npm run format:check
npm test
```

Expected: no lint problems, "All matched files use Prettier code style!", and 4 tests passed.
