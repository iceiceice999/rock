// An explicit export only. Calendar copies are independent of the local state.
const stamp=date=>new Date(date).toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z')
const esc=s=>String(s).replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/[,;]/g,'\\$&')
function fold(text){
 let row='',size=0
 for(const c of text){
  const n=new TextEncoder().encode(c).length
  if(size+n>74){row+='\r\n ';size=1}
  row+=c;size+=n
 }
 return row
}
export function calendar(item,now){
 if(item.state!=='active'||!item.nextAt)throw Error('有効な予約を指定してください')
 return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Eve//Weekly//JA','BEGIN:VEVENT',
 'UID:'+encodeURIComponent(item.id)+'@eve.invalid','DTSTAMP:'+stamp(now),'SEQUENCE:'+item.version,
 'DTSTART:'+stamp(item.nextAt),'DURATION:PT5M','RRULE:FREQ=WEEKLY',
 'SUMMARY:'+esc(item.text),'BEGIN:VALARM','TRIGGER:PT0S','ACTION:DISPLAY',
 'DESCRIPTION:'+esc(item.text),'END:VALARM','END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n')
}
