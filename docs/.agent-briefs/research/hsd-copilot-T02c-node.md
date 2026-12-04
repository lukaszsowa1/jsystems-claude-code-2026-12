# T02c research: Node SQLite, sharp, worker_threads

Scope is limited to the three requested Node topics. Documentation was queried in Context7 before package metadata checks. Runtime checks used Node v24.22.1 and `:memory:` databases only. npm version was 11.19.1; no packages were installed.

## 1. `node:sqlite`

- **Context7 library ID:** `/websites/nodejs_latest-v24_x_api`
- **Version:** Node.js v24.22.1 (built-in module; npm package version: N/A).
- **VERIFIED — constructor:** `DatabaseSync` is imported from the exact built-in path `node:sqlite`. The option names are `readOnly`, `open`, and `enableForeignKeyConstraints`. `open` defaults to `true`; with `open: false`, call `.open()` explicitly. `readOnly` defaults to `false`; foreign-key constraints default to enabled. A live `:memory:` check confirmed `open: false` then `.open()` works, and `enableForeignKeyConstraints: false` made `PRAGMA foreign_keys` return `0`.

  ```ts
  import { DatabaseSync } from 'node:sqlite';

  const db = new DatabaseSync(':memory:', {
    readOnly: false,
    open: true,
    enableForeignKeyConstraints: true,
  });
  ```

- **VERIFIED — statement results and integer types:** `prepare(sql)` returns a `StatementSync`. `.run(...)` returns `{ changes, lastInsertRowid }`; both are `number` by default and `bigint` when `readBigInts: true` is set on the `DatabaseSync` constructor or `.setReadBigInts(true)` on the statement. Integer columns read by `.get()` / `.all()` are likewise numbers by default and BigInts with that setting. `.get(...)` returns one row object or `undefined` when no row matches; `.all(...)` returns an array of row objects (empty if none). `.exec(sql)` executes SQL without returning rows and returns `undefined`.

  ```ts
  const insert = db.prepare('INSERT INTO t(value) VALUES (?)');
  const { changes, lastInsertRowid } = insert.run('x'); // number by default
  const row = db.prepare('SELECT id FROM t WHERE id = ?').get(lastInsertRowid);
  const rows = db.prepare('SELECT id FROM t').all();
  db.exec('CREATE TABLE example (id INTEGER)'); // void / undefined
  ```

- **VERIFIED — parameters and BLOBs:** positional `?` parameters take values in order; named `$name`, `:name`, or `@name` parameters take an object as the first argument. Bare parameter object keys are enabled by default. `Buffer` and `Uint8Array` are both accepted as bound BLOB values; BLOB columns read back as `Uint8Array`.

  ```ts
  db.prepare('INSERT INTO images(data) VALUES (?)').run(Buffer.from([1, 2]));
  db.prepare('INSERT INTO images(data) VALUES (?)').run(new Uint8Array([3, 4]));
  db.prepare('SELECT id FROM items WHERE id = ?').get(7);
  db.prepare('SELECT id FROM items WHERE id = :id').get({ id: 7 });
  ```

- **VERIFIED — authorizer:** `DatabaseSync.setAuthorizer(callback)` callback signature is `(actionCode: number, arg1: string | null, arg2: string | null, dbName: string | null, triggerOrView: string | null) => number`. For `SQLITE_READ`, `arg1` is the table and `arg2` the column. The callback returns `constants.SQLITE_OK` (allow), `constants.SQLITE_DENY` (fail the operation), or `constants.SQLITE_IGNORE` (ignore the operation). `constants` is exported from `node:sqlite`; it includes action codes and return codes. Runtime values observed: `SQLITE_OK = 0`, `SQLITE_DENY = 1`, `SQLITE_IGNORE = 2`, `SQLITE_DELETE = 9`, `SQLITE_READ = 20`.

  ```ts
  import { DatabaseSync, constants } from 'node:sqlite';

  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE t (id INTEGER, public TEXT, secret TEXT)');
  db.setAuthorizer((actionCode, arg1, arg2, dbName, triggerOrView) => {
    if (actionCode === constants.SQLITE_DELETE) return constants.SQLITE_DENY;
    if (actionCode === constants.SQLITE_READ && arg1 === 't' && arg2 === 'secret') {
      return constants.SQLITE_DENY;
    }
    return constants.SQLITE_OK;
  });
  ```

  **Live authorizer check (`:memory:`):** denied `DELETE FROM t` with `ERR_SQLITE_ERROR: not authorized`; denied `SELECT secret FROM t` with `ERR_SQLITE_ERROR: access to t.secret is prohibited`. Callback observations were `(9, 't', null, 'main', null)` for DELETE and `(20, 't', 'secret', 'main', null)` for READ. The read-deny condition is column-specific.

