# @ai-swfactory-oss/process

The process port: an invocation in, an execution out, with file changes returned. A second interface runs a program attached to its caller's streams. The memory adapter answers from a lookup table that ignores the program's location, and the generator records entries from a real adapter.

## The container adapter

`createContainerProcess({ root, engine, images, engineStepTimeLimitMs }, { process }, { packTar, unpackTar })`, from `@ai-swfactory-oss/process/container`, runs an invocation in a container and returns the changes it made, in the files port's `Change` type. The caller passes `packTar` and `unpackTar`, for example those from `@ai-swfactory-oss/archive`: `packTar` turns a Tree into tar bytes, and `unpackTar` reads tar bytes back into a Tree or answers `malformed`.

- `root` is the absolute directory inside the container that holds the input Tree. The invocation's cwd is relative to it.
- `engine` is `{ program, location }`: the docker or podman CLI. The adapter runs it through the process port it is given, and uses only flags both engines share.
- `images` maps a program identity, written `package@version`, to `{ image, location }`. The adapter runs `location` in `image` and ignores the invocation's own location. An identity with no image is not-started with reason `not-found`.
- `engineStepTimeLimitMs` is the time limit, in milliseconds, of every call to the engine except the attached run, which has the invocation's own.

Each run goes through the engine in this order:

1. `version`, once per adapter: the engine client's OS. On any OS other than linux, macOS included, every run is not-started with reason `unsupported-host`.
2. `create`, with the workdir, the image, its location and the invocation's arguments. The environment goes as `-e NAME` with no value, and the values reach the engine only through that one call's process environment, so no value appears in an argv.
3. `cp -` copies the input Tree into `root` as a tar.
4. `start -a` runs it attached, with the invocation's stdin and time limit.
5. `inspect` reads the container's state. When the time limit fired after the process had already exited, the run ends `exited` with its exit code.
6. `diff` lists the entries of the container's upper layer, and `cp` copies `root` out as a tar, read with the caller's `unpackTar`.
7. `rm -f` removes the container. It always runs once the container exists, also after a failure or a timeout. When it does not exit 0, the execution is `container-not-removed`: `container` is the container's id, `removal` is the result of the `rm -f` call, and `outcome` is the whole result the run would have had otherwise.

Changes always come from an overlay, because the container's own filesystem is one. A path the run deleted, or the input copied in and then deleted, becomes a delete. A file whose bytes and executable bit are unchanged gives no change, and one whose executable bit alone changed is written again with its new bit.

The generator does not record a run that ends `container-not-removed`. It returns that result with the number of the run.

Real-engine runs are generated in ai-swfactory-oss/seams#69.

## The node adapter

`createNodeProcess({ root, host }, { files })`, from `@ai-swfactory-oss/process/node`, runs an invocation in place in `root` and returns the changes it detected. The `files` port must be rooted at the same `root`.

- `host` is `{ os, arch, libc }`, and the adapter reads none of them itself. `os` and `arch` are the names Node.js uses. `libc` is `glibc` or `musl`: `libcOf(report)`, from `@ai-swfactory-oss/process`, tells it from the Node.js runtime report, and answers `musl` when the report names no glibc version.
- Only an in-place host runs. A host whose capture is overlay (linux) is not-started with reason `unsupported-host`, until the adapter has an overlay branch.
- The location takes one of three forms:
  - A path inside `root` runs that file. A path outside `root` is not-started with reason `other`, naming the location.
  - A native target table, `{ anchor, targets, env }`, runs the file of the package that `targets` names for the host. The key `<os>-<arch>-<libc>` is used first, then `<os>-<arch>`, which fits any libc.
  - A module entry, `{ anchor, module }`, runs that file with the Node.js that runs the adapter.
- The file of a table or a module entry is resolved from `anchor`, the way `createRequire` does it. No PATH is read. A table without an entry for the host is not-started with reason `unsupported-host`, naming the target. A package that is not installed is not-started with reason `not-found`, naming the package, and for a table the target too.
- `input` describes the files the caller has already put in `root`. The adapter neither writes it into `root` nor compares it with `root`.

The child gets exactly the invocation's environment and the `env` of a native target table, and nothing is inherited. A value in that `env` is a path relative to the folder of the selected package, and the child gets it as an absolute path. When both name the same variable, the table's value is used. Its cwd is under `root`. Its stdin is written and then closed, and empty stdin means no input. At the time limit, the child's whole process group is killed. When the time limit fired after the process had already exited, the run ends `exited` with its exit code.

