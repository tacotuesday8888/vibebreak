import {useEffect, useMemo, useState} from 'react';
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
	moveLeft,
	moveRight,
	paintCell,
	pushMessage,
	shouldShake,
	useFinishOnce,
	useHorizontalControls,
} from './gameHelpers.js';

const TICK_MS = 100;
const PADDLE_Y = BOARD_HEIGHT - 1;
const PADDLE_WIDTH = 3;
const BRICK_ROWS = 3;
const BRICK_LABELS = ['TODO', 'lint', 'flaky', 'warn', 'nit'] as const;

type Brick = {
	id: number;
	label: string;
	x: number;
	y: number;
};

type Ball = {
	dx: number;
	dy: number;
	x: number;
	y: number;
};

type LintState = {
	ball: Ball;
	banner: Banner | null;
	bestCombo: number;
	bricks: Brick[];
	cleared: number;
	combo: number;
	elapsedMs: number;
	flash: FlashKind;
	flashTicksLeft: number;
	message: string;
	misses: number;
	nextPopupId: number;
	paddleX: number;
	popups: Popup[];
	prevMessage: string;
	score: number;
	tick: number;
};

const createBricks = (): Brick[] => {
	const bricks: Brick[] = [];
	let id = 1;

	for (let row = 0; row < BRICK_ROWS; row += 1) {
		for (let x = 1; x < BOARD_WIDTH - 1; x += 1) {
			bricks.push({
				id,
				label: BRICK_LABELS[(row + x) % BRICK_LABELS.length]!,
				x,
				y: 1 + row,
			});
			id += 1;
		}
	}

	return bricks;
};

const initialState = (): LintState => ({
	ball: {
		dx: Math.random() > 0.5 ? 1 : -1,
		dy: -1,
		x: Math.floor(BOARD_WIDTH / 2),
		y: PADDLE_Y - 2,
	},
	banner: null,
	bestCombo: 0,
	bricks: createBricks(),
	cleared: 0,
	combo: 0,
	elapsedMs: 0,
	flash: null,
	flashTicksLeft: 0,
	message: 'Bounce the fix through a wall of lint.',
	misses: 0,
	nextPopupId: 1,
	paddleX: Math.floor(BOARD_WIDTH / 2) - 1,
	popups: [],
	prevMessage: '',
	score: 0,
	tick: 0,
});

const finishMessage = (score: number): string => {
	if (score < 20) {
		return 'Lint still owns this file. The ball filed a complaint.';
	}

	if (score < 70) {
		return 'Warnings are thinning. Pretty solid cleanup.';
	}

	return 'Zero warnings energy. The linter filed for unemployment.';
};

const paddleCovers = (paddleX: number, x: number): boolean =>
	x >= paddleX && x < paddleX + PADDLE_WIDTH;

const resetBall = (paddleX: number): Ball => ({
	dx: Math.random() > 0.5 ? 1 : -1,
	dy: -1,
	x: Math.min(BOARD_WIDTH - 1, Math.max(0, paddleX + 1)),
	y: PADDLE_Y - 2,
});

