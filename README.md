# Vibebreak

<p align="center">
  <img src="assets/vibebreak-banner.svg" alt="VIBEBREAK terminal banner" width="100%">
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/vibebreak-arcade"><img alt="npm version" src="https://img.shields.io/npm/v/vibebreak-arcade?label=npm&color=F15BFF"></a>
  <a href="https://github.com/tacotuesday8888/vibebreak/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/tacotuesday8888/vibebreak/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-FFE45E"></a>
  <img alt="Node.js 22+" src="https://img.shields.io/badge/node-%3E%3D22-5DF4FF">
</p>

Vibebreak is a chaotic-cozy terminal break arcade built with Node.js, TypeScript, Ink, and React. It gives you short 45-second mini-games for tiny brain resets, with local high scores and no backend, login, cloud service, AI, payments, analytics, or telemetry.

The npm package is [`vibebreak-arcade`](https://www.npmjs.com/package/vibebreak-arcade). The unscoped `vibebreak` package name is already taken by an unrelated project.

## Preview

<p align="center">
  <img src="assets/menu-preview.svg" alt="Vibebreak main menu preview" width="49%">
  <img src="assets/gameplay-preview.svg" alt="Vibebreak gameplay preview" width="49%">
</p>

## Quick Start

Run without installing:

```bash
npx --yes vibebreak-arcade@latest
```

Jump straight into Today's Break:

```bash
npx --yes vibebreak-arcade@latest daily
```

Make a command wait more fun:

```bash
npx --yes vibebreak-arcade@latest wait -- npm test
```

Start Claude or Codex with a break game first:

```bash
npx --yes vibebreak-arcade@latest agent claude --break=start -- "fix the flaky test"
npx --yes vibebreak-arcade@latest agent codex --break=start --
```

Vibebreak requires Node.js 22 or newer because it uses Ink 7.

## Install

Install globally if you want the command available everywhere:

```bash
npm install --global vibebreak-arcade
```

Then run:

```bash
vibebreak-arcade
vibebreak-arcade daily
vibebreak-arcade play snake-bytes
vibebreak-arcade wait -- npm test
vibebreak-arcade agent claude --break=start --
vibebreak-arcade setup
vibebreak-arcade scores
```

Prefer a shorter command? Add an alias to your shell config:

```bash
alias vibebreak='vibebreak-arcade'
```

## Games

Each round is short, keyboard-simple, coding-themed, and built for quick replay.

| Game | ID | Inspired by | Objective |
| --- | --- | --- | --- |
| Dodge the Bugs | `dodge` | Falling dodger | Dodge falling bugs and collect near-miss style points. |
| Commit Catch | `commit-catch` | Catcher | Catch `✓`, `+`, and `☕`; avoid `🐛` and `!`. |
| Stack Trace Sprint | `stack-sprint` | Lane runner | Grab `FIX` tokens and sidestep noisy `ERR` blocks. |
| Snake Bytes | `snake-bytes` | Snake | Steer a growing byte trail, snack cleanly, and avoid tangles. |
| Flap Fix | `flap-fix` | Flappy Bird | Tap through deploy pipes and grab mid-flight patches. |
| Maze Munch | `maze-munch` | Pac-Man | Clear dots, sip coffee, and turn bugs into bonus points. |
| Bit Stack | `bit-stack` | Tetris | Stack tiny blocks, clear rows, and avoid overflow. |
| Deploy Dash | `deploy-dash` | Chrome Dino | Sprint the deploy rails, jump bugs, duck clouds. |
| Bug Invaders | `bug-invaders` | Space Invaders | Squash marching production bugs before they land. |
| Lint Break | `lint-break` | Breakout | Clear lint / TODO bricks with a bouncing fix. |
| PR Crossing | `pr-crossing` | Frogger | Cross review traffic and reach the merge line. |
| Hotfix | `hotfix` | Whack-a-mole | Squash bugs on a grid before they escalate. |
| Packet Pong | `packet-pong` | Pong | Volley the API packet against prod. |
| Dep Asteroids | `dep-asteroids` | Asteroids | Blast dependency rocks before they crater the ship. |
| Semver Slide | `semver-slide` | 2048 | Merge version tiles toward LTS. |
| Todo Sweeper | `todo-sweeper` | Minesweeper | Reveal safe cells; flag hidden bugs. |
| Crate Commit | `crate-commit` | Sokoban | Push commit crates onto review pads. |
| Echo Sequence | `echo-sequence` | Simon | Watch the failing path, then echo it. |
| Git Cycle | `git-cycle` | Tron | Ride neon history trails; force the rival to crash. |
| Pipeline | `pipeline` | Pipe Mania | Connect git to prod before the flow leaks. |

Run a specific game:

```bash
vibebreak-arcade play packet-pong
vibebreak-arcade play dep-asteroids
vibebreak-arcade play semver-slide
vibebreak-arcade play todo-sweeper
vibebreak-arcade play crate-commit
vibebreak-arcade play echo-sequence
vibebreak-arcade play git-cycle
vibebreak-arcade play pipeline
```

## Commands

The commands below assume you installed Vibebreak globally with `npm install --global vibebreak-arcade`. If you have not installed it, replace `vibebreak-arcade` with `npx --yes vibebreak-arcade@latest`.

```bash
vibebreak-arcade
vibebreak-arcade daily
vibebreak-arcade play <game-id>
vibebreak-arcade wait -- <command>
vibebreak-arcade agent <claude|codex> [options] -- [args]
vibebreak-arcade setup
vibebreak-arcade scores
```

Examples:

```bash
vibebreak-arcade play commit-catch
vibebreak-arcade play maze-munch
vibebreak-arcade wait -- npm test
vibebreak-arcade wait -- npm run build
vibebreak-arcade agent claude --break=start -- "fix the tests"
vibebreak-arcade agent codex --break=both --threshold=20 --
vibebreak-arcade setup
```

`daily` chooses the same game for the same local calendar date, so Today's Break rotates without needing the internet.

`wait --` runs a non-interactive command while Vibebreak shows a playable three-lane runner beside recent output lines. Dodge `#`, collect `$`, grab shield `+` pickups, and keep moving while tests, builds, installs, lint, or typecheck commands run. Vibebreak exits with the command's real status code, so a failing test command still fails. Interactive commands such as shells, editors, and prompts are out of scope for this first version.

## Claude & Codex auto-breaks

Vibebreak can wrap Claude Code CLI and Codex CLI so a short break game starts before (or after) your agent session.

```bash
vibebreak-arcade agent claude --break=start -- "build the feature"
vibebreak-arcade agent codex --break=end --threshold=25 --
vibebreak-arcade agent claude --break=both --threshold=15 -- "fix the tests"
vibebreak-arcade agent codex --break=off -- --help
```

Break options:

- `--break=start` plays Today's Break before the tool opens (**default**)
- `--break=end` offers Today's Break after a long session
- `--break=both` does both
- `--break=off` runs the wrapped tool without game prompts
- `--threshold=25` controls the end-of-session prompt time in minutes

Nothing is installed automatically. Your normal `codex` and `claude` commands stay untouched unless you add aliases yourself.

Print copy-paste alias and optional hook notes:

```bash
vibebreak-arcade setup
```

Example aliases for `~/.zshrc`:

```bash
alias codex='vibebreak-arcade agent codex --break=start --'
alias claude='vibebreak-arcade agent claude --break=start --'
```

### What “popup in every terminal” can and cannot mean

A single terminal cannot comfortably run an interactive coding agent and an interactive game at the same time. Vibebreak supports:

1. **Agent wrapper** — play, then start Claude/Codex (best default)
2. **Second pane/window** — run `vibebreak-arcade daily` beside your agent
3. **Optional hooks** — spawn a *new* terminal window on prompt submit (see `setup`)
4. **Wait mode** — play while non-interactive builds/tests run

It does not inject a full-screen game into every already-open terminal on your machine.

## Controls

- Move: `W`/`A`/`S`/`D` or arrow keys, depending on the game
- Wait mode: `W`/`S`, `A`/`D`, or arrows switch rails; `Ctrl-C` cancels the wrapped command
- Flap / jump: `Space`, `W`, or up arrow in Flap Fix and Deploy Dash
- Duck: `S` or down arrow in Deploy Dash
- Fire / squash: `Space` or Enter in Bug Invaders and Hotfix
- Rotate/drop: `W`/up and `S`/down in Bit Stack
- Menus: arrow keys or `W`/`S`, then `Enter`
- Replay: `Enter` or `R`
- Quit/back: `Q` or `Esc`

## Local Scores

High scores are saved locally at:

```text
~/.vibebreak/scores.json
```

If Vibebreak cannot write that file, the game still works and keeps the score for the current session only.

## From Source

Clone the repo, install dependencies, and run:

```bash
git clone https://github.com/tacotuesday8888/vibebreak.git
cd vibebreak
npm install
npm start
```

Useful development commands:

```bash
npm run dev
npm run build
npm test
```

Optional Bun convenience scripts are available if you already use Bun:

```bash
npm run bun:start
npm run bun:daily
```

Node remains the default runtime.

## Terminal Compatibility

Vibebreak uses [Ink](https://github.com/vadimdemedes/ink) and needs an interactive TTY. It works in standard terminals such as macOS Terminal, iTerm2, Windows Terminal, GNOME Terminal, kitty, and alacritty. Some sandboxes and CI runners do not provide a real TTY and will not start the interactive menu.

In non-interactive environments, `wait --` skips the arcade UI and runs the command normally while preserving the command's exit status. The agent wrapper also skips games when stdin/stdout are not a TTY.

Emoji rendering depends on your terminal font. If `🐛` or `☕` look misaligned, try a font with full emoji support such as JetBrains Mono, Fira Code, or your platform's default monospace.

## Project Status

- Latest stable npm release: `vibebreak-arcade@0.5.0`
- Release history: [CHANGELOG.md](CHANGELOG.md)
- CI: `npm test` and `npm pack --dry-run`
- License: MIT

## Roadmap

- More gameplay balancing
- A short in-app help screen
- Local score import/export
- More workflow integrations if wait mode and agent wraps keep feeling useful
- Optional plain-text mode for terminals with limited emoji support

## Contributing

Contributions are welcome. Keep the project small, local-first, beginner-friendly, and focused on being a fun CLI break game.

Good first contributions include bug fixes, README improvements, small gameplay tweaks, accessibility improvements, and new mini-game ideas.

Before opening a pull request, run:

```bash
npm test
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full contribution guide.

## License

Vibebreak is released under the [MIT License](LICENSE).