Changes come from a stat-only walk of `root` before and after the run.

- Changed contents are read only through the `files` snapshot, with glob characters escaped. When nothing with content changed, no snapshot is taken.
- A change of the executable bit alone is a `stat` change.
- Detection compares size and mtime, so a same-size change within the mtime granularity is not detected.

A failed run leaves its partial writes in `root`. When changed contents couldn't be read, the execution is `unread-changes`.

## The node adapter without changes

`createUncapturedNodeProcess({ root, host })`, from `@ai-swfactory-oss/process/node`, runs an invocation in place in `root` and looks for no changes. Use it for a program whose file writes you do not need back.

- `changes` is always `[]`. This means that no change was looked for, not that none happened. The adapter takes no `files` port, never walks `root` and never reads a file to look for changes.
- It runs the same on Linux and macOS. `host` only selects the entry of a native target table, and the adapter reads none of the facts itself.
- The location, the working folder, the environment, stdin, the time limit, the endings and the not-started reasons are those of `createNodeProcess`.
- No PATH is read. Resolve a bare program name before the call.
- `input` describes the files the caller has already put in `root`. The adapter neither writes it into `root` nor compares it with `root`.

## Attached runs

`AttachProcess` is an interface of its own beside `Process`, with one operation: `attach(invocation, stdio)`. It runs a program with the caller's stdin, stdout and stderr, and returns how the program ended. `createNodeAttachProcess({ root, host, forward })`, from `@ai-swfactory-oss/process/node`, implements it on Linux and macOS. The container adapter does not offer it.

- The invocation holds the program, its location, args, cwd and env, with the meaning they have for `createNodeProcess`. It has no input tree, no stdin bytes and no time limit.
- `stdio` holds `stdin`, `stdout` and `stderr`. Each is `{ kind: 'shared' }`, and the program uses the caller's own stream, or `given`:
  - `{ kind: 'given', stream }` for stdin, an `AsyncIterable<Uint8Array>`. Each chunk reaches the program as it arrives, and the program's stdin is closed when the stream ends.
  - `{ kind: 'given', collector }` for stdout and stderr. `collector.write(chunk)` answers `written`, `closed` or `failed`, and the next chunk of that stream waits for the answer. After `closed` or `failed` that stream of the program is closed, and the collector gets nothing more.
- The outcome is `exited` with the exit code, `signalled` with the signal, or `not-started` with the reasons of `createNodeProcess`. `attach` never throws.
- `attach-failed` means that the program was started and its run could not be followed, for example because a given stream or a collector rejected. That stream of the program is closed, and `attach` still waits for the program to end before it answers.
- With a collector, `attach` returns once the stream is closed. A process that the program left running and that still holds the stream keeps it open.
- When the program ends while a read of a given stdin is still open, `attach` returns without waiting for the read. The read itself is not cancelled, so it can take one more chunk from its source.

The program runs in the caller's process group, so it keeps the caller's terminal. While it runs, SIGINT, SIGTERM, SIGHUP and SIGQUIT do not end the caller. `forward` lists those of them that the caller sends on to the program when it receives them. An empty list sends on none.

- Leave out SIGINT and SIGQUIT when the program shares the caller's terminal: `forward: ['SIGTERM', 'SIGHUP']`. At Ctrl-C the terminal sends SIGINT to the whole process group, so the program gets it anyway, and a listed SIGINT reaches it a second time. A program that quits at the second Ctrl-C can then quit at the first one. The same holds for SIGQUIT and Ctrl-\.
- A signal that is not listed and is sent to the caller alone, for example with `kill -INT <pid>`, does not reach the program. The adapter cannot tell where a signal came from. List the signal if it must reach the program that way.

`endOwnProcessAs(ending)`, from the same entry, ends the calling process as the program ended: with the same exit code, or by the same signal. Output that the caller has already written is written out first. The function removes the caller's own listeners for that signal. It returns only when the process could not be ended, with `end-failed` and a message. This happens, for example, when the process is the first one in a container, which the system does not end by its own signal.

### Recorded attached runs

`generateAttachedEntries({ runs }, { process })`, from `@ai-swfactory-oss/process/generate`, runs attached invocations through the adapter it is given and records each as an entry `{ invocation, attached }`.

- It always gives the program an empty stdin, because the entry holds no stdin.
- `attached` holds the ending and the bytes of stdout and stderr. The order between the two streams is not recorded. A run that did not start is recorded with its not-started outcome.
- A run that ends `attach-failed` is not recorded. The generator returns that result with the number of the run.

