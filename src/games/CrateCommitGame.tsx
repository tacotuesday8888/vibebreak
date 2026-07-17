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
	movePoint,
	paintCell,
	pointKey,
	pushMessage,
	shouldShake,
	useDirectionalControls,
	useFinishOnce,
} from './gameHelpers.js';
import {glyphs, roleColor} from './sprites.js';

const TICK_MS = 160;

type Room = {
	crates: Point[];
	player: Point;
	targets: Point[];
	walls: Set<string>;
};

type CrateState = {
	banner: Banner | null;
	bestCombo: number;
	combo: number;
	crates: Point[];
	elapsedMs: number;
	flash: FlashKind;
	flashTicksLeft: number;
	message: string;
	nextPopupId: number;
	pendingDirection: Direction | null;
	placed: number;
	player: Point;
	popups: Popup[];
	prevMessage: string;
	rooms: number;
	score: number;
	targets: Point[];
	tick: number;
	walls: Set<string>;
};

const ROOM_TEMPLATES: string[][] = [
	[
		'##################',
		'#................#',
		'#..##......##....#',
		'#..#...C....#..T.#',
		'#..#........#....#',
		'#....P...........#',
		'#.......C.....T..#',
		'#..##........##..#',
		'#................#',
		'#...T.....C......#',
		'#................#',
		'##################',
	],
	[
		'##################',
		'#P...............#',
		'#.####......####.#',
		'#.#..C......C..#.#',
		'#.#.....TT.....#.#',
		'#.#............#.#',
		'#.#...C....C...#.#',
		'#.#.....TT.....#.#',
		'#.####......####.#',
		'#................#',
		'#................#',
		'##################',
	],
	[
		'##################',
		'#................#',
		'#..###......###..#',
		'#..#T.C....C.T#..#',
		'#..#..........#..#',
		'#......P.........#',
		'#..#..........#..#',
		'#..#T.C....C.T#..#',
		'#..###......###..#',
		'#................#',
		'#................#',
		'##################',
	],
];

const parseRoom = (template: string[]): Room => {
	const walls = new Set<string>();
	const crates: Point[] = [];
	const targets: Point[] = [];
	let player: Point = {x: 1, y: 1};

	for (let y = 0; y < template.length; y += 1) {
		const row = template[y]!;
		for (let x = 0; x < row.length; x += 1) {
			const char = row[x]!;
			if (char === '#') {
				walls.add(pointKey({x, y}));
			} else if (char === 'C') {
				crates.push({x, y});
			} else if (char === 'T') {
				targets.push({x, y});
			} else if (char === 'P') {
				player = {x, y};
			}
		}
	}

	return {crates, player, targets, walls};
};

const loadRoom = (index: number): Room =>
	parseRoom(ROOM_TEMPLATES[index % ROOM_TEMPLATES.length]!);

const initialState = (): CrateState => {
	const room = loadRoom(0);
	return {
		banner: null,
		bestCombo: 0,
		combo: 0,
		crates: room.crates,
		elapsedMs: 0,
		flash: null,
		flashTicksLeft: 0,
		message: 'Push commit crates onto review pads.',
		nextPopupId: 1,
		pendingDirection: null,
		placed: 0,
		player: room.player,
		popups: [],
		prevMessage: '',
		rooms: 0,
		score: 0,
		targets: room.targets,
		tick: 0,
		walls: room.walls,
	};
};

const finishMessage = (score: number): string => {
	if (score < 15) {
		return 'Crates everywhere. Review still blocked.';
	}

	if (score < 55) {
		return 'Most commits landed on the right pads.';
	}

	return 'Warehouse green. Every commit reviewed.';
};

const crateAt = (crates: Point[], point: Point): number =>
	crates.findIndex(crate => crate.x === point.x && crate.y === point.y);

const isWall = (walls: Set<string>, point: Point): boolean =>
	walls.has(pointKey(point)) ||
	point.x < 0 ||
	point.y < 0 ||
	point.x >= BOARD_WIDTH ||
	point.y >= BOARD_HEIGHT;

const allPlaced = (crates: Point[], targets: Point[]): boolean =>
	crates.every(crate =>
		targets.some(target => target.x === crate.x && target.y === crate.y),
	);

