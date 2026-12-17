export type DirectoryFilter = 'ALL'|'CENTRE'|'INDEPENDENT';
export interface DirectoryEntry {id:number;professionalType?:'CENTRE'|'INDEPENDENT';teamSize?:number;}
export function isCentre(entry:DirectoryEntry):boolean{return entry.professionalType==='CENTRE';}
export function publicPath(entry:DirectoryEntry):string{return Number.isSafeInteger(entry.id)&&entry.id>0?(isCentre(entry)?'/centres/':'/barbers/')+entry.id:'/barbers';}
export function matchesDirectoryType(entry:DirectoryEntry,filter:DirectoryFilter):boolean{return filter==='ALL'||(isCentre(entry)?'CENTRE':'INDEPENDENT')===filter;}
export function directoryLabel(entry:DirectoryEntry,arabic=false):string{return isCentre(entry)?(arabic?'مركز تجميل':'Centre de beauté'):'';}
export function escapeDirectoryHtml(value:unknown):string{return String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));}
