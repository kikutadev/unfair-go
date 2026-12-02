import type {BoardSize,EnabledPowers,TurnMode} from './types.mjs';

export type MatchPresetId='easy'|'normal'|'hard';
export type MatchPresetSettings={
  size:BoardSize;visits:number;handicap:number;bonus:number;
  turnMode:TurnMode;perTurn:number;burstMax:number;enabledPowers:EnabledPowers;
};

const noPowers:EnabledPowers={freeze:false,bomb:false,convert:false,drop:false};
const allPowers:EnabledPowers={freeze:true,bomb:true,convert:true,drop:true};

/** The presets change both AI effort and the player's actual cheating options. */
export const MATCH_PRESETS:ReadonlyArray<{
  id:MatchPresetId;title:string;description:string;aiLabel:string;hintDefault:boolean;settings:MatchPresetSettings;
}>=[
  {id:'easy',title:'普通',description:'5連打×3回・反則技ぜんぶ',aiLabel:'AI 普通',hintDefault:true,
    settings:{size:9,visits:24,handicap:0,bonus:0,turnMode:'burst',perTurn:5,burstMax:3,enabledPowers:allPowers}},
  {id:'normal',title:'強い',description:'3連打×3回・追加技なし',aiLabel:'AI 強い',hintDefault:true,
    settings:{size:9,visits:48,handicap:0,bonus:0,turnMode:'burst',perTurn:3,burstMax:3,enabledPowers:noPowers}},
  {id:'hard',title:'最強',description:'3連打×1回・追加技なし',aiLabel:'AI 最強',hintDefault:false,
    settings:{size:9,visits:96,handicap:0,bonus:0,turnMode:'burst',perTurn:3,burstMax:1,enabledPowers:noPowers}},
];

export function matchPreset(settings:MatchPresetSettings):MatchPresetId|null {
  const found=MATCH_PRESETS.find(({settings:p})=>
    p.size===settings.size && p.visits===settings.visits && p.handicap===settings.handicap &&
    p.bonus===settings.bonus && p.turnMode===settings.turnMode &&
    p.perTurn===settings.perTurn && p.burstMax===settings.burstMax &&
    (Object.keys(noPowers) as Array<keyof EnabledPowers>).every(key=>
      p.enabledPowers[key]===settings.enabledPowers[key]));
  return found?.id??null;
}
