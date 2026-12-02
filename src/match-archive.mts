import type {BoardSize, GameState} from './types.mjs';
import {validReplay} from './replay.mjs';
import type {ReplayData,ReplayFrame} from './replay.mjs';

export type CompactFrame = [
  kind: ReplayFrame['kind'], label: string, changes: string,
  point?: number | null, color?: number | null, captured?: number[] | null,
  power?: string | null, combo?: number | null,
];

export interface ArchivedMatch {
  version: 1;
  id: string;
  endedAt: string;
  size: BoardSize;
  visits: number;
  handicap: number;
  perTurn: number;
  turnMode: GameState['turnMode'];
  burstsUsed: number;
  bonus: number;
  enabledPowers: GameState['enabledPowers'];
  aiTurns: number;
  durationSeconds: number;
  result: { won: boolean; provisional: boolean; black: number; white: number };
  frames: CompactFrame[];
}

/** Each modified intersection is encoded as two base-36 digits + the new stone (0/1/2).
 * Unlike ordinary SGF, this preserves arbitrary board edits caused by cheats. */
export function packReplay(frames: ReplayFrame[], size: BoardSize): CompactFrame[] {
  let previous = '0'.repeat(size * size);
  return frames.map(frame => {
    if (frame.board.length !== previous.length || !/^[012]+$/.test(frame.board)) {
      throw new Error('Invalid replay board');
    }
    let changes = '';
    for (let i = 0; i < frame.board.length; i++) {
      if (frame.board[i] !== previous[i]) {
        changes += i.toString(36).padStart(2, '0') + frame.board[i];
      }
    }
    previous = frame.board;
    return [frame.kind, frame.label, changes,
      frame.point ?? null, frame.color ?? null, frame.captured ?? null,
      frame.power ?? null, frame.combo ?? null];
  });
}

export function unpackReplay(frames: CompactFrame[], size: BoardSize): ReplayFrame[] {
  const board = Array<string>(size * size).fill('0');
  return frames.map(frame => {
    if (frame[2].length % 3 !== 0) throw new Error('Invalid board delta');
    for (let i = 0; i < frame[2].length; i += 3) {
      const point = parseInt(frame[2].slice(i, i + 2), 36);
      const stone = frame[2][i + 2];
      if (point < 0 || point >= board.length || !/^[012]$/.test(stone)) throw new Error('Invalid board delta');
      board[point] = stone;
    }
    return {
      board: board.join(''), kind: frame[0], label: frame[1],
      ...(frame[3] == null ? {} : {point: frame[3]}),
      ...(frame[4] == null ? {} : {color: frame[4] as 1 | 2}),
      ...(frame[5] == null ? {} : {captured: frame[5]}),
      ...(frame[6] == null ? {} : {power: frame[6] as 'bomb' | 'convert' | 'drop'}),
      ...(frame[7] == null ? {} : {combo: frame[7]}),
    };
  });
}

type LocalEntry = { id: string; match: ArchivedMatch };
const DB_NAME = 'unfair-go-matches';
const DB_VERSION = 1;

function openArchive(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('matches', {keyPath: 'id'});
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** A history lookup must not create an empty IndexedDB on a fresh browser. */
function openExistingArchive():Promise<IDBDatabase|null> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB_NAME);
    let absent=false;
    request.onupgradeneeded=()=>{
      absent=true;
      request.transaction?.abort();
    };
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>absent?resolve(null):reject(request.error);
  });
}

/** Read the existing archive; never change a stored record. */
export async function loadArchivedMatches():Promise<ArchivedMatch[]> {
  const db=await openExistingArchive();
  if(!db)return [];
  try {
    const matches=await new Promise<LocalEntry[]>((resolve,reject)=>{
      const request=db.transaction('matches','readonly').objectStore('matches').getAll();
      request.onsuccess=()=>resolve(request.result as LocalEntry[]);
      request.onerror=()=>reject(request.error);
    });
    return matches.map(entry=>entry.match).filter(match=>
      match?.version===1 && [9,13,19].includes(match.size)
      && Array.isArray(match.frames) && match.result && typeof match.endedAt==='string'
    ).sort((a,b)=>b.endedAt.localeCompare(a.endedAt));
  }finally{db.close();}
}

/** Restore the already-recorded frames for the existing replay viewer. */
export function toArchivedReplay(match:ArchivedMatch):ReplayData|null {
  try {
    const data:ReplayData={size:match.size,frames:unpackReplay(match.frames,match.size),result:match.result};
    return validReplay(data)?data:null;
  }catch{return null;}
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function saveEntry(db: IDBDatabase, entry: LocalEntry): Promise<void> {
  const transaction = db.transaction('matches', 'readwrite');
  transaction.objectStore('matches').put(entry);
  await transactionComplete(transaction);
}

export async function archiveFinishedMatch(
  game: GameState, size: BoardSize, durationSeconds: number,
): Promise<void> {
  if (!game.result || !game.replay?.length) return;
  const match: ArchivedMatch = {
    version: 1, id: crypto.randomUUID(), endedAt: new Date().toISOString(),
    size, visits: game.visits, handicap: game.handicap, perTurn: game.perTurn,
    turnMode: game.turnMode, burstsUsed: game.burstsUsed, bonus: game.bonus,
    enabledPowers: {...game.enabledPowers}, aiTurns: game.aiTurns,
    durationSeconds: Math.max(0, Math.round(durationSeconds)),
    result: {won: game.result.won, provisional: Boolean(game.result.provisional),
      black: game.result.black, white: game.result.white},
    frames: packReplay(game.replay, size),
  };
  const db = await openArchive();
  try {
    await saveEntry(db, {id: match.id, match});
  } finally {
    db.close();
  }
}
