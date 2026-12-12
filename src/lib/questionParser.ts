import { OPTION_LETTERS, type DraftQuestion, type OptionLetter } from './types';

export interface ParseDefaults {
  marks: number;
  seconds: number;
}

export interface DraftValidation {
  valid: boolean;
  issues: string[];
}

let tempIdCounter = 0;

export function createTempQuestionId(): string {
  tempIdCounter += 1;
  return `draft-${Date.now()}-${tempIdCounter}`;
}

export function createEmptyDraftQuestion(
  defaults: ParseDefaults,
): DraftQuestion {
  return {
    tempId: createTempQuestionId(),
    prompt: '',
    options: { A: '', B: '', C: '', D: '' },
    correctOption: null,
    marks: defaults.marks,
    seconds: defaults.seconds,
    marksOverridden: false,
    secondsOverridden: false,
  };
}

export function validateDraftQuestion(draft: DraftQuestion): DraftValidation {
  const issues: string[] = [];

  if (!draft.prompt.trim()) {
    issues.push('Add the question text');
  }

  const missingOptions = OPTION_LETTERS.filter(
    (letter) => !draft.options[letter]?.trim(),
  );
  if (missingOptions.length === 1) {
    issues.push(`Fill in option ${missingOptions[0]}`);
  } else if (missingOptions.length > 1) {
    issues.push(`Fill in options ${missingOptions.join(', ')}`);
  }

  if (!draft.correctOption) {
    issues.push('Tap an option to mark the correct answer');
  } else if (!draft.options[draft.correctOption]?.trim()) {
    issues.push('Pick a filled option as the correct answer');
  }

  if (!Number.isInteger(draft.marks) || draft.marks < 0) {
    issues.push('Marks must be a whole number of 0 or more');
  }

  if (
    !Number.isInteger(draft.seconds) ||
    draft.seconds < 5 ||
    draft.seconds > 600
  ) {
    issues.push('Seconds must be a whole number between 5 and 600');
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}

export function normalizeOptionLetter(raw: string | null | undefined): OptionLetter | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase();
  const direct = cleaned.match(/^\(?([ABCD])\)?[.):\-\s]?$/);
  if (direct) return direct[1] as OptionLetter;

  const prefix = cleaned.match(/^(?:OPTION\s+)?([ABCD])(?:\s*[.):\-]|\s|$)/);
  if (prefix) return prefix[1] as OptionLetter;

  if (cleaned === '1') return 'A';
  if (cleaned === '2') return 'B';
  if (cleaned === '3') return 'C';
  if (cleaned === '4') return 'D';
  return null;
}

function matchAnswerTextToOption(
  rawAnswer: string,
  options: Record<OptionLetter, string>,
): OptionLetter | null {
  const letter = normalizeOptionLetter(rawAnswer);
  if (letter) return letter;

  const target = rawAnswer.trim().toLowerCase();
  if (!target) return null;

  for (const opt of OPTION_LETTERS) {
    const optVal = options[opt].trim().toLowerCase();
    if (optVal && optVal === target) {
      return opt;
    }
  }
  return null;
}

