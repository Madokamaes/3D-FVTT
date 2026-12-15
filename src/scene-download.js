import { scheduleAsset } from './asset-scheduler.js';

// Bounded parallel ranges, idle timeout and retries of only the failed range.
export async function downloadScene(url, { signal, onProgress = () => {}, onRetry = () => {},
  fetchImpl = globalThis.fetch.bind(globalThis), limit = 256*1024*1024,
  priority = 'character', concurrency = 3, chunkSize = 4*1024*1024, timeoutMs = 20000, retries = 2 } = {}) {
  const abort=new AbortController(),cancel=()=>abort.abort(signal?.reason);
  signal?.addEventListener('abort',cancel,{once:true});if(signal?.aborted)cancel();
  const progress=new Map();let total=0;
  const report=(start,size)=>{progress.set(start,size);onProgress([...progress.values()].reduce((a,b)=>a+b,0),total);};
  async function segment(start,end,target,knownTotal) {
    for(let attempt=0;;attempt++){
      abort.signal.throwIfAborted();
      const local=new AbortController(),relay=()=>local.abort(abort.signal.reason);
      abort.signal.addEventListener('abort',relay,{once:true});
      let timer,reader,response;
      const touch=()=>{clearTimeout(timer);timer=setTimeout(()=>local.abort(new DOMException('下载超过20秒没有响应','TimeoutError')),timeoutMs);};
      try {
        return await scheduleAsset(priority, local.signal, async () => {
          touch();
          response=await fetchImpl(url,{signal:local.signal,headers:{Range:`bytes=${start}-${end}`}});
          let size=0,expected,buffer=target;
          if(response.status===200&&start===0&&!target){
            const encoding=response.headers.get('content-encoding');
            const length=encoding && encoding!=='identity' ? 0 : Number(response.headers.get('content-length'));
            if(length>limit)throw Error('地图超过下载上限');
            expected=Number.isSafeInteger(length)&&length>0?length:null;
            total=expected??0;buffer=expected?new Uint8Array(expected):null;
          } else {
            const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range')??'');
            const count=Number(m?.[3]);
            if(response.status!==206||!m||Number(m[1])!==start||count<1||count>limit||
              !Number.isSafeInteger(count)||Number(m[2])!==Math.min(end,count-1)||(knownTotal&&count!==knownTotal))
              throw Error('地图分段响应与请求不一致');
            total=count;expected=Number(m[2])-start+1;buffer??=new Uint8Array(count);
          }
          reader=response.body?.getReader();if(!reader)throw Error('地图响应为空');
          const chunks=[];
          while(true){
            touch();const {done,value}=await reader.read();if(done)break;
            size+=value.length;
            if(size>(expected??limit))throw Error('地图响应长度超过预期');
            if(buffer)buffer.set(value,start+size-value.length);else chunks.push(value);
            report(start,size);
          }
          if(expected!==null&&size!==expected)throw Error('地图响应不完整');
          if(!buffer){buffer=new Uint8Array(size);let offset=0;for(const b of chunks){buffer.set(b,offset);offset+=b.length;}total=size;}
          return {buffer,end:start+size,complete:response.status===200};
        });
      } catch(error){
        local.abort();report(start,0);
        abort.signal.throwIfAborted();
        if(attempt>=retries)throw new Error(`地图分段 ${Math.floor(start/1048576)} MiB 加载失败：${error.message}`,{cause:error});
        onRetry(attempt+1,retries,start);
      } finally {
        clearTimeout(timer);abort.signal.removeEventListener('abort',relay);
        // Do not await a broken stream's cancel promise.
        if(reader)void reader.cancel().catch(()=>{});
        else if(response?.body)void response.body.cancel().catch(()=>{});
        local.abort();
      }
    }
  }
  try{
    const first=await segment(0,chunkSize-1,null,null);
    if(first.complete)return first.buffer;
    let next=first.end;
    async function worker(){while(next<total){const start=next,end=Math.min(total-1,start+chunkSize-1);next=end+1;await segment(start,end,first.buffer,total);}}
    await Promise.all(Array.from({ length: [1,2].includes(concurrency) ? concurrency : 3 }, worker));return first.buffer;
  }catch(error){abort.abort();throw error;}
  finally{signal?.removeEventListener('abort',cancel);}
}

