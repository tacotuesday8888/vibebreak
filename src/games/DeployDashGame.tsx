import {useEffect, useMemo, useState} from 'react';
import {useInput} from 'ink';
import {GameShell} from '../components/GameShell.js';
import type {BoardCell} from '../components/GameShell.js';
import type {GameComponentProps, GameResult} from '../types.js';
import {colors} from '../utils/theme.js';
import {
	BOARD_HEIGHT,
	BOARD_WIDTH,
	Banner,
	FlashKind,
	Popup,
	advanceBanner,
	advanceFlash,
	advancePopups,
	comboBannerFor,
	comboBonus,
	createBoard,
	createPopup,
	paintCell,
	pushMessage,
	shouldShake,
	useFinishOnce,
} from './gameHelpers.js';

const TICK_MS = 120;
const PLAYER_X = 3;
const GROUND_Y = BOARD_HEIGHT - 1;
const SPAWN_EVERY_TICKS = 10;
const JUMP_VELOCITY = -3;

type ObstacleKind = 'bug' | 'ci' | 'cloud' | 'check' | 'coffee';

type Obstacle = {
	id: number;
	kind: ObstacleKind;
	label: string;
	needsDuck: boolean;
	points: number;
	x: number;
	y: number;
};

type DashState = {
	banner: Banner | null;
	bestCombo: number;
	bonks: number;
	combo: number;
	distance: number;
	ducking: boolean;
	elapsedMs: number;
	flash: FlashKind;
	flashTicksLeft: number;
	jumps: number;
	message: string;
	nextId: number;
	nextPopupId: number;
	obstacles: Obstacle[];
	pickups: number;
	playerY: number;
	popups: Popup[];
	prevMessage: string;
	score: number;
	tick: number;
	velocity: number;
};

const createObstacle = (id: number): Obstacle => {
	const roll = Math.random();

	if (roll < 0.28) {
		return {
			id,
			kind: 'bug',
			label: '🐛',
			needsDuck: false,
			points: -8,
			x: BOARD_WIDTH - 1,
			y: GROUND_Y,
		};
	}

	if (roll < 0.48) {
		return {
			id,
			kind: 'ci',
			label: '#',
			needsDuck: false,
			points: -7,
			x: BOARD_WIDTH - 1,
			y: GROUND_Y,
		};
	}

	if (roll < 0.68) {
		return {
			id,
			kind: 'cloud',
			label: '☁',
			needsDuck: true,
			points: -6,
			x: BOARD_WIDTH - 1,
			y: GROUND_Y - 1,
		};
	}

	if (roll < 0.86) {
		return {
			id,
			kind: 'check',
			label: '✓',
			needsDuck: false,
			points: 5,
			x: BOARD_WIDTH - 1,
			y: GROUND_Y,
		};
	}

	return {
		id,
		kind: 'coffee',
		label: '☕',
		needsDuck: false,
		points: 8,
		x: BOARD_WIDTH - 1,
		y: GROUND_Y,
	};
};

const initialState = (): DashState => ({
	banner: null,
	bestCombo: 0,
	bonks: 0,
	combo: 0,
	distance: 0,
	ducking: false,
	elapsedMs: 0,
	flash: null,
	flashTicksLeft: 0,
	jumps: 0,
	message: 'Sprint the deploy rails. Jump bugs, duck clouds.',
	nextId: 1,
	nextPopupId: 1,
	obstacles: [],
	pickups: 0,
	playerY: GROUND_Y,
	popups: [],
	prevMessage: '',
	score: 0,
	tick: 0,
	velocity: 0,
});

const finishMessage = (score: number): string => {
	if (score < 15) {
		return 'The deploy stalled at 12%. CI sent thoughts and prayers.';
	}

	if (score < 55) {
		return 'Solid run. Production only flinched a little.';
	}

	return 'Ship it. Even the rollback script clapped.';
};

const playerOccupies = (playerY: number, ducking: boolean): Set<number> => {
	const rows = new Set<number>([playerY]);

	if (!ducking && playerY === GROUND_Y) {
		rows.add(GROUND_Y - 1);
	}

	return rows;
};

