type Progress = (status: { status: 'download'; bytes: number } | { status: 'ready' }) => void;
type Pending = { resolve: (value: string) => void; reject: (error: Error) => void };
function chunks(text:string) {
  const result:string[]=[];
  let rest=text.trim();
  while(rest.length>350) {
    const space=rest.lastIndexOf(' ',350);
    const limit=space>40?space:350;
    result.push(rest.slice(0,limit).trim());
    rest=rest.slice(limit).trimStart();
  }
  if(rest)result.push(rest);
  return result;
}
export function createBanglaModel(signal:AbortSignal,progress?:Progress) {
  let worker: Worker | undefined;
  let id=0;
  const pending=new Map<number,Pending>();
  const close=()=>{
    worker?.terminate();
    worker=undefined;
    for(const job of pending.values())job.reject(new Error('Local translation was cancelled.'));
    pending.clear();
    signal.removeEventListener('abort',close);
  };
  signal.addEventListener('abort',close,{once:true});
  function getWorker() {
    if(worker)return worker;
    if(location.protocol!=='https:' && !['localhost','127.0.0.1'].includes(location.hostname)) throw new Error('Open the hosted Toolbox to download the Bangla model.');
    worker=new Worker(new URL('./banglaModel.worker.ts',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      if(data.status==='download'||data.status==='ready'){ progress?.(data);return; }
      const job=pending.get(data.id);
      if(!job)return;
      pending.delete(data.id);
      if(typeof data.value==='string')job.resolve(data.value);
      else job.reject(new Error(data.error || 'The downloaded Bangla model could not translate this line.'));
    };
    worker.onerror=()=>{
      for(const job of pending.values())job.reject(new Error('The downloaded model could not run in this browser.'));
      close();
    };
    return worker;
  }
  function request(text?: string) {
    signal.throwIfAborted();
    const item=++id;
    const instance=getWorker();
    return new Promise<string>((resolve,reject)=>{
      pending.set(item,{resolve,reject});
      try { instance.postMessage({id:item,base:new URL('./translation/',document.baseURI).href,text}); }
      catch (error) { pending.delete(item); reject(error); }
    });
  }
  return {
    async prepare() { await request(); },
    async translate(text:string) {
      const output:string[]=[];
      for(const value of chunks(text)) output.push(await request(value));
      return output.join(' ');
    },
    close,
  };
}
