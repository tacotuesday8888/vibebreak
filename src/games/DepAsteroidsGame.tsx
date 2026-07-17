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
	Direction,
	FlashKind,
	Popup,
	advanceBanner,
	advanceFlash,
	advancePopups,
	comboBannerFor,
	comboBonus,
	createBoard,
	createPopup,
	movePoint,
	paintCell,
	pushMessage,
	shouldShake,
	useFinishOnce,
} from './gameHelpers.js';
import {fillStars, glyphs, roleColor, wrapCoord} from './sprites.js';

const TICK_MS = 120;
const FIRE_COOLDOWN = 3;
const SPAWN_EVERY = 14;

type RockSize = 1 | 2 | 3;

type Rock = {
	id: number;
	size: RockSize;
	x: number;
	y: number;
	dx: number;
	dy: number;
};

type Bullet = {
	id: number;
	x: number;
	y: number;
	dx: number;
	dy: number;
	life: number;
};

type AsteroidState = {
	banner: Banner | null;
	bestCombo: number;
	bullets: Bullet[];
	combo: number;
	direction: Direction;
	elapsedMs: number;
	fireCooldown: number;
	flash: FlashKind;
	flashTicksLeft: number;
	hits: number;
	message: string;
	nextId: number;
	nextPopupId: number;
	playerX: number;
	playerY: number;
	popups: Popup[];
	prevMessage: string;
	rocks: Rock[];
	score: number;
	tick: number;
	wrecks: number;
};

const shipGlyph = (direction: Direction): string => {
	if (direction === 'up') {
		return glyphs.shipUp;
	}

	if (direction === 'down') {
		return glyphs.shipDown;
	}

	if (direction === 'left') {
		return glyphs.shipLeft;
	}

	return glyphs.shipRight;
};

const rockGlyph = (size: RockSize): string => {
	if (size === 3) {
		return glyphs.rockBig;
	}

	if (size === 2) {
		return glyphs.rockMid;
	}

	return glyphs.rockSmall;
};

const randomEdgeRock = (id: number): Rock => {
	const edge = Math.floor(Math.random() * 4);
	let x = 0;
	let y = 0;

	if (edge === 0) {
		x = Math.floor(Math.random() * BOARD_WIDTH);
		y = 0;
	} else if (edge === 1) {
		x = BOARD_WIDTH - 1;
		y = Math.floor(Math.random() * BOARD_HEIGHT);
	} else if (edge === 2) {
		x = Math.floor(Math.random() * BOARD_WIDTH);
		y = BOARD_HEIGHT - 1;
	} else {
		x = 0;
		y = Math.floor(Math.random() * BOARD_HEIGHT);
	}

	const dirs: Array<{dx: number; dy: number}> = [
		{dx: 1, dy: 0},
		{dx: -1, dy: 0},
		{dx: 0, dy: 1},
		{dx: 0, dy: -1},
		{dx: 1, dy: 1},
		{dx: -1, dy: 1},
		{dx: 1, dy: -1},
		{dx: -1, dy: -1},
	];
	const dir = dirs[Math.floor(Math.random() * dirs.length)]!;

	return {
		id,
		size: (Math.random() > 0.55 ? 3 : Math.random() > 0.4 ? 2 : 1) as RockSize,
		x,
		y,
		dx: dir.dx,
		dy: dir.dy,
	};
};

const initialState = (): AsteroidState => ({
	banner: null,
	bestCombo: 0,
	bullets: [],
	combo: 0,
	direction: 'right',
	elapsedMs: 0,
	fireCooldown: 0,
	flash: null,
	flashTicksLeft: 0,
	hits: 0,
	message: 'Deps inbound. Spin, thrust, shoot.',
	nextId: 4,
	nextPopupId: 1,
	playerX: Math.floor(BOARD_WIDTH / 2),
	playerY: Math.floor(BOARD_HEIGHT / 2),
	popups: [],
	prevMessage: '',
	rocks: [randomEdgeRock(1), randomEdgeRock(2), randomEdgeRock(3)],
	score: 0,
	tick: 0,
	wrecks: 0,
});

const finishMessage = (score: number): string => {
	if (score < 20) {
		return 'node_modules won. Your ship is a stack dump.';
	}

	if (score < 70) {
		return 'Dependency field mostly clear. Ship still boots.';
	}

	return 'You audited the asteroid belt. Semver salutes you.';
};

const directionDelta = (direction: Direction): {dx: number; dy: number} => {
	if (direction === 'up') {
		return {dx: 0, dy: -1};
	}

	if (direction === 'down') {
		return {dx: 0, dy: 1};
	}

	if (direction === 'left') {
		return {dx: -1, dy: 0};
	}

	return {dx: 1, dy: 0};
};

