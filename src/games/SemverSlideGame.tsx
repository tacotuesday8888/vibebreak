import {useCallback, useEffect, useMemo, useState} from 'react';
import {GameShell} from '../components/GameShell.js';
import type {BoardCell} from '../components/GameShell.js';
import type {GameComponentProps, GameResult, InkColor} from '../types.js';
import {colors} from '../utils/theme.js';
import {
	BOARD_HEIGHT,
	BOARD_WIDTH,
	Banner,
	Direction,
	FlashKind,
	Popup,
	advanceBanner,
	advanceFlash,
	advancePopups,
	comboBannerFor,
	createBoard,
	createPopup,
	paintCell,
	pushMessage,
	shouldShake,
	useDirectionalControls,
	useFinishOnce,
} from './gameHelpers.js';
import {roleColor} from './sprites.js';

const TICK_MS = 200;
const GRID = 4;
const ORIGIN_X = 5;
const ORIGIN_Y = 3;

// Values are powers of 2; labels are semver-ish tiers.
const TILE_LABELS: Record<number, string> = {
	2: '0.1',
	4: '0.2',
	8: '0.4',
	16: '0.8',
	32: '1.0',
	64: '1.1',
	128: '2.0',
	256: 'LTS',
	512: 'GA',
};

type SlideState = {
	banner: Banner | null;
	bestCombo: number;
	bestTile: number;
	combo: number;
	elapsedMs: number;
	flash: FlashKind;
	flashTicksLeft: number;
	grid: number[][];
	merges: number;
	message: string;
	moves: number;
	nextPopupId: number;
	pendingDirection: Direction | null;
	popups: Popup[];
	prevMessage: string;
	score: number;
	tick: number;
};

const emptyGrid = (): number[][] =>
	Array.from({length: GRID}, () => Array.from({length: GRID}, () => 0));

const randomEmptyCell = (grid: number[][]): {x: number; y: number} | null => {
	const open: Array<{x: number; y: number}> = [];
	for (let y = 0; y < GRID; y += 1) {
		for (let x = 0; x < GRID; x += 1) {
			if (grid[y]![x] === 0) {
				open.push({x, y});
			}
		}
	}

	if (open.length === 0) {
		return null;
	}

	return open[Math.floor(Math.random() * open.length)]!;
};

const spawnTile = (grid: number[][]): number[][] => {
	const next = grid.map(row => [...row]);
	const cell = randomEmptyCell(next);
	if (!cell) {
		return next;
	}

	next[cell.y]![cell.x] = Math.random() > 0.9 ? 4 : 2;
	return next;
};

const initialGrid = (): number[][] => spawnTile(spawnTile(emptyGrid()));

const initialState = (): SlideState => ({
	banner: null,
	bestCombo: 0,
	bestTile: 2,
	combo: 0,
	elapsedMs: 0,
	flash: null,
	flashTicksLeft: 0,
	grid: initialGrid(),
	merges: 0,
	message: 'Slide versions. Merge toward LTS.',
	moves: 0,
	nextPopupId: 1,
	pendingDirection: null,
	popups: [],
	prevMessage: '',
	score: 0,
	tick: 0,
});

const finishMessage = (score: number, bestTile: number): string => {
	if (bestTile >= 256) {
		return 'LTS achieved. The release train bows.';
	}

	if (score < 40) {
		return 'Still on 0.x energy. Keep merging.';
	}

	return 'Nice version climb. Changelog looks spicy.';
};

const tileColor = (value: number): InkColor => {
	if (value >= 256) {
		return colors.accent;
	}

	if (value >= 64) {
		return colors.brand;
	}

	if (value >= 16) {
		return colors.saved;
	}

	if (value >= 4) {
		return colors.brandAlt;
	}

	return colors.text;
};

const slideLine = (
	line: number[],
): {line: number[]; gained: number; merges: number} => {
	const filtered = line.filter(value => value !== 0);
	const result: number[] = [];
	let gained = 0;
	let merges = 0;
	let index = 0;

	while (index < filtered.length) {
		const current = filtered[index]!;
		const next = filtered[index + 1];

		if (next !== undefined && next === current) {
			const merged = current * 2;
			result.push(merged);
			gained += merged;
			merges += 1;
			index += 2;
		} else {
			result.push(current);
			index += 1;
		}
	}

	while (result.length < GRID) {
		result.push(0);
	}

	return {line: result, gained, merges};
};