- **VERIFIED — ExperimentalWarning / zero-warning tests:** Node v24.22.1 loaded and exercised `node:sqlite` without printing an `ExperimentalWarning`; a `process.on('warning')` probe also observed zero warning events. If a test invocation needs to suppress only experimental warnings, Node supports `node --disable-warning=ExperimentalWarning --test ...`; this is narrower than `--no-warnings`, which suppresses default output for all warning types. The targeted flag is not needed for the tested v24.22.1 SQLite use.

- **DIFFERS FROM ADR:** No incorrect claim found in ADR-002 §3.2/§4 or ADR-004 §3.3. ADR-004's authorizer allow-list and protected-column intent are compatible with the verified API. No ADR passage claims `lastInsertRowid` is always a BigInt; it is number by default and can be BigInt through `readBigInts`.

## 2. `sharp`

- **Context7 library ID:** `/lovell/sharp`
- **npm version:** `sharp@0.35.6` (`npm view sharp version`); npm CLI v11.19.1. Package metadata reports Node engine `>=20.9.0`; the queried sharp documentation is the current project documentation for this release.
- **VERIFIED — orientation, resize, JPEG, and output:** `sharp(buf).rotate()` with no angle is a backwards-compatible alias for `.autoOrient()`; it applies EXIF orientation (including mirroring). `.resize({ width, height, fit: 'inside', withoutEnlargement: true })` is valid. `.jpeg({ quality })` selects JPEG output; quality is an integer from 1–100 (default 80). Output metadata is stripped by default (including EXIF/GPS, ICC, XMP and IPTC; output is converted to sRGB). `.toBuffer({ resolveWithObject: true })` resolves to `{ data, info }` where `info` contains output dimensions/format/size. `.metadata()` returns a Promise for input-header metadata without decoding pixels and does not reflect subsequent resize/rotation; its width/height do not account for EXIF orientation.

  ```ts
  import sharp from 'sharp';

  const inputMetadata = await sharp(buf).metadata();
  const { data, info } = await sharp(buf)
    .rotate() // same no-angle auto-orientation behavior as .autoOrient()
    .resize({ width: 1568, height: 1568, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  ```

- **VERIFIED — Windows x64 prebuilt:** the sharp 0.35.6 package metadata contains optional dependency `@img/sharp-win32-x64` at version `0.35.6`; sharp's install documentation lists Windows x64 among its prebuilt-binary platforms. Therefore a normal npm install that includes optional dependencies uses the prebuilt binary and does not need C++ build tools. Omitting optional dependencies or falling back to a source build changes that; source builds require a C++17 compiler and node-gyp dependencies. `npm install` was not run, as prohibited by the brief; the install conclusion is based on package metadata and sharp's documented install path, not a live install test.

- **DIFFERS FROM ADR:** No error found in ADR-001 §2/§3.2. The ADR's `autoOrient` wording is correct; `.rotate()` without an angle is also valid and calls the same orientation behavior. Its metadata-stripping claim is correct.

## 3. `worker_threads` and `DatabaseSync`

- **Context7 library ID:** `/websites/nodejs_latest-v24_x_api`
- **Version:** Node.js v24.22.1 (built-in modules; npm package version: N/A).
- **VERIFIED — database inside a worker:** A Worker can import `node:sqlite` and construct its own synchronous `DatabaseSync` connection. The live check opened and queried an in-memory database inside a Worker. Open a separate connection in that worker; do not rely on sharing a connection object from the main thread. Each `:memory:` connection is its own database.

  ```ts
  // query-worker.ts
  import { parentPort } from 'node:worker_threads';
  import { DatabaseSync } from 'node:sqlite';

  const db = new DatabaseSync(':memory:'); // use the desired file path in the app
  const rows = db.prepare('SELECT 1 AS value').all();
  parentPort?.postMessage(rows);
  db.close();
  ```

- **VERIFIED — termination during synchronous query:** `worker.terminate()` returns a Promise fulfilled when the worker exits; it does not make synchronous SQLite work promptly interruptible. In a live `:memory:` Worker running a 100-million-row recursive CTE, the termination Promise resolved only after the native query finished, about 48.7 seconds later (exit code `1`). A separate 1-million-row probe took about 643 ms to resolve termination; a larger 60-million-row probe exceeded its 20-second shell limit. This supports “may finish in the worker before it exits”; do not promise a hard interruption of SQLite's native step.

  ```ts
  import { Worker } from 'node:worker_threads';

  const worker = new Worker(new URL('./query-worker.js', import.meta.url));
  // After the timeout:
  const exitCode = await worker.terminate(); // resolves when worker has exited
  ```

- **DIFFERS FROM ADR:** ADR-004 §3.3 and D-41 correctly state that the worker owns a separate connection and native work may continue during termination. Caution against interpreting “terminates the worker” as a prompt cancellation: awaiting `worker.terminate()` can take until SQLite finishes its native step. If implementation waits for that Promise before returning timeout, it would conflict with TAC-004-03's timeout-response bound; the ADR does not explicitly say to await it.
