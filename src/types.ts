import type {ReactNode} from 'react';

export type GameId =
	| 'bit-stack'
	| 'bug-invaders'
	| 'commit-catch'
	| 'crate-commit'
	| 'dep-asteroids'
	| 'deploy-dash'
	| 'dodge'
	| 'echo-sequence'
	| 'flap-fix'
	| 'git-cycle'
	| 'hotfix'
	| 'lint-break'
	| 'maze-munch'
	| 'packet-pong'
	| 'pipeline'
	| 'pr-crossing'
	| 'semver-slide'
	| 'snake-bytes'
	| 'stack-sprint'
	| 'todo-sweeper';

export type InkColor =
	| 'blue'
	| 'cyan'
	| 'green'
	| 'magenta'
	| 'red'
	| 'white'
	| 'yellow'
	| `#${string}`;

export type GameMode = 'daily' | 'selected' | 'direct';

export type ScoreEntry = {
	gameId: GameId;
	gameName: string;
	mode: GameMode;
	playedAt: string;
	score: number;
};

export type ScoreWriteResult = {
	error?: string;
	saved: boolean;
	scores: ScoreEntry[];
};

export type GameResult = {
	gameId: GameId;
	gameName: string;
	message: string;
	score: number;
	stats: Array<{
		label: string;
		value: string | number;
	}>;
};

export type GameComponentProps = {
	bestScore?: number;
	definition: GameDefinition;
	onExit: () => void;
	onFinish: (result: GameResult) => void;
};

export type GameDefinition = {
	accent: InkColor;
	component: (props: GameComponentProps) => ReactNode;
	controls: string;
	description: string;
	durationSeconds: number;
	id: GameId;
	icon: string;
	name: string;
	objective: string;
};

export type AppCommand =
	| {kind: 'menu'}
	| {kind: 'daily'}
	| {gameId: GameId; kind: 'play'}
	| {kind: 'scores'};

export type WaitCommand = {
	args: string[];
	command: string;
	kind: 'wait';
};

export type AgentTool = 'claude' | 'codex';

export type AgentBreakMode = 'both' | 'end' | 'off' | 'start';

export type AgentOptions = {
	breakMode: AgentBreakMode;
	thresholdMinutes: number;
};
