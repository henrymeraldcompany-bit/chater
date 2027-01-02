import type {CallConnectionDetails} from '../lib/callConnectionQuality'
import {useInterfaceLanguage} from '../lib/interfaceLanguage'

export default function CallConnectionPanel({details,video}:{details:CallConnectionDetails|null;video:boolean}){
 const {t,language}=useInterfaceLanguage()
 const ms=(value:number|null|undefined)=>value==null?t('Not yet measured'):value<1?'<1 ms':Math.round(value)+' ms'
 const percent=(value:number|null|undefined)=>value==null?t('Not yet measured'):value>0&&value<.1?'<0.1%':new Intl.NumberFormat(language,{maximumFractionDigits:1}).format(value)+'%'
 const route=details?.path==='direct'?t('Direct peer connection'):details?.path==='relay'?t('Relay connection'):details?.path==='mixed'?t('Mixed routes'):t('Not yet measured')
 return <details className="chater-connection-details" lang={language}>
  <summary>{t('Call connection details')}</summary>
  {!details&&<p>{t('Fresh connection data unavailable.')}</p>}
  <dl>
   <dt>{t('Route')}</dt><dd>{route}</dd>
   <dt>{t('Round-trip latency')}</dt><dd>{ms(details?.roundTripMs)}</dd>
   <dt>{t('Incoming audio packet loss')}</dt><dd>{percent(details?.audioLossPercent)}</dd>
   {video&&<><dt>{t('Incoming video packet loss')}</dt><dd>{percent(details?.videoLossPercent)}</dd></>}
  </dl>
  <p>{t('Local estimates from the latest sample. When several streams are measured, the highest value is shown. Loss covers recent received packets, not the whole call. This panel does not store or share addresses or media.')}</p>
 </details>
}