// Feed JSON to GLTFLoader and expose individual views from verified bytes.
// Avoid GLTFBinaryExtension's additional whole-BIN ArrayBuffer copy.
export function embeddedScene(data, decoder, signal, onProgress = () => {}, imageOptions) {
  signal?.throwIfAborted();
  const header=new DataView(data.buffer,data.byteOffset,data.byteLength);
  if(data.length<28||header.getUint32(0,true)!==0x46546c67||header.getUint32(4,true)!==2||header.getUint32(8,true)!==data.length)throw Error('地图GLB头无效');
  const jsonLength=header.getUint32(12,true),binStart=28+jsonLength;
  if(jsonLength>16*1024*1024||binStart>data.length||header.getUint32(16,true)!==0x4e4f534a||header.getUint32(24+jsonLength,true)!==0x004e4942)throw Error('地图GLB数据块无效');
  const json=JSON.parse(new TextDecoder().decode(data.subarray(20,20+jsonLength))),binLength=header.getUint32(20+jsonLength,true);
  if(binStart+binLength!==data.length||json.buffers?.[0]?.byteLength>binLength||json.buffers.some(b=>b.uri)||(json.images??[]).some(i=>i.uri))throw Error('地图必须内嵌全部网格与贴图');
  let decoded=0;
  for(const v of json.bufferViews??[]){decoded+=v.byteLength;if(!Number.isSafeInteger(v.byteLength)||v.byteLength<0||decoded>1024*1024*1024)throw Error('地图展开数据超过上限');}
  // Plain character animations often contain thousands of tiny views. Three
  // reads them directly. Keep the bounded decoder and KTX2 URL cleanup where needed.
  if (imageOptions?.nativeUncompressed &&
      !json.bufferViews?.some(view => view.extensions?.EXT_meshopt_compression) &&
      !json.images?.some(image => image.mimeType === 'image/ktx2')) return null;
  let active=0,complete=0,failure=null;const queue=[];
  const fail=error=>{failure??=error;while(queue.length)queue.shift().reject(failure);};
  const imageUrls = new Set();
  function releaseImages() {
    for (const url of imageUrls) URL.revokeObjectURL(url);
    imageUrls.clear();
  }
  const cancelled=()=>{releaseImages();fail(new DOMException('地图加载已取消','AbortError'));};
  function bytes(buffer,offset,length){
    if(buffer!==0||!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<0||offset+length>binLength)throw Error('地图数据块越界');
    return data.subarray(binStart+offset,binStart+offset+length);
  }
  const readCached = imageOptions?.prepareMeshCache?.(json.bufferViews, decode);
  // Resolve these embedded images inside this GLTF parser. KTX2 workers take
  // ownership of their input, so only the requested image may be transferred.
  const ktxViews = new Map();
  const ktxSources = new Map();
  if (imageOptions?.directImages) {
    // The document has already passed URI and SHA checks. Give Three local
    // object URLs so the parser needn't clone an ArrayBuffer per texture.
    const { verifiedBlob } = imageOptions;
    try {
      for (const image of json.images ?? []) {
        const view = json.bufferViews[image.bufferView];
        if (!view || view.extensions || view.buffer !== 0) continue;
        const offset = view.byteOffset ?? 0;
        const content = bytes(view.buffer, offset, view.byteLength);
        if (image.mimeType === 'image/ktx2' && imageOptions.directKtx2) {
          ktxViews.set(image, content);
          continue;
        }
        const blob = verifiedBlob
          ? verifiedBlob.slice(binStart + offset, binStart + offset + content.byteLength, image.mimeType)
          : new Blob([content], { type: image.mimeType });
        image.uri = URL.createObjectURL(blob);
        imageUrls.add(image.uri);
        delete image.bufferView;
      }
    } catch (error) { releaseImages(); throw error; }
  }
  signal?.addEventListener('abort',cancelled,{once:true});
  async function decode(view, out) {
    const ext = view.extensions.EXT_meshopt_compression;
    if (!Number.isSafeInteger(ext.count) || !Number.isSafeInteger(ext.byteStride) || ext.count * ext.byteStride !== view.byteLength)
      throw Error('压缩地图数据长度无效');
    await decoder.ready;
    if (failure) throw failure;
    decoder.decodeGltfBuffer(out, ext.count, ext.byteStride, bytes(ext.buffer, ext.byteOffset ?? 0, ext.byteLength), ext.mode, ext.filter);
  }
  let deadline = performance.now() + 8;
  let yielding;
  async function read(index){
    if(failure)throw failure;const v=json.bufferViews[index];if(!v)throw Error('地图数据块缺失');
    const ext=v.extensions?.EXT_meshopt_compression;let result;
    if(ext){
      result = await readCached?.(index);
      if (!result) {
        const out = new Uint8Array(v.byteLength);
        await decode(v, out);
        result = out.buffer;
      }
    }else result=new Uint8Array(bytes(v.buffer,v.byteOffset??0,v.byteLength)).buffer;
    if(failure)throw failure;onProgress(++complete,json.bufferViews.length);
    if (yielding || performance.now() >= deadline) {
      yielding ??= new Promise(resolve => setTimeout(resolve, 0)).then(() => {
        deadline = performance.now() + 8;
        yielding = null;
      });
      await yielding;
    }
    if(failure)throw failure;return result;
  }
  function pump(){while(!failure&&active<3&&queue.length){const job=queue.shift();active++;Promise.resolve().then(()=>read(job.index)).then(job.resolve,error=>{fail(error);job.reject(error);}).finally(()=>{active--;pump();});}}
  // Override the stock meshopt plugin so it cannot request a copy of the whole BIN.
  const plugin = parser => {
    // GLTFLoader creates object URLs lazily for bufferView images. Track the
    // actual KTX2 URL passed to load(), including on transcode error or abort.
    // Keep this adapter parser-local: characters and maps share a transcoder.
    const ktx2 = parser?.options?.ktx2Loader;
    if (ktx2 && json.images?.some(image => image.mimeType === 'image/ktx2' && image.bufferView !== undefined)) {
      if (typeof ktx2.parse === 'function') {
        for (const [image, content] of ktxViews) {
          image.uri = 'blob:fvtt-embedded-ktx2/' + image.bufferView;
          ktxSources.set(image.uri, content);
          delete image.bufferView;
        }
      }
      parser.options.ktx2Loader = { load(url, onLoad, onProgress, onError) {
        const content = ktxSources.get(url);
        if (content) {
          if (failure) { onError(failure); return; }
          return ktx2.parse(new Uint8Array(content).buffer, onLoad, onError);
        }
        if (failure) { URL.revokeObjectURL(url); onError(failure); return; }
        imageUrls.add(url);
        return ktx2.load(url, onLoad, onProgress, onError);
      } };
    }
    return {name:'EXT_meshopt_compression',loadBufferView(index){if(failure)return Promise.reject(failure);return new Promise((resolve,reject)=>{queue.push({index,resolve,reject});pump();});}};
  };
  return {json, plugin, dispose() {
    signal?.removeEventListener('abort', cancelled);
    releaseImages();
    ktxViews.clear();
    ktxSources.clear();
    fail(new DOMException('地图解析结束','AbortError'));
    data = null;
  }};
}

