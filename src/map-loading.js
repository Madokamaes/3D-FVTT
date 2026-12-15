import { cachedScene } from './scene-cache.js';
import { downloadScene } from './scene-download.js';
export function createMapLoading(stage, retry) {
  const overlay=document.createElement('div');overlay.className='fvtt3d-map-loading';overlay.hidden=true;
  overlay.innerHTML=`<div class="fvtt3d-loading-content">
    <span class="fvtt3d-loading-spinner" aria-hidden="true"></span>
    <div class="fvtt3d-loading-eyebrow">即将踏入冒险</div>
    <h2>正在准备地图</h2>
    <ol aria-label="载入阶段"><li>地图</li><li>人物与远景</li><li>着色器与贴图</li><li>首帧</li></ol>
    <p role="status" aria-live="polite"></p>
    <progress aria-label="当前阶段进度"></progress>
    <small class="fvtt3d-loading-clock"></small><small class="fvtt3d-loading-cache"></small>
    <button type="button" hidden>重试未完成的项目</button></div>`;
  const text=overlay.querySelector('p'),bar=overlay.querySelector('progress'),button=overlay.querySelector('button');
  const title=overlay.querySelector('h2'),clock=overlay.querySelector('.fvtt3d-loading-clock');
  const cache=overlay.querySelector('.fvtt3d-loading-cache'),steps=[...overlay.querySelectorAll('li')];
  const names=['正在准备地图','正在准备人物与远景','正在准备画面','正在绘制首帧'];
  let began, since, phase=0, lastTick;
  function tick(now=performance.now()) {
    if (overlay.hidden || !button.hidden || now-lastTick<250) return;
    lastTick=now;
    clock.textContent='已用 '+((now-began)/1000).toFixed(1)+' 秒 · 当前阶段 '+((now-since)/1000).toFixed(1)+' 秒';
  }
  const pill = document.createElement('div');
  pill.className = 'fvtt3d-loading-pill';
  pill.setAttribute('role', 'status');
  pill.setAttribute('aria-live', 'polite');
  pill.hidden = true;
  let lastProgress=0;
  button.onclick=retry;
  stage.append(overlay, pill);
  return {
    tick,
    cacheStatus(metrics) {
      const hits=[];
      if (metrics.boardCache) hits.push('地图数据');
      if (metrics.meshCache) hits.push('已解码网格');
      if (metrics.reused) hits.push('已准备的材质');
      cache.textContent=hits.length ? '已复用本机缓存 · '+hits.join('、') : '';
    },
    show(message,done,total,step=phase){
      const now=performance.now(), changed=overlay.hidden || phase!==step || !button.hidden;
      if(!changed && total>0 && done<total && now-lastProgress<100)return;
      if (overlay.hidden) { began=now; cache.textContent=''; }
      if (changed) {
        phase=step; since=now; lastTick=-Infinity;
        title.textContent=names[phase];
        steps.forEach((item,i)=>{
          item.classList.toggle('done', i<phase);
          if (i===phase) item.setAttribute('aria-current','step'); else item.removeAttribute('aria-current');
        });
      }
      lastProgress=now;overlay.hidden=false;overlay.classList.remove('is-error');button.hidden=true;text.textContent=message;
      if(total>0){bar.max=total;bar.value=done;}else bar.removeAttribute('value');
      stage.setAttribute('aria-busy','true'); tick(now);
    },
    fail(message){
      if(overlay.hidden)this.show(message);
      overlay.hidden=false;overlay.classList.add('is-error');title.textContent='载入未完成';
      text.textContent=message;button.hidden=false;stage.setAttribute('aria-busy','false');
    },
    hide(){overlay.hidden=true;phase=0;stage.setAttribute('aria-busy','false');},
    setBackgroundStatus(message) {
      const label = message || '';
      if (pill.textContent === label) return;
      pill.hidden = !label;
      pill.textContent = label;
    }
  };
}
export const loadCachedMap=(url,options)=>cachedScene(url,{download:downloadScene,...options});

