type Progress = { status?: string; file?: string; loaded?: number; total?: number };
type Pipeline = (text: string, options: { max_new_tokens: number; num_beams: number }) =>
  Promise<Array<{ translation_text?: string }>>;
let model: Promise<Pipeline> | undefined;
const downloads = new Map<string, { loaded: number; total: number }>();
let last=0;
function progress(p: Progress) {
  if (p.file && Number.isFinite(p.loaded)) {
    downloads.set(p.file,{loaded:p.loaded ?? 0,total:p.total ?? 0});
    if(performance.now()-last>400){
      last=performance.now();
      const bytes=[...downloads.values()].reduce((sum,item)=>sum+item.loaded,0);
      self.postMessage({ status:'download', bytes });
    }
  }
}
self.onmessage=async ({data}:MessageEvent<{id:number;base:string;text?:string}>)=>{
  const {id,text}=data;
  try {
    if (text !== undefined && (typeof text !== 'string' || !text.trim() || text.length>420)) throw new Error('Translate shorter English passages with the downloaded model.');
    const base=new URL(data.base);
    if (base.origin!==self.location.origin || !base.pathname.endsWith('/translation/')) throw new Error('Invalid local model path.');
    if(!model){
      model=(async()=>{
        const runtime=new URL('runtime/',base);
        const {env,pipeline}=await import(/* @vite-ignore */ new URL('transformers.min.js',runtime).href);
        env.allowRemoteModels=false;
        env.allowLocalModels=true;
        env.useBrowserCache=true;
        env.localModelPath=new URL('models/',base).href;
        env.backends.onnx.wasm.numThreads=1;
        env.backends.onnx.wasm.wasmPaths=runtime.href;
        const engine=await pipeline('translation','paar-en-bn',{device:'wasm',dtype:'q8',local_files_only:true,progress_callback:progress});
        self.postMessage({status:'ready'});
        return engine as Pipeline;
      })();
    }
    const engine=await model;
    if (text === undefined) { self.postMessage({id,value:''}); return; }
    const result=await engine(text,{max_new_tokens:160,num_beams:1});
    const value=result?.[0]?.translation_text?.trim();
    if(!value || !/[\u0980-\u09ff]/.test(value)) throw new Error('The downloaded model did not produce Bangla text.');
    // A translation may localize digits, but must not invent or change numbers.
    const decimals=(s:string)=>(s.replace(/[০-৯]/g,c=>String(c.charCodeAt(0)-0x9e6)).match(/[-+]?\d+(?:[.,]\d+)*/g) || []).join('|');
    if(decimals(value)!==decimals(text)) throw new Error('The downloaded model changed a number. Compare the original before translating this text.');
    self.postMessage({id,value});
  }catch(error){
    self.postMessage({id,error:error instanceof Error?error.message:'The downloaded Bangla model could not run.'});
  }
};