const gridsEqual = (a: number[][], b: number[][]): boolean => {
	for (let y = 0; y < GRID; y += 1) {
		for (let x = 0; x < GRID; x += 1) {
			if (a[y]![x] !== b[y]![x]) {
				return false;
			}
		}
	}

	return true;
};

const applyMove = (
	grid: number[][],
	direction: Direction,
): {grid: number[][]; gained: number; merges: number; moved: boolean} => {
	const next = emptyGrid();
	let gained = 0;
	let merges = 0;

	if (direction === 'left' || direction === 'right') {
		for (let y = 0; y < GRID; y += 1) {
			const row = [...grid[y]!];
			const line = direction === 'left' ? row : row.reverse();
			const slid = slideLine(line);
			const final =
				direction === 'left' ? slid.line : [...slid.line].reverse();
			next[y] = final;
			gained += slid.gained;
			merges += slid.merges;
		}
	} else {
		for (let x = 0; x < GRID; x += 1) {
			const col = grid.map(row => row[x]!);
			const line = direction === 'up' ? col : col.reverse();
			const slid = slideLine(line);
			const final =
				direction === 'up' ? slid.line : [...slid.line].reverse();
			for (let y = 0; y < GRID; y += 1) {
				next[y]![x] = final[y]!;
			}
			gained += slid.gained;
			merges += slid.merges;
		}
	}

	return {
		grid: next,
		gained,
		merges,
		moved: !gridsEqual(grid, next),
	};
};

const canMove = (grid: number[][]): boolean => {
	for (const direction of ['up', 'down', 'left', 'right'] as Direction[]) {
		if (applyMove(grid, direction).moved) {
			return true;
		}
	}

	return false;
};

const maxTile = (grid: number[][]): number => {
	let best = 0;
	for (const row of grid) {
		for (const value of row) {
			best = Math.max(best, value);
		}
	}

	return best;
};

const buildBoard = (state: SlideState): BoardCell[][] => {
	const board = createBoard();

	// Frame
	for (let y = 0; y < GRID + 2; y += 1) {
		for (let x = 0; x < GRID + 2; x += 1) {
			const px = ORIGIN_X - 1 + x;
			const py = ORIGIN_Y - 1 + y;
			if (y === 0 || y === GRID + 1 || x === 0 || x === GRID + 1) {
				paintCell(board, {x: px, y: py}, '░', roleColor('structure'));
			}
		}
	}

	for (let y = 0; y < GRID; y += 1) {
		for (let x = 0; x < GRID; x += 1) {
			const value = state.grid[y]![x]!;
			const px = ORIGIN_X + x;
			const py = ORIGIN_Y + y;
			if (value === 0) {
				paintCell(board, {x: px, y: py}, '·', colors.blue);
			} else {
				paintCell(
					board,
					{x: px, y: py},
					TILE_LABELS[value] ?? String(value),
					tileColor(value),
				);
			}
		}
	}

	// Fill rest of board with soft scan so frame stands out
	for (let y = 0; y < BOARD_HEIGHT; y += 1) {
		for (let x = 0; x < BOARD_WIDTH; x += 1) {
			if (board[y]![x]!.label === ' ') {
				// leave empty — shell blank/scan handles atmosphere
			}
		}
	}

	for (const popup of state.popups) {
		paintCell(
			board,
			popup,
			popup.text,
			popup.kind === 'good' ? colors.accent : colors.failed,
		);
	}

	return board;
};

