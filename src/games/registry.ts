import type {GameDefinition, GameId} from '../types.js';
import {BitStackGame} from './BitStackGame.js';
import {BugInvadersGame} from './BugInvadersGame.js';
import {CommitCatchGame} from './CommitCatchGame.js';
import {DeployDashGame} from './DeployDashGame.js';
import {DodgeGame} from './DodgeGame.js';
import {FlapFixGame} from './FlapFixGame.js';
import {HotfixGame} from './HotfixGame.js';
import {LintBreakGame} from './LintBreakGame.js';
import {MazeMunchGame} from './MazeMunchGame.js';
import {PrCrossingGame} from './PrCrossingGame.js';
import {SnakeBytesGame} from './SnakeBytesGame.js';
import {StackSprintGame} from './StackSprintGame.js';
import {colors} from '../utils/theme.js';

export const games: GameDefinition[] = [
	{
		accent: colors.saved,
		component: DodgeGame,
		controls: 'A/D or arrows move · near misses score more · Q back',
		description: 'Slide away from bugs, chain dodges, and flirt with danger.',
		durationSeconds: 45,
		id: 'dodge',
		icon: '🐛',
		name: 'Dodge the Bugs',
		objective: 'Stay loose, dodge falling bugs, and collect near-miss style points.',
	},
	{
		accent: colors.brandAlt,
		component: CommitCatchGame,
		controls: 'A/D or arrows move · catch ✓ + ☕ · avoid 🐛 ! · Q back',
		description: 'Catch good commits, keep a streak, avoid spicy diffs.',
		durationSeconds: 45,
		id: 'commit-catch',
		icon: '✓',
		name: 'Commit Catch',
		objective: 'Catch useful tokens and leave the suspicious ones alone.',
	},
	{
		accent: colors.brand,
		component: StackSprintGame,
		controls: 'A/D or arrows move · grab FIX · dodge ERR · chain combos · Q back',
		description: 'Grab tiny fixes and sidestep errors as the trace speeds up.',
		durationSeconds: 45,
		id: 'stack-sprint',
		icon: '!',
		name: 'Stack Trace Sprint',
		objective: 'Grab FIX tokens and sidestep noisy ERR blocks.',
	},
	{
		accent: colors.saved,
		component: SnakeBytesGame,
		controls: 'WASD or arrows steer · eat + ☕ · avoid walls/self · Q back',
		description: 'A tiny command trail that grows when it snacks.',
		durationSeconds: 45,
		id: 'snake-bytes',
		icon: '@',
		name: 'Snake Bytes',
		objective: 'Steer the byte trail, snack cleanly, and avoid tangling yourself.',
	},
	{
		accent: colors.brandAlt,
		component: FlapFixGame,
		controls: 'Space/W/↑ flap · pass gaps · catch FIX · Q back',
		description: 'Tap through deploy pipes without clipping the build.',
		durationSeconds: 45,
		id: 'flap-fix',
		icon: '>',
		name: 'Flap Fix',
		objective: 'Keep the fix airborne through gaps and grab mid-flight patches.',
	},
	{
		accent: colors.accent,
		component: MazeMunchGame,
		controls: 'WASD or arrows move · eat dots/☕ · dodge bugs · Q back',
		description: 'Munch through a tiny maze and caffeinate into bug-chomp mode.',
		durationSeconds: 45,
		id: 'maze-munch',
		icon: '@',
		name: 'Maze Munch',
		objective: 'Clear dots, sip coffee, and turn bugs into bonus points.',
	},
	{
		accent: colors.purple,
		component: BitStackGame,
		controls: 'A/D move · W/↑ rotate · S/↓ drop · clear rows · Q back',
		description: 'A compact falling-block stacker for terminal breaks.',
		durationSeconds: 45,
		id: 'bit-stack',
		icon: '[]',
		name: 'Bit Stack',
		objective: 'Stack tiny blocks, clear rows, and avoid overflow.',
	},
	{
		accent: colors.saved,
		component: DeployDashGame,
		controls: 'Space/W/↑ jump · S/↓ duck · collect ✓ ☕ · Q back',
		description: 'Auto-run the deploy rails. Jump bugs, duck cloud alerts.',
		durationSeconds: 45,
		id: 'deploy-dash',
		icon: '>',
		name: 'Deploy Dash',
		objective: 'Sprint right, jump CI failures, duck clouds, grab green checks.',
	},
	{
		accent: colors.failed,
		component: BugInvadersGame,
		controls: 'A/D or arrows move · Space fire · Q back',
		description: 'Shoot marching production bugs before they land.',
		durationSeconds: 45,
		id: 'bug-invaders',
		icon: '*',
		name: 'Bug Invaders',
		objective: 'Squash bug waves and stop leaks from reaching your terminal.',
	},
	{
		accent: colors.accent,
		component: LintBreakGame,
		controls: 'A/D or arrows move paddle · Q back',
		description: 'Bounce a tiny fix through a wall of lint and TODOs.',
		durationSeconds: 45,
		id: 'lint-break',
		icon: '=',
		name: 'Lint Break',
		objective: 'Clear lint bricks with the paddle and keep the fix in play.',
	},
	{
		accent: colors.brand,
		component: PrCrossingGame,
		controls: 'WASD or arrows move · reach merge green · Q back',
		description: 'Frogger across review traffic toward the merge line.',
		durationSeconds: 45,
		id: 'pr-crossing',
		icon: '@',
		name: 'PR Crossing',
		objective: 'Cross review lanes, sip coffee pads, and land the merge.',
	},
	{
		accent: colors.brandAlt,
		component: HotfixGame,
		controls: 'WASD or arrows move · Space/Enter squash · Q back',
		description: 'Whack bugs before they escalate into full incidents.',
		durationSeconds: 45,
		id: 'hotfix',
		icon: '!',
		name: 'Hotfix',
		objective: 'Squash 🐛 and ERR on the grid. Avoid green-check decoys.',
	},
];

export const getGameById = (gameId: string): GameDefinition | undefined =>
	games.find(game => game.id === (gameId as GameId));
