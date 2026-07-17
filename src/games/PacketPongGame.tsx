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
import {fillStars, glyphs, paintVLine, roleColor} from './sprites.js';

const TICK_MS = 90;
const PADDLE_HEIGHT = 3;
const PLAYER_X = 1;
const AI_X = BOARD_WIDTH - 2;

type PongState = {
	aiY: number;
	ballDx: number;
	ballDy: number;
	ballX: number;
	ballY: number;
	banner: Banner | null;
	bestCombo: number;
	combo: number;
	elapsedMs: number;
	flash: FlashKind;
	flashTicksLeft: number;
	goals: number;
	message: string;
	misses: number;
	nextPopupId: number;
	playerY: number;
	popups: Popup[];
	prevMessage: string;
	rally: number;
	score: number;
	tick: number;
};

const clampPaddle = (y: number): number =>
	Math.max(0, Math.min(BOARD_HEIGHT - PADDLE_HEIGHT, y));

const resetBall = (towardPlayer: boolean): Pick<
	PongState,
	'ballDx' | 'ballDy' | 'ballX' | 'ballY'
> => ({
	ballDx: towardPlayer ? -1 : 1,
	ballDy: Math.random() > 0.5 ? 1 : -1,
	ballX: Math.floor(BOARD_WIDTH / 2),
	ballY: Math.floor(BOARD_HEIGHT / 2),
});

const initialState = (): PongState => ({
	aiY: Math.floor(BOARD_HEIGHT / 2) - 1,
	...resetBall(false),
	banner: null,
	bestCombo: 0,
	combo: 0,
	elapsedMs: 0,
	flash: null,
	flashTicksLeft: 0,
	goals: 0,
	message: 'Keep the API packet alive. Prod is mean.',
	misses: 0,
	nextPopupId: 1,
	playerY: Math.floor(BOARD_HEIGHT / 2) - 1,
	popups: [],
	prevMessage: '',
	rally: 0,
	score: 0,
	tick: 0,
});

const finishMessage = (score: number): string => {
	if (score < 15) {
		return 'Packet dropped. Prod filed a ticket about you.';
	}

	if (score < 55) {
		return 'Solid volley. The API mostly stayed up.';
	}

	return 'Latency hero. Even the load balancer clapped.';
};

const paddleCovers = (paddleY: number, y: number): boolean =>
	y >= paddleY && y < paddleY + PADDLE_HEIGHT;

const buildBoard = (state: PongState): BoardCell[][] => {
	const board = createBoard();
	fillStars(board, 3, 0.08, colors.blue);

	const mid = Math.floor(BOARD_WIDTH / 2);
	for (let y = 0; y < BOARD_HEIGHT; y += 2) {
		paintCell(board, {x: mid, y}, glyphs.net, colors.brand);
	}

	paintVLine(
		board,
		PLAYER_X,
		state.playerY,
		state.playerY + PADDLE_HEIGHT - 1,
		glyphs.paddle,
		roleColor('player'),
	);
	paintVLine(
		board,
		AI_X,
		state.aiY,
		state.aiY + PADDLE_HEIGHT - 1,
		glyphs.paddle,
		roleColor('hazard'),
	);
	paintCell(
		board,
		{x: state.ballX, y: state.ballY},
		glyphs.ball,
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

export const PacketPongGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<PongState>(() => initialState());

	useInput((input, key) => {
		const normalized = input.toLowerCase();

		if (normalized === 'q' || key.escape) {
			onExit();
			return;
		}

		if (key.upArrow || normalized === 'w') {
			setState(current => ({
				...current,
				playerY: clampPaddle(current.playerY - 1),
			}));
			return;
		}

		if (key.downArrow || normalized === 's') {
			setState(current => ({
				...current,
				playerY: clampPaddle(current.playerY + 1),
			}));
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
				let combo = current.combo;
				let goals = current.goals;
				let message = current.message;
				let misses = current.misses;
				let nextPopupId = current.nextPopupId;
				let rally = current.rally;
				let score = current.score;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];

				let ballX = current.ballX + current.ballDx;
				let ballY = current.ballY + current.ballDy;
				let ballDx = current.ballDx;
				let ballDy = current.ballDy;
				let aiY = current.aiY;

				if (ballY < 0 || ballY >= BOARD_HEIGHT) {
					ballDy = -ballDy;
					ballY = current.ballY + ballDy;
				}

				// AI tracks ball with slight lag
				if (tick % 2 === 0) {
					const target = ballY - 1;
					if (target < aiY) {
						aiY = clampPaddle(aiY - 1);
					} else if (target > aiY) {
						aiY = clampPaddle(aiY + 1);
					}
				}

				if (ballX <= PLAYER_X) {
					if (paddleCovers(current.playerY, ballY)) {
						ballDx = 1;
						ballX = PLAYER_X + 1;
						rally += 1;
						const nextCombo = combo + 1;
						const points = 2 + comboBonus(nextCombo);
						score += points;
						combo = nextCombo;
						bestCombo = Math.max(bestCombo, combo);
						message = `+${points} paddle save. Rally x${rally}.`;
						banner = comboBannerFor(current.combo, combo) ?? banner;
						newFlash = 'good';
						newPopups.push(createPopup(nextPopupId, points, PLAYER_X));
						nextPopupId += 1;
					} else {
						const delta = -5;
						score += delta;
						combo = 0;
						rally = 0;
						misses += 1;
						message = `${delta} packet lost to the void.`;
						newFlash = 'bad';
						newPopups.push(createPopup(nextPopupId, delta, PLAYER_X));
						nextPopupId += 1;
						const reset = resetBall(false);
						ballX = reset.ballX;
						ballY = reset.ballY;
						ballDx = reset.ballDx;
						ballDy = reset.ballDy;
					}
				} else if (ballX >= AI_X) {
					if (paddleCovers(aiY, ballY)) {
						ballDx = -1;
						ballX = AI_X - 1;
						rally += 1;
						message = 'Prod returned the packet. Stay sharp.';
					} else {
						const nextCombo = combo + 1;
						const points = 8 + comboBonus(nextCombo);
						score += points;
						combo = nextCombo;
						bestCombo = Math.max(bestCombo, combo);
						goals += 1;
						rally = 0;
						message = `+${points} GOAL against prod!`;
						banner = comboBannerFor(current.combo, combo) ?? banner;
						newFlash = 'good';
						newPopups.push(createPopup(nextPopupId, points, AI_X));
						nextPopupId += 1;
						const reset = resetBall(true);
						ballX = reset.ballX;
						ballY = reset.ballY;
						ballDx = reset.ballDx;
						ballDy = reset.ballDy;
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
					aiY,
					ballDx,
					ballDy,
					ballX,
					ballY,
					banner,
					bestCombo,
					combo,
					elapsedMs,
					flash,
					flashTicksLeft,
					goals,
					message: log.message,
					misses,
					nextPopupId,
					playerY: current.playerY,
					popups,
					prevMessage: log.prevMessage,
					rally,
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
				{label: 'Goals', value: state.goals},
				{label: 'Misses', value: state.misses},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.goals,
			state.misses,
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
			emptyStyle="star"
			flavor="you vs prod · first to survive the rally"
			flash={state.flash}
			message={state.message}
			objective={definition.objective}
			prevMessage={state.prevMessage}
			score={state.score}
			shake={shouldShake(state.flash, state.flashTicksLeft)}
			status={[
				{label: 'Goals', value: state.goals},
				{label: 'Rally', value: state.rally},
				{label: 'Miss', value: state.misses},
			]}
			title={definition.name}
		/>
	);
};