const buildBoard = ({
	ducking,
	obstacles,
	playerY,
	popups,
}: {
	ducking: boolean;
	obstacles: Obstacle[];
	playerY: number;
	popups: Popup[];
}): BoardCell[][] => {
	const board = createBoard();

	for (let x = 0; x < BOARD_WIDTH; x += 1) {
		paintCell(board, {x, y: GROUND_Y}, '─', colors.brandAlt);
	}

	for (const obstacle of obstacles) {
		const color =
			obstacle.kind === 'check' || obstacle.kind === 'coffee'
				? colors.accent
				: obstacle.kind === 'cloud'
					? colors.brand
					: colors.failed;
		paintCell(board, obstacle, obstacle.label, color);
	}

	const sprite = ducking ? '_o_' : playerY < GROUND_Y ? '^o^' : '>o>';
	paintCell(
		board,
		{x: PLAYER_X, y: playerY},
		sprite,
		colors.saved,
	);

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

export const DeployDashGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<DashState>(() => initialState());

	useInput((input, key) => {
		const normalizedInput = input.toLowerCase();

		if (normalizedInput === 'q' || key.escape) {
			onExit();
			return;
		}

		if (normalizedInput === ' ' || normalizedInput === 'w' || key.upArrow) {
			setState(current => {
				if (current.playerY < GROUND_Y || current.ducking) {
					return current;
				}

				return {
					...current,
					ducking: false,
					jumps: current.jumps + 1,
					velocity: JUMP_VELOCITY,
				};
			});
			return;
		}

		if (normalizedInput === 's' || key.downArrow) {
			setState(current => {
				if (current.playerY < GROUND_Y) {
					return current;
				}

				return {...current, ducking: true};
			});
			return;
		}

		if (key.upArrow || normalizedInput === 'w') {
			setState(current => ({...current, ducking: false}));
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
				let velocity = current.velocity;
				let playerY = current.playerY;
				let ducking = current.ducking;
				let banner = advanceBanner(current.banner);
				let bestCombo = current.bestCombo;
				let combo = current.combo;
				let bonks = current.bonks;
				let distance = current.distance;
				let jumps = current.jumps;
				let message = current.message;
				let nextId = current.nextId;
				let nextPopupId = current.nextPopupId;
				let pickups = current.pickups;
				let score = current.score;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];
				const obstacles: Obstacle[] = [];

				if (playerY < GROUND_Y || velocity < 0) {
					velocity += 1;
					playerY = Math.min(GROUND_Y, playerY + Math.sign(velocity || 1) * Math.min(Math.abs(velocity), 2));
					if (velocity > 0 && playerY >= GROUND_Y) {
						playerY = GROUND_Y;
						velocity = 0;
					}
					if (playerY < GROUND_Y) {
						ducking = false;
					}
				} else if (tick % 3 === 0) {
					// Release duck unless player keeps holding; auto-stand after a beat.
					ducking = false;
				}

				if (tick % 2 === 0) {
					distance += 1;
					score += 1;
				}

				const occupied = playerOccupies(playerY, ducking);

				for (const obstacle of current.obstacles) {
					const moved: Obstacle = {...obstacle, x: obstacle.x - 1};

					if (moved.x < 0) {
						continue;
					}

					if (moved.x === PLAYER_X && occupied.has(moved.y)) {
						if (moved.kind === 'check' || moved.kind === 'coffee') {
							const nextCombo = combo + 1;
							const points = moved.points + comboBonus(nextCombo);
							score += points;
							combo = nextCombo;
							bestCombo = Math.max(bestCombo, combo);
							pickups += 1;
							message =
								moved.kind === 'coffee'
									? `+${points} caffeine deploy boost.`
									: `+${points} green check snatched mid-sprint.`;
							banner = comboBannerFor(current.combo, combo) ?? banner;
							newFlash = 'good';
							newPopups.push(createPopup(nextPopupId, points, PLAYER_X));
							nextPopupId += 1;
							continue;
						}

						const canClearCloud = moved.needsDuck && ducking;
						const canClearGround =
							!moved.needsDuck && playerY < GROUND_Y;

						if (canClearCloud || canClearGround) {
							const nextCombo = combo + 1;
							const points = 3 + comboBonus(nextCombo);
							score += points;
							combo = nextCombo;
							bestCombo = Math.max(bestCombo, combo);
							message = `+${points} clean dodge. Combo x${combo}.`;
							banner = comboBannerFor(current.combo, combo) ?? banner;
							newFlash = 'good';
							newPopups.push(createPopup(nextPopupId, points, PLAYER_X));
							nextPopupId += 1;
							obstacles.push(moved);
							continue;
						}

						const delta = moved.points;
						score += delta;
						combo = 0;
						bonks += 1;
						message = `${delta} bonked a ${moved.kind}. Keep sprinting.`;
						newFlash = 'bad';
						newPopups.push(createPopup(nextPopupId, delta, PLAYER_X));
						nextPopupId += 1;
						continue;
					}

					obstacles.push(moved);
				}

				if (
					elapsedMs < definition.durationSeconds * 1000 &&
					tick % SPAWN_EVERY_TICKS === 0
				) {
					obstacles.push(createObstacle(nextId));
					nextId += 1;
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
					distance,
					ducking,
					elapsedMs,
					flash,
					flashTicksLeft,
					jumps,
					message: log.message,
					nextId,
					nextPopupId,
					obstacles,
					pickups,
					playerY,
					popups,
					prevMessage: log.prevMessage,
					score,
					tick,
					velocity,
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
				{label: 'Distance', value: state.distance},
				{label: 'Pickups', value: state.pickups},
				{label: 'Bonks', value: state.bonks},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.bonks,
			state.distance,
			state.pickups,
			state.score,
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
				ducking: state.ducking,
				obstacles: state.obstacles,
				playerY: state.playerY,
				popups: state.popups,
			}),
		[state.ducking, state.obstacles, state.playerY, state.popups],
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
				{label: 'Dist', value: state.distance},
				{label: 'Loot', value: state.pickups},
				{label: 'Bonks', value: state.bonks},
			]}
			title={definition.name}
		/>
	);
};
