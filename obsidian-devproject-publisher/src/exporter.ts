import {App,Component,MarkdownRenderer,TFile} from 'obsidian';
import MarkdownIt from 'markdown-it';
import {sanitize,safeStyle} from './sanitizer';
import {sha256,Warning,warn} from './types';
import {inspectRasterHeader,RasterMetadata} from './raster';
const IMAGE=/\.(png|jpe?g|gif|webp)$/i;
const LANGUAGES=new Set('text txt plaintext js javascript ts typescript json css html xml bash sh python py java c cpp cs go rust sql yaml yml toml md markdown'.split(' '));
const md=new MarkdownIt({html:false,linkify:false,typographer:false});
function escaped(s:string){return md.utils.escapeHtml(s);}
export type Attachment={key:string;file:TFile;fingerprint:string};
export type Prepared={renderInput:string;warnings:Warning[];attachments:Attachment[]};
export function prepare(app:App,file:TFile,source:string,selected:Set<string>=new Set()):Prepared{
 if(source.length>1024*1024)throw new Error('노트 크기 제한을 초과했습니다.');const warnings:Warning[]=[];const attachments:Attachment[]=[];const emit=(code:string)=>{if(!warnings.some(w=>w.code===code))warnings.push(warn(code));};
 // Frontmatter and Obsidian-specific constructs are removed BEFORE any postprocessor runs.
 let text=source.replace(/^\uFEFF?/,'').replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/,'');
 text=text.replace(/<%[\s\S]*?%>/g,()=>{emit('UNSUPPORTED_WIDGET');return '[지원하지 않는 콘텐츠]';});
 text=text.replace(/!?\[\[([^\]\n]+)\]\]/g,(whole,inner:string)=>{const target=inner.split('|')[0].split('#')[0];if(whole.startsWith('!'))return image(target);emit('PRIVATE_CONTENT_BLOCKED');return '[비공개 링크]';});
 // HTML blocks/tags and inline math never reach the native renderer as authored HTML.
 text=text.replace(/<(script|style|iframe|svg|math|object|embed|form|video|audio|canvas)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,()=>{emit('UNSUPPORTED_WIDGET');return '[지원하지 않는 콘텐츠]';});
 text=text.replace(/<[^>]*>/g,()=>{emit('PRIVATE_CONTENT_BLOCKED');return '[HTML 제외]';});
 text=text.replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g,()=>{emit('UNSUPPORTED_WIDGET');return '[수식 제외]';});
 text=text.replace(/(?:Bearer|BlogGrant)\s+[A-Za-z0-9._-]+|(?:api[_-]?key|token|password|secret)\s*[:=]\s*[^\s]+/gi,'[비밀 값 제외]');
 function image(target:string){if(/^(?:[a-z][a-z0-9+.-]*:|\/|\\|#)|(?:^|\/)\.\.(?:\/|$)/i.test(target)){emit('IMAGE_NOT_SELECTED');return '[이미지 제외]';}const dest=app.metadataCache.getFirstLinkpathDest(target,file.path);if(!(dest instanceof TFile)||!IMAGE.test(dest.path)||app.vault.getAbstractFileByPath(dest.path)!==dest){emit('IMAGE_NOT_SELECTED');return '[이미지 제외]';}if(!selected.has(dest.path)){if(!attachments.some(a=>a.file===dest))attachments.push({key:'attachment-'+attachments.length,file:dest,fingerprint:dest.stat.mtime+':'+dest.stat.size});emit('IMAGE_NOT_SELECTED');return '[이미지 선택 필요]';}let a=attachments.find(a=>a.file===dest);if(!a){a={key:'attachment-'+attachments.length,file:dest,fingerprint:dest.stat.mtime+':'+dest.stat.size};attachments.push(a);}return '![선택한 이미지](https://attachment.invalid/'+a.key+')';}
 const tokens=md.parse(text,{});const headingIds=new Map<string,string>();let headingNumber=0;for(let i=0;i<tokens.length;i++){if(tokens[i].type==='heading_open'){const label=tokens[i+1]?.content||'';const id='heading-'+(++headingNumber);tokens[i].attrSet('id',id);headingIds.set(label.toLowerCase().trim().replace(/\s+/g,'-'),id);}}
 function visit(list:any[]){for(const token of list){if(token.type==='fence'){const lang=token.info.trim().split(/\s/)[0].toLowerCase();if(!LANGUAGES.has(lang)&&lang!==''){token.type='html_block';token.content='<p>[지원하지 않는 콘텐츠]</p>';token.children=null;emit('UNSUPPORTED_WIDGET');}else token.info=lang;}if(token.type==='image'){const src=token.attrGet('src')||'';if(src.startsWith('https://attachment.invalid/'))continue;const replacement=image(src);const sub=md.parseInline(replacement,{})[0].children;if(sub?.[0]?.type==='image'){token.attrs=sub[0].attrs;token.children=sub[0].children;token.content='선택한 이미지';}else{token.type='text';token.content='[이미지 제외]';token.attrs=null;token.children=null;}}if(token.type==='link_open'){const link=token.attrGet('href')||'';if(link.startsWith('#')){let anchor='';try{anchor=decodeURIComponent(link.slice(1)).toLowerCase().trim().replace(/\s+/g,'-');}catch{}const target=headingIds.get(anchor);token.attrs=target?[["href","#"+target]]:[];continue;}try{const u=new URL(link);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)token.attrs=[];}catch{if(!/^#[a-zA-Z0-9_-]{1,120}$/.test(link))token.attrs=[];}}if(token.type==='html_block'||token.type==='html_inline'){// only our generated placeholder HTML is allowed
 if(token.content!=='<p>[지원하지 않는 콘텐츠]</p>'){token.type='text';token.content='[HTML 제외]';emit('PRIVATE_CONTENT_BLOCKED');}}
 if(token.children)visit(token.children);}}
 visit(tokens);let renderInput=md.renderer.render(tokens,md.options,{});
 renderInput=renderInput.replace(/<li>(\s*<p>)?\[([ xX])\][ \t]/g,(_,paragraph:string|undefined,checked:string)=>'<li class="task-list-item">'+(paragraph||'')+'<input type="checkbox" disabled'+(checked!==' '?' checked':'')+'> ');
 renderInput=renderInput.replace(/<blockquote>\s*<p>\[!([a-zA-Z]+)\]([^\n<]*)(?:\n([^<]*))?<\/p>/g,(_,kind:string,label:string,body:string)=>'<blockquote class="callout"><p class="callout-title">'+(label.trim()||kind)+'</p>'+(body?'<p class="callout-content">'+body+'</p>':''));
 renderInput=renderInput.replace(/src="https:\/\/attachment\.invalid\/(attachment-[0-9]+)"/g,'data-dp-marker="$1"');
 return {renderInput,warnings,attachments};
}
export function mediaType(bytes:ArrayBuffer):string{return inspectRasterHeader(bytes).mediaType;}
export async function readSelected(app:App,attachment:Attachment):Promise<{bytes:ArrayBuffer}&RasterMetadata>{const f=attachment.file;if(app.vault.getAbstractFileByPath(f.path)!==f||attachment.fingerprint!==f.stat.mtime+':'+f.stat.size)throw new Error('첨부파일이 변경되었습니다.');if(!IMAGE.test(f.path)||f.stat.size>10*1024*1024)throw new Error('첨부파일 제한을 초과했습니다.');
 // FileSystemAdapter stat follows symlinks on desktop. Realpath containment is required there.
 const adapter=app.vault.adapter as any;if(typeof adapter.getBasePath==='function'){const requireNode=(globalThis as any).require;if(!requireNode)throw new Error('로컬 파일 경계 확인 기능이 필요합니다.');const fs=requireNode('fs');const path=requireNode('path');const base=fs.realpathSync(adapter.getBasePath());const absolute=path.join(base,f.path);let current=base;for(const part of f.path.split('/')){if(!part||part==='.'||part==='..')throw new Error('잘못된 첨부 경로');current=path.join(current,part);if(fs.lstatSync(current).isSymbolicLink())throw new Error('심볼릭 링크는 내보낼 수 없습니다.');}const real=fs.realpathSync(absolute);if(!real.startsWith(base+path.sep)||!fs.statSync(real).isFile())throw new Error('Vault 밖 첨부파일은 제외됩니다.');}
 else {const stat=await adapter.stat(f.path);if(!stat||stat.type!=='file'||stat.size!==f.stat.size)throw new Error('첨부파일 경계 확인 실패');}
 const bytes=await app.vault.readBinary(f);if(bytes.byteLength!==f.stat.size||attachment.fingerprint!==f.stat.mtime+':'+f.stat.size||app.vault.getAbstractFileByPath(f.path)!==f)throw new Error('첨부파일이 변경되었습니다.');const header=inspectRasterHeader(bytes),type=header.mediaType;const ext=f.extension.toLowerCase();if((type==='image/png'&&ext!=='png')||(type==='image/jpeg'&&!['jpg','jpeg'].includes(ext))||(type==='image/gif'&&ext!=='gif')||(type==='image/webp'&&ext!=='webp'))throw new Error('첨부파일 확장자와 바이트 형식이 다릅니다.');if(typeof createImageBitmap!=='function')throw new Error('안전한 이미지 decode 기능이 필요합니다.');const bitmap=await createImageBitmap(new Blob([bytes],{type}));try{if(bitmap.width!==header.width||bitmap.height!==header.height)throw new Error('이미지 decode dimensions가 일치하지 않습니다.');}finally{bitmap.close();}return {bytes,sha256:await sha256(bytes),mediaType:type,size:bytes.byteLength};}
export async function renderSnapshot(app:App,file:TFile,source:string,selected:Set<string>,assetIds:Map<string,string>=new Map(),timeout=5000){
 const prepared=prepare(app,file,source,selected);const component=new Component();const container=document.createElement('div');container.className='markdown-preview-view markdown-rendered';container.style.cssText='position:absolute;left:-100000px;top:0;width:800px;pointer-events:none;';container.setAttribute('aria-hidden','true');document.body.appendChild(container);component.load();let timer:ReturnType<typeof setTimeout>|undefined;let observer:MutationObserver|undefined;
 try {await Promise.race([MarkdownRenderer.render(app,prepared.renderInput,container,file.path,component),new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('렌더링 시간 제한: 다시 미리보기를 만드세요.')),timeout);})]);if(timer)clearTimeout(timer);await new Promise<void>((resolve,reject)=>{let quiet:ReturnType<typeof setTimeout>;const bound=setTimeout(()=>{clearTimeout(quiet);reject(new Error('동적 렌더링이 안정되지 않았습니다.'));},500);const settle=()=>{clearTimeout(quiet);quiet=setTimeout(()=>{clearTimeout(bound);resolve();},60);};observer=new MutationObserver(settle);observer.observe(container,{childList:true,subtree:true,attributes:true,characterData:true});settle();});const markers=new Map<string,string>();for(const a of prepared.attachments){const id=assetIds.get(a.file.path);if(id)markers.set(a.key,id);}const result=sanitize(container,{assets:markers,computed:el=>getComputedStyle(el),warnings:prepared.warnings});
 // The computed text colors belong to the current Obsidian theme. Keep a safe,
 // explicit surface with the exported HTML so the reader does not render light
 // text against its default white iframe. No theme stylesheet is exported.
 const style=getComputedStyle(container);const foreground=style.color.trim();
 const backgroundCandidates=[style.backgroundColor.trim(),style.getPropertyValue('--background-primary').trim(),getComputedStyle(document.body).backgroundColor.trim()];
 const opaque=(value:string)=>safeStyle('background-color',value)&&(/^(?:#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\()/i.test(value)&&!value.startsWith('rgba('));
 const dark=document.body.classList.contains('theme-dark')||document.documentElement.classList.contains('theme-dark');
 const background=backgroundCandidates.find(opaque)||(dark?'#202124':'#ffffff');
 // CSS is still checked by the existing client and server allowlists.
 const surface:Record<string,string>={'background-color':background,'color':safeStyle('color',foreground)?foreground:(dark?'#eeeeee':'#202124'),'padding-top':'16px','padding-right':'16px','padding-bottom':'16px','padding-left':'16px','max-width':'100%'};
 if(result.styles.elements.length>=500)throw new Error('서로 다른 스타일이 너무 많습니다.');
 result.styles.elements.push({id:'export-surface',declarations:surface});
 result.html='<div data-export-id="export-surface">'+result.html+'</div>';
 if(new TextEncoder().encode(result.html).byteLength>2*1024*1024)throw new Error('정적 HTML 크기 제한을 초과했습니다.');
 return {...result,prepared};}
 finally{if(timer)clearTimeout(timer);observer?.disconnect();component.unload();container.remove();}
}
