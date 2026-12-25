import {useMemo} from 'react'
import {localQRCodeImage} from '../lib/localQRCode'
export default function LocalQRCode({value,alt,className='chater-qr-image',downloadName}:{value:string;alt:string;className?:string;downloadName?:string}){
 const image=useMemo(()=>{try{return localQRCodeImage(value)}catch{return ''}},[value])
 if(!image)return <p role="status">QR code unavailable. Copy the link instead.</p>
 return <><img className={className} src={image} alt={alt}/>{downloadName&&<a className="secondary-button group-qr-download" href={image} download={downloadName}>Save QR image</a>}</>
}
