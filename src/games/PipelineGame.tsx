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
import {roleColor} from './sprites.js';

const TICK_MS = 200;
const GRID_W = 10;
const GRID_H = 8;
const OX = 4;
const OY = 2;

// Connections: N E S W
type PipeKind = 'h' | 'v' | 'ne' | 'nw' | 'se' | 'sw' | 'cross';

type PipeDef = {
	glyph: string;
	links: [boolean, boolean, boolean, boolean]; // N E S W
};

const PIPES: Record<PipeKind, PipeDef> = {
	h: {glyph: '═', links: [false, true, false, true]},
	v: {glyph: '║', links: [true, false, true, false]},
	ne: {glyph: '╚', links: [true, true, false, false]},
	nw: {glyph: '╝', links: [true, false, false, true]},
	se: {glyph: '╔', links: [false, true, true, false]},
	sw: {glyph: '╗', links: [false, false, true, true]},
	cross: {glyph: '╬', links: [true, true, true, true]},
};

const PIPE_ORDER: PipeKind[] = ['h', 'v', 'ne', 'nw', 'se', 'sw', 'cross'];

type CellPipe = {
	kind: PipeKind;
	flowed: boolean;
};

type PipelineState = {
	banner: Banner | null;
	bestCombo: number;
	cells: Map<string, CellPipe>;
	combo: number;
	cursor: Point;
	elapsedMs: number;
	flash: FlashKind;
	flashTicksLeft: number;
	flowHead: Point;
	flowFrom: number; // direction index we entered from (N=0 E=1 S=2 W=3)
	leaks: number;
	message: string;
	nextPopupId: number;
	paths: number;
	pendingKind: PipeKind;
	popups: Popup[];
	prevMessage: string;
	score: number;
	segments: number;
	start: Point;
	goal: Point;
	tick: number;
};

const keyOf = (point: Point): string => pointKey(point);

const randomKind = (): PipeKind =>
	PIPE_ORDER[Math.floor(Math.random() * (PIPE_ORDER.length - 1))]!; // avoid cross spam

const rotateKind = (kind: PipeKind): PipeKind => {
	const map: Record<PipeKind, PipeKind> = {
		h: 'v',
		v: 'h',
		ne: 'se',
		se: 'sw',
		sw: 'nw',
		nw: 'ne',
		cross: 'cross',
	};
	return map[kind];
};

const deltaFor = (dir: number): Point => {
	if (dir === 0) {
		return {x: 0, y: -1};
	}

	if (dir === 1) {
		return {x: 1, y: 0};
	}

	if (dir === 2) {
		return {x: 0, y: 1};
	}

	return {x: -1, y: 0};
};

const opposite = (dir: number): number => (dir + 2) % 4;

const inGrid = (point: Point): boolean =>
	point.x >= 0 && point.x < GRID_W && point.y >= 0 && point.y < GRID_H;

const initialState = (): PipelineState => {
	const start = {x: 0, y: Math.floor(GRID_H / 2)};
	const goal = {x: GRID_W - 1, y: Math.floor(GRID_H / 2)};
	const cells = new Map<string, CellPipe>();
	// Seed a short start pipe
	cells.set(keyOf(start), {kind: 'h', flowed: true});

	return {
		banner: null,
		bestCombo: 0,
		cells,
		combo: 0,
		cursor: {x: 1, y: start.y},
		elapsedMs: 0,
		flash: null,
		flashTicksLeft: 0,
		flowHead: {...start},
		flowFrom: 3, // entered from west (start of line)
		leaks: 0,
		message: 'Lay pipe from git → prod before flow arrives.',
		nextPopupId: 1,
		paths: 0,
		pendingKind: randomKind(),
		popups: [],
		prevMessage: '',
		score: 0,
		segments: 0,
		start,
		goal,
		tick: 0,
	};
};

const finishMessage = (score: number): string => {
	if (score < 15) {
		return 'Pipeline leaked. CI never reached prod.';
	}

	if (score < 55) {
		return 'Most builds flowed. A few puddles remain.';
	}

	return 'Green all the way to prod. Pipes are poetry.';
};

const canExit = (pipe: PipeDef, exitDir: number): boolean => pipe.links[exitDir]!;

