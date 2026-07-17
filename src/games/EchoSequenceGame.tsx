import {useEffect, useMemo, useState} from 'react';
import {useInput} from 'ink';
import {GameShell} from '../components/GameShell.js';
import type {BoardCell} from '../components/GameShell.js';
import type {GameComponentProps, GameResult, InkColor} from '../types.js';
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
import {paintRect, roleColor} from './sprites.js';

const TICK_MS = 280;

type PadId = 0 | 1 | 2 | 3;

type Phase = 'watch' | 'input' | 'gap';

type EchoState = {
	banner: Banner | null;
	bestCombo: number;
	combo: number;
	elapsedMs: number;
	flash: FlashKind;
	flashTicksLeft: number;
	inputIndex: number;
	litPad: PadId | null;
	message: string;
	nextPopupId: number;
	phase: Phase;
	phaseTicks: number;
	popups: Popup[];
	prevMessage: string;
	score: number;
	sequence: PadId[];
	streak: number;
	tick: number;
	watchIndex: number;
};

const PAD_META: Array<{
	id: PadId;
	label: string;
	color: InkColor;
	keys: string[];
	x: number;
	y: number;
}> = [
	{id: 0, label: 'W', color: colors.failed, keys: ['w', '1'], x: 7, y: 2},
	{id: 1, label: 'A', color: colors.brandAlt, keys: ['a', '2'], x: 3, y: 5},
	{id: 2, label: 'D', color: colors.saved, keys: ['d', '3'], x: 11, y: 5},
	{id: 3, label: 'S', color: colors.accent, keys: ['s', '4'], x: 7, y: 8},
];

const randomPad = (): PadId => Math.floor(Math.random() * 4) as PadId;

const initialState = (): EchoState => ({
	banner: null,
	bestCombo: 0,
	combo: 0,
	elapsedMs: 0,
	flash: null,
	flashTicksLeft: 0,
	inputIndex: 0,
	litPad: null,
	message: 'Watch the failing path. Replay it exactly.',
	nextPopupId: 1,
	phase: 'watch',
	phaseTicks: 0,
	popups: [],
	prevMessage: '',
	score: 0,
	sequence: [randomPad(), randomPad()],
	streak: 0,
	tick: 0,
	watchIndex: 0,
});

const finishMessage = (score: number): string => {
	if (score < 15) {
		return 'Could not reproduce. Bug remains mythical.';
	}

	if (score < 55) {
		return 'Path mostly reproduced. QA nods slowly.';
	}

	return 'Perfect echo. The flake is now a feature.';
};