const buildBoard = (state: AsteroidState): BoardCell[][] => {
	const board = createBoard();
	fillStars(board, 11, 0.14, colors.blue);

	for (const rock of state.rocks) {
		paintCell(
			board,
			{x: rock.x, y: rock.y},
			rockGlyph(rock.size),
			roleColor('hazard'),
		);
	}

	for (const bullet of state.bullets) {
		paintCell(
			board,
			{x: bullet.x, y: bullet.y},
			glyphs.bullet,
			roleColor('loot'),
		);
	}

	paintCell(
		board,
		{x: state.playerX, y: state.playerY},
		shipGlyph(state.direction),
		roleColor('player'),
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

export const DepAsteroidsGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<AsteroidState>(() => initialState());

	useInput((input, key) => {
		const normalized = input.toLowerCase();

		if (normalized === 'q' || key.escape) {
			onExit();
			return;
		}

		if (key.leftArrow || normalized === 'a') {
			setState(current => {
				const order: Direction[] = ['up', 'right', 'down', 'left'];
				const index = order.indexOf(current.direction);
				return {...current, direction: order[(index + 3) % 4]!};
			});
			return;
		}

		if (key.rightArrow || normalized === 'd') {
			setState(current => {
				const order: Direction[] = ['up', 'right', 'down', 'left'];
				const index = order.indexOf(current.direction);
				return {...current, direction: order[(index + 1) % 4]!};
			});
			return;
		}

		if (key.upArrow || normalized === 'w') {
			setState(current => {
				const next = movePoint(
					{x: current.playerX, y: current.playerY},
					current.direction,
				);
				return {
					...current,
					playerX: wrapCoord(next.x, BOARD_WIDTH),
					playerY: wrapCoord(next.y, BOARD_HEIGHT),
				};
			});
			return;
		}

		if (normalized === ' ' || key.return) {
			setState(current => {
				if (current.fireCooldown > 0) {
					return current;
				}

				const delta = directionDelta(current.direction);
				return {
					...current,
					bullets: [
						...current.bullets,
						{
							id: current.nextId,
							x: current.playerX,
							y: current.playerY,
							dx: delta.dx,
							dy: delta.dy,
							life: 8,
						},
					],
					fireCooldown: FIRE_COOLDOWN,
					nextId: current.nextId + 1,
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
				let combo = current.combo;
				let hits = current.hits;
				let message = current.message;
				let nextId = current.nextId;
				let nextPopupId = current.nextPopupId;
				let score = current.score;
				let wrecks = current.wrecks;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];

				let rocks = current.rocks.map(rock => ({
					...rock,
					x: wrapCoord(rock.x + rock.dx, BOARD_WIDTH),
					y: wrapCoord(rock.y + rock.dy, BOARD_HEIGHT),
				}));

				let bullets = current.bullets
					.map(bullet => ({
						...bullet,
						x: wrapCoord(bullet.x + bullet.dx, BOARD_WIDTH),
						y: wrapCoord(bullet.y + bullet.dy, BOARD_HEIGHT),
						life: bullet.life - 1,
					}))
					.filter(bullet => bullet.life > 0);

				const deadRocks = new Set<number>();
				const deadBullets = new Set<number>();
				const spawnRocks: Rock[] = [];

				for (const bullet of bullets) {
					const target = rocks.find(
						rock =>
							!deadRocks.has(rock.id) &&
							rock.x === bullet.x &&
							rock.y === bullet.y,
					);

					if (!target) {
						continue;
					}

					deadRocks.add(target.id);
					deadBullets.add(bullet.id);
					const nextCombo = combo + 1;
					const points = target.size * 4 + comboBonus(nextCombo);
					score += points;
					combo = nextCombo;
					bestCombo = Math.max(bestCombo, combo);
					hits += 1;
					message = `+${points} resolved dep ${rockGlyph(target.size)}.`;
					banner = comboBannerFor(current.combo, combo) ?? banner;
					newFlash = 'good';
					newPopups.push(
						createPopup(nextPopupId, points, target.x, 'good', target.y),
					);
					nextPopupId += 1;

					if (target.size > 1) {
						const nextSize = (target.size - 1) as RockSize;
						spawnRocks.push({
							id: nextId,
							size: nextSize,
							x: target.x,
							y: target.y,
							dx: target.dy === 0 ? 1 : target.dy,
							dy: target.dx === 0 ? 1 : -target.dx,
						});
						nextId += 1;
						spawnRocks.push({
							id: nextId,
							size: nextSize,
							x: target.x,
							y: target.y,
							dx: -(target.dy === 0 ? 1 : target.dy),
							dy: target.dx === 0 ? -1 : target.dx,
						});
						nextId += 1;
					}
				}

				rocks = [
					...rocks.filter(rock => !deadRocks.has(rock.id)),
					...spawnRocks,
				];
				bullets = bullets.filter(bullet => !deadBullets.has(bullet.id));

				const hitRock = rocks.find(
					rock =>
						rock.x === current.playerX && rock.y === current.playerY,
				);

				if (hitRock) {
					const delta = -8;
					score += delta;
					combo = 0;
					wrecks += 1;
					message = `${delta} dependency cratered the ship.`;
					newFlash = 'bad';
					newPopups.push(
						createPopup(nextPopupId, delta, current.playerX, 'bad', current.playerY),
					);
					nextPopupId += 1;
					rocks = rocks.filter(rock => rock.id !== hitRock.id);
				}

				if (tick % SPAWN_EVERY === 0 && rocks.length < 10) {
					rocks = [...rocks, randomEdgeRock(nextId)];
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
					bullets,
					combo,
					direction: current.direction,
					elapsedMs,
					fireCooldown: Math.max(0, current.fireCooldown - 1),
					flash,
					flashTicksLeft,
					hits,
					message: log.message,
					nextId,
					nextPopupId,
					playerX: current.playerX,
					playerY: current.playerY,
					popups,
					prevMessage: log.prevMessage,
					rocks,
					score,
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
				{label: 'Hits', value: state.hits},
				{label: 'Wrecks', value: state.wrecks},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.hits,
			state.score,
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
			flavor="rotate · thrust · fire · wrap around the void"
			flash={state.flash}
			message={state.message}
			objective={definition.objective}
			prevMessage={state.prevMessage}
			score={state.score}
			shake={shouldShake(state.flash, state.flashTicksLeft)}
			status={[
				{label: 'Hits', value: state.hits},
				{label: 'Rocks', value: state.rocks.length},
				{label: 'Wrecks', value: state.wrecks},
			]}
			title={definition.name}
		/>
	);
};
