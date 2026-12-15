import {spellScores} from './spell-score.js';
import { windBuffer, windParameters } from './flight-audio.js';
import { scheduleAsset } from './asset-scheduler.js';
import { VFX_AUDIO_FILES, VFX_SOUND_PROFILES } from "./vfx-audio-cues.js";
const scores = ["fire-cast","fire-flight","fireball","shield","mage-armor","haste","missile","missile-hit","divine-smite","sneak-attack","dash","shadow-arrow"];
const scoreFiles = Object.fromEntries([...scores,...spellScores].map(id=>["score-"+id,"score/"+id+".wav"]));
export const AUDIO_FILES = Object.freeze({ sword: "sword.ogg", cast: "magic.ogg", heal: "heal.wav", fireball: "fireball.wav",
  "fire-cast":"fireball.wav","fire-hit":"fireball.wav","arcane-cast":"arcane.wav","arcane-hit":"arcane.wav",
  "frost-cast":"frost.wav","frost-hit":"frost-hit.wav","holy-cast":"holy.wav","holy-hit":"holy.wav",
  step1: "step-1.ogg", step2: "step-2.ogg", step3: "step-3.ogg", step4: "step-4.ogg", ...VFX_AUDIO_FILES, ...scoreFiles });
const BUFFER_CAPACITY = 48;
const soundFile = name => Object.hasOwn(AUDIO_FILES, name) && AUDIO_FILES[name].replace(/\.wav$/i, ".ogg");
const common = ["step1","sword","fire-hit","arcane-hit","cast","step2","step3","step4","heal",...scores.map(id=>"score-"+id), "score-healing-word","score-cure-wounds","score-fire-bolt","score-ray-of-frost"];
const category = (name,event) => name.startsWith('step') ? 'steps'
  : name === 'sword' || ['melee','ranged','sneak-attack','precision-strike','claw-strike'].includes(event?.effect)
    ? 'attacks' : 'spells';
const clamp = value => Math.max(0,Math.min(1,value));
export const soundProfiles={
  ...Object.fromEntries(Object.keys(scoreFiles).map(name=>[name,{gain:name==="score-fireball"?.54:/^score-(?:mass-|healing-word|bless|cure-wounds|moonbeam)/.test(name)?.31:.41,rate:1}])),
  "fire-cast":{gain:.28,rate:1.7,offset:.02,duration:.35},"fire-hit":{gain:.5,rate:1.4,offset:.15,duration:.65},
  "arcane-cast":{gain:.38,rate:1.12,duration:.65},"arcane-hit":{gain:.25,rate:1.55,offset:.2,duration:.2},
  "frost-cast":{gain:.55,rate:1.1,duration:.65},"frost-hit":{gain:.55,rate:1,duration:1.1},
  "holy-cast":{gain:.42,rate:.9,duration:.8},"holy-hit":{gain:.32,rate:1.25,offset:.3,duration:.5},
  heal:{gain:.55,rate:1,duration:1.15}, ...VFX_SOUND_PROFILES
};

