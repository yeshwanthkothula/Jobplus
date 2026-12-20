// Local text extraction only. No document markup is rendered or executed.
const limit = 10 * 1024 * 1024
const utf8 = new TextDecoder()
const utf16 = new TextDecoder('utf-16le')
const windows = new TextDecoder('windows-1252')
const view = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
const u16 = (bytes, offset) => view(bytes).getUint16(offset, true)
const u32 = (bytes, offset) => view(bytes).getUint32(offset, true)
function check(ok, message = 'This file is damaged or uses an unsupported format. Try a new export or paste the text.') {
  if (!ok) throw new Error(message)
}

export async function readResume(file) {
  const ext = file.name.split('.').pop().toLowerCase()
  check(['pdf','doc','docx','txt'].includes(ext), 'Choose a PDF, DOC, DOCX or TXT file.')
  check(file.size > 0, 'The selected file is empty.')
  check(file.size <= limit, 'Choose a file up to 10 MB or paste your résumé text.')
  const bytes = new Uint8Array(await file.arrayBuffer())
  let text
  if (ext === 'pdf') text = await pdfText(bytes)
  else if (ext === 'docx') text = await docxText(bytes)
  else if (ext === 'doc') text = docText(bytes)
  else {
    check(!bytes.includes(0), 'Choose a UTF-8 text file or paste the text.')
    text = utf8.decode(bytes)
  }
  text = text.normalize('NFKC').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0009\u000b-\u001f]+/g,' ')
    .replace(/ +/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim()
  check(/[\p{L}\p{N}]/u.test(text), 'No readable text found. For a scan, use a searchable PDF or paste your résumé text.')
  check(text.length <= 250000, 'This document has too much text. Choose a shorter résumé.')
  return text
}

async function pdfText(bytes) {
  check(utf8.decode(bytes.subarray(0,1024)).includes('%PDF-'))
  const pdf = await import('./vendor/pdfjs/pdf.min.mjs')
  pdf.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href
  const task = pdf.getDocument({data:bytes, isEvalSupported:false, useWorkerFetch:false, useWasm:false, disableFontFace:true})
  try {
    const doc = await task.promise
    check(doc.numPages <= 50, 'Choose a résumé with 50 pages or fewer.')
    const pages = []
    for (let number=1; number<=doc.numPages; number++) {
      const page = await doc.getPage(number)
      const {items} = await page.getTextContent()
      pages.push(items.map(item => (item.str || '') + (item.hasEOL ? '\n' : ' ')).join(''))
      page.cleanup()
    }
    return pages.join('\n')
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error('Choose a PDF without a password or paste the text.')
    throw error
  } finally {
    await task.destroy()
  }
}

// Read only the text-bearing parts of the ZIP. Ignore attachments, macros and external links.
async function docxText(bytes) {
  let end = bytes.length - 22
  while (end >= Math.max(0, bytes.length-65557) && u32(bytes,end)!==0x06054b50) end--
  check(end>=0 && u32(bytes,end)===0x06054b50, 'Choose an unprotected Word document or paste your résumé text.')
  let pos = u32(bytes,end+16), budget=limit
  const parts = new Map()
  for(let n=u16(bytes,end+10); n>0; n--) {
    check(u32(bytes,pos)===0x02014b50)
    const len=u16(bytes,pos+28)
    const path=utf8.decode(bytes.subarray(pos+46,pos+46+len))
    if (/^word\/(document|header\d+|footer\d+)\.xml$/.test(path)) {
      const method=u16(bytes,pos+10), compressed=u32(bytes,pos+20), size=u32(bytes,pos+24), entry=u32(bytes,pos+42)
      check(size<=budget && parts.size<64 && !parts.has(path))
      check(u32(bytes,entry)===0x04034b50 && !(u16(bytes,entry+6)&1) && (method===0 || method===8))
      const start=entry+30+u16(bytes,entry+26)+u16(bytes,entry+28)
      check(start+compressed<=end)
      const data=bytes.subarray(start,start+compressed)
      let stream=new Blob([data]).stream()
      if(method===8) stream=stream.pipeThrough(new DecompressionStream('deflate-raw'))
      const reader=stream.getReader(), xml=new Uint8Array(size)
      let used=0
      try {
        for(;;) {
          const {done,value}=await reader.read()
          if(done) break
          check(used+value.length<=size)
          xml.set(value,used)
          used+=value.length
        }
      } finally { await reader.cancel() }
      check(used===size)
      budget-=used
      parts.set(path,wordXml(utf8.decode(xml)))
    }
    pos+=46+len+u16(bytes,pos+30)+u16(bytes,pos+32)
  }
  check(parts.has('word/document.xml'))
  return [...parts.keys()].sort((a,b)=>rank(a)-rank(b)).map(k=>parts.get(k)).join('\n')
  function rank(path) {return path.includes('header')?0:path.includes('footer')?2:1}
}

