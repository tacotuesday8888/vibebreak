import {useCallback, useEffect, useMemo, useState} from 'react';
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
	isInsideBoard,
	paintCell,
	pointKey,
	pushMessage,
	shouldShake,
	useDirectionalControls,
	useFinishOnce,
} from './gameHelpers.js';

const TICK_MS = 160;
const GRID_ORIGIN_X = 4;
const GRID_ORIGIN_Y = 2;
const GRID_W = 5;
const GRID_H = 4;
const BUG_TTL_TICKS = 8;
const SPAWN_EVERY_TICKS = 3;

type MoleKind = 'bug' | 'err' | 'decoy';

type Mole = {
	id: number;
	kind: MoleKind;
	label: string;
	ticksLeft: number;
	x: number;
	y: number;
};

type HotfixState = {
	banner: Banner | null;
	bestCombo: number;
	combo: number;
	cursor: Point;
	elapsedMs: number;
	flash: FlashKind;
	flashTicksLeft: number;
	message: string;
	misses: number;
	moles: Mole[];
	nextId: number;
	nextPopupId: number;
	popups: Popup[];
	prevMessage: string;
	score: number;
	squashes: number;
	tick: number;
};

const gridCells = (): Point[] => {
	const cells: Point[] = [];

	for (let y = 0; y < GRID_H; y += 1) {
		for (let x = 0; x < GRID_W; x += 1) {
			cells.push({x: GRID_ORIGIN_X + x * 2, y: GRID_ORIGIN_Y + y * 2});
		}
	}

	return cells;
};

const GRID = gridCells();

const clampToGrid = (point: Point): Point => {
	const xs = GRID.map(cell => cell.x);
	const ys = GRID.map(cell => cell.y);
	const minX = Math.min(...xs);
	const maxX = Math.max(...xs);
	const minY = Math.min(...ys);
	const maxY = Math.max(...ys);

	// Snap to nearest grid cell
	let best = GRID[0]!;
	let bestDist = Number.POSITIVE_INFINITY;

	const clamped = {
		x: Math.min(maxX, Math.max(minX, point.x)),
		y: Math.min(maxY, Math.max(minY, point.y)),
	};

	for (const cell of GRID) {
		const dist =
			Math.abs(cell.x - clamped.x) + Math.abs(cell.y - clamped.y);
		if (dist < bestDist) {
			bestDist = dist;
			best = cell;
		}
	}

	return best;
};

const createMole = (id: number, occupied: Set<string>): Mole | null => {
	const open = GRID.filter(cell => !occupied.has(pointKey(cell)));

	if (open.length === 0) {
		return null;
	}

	const point = open[Math.floor(Math.random() * open.length)]!;
	const roll = Math.random();

	if (roll < 0.62) {
		return {
			id,
			kind: 'bug',
			label: '🐛',
			ticksLeft: BUG_TTL_TICKS,
			x: point.x,
			y: point.y,
		};
	}

	if (roll < 0.84) {
		return {
			id,
			kind: 'err',
			label: 'ERR',
			ticksLeft: BUG_TTL_TICKS - 1,
			x: point.x,
			y: point.y,
		};
	}

	return {
		id,
		kind: 'decoy',
		label: '✓',
		ticksLeft: BUG_TTL_TICKS,
		x: point.x,
		y: point.y,
	};
};

const initialState = (): HotfixState => ({
	banner: null,
	bestCombo: 0,
	combo: 0,
	cursor: GRID[Math.floor(GRID.length / 2)]!,
	elapsedMs: 0,
	flash: null,
	flashTicksLeft: 0,
	message: 'Hotfix mode. Squash bugs before they escalate.',
	misses: 0,
	moles: [],
	nextId: 1,
	nextPopupId: 1,
	popups: [],
	prevMessage: '',
	score: 0,
	squashes: 0,
	tick: 0,
});

const finishMessage = (score: number): string => {
	if (score < 15) {
		return 'The incident channel is still typing. Keep swinging.';
	}

	if (score < 55) {
		return 'Hotfix landed. On-call can unclench a little.';
	}

	return 'Pager silence. You are the human circuit breaker.';
};

const buildBoard = ({
	cursor,
	moles,
	popups,
}: {
	cursor: Point;
	moles: Mole[];
	popups: Popup[];
}): BoardCell[][] => {
	const board = createBoard();

	for (const cell of GRID) {
		paintCell(board, cell, '·', colors.brandAlt);
	}

	for (const mole of moles) {
		const color =
			mole.kind === 'decoy'
				? colors.accent
				: mole.kind === 'err'
					? colors.failed
					: colors.brand;
		paintCell(board, mole, mole.label, color);
	}

	paintCell(board, cursor, '[ ]', colors.saved);

	// If a mole sits under the cursor, show a combined hit frame
	const under = moles.find(
		mole => mole.x === cursor.x && mole.y === cursor.y,
	);
	if (under) {
		paintCell(board, cursor, under.label, colors.saved);
	}

	for (const popup of popups) {
		paintCell(
			board,
			popup,
			popup.text,
			popup.kind === 'good' ? colors.accent : colors.failed,
		);
	}

	return board;
};

