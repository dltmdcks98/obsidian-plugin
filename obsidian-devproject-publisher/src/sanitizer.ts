import {Styles,Warning,warn,UUID} from './types';
import {OwnedPreviewRaster,RASTER_LIMITS,rasterDataUrl,validateOwnedRaster} from './raster';
const TAGS=new Set('p h1 h2 h3 h4 h5 h6 strong em s del ul ol li blockquote table thead tbody tr th td pre code br hr div span a img input'.split(' '));
const DROP=new Set('script style iframe object embed form meta link base svg math canvas video audio button textarea select template'.split(' '));
const CLASSES=/^(callout(?:-title|-content|-icon)?|language-[a-z0-9-]{1,32}|token|keyword|string|number|comment|punctuation|operator|function|boolean|task-list-item|is-checked)$/;
export function safeLink(s:string):string|null{try{if(s.startsWith('#')&&/^#[a-zA-Z0-9_-]{1,120}$/.test(s))return s;const u=new URL(s);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||/%(?:2f|5c|00)/i.test(u.pathname))return null;return u.href;}catch{return null;}}
// Shared subset of the server's canonical CSS contract. Unsupported declarations
// fall back to intrinsic HTML styles instead of producing rejected drafts.
const PROPERTIES='color background-color font-size font-weight font-style line-height letter-spacing text-align text-decoration white-space overflow-wrap display border-radius max-width vertical-align border-width border-style border-color margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left'.split(' ');
const SIZES=new Set('font-size letter-spacing border-radius max-width width border-width margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left'.split(' '));
const LENGTH=/^(?:0|[0-9]{1,3}(?:\.[0-9]{1,3})?(?:px|em|rem|%))$/;
export function safeStyle(property:string,value:string):boolean{
 if(value.length>100||/[<>\\;{}]|url|expression|var\(|@|!important/i.test(value))return false;
 if(SIZES.has(property))return LENGTH.test(value);
 if(property==='line-height')return value==='normal'||LENGTH.test(value)||/^[0-9]{1,3}(?:\.[0-9]{1,3})?$/.test(value);
 if(/^(color|background-color|border-color)$/.test(property))return /^(?:#[a-f0-9]{3,8}|rgba?\([0-9., %]+\)|transparent|currentcolor)$/i.test(value);
 const allowed:Record<string,RegExp>={'font-weight':/^(normal|bold|[1-9]00)$/,'font-style':/^(normal|italic)$/,'text-align':/^(left|right|center|justify|start|end)$/,'white-space':/^(normal|pre|pre-wrap|pre-line)$/,'overflow-wrap':/^(normal|break-word|anywhere)$/,'vertical-align':/^(baseline|sub|super|text-top|text-bottom|middle|top|bottom)$/,'border-style':/^(none|solid|dashed|dotted|double)$/,'text-decoration':/^(none|underline|line-through)$/,'display':/^(block|inline|inline-block|table|table-row|table-cell)$/};
 return !!allowed[property]?.test(value);
}
const MAX_ELEMENTS=10000,MAX_DEPTH=128,MAX_STYLE_GROUPS=500,MAX_HTML_BYTES=2*1024*1024;
export type SanitizeOptions={assets?:Map<string,string>;computed?:(el:Element)=>CSSStyleDeclaration;warnings?:Warning[]};
export function sanitize(root:HTMLElement,options:SanitizeOptions={}):{html:string;styles:Styles}{
 const inert=new DOMParser().parseFromString('<!doctype html><html><body></body></html>','text/html');const out=inert.createElement('div');const styles:Styles={profileId:'obsidian-static-v1',elements:[]};const ids=new Map<string,string>();const styleGroups=new Map<string,string>();let counter=0;
 const warning=()=>{if(options.warnings&&!options.warnings.some(w=>w.code==='UNSUPPORTED_WIDGET'))options.warnings.push(warn('UNSUPPORTED_WIDGET'));};
 function copy(node:Node,parent:HTMLElement,depth=0){if(depth>MAX_DEPTH)throw new Error('정적 HTML 중첩 제한을 초과했습니다.');if(node.nodeType===3){parent.appendChild(document.createTextNode(node.textContent||''));return;}if(node.nodeType!==1)return;if(++counter>MAX_ELEMENTS)throw new Error('내보낼 요소가 너무 많습니다.');const old=node as HTMLElement;const sourceTag=old.tagName.toLowerCase();const tag=sourceTag==='s'?'del':sourceTag;if(DROP.has(tag)||!TAGS.has(tag)||old.classList.contains('internal-embed')||old.classList.contains('dataview')||old.classList.contains('block-language-dataviewjs')){const p=inert.createElement('span');p.textContent='[지원하지 않는 콘텐츠]';parent.appendChild(p);warning();return;}
 if(tag==='img'){const marker=old.getAttribute('data-dp-marker')||old.getAttribute('src')||'';const asset=options.assets?.get(marker);if(!asset||!UUID.test(asset)){const p=inert.createElement('span');p.textContent='[제외된 이미지]';parent.appendChild(p);warning();return;}const image=inert.createElement('img');image.src='/api/blog/assets/'+asset;image.alt='선택한 이미지';decorate(old,image);parent.appendChild(image);return;}
 if(tag==='input'&&old.getAttribute('type')!=='checkbox'){warning();return;}const el=inert.createElement(tag);if(tag==='input'){el.setAttribute('type','checkbox');el.setAttribute('disabled','');if(old.hasAttribute('checked')||(old as HTMLInputElement).checked)el.setAttribute('checked','');}
 if(tag==='a'){const href=safeLink(old.getAttribute('href')||'');if(href){el.setAttribute('href',href);if(!href.startsWith('#'))el.setAttribute('rel','noopener noreferrer');}}const classes=(old.getAttribute('class')||'').split(/\s+/).filter(c=>CLASSES.test(c)).slice(0,8);if(classes.length)el.className=classes.join(' ');decorate(old,el);for(const child of Array.from(old.childNodes))copy(child,el,depth+1);parent.appendChild(el);}
 function decorate(old:HTMLElement,el:HTMLElement){
  const elementId='export-'+counter;
  if(old.id&&!ids.has(old.id)){ids.set(old.id,elementId);el.id=elementId;}
  const declarations:Record<string,string>={};
  if(options.computed){const style=options.computed(old);for(const property of PROPERTIES){const value=(style.getPropertyValue(property).trim()||(property==='text-decoration'?style.getPropertyValue('text-decoration-line').trim():''));if(safeStyle(property,value))declarations[property]=value;}}
  const tag=el.tagName.toLowerCase();
  if(tag==='table'){declarations['width']='100%';declarations['max-width']='100%';}
  if(tag==='th'||tag==='td'){
   // Native MarkdownIt alignment is generated from the source table syntax.
   const alignment=old.style.getPropertyValue('text-align').trim();
   if(safeStyle('text-align',alignment))declarations['text-align']=alignment;
   if(!declarations['border-style']||declarations['border-style']==='none'||!declarations['border-width']||/^0(?:px)?$/.test(declarations['border-width'])){
    declarations['border-style']='solid';declarations['border-width']='1px';declarations['border-color']='#a0a0a0';
   }
   for(const [side,value] of [['top','6px'],['bottom','6px'],['left','8px'],['right','8px']]){
    const key='padding-'+side;
    if(!declarations[key]||/^0(?:px)?$/.test(declarations[key]))declarations[key]=value;
   }
   if(tag==='th'&&!declarations['font-weight'])declarations['font-weight']='700';
  }
  const key=JSON.stringify(declarations);let group=styleGroups.get(key);
  if(!group){if(styleGroups.size>=MAX_STYLE_GROUPS)throw new Error('서로 다른 스타일이 너무 많습니다.');group=elementId;styleGroups.set(key,group);styles.elements.push({id:group,declarations});}
  el.setAttribute('data-export-id',group);
 }
 for(const node of Array.from(root.childNodes))copy(node,out);
 for(const anchor of Array.from(out.querySelectorAll('a[href^="#"]'))){const mapped=ids.get(anchor.getAttribute('href')!.slice(1));if(mapped)anchor.setAttribute('href','#'+mapped);else anchor.removeAttribute('href');}
 if(new TextEncoder().encode(out.innerHTML).byteLength>MAX_HTML_BYTES)throw new Error('정적 HTML 크기 제한을 초과했습니다.');return {html:out.innerHTML,styles};
}
export async function previewDocument(html:string,styles:Styles,ownedRasters:OwnedPreviewRaster[]=[]):Promise<string>{
 if(!Array.isArray(ownedRasters)||ownedRasters.length>RASTER_LIMITS.maxAssets)throw new Error('typed 미리보기 이미지 입력이 필요합니다.');const rasterInputs=new Map<string,OwnedPreviewRaster>();for(const raster of ownedRasters){if(!raster||typeof raster!=='object'||rasterInputs.has(raster.assetId))throw new Error('중복 이미지 metadata');rasterInputs.set(raster.assetId,raster);}
 if(new TextEncoder().encode(html).byteLength>MAX_HTML_BYTES)throw new Error('정적 HTML 크기 제한을 초과했습니다.');const styleById=new Map(styles.elements.map(item=>[item.id,item.declarations]));const parsed=new DOMParser().parseFromString(html,'text/html');for(const element of Array.from(parsed.querySelectorAll('*'))){for(const attribute of ['srcset','poster','srcdoc','xlink:href','style'])element.removeAttribute(attribute);}for(const element of Array.from(parsed.querySelectorAll('source,picture,video,audio,svg,math')))element.remove();const body=parsed.createElement('div');body.append(...Array.from(parsed.body.childNodes));const assetMarkers=new Map<string,string>();for(const [id] of rasterInputs)assetMarkers.set('/api/blog/assets/'+id,id);const clean=sanitize(body,{assets:assetMarkers,computed:el=>{const declarations=styleById.get(el.getAttribute('data-export-id')||'')||{};return {getPropertyValue:(key:string)=>declarations[key]||''} as CSSStyleDeclaration;}});const result=new DOMParser().parseFromString(clean.html,'text/html');let total=0;const references=new Map<string,number>();for(const image of Array.from(result.querySelectorAll('img'))){const canonical=image.getAttribute('src')||'';image.removeAttribute('src');const match=/^\/api\/blog\/assets\/([0-9a-f-]{36})$/.exec(canonical);if(!match)throw new Error('canonical 이미지 참조가 아닙니다.');const input=rasterInputs.get(match[1]);if(!input)throw new Error('선택 이미지 바이트가 없습니다.');const count=(references.get(match[1])||0)+1;if(count>RASTER_LIMITS.maxReferencesPerAsset)throw new Error('동일 이미지 참조가 너무 많습니다.');references.set(match[1],count);const raster=await validateOwnedRaster(input);total+=raster.size;if(total>RASTER_LIMITS.maxPreviewBytes)throw new Error('미리보기 이미지 합계 제한');image.setAttribute('src',rasterDataUrl(raster));}
 const nonce=crypto.randomUUID().replace(/-/g,'');const css=clean.styles.elements.map(element=>{const declarations=Object.entries(element.declarations).filter(([k,v])=>safeStyle(k,v)).map(([k,v])=>k+':'+v).join(';');return '[data-export-id="'+element.id+'"]{'+declarations+'}';}).join('\n');
 const output='<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data:; style-src &#39;nonce-'+nonce+'&#39;; script-src &#39;none&#39;; connect-src &#39;none&#39;; font-src &#39;none&#39;; object-src &#39;none&#39;; base-uri &#39;none&#39;; form-action &#39;none&#39;; frame-src &#39;none&#39;"><meta name="referrer" content="no-referrer"><style nonce="'+nonce+'">'+css+'</style></head><body>'+result.body.innerHTML+'</body></html>';if(new TextEncoder().encode(output).byteLength>RASTER_LIMITS.maxSrcdocBytes)throw new Error('미리보기 문서 크기 제한');return output;
}
