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
} from './gameHelpers.js';

const TICK_MS = 140;
const PLAYER_Y = BOARD_HEIGHT - 1;
const FIRE_COOLDOWN_TICKS = 3;
const BUG_STEP_TICKS = 8;

type Bug = {
	id: number;
	label: string;
	x: number;
	y: number;
};

type Bullet = {
	id: number;
	x: number;
	y: number;
};

type InvadersState = {
	banner: Banner | null;
	bestCombo: number;
	bugs: Bug[];
	bullets: Bullet[];
	combo: number;
	direction: 1 | -1;
	elapsedMs: number;
	fireCooldown: number;
	flash: FlashKind;
	flashTicksLeft: number;
	hits: number;
	leaks: number;
	message: string;
	nextId: number;
	nextPopupId: number;
	playerX: number;
	popups: Popup[];
	prevMessage: string;
	score: number;
	tick: number;
	wave: number;
};

const bugLabelFor = (index: number): string => {
	const labels = ['🐛', '!', 'ERR'] as const;
	return labels[index % labels.length]!;
};

const createWave = (wave: number, nextId: number): {bugs: Bug[]; nextId: number} => {
	const bugs: Bug[] = [];
	const rows = Math.min(3, 1 + Math.floor(wave / 2));
	const cols = Math.min(8, 5 + wave);
	const startX = Math.max(0, Math.floor((BOARD_WIDTH - cols) / 2));
	let id = nextId;

	for (let row = 0; row < rows; row += 1) {
		for (let col = 0; col < cols; col += 1) {
			bugs.push({
				id,
				label: bugLabelFor(row + col + wave),
				x: startX + col,
				y: 1 + row,
			});
			id += 1;
		}
	}

	return {bugs, nextId: id};
};

const initialState = (): InvadersState => {
	const wave = 1;
	const spawned = createWave(wave, 1);

	return {
		banner: null,
		bestCombo: 0,
		bugs: spawned.bugs,
		bullets: [],
		combo: 0,
		direction: 1,
		elapsedMs: 0,
		fireCooldown: 0,
		flash: null,
		flashTicksLeft: 0,
		hits: 0,
		leaks: 0,
		message: 'Squash the swarm before it lands on prod.',
		nextId: spawned.nextId,
		nextPopupId: 1,
		playerX: Math.floor(BOARD_WIDTH / 2),
		popups: [],
		prevMessage: '',
		score: 0,
		tick: 0,
		wave,
	};
};

const finishMessage = (score: number): string => {
	if (score < 20) {
		return 'The bugs opened a war room and invited your pager.';
	}

	if (score < 70) {
		return 'Wave mostly contained. On-call can breathe.';
	}

	return 'Bug apocalypse averted. The backlog bows.';
};

