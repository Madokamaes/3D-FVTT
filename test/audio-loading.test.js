import test from "node:test";
import assert from "node:assert/strict";
import {AUDIO_FILES, CombatAudio} from "../src/combat-audio.js";
import {createAssetScheduler} from "../src/asset-scheduler.js";
import {bindSoundControls} from "../src/sound-controls.js";

function fixture() {
  let started=0;
  const node=()=>({connect(){},disconnect(){},gain:{value:1,setTargetAtTime(){}},pan:{value:0}});
  const ctx={state:"suspended",currentTime:0,destination:{},resume:async()=>{ctx.state="running";},close:async()=>{},
    createGain:node,createStereoPanner:node,decodeAudioData:async()=>({}),
    createBufferSource:()=>({...node(),start(){started++;},stop(){}})};
  return {ctx,get started(){return started;},options:{root:"https://example.test/audio/",createContext:()=>ctx}};
}
const response=()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(0)});
const flush = () => new Promise(resolve => setImmediate(resolve));

test("全局调度器限制并发，按地图、人物、环境、音效排序并撤销排队请求", async () => {
  const schedule = createAssetScheduler(), order = [], releases = [];
  const running = Array.from({length: 3}, () => schedule("audio", undefined, () =>
    new Promise(resolve => releases.push(resolve))));
  const cancel = new AbortController();
  const rejected = assert.rejects(schedule("board", cancel.signal, () => assert.fail("已撤销")),
    {name: "AbortError"});
  const waiting = ["audio", "environment", "character", "board"].map(priority =>
    schedule(priority, undefined, () => order.push(priority)));
  cancel.abort();
  await flush();
  assert.equal(releases.length, 3);
  assert.deepEqual(order, []);
  releases[0]();
  await Promise.all(waiting);
  assert.deepEqual(order, ["board", "character", "environment", "audio"]);
  releases.slice(1).forEach(release => release());
  await Promise.all([...running, rejected]);
});

test("解锁只恢复 AudioContext，首次播放一个音效且同文件共用下载", async t => {
  const f = fixture(), requests = [];
  let decoded = 0;
  f.ctx.decodeAudioData = async () => { decoded++; return {}; };
  t.mock.method(globalThis, "fetch", function(url) {
    assert.equal(this, globalThis);
    requests.push(url.pathname);
    return Promise.resolve(response());
  });
  const audio = new CombatAudio(f.options);
  assert.ok(await audio.unlock());
  assert.equal(audio.status, "ready");
  assert.deepEqual(requests, []);
  assert.equal(audio.play("fireball"), true);
  assert.equal(audio.play("fire-hit"), true);
  await flush();
  assert.deepEqual(requests, ["/audio/fireball.ogg"]);
  assert.equal(decoded, 1);
  assert.equal(f.started, 2);
  audio.dispose();
});

test("关闭和静音取消正在下载的音效并丢弃迟到的解码", async () => {
  const f = fixture();
  let release, signal;
  const audio = new CombatAudio({...f.options, fetcher: async (url, options) => {
    signal = options.signal;
    return response();
  }});
  f.ctx.decodeAudioData = () => new Promise(resolve => { release = resolve; });
  await audio.unlock();
  audio.play("sword");
  await flush();
  audio.setVolume(0);
  assert.ok(signal.aborted);
  release({});
  await flush();
  assert.equal(f.started, 0);
  assert.equal(audio.buffers.size, 0);
  audio.dispose();
  assert.equal(audio.status, "closed");
  assert.equal(await audio.unlock(), false);
});

test("AudioContext 拒绝解锁时不下载，新的用户手势可再次尝试", async () => {
  const f = fixture();
  f.ctx.resume = async () => { throw new Error("NotAllowed"); };
  const audio = new CombatAudio({...f.options, fetcher: () => assert.fail("不应下载")});
  assert.deepEqual(await Promise.all([audio.unlock(), audio.unlock()]), [false, false]);
  assert.equal(audio.status, "error");
  assert.equal(audio.play("sword"), false);
  f.ctx.resume = async () => { f.ctx.state = "running"; };
  assert.ok(await audio.unlock());
  audio.dispose();
});