export const SemverSlideGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<SlideState>(() => initialState());

	const onDirection = useCallback((direction: Direction) => {
		setState(current => ({...current, pendingDirection: direction}));
	}, []);

	useDirectionalControls(onDirection, onExit);

	useEffect(() => {
		const timer = setInterval(() => {
			setState(current => {
				if (current.elapsedMs >= definition.durationSeconds * 1000) {
					return current;
				}

				const elapsedMs = Math.min(
					current.elapsedMs + TICK_MS,
					definition.durationSeconds * 1000,
				);
				const tick = current.tick + 1;
				let banner = advanceBanner(current.banner);
				let bestCombo = current.bestCombo;
				let bestTile = current.bestTile;
				let combo = current.combo;
				let grid = current.grid;
				let merges = current.merges;
				let message = current.message;
				let moves = current.moves;
				let nextPopupId = current.nextPopupId;
				let score = current.score;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];
				let pendingDirection = current.pendingDirection;

				if (pendingDirection) {
					const result = applyMove(grid, pendingDirection);
					pendingDirection = null;

					if (result.moved) {
						grid = spawnTile(result.grid);
						moves += 1;
						merges += result.merges;
						score += result.gained;
						bestTile = Math.max(bestTile, maxTile(grid));

						if (result.merges > 0) {
							const nextCombo = combo + result.merges;
							combo = nextCombo;
							bestCombo = Math.max(bestCombo, combo);
							message = `+${result.gained} merged ${result.merges} version${result.merges > 1 ? 's' : ''}.`;
							banner = comboBannerFor(current.combo, combo) ?? banner;
							newFlash = 'good';
							newPopups.push(
								createPopup(
									nextPopupId,
									result.gained,
									ORIGIN_X + 1,
									'good',
									ORIGIN_Y,
								),
							);
							nextPopupId += 1;
						} else {
							combo = 0;
							message = 'Slid. No merge that turn.';
						}

						if (!canMove(grid)) {
							const delta = -4;
							score += delta;
							message = `${delta} board locked — reshuffling versions.`;
							newFlash = 'bad';
							newPopups.push(
								createPopup(nextPopupId, delta, ORIGIN_X + 1, 'bad', ORIGIN_Y),
							);
							nextPopupId += 1;
							grid = initialGrid();
							combo = 0;
						}
					}
				}

				// Idle tick points for existing high tiles
				if (tick % 5 === 0) {
					score += Math.floor(Math.log2(Math.max(2, bestTile)));
				}

				const popups = [...advancePopups(current.popups), ...newPopups];
				const {flash, flashTicksLeft} = advanceFlash(
					current.flash,
					current.flashTicksLeft,
					newFlash,
				);
				const log = pushMessage(
					{message: current.message, prevMessage: current.prevMessage},
					message,
				);

				return {
					banner,
					bestCombo,
					bestTile,
					combo,
					elapsedMs,
					flash,
					flashTicksLeft,
					grid,
					merges,
					message: log.message,
					moves,
					nextPopupId,
					pendingDirection,
					popups,
					prevMessage: log.prevMessage,
					score,
					tick,
				};
			});
		}, TICK_MS);

		return () => {
			clearInterval(timer);
		};
	}, [definition.durationSeconds]);

	const result: GameResult = useMemo(
		() => ({
			gameId: definition.id,
			gameName: definition.name,
			message: finishMessage(state.score, state.bestTile),
			score: state.score,
			stats: [
				{label: 'Merges', value: state.merges},
				{label: 'Moves', value: state.moves},
				{label: 'Top', value: TILE_LABELS[state.bestTile] ?? state.bestTile},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.bestTile,
			state.merges,
			state.moves,
			state.score,
		],
	);

	useFinishOnce(
		state.elapsedMs >= definition.durationSeconds * 1000,
		result,
		onFinish,
	);

	const board = useMemo(() => buildBoard(state), [state]);

	return (
		<GameShell
			accent={definition.accent}
			banner={state.banner}
			bestScore={bestScore}
			board={board}
			combo={state.combo}
			controls={definition.controls}
			durationSeconds={definition.durationSeconds}
			elapsedMs={state.elapsedMs}
			emptyStyle="scan"
			flavor="merge twins · chase LTS · don't brick the board"
			flash={state.flash}
			message={state.message}
			objective={definition.objective}
			prevMessage={state.prevMessage}
			score={state.score}
			shake={shouldShake(state.flash, state.flashTicksLeft)}
			status={[
				{label: 'Merges', value: state.merges},
				{label: 'Top', value: TILE_LABELS[state.bestTile] ?? state.bestTile},
				{label: 'Moves', value: state.moves},
			]}
			title={definition.name}
		/>
	);
};
