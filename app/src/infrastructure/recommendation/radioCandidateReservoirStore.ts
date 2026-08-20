import {
  RADIO_CANDIDATE_RESERVOIR_SCHEMA_VERSION,
  type RadioCandidateReservoirStore,
  type RadioCandidateReservoirV1,
} from "../../application/ports/radioCandidateReservoir";
import type { Track } from "../../domain/track";

const RESERVOIR_KEY = "amadeus.radio-candidate-reservoir.v1";
const SENSITIVE_KEYS = new Set(["apikey","audiourl","authorization","backupurls","baseurl","cookie","password","refreshtoken","secret","sessdata","streamurl","token"]);

export class RadioCandidateReservoirCorruptError extends Error {
  constructor() { super("Radio candidate reservoir is corrupt"); this.name = "RadioCandidateReservoirCorruptError"; }
}

export function createLocalRadioCandidateReservoirStore(
  storage: Pick<Storage, "getItem" | "setItem"> = window.localStorage,
): RadioCandidateReservoirStore {
  return {
    async read() { const value = storage.getItem(RESERVOIR_KEY); return value === null ? null : deserializeRadioCandidateReservoirV1(value); },
    async write(reservoir) { storage.setItem(RESERVOIR_KEY, serializeRadioCandidateReservoirV1(reservoir)); },
  };
}

export function serializeRadioCandidateReservoirV1(value: RadioCandidateReservoirV1): string {
  assertNoSensitiveFields(value); validateRadioCandidateReservoirV1(value); return JSON.stringify(value);
}
export function deserializeRadioCandidateReservoirV1(serialized: string): RadioCandidateReservoirV1 {
  let value: unknown; try { value = JSON.parse(serialized); } catch { corrupt(); }
  assertNoSensitiveFields(value); validateRadioCandidateReservoirV1(value);
  const reservoir=value as RadioCandidateReservoirV1;
  return reservoir.recentSeasonIds===undefined?{...reservoir,recentSeasonIds:[]}:reservoir;
}
export function validateRadioCandidateReservoirV1(value: unknown): asserts value is RadioCandidateReservoirV1 {
  const compatible=value as Record<string,unknown>;
  const root = exactRecord(value,["schemaVersion","generationDateKey","createdAt","lastRefilledAt","candidates","recentSourceKeys","recentSongIdentities",...(compatible&&Object.prototype.hasOwnProperty.call(compatible,"recentSeasonIds")?["recentSeasonIds"]:[]),"dailyDateKey","dailySourceKeys"]);
  if (root.schemaVersion !== RADIO_CANDIDATE_RESERVOIR_SCHEMA_VERSION) corrupt();
  localDate(root.generationDateKey); instant(root.createdAt); instant(root.lastRefilledAt);
  if (!Array.isArray(root.candidates) || root.candidates.length > 90) corrupt();
  const tracks = root.candidates.map(parseTrack);
  if (new Set(tracks.map(({bvid,cid})=>`${bvid}\0${cid}`)).size !== tracks.length) corrupt();
  stringArray(root.recentSourceKeys,50); stringArray(root.recentSongIdentities,50); stringArray(root.dailySourceKeys,30);
  if(root.recentSeasonIds!==undefined&&(!Array.isArray(root.recentSeasonIds)||root.recentSeasonIds.length>20||root.recentSeasonIds.some((item)=>!Number.isSafeInteger(item)||(item as number)<=0)))corrupt();
  if (root.dailyDateKey !== null) localDate(root.dailyDateKey);
}

function parseTrack(value: unknown): Track {
  const candidate=value as Record<string,unknown>;
  const record=exactRecord(value,["id","bvid","cid",...(candidate && Object.prototype.hasOwnProperty.call(candidate,"ugcSeasonId")?["ugcSeasonId"]:[]),"bilibiliSnapshot","availability","unavailableReason","createdAt","updatedAt"]);
  const snapshot=exactRecord(record.bilibiliSnapshot,["aid","title","uploaderName","uploaderMid","durationText","coverUrl","description","publishedAt","pageNumber","pageTitle","pageDurationSeconds"]);
  const availability=string(record.availability); if (!(["unknown","available","unavailable"] as string[]).includes(availability)) corrupt();
  if (record.unavailableReason!==null && typeof record.unavailableReason!=="string") corrupt();
  return {id:string(record.id),bvid:string(record.bvid),cid:string(record.cid),ugcSeasonId:record.ugcSeasonId===undefined||record.ugcSeasonId===null?null:number(record.ugcSeasonId),bilibiliSnapshot:{aid:number(snapshot.aid),title:string(snapshot.title),uploaderName:string(snapshot.uploaderName),uploaderMid:number(snapshot.uploaderMid),durationText:string(snapshot.durationText),coverUrl:string(snapshot.coverUrl),description:string(snapshot.description),publishedAt:number(snapshot.publishedAt),pageNumber:number(snapshot.pageNumber),pageTitle:string(snapshot.pageTitle),pageDurationSeconds:number(snapshot.pageDurationSeconds)},availability:availability as Track["availability"],unavailableReason:record.unavailableReason as string|null,createdAt:instant(record.createdAt),updatedAt:instant(record.updatedAt)};
}
function exactRecord(value:unknown,keys:readonly string[]):Record<string,unknown>{if(typeof value!=="object"||value===null||Array.isArray(value))corrupt();const record=value as Record<string,unknown>;const actual=Object.keys(record).sort();const expected=[...keys].sort();if(actual.length!==expected.length||actual.some((key,index)=>key!==expected[index]))corrupt();return record;}
function string(value:unknown):string{if(typeof value!=="string"||value.length>4096)corrupt();return value;}
function number(value:unknown):number{if(!Number.isSafeInteger(value)||(value as number)<0)corrupt();return value as number;}
function instant(value:unknown):string{const text=string(value);const ms=Date.parse(text);if(!Number.isFinite(ms)||new Date(ms).toISOString()!==text)corrupt();return text;}
function localDate(value:unknown):string{const text=string(value);if(!/^\d{4}-\d{2}-\d{2}$/.test(text)||new Date(`${text}T00:00:00.000Z`).toISOString().slice(0,10)!==text)corrupt();return text;}
function stringArray(value:unknown,max:number):readonly string[]{if(!Array.isArray(value)||value.length>max||value.some((item)=>typeof item!=="string"))corrupt();return value as string[];}
function assertNoSensitiveFields(value:unknown):void{if(typeof value!=="object"||value===null)return;if(Array.isArray(value)){value.forEach(assertNoSensitiveFields);return;}for(const[key,nested]of Object.entries(value as Record<string,unknown>)){if(SENSITIVE_KEYS.has(key.toLowerCase()))corrupt();assertNoSensitiveFields(nested);}}
function corrupt():never{throw new RadioCandidateReservoirCorruptError();}
