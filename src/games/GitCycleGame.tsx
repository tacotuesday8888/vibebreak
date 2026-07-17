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
	movePoint,
	oppositeDirection,
	paintCell,
	pointKey,
	pushMessage,
	shouldShake,
	useDirectionalControls,
	useFinishOnce,
} from './gameHelpers.js';
import {fillStars, roleColor, wrapCoord} from './sprites.js';

const TICK_MS = 130;

type CycleState = {
	banner: Banner | null;
	bestCombo: number;
	combo: number;
	direction: Direction;
	elapsedMs: number;
	flash: FlashKind;
	flashTicksLeft: number;
	message: string;
	nextDirection: Direction;
	nextPopupId: number;
	player: Point;
	playerTrail: string[];
	popups: Popup[];
	prevMessage: string;
	rival: Point;
	rivalDirection: Direction;
	rivalTrail: string[];
	score: number;
	survived: number;
	tick: number;
	wrecks: number;
};

const initialState = (): CycleState => ({
	banner: null,
	bestCombo: 0,
	combo: 0,
	direction: 'right',
	elapsedMs: 0,
	flash: null,
	flashTicksLeft: 0,
	message: 'Leave a clean history. Don’t cross old commits.',
	nextDirection: 'right',
	nextPopupId: 1,
	player: {x: 4, y: 6},
	playerTrail: [],
	popups: [],
	prevMessage: '',
	rival: {x: 13, y: 6},
	rivalDirection: 'left',
	rivalTrail: [],
	score: 0,
	survived: 0,
	tick: 0,
	wrecks: 0,
});

const finishMessage = (score: number): string => {
	if (score < 20) {
		return 'History rewritten itself into a knot.';
	}

	if (score < 70) {
		return 'Clean enough trail. Rebase optional.';
	}

	return 'Linear history forever. The cycle is pure.';
};

const chooseRivalDirection = (
	rival: Point,
	direction: Direction,
	blocked: Set<string>,
	player: Point,
): Direction => {
	const options: Direction[] = ['up', 'down', 'left', 'right'].filter(
		dir => dir !== oppositeDirection(direction),
	) as Direction[];

	const safe = options.filter(dir => {
		const next = movePoint(rival, dir);
		const wrapped = {
			x: wrapCoord(next.x, BOARD_WIDTH),
			y: wrapCoord(next.y, BOARD_HEIGHT),
		};
		return !blocked.has(pointKey(wrapped));
	});

	if (safe.length === 0) {
		return direction;
	}

	// Prefer moving toward player among safe options
	let best = safe[0]!;
	let bestDist = Number.POSITIVE_INFINITY;
	for (const dir of safe) {
		const next = movePoint(rival, dir);
		const wrapped = {
			x: wrapCoord(next.x, BOARD_WIDTH),
			y: wrapCoord(next.y, BOARD_HEIGHT),
		};
		const dist =
			Math.abs(wrapped.x - player.x) + Math.abs(wrapped.y - player.y);
		if (dist < bestDist) {
			bestDist = dist;
			best = dir;
		}
	}

	// Occasionally keep going straight if safe
	if (safe.includes(direction) && Math.random() > 0.35) {
		return direction;
	}

	return best;
};