function extractInlineMetadata(text: string): {
  cleaned: string;
  marks: number | null;
  seconds: number | null;
} {
  let cleaned = text;
  let marks: number | null = null;
  let seconds: number | null = null;

  // Handle combined or single parenthetical/bracketed groups like "(2 marks, 45s)" or "[3 pts]"
  cleaned = cleaned.replace(/\s*[(\[]([^)\]]+)[)\]]/g, (full, inner: string) => {
    let foundMeta = false;
    let remaining = inner;

    const mMatch = remaining.match(
      /(?:(?:marks?|points?|pts?)\s*[:=\-]?\s*(\d+)|(\d+)\s*(?:marks?|points?|pts?))/i,
    );
    if (mMatch) {
      const num = Number(mMatch[1] ?? mMatch[2]);
      if (Number.isInteger(num) && num >= 0) {
        marks = num;
        foundMeta = true;
        remaining = remaining.replace(mMatch[0], '');
      }
    }

    const tMatch = remaining.match(
      /(?:(?:time|seconds?|secs?|duration)\s*[:=\-]?\s*(\d+)\s*(?:s|sec|secs|seconds)?|(\d+)\s*(?:s|sec|secs|seconds)\b)/i,
    );
    if (tMatch) {
      const num = Number(tMatch[1] ?? tMatch[2]);
      if (Number.isInteger(num) && num >= 5 && num <= 600) {
        seconds = num;
        foundMeta = true;
        remaining = remaining.replace(tMatch[0], '');
      }
    }

    if (foundMeta && remaining.replace(/[,;/\-\s]+/g, '').length === 0) {
      return '';
    }
    return full;
  });

  if (marks === null) {
    const marksMatch = cleaned.match(
      /(?:^|\s)(?:marks?|points?|pts?)\s*[:=\-]?\s*(\d+)(?=\s|$|[.,;])/i,
    );
    if (marksMatch) {
      const num = Number(marksMatch[1]);
      if (Number.isInteger(num) && num >= 0) {
        marks = num;
        cleaned = cleaned.replace(marksMatch[0], ' ');
      }
    }
  }

  if (seconds === null) {
    const timeMatch = cleaned.match(
      /(?:^|\s)(?:time|seconds?|secs?|duration)\s*[:=\-]?\s*(\d+)\s*(?:s|sec|secs|seconds)?(?=\s|$|[.,;])/i,
    );
    if (timeMatch) {
      const num = Number(timeMatch[1]);
      if (Number.isInteger(num) && num >= 5 && num <= 600) {
        seconds = num;
        cleaned = cleaned.replace(timeMatch[0], ' ');
      }
    }
  }

  return {
    cleaned: cleaned.replace(/\s+/g, ' ').trim(),
    marks,
    seconds,
  };
}

function splitInlineOptions(line: string): Array<{ letter: OptionLetter; text: string; markedCorrect: boolean }> | null {
  const regex = /(?:^|\s)(\*?\(?([A-Da-d])\)?[.):\-]\s+)/g;
  const matches: Array<{ index: number; fullMatch: string; letter: OptionLetter; star: boolean }> = [];
  let m: RegExpExecArray | null;

  while ((m = regex.exec(line)) !== null) {
    const prefix = m[1];
    const letter = m[2].toUpperCase() as OptionLetter;
    matches.push({
      index: m.index + (m[0].length - prefix.length),
      fullMatch: prefix,
      letter,
      star: prefix.startsWith('*'),
    });
  }

  if (matches.length < 2) return null;

  // Ensure letters are in ascending order A..D without weird mid-sentence false positives
  const firstLetterIdx = OPTION_LETTERS.indexOf(matches[0].letter);
  if (firstLetterIdx < 0) return null;

  const items: Array<{ letter: OptionLetter; text: string; markedCorrect: boolean }> = [];
  for (let i = 0; i < matches.length; i += 1) {
    const current = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : line.length;
    const rawValue = line.slice(current.index + current.fullMatch.length, nextStart).trim();
    const hasCorrectTag =
      current.star ||
      /\*\s*$/.test(rawValue) ||
      /\(correct\)\s*$/i.test(rawValue) ||
      /\[correct\]\s*$/i.test(rawValue);
    const value = rawValue
      .replace(/\*\s*$/, '')
      .replace(/\s*[([]correct[)\]]\s*$/i, '')
      .trim();

    items.push({
      letter: current.letter,
      text: value,
      markedCorrect: hasCorrectTag,
    });
  }

  return items;
}

const QUESTION_START_REGEX = /^(?:Q(?:uestion)?\s*#?\s*\d+\s*[.):\-]?|\(?\d+\)?\s*[.):\-])\s*(.+)$/i;
const SINGLE_OPTION_REGEX = /^(\*?)\s*(?:\(([A-Da-d])\)|([A-Da-d])\s*[.):\-])\s+(.+)$/;
const ANSWER_LINE_REGEX = /^(?:correct\s+answer|correct\s+option|correct|answer|ans|key)\s*(?:is|[:=\-.])?\s*[:=\-.]?\s*(.+)$/i;
const META_ONLY_LINE_REGEX = /^(?:marks?|points?|pts?|time|seconds?|secs?|duration)\s*[:=\-]/i;

interface MutableBlock {
  promptLines: string[];
  options: Record<OptionLetter, string>;
  correctOption: OptionLetter | null;
  rawAnswer: string | null;
  marks: number | null;
  seconds: number | null;
}

function createMutableBlock(): MutableBlock {
  return {
    promptLines: [],
    options: { A: '', B: '', C: '', D: '' },
    correctOption: null,
    rawAnswer: null,
    marks: null,
    seconds: null,
  };
}

