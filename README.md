<p align="center"><img src="assets/logo.svg" width="128" alt="port-peek logo: a ghost peeking out of a ship's porthole"></p>

# port-peek

A desktop app that shows what is listening on each port, which project it belongs to, and lets you
kill it. No more hunting for whatever is holding port 3000.

Every port is a ship in a harbour. Start a server and its ship sails in; kill it and the ship sinks.

![Killing port 5173: its ship tips over and sinks behind the list](docs/kill.webp)

It is the companion of [agent-peek](https://github.com/Driftedbucket/agent-peek), the aquarium for
Claude Code sessions.

## Install

Download the file for your system from the [latest release](https://github.com/Driftedbucket/port-peek/releases/latest).

| System | File | First start |
|---|---|---|
| Windows | `port-peek-…-win-x64.exe` | SmartScreen warns about an unknown publisher: **More info**, then **Run anyway** |
| macOS | `port-peek-…-mac-arm64.dmg` (Apple silicon) or `-mac-x64.dmg` (Intel) | Blocked at first: allow it in **System Settings > Privacy & Security** |
| Linux | `port-peek-…-linux-x86_64.AppImage` | `chmod +x` the file. Needs `lsof` |

The installers are not signed, which is why systems warn. I have only used the window itself on
Windows; on macOS and Linux the scanning and killing are covered by automated tests.

## What it does

- **Finds the project.** It looks at where the server was started, then at its command line, and takes the nearest folder with a `package.json`, `pyproject.toml`, `pom.xml`, `go.mod` or similar. It also names the stack, such as Next.js, Django or Spring Boot.
- **Answers "is 3000 free?"** Press `/` and type a port. Project, folder and program names work too.
- **Kills safely.** It first checks that the process is still the one you saw, and afterwards that the port is really free. A dev server goes at the first press; apps and databases ask for a second.
- **Catches comebacks.** When nodemon or npm restarts a server you killed, it says so and offers to stop that too.
- **Protects what you shouldn't kill.** Parts of the operating system, and Docker's port proxy, which serves all your containers.
- **Lives in the tray.** Close the window and the tray menu still lists each project's port, with **Open in browser** and **Kill**.

Nothing leaves your computer.

## Run from source

Needs Node.js 22 or newer.

```sh
git clone https://github.com/Driftedbucket/port-peek.git
cd port-peek
npm install
npm start        # your real ports
npm run demo     # a pretend machine; nothing real is touched
npm test         # includes finding and killing a real test server
npm run dist     # installer for your system, in dist/
```

## How it works

```mermaid
flowchart LR
  subgraph SYS["Operating system"]
    win["Windows<br/>PowerShell helper, Win32"]
    unix["macOS, Linux<br/>lsof, ps"]
  end
  subgraph MAIN["Main process"]
    scan["scanner"] --> build["listeners<br/>group, project, launcher"]
    build --> monitor["monitor<br/>every 2 s, 15 s in the tray"]
    monitor --> tray["tray menu"]
    kill["killer"] -- "check again" --> scan
  end
  subgraph WIN["Window"]
    list["list"]
    fleet["harbour"]
  end
  win --> scan
  unix --> scan
  monitor -- changes --> list & fleet
  list -- "kill, by id" --> kill
```

The reasons behind the main decisions, and the known gaps, are in [NOTES.md](NOTES.md).

## Trouble?

- **"Windows refused" when killing.** The process belongs to a service or another user. Run port-peek as administrator, or stop it in Services.
- **Programs show up without their project.** If a notice says PowerShell is blocked, port-peek falls back to `netstat`, which cannot see folders.
- **A port is missing.** Only TCP ports that are listening are shown, not UDP.

## Licence

[MIT](LICENSE). The Barlow typeface is under the [SIL Open Font License](src/renderer/fonts/OFL.txt).
