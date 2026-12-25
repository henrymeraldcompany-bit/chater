/** Decode only locally. Downscale a camera frame to keep older phones responsive. */
export async function createLocalFrameScanner(){
 const {default:decode}=await import('jsqr')
 const canvas=document.createElement('canvas')
 const context=canvas.getContext('2d',{willReadFrequently:true})
 if(!context)throw Error('QR image scanning unavailable.')
 return (video:HTMLVideoElement):string=>{
  const w=video.videoWidth,h=video.videoHeight
  if(!w||!h)return ''
  const scale=Math.min(1,640/Math.max(w,h))
  const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale))
  if(canvas.width!==width)canvas.width=width
  if(canvas.height!==height)canvas.height=height
  context.drawImage(video,0,0,width,height)
  const frame=context.getImageData(0,0,width,height)
  return decode(frame.data,width,height,{inversionAttempts:'attemptBoth'})?.data||''
 }
}