function wordXml(xml) {
  check(!/<!DOCTYPE/i.test(xml))
  const doc=new DOMParser().parseFromString(xml,'application/xml')
  check(!doc.getElementsByTagName('parsererror').length)
  const out=[]
  for(const node of doc.getElementsByTagName('*')) {
    if(node.localName==='t')out.push(node.textContent)
    else if(['p','br','cr'].includes(node.localName))out.push('\n')
    else if(node.localName==='tab')out.push(' ')
  }
  return out.join('')
}

// DOC (Word 97–2003) stores its text and piece table in separate OLE streams.
function docStreams(file) {
  check(u32(file,0)===0xe011cfd0 && u32(file,4)===0xe11ab1a1,
    'Choose a Word 97–2003 DOC file, save as DOCX or paste the text.')
  const size=2**u16(file,30)
  check((size===512 || size===4096) && u16(file,32)===6)
  const count=Math.floor(file.length/size)-1
  function sector(i) {
    check(i<count)
    return file.subarray((i+1)*size,(i+2)*size)
  }
  const fatCount=u32(file,44), fat=[]
  check(fatCount>0 && fatCount<=Math.ceil(count/(size/4))+1)
  for(let pos=76;pos<512 && fat.length<fatCount;pos+=4)fat.push(sector(u32(file,pos)))
  let ext=u32(file,68)
  while(fat.length<fatCount) {
    const list=sector(ext)
    for(let pos=0;pos<size-4 && fat.length<fatCount;pos+=4)fat.push(sector(u32(list,pos)))
    ext=u32(list,size-4)
  }
  let miniFat,miniFile
  function chain(start,length,mini=false) {
    const blocks=[], seen=new Set(), unit=mini?64:size
    check(length==null || length<=file.length)
    let i=start
    while(i!==0xfffffffe && (length==null || blocks.length*unit<length)) {
      check(!seen.has(i) && blocks.length*unit<file.length)
      seen.add(i)
      if(mini) {
        check((i+1)*64<=miniFile.length)
        blocks.push(miniFile.subarray(i*64,i*64+64))
        i=u32(miniFat,i*4)
      }else{
        blocks.push(sector(i))
        i=u32(fat[Math.floor(i*4/size)],(i*4)%size)
      }
    }
    check(length==null || blocks.length*unit>=length)
    const output=new Uint8Array(blocks.length*unit)
    blocks.forEach((b,index)=>output.set(b,index*unit))
    return output.subarray(0,length??output.length)
  }
  const dir=chain(u32(file,48)), entries=new Map()
  for(let p=0;p+128<=dir.length;p+=128) {
    if(dir[p+66]!==2 && dir[p+66]!==5)continue
    const len=u16(dir,p+64)
    check(len>=2 && len<=64)
    entries.set(utf16.decode(dir.subarray(p,p+len-2)),[u32(dir,p+116),u32(dir,p+120)])
  }
  return name=>{
    check(entries.has(name))
    const [start,length]=entries.get(name)
    if(length>=u32(file,56))return chain(start,length)
    miniFat??=chain(u32(file,60),u32(file,64)*size)
    miniFile??=chain(...entries.get('Root Entry'))
    return chain(start,length,true)
  }
}

function docText(file) {
  const read=docStreams(file), word=read('WordDocument')
  check(u16(word,0)===0xa5ec && u16(word,2)>=0xc1)
  const flags=u16(word,10)
  check(!(flags & 0x8100),'Choose an unprotected Word file or paste the text.')
  const table=read(flags&0x200?'1Table':'0Table')
  let pos=u32(word,0x1a2)
  const end=pos+u32(word,0x1a6)
  check(end<=table.length)
  while(pos<end && table[pos]===1)pos+=3+u16(table,pos+1)
  check(table[pos]===2)
  const length=u32(table,pos+1), pieces=(length-4)/12
  pos+=5
  check(Number.isInteger(pieces) && pieces>0 && pieces<=50000 && pos+length<=end)
  const out=[]
  for(let i=0;i<pieces;i++) {
    const chars=u32(table,pos+4*i+4)-u32(table,pos+4*i)
    const raw=u32(table,pos+4*(pieces+1)+8*i+2), compressed=!!(raw&0x40000000)
    const offset=(raw&0x3fffffff)/(compressed?2:1), stop=offset+chars*(compressed?1:2)
    check(chars>=0 && stop<=word.length && u32(table,pos+4*i+4)<=500000)
    out.push((compressed?windows:utf16).decode(word.subarray(offset,stop)))
  }
  return out.join('').replace(/\x13[^\x13\x14\x15]*[\x14\x15]/g,'').replace(/[\x07\x0b\x0c]/g,'\n')
}
