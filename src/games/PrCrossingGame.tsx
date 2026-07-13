import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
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
	movePoint,
	paintCell,
	pushMessage,
	shouldShake,
	useDirectionalControls,
	useFinishOnce,
} from './gameHelpers.js';

const TICK_MS = 130;
const START: Point = {x: Math.floor(BOARD_WIDTH / 2), y: BOARD_HEIGHT - 1};
const GOAL_Y = 0;

type Traffic = {
	id: number;
	label: string;
	lane: number;
	speed: number;
	x: number;
	y: number;
};

type CrossingState = {
	banner: Banner | null;
	bestCombo: number;
	bonks: number;
	combo: number;
	crossings: number;
	elapsedMs: number;
	flash: FlashKind;
	flashTicksLeft: number;
	message: string;
	nextId: number;
	nextPopupId: number;
	pendingMove: Direction | null;
	player: Point;
	popups: Popup[];
	prevMessage: string;
	score: number;
	sip: number;
	tick: number;
	traffic: Traffic[];
};

const LANE_YS = [2, 4, 6, 8, 10] as const;

const laneLabel = (lane: number): string => {
	const labels = ['nit', '#', '!', 'CI', '>>'] as const;
	return labels[lane % labels.length]!;
};

const createTrafficPiece = (id: number, lane: number): Traffic => {
	const y = LANE_YS[lane] ?? 4;
	const goingRight = lane % 2 === 0;

	return {
		id,
		label: laneLabel(lane),
		lane,
		speed: goingRight ? 1 : -1,
		x: goingRight ? 0 : BOARD_WIDTH - 1,
		y,
	};
};

const initialTraffic = (): {nextId: number; traffic: Traffic[]} => {
	const traffic: Traffic[] = [];
	let nextId = 1;

	for (let lane = 0; lane < LANE_YS.length; lane += 1) {
		const count = 2 + (lane % 2);
		for (let index = 0; index < count; index += 1) {
			const piece = createTrafficPiece(nextId, lane);
			piece.x = (index * 4 + lane) % BOARD_WIDTH;
			traffic.push(piece);
			nextId += 1;
		}
	}

	return {nextId, traffic};
};

const initialState = (): CrossingState => {
	const spawned = initialTraffic();

	return {
		banner: null,
		bestCombo: 0,
		bonks: 0,
		combo: 0,
		crossings: 0,
		elapsedMs: 0,
		flash: null,
		flashTicksLeft: 0,
		message: 'Cross the review lanes. Reach merge green.',
		nextId: spawned.nextId,
		nextPopupId: 1,
		pendingMove: null,
		player: {...START},
		popups: [],
		prevMessage: '',
		score: 0,
		sip: 0,
		tick: 0,
		traffic: spawned.traffic,
	};
};

const finishMessage = (score: number): string => {
	if (score < 15) {
		return 'Still stuck in review. Someone asked for another rename.';
	}

	if (score < 55) {
		return 'Merged with only mild bike-shedding. Respect.';
	}

	return 'Ship path clear. The blockers never saw you coming.';
};