test("单个音效失败后按需重试，其他已解码音效可继续播放", async () => {
  const f = fixture(), requests = [];
  const audio = new CombatAudio({...f.options, fetcher: async url => {
    requests.push(url.pathname);
    return requests.length === 1 ? {ok:false,status:404} : response();
  }});
  await audio.unlock();
  audio.play("sword");
  await flush();
  assert.deepEqual(audio.failedFiles, ["sword.ogg"]);
  audio.play("heal");
  audio.play("sword");
  await flush();
  audio.play("heal");
  assert.deepEqual(requests, ["/audio/sword.ogg", "/audio/heal.ogg", "/audio/sword.ogg"]);
  assert.deepEqual(audio.failedFiles, []);
  assert.equal(f.started, 3);
  audio.dispose();
});

test("已解码缓存只保留最近使用的 48 个文件", async () => {
  const f = fixture();
  const audio = new CombatAudio({...f.options, fetcher: async () => response()});
  const cues = [...new Map(Object.entries(AUDIO_FILES).map(([cue, path]) => [path, cue])).entries()].slice(0, 49);
  await audio.unlock();
  for (const [, cue] of cues.slice(0, 48)) audio.play(cue);
  while (audio.downloads.size) await flush();
  const [first, second] = cues.map(([file]) => file.replace(/\.wav$/, ".ogg"));
  audio.play(cues[0][1]);
  audio.play(cues[48][1]);
  await flush();
  assert.equal(audio.buffers.size, 48);
  assert.equal(audio.buffers.has(first), true);
  assert.equal(audio.buffers.has(second), false);
  audio.dispose();
});

test("首次点击启用不误静音；试听只在明确点击后发声，静音与恢复正常",async()=>{
  const f=fixture(),audio=new CombatAudio({...f.options,fetcher:async()=>response()});
  const handlers=new Map(),sound={},volume={},preview={},saved=[];
  const root={addEventListener:(n,h)=>handlers.set(n,h),removeEventListener:n=>handlers.delete(n)};
  const dispose=bindSoundControls({audio,root,sound,volume,preview,onVolume:v=>saved.push(v)});
  assert.equal(sound.textContent,"启用音效");
  handlers.get("pointerdown")({target:sound});assert.equal(audio.status,"locked");
  await sound.onclick();assert.equal(audio.volume,.6);assert.equal(sound.textContent,"音效：开");assert.equal(f.started,0);
  await preview.onclick();await flush();assert.equal(f.started,1);
  await sound.onclick();assert.equal(audio.volume,0);assert.equal(sound.textContent,"音效：关");
  await sound.onclick();assert.equal(audio.volume,.6);assert.deepEqual(saved,[0,.6]);
  dispose();assert.equal(handlers.size,0);audio.dispose();
});
test("加载期间关闭或切场景，试听不会延迟响起",async()=>{
  const f=fixture();let release;
  const pending=new Promise(r=>release=r),audio=new CombatAudio({...f.options,fetcher:async()=>{await pending;return response();}});
  const sound={},volume={},preview={},root={addEventListener(){},removeEventListener(){}};
  const dispose=bindSoundControls({audio,root,sound,volume,preview});
  const attempt=preview.onclick();audio.clear();release();await attempt;assert.equal(f.started,0);
  dispose();audio.dispose();assert.equal(await audio.unlock(),false);
});

test("截取的法术音效按播放速度安排淡出，发射与命中使用独立片段",async()=>{
  const f=fixture(),sources=[],ramps=[];
  f.ctx.decodeAudioData=async()=>({duration:2});
  f.ctx.createGain=()=>({connect(){},disconnect(){},gain:{value:0,setTargetAtTime(){},
    setValueAtTime(value,time){ramps.push({value,time});},linearRampToValueAtTime(value,time){ramps.push({value,time});}}});
  f.ctx.createBufferSource=()=>{const s={playbackRate:{value:1},connect(){},disconnect(){},stop(){},start(...args){s.args=args;}};sources.push(s);return s;};
  const audio=new CombatAudio({...f.options,fetcher:async()=>response()});await audio.unlock();
  assert.ok(audio.play("frost-cast"));assert.ok(audio.play("frost-hit"));await flush();
  assert.notEqual(sources[0].buffer,sources[1].buffer);
  assert.deepEqual(sources[0].args,[0,0,.65]);assert.equal(sources[0].playbackRate.value,1.1);
  assert.ok(ramps.some(r=>r.value===0&&Math.abs(r.time-.65/1.1)<1e-10));
  assert.ok(ramps.some(r=>r.value===0&&r.time===1.1));audio.dispose();
});
