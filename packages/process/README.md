# @ai-swfactory-oss/process

The process port: an invocation in, an execution out, with file changes returned. Its memory adapter answers from a lookup table that ignores the program's location, and its generator records entries from a real adapter.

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

## The calling process's own exit code

`OwnProcess` is a separate port for the process that is running, with one operation: `setExitCode(code)`. `Process` only runs other programs.

- An `ExitCode` is an integer from 0 to 255. `EXIT_SUCCESS` is 0 and `EXIT_FAILURE` is 1. `exitCodeOf(value)` returns a `Result`: any such code as its value, or the error `invalid-exit-code` with the refused number.
- `createNodeOwnProcess()`, from `@ai-swfactory-oss/process/node`, sets `process.exitCode`. It never ends the process, which still ends on its own once its work is done. The last code set is the one reported.
- `createMemoryOwnProcess({ exitCodes: [] })`, from `@ai-swfactory-oss/process/memory`, records every code in `state().exitCodes`, in call order.

## Licence

MIT