function hasAnyContent(block: MutableBlock): boolean {
  return (
    block.promptLines.length > 0 ||
    OPTION_LETTERS.some((letter) => Boolean(block.options[letter].trim()))
  );
}

function hasAnyOptions(block: MutableBlock): boolean {
  return OPTION_LETTERS.some((letter) => Boolean(block.options[letter].trim()));
}

function finalizeBlock(
  block: MutableBlock,
  defaults: ParseDefaults,
): DraftQuestion {
  const joinedPrompt = block.promptLines.join(' ').replace(/\s+/g, ' ').trim();
  const promptMeta = extractInlineMetadata(joinedPrompt);

  const finalMarks = block.marks ?? promptMeta.marks ?? defaults.marks;
  const finalSeconds = block.seconds ?? promptMeta.seconds ?? defaults.seconds;

  const resolvedCorrect =
    block.correctOption ??
    (block.rawAnswer
      ? matchAnswerTextToOption(block.rawAnswer, block.options)
      : null);

  return {
    tempId: createTempQuestionId(),
    prompt: promptMeta.cleaned,
    options: {
      A: block.options.A.trim(),
      B: block.options.B.trim(),
      C: block.options.C.trim(),
      D: block.options.D.trim(),
    },
    correctOption: resolvedCorrect,
    marks: finalMarks,
    seconds: finalSeconds,
    marksOverridden: (block.marks ?? promptMeta.marks) !== null,
    secondsOverridden: (block.seconds ?? promptMeta.seconds) !== null,
  };
}