const buildBoard = ({
	bugs,
	bullets,
	playerX,
	popups,
}: {
	bugs: Bug[];
	bullets: Bullet[];
	playerX: number;
	popups: Popup[];
}): BoardCell[][] => {
	const board = createBoard();

	for (const bug of bugs) {
		paintCell(
			board,
			bug,
			bug.label,
			bug.label === '🐛' ? colors.failed : colors.brandAlt,
		);
	}

	for (const bullet of bullets) {
		paintCell(board, bullet, '|', colors.accent);
	}

	paintCell(board, {x: playerX, y: PLAYER_Y}, '<o>', colors.saved);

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

export const BugInvadersGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<InvadersState>(() => initialState());

	const fire = useCallback(() => {
		setState(current => {
			if (current.fireCooldown > 0) {
				return current;
			}

			return {
				...current,
				bullets: [
					...current.bullets,
					{
						id: current.nextId,
						x: current.playerX,
						y: PLAYER_Y - 1,
					},
				],
				fireCooldown: FIRE_COOLDOWN_TICKS,
				nextId: current.nextId + 1,
			};
		});
	}, []);

	useInput((input, key) => {
		const normalizedInput = input.toLowerCase();

		if (normalizedInput === 'q' || key.escape) {
			onExit();
			return;
		}

		if (key.leftArrow || normalizedInput === 'a') {
			setState(current => ({
				...current,
				playerX: moveLeft(current.playerX),
			}));
			return;
		}

		if (key.rightArrow || normalizedInput === 'd') {
			setState(current => ({
				...current,
				playerX: moveRight(current.playerX),
			}));
			return;
		}

		if (normalizedInput === ' ' || key.return) {
			fire();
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
				let bugs = current.bugs.map(bug => ({...bug}));
				let bullets = current.bullets.map(bullet => ({...bullet}));
				let combo = current.combo;
				let direction = current.direction;
				let fireCooldown = Math.max(0, current.fireCooldown - 1);
				let hits = current.hits;
				let leaks = current.leaks;
				let message = current.message;
				let nextId = current.nextId;
				let nextPopupId = current.nextPopupId;
				let score = current.score;
				let wave = current.wave;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];

				bullets = bullets
					.map(bullet => ({...bullet, y: bullet.y - 1}))
					.filter(bullet => bullet.y >= 0);

				const remainingBugs: Bug[] = [];
				const remainingBullets: Bullet[] = [];
				const hitBugIds = new Set<number>();
				const hitBulletIds = new Set<number>();

				for (const bullet of bullets) {
					const target = bugs.find(
						bug =>
							!hitBugIds.has(bug.id) &&
							bug.x === bullet.x &&
							bug.y === bullet.y,
					);

					if (target) {
						hitBugIds.add(target.id);
						hitBulletIds.add(bullet.id);
						const nextCombo = combo + 1;
						const points = 5 + comboBonus(nextCombo);
						score += points;
						combo = nextCombo;
						bestCombo = Math.max(bestCombo, combo);
						hits += 1;
						message = `+${points} squashed ${target.label}. Combo x${combo}.`;
						banner = comboBannerFor(current.combo, combo) ?? banner;
						newFlash = 'good';
						newPopups.push(createPopup(nextPopupId, points, target.x, 'good', target.y));
						nextPopupId += 1;
						continue;
					}

					remainingBullets.push(bullet);
				}

				bullets = remainingBullets;

				for (const bug of bugs) {
					if (!hitBugIds.has(bug.id)) {
						remainingBugs.push(bug);
					}
				}

				bugs = remainingBugs;

				if (tick % BUG_STEP_TICKS === 0 && bugs.length > 0) {
					const minX = Math.min(...bugs.map(bug => bug.x));
					const maxX = Math.max(...bugs.map(bug => bug.x));
					let stepDown = false;

					if (
						(direction === 1 && maxX >= BOARD_WIDTH - 1) ||
						(direction === -1 && minX <= 0)
					) {
						stepDown = true;
						direction = direction === 1 ? -1 : 1;
					}

					bugs = bugs.map(bug => ({
						...bug,
						x: stepDown ? bug.x : bug.x + direction,
						y: stepDown ? bug.y + 1 : bug.y,
					}));
				}

				const stillAlive: Bug[] = [];
				for (const bug of bugs) {
					if (bug.y >= PLAYER_Y) {
						const delta = -6;
						score += delta;
						combo = 0;
						leaks += 1;
						message = `${delta} bug leaked into prod.`;
						newFlash = 'bad';
						newPopups.push(createPopup(nextPopupId, delta, bug.x));
						nextPopupId += 1;
						continue;
					}

					stillAlive.push(bug);
				}

				bugs = stillAlive;

				if (bugs.length === 0) {
					const bonus = 12 + wave * 3;
					score += bonus;
					wave += 1;
					const spawned = createWave(wave, nextId);
					bugs = spawned.bugs;
					nextId = spawned.nextId;
					combo = Math.max(combo, 1);
					message = `+${bonus} wave ${wave - 1} cleared. Fresh swarm inbound.`;
					banner = {
						color: colors.accent,
						text: `WAVE ${wave}`,
						ticksLeft: 6,
					};
					newFlash = 'good';
					newPopups.push(createPopup(nextPopupId, bonus, current.playerX));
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
					bugs,
					bullets,
					combo,
					direction,
					elapsedMs,
					fireCooldown,
					flash,
					flashTicksLeft,
					hits,
					leaks,
					message: log.message,
					nextId,
					nextPopupId,
					playerX: current.playerX,
					popups,
					prevMessage: log.prevMessage,
					score,
					tick,
					wave,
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
				{label: 'Hits', value: state.hits},
				{label: 'Wave', value: state.wave},
				{label: 'Leaks', value: state.leaks},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.hits,
			state.leaks,
			state.score,
			state.wave,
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
				bugs: state.bugs,
				bullets: state.bullets,
				playerX: state.playerX,
				popups: state.popups,
			}),
		[state.bugs, state.bullets, state.playerX, state.popups],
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
				{label: 'Hits', value: state.hits},
				{label: 'Wave', value: state.wave},
				{label: 'Leaks', value: state.leaks},
			]}
			title={definition.name}
		/>
	);
};
