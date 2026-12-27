# StackMap

Turn a `docker-compose.yml` into an interactive map. See how your services connect, find setup problems, and kill a service to see what else could fail.

Everything runs in the browser. Your file is never uploaded.

<!-- Add a GIF here: kill a service and show the failure spreading -->

## What it does

- **Maps your services.** Links come from `depends_on` and `links`. StackMap also detects undeclared ones from addresses in environment variables, such as `DATABASE_URL=postgres://db:5432`, and draws them dotted.
- **Finds problems and explains the fix.** There are eight checks: passwords in the file, databases open to the network, port clashes, missing and circular dependencies, services that don't wait for the database to be ready, databases without a volume, and images without a fixed version.
- **Shows what breaks.** Kill one or more services to see which others could fail, and through which chain of dependencies.

## Run it

```bash
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts a local server that reloads as you edit |
| `npm test` | Runs the unit tests |
| `npm run lint` | Checks for common code mistakes |
| `npm run build` | Checks types and builds the site into `dist/` |

## How it works

```
YAML text ─> parse.ts ─> Stack ─┬─> layout.ts ─> positions
                                ├─> rules.ts ──> problems
                                └─> impact.ts ─> what could fail
```

`src/core/` is plain TypeScript with no React in it, so it can be tested without a browser. `src/components/` only displays what the core works out.

Built with React, TypeScript, Vite, Tailwind CSS, [React Flow](https://reactflow.dev) and [Dagre](https://github.com/dagrejs/dagre).

## Limits

- The failure view is a prediction from the file. It assumes a service needs everything it links to, so an app that handles a missing cache well will still be marked.
- It reads one file. `extends`, `include`, `env_file` and override files are not followed.
- It can't see problems inside your code or images.