const buildBoard = (state: CycleState): BoardCell[][] => {
	const board = createBoard();
	fillStars(board, 19, 0.1, colors.blue);

	for (const key of state.playerTrail) {
		const [x, y] = key.split(',').map(Number) as [number, number];
		paintCell(board, {x, y}, '█', colors.brandAlt);
	}

	for (const key of state.rivalTrail) {
		const [x, y] = key.split(',').map(Number) as [number, number];
		paintCell(board, {x, y}, '█', colors.failed);
	}

	paintCell(board, state.player, '◎', roleColor('player'));
	paintCell(board, state.rival, '✗', roleColor('hazard'));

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

export const GitCycleGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<CycleState>(() => initialState());
	const pendingRef = useRef<Direction | null>(null);

	const onDirection = useCallback((direction: Direction) => {
		pendingRef.current = direction;
		setState(current => {
			if (direction === oppositeDirection(current.direction)) {
				return current;
			}

			return {...current, nextDirection: direction};
		});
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
				let combo = current.combo;
				let message = current.message;
				let nextPopupId = current.nextPopupId;
				let score = current.score;
				let survived = current.survived;
				let wrecks = current.wrecks;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];

				const direction =
					pendingRef.current &&
					pendingRef.current !== oppositeDirection(current.direction)
						? pendingRef.current
						: current.nextDirection;
				pendingRef.current = null;

				const playerTrail = [...current.playerTrail, pointKey(current.player)];
				const rivalTrail = [...current.rivalTrail, pointKey(current.rival)];

				// Cap trail length for readability / fairness
				const maxTrail = 80;
				const trimmedPlayer =
					playerTrail.length > maxTrail
						? playerTrail.slice(playerTrail.length - maxTrail)
						: playerTrail;
				const trimmedRival =
					rivalTrail.length > maxTrail
						? rivalTrail.slice(rivalTrail.length - maxTrail)
						: rivalTrail;

				const blocked = new Set([...trimmedPlayer, ...trimmedRival]);

				const rawNext = movePoint(current.player, direction);
				let player = {
					x: wrapCoord(rawNext.x, BOARD_WIDTH),
					y: wrapCoord(rawNext.y, BOARD_HEIGHT),
				};

				const rivalDirection = chooseRivalDirection(
					current.rival,
					current.rivalDirection,
					blocked,
					player,
				);
				const rawRival = movePoint(current.rival, rivalDirection);
				let rival = {
					x: wrapCoord(rawRival.x, BOARD_WIDTH),
					y: wrapCoord(rawRival.y, BOARD_HEIGHT),
				};

				const playerHit =
					blocked.has(pointKey(player)) ||
					pointKey(player) === pointKey(rival);
				const rivalHit =
					blocked.has(pointKey(rival)) ||
					pointKey(rival) === pointKey(player);

				if (playerHit) {
					const delta = -8;
					score += delta;
					combo = 0;
					wrecks += 1;
					message = `${delta} crossed your own history. Fresh branch.`;
					newFlash = 'bad';
					newPopups.push(
						createPopup(nextPopupId, delta, player.x, 'bad', player.y),
					);
					nextPopupId += 1;
					// Reset both trails and positions
					player = {x: 4, y: 6};
					rival = {x: 13, y: 6};
					return {
						banner,
						bestCombo,
						combo,
						direction: 'right',
						elapsedMs,
						flash: 'bad',
						flashTicksLeft: 2,
						message: pushMessage(
							{
								message: current.message,
								prevMessage: current.prevMessage,
							},
							message,
						).message,
						nextDirection: 'right',
						nextPopupId,
						player,
						playerTrail: [],
						popups: [
							...advancePopups(current.popups),
							...newPopups,
						],
						prevMessage: current.message,
						rival,
						rivalDirection: 'left',
						rivalTrail: [],
						score,
						survived,
						tick,
						wrecks,
					};
				}

				if (rivalHit && !playerHit) {
					const nextCombo = combo + 1;
					const points = 10 + comboBonus(nextCombo);
					score += points;
					combo = nextCombo;
					bestCombo = Math.max(bestCombo, combo);
					message = `+${points} rival crashed into history!`;
					banner = comboBannerFor(current.combo, combo) ?? banner;
					newFlash = 'good';
					newPopups.push(
						createPopup(nextPopupId, points, rival.x, 'good', rival.y),
					);
					nextPopupId += 1;
					rival = {x: 13, y: Math.floor(Math.random() * BOARD_HEIGHT)};
				}

				survived += 1;
				if (survived % 3 === 0) {
					score += 1;
				}

				if (survived % 20 === 0) {
					const nextCombo = combo + 1;
					const points = 5;
					score += points;
					combo = nextCombo;
					bestCombo = Math.max(bestCombo, combo);
					message = `+${points} clean commit streak x${combo}.`;
					banner = comboBannerFor(current.combo, combo) ?? banner;
					newFlash = 'good';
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
					direction,
					elapsedMs,
					flash,
					flashTicksLeft,
					message: log.message,
					nextDirection: direction,
					nextPopupId,
					player,
					playerTrail: trimmedPlayer,
					popups,
					prevMessage: log.prevMessage,
					rival,
					rivalDirection,
					rivalTrail: rivalHit ? [] : trimmedRival,
					score,
					survived,
					tick,
					wrecks,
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
				{label: 'Ticks', value: state.survived},
				{label: 'Wrecks', value: state.wrecks},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.score,
			state.survived,
			state.wrecks,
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
			flavor="neon trails · wrap edges · force the rival to crash"
			flash={state.flash}
			message={state.message}
			objective={definition.objective}
			prevMessage={state.prevMessage}
			score={state.score}
			shake={shouldShake(state.flash, state.flashTicksLeft)}
			status={[
				{label: 'Live', value: state.survived},
				{label: 'Trail', value: state.playerTrail.length},
				{label: 'Wrecks', value: state.wrecks},
			]}
			title={definition.name}
		/>
	);
};