const buildBoard = ({
	ball,
	bricks,
	paddleX,
	popups,
}: {
	ball: Ball;
	bricks: Brick[];
	paddleX: number;
	popups: Popup[];
}): BoardCell[][] => {
	const board = createBoard();

	for (const brick of bricks) {
		const color =
			brick.label === 'TODO'
				? colors.accent
				: brick.label === 'flaky'
					? colors.failed
					: colors.brandAlt;
		paintCell(board, brick, brick.label.slice(0, 3), color);
	}

	for (let offset = 0; offset < PADDLE_WIDTH; offset += 1) {
		paintCell(
			board,
			{x: paddleX + offset, y: PADDLE_Y},
			'=',
			colors.saved,
		);
	}

	paintCell(board, ball, 'o', colors.accent);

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

export const LintBreakGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<LintState>(() => initialState());

	useHorizontalControls(
		() => {
			setState(current => ({
				...current,
				paddleX: moveLeft(current.paddleX),
			}));
		},
		() => {
			setState(current => ({
				...current,
				paddleX: Math.min(BOARD_WIDTH - PADDLE_WIDTH, current.paddleX + 1),
			}));
		},
		onExit,
	);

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
				let bricks = current.bricks.map(brick => ({...brick}));
				let ball = {...current.ball};
				let cleared = current.cleared;
				let combo = current.combo;
				let message = current.message;
				let misses = current.misses;
				let nextPopupId = current.nextPopupId;
				let score = current.score;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];

				let nextX = ball.x + ball.dx;
				let nextY = ball.y + ball.dy;
				let dx = ball.dx;
				let dy = ball.dy;

				if (nextX < 0 || nextX >= BOARD_WIDTH) {
					dx = -dx;
					nextX = ball.x + dx;
				}

				if (nextY < 0) {
					dy = -dy;
					nextY = ball.y + dy;
				}

				if (nextY >= PADDLE_Y) {
					if (paddleCovers(current.paddleX, nextX) || paddleCovers(current.paddleX, ball.x)) {
						dy = -1;
						nextY = PADDLE_Y - 1;
						const paddleCenter = current.paddleX + 1;
						dx = nextX < paddleCenter ? -1 : nextX > paddleCenter ? 1 : dx;
						message = 'Paddle save. Keep the fix in play.';
						newFlash = 'good';
					} else {
						const delta = -6;
						score += delta;
						combo = 0;
						misses += 1;
						message = `${delta} dropped the fix. Fresh bounce.`;
						newFlash = 'bad';
						newPopups.push(createPopup(nextPopupId, delta, ball.x));
						nextPopupId += 1;
						ball = resetBall(current.paddleX);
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
							ball,
							banner,
							bestCombo,
							bricks,
							cleared,
							combo,
							elapsedMs,
							flash,
							flashTicksLeft,
							message: log.message,
							misses,
							nextPopupId,
							popups,
							prevMessage: log.prevMessage,
							score,
							tick,
						};
					}
				}

				const hitIndex = bricks.findIndex(
					brick => brick.x === nextX && brick.y === nextY,
				);

				if (hitIndex !== -1) {
					const brick = bricks[hitIndex]!;
					bricks = bricks.filter((_, index) => index !== hitIndex);
					dy = -dy;
					nextY = ball.y + dy;
					const nextCombo = combo + 1;
					const points = 4 + comboBonus(nextCombo);
					score += points;
					combo = nextCombo;
					bestCombo = Math.max(bestCombo, combo);
					cleared += 1;
					message = `+${points} cleared ${brick.label}. Combo x${combo}.`;
					banner = comboBannerFor(current.combo, combo) ?? banner;
					newFlash = 'good';
					newPopups.push(createPopup(nextPopupId, points, brick.x, 'good', brick.y));
					nextPopupId += 1;
				}

				ball = {dx, dy, x: nextX, y: nextY};

				if (bricks.length === 0) {
					const bonus = 20;
					score += bonus;
					bricks = createBricks();
					message = `+${bonus} wall rebuilt. Fresh lint to smash.`;
					banner = {
						color: colors.accent,
						text: 'REBUILD!',
						ticksLeft: 6,
					};
					newFlash = 'good';
					newPopups.push(createPopup(nextPopupId, bonus, current.paddleX + 1));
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
					ball,
					banner,
					bestCombo,
					bricks,
					cleared,
					combo,
					elapsedMs,
					flash,
					flashTicksLeft,
					message: log.message,
					misses,
					nextPopupId,
					paddleX: current.paddleX,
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
				{label: 'Cleared', value: state.cleared},
				{label: 'Misses', value: state.misses},
				{label: 'Left', value: state.bricks.length},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.bricks.length,
			state.cleared,
			state.misses,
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
				ball: state.ball,
				bricks: state.bricks,
				paddleX: state.paddleX,
				popups: state.popups,
			}),
		[state.ball, state.bricks, state.paddleX, state.popups],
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
				{label: 'Cleared', value: state.cleared},
				{label: 'Misses', value: state.misses},
				{label: 'Left', value: state.bricks.length},
			]}
			title={definition.name}
		/>
	);
};
