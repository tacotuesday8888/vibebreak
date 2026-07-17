import {useCallback, useEffect, useMemo, useState} from 'react';
import {useInput} from 'ink';
import {GameShell} from '../components/GameShell.js';
import type {BoardCell} from '../components/GameShell.js';
import type {GameComponentProps, GameResult} from '../types.js';
import {colors} from '../utils/theme.js';
import {
	BOARD_HEIGHT,
	BOARD_WIDTH,
	Banner,
	Direction,
	FlashKind,
	Point,
	Popup,
	advanceBanner,
	advanceFlash,
	advancePopups,
	comboBannerFor,
	comboBonus,
	createBoard,
	createPopup,
	paintCell,
	pointKey,
	pushMessage,
	shouldShake,
	useFinishOnce,
} from './gameHelpers.js';
import {glyphs, roleColor} from './sprites.js';

const TICK_MS = 180;
const GRID_W = 10;
const GRID_H = 8;
const ORIGIN_X = 4;
const ORIGIN_Y = 2;
const MINE_COUNT = 12;

type Cell = {
	flagged: boolean;
	mine: boolean;
	neighbor: number;
	revealed: boolean;
};

type SweeperState = {
	banner: Banner | null;
	bestCombo: number;
	cells: Cell[][];
	clears: number;
	combo: number;
	cursor: Point;
	elapsedMs: number;
	flags: number;
	flash: FlashKind;
	flashTicksLeft: number;
	message: string;
	minesHit: number;
	nextPopupId: number;
	popups: Popup[];
	prevMessage: string;
	revealed: number;
	score: number;
	tick: number;
};

const inGrid = (x: number, y: number): boolean =>
	x >= 0 && x < GRID_W && y >= 0 && y < GRID_H;

const neighbors = (x: number, y: number): Point[] => {
	const points: Point[] = [];
	for (let dy = -1; dy <= 1; dy += 1) {
		for (let dx = -1; dx <= 1; dx += 1) {
			if (dx === 0 && dy === 0) {
				continue;
			}

			const nx = x + dx;
			const ny = y + dy;
			if (inGrid(nx, ny)) {
				points.push({x: nx, y: ny});
			}
		}
	}

	return points;
};

const buildCells = (): Cell[][] => {
	const cells: Cell[][] = Array.from({length: GRID_H}, () =>
		Array.from({length: GRID_W}, () => ({
			flagged: false,
			mine: false,
			neighbor: 0,
			revealed: false,
		})),
	);

	let placed = 0;
	while (placed < MINE_COUNT) {
		const x = Math.floor(Math.random() * GRID_W);
		const y = Math.floor(Math.random() * GRID_H);
		if (!cells[y]![x]!.mine) {
			cells[y]![x]!.mine = true;
			placed += 1;
		}
	}

	for (let y = 0; y < GRID_H; y += 1) {
		for (let x = 0; x < GRID_W; x += 1) {
			if (cells[y]![x]!.mine) {
				continue;
			}

			cells[y]![x]!.neighbor = neighbors(x, y).filter(
				point => cells[point.y]![point.x]!.mine,
			).length;
		}
	}

	return cells;
};

const cloneCells = (cells: Cell[][]): Cell[][] =>
	cells.map(row => row.map(cell => ({...cell})));

const floodReveal = (
	cells: Cell[][],
	startX: number,
	startY: number,
): {cells: Cell[][]; count: number} => {
	const next = cloneCells(cells);
	const stack: Point[] = [{x: startX, y: startY}];
	const seen = new Set<string>();
	let count = 0;

	while (stack.length > 0) {
		const point = stack.pop()!;
		const key = pointKey(point);
		if (seen.has(key) || !inGrid(point.x, point.y)) {
			continue;
		}

		seen.add(key);
		const cell = next[point.y]![point.x]!;
		if (cell.revealed || cell.flagged || cell.mine) {
			continue;
		}

		cell.revealed = true;
		count += 1;

		if (cell.neighbor === 0) {
			for (const n of neighbors(point.x, point.y)) {
				stack.push(n);
			}
		}
	}

	return {cells: next, count};
};

const countRevealed = (cells: Cell[][]): number => {
	let total = 0;
	for (const row of cells) {
		for (const cell of row) {
			if (cell.revealed) {
				total += 1;
			}
		}
	}

	return total;
};

