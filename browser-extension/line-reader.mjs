// Second local reader for one small receipt crop, not for whole images.
export async function readReceiptLine(source) {
  if (!source.width || !source.height || source.width * source.height > 150_000) return null;
  const base = new URL('./vendor/rereader/',import.meta.url);
  const [ort, alphabetResponse] = await Promise.all([
    import(new URL('ort.wasm.min.mjs',base).href),
    fetch(new URL('alphabet.json',base))
  ]);
  if (!alphabetResponse.ok) return null;
  const letters = ['', ...await alphabetResponse.json(), ' '];
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmPaths = base.href;
  const session = await ort.InferenceSession.create(new URL('inference.onnx',base).href,{executionProviders:['wasm']});
  try {
    const w = 320, h = 48, stride = w*h;
    const scaled=document.createElement('canvas');
    scaled.width=w;scaled.height=h;
    const ctx=scaled.getContext('2d',{willReadFrequently:true});
    if(!ctx)return null;
    const contentWidth=Math.min(w,Math.max(1,Math.round(h*source.width/source.height)));
    ctx.drawImage(source,0,0,contentWidth,h);
    const pixels=ctx.getImageData(0,0,contentWidth,h).data;
    const gray = i => (77*pixels[i]+150*pixels[i+1]+29*pixels[i+2])>>8;
    let edges=0,low=255,high=0;
    for(let x=0;x<contentWidth;x++)edges+=gray(x*4)+gray(((h-1)*contentWidth+x)*4);
    const inverted=edges/(2*contentWidth)<127;
    const lum=i=>inverted?255-gray(i):gray(i);
    for(let i=0;i<pixels.length;i+=4){low=Math.min(low,lum(i));high=Math.max(high,lum(i));}
    const votes=[];
    for(const variant of [0,1,2]){
      const tensor = new Float32Array(stride*3);
      for(let y=0;y<h;y++)for(let x=0;x<contentWidth;x++){
        const l=lum((y*contentWidth+x)*4);
        const stretch=255*(l-low)/Math.max(1,high-low);
        const v=variant===2?(stretch>=115?1:-1):((variant===1?stretch:l)/127.5-1);
        for(let c=0;c<3;c++)tensor[c*stride+y*w+x]=v;
      }
      const result=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',tensor,[1,3,h,w])});
      const scores=result[session.outputNames[0]];
      const [,time,classes]=scores.dims;
      if(classes!==letters.length||time>160)return null;
      let previous=-1,text='',confidence=0;
      for(let t=0;t<time;t++){
        let best=0;
        for(let k=1;k<classes;k++)if(scores.data[t*classes+k]>scores.data[t*classes+best])best=k;
        if(best&&best!==previous){text+=letters[best];confidence+=scores.data[t*classes+best];}
        previous=best;
      }
      text=text.trim();
      if(/^[A-Z0-9]{7,20}$/iu.test(text)&&/\d/u.test(text)&&confidence/text.length>=.89) votes.push(text);
    }
    return votes.find((v,i)=>votes.indexOf(v)!==i)??null;
  } finally {
    await session.release().catch(()=>{});
  }
}