These entries stand in the same `entries` as those of `execute`. A state may hold both forms, and a call of one operation never matches an entry of the other.

The memory adapter's `attach` writes the recorded bytes to the given collectors and returns the recorded outcome, also when a collector answers `closed` or `failed`. It writes nothing for a shared stream and reads no stdin. An invocation that is not recorded is answered with `unknown-attached-invocation`. `createMemoryCollector({ written: [] })`, from `@ai-swfactory-oss/process/memory`, is a collector that keeps what it receives: `state().written` holds one base64 text per write, in call order.

## The calling process's own exit code, interrupts and end

`OwnProcess` is a separate port for the process that is running, with four operations: `setExitCode(code)`, `end(code)`, `receiveInterrupt()` and `endBySignal(signal)`. `Process` only runs other programs.

- An `ExitCode` is an integer from 0 to 255. `EXIT_SUCCESS` is 0 and `EXIT_FAILURE` is 1. `exitCodeOf(value)` returns a `Result`: any such code as its value, or the error `invalid-exit-code` with the refused number.
- `createNodeOwnProcess()`, from `@ai-swfactory-oss/process/node`, is the real adapter.
  - `setExitCode` sets `process.exitCode`. It does not end the process, which still ends on its own once its work is done. The last code set is the one reported.
  - `end` ends the process with the given code, also when a timer or a socket is still open. Output that the process has already written is delivered first. It returns only when the process could not be ended, with `end-failed` and a message. `endOwnProcessAs` does the same.
  - `receiveInterrupt` waits for the next SIGINT or SIGTERM and returns `{ kind: 'received', signal }` at once. While it waits, the signal does not end the process.
    - One Ctrl-C can arrive as two SIGINTs, for example on macOS when a package manager started the program. So the call absorbs repeats of the same signal until 50 ms after the first one. A second Ctrl-C in that time is absorbed too.
    - The other signal is a signal of its own: a SIGTERM after a SIGINT answers a new call that is waiting, and otherwise ends the process unless something else listens for it. This also holds when both arrive together. The call then sends the second one to the process again, so another listener of your program for that signal hears it twice.
    - Once the 50 ms are over, the signal it answered with also ends the process again, unless something listens for it.
    - To receive another signal, call it again. A new call made within the 50 ms can be answered by a repeat of the same Ctrl-C. If a second signal means something different to your program, ignore what it gets in that time.
    - If your program cleans up after the answer, call `receiveInterrupt` again at once and ignore the signals of the first 50 ms. Otherwise whatever started it can end it during the clean-up: `pnpm exec` sends its program a SIGTERM right after a Ctrl-C.
    - A repeat that arrives later than those 50 ms, for example on a very busy computer, counts as a new signal. If the program is not waiting again by then, it ends the process.
    - Neither a waiting call nor the absorbing keeps the process running.
    - `receive-failed`, with a message, means that the process could not listen.
  - `endBySignal` ends the process by the given signal, so a shell reports 130 for SIGINT and 143 for SIGTERM. Like `end`, it first delivers output already written, and it returns only when the process could not be ended, with `end-failed` and a message. It removes every listener for that signal, also that of a waiting `receiveInterrupt`.
- While `attach` runs a program, a waiting `receiveInterrupt` gets the signals too. Do not call it if the program alone should handle Ctrl-C.
- `createMemoryOwnProcess({ exitCodes: [], endCodes: [], endSignals: [], endFailed, interrupts: [] })`, from `@ai-swfactory-oss/process/memory`, ends nothing.
  - It records the codes given to `setExitCode` in `state().exitCodes`, those given to `end` in `state().endCodes` and the signals given to `endBySignal` in `state().endSignals`, in call order. `end` and `endBySignal` return the `endFailed` of the state.
  - `interrupts` lists the answers of the next calls, each as `{ kind: 'received', signal }` or `{ kind: 'receive-failed', message }`. Each `receiveInterrupt` takes the first one out of the list and returns it. With none left it waits for `interrupt`.
  - A listed answer goes to the next call at once, so a state cannot let a call wait for `interrupt` and make a later one fail. For that case, list the received signal first and the failure after it.
  - `interrupt(signal)` belongs to the memory adapter only. It answers every waiting `receiveInterrupt` with that signal and returns `{ kind: 'answered' }`. With no call waiting it returns `{ kind: 'none-waiting' }` and changes nothing: the signal is not kept for a later call.

## Licence

MIT