export const HotfixGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<HotfixState>(() => initialState());

	const onDirection = useCallback((direction: Direction) => {
		setState(current => {
			const delta =
				direction === 'left'
					? {x: -2, y: 0}
					: direction === 'right'
						? {x: 2, y: 0}
						: direction === 'up'
							? {x: 0, y: -2}
							: {x: 0, y: 2};
			const next = {
				x: current.cursor.x + delta.x,
				y: current.cursor.y + delta.y,
			};

			return {
				...current,
				cursor: clampToGrid(
					isInsideBoard(next) ? next : current.cursor,
				),
			};
		});
	}, []);

	const onAction = useCallback(() => {
		setState(current => {
			const target = current.moles.find(
				mole =>
					mole.x === current.cursor.x && mole.y === current.cursor.y,
			);

			if (!target) {
				const delta = -2;
				const log = pushMessage(
					{message: current.message, prevMessage: current.prevMessage},
					`${delta} swung at empty air.`,
				);
				return {
					...current,
					combo: 0,
					flash: 'bad',
					flashTicksLeft: 2,
					message: log.message,
					misses: current.misses + 1,
					popups: [
						...current.popups,
						createPopup(current.nextPopupId, delta, current.cursor.x, 'bad', current.cursor.y),
					],
					prevMessage: log.prevMessage,
					score: current.score + delta,
					nextPopupId: current.nextPopupId + 1,
				};
			}

			if (target.kind === 'decoy') {
				const delta = -5;
				const log = pushMessage(
					{message: current.message, prevMessage: current.prevMessage},
					`${delta} hit a green check decoy. Not every ✓ is innocent.`,
				);
				return {
					...current,
					combo: 0,
					flash: 'bad',
					flashTicksLeft: 2,
					message: log.message,
					misses: current.misses + 1,
					moles: current.moles.filter(mole => mole.id !== target.id),
					nextPopupId: current.nextPopupId + 1,
					popups: [
						...current.popups,
						createPopup(current.nextPopupId, delta, target.x, 'bad', target.y),
					],
					prevMessage: log.prevMessage,
					score: current.score + delta,
				};
			}

			const nextCombo = current.combo + 1;
			const base = target.kind === 'err' ? 8 : 5;
			const points = base + comboBonus(nextCombo);
			const banner =
				comboBannerFor(current.combo, nextCombo) ?? current.banner;
			const log = pushMessage(
				{message: current.message, prevMessage: current.prevMessage},
				`+${points} squashed ${target.label}. Streak x${nextCombo}.`,
			);

			return {
				...current,
				banner,
				bestCombo: Math.max(current.bestCombo, nextCombo),
				combo: nextCombo,
				flash: 'good',
				flashTicksLeft: 2,
				message: log.message,
				moles: current.moles.filter(mole => mole.id !== target.id),
				nextPopupId: current.nextPopupId + 1,
				popups: [
					...current.popups,
					createPopup(current.nextPopupId, points, target.x, 'good', target.y),
				],
				prevMessage: log.prevMessage,
				score: current.score + points,
				squashes: current.squashes + 1,
			};
		});
	}, []);

	useDirectionalControls(onDirection, onExit, onAction);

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
				let combo = current.combo;
				let message = current.message;
				let misses = current.misses;
				let nextId = current.nextId;
				let nextPopupId = current.nextPopupId;
				let score = current.score;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];

				const moles: Mole[] = [];

				for (const mole of current.moles) {
					const ticksLeft = mole.ticksLeft - 1;

					if (ticksLeft <= 0) {
						if (mole.kind !== 'decoy') {
							const delta = mole.kind === 'err' ? -6 : -4;
							score += delta;
							combo = 0;
							misses += 1;
							message =
								mole.kind === 'err'
									? `${delta} ERR escaped into the backlog.`
									: `${delta} bug burrowed away.`;
							newFlash = 'bad';
							newPopups.push(
								createPopup(nextPopupId, delta, mole.x, 'bad', mole.y),
							);
							nextPopupId += 1;
						}

						continue;
					}

					moles.push({...mole, ticksLeft});
				}

				if (
					elapsedMs < definition.durationSeconds * 1000 &&
					tick % SPAWN_EVERY_TICKS === 0
				) {
					const occupied = new Set(moles.map(mole => pointKey(mole)));
					const spawned = createMole(nextId, occupied);

					if (spawned) {
						moles.push(spawned);
						nextId += 1;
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
					banner,
					bestCombo,
					combo,
					cursor: current.cursor,
					elapsedMs,
					flash,
					flashTicksLeft,
					message: log.message,
					misses,
					moles,
					nextId,
					nextPopupId,
					popups,
					prevMessage: log.prevMessage,
					score,
					squashes: current.squashes,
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
				{label: 'Squash', value: state.squashes},
				{label: 'Misses', value: state.misses},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.misses,
			state.score,
			state.squashes,
		],
	);

	useFinishOnce(
		state.elapsedMs >= definition.durationSeconds * 1000,
		result,
		onFinish,
	);

	const board = useMemo(
		() =>
			buildBoard({
				cursor: state.cursor,
				moles: state.moles,
				popups: state.popups,
			}),
		[state.cursor, state.moles, state.popups],
	);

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
			flash={state.flash}
			message={state.message}
			objective={definition.objective}
			prevMessage={state.prevMessage}
			score={state.score}
			shake={shouldShake(state.flash, state.flashTicksLeft)}
			status={[
				{label: 'Squash', value: state.squashes},
				{label: 'Misses', value: state.misses},
				{label: 'Active', value: state.moles.length},
			]}
			title={definition.name}
		/>
	);
};
