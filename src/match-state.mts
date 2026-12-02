import type {BoardSize,Charges,EnabledPowers,GameState,Power,TurnMode} from './types.mjs';

/** Game configuration is read from the setup controls once, before a match starts. */
export interface MatchSettings {
  handicap:number;
  perTurn:number;
  turnMode:TurnMode;
  burstMax:number;
  bonus:number;
  visits:number;
  enabledPowers:EnabledPowers;
}

export const POWER_USES: Readonly<Charges> = {freeze:1,bomb:1,convert:2,drop:3};

export function createMatch(size:BoardSize, settings:MatchSettings, generation:number):GameState {
  const {handicap,perTurn,turnMode,bonus,visits}=settings;
  const allowance=turnMode==='burst'?1:perTurn;
  const enabledPowers={...settings.enabledPowers};
  const charges:Charges={
    freeze:enabledPowers.freeze?POWER_USES.freeze:0,
    bomb:enabledPowers.bomb?POWER_USES.bomb:0,
    convert:enabledPowers.convert?POWER_USES.convert:0,
    drop:enabledPowers.drop?POWER_USES.drop:0,
  };
  const burstMax=turnMode==='burst'?settings.burstMax:0;
  return {
    safetyThreats:[],
    board:new Uint8Array(size*size),seen:new Set(),mode:'setup',
    handicap,setupPlaced:0,perTurn,turnMode,remaining:allowance,turnAllowance:allowance,
    burstMax,burstsLeft:burstMax,burstsUsed:0,burstActive:false,opportunity:null,
    bonus,visits,aiTurns:0,consecutivePasses:0,
    captures:{1:0,2:0},deadStones:new Set(),scoringNext:null,
    scoringSuggested:new Set(),scoringEvaluation:'pending',
    enabledPowers,charges,
    frozen:0,selectedPower:null,hints:[],turnPlayed:false,
    situation:null,displaySituation:null,tactic:null,ownershipView:false,
    last:-1,preview:-1,busy:false,generation,
  };
}

/** Restore the normal allowance and clear the preceding turn's burst flag. */
export function beginBlackTurn(game:GameState):void {
  game.mode='player';
  game.turnAllowance=game.turnMode==='burst'?1:game.perTurn;
  game.remaining=game.turnAllowance;
  game.burstActive=false;
  game.turnPlayed=false;
}

/** Shared by results and the win record; unused but enabled powers are not cheats. */
export function powerUsage(game:Pick<GameState,'enabledPowers'|'charges'>):Charges {
  const used=({} as Charges);
  for(const type of Object.keys(POWER_USES) as Power[]){
    used[type]=game.enabledPowers[type]
      ? Math.max(0,POWER_USES[type]-game.charges[type]) : 0;
  }
  return used;
}
