export const renderSetup = (): string => `Vibebreak optional setup

Vibebreak does not change your shell by itself. Pick what fits your workflow.

────────────────────────────────────────
1) Shell aliases (recommended)
────────────────────────────────────────

Install once:

  npm install --global vibebreak-arcade

Add to ~/.zshrc (or ~/.bashrc):

  alias codex='vibebreak-arcade agent codex --break=start --'
  alias claude='vibebreak-arcade agent claude --break=start --'

Then reload:

  source ~/.zshrc

After that, "claude ..." or "codex ..." plays Today's Break first, then starts
the coding agent. Default break mode is start (play immediately).

Useful variants:

  alias claude='vibebreak-arcade agent claude --break=both --threshold=20 --'
  alias codex='vibebreak-arcade agent codex --break=end --threshold=25 --'
  alias claude='vibebreak-arcade agent claude --break=off --'

Break options:
  --break=start   Play Today's Break before the agent (default)
  --break=end     Offer a break after a long session
  --break=both    Both of the above
  --break=off     Just run the agent
  --threshold=25  Minutes before an end-of-session offer

────────────────────────────────────────
2) Side-by-side "popup" terminal
────────────────────────────────────────

One terminal cannot run an interactive agent and an interactive game at once.
For a real popup feel, open a second pane/window:

  vibebreak-arcade daily
  vibebreak-arcade              # full menu
  vibebreak-arcade play hotfix

macOS example (new Terminal window):

  osascript -e 'tell application "Terminal" to do script "vibebreak-arcade daily"'

────────────────────────────────────────
3) Claude Code hook (optional popup)
────────────────────────────────────────

Claude Code can run a command when you submit a prompt. Do NOT run the arcade
inside Claude's own stdin (hooks receive JSON). Spawn a second window instead.

Example ~/.claude/settings.json fragment:

  {
    "hooks": {
      "UserPromptSubmit": [
        {
          "hooks": [
            {
              "type": "command",
              "command": "bash -lc 'if command -v osascript >/dev/null; then osascript -e '\\''tell application \"Terminal\" to do script \"vibebreak-arcade daily\"'\\''; elif command -v x-terminal-emulator >/dev/null; then x-terminal-emulator -e vibebreak-arcade daily &; fi'"
            }
          ]
        }
      ]
    }
  }

Prefer the agent wrapper if hooks feel noisy. Hooks are opt-in and may need
trust / timeout tweaks depending on your Claude Code version.

────────────────────────────────────────
4) Codex (wrapper first)
────────────────────────────────────────

Supported path:

  vibebreak-arcade agent codex --break=start --

Codex hooks (when enabled in your Codex version) can spawn a second terminal
the same way as Claude. Treat that as experimental; the agent wrapper is the
stable integration.

────────────────────────────────────────
5) Wait mode for builds
────────────────────────────────────────

  vibebreak-arcade wait -- npm test
  vibebreak-arcade wait -- npm run build

Plays a mini runner while a non-interactive command runs, then exits with that
command's real status code.
`;