const buildBoard = (state: CrateState): BoardCell[][] => {
	const board = createBoard();
	const targetKeys = new Set(state.targets.map(pointKey));

	for (const key of state.walls) {
		const [x, y] = key.split(',').map(Number) as [number, number];
		paintCell(board, {x, y}, glyphs.wall, roleColor('structure'));
	}

	for (const target of state.targets) {
		paintCell(board, target, glyphs.pad, roleColor('loot'));
	}

	for (const crate of state.crates) {
		const onPad = targetKeys.has(pointKey(crate));
		paintCell(
			board,
			crate,
			glyphs.crate,
			onPad ? roleColor('player') : colors.brand,
		);
	}

	paintCell(board, state.player, '@', roleColor('player'));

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

export const CrateCommitGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<CrateState>(() => initialState());

	const onDirection = useCallback((direction: Direction) => {
		setState(current => ({...current, pendingDirection: direction}));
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
				let crates = current.crates.map(crate => ({...crate}));
				let message = current.message;
				let nextPopupId = current.nextPopupId;
				let placed = current.placed;
				let player = {...current.player};
				let rooms = current.rooms;
				let score = current.score;
				let targets = current.targets;
				let walls = current.walls;
				let newFlash: FlashKind = null;
				const newPopups: Popup[] = [];
				let pendingDirection = current.pendingDirection;

				if (pendingDirection) {
					const move = pendingDirection;
					const next = movePoint(player, move);
					pendingDirection = null;

					if (!isWall(walls, next)) {
						const crateIndex = crateAt(crates, next);

						if (crateIndex === -1) {
							player = next;
						} else {
							const pushTo = movePoint(next, move);
							const blocked =
								isWall(walls, pushTo) || crateAt(crates, pushTo) !== -1;

							if (!blocked) {
								crates[crateIndex] = pushTo;
								player = next;

								const onPad = targets.some(
									target =>
										target.x === pushTo.x && target.y === pushTo.y,
								);

								if (onPad) {
									const nextCombo = combo + 1;
									const points = 6 + comboBonus(nextCombo);
									score += points;
									combo = nextCombo;
									bestCombo = Math.max(bestCombo, combo);
									placed += 1;
									message = `+${points} commit parked on review pad.`;
									banner =
										comboBannerFor(current.combo, combo) ?? banner;
									newFlash = 'good';
									newPopups.push(
										createPopup(
											nextPopupId,
											points,
											pushTo.x,
											'good',
											pushTo.y,
										),
									);
									nextPopupId += 1;
								} else {
									message = 'Crate sliding… find a ✓ pad.';
								}
							} else {
								const delta = -1;
								score += delta;
								message = `${delta} crate jammed against a wall.`;
								newFlash = 'bad';
								newPopups.push(
									createPopup(nextPopupId, delta, next.x, 'bad', next.y),
								);
								nextPopupId += 1;
							}
						}
					}
				}

				if (allPlaced(crates, targets)) {
					const bonus = 18;
					score += bonus;
					rooms += 1;
					const room = loadRoom(rooms);
					crates = room.crates;
					player = room.player;
					targets = room.targets;
					walls = room.walls;
					message = `+${bonus} room cleared! Next review warehouse.`;
					banner = {
						color: colors.accent,
						text: `ROOM ${rooms}`,
						ticksLeft: 6,
					};
					newFlash = 'good';
					newPopups.push(
						createPopup(nextPopupId, bonus, player.x, 'good', player.y),
					);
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
					combo,
					crates,
					elapsedMs,
					flash,
					flashTicksLeft,
					message: log.message,
					nextPopupId,
					pendingDirection,
					placed,
					player,
					popups,
					prevMessage: log.prevMessage,
					rooms,
					score,
					targets,
					tick,
					walls,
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
				{label: 'Placed', value: state.placed},
				{label: 'Rooms', value: state.rooms},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.placed,
			state.rooms,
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
			flavor="push [] onto ✓ · clear the review room"
			flash={state.flash}
			message={state.message}
			objective={definition.objective}
			prevMessage={state.prevMessage}
			score={state.score}
			shake={shouldShake(state.flash, state.flashTicksLeft)}
			status={[
				{label: 'Placed', value: state.placed},
				{label: 'Rooms', value: state.rooms},
				{label: 'Crates', value: state.crates.length},
			]}
			title={definition.name}
		/>
	);
};
