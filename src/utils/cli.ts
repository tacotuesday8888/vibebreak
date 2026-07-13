import type {
	AgentOptions,
	AgentTool,
	AppCommand,
	GameId,
	WaitCommand,
} from '../types.js';
import {getGameById, games} from '../games/registry.js';

export type ParsedCommand =
	| AppCommand
	| WaitCommand
	| {
			args: string[];
			kind: 'agent';
			options: AgentOptions;
			tool: AgentTool;
	  }
	| {error?: string; kind: 'help'}
	| {kind: 'setup'};

const isAgentTool = (value: string): value is AgentTool =>
	value === 'codex' || value === 'claude';

const defaultAgentOptions: AgentOptions = {
	breakMode: 'start',
	thresholdMinutes: 25,
};

const parseAgentOptions = (
	args: string[],
): {error?: string; options: AgentOptions; toolArgs: string[]} => {
	const separatorIndex = args.indexOf('--');
	const optionArgs =
		separatorIndex === -1 ? args : args.slice(0, separatorIndex);
	const toolArgs =
		separatorIndex === -1 ? [] : args.slice(separatorIndex + 1);
	const options: AgentOptions = {...defaultAgentOptions};

	for (const option of optionArgs) {
		if (option.startsWith('--break=')) {
			const breakMode = option.slice('--break='.length);

			if (
				breakMode !== 'start' &&
				breakMode !== 'end' &&
				breakMode !== 'both' &&
				breakMode !== 'off'
			) {
				return {
					error: 'Invalid --break value. Use start, end, both, or off.',
					options,
					toolArgs,
				};
			}

			options.breakMode = breakMode;
			continue;
		}

		if (option.startsWith('--threshold=')) {
			const thresholdMinutes = Number(option.slice('--threshold='.length));

			if (!Number.isFinite(thresholdMinutes) || thresholdMinutes < 1) {
				return {
					error:
						'Invalid --threshold value. Use minutes, for example --threshold=25.',
					options,
					toolArgs,
				};
			}

			options.thresholdMinutes = thresholdMinutes;
			continue;
		}

		return {
			error: `Unknown agent option "${option}".`,
			options,
			toolArgs,
		};
	}

	return {options, toolArgs};
};

export const parseCliArgs = (args: string[]): ParsedCommand => {
	const [command, ...rest] = args;

	if (!command) {
		return {kind: 'menu'};
	}

	if (command === '--help' || command === '-h' || command === 'help') {
		return {kind: 'help'};
	}

	if (command === 'daily') {
		return {kind: 'daily'};
	}

	if (command === 'scores') {
		return {kind: 'scores'};
	}

	if (command === 'setup') {
		return {kind: 'setup'};
	}

	if (command === 'wait') {
		const separatorIndex = rest.indexOf('--');

		if (separatorIndex !== 0) {
			return {
				error: 'Missing -- separator. Try: vibebreak-arcade wait -- npm test',
				kind: 'help',
			};
		}

		const [waitCommand, ...waitArgs] = rest.slice(separatorIndex + 1);

		if (!waitCommand) {
			return {
				error: 'Missing command. Try: vibebreak-arcade wait -- npm test',
				kind: 'help',
			};
		}

		return {args: waitArgs, command: waitCommand, kind: 'wait'};
	}

	if (command === 'play') {
		const [gameId] = rest;

		if (!gameId) {
			return {
				error: 'Missing game id. Try: vibebreak-arcade play dodge',
				kind: 'help',
			};
		}

		if (!getGameById(gameId)) {
			return {
				error: `Unknown game "${gameId}". Available games: ${games
					.map(game => game.id)
					.join(', ')}`,
				kind: 'help',
			};
		}

		return {gameId: gameId as GameId, kind: 'play'};
	}

	if (command === 'agent') {
		const [tool, ...agentArgs] = rest;

		if (!tool || !isAgentTool(tool)) {
			return {
				error:
					'Missing agent tool. Try: vibebreak-arcade agent claude --break=start --',
				kind: 'help',
			};
		}

		const parsedAgentOptions = parseAgentOptions(agentArgs);

		if (parsedAgentOptions.error) {
			return {
				error: parsedAgentOptions.error,
				kind: 'help',
			};
		}

		return {
			args: parsedAgentOptions.toolArgs,
			kind: 'agent',
			options: parsedAgentOptions.options,
			tool,
		};
	}

	return {
		error: `Unknown command "${command}".`,
		kind: 'help',
	};
};

export const renderHelp = (): string => `Vibebreak

A chaotic-cozy terminal break arcade.

Usage:
  vibebreak-arcade                  Open the main menu
  vibebreak-arcade daily            Play today's break
  vibebreak-arcade play <game-id>   Play a specific game
  vibebreak-arcade scores           Show local high scores
  vibebreak-arcade wait -- <cmd>    Run a command with playable arcade wait mode
  vibebreak-arcade agent <tool> [options] -- [args]
                                    Wrap claude or codex with a break game
  vibebreak-arcade setup            Show shell alias and hook setup notes

Agent options:
  --break=start|end|both|off   When to play (default: start)
  --threshold=25               Minutes before end-of-session offer

Games:
${games.map(game => `  ${game.id.padEnd(13)} ${game.name}`).join('\n')}

Examples:
  vibebreak-arcade play deploy-dash
  vibebreak-arcade play bug-invaders
  vibebreak-arcade play lint-break
  vibebreak-arcade wait -- npm test
  vibebreak-arcade agent claude --break=start -- "fix the tests"
  vibebreak-arcade agent codex --break=both --threshold=20 --
  vibebreak-arcade setup
`;
