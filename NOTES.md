# Notes: decisions and why

- **Harbour theme.** [agent-peek](https://github.com/Driftedbucket/agent-peek) is an aquarium, so this is the harbour above it. The logo is the same ghost in a porthole. The scene is decoration: everything in it is also in the list.
- **Stack.** Electron with plain HTML, CSS and JavaScript, no runtime dependencies, tests on Node's own runner. Same as agent-peek.
- **PowerShell helper on Windows.** No Windows command reports another process's working directory, which is the best clue to its project. The helper reads it with Win32 calls. A native Node module could do it too, but would be a runtime dependency with a binary per platform. Compiling takes about a second, so one helper stays running and each scan is then quick.
- **The helper is unpacked from app.asar** (`asarUnpack`), because PowerShell cannot read inside the archive.
- **Home folder is never a project.** A stray `.git` or `package.json` there would claim every process.
- **Project name is the folder name**, not `name` in package.json, which is often still the template's.
- **Kill verifies first.** pids are reused, so pid, start time and name must all match a fresh scan. Protection is checked in the main process, not only in the window.
- **Kill is forceful on Windows.** Console programs there cannot be asked to stop from outside, so `taskkill /T /F` it is. macOS and Linux get SIGTERM, then SIGKILL after two seconds.
- **Only known launchers are offered** when a server comes back. Walking further up would reach your terminal or editor.
- **Docker is protected.** The process holding a container's port is Docker's own proxy. Killing it would hit every container.
- **The water rests.** Measured live on an 8-thread laptop, the moving harbour costs 20 to 29% of one core, mostly GPU process. After 20 seconds without focus the endless motion pauses and that drops to about 1%.

## Known gaps

- UDP ports are not listed.
- Container names are not shown, only "Docker".
- Servers inside WSL show up as "WSL", without their project.
- Services and other users' processes need port-peek to run as administrator (or root).
- The macOS and Linux scanners are tested on GitHub's machines; the window itself has only been used on Windows.