const buildBoard = (state: PipelineState): BoardCell[][] => {
	const board = createBoard();

	// Frame
	for (let y = -1; y <= GRID_H; y += 1) {
		for (let x = -1; x <= GRID_W; x += 1) {
			if (y === -1 || y === GRID_H || x === -1 || x === GRID_W) {
				paintCell(
					board,
					{x: OX + x, y: OY + y},
					'░',
					roleColor('structure'),
				);
			}
		}
	}

	for (let y = 0; y < GRID_H; y += 1) {
		for (let x = 0; x < GRID_W; x += 1) {
			const cell = state.cells.get(keyOf({x, y}));
			const px = OX + x;
			const py = OY + y;
			if (cell) {
				paintCell(
					board,
					{x: px, y: py},
					PIPES[cell.kind].glyph,
					cell.flowed ? roleColor('player') : roleColor('structure'),
				);
			} else {
				paintCell(board, {x: px, y: py}, '·', colors.blue);
			}
		}
	}

	// Start / goal labels
	paintCell(
		board,
		{x: OX + state.start.x, y: OY + state.start.y},
		'git',
		roleColor('loot'),
	);
	const goalCell = state.cells.get(keyOf(state.goal));
	paintCell(
		board,
		{x: OX + state.goal.x, y: OY + state.goal.y},
		goalCell ? PIPES[goalCell.kind].glyph : 'prd',
		roleColor('accent'),
	);

	// Cursor
	paintCell(
		board,
		{x: OX + state.cursor.x, y: OY + state.cursor.y},
		PIPES[state.pendingKind].glyph,
		roleColor('loot'),
	);

	// Preview tray
	paintCell(board, {x: 1, y: 0}, 'NXT', colors.brandAlt);
	paintCell(
		board,
		{x: 2, y: 0},
		PIPES[state.pendingKind].glyph,
		roleColor('loot'),
	);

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

export const PipelineGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<PipelineState>(() => initialState());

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
			return {
				...current,
				cursor: {
					x: Math.max(0, Math.min(GRID_W - 1, current.cursor.x + delta.x)),
					y: Math.max(0, Math.min(GRID_H - 1, current.cursor.y + delta.y)),
				},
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

		if (normalized === 'r') {
			setState(current => ({
				...current,
				pendingKind: rotateKind(current.pendingKind),
			}));
			return;
		}

		if (normalized === ' ' || key.return) {
			setState(current => {
				const keyStr = keyOf(current.cursor);
				// Don't overwrite start cell
				if (
					current.cursor.x === current.start.x &&
					current.cursor.y === current.start.y
				) {
					return current;
				}

				const cells = new Map(current.cells);
				const replacing = cells.get(keyStr);
				if (replacing?.flowed) {
					return current;
				}

				cells.set(keyStr, {kind: current.pendingKind, flowed: false});
				const log = pushMessage(
					{message: current.message, prevMessage: current.prevMessage},
					`Placed ${PIPES[current.pendingKind].glyph} pipe.`,
				);

				return {
					...current,
					cells,
					message: log.message,
					pendingKind: randomKind(),
					prevMessage: log.prevMessage,
					segments: current.segments + 1,
				};
			});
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
				let banner = advanceBanner(current.banner);
				let bestCombo = current.bestCombo;
				let cells = new Map(current.cells);
				let combo = current.combo;
				let flowHead = {...current.flowHead};
				let flowFrom = current.flowFrom;
				let leaks = current.leaks;
				let message = current.message;
				let nextPopupId = current.nextPopupId;
				let paths = current.paths;
				let score = current.score;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];

				// Advance flow every 2 ticks
				if (tick % 2 === 0) {
					const headCell = cells.get(keyOf(flowHead));
					if (!headCell) {
						const delta = -5;
						score += delta;
						combo = 0;
						leaks += 1;
						message = `${delta} flow hit empty cell. Leak!`;
						newFlash = 'bad';
						newPopups.push(
							createPopup(
								nextPopupId,
								delta,
								OX + flowHead.x,
								'bad',
								OY + flowHead.y,
							),
						);
						nextPopupId += 1;
						// Reset flow to start
						flowHead = {...current.start};
						flowFrom = 3;
						cells = new Map(cells);
						for (const [k, v] of cells) {
							cells.set(k, {...v, flowed: k === keyOf(current.start)});
						}
					} else {
						const def = PIPES[headCell.kind];
						// Must accept entry from flowFrom
						if (!def.links[flowFrom]) {
							const delta = -5;
							score += delta;
							combo = 0;
							leaks += 1;
							message = `${delta} pipe facing wrong way. Leak!`;
							newFlash = 'bad';
							newPopups.push(
								createPopup(
									nextPopupId,
									delta,
									OX + flowHead.x,
									'bad',
									OY + flowHead.y,
								),
							);
							nextPopupId += 1;
							flowHead = {...current.start};
							flowFrom = 3;
							cells = new Map(cells);
							for (const [k, v] of cells) {
								cells.set(k, {
									...v,
									flowed: k === keyOf(current.start),
								});
							}
						} else {
							// Pick an exit that isn't the entry
							let moved = false;
							for (let dir = 0; dir < 4; dir += 1) {
								if (dir === flowFrom) {
									continue;
								}

								if (!canExit(def, dir)) {
									continue;
								}

								const delta = deltaFor(dir);
								const next = {
									x: flowHead.x + delta.x,
									y: flowHead.y + delta.y,
								};

								if (!inGrid(next)) {
									continue;
								}

								// Mark current as flowed
								cells.set(keyOf(flowHead), {
									...headCell,
									flowed: true,
								});

								flowHead = next;
								flowFrom = opposite(dir);
								moved = true;

								const nextCombo = combo + 1;
								const points = 2 + comboBonus(Math.floor(nextCombo / 2));
								score += points;
								combo = nextCombo;
								bestCombo = Math.max(bestCombo, combo);
								message = `+${points} flow advanced.`;
								banner =
									comboBannerFor(current.combo, combo) ?? banner;
								newFlash = 'good';

								// Goal reached?
								if (
									flowHead.x === current.goal.x &&
									flowHead.y === current.goal.y
								) {
									const bonus = 20;
									score += bonus;
									paths += 1;
									message = `+${bonus} pipeline reached prod!`;
									banner = {
										color: colors.accent,
										text: 'SHIPPED',
										ticksLeft: 6,
									};
									newPopups.push(
										createPopup(
											nextPopupId,
											bonus,
											OX + flowHead.x,
											'good',
											OY + flowHead.y,
										),
									);
									nextPopupId += 1;
									// Soft reset flow, keep pipes
									flowHead = {...current.start};
									flowFrom = 3;
									cells = new Map(cells);
									for (const [k, v] of cells) {
										cells.set(k, {
											...v,
											flowed: k === keyOf(current.start),
										});
									}
								}

								break;
							}

							if (!moved) {
								const delta = -4;
								score += delta;
								combo = 0;
								leaks += 1;
								message = `${delta} dead-end pipe. Flow reset.`;
								newFlash = 'bad';
								newPopups.push(
									createPopup(
										nextPopupId,
										delta,
										OX + flowHead.x,
										'bad',
										OY + flowHead.y,
									),
								);
								nextPopupId += 1;
								flowHead = {...current.start};
								flowFrom = 3;
								cells = new Map(cells);
								for (const [k, v] of cells) {
									cells.set(k, {
										...v,
										flowed: k === keyOf(current.start),
									});
								}
							}
						}
					}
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
					...current,
					banner,
					bestCombo,
					cells,
					combo,
					elapsedMs,
					flash,
					flashTicksLeft,
					flowHead,
					flowFrom,
					leaks,
					message: log.message,
					nextPopupId,
					paths,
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
			message: finishMessage(state.score),
			score: state.score,
			stats: [
				{label: 'Ships', value: state.paths},
				{label: 'Pipes', value: state.segments},
				{label: 'Leaks', value: state.leaks},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.leaks,
			state.paths,
			state.score,
			state.segments,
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
			flavor="place · R rotate · connect git to prod"
			flash={state.flash}
			message={state.message}
			objective={definition.objective}
			prevMessage={state.prevMessage}
			score={state.score}
			shake={shouldShake(state.flash, state.flashTicksLeft)}
			status={[
				{label: 'Ships', value: state.paths},
				{label: 'Pipes', value: state.segments},
				{label: 'Leaks', value: state.leaks},
			]}
			title={definition.name}
		/>
	);
};