const isCleared = (cells: Cell[][]): boolean => {
	for (const row of cells) {
		for (const cell of row) {
			if (!cell.mine && !cell.revealed) {
				return false;
			}
		}
	}

	return true;
};

const initialState = (): SweeperState => ({
	banner: null,
	bestCombo: 0,
	cells: buildCells(),
	clears: 0,
	combo: 0,
	cursor: {x: 0, y: 0},
	elapsedMs: 0,
	flags: 0,
	flash: null,
	flashTicksLeft: 0,
	message: 'Fog of TODOs. Flag bugs. Reveal safe ground.',
	minesHit: 0,
	nextPopupId: 1,
	popups: [],
	prevMessage: '',
	revealed: 0,
	score: 0,
	tick: 0,
});

const finishMessage = (score: number): string => {
	if (score < 20) {
		return 'Still tripping mines in the backlog.';
	}

	if (score < 70) {
		return 'TODO field mostly defused. Nice audit.';
	}

	return 'Zero surprise bugs. You are the human linter.';
};

const buildBoard = (state: SweeperState): BoardCell[][] => {
	const board = createBoard();

	// Outer frame
	for (let y = -1; y <= GRID_H; y += 1) {
		for (let x = -1; x <= GRID_W; x += 1) {
			if (y === -1 || y === GRID_H || x === -1 || x === GRID_W) {
				paintCell(
					board,
					{x: ORIGIN_X + x, y: ORIGIN_Y + y},
					'█',
					roleColor('structure'),
				);
			}
		}
	}

	for (let y = 0; y < GRID_H; y += 1) {
		for (let x = 0; x < GRID_W; x += 1) {
			const cell = state.cells[y]![x]!;
			const px = ORIGIN_X + x;
			const py = ORIGIN_Y + y;
			const isCursor = state.cursor.x === x && state.cursor.y === y;

			if (cell.flagged) {
				paintCell(board, {x: px, y: py}, glyphs.flag, roleColor('loot'));
			} else if (!cell.revealed) {
				paintCell(board, {x: px, y: py}, glyphs.fog, colors.blue);
			} else if (cell.mine) {
				paintCell(board, {x: px, y: py}, glyphs.mine, roleColor('hazard'));
			} else if (cell.neighbor === 0) {
				paintCell(board, {x: px, y: py}, '·', colors.text);
			} else {
				paintCell(
					board,
					{x: px, y: py},
					String(cell.neighbor),
					cell.neighbor >= 3 ? colors.accent : colors.brandAlt,
				);
			}

			if (isCursor) {
				const under = board[py]![px]!;
				paintCell(
					board,
					{x: px, y: py},
					under.label === glyphs.fog ? '[ ]' : under.label,
					roleColor('player'),
				);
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

export const TodoSweeperGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<SweeperState>(() => initialState());

	const moveCursor = useCallback((direction: Direction) => {
		setState(current => {
			const delta =
				direction === 'left'
					? {x: -1, y: 0}
					: direction === 'right'
						? {x: 1, y: 0}
						: direction === 'up'
							? {x: 0, y: -1}
							: {x: 0, y: 1};
			const next = {
				x: Math.max(0, Math.min(GRID_W - 1, current.cursor.x + delta.x)),
				y: Math.max(0, Math.min(GRID_H - 1, current.cursor.y + delta.y)),
			};
			return {...current, cursor: next};
		});
	}, []);

	const revealAtCursor = useCallback(() => {
		setState(current => {
			const {x, y} = current.cursor;
			const cell = current.cells[y]![x]!;

			if (cell.revealed || cell.flagged) {
				return current;
			}

			if (cell.mine) {
				const cells = cloneCells(current.cells);
				cells[y]![x] = {...cells[y]![x]!, revealed: true};
				const delta = -10;
				const log = pushMessage(
					{message: current.message, prevMessage: current.prevMessage},
					`${delta} hit a hidden bug under TODO.`,
				);
				return {
					...current,
					cells,
					combo: 0,
					flash: 'bad',
					flashTicksLeft: 2,
					message: log.message,
					minesHit: current.minesHit + 1,
					nextPopupId: current.nextPopupId + 1,
					popups: [
						...current.popups,
						createPopup(
							current.nextPopupId,
							delta,
							ORIGIN_X + x,
							'bad',
							ORIGIN_Y + y,
						),
					],
					prevMessage: log.prevMessage,
					score: current.score + delta,
				};
			}

			const flooded = floodReveal(current.cells, x, y);
			const nextCombo = current.combo + 1;
			const points = flooded.count * 2 + comboBonus(nextCombo);
			let banner = comboBannerFor(current.combo, nextCombo) ?? current.banner;
			let clears = current.clears;
			let cells = flooded.cells;
			let score = current.score + points;
			let message = `+${points} cleared ${flooded.count} TODO cell${flooded.count > 1 ? 's' : ''}.`;

			if (isCleared(cells)) {
				const bonus = 25;
				score += bonus;
				clears += 1;
				message = `+${points + bonus} board clear! Fresh fog rolling in.`;
				banner = {
					color: colors.accent,
					text: 'CLEAR!',
					ticksLeft: 6,
				};
				cells = buildCells();
			}

			const log = pushMessage(
				{message: current.message, prevMessage: current.prevMessage},
				message,
			);

			return {
				...current,
				banner,
				bestCombo: Math.max(current.bestCombo, nextCombo),
				cells,
				clears,
				combo: nextCombo,
				flash: 'good',
				flashTicksLeft: 2,
				message: log.message,
				nextPopupId: current.nextPopupId + 1,
				popups: [
					...current.popups,
					createPopup(
						current.nextPopupId,
						points,
						ORIGIN_X + x,
						'good',
						ORIGIN_Y + y,
					),
				],
				prevMessage: log.prevMessage,
				revealed: countRevealed(cells),
				score,
			};
		});
	}, []);

	const toggleFlag = useCallback(() => {
		setState(current => {
			const {x, y} = current.cursor;
			const cell = current.cells[y]![x]!;
			if (cell.revealed) {
				return current;
			}

			const cells = cloneCells(current.cells);
			const nextFlag = !cell.flagged;
			cells[y]![x] = {...cell, flagged: nextFlag};
			const flags = current.flags + (nextFlag ? 1 : -1);
			const log = pushMessage(
				{message: current.message, prevMessage: current.prevMessage},
				nextFlag ? 'Flagged a suspicious TODO.' : 'Unflagged.',
			);

			return {
				...current,
				cells,
				flags: Math.max(0, flags),
				message: log.message,
				prevMessage: log.prevMessage,
			};
		});
	}, []);

	useInput((input, key) => {
		const normalized = input.toLowerCase();

		if (normalized === 'q' || key.escape) {
			onExit();
			return;
		}

		if (key.leftArrow || normalized === 'a') {
			moveCursor('left');
			return;
		}

		if (key.rightArrow || normalized === 'd') {
			moveCursor('right');
			return;
		}

		if (key.upArrow || normalized === 'w') {
			moveCursor('up');
			return;
		}

		if (key.downArrow || normalized === 's') {
			moveCursor('down');
			return;
		}

		if (normalized === ' ' || key.return) {
			revealAtCursor();
			return;
		}

		if (normalized === 'f') {
			toggleFlag();
		}
	});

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
				const banner = advanceBanner(current.banner);
				const popups = advancePopups(current.popups);
				const {flash, flashTicksLeft} = advanceFlash(
					current.flash,
					current.flashTicksLeft,
					null,
				);

				// Small survival tick
				let score = current.score;
				if (tick % 4 === 0) {
					score += 1;
				}

				return {
					...current,
					banner,
					elapsedMs,
					flash,
					flashTicksLeft,
					popups,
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
			message: finishMessage(state.score),
			score: state.score,
			stats: [
				{label: 'Revealed', value: state.revealed},
				{label: 'Clears', value: state.clears},
				{label: 'Mines', value: state.minesHit},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.clears,
			state.minesHit,
			state.revealed,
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
			emptyStyle="blank"
			flavor="space reveal · F flag · don't pet the bugs"
			flash={state.flash}
			message={state.message}
			objective={definition.objective}
			prevMessage={state.prevMessage}
			score={state.score}
			shake={shouldShake(state.flash, state.flashTicksLeft)}
			status={[
				{label: 'Open', value: state.revealed},
				{label: 'Flags', value: state.flags},
				{label: 'Boom', value: state.minesHit},
			]}
			title={definition.name}
		/>
	);
};