// Local playback only, driven by the same deduplicated visual event. No socket
// audio broadcast: five clients must not amplify one spell into five sounds.
export class CombatAudio {
  constructor({ root = new URL("modules/fvtt-browser-3d/audio/", globalThis.document?.baseURI ?? "http://localhost/").href, volume = .6,
    createContext = () => new (globalThis.AudioContext ?? globalThis.webkitAudioContext)(),
    // Window.fetch requires its Window receiver; this.fetcher(url) must not
    // call the unbound native function with a CombatAudio receiver.
    fetcher = (...args) => globalThis.fetch(...args), onState = () => {} } = {}) {
    this.root = root; this.createContext = createContext; this.fetcher = fetcher;
    this.onState = onState; this.failedFiles = []; this.error = null;
    this.volume = Math.max(0,Math.min(1,volume)); this.buffers = new Map(); this.voices = new Set();
    this.mix = { steps: 1, attacks: 1, spells: 1 };
    this.buses = new Map();
    this.pending = new Set();
    this.downloads = new Map(); this.disposed = false; this.generation = 0; this.step = 0;
  }
  async unlock() {
    if(this.disposed)return false;
    if(this.loading)return this.loading;
    try {
      if(!this.context){this.context=this.createContext();this.master=this.context.createGain();
        this.master.gain.value=this.volume;this.master.connect(this.context.destination);
        this.context.onstatechange=()=>{ this.onState(); this.warm(); };}
      this.error=null;this.failedFiles=[];
      // Resume synchronously inside the user gesture, before any network await.
      this.loading = Promise.resolve(this.context.resume()).then(() =>
        !this.disposed && this.context.state === "running"
      ).catch(() => {
        if (!this.disposed) this.error = "浏览器尚未允许音频播放";
        return false;
      }).finally(() => { this.loading = null; if (!this.disposed) { this.onState(); this.warm(); } });
      this.onState();return await this.loading;
    } catch {this.error="音频初始化失败";this.onState();return false;}
  }
  get status() {
    if(this.disposed)return "closed";
    if(this.loading)return "loading";
    if(this.error || this.failedFiles.length)return "error";
    return this.context?.state === "running" ? "ready" : "locked";
  }
  setVolume(value) {
    this.volume=Math.max(0,Math.min(1,Number.isFinite(value)?value:0));
    if(this.master)this.master.gain.setTargetAtTime(this.volume,this.context.currentTime,.025);
    if(!this.volume)this.clear(); else this.warm();
    this.onState();
  }
  setGroup(group, value) {
    if (!Object.hasOwn(this.mix, group) || !Number.isFinite(value)) return;
    this.mix[group] = clamp(value);
    const bus = this.buses.get(group);
    if (bus) bus.gain.setTargetAtTime(this.mix[group], this.context.currentTime, .025);
    if (!this.mix[group]) this.withdraw(ticket => ticket.group === group);
    else this.warm();
  }
  // The view opts in only after the complete board is visible. A gesture
  // must have resumed Web Audio first. Decode at most one spare clip at a time.
  warm(allowed = this.warmAllowed) {
    this.warmAllowed = allowed;
    if (!allowed || this.disposed || !this.volume || this.preparing || this.context?.state !== 'running' || !allowed()) return;
    const generation = this.generation;
    this.preparing = true;
    const next = async () => {
      for (const name of common) {
        if (this.disposed || this.generation !== generation || !allowed() || this.context.state !== 'running') break;
        const file = soundFile(name);
        if (!this.mix[category(name)] || this.buffers.has(file) || this.downloads.has(file)) continue;
        await this.loadBuffer(file, true);
      }
    };
    this.warmTimer = setTimeout(() => {
      this.warmTimer = null;
      void next().finally(() => { if (this.generation === generation) this.preparing = false; });
    }, 250);
  }
  loadBuffer(file, background = false) {
    const downloading = this.downloads.get(file);
    if (downloading) {
      if (!background) downloading.audible = true;
      return downloading.promise;
    }
    const controller = new AbortController();
    const signal = controller.signal;
    const job = { controller, audible: !background };
    const promise = scheduleAsset(background ? 'background' : 'audio', signal, async () => {
      const response = await this.fetcher(new URL(file, this.root),
        { signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]) });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new Error(`HTTP ${response.status}`);
      }
      return response.arrayBuffer();
    }).then(bytes => {
      signal.throwIfAborted();
      return this.context.decodeAudioData(bytes);
    }).then(buffer => {
      signal.throwIfAborted();
      this.buffers.set(file, buffer);
      if (this.buffers.size > BUFFER_CAPACITY) this.buffers.delete(this.buffers.keys().next().value);
      const index = this.failedFiles.indexOf(file);
      if (index !== -1) { this.failedFiles.splice(index, 1); this.onState(); }
      return buffer;
    }).catch(() => {
      if (job.audible && !signal.aborted && !this.failedFiles.includes(file)) {
        this.failedFiles.push(file);
        this.onState();
      }
    }).finally(() => {
      if (this.downloads.get(file)?.controller === controller) this.downloads.delete(file);
    });
    job.promise = promise;
    this.downloads.set(file, job);
    return promise;
  }
  play(name,{pan=0,attenuation=1,event,preview=false}={}) {
    if(this.disposed||!this.volume||this.context?.state!=="running")return false;
    if(name==="step")name=`step${1+this.step++%4}`;
    const file = soundFile(name), group = category(name,event);
    if (!file || !this.mix[group]) return false;
    const impact = /hit|impact|explosion|burst|fireball/.test(name);
    const ticket = { file, group, id: event?.id, lifecycle: event?.lifecycle?.key, scene: event?.sceneKey,
      source: event?.sourceKey, targets: event?.targetKeys ?? [], spatial: event?.spatial,
      priority: preview ? 4 : group === 'steps' ? 0 : impact ? 3 : 2, at: performance.now() };
    const buffer = this.buffers.get(file);
    if (buffer) {
      this.buffers.delete(file);
      this.buffers.set(file, buffer);
      return this.playBuffer(name, buffer, pan, attenuation, ticket);
    }
    // Never replay a backlog of old footsteps or a launch after its impact.
    // Keep intentional simultaneous layers, including those sharing a file.
    if (this.pending.size >= 64) this.pending.delete(this.pending.values().next().value);
    this.pending.add(ticket);
    void this.loadBuffer(file).then(decoded => {
      if (!this.pending.delete(ticket) || !decoded || this.disposed || !this.volume
        || !this.mix[group] || this.context.state !== "running") return;
      const delay = performance.now() - ticket.at;
      if (!preview) {
        if (delay > (group === 'steps' ? 110 : impact ? 320 : 185)) return;
        if (delay > 50 && [...this.pending].some(next => next.at - ticket.at > 32
          && next.source === ticket.source && next.id === ticket.id && next.file === file)) return;
      }
      this.playBuffer(name, decoded, pan, attenuation, ticket);
    });
    return true;
  }
  bus(group) {
    let bus = this.buses.get(group);
    if (!bus) {
      bus = this.context.createGain();
      bus.gain.value = this.mix[group];
      bus.connect(this.master);
      this.buses.set(group,bus);
    }
    return bus;
  }
  wind(input) {
    const ctx = this.context;
    if (this.windVoice && this.windVoice.ticket.source !== input?.source) this.stop(this.windVoice);
    if (!input || !this.mix.steps || !this.volume || this.disposed || ctx?.state !== "running"
      || !ctx.createBuffer || !ctx.createBiquadFilter || !ctx.createStereoPanner) return;
    if (!this.windVoice) {
      if (this.voices.size >= 8 || input.intensity < .04) return;
      const source=ctx.createBufferSource(), gain=ctx.createGain(), panner=ctx.createStereoPanner(), filter=ctx.createBiquadFilter();
      source.buffer=this.airBed ??= windBuffer(ctx);
      source.loop=true;
      gain.gain.value=0;
      filter.type="lowpass";
      filter.Q.value=-2;
      source.connect(filter); filter.connect(gain); gain.connect(panner); panner.connect(this.bus("steps"));
      const ticket={group:"steps",source:input.source,scene:input.scene,priority:0,targets:[],spatial:!input.own};
      this.windVoice={ticket,source,gain,panner,filter,at:-1};
      this.voices.add(this.windVoice);
      source.start();
    }
    const v=this.windVoice, at=ctx.currentTime;
    if (at-v.at < .028) return;
    v.at=at;
    const sound=windParameters(input);
    v.gain.gain.setTargetAtTime(sound.gain,at,.056);
    v.filter.frequency.setTargetAtTime(sound.frequency,at,.072);
    v.source.playbackRate.setTargetAtTime(sound.rate,at,.095);
    v.panner.pan.setTargetAtTime(sound.pan,at,.061);
  }
  playBuffer(name, buffer, pan, attenuation, ticket) {
    if (this.voices.size >= 8) {
      let victim;
      for (const voice of this.voices) if (!victim || voice.ticket.priority < victim.ticket.priority) victim = voice;
      if (ticket.priority < victim.ticket.priority) return false;
      this.stop(victim);
    }
    const bus = this.bus(ticket.group);
    const source=this.context.createBufferSource(),gain=this.context.createGain(),panner=this.context.createStereoPanner();
    const profile=soundProfiles[name]??{};
    source.buffer=buffer;if(source.playbackRate)source.playbackRate.value=profile.rate??1;
    const level=(profile.gain??(name.startsWith("step")?.27:name==="fireball"?.8:.5))*Math.max(0,Math.min(1,attenuation));
    gain.gain.value=level;
    // Fade sliced spell excerpts too, so their artificial end cannot click.
    const duration=Math.min(profile.duration??buffer.duration,buffer.duration-(profile.offset??0))/(profile.rate??1);
    if(Number.isFinite(duration)&&duration>.04){
      const at=this.context.currentTime;
      gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(level,at+.008);
      gain.gain.setValueAtTime(level,at+duration-.02);gain.gain.linearRampToValueAtTime(0,at+duration);
    }
    panner.pan.value=Math.max(-.85,Math.min(.85,pan));
    source.connect(gain);gain.connect(panner);panner.connect(bus);
    const voice={source,gain,panner,ticket};this.voices.add(voice);
    source.onended=()=>{source.disconnect();gain.disconnect();panner.disconnect();this.voices.delete(voice);};
    if(profile.duration!==undefined)source.start(0,profile.offset??0,profile.duration);
    else source.start();
    return true;
  }
  withdraw(matches) {
    for (const ticket of this.pending) {
      if (!matches(ticket)) continue;
      this.pending.delete(ticket);
      if (![...this.pending].some(other => other.file === ticket.file)) {
        this.downloads.get(ticket.file)?.controller.abort();
        this.downloads.delete(ticket.file);
      }
    }
    for (const voice of this.voices) if (matches(voice.ticket)) this.stop(voice);
  }
  cancelEvent(key) {
    if (key) this.withdraw(ticket => ticket.id === key || ticket.lifecycle === key);
  }
  retain(snapshot) {
    if (!this.pending.size && !this.voices.size) return;
    const keys = new Set(snapshot.tokens.map(token => token.key));
    this.withdraw(t => (t.scene && t.scene !== snapshot.key) || (t.source && !keys.has(t.source))
      || (t.spatial && !snapshot.environment?.geometryAllowed) || t.targets.some(k => !keys.has(k)));
  }
  stop(voice) {
    if (voice===this.windVoice) this.windVoice=null;
    voice.source.onended=null;
    try { voice.source.stop(); } catch {}
    voice.source.disconnect(); voice.filter?.disconnect(); voice.gain.disconnect(); voice.panner.disconnect();
    this.voices.delete(voice);
  }
  clear() {
    this.generation++;
    clearTimeout(this.warmTimer);
    this.preparing = false;
    this.pending.clear();
    for (const job of this.downloads.values()) job.controller.abort();
    this.downloads.clear();
    for (const voice of [...this.voices]) this.stop(voice);
  }
  dispose() { this.disposed=true;this.clear();this.buffers.clear();
    this.airBed=null;
    this.warmAllowed = null;
    for (const bus of this.buses.values()) bus.disconnect();
    this.buses.clear();
    if(this.context){this.context.onstatechange=null;this.context.close()?.catch?.(()=>{});} }
}

