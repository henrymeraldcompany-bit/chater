import qrcode from 'qrcode-generator'

/** Render an ordinary QR matrix entirely on the device. No URL/API transport. */
export function localQRMatrix(value:string){
 if(typeof value!=='string'||!value||value.length>1024||/[^\x20-\x7E]/.test(value))throw Error('Invalid QR text.')
 const qr=qrcode(0,'M')
 qr.addData(value,'Byte')
 qr.make()
 return qr
}
export function localQRCodeImage(value:string):string{
 // Four-module quiet zone, high contrast, lossless local GIF data URL.
 return localQRMatrix(value).createDataURL(8,32)
}
