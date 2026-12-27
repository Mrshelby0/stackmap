# Learn StackMap

Read the code in this order. Each step teaches one idea.

## 1. Parsing: `src/core/parse.ts`

**Idea:** turn messy input into one clean shape, once.

Compose lets people write the same thing several ways. Ports can be `"8000:80"`, `80` or a map. `parse.ts` deals with all of that and returns a `Stack` (see `types.ts`). No other file has to think about YAML.

Look for `unknown`. YAML could contain anything, so TypeScript makes us check a value before using it. With `any`, mistakes would slip through.

**Check yourself:** what does `readPort('127.0.0.1:5433:5432')` return? The answer is in `core.test.ts`.

## 2. Graphs: `src/core/impact.ts`

**Idea:** services and links form a directed graph. Services are nodes, and "needs" is an arrow.

To find what breaks when `db` dies, we follow the arrows backwards with breadth-first search (BFS):

1. Put `db` in a queue.
2. Take the first item out. Find everything that needs it and hasn't been marked yet.
3. Mark those services and add them to the queue.
4. Repeat until the queue is empty.

The "hasn't been marked yet" check matters. Without it, two services that need each other would loop forever.

`circularDependency` in `rules.ts` uses the other classic method, depth-first search (DFS). It follows one trail as far as it goes. If it meets a service already on the trail, that's a circle.

**Check yourself:** why does BFS always find the shortest trail?

## 3. Rules: `src/core/rules.ts`

**Idea:** make the program easy to extend.

Every check has the same type: `(stack: Stack) => Problem[]`. `findProblems` runs them all and never needs to know what they do. Linters such as ESLint are organised in a similar way.

## 4. React: `src/App.tsx`

**Idea:** store as little as possible and calculate the rest.

The problems and the impact are not in `useState`. They are calculated from the stack with `useMemo`, so they can't get out of step with the file.

## Your first task

Add a check for `privileged: true`. It gives a container almost full control of the computer it runs on, so it deserves a warning.

1. In `types.ts`, add `privileged: boolean` to `Service`.
2. In `parse.ts`, set it inside `readService`.
3. In `rules.ts`, write a `privilegedContainer` rule and add it to `RULES`. `dataNotKept` is a good one to copy from.
4. In `core.test.ts`, replace the `it.todo` with a real test.
5. Run `npm test`.

## Then try

- **Easy:** warn when a service has no `restart` policy.
- **Medium:** clicking a problem jumps to its line in the file. The `yaml` library can tell you where each value is.
- **Hard:** suggest a corrected file, with a before and after view.