const buildBoard = (state: EchoState): BoardCell[][] => {
	const board = createBoard();

	// Center hub
	paintCell(
		board,
		{x: 8, y: 5},
		state.phase === 'watch' ? '<>' : '[]',
		roleColor('structure'),
	);

	for (const pad of PAD_META) {
		const lit = state.litPad === pad.id;
		const color = lit ? colors.text : pad.color;
		const fill = lit ? '█' : '░';
		paintRect(board, {x: pad.x, y: pad.y}, 3, 2, fill, color);
		paintCell(
			board,
			{x: pad.x + 1, y: pad.y},
			pad.label,
			lit ? colors.accent : pad.color,
		);
	}

	// Progress dots for sequence length
	const len = Math.min(state.sequence.length, BOARD_WIDTH - 2);
	for (let i = 0; i < len; i += 1) {
		paintCell(
			board,
			{x: 1 + i, y: BOARD_HEIGHT - 1},
			i < state.inputIndex ? '✓' : '·',
			i < state.inputIndex ? roleColor('player') : colors.blue,
		);
	}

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

export const EchoSequenceGame = ({
	bestScore,
	definition,
	onExit,
	onFinish,
}: GameComponentProps) => {
	const [state, setState] = useState<EchoState>(() => initialState());

	useInput((input, key) => {
		const normalized = input.toLowerCase();

		if (normalized === 'q' || key.escape) {
			onExit();
			return;
		}

		if (state.phase !== 'input') {
			return;
		}

		const pad = PAD_META.find(
			item =>
				item.keys.includes(normalized) ||
				(item.id === 0 && key.upArrow) ||
				(item.id === 1 && key.leftArrow) ||
				(item.id === 2 && key.rightArrow) ||
				(item.id === 3 && key.downArrow),
		);

		if (!pad) {
			return;
		}

		setState(current => {
			if (current.phase !== 'input') {
				return current;
			}

			const expected = current.sequence[current.inputIndex];
			let banner = current.banner;
			let bestCombo = current.bestCombo;
			let combo = current.combo;
			let inputIndex = current.inputIndex;
			let message = current.message;
			let nextPopupId = current.nextPopupId;
			let phase: Phase = current.phase;
			let phaseTicks = current.phaseTicks;
			let score = current.score;
			let sequence = current.sequence;
			let streak = current.streak;
			let watchIndex = current.watchIndex;
			let newFlash: FlashKind = null;
			const newPopups: Popup[] = [];

			if (pad.id === expected) {
				inputIndex += 1;
				const points = 3 + comboBonus(combo + 1);
				score += points;
				combo += 1;
				bestCombo = Math.max(bestCombo, combo);
				message = `+${points} step ${inputIndex}/${sequence.length} ok.`;
				newFlash = 'good';
				newPopups.push(
					createPopup(nextPopupId, points, pad.x + 1, 'good', pad.y),
				);
				nextPopupId += 1;

				if (inputIndex >= sequence.length) {
					streak += 1;
					const bonus = 8 + streak * 2;
					score += bonus;
					sequence = [...sequence, randomPad()];
					inputIndex = 0;
					watchIndex = 0;
					phase = 'gap';
					phaseTicks = 2;
					message = `+${bonus} path reproduced. Length ${sequence.length}.`;
					banner = comboBannerFor(current.combo, combo) ?? {
						color: colors.accent,
						text: `LEN ${sequence.length}`,
						ticksLeft: 5,
					};
					newPopups.push(
						createPopup(nextPopupId, bonus, 8, 'good', 5),
					);
					nextPopupId += 1;
				}
			} else {
				const delta = -6;
				score += delta;
				combo = 0;
				streak = 0;
				inputIndex = 0;
				watchIndex = 0;
				phase = 'gap';
				phaseTicks = 2;
				// Shrink sequence a bit but keep at least 2
				if (sequence.length > 2) {
					sequence = sequence.slice(0, sequence.length - 1);
				}
				message = `${delta} wrong step. Path desynced.`;
				newFlash = 'bad';
				newPopups.push(
					createPopup(nextPopupId, delta, pad.x + 1, 'bad', pad.y),
				);
				nextPopupId += 1;
			}

			const popups = [...current.popups, ...newPopups];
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
				banner,
				bestCombo,
				combo,
				flash,
				flashTicksLeft,
				inputIndex,
				litPad: pad.id,
				message: log.message,
				nextPopupId,
				phase,
				phaseTicks,
				popups,
				prevMessage: log.prevMessage,
				score,
				sequence,
				streak,
				watchIndex,
			};
		});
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
				let litPad = current.litPad;
				let message = current.message;
				let phase = current.phase;
				let phaseTicks = current.phaseTicks - 1;
				let watchIndex = current.watchIndex;
				let inputIndex = current.inputIndex;

				if (phase === 'watch') {
					if (phaseTicks <= 0) {
						if (watchIndex < current.sequence.length) {
							litPad = current.sequence[watchIndex]!;
							watchIndex += 1;
							phaseTicks = 2;
							message = `Watch step ${watchIndex}/${current.sequence.length}…`;
						} else {
							litPad = null;
							phase = 'input';
							phaseTicks = 0;
							inputIndex = 0;
							message = 'Your turn. Replay the path.';
						}
					}
				} else if (phase === 'gap') {
					litPad = null;
					if (phaseTicks <= 0) {
						phase = 'watch';
						watchIndex = 0;
						phaseTicks = 1;
						message = 'New path loading…';
					}
				} else if (phase === 'input') {
					// dim lit pad after press
					if (phaseTicks <= 0) {
						litPad = null;
					}
				}

				const popups = advancePopups(current.popups);
				const {flash, flashTicksLeft} = advanceFlash(
					current.flash,
					current.flashTicksLeft,
					null,
				);

				return {
					...current,
					banner,
					elapsedMs,
					flash,
					flashTicksLeft,
					inputIndex,
					litPad,
					message,
					phase,
					phaseTicks: Math.max(0, phaseTicks),
					popups,
					tick,
					watchIndex,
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
				{label: 'Length', value: state.sequence.length},
				{label: 'Streak', value: state.streak},
				{label: 'Best combo', value: `x${state.bestCombo}`},
			],
		}),
		[
			definition.id,
			definition.name,
			state.bestCombo,
			state.score,
			state.sequence.length,
			state.streak,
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
			emptyStyle="scan"
			flavor="watch the path · echo it back · grow the chain"
			flash={state.flash}
			message={state.message}
			objective={definition.objective}
			prevMessage={state.prevMessage}
			score={state.score}
			shake={shouldShake(state.flash, state.flashTicksLeft)}
			status={[
				{label: 'Len', value: state.sequence.length},
				{label: 'Step', value: `${state.inputIndex}/${state.sequence.length}`},
				{label: 'Streak', value: state.streak},
			]}
			title={definition.name}
		/>
	);
};