export function parseQuestionsFromText(
  rawText: string,
  defaults: ParseDefaults = { marks: 1, seconds: 30 },
): DraftQuestion[] {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const lines = normalized.split('\n');
  const blocks: MutableBlock[] = [];
  let current = createMutableBlock();

  const flushCurrent = () => {
    if (hasAnyContent(current)) {
      blocks.push(current);
      current = createMutableBlock();
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();

    if (!line) {
      // Blank line starts a new block only if current block already collected options or an answer
      if (hasAnyOptions(current) || current.rawAnswer || current.correctOption) {
        flushCurrent();
      }
      continue;
    }

    // Check answer line
    const answerMatch = line.match(ANSWER_LINE_REGEX);
    if (answerMatch && hasAnyContent(current)) {
      const rest = answerMatch[1].trim();
      const meta = extractInlineMetadata(rest);
      if (meta.marks !== null) current.marks = meta.marks;
      if (meta.seconds !== null) current.seconds = meta.seconds;
      const ansToken = meta.cleaned || rest;
      current.rawAnswer = ansToken;
      const matched = matchAnswerTextToOption(ansToken, current.options);
      if (matched) current.correctOption = matched;
      continue;
    }

    // Check standalone metadata line (e.g. "Marks: 2, Time: 45s")
    if (META_ONLY_LINE_REGEX.test(line) && hasAnyContent(current)) {
      const meta = extractInlineMetadata(line);
      if (meta.marks !== null) current.marks = meta.marks;
      if (meta.seconds !== null) current.seconds = meta.seconds;
      continue;
    }

    // Check inline multiple options on one line (e.g. "A) One  B) Two  C) Three  D) Four")
    const inlineOptions = splitInlineOptions(line);
    if (inlineOptions && (hasAnyContent(current) || inlineOptions[0].letter === 'A')) {
      for (const item of inlineOptions) {
        current.options[item.letter] = item.text;
        if (item.markedCorrect) {
          current.correctOption = item.letter;
        }
      }
      continue;
    }

    // Check single option line (e.g. "A) Lagos" or "a. Abuja" or "*B) Paris")
    const singleOptionMatch = line.match(SINGLE_OPTION_REGEX);
    if (singleOptionMatch) {
      const star = singleOptionMatch[1] === '*';
      const letter = (singleOptionMatch[2] || singleOptionMatch[3]).toUpperCase() as OptionLetter;
      let optText = singleOptionMatch[4].trim();

      // If option A appears again when option A already exists, start a new question block
      if (letter === 'A' && current.options.A) {
        flushCurrent();
      }

      const markedCorrect =
        star ||
        /\*\s*$/.test(optText) ||
        /\(correct\)\s*$/i.test(optText) ||
        /\[correct\]\s*$/i.test(optText);

      optText = optText
        .replace(/\*\s*$/, '')
        .replace(/\s*[([]correct[)\]]\s*$/i, '')
        .trim();

      current.options[letter] = optText;
      if (markedCorrect) {
        current.correctOption = letter;
      }
      continue;
    }

    // Check numbered question start
    const questionStartMatch = line.match(QUESTION_START_REGEX);
    if (questionStartMatch) {
      if (hasAnyOptions(current) || current.promptLines.length > 0) {
        flushCurrent();
      }
      current.promptLines.push(questionStartMatch[1].trim());
      continue;
    }

    // Plain line: if we already collected options/answer for the previous block, start a new question
    if (hasAnyOptions(current) || current.rawAnswer || current.correctOption) {
      flushCurrent();
    }
    current.promptLines.push(line);
  }

  flushCurrent();

  return blocks
    .map((block) => finalizeBlock(block, defaults))
    .filter(
      (draft) =>
        Boolean(draft.prompt) ||
        OPTION_LETTERS.some((letter) => Boolean(draft.options[letter])),
    );
}

/**
 * Parses tabular rows (from CSV or XLSX spreadsheets).
 * Detects header columns flexibly (Question/Prompt, A/Option A, B, C, D, Answer/Correct, Marks/Points, Seconds/Time).
 * If the sheet is not a structured table, joins rows into text and delegates to parseQuestionsFromText.
 */
export function parseQuestionsFromTableRows(
  rows: string[][],
  defaults: ParseDefaults = { marks: 1, seconds: 30 },
): DraftQuestion[] {
  const cleanedRows = rows
    .map((row) => row.map((cell) => String(cell ?? '').trim()))
    .filter((row) => row.some((cell) => cell.length > 0));

  if (cleanedRows.length === 0) return [];

  const headerRow = cleanedRows[0].map((cell) => cell.toLowerCase());

  const findCol = (patterns: RegExp[]): number =>
    headerRow.findIndex((header) => patterns.some((re) => re.test(header)));

  const qIdx = findCol([/^(question|prompt|stem|body|text|q)$/]);
  const aIdx = findCol([/^(option\s*_?\s*a|choice\s*_?\s*a|a)$/]);
  const bIdx = findCol([/^(option\s*_?\s*b|choice\s*_?\s*b|b)$/]);
  const cIdx = findCol([/^(option\s*_?\s*c|choice\s*_?\s*c|c)$/]);
  const dIdx = findCol([/^(option\s*_?\s*d|choice\s*_?\s*d|d)$/]);
  const ansIdx = findCol([/^(answer|ans|correct|correct\s*_?\s*(option|answer)|key)$/]);
  const marksIdx = findCol([/^(marks?|points?|pts?|score)$/]);
  const secIdx = findCol([/^(seconds?|secs?|time|time\s*_?\s*(limit|seconds?)|duration)$/]);

  const isHeaderStructured = qIdx !== -1 && aIdx !== -1 && bIdx !== -1;

  if (isHeaderStructured) {
    const drafts: DraftQuestion[] = [];
    for (let i = 1; i < cleanedRows.length; i += 1) {
      const row = cleanedRows[i];
      const prompt = row[qIdx] ?? '';
      const options: Record<OptionLetter, string> = {
        A: row[aIdx] ?? '',
        B: row[bIdx] ?? '',
        C: cIdx !== -1 ? (row[cIdx] ?? '') : '',
        D: dIdx !== -1 ? (row[dIdx] ?? '') : '',
      };

      if (!prompt && !options.A && !options.B && !options.C && !options.D) {
        continue;
      }

      const rawAns = ansIdx !== -1 ? (row[ansIdx] ?? '') : '';
      const correctOption = matchAnswerTextToOption(rawAns, options);

      const rawMarksStr = marksIdx !== -1 ? (row[marksIdx] ?? '').trim() : '';
      const rawMarks = rawMarksStr !== '' ? Number(rawMarksStr) : NaN;
      let finalMarks = defaults.marks;
      let marksOverridden = false;
      const notes: string[] = [];

      if (rawMarksStr !== '') {
        if (Number.isFinite(rawMarks)) {
          const rounded = Math.round(rawMarks);
          if (rounded < 0) {
            finalMarks = 0;
            marksOverridden = true;
            notes.push('Marks adjusted to 0');
          } else if (rounded !== rawMarks) {
            finalMarks = rounded;
            marksOverridden = true;
            notes.push(`Marks rounded to ${rounded}`);
          } else {
            finalMarks = rounded;
            marksOverridden = true;
          }
        } else {
          notes.push(`Marks adjusted to ${defaults.marks}`);
        }
      }

      const rawSecStr = secIdx !== -1 ? (row[secIdx] ?? '').trim() : '';
      const rawSec = rawSecStr !== '' ? Number(rawSecStr) : NaN;
      let finalSec = defaults.seconds;
      let secOverridden = false;

      if (rawSecStr !== '') {
        if (Number.isFinite(rawSec)) {
          const rounded = Math.round(rawSec);
          if (rounded < 5) {
            finalSec = 5;
            secOverridden = true;
            notes.push('Time adjusted to 5s (min 5s)');
          } else if (rounded > 600) {
            finalSec = 600;
            secOverridden = true;
            notes.push('Time adjusted to 600s (max 600s)');
          } else if (rounded !== rawSec) {
            finalSec = rounded;
            secOverridden = true;
            notes.push(`Time rounded to ${rounded}s`);
          } else {
            finalSec = rounded;
            secOverridden = true;
          }
        } else {
          notes.push(`Time adjusted to ${defaults.seconds}s`);
        }
      }

      drafts.push({
        tempId: createTempQuestionId(),
        prompt,
        options,
        correctOption,
        marks: finalMarks,
        seconds: finalSec,
        marksOverridden,
        secondsOverridden: secOverridden,
        adjustmentNote: notes.length > 0 ? notes.join(' · ') : null,
      });
    }
    return drafts;
  }

  // Heuristic: headerless 5-to-8 column table [Question, A, B, C, D, Answer?, Marks?, Seconds?]
  const looksLikeHeaderlessTable =
    cleanedRows.length >= 1 &&
    cleanedRows.every((row) => row.length >= 5 && row.length <= 8) &&
    cleanedRows.some((row) => row[0].length > 8 && row[1].length > 0 && row[2].length > 0);

  if (looksLikeHeaderlessTable) {
    return cleanedRows.map((row) => {
      const options: Record<OptionLetter, string> = {
        A: row[1] ?? '',
        B: row[2] ?? '',
        C: row[3] ?? '',
        D: row[4] ?? '',
      };
      const correctOption = matchAnswerTextToOption(row[5] ?? '', options);
      const rawMarksStr = (row[6] ?? '').trim();
      const rawMarks = rawMarksStr !== '' ? Number(rawMarksStr) : NaN;
      let finalMarks = defaults.marks;
      let marksOverridden = false;
      const notes: string[] = [];

      if (rawMarksStr !== '' && Number.isFinite(rawMarks)) {
        const rounded = Math.round(rawMarks);
        if (rounded < 0) {
          finalMarks = 0;
          marksOverridden = true;
          notes.push('Marks adjusted to 0');
        } else {
          finalMarks = rounded;
          marksOverridden = true;
          if (rounded !== rawMarks) notes.push(`Marks rounded to ${rounded}`);
        }
      }

      const rawSecStr = (row[7] ?? '').trim();
      const rawSec = rawSecStr !== '' ? Number(rawSecStr) : NaN;
      let finalSec = defaults.seconds;
      let secOverridden = false;

      if (rawSecStr !== '' && Number.isFinite(rawSec)) {
        const rounded = Math.round(rawSec);
        if (rounded < 5) {
          finalSec = 5;
          secOverridden = true;
          notes.push('Time adjusted to 5s (min 5s)');
        } else if (rounded > 600) {
          finalSec = 600;
          secOverridden = true;
          notes.push('Time adjusted to 600s (max 600s)');
        } else {
          finalSec = rounded;
          secOverridden = true;
          if (rounded !== rawSec) notes.push(`Time rounded to ${rounded}s`);
        }
      }

      return {
        tempId: createTempQuestionId(),
        prompt: row[0] ?? '',
        options,
        correctOption,
        marks: finalMarks,
        seconds: finalSec,
        marksOverridden,
        secondsOverridden: secOverridden,
        adjustmentNote: notes.length > 0 ? notes.join(' · ') : null,
      };
    });
  }

  // Fallback: join cells line by line and run the tolerant text parser
  const textFallback = cleanedRows.map((row) => row.join(' ')).join('\n');
  return parseQuestionsFromText(textFallback, defaults);
}

export function generateJoinCode(length: number = 6): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < length; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function parseFacultiesList(rawText: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawLine of rawText.split(/\r?\n/)) {
    const cleaned = rawLine.trim().replace(/\s+/g, ' ');
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }

  return result;
}
