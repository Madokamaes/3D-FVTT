// DOM-only controls, shared by the demo and FVTT. No renderer or game state.
export function bindSoundControls({audio,root,sound,volume,preview,groups={},onVolume=()=>{},canPlay=()=>true}) {
  const key = 'fvtt3d.audio.v1.' + (globalThis.game?.user?.id ?? 'local');
  const win = root.ownerDocument?.defaultView;
  let saved;
  try { saved = JSON.parse(win?.localStorage.getItem(key) ?? '{}'); } catch { /* Storage is optional. */ }
  let previous = audio.volume || (saved?.previous > 0 && saved.previous <= 1 && Number.isFinite(saved.previous) ? saved.previous : .6);
  const remember = () => {
    try { win?.localStorage.setItem(key, JSON.stringify({ previous, mix:audio.mix })); } catch { /* Session only. */ }
  };
  for (const [group, {input,output}] of Object.entries(groups)) {
    audio.setGroup(group, saved?.mix?.[group]);
    input.value = String(Math.round(audio.mix[group]*100));
    output.textContent = input.value + '%';
    input.oninput = () => {
      audio.setGroup(group, Number(input.value)/100);
      output.textContent = input.value + '%';
      remember();
      refresh();
    };
  }
  const refresh=()=>{
    if (audio.volume > 0 && audio.volume !== previous) { previous = audio.volume; remember(); }
    sound.textContent=!audio.volume?"音效：关":audio.status==="loading"?"音频解锁中…":
      audio.status==="error"?"音效失败 · 重试":audio.status==="ready"?"音效：开":"启用音效";
    sound.title=audio.failedFiles.length?`未加载：${audio.failedFiles.join("、")}；再次播放时重试`:
      audio.error??"点击启用或静音；可用“试听音效”检查声音输出";
    volume.value=String(Math.round(audio.volume*100));
    sound.setAttribute?.('aria-pressed', String(!!audio.volume && audio.status==="ready"));
    preview.disabled=audio.status==="loading" || !Object.values(audio.mix).some(Boolean);
    preview.title = preview.disabled && audio.status!=="loading" ? "请先调高至少一类音效的音量" : "试听当前混音";
  };
  const changeVolume=value=>{
    if (value > 0) previous = value;
    audio.setVolume(value); remember(); onVolume(value);
  };
  sound.onclick=async()=>{
    if(audio.volume && audio.status==="ready"){changeVolume(0);return;}
    if(!audio.volume)changeVolume(previous);
    await audio.unlock();
  };
  volume.oninput=()=>{changeVolume(Number(volume.value)/100);if(audio.volume)void audio.unlock();};
  preview.onclick=async()=>{
    if(!audio.volume)changeVolume(previous);
    const generation=audio.generation;
    if(await audio.unlock() && canPlay() && audio.generation===generation)
      audio.play(audio.mix.attacks ? "sword" : audio.mix.spells ? "cast" : "step", { preview:true });
  };
  const unlock=event=>{
    // Do not let the bubbling pointerdown unlock before the sound button's
    // first click and turn an intended enable into an accidental mute.
    if([sound,volume,preview].includes(event.target))return;
    if(audio.volume && audio.status==="locked")void audio.unlock();
  };
  audio.onState=refresh;refresh();
  root.addEventListener("pointerdown",unlock);root.addEventListener("keydown",unlock);
  return ()=>{for (const {input} of Object.values(groups)) input.oninput=null;
    audio.onState=()=>{};root.removeEventListener("pointerdown",unlock);
    root.removeEventListener("keydown",unlock);sound.onclick=volume.oninput=preview.onclick=null;};
}
