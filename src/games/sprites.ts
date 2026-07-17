import type {BoardCell} from '../components/GameShell.js';
import type {InkColor} from '../types.js';
import {colors} from '../utils/theme.js';
import {BOARD_HEIGHT, BOARD_WIDTH, isInsideBoard, paintCell, type Point} from './gameHelpers.js';

export type ColorRole =
	| 'player'
	| 'hazard'
	| 'loot'
	| 'structure'
	| 'accent'
	| 'text'
	| 'dim';

export const roleColor = (role: ColorRole): InkColor => {
	switch (role) {
		case 'player':
			return colors.saved;
		case 'hazard':
			return colors.failed;
		case 'loot':
			return colors.accent;
		case 'structure':
			return colors.brandAlt;
		case 'accent':
			return colors.brand;
		case 'dim':
			return colors.blue;
		case 'text':
		default:
			return colors.text;
	}
};

export const glyphs = {
	player: '<o>',
	playerHit: '>x<',
	shipUp: 'A',
	shipRight: '>',
	shipDown: 'V',
	shipLeft: '<',
	ball: '◉',
	paddle: '█',
	wall: '█',
	wallSoft: '░',
	ground: '═',
	net: '┊',
	rockBig: 'O',
	rockMid: '0',
	rockSmall: 'o',
	bullet: '·',
	crate: '[]',
	pad: '✓',
	flag: 'F',
	fog: '░',
	mine: '🐛',
	trail: '█',
	star: '·',
	coffee: '☕',
	bug: '🐛',
} as const;

export const paintSprite = (
	board: BoardCell[][],
	origin: Point,
	rows: string[],
	color?: InkColor,
): void => {
	for (let row = 0; row < rows.length; row += 1) {
		const line = rows[row]!;
		for (let col = 0; col < line.length; col += 1) {
			const char = line[col]!;
			if (char === ' ' || char === '.') {
				continue;
			}

			paintCell(board, {x: origin.x + col, y: origin.y + row}, char, color);
		}
	}
};

export const paintRect = (
	board: BoardCell[][],
	origin: Point,
	width: number,
	height: number,
	label: string,
	color?: InkColor,
): void => {
	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			paintCell(board, {x: origin.x + x, y: origin.y + y}, label, color);
		}
	}
};

export const paintHLine = (
	board: BoardCell[][],
	y: number,
	x0: number,
	x1: number,
	label: string,
	color?: InkColor,
): void => {
	const start = Math.min(x0, x1);
	const end = Math.max(x0, x1);
	for (let x = start; x <= end; x += 1) {
		paintCell(board, {x, y}, label, color);
	}
};

export const paintVLine = (
	board: BoardCell[][],
	x: number,
	y0: number,
	y1: number,
	label: string,
	color?: InkColor,
): void => {
	const start = Math.min(y0, y1);
	const end = Math.max(y0, y1);
	for (let y = start; y <= end; y += 1) {
		paintCell(board, {x, y}, label, color);
	}
};

export const fillStars = (
	board: BoardCell[][],
	seed = 7,
	density = 0.12,
	color: InkColor = colors.blue,
): void => {
	const height = board.length;
	const width = board[0]?.length ?? 0;

	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const hash = (x * 17 + y * 31 + seed) % 100;
			if (hash < density * 100) {
				const cell = board[y]![x]!;
				if (cell.label === ' ') {
					board[y]![x] = {color, label: '·'};
				}
			}
		}
	}
};

export const fillChecker = (
	board: BoardCell[][],
	label = '░',
	color: InkColor = colors.blue,
): void => {
	const height = board.length;
	const width = board[0]?.length ?? 0;

	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			if ((x + y) % 2 === 0 && board[y]![x]!.label === ' ') {
				board[y]![x] = {color, label};
			}
		}
	}
};

export const fillGround = (
	board: BoardCell[][],
	y = BOARD_HEIGHT - 1,
	label = glyphs.ground,
	color: InkColor = roleColor('structure'),
): void => {
	paintHLine(board, y, 0, BOARD_WIDTH - 1, label, color);
};

export const clamp = (value: number, min: number, max: number): number =>
	Math.max(min, Math.min(max, value));

export const wrapCoord = (value: number, size: number): number => {
	const mod = value % size;
	return mod < 0 ? mod + size : mod;
};

export const safePaint = (
	board: BoardCell[][],
	point: Point,
	label: string,
	color?: InkColor,
): void => {
	if (!isInsideBoard(point, board[0]?.length ?? 0, board.length)) {
		return;
	}

	paintCell(board, point, label, color);
};