const buildBoard = ({
	player,
	popups,
	traffic,
}: {
	player: Point;
	popups: Popup[];
	traffic: Traffic[];
}): BoardCell[][] => {
	const board = createBoard();

	for (let x = 0; x < BOARD_WIDTH; x += 1) {
		paintCell(board, {x, y: GOAL_Y}, '✓', colors.saved);
	}

	for (const y of LANE_YS) {
		for (let x = 0; x < BOARD_WIDTH; x += 1) {
			paintCell(board, {x, y}, '·', colors.brandAlt);
		}
	}

	for (const piece of traffic) {
		paintCell(
			board,
			piece,
			piece.label,
			piece.label === '!' || piece.label === 'CI'
				? colors.failed
				: colors.brand,
		);
	}

	// Safe pads with coffee on odd columns of mid row
	for (let x = 1; x < BOARD_WIDTH; x += 4) {
		paintCell(board, {x, y: 5}, '☕', colors.accent);
	}

	paintCell(board, player, '@', colors.saved);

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

export const PrCrossingGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<CrossingState>(() => initialState());
	const pendingMoveRef = useRef<Direction | null>(null);

	const onDirection = useCallback((direction: Direction) => {
		pendingMoveRef.current = direction;
		setState(current => ({...current, pendingMove: direction}));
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
				let bonks = current.bonks;
				let combo = current.combo;
				let crossings = current.crossings;
				let message = current.message;
				let nextId = current.nextId;
				let nextPopupId = current.nextPopupId;
				let player = {...current.player};
				let score = current.score;
				let sip = current.sip;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];

				const move = pendingMoveRef.current ?? current.pendingMove;
				pendingMoveRef.current = null;

				if (move) {
					const next = movePoint(player, move);
					if (isInsideBoard(next)) {
						player = next;
					}
				}

				let traffic = current.traffic.map(piece => {
					if (tick % 2 !== 0) {
						return piece;
					}

					let x = piece.x + piece.speed;
					if (x < 0) {
						x = BOARD_WIDTH - 1;
					} else if (x >= BOARD_WIDTH) {
						x = 0;
					}

					return {...piece, x};
				});

				if (tick % 14 === 0) {
					const lane = Math.floor(Math.random() * LANE_YS.length);
					traffic = [...traffic, createTrafficPiece(nextId, lane)];
					nextId += 1;
					if (traffic.length > 28) {
						traffic = traffic.slice(traffic.length - 28);
					}
				}

				const hit = traffic.some(
					piece => piece.x === player.x && piece.y === player.y,
				);

				if (hit) {
					const delta = -7;
					score += delta;
					combo = 0;
					bonks += 1;
					player = {...START};
					message = `${delta} review traffic flattened you. Back to start.`;
					newFlash = 'bad';
					newPopups.push(createPopup(nextPopupId, delta, START.x));
					nextPopupId += 1;
				} else if (player.y === 5 && player.x % 4 === 1) {
					const points = 6 + comboBonus(combo + 1);
					score += points;
					sip += 1;
					combo += 1;
					bestCombo = Math.max(bestCombo, combo);
					message = `+${points} coffee pad. Review courage restored.`;
					banner = comboBannerFor(current.combo, combo) ?? banner;
					newFlash = 'good';
					newPopups.push(createPopup(nextPopupId, points, player.x, 'good', player.y));
					nextPopupId += 1;
					// Nudge off the pad so it doesn't re-trigger every tick
					player = {x: player.x, y: player.y - 1};
				} else if (player.y === GOAL_Y) {
					const nextCombo = combo + 1;
					const points = 12 + comboBonus(nextCombo);
					score += points;
					combo = nextCombo;
					bestCombo = Math.max(bestCombo, combo);
					crossings += 1;
					player = {...START};
					message = `+${points} merged! Crossing x${crossings}.`;
					banner = comboBannerFor(current.combo, combo) ?? banner;
					newFlash = 'good';
					newPopups.push(createPopup(nextPopupId, points, START.x));
					nextPopupId += 1;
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
					bonks,
					combo,
					crossings,
					elapsedMs,
					flash,
					flashTicksLeft,
					message: log.message,
					nextId,
					nextPopupId,
					pendingMove: null,
					player,
					popups,
					prevMessage: log.prevMessage,
					score,
					sip,
					tick,
					traffic,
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
				{label: 'Merges', value: state.crossings},
				{label: 'Sips', value: state.sip},
				{label: 'Bonks', value: state.bonks},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.bonks,
			state.crossings,
			state.score,
			state.sip,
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
				player: state.player,
				popups: state.popups,
				traffic: state.traffic,
			}),
		[state.player, state.popups, state.traffic],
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
				{label: 'Merges', value: state.crossings},
				{label: 'Sips', value: state.sip},
				{label: 'Bonks', value: state.bonks},
			]}
			title={definition.name}
		/>
	);
};
