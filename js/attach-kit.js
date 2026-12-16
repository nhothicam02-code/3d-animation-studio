/* 📎 Dính đồ vật / nhân vật vào một bộ phận của nhân vật — khối type:'att' trên timeline.
   it = {ch: nhân vật được dính vào, target: id vật đem dính, part, anchor, k, ox,oy,oz, arx,ary,arz} */
import * as THREE from 'three';
const side=(k,n,b)=>[['l'+k,n+' trái',b.map(x=>'left'+x)],['r'+k,n+' phải',b.map(x=>'right'+x)]];
const P=[['head','Đầu',['head']],['neck','Cổ',['neck']],['chest','Ngực',['spine2','upperchest','chest','spine1'],.14],['back','Lưng',['spine2','upperchest','chest','spine1'],-.14],['belly','Bụng',['spine','spine1'],.13],['hips','Hông',['hips','pelvis']],
 ...side('hand','Bàn tay',['hand']),...side('fore','Cẳng tay',['forearm']),...side('arm','Bắp tay',['arm']),...side('thigh','Đùi',['upleg']),...side('shin','Cẳng chân',['leg']),...side('foot','Bàn chân',['foot'])];
export const PARTS=P.map(p=>[p[0],p[1]]);
export const partName=k=>(P.find(p=>p[0]===k)||P[0])[1];
const norm=n=>String(n).toLowerCase().replace(/mixamorig\d*/,'').replace(/[^a-z0-9]/g,'');
/* gọi ngay khi nạp xong nhân vật (còn ở tư thế gốc) để trục lệch / xoay giống nhau trên mọi bộ xương */
export function snapshot(r){r.g.updateMatrixWorld(true);const inv=r.g.getWorldQuaternion(new THREE.Quaternion()).invert();r.bones=new Map();
 r.o.traverse(n=>{const k=norm(n.name);if(n.isBone&&!r.bones.has(k))r.bones.set(k,{n,rest:inv.clone().multiply(n.getWorldQuaternion(new THREE.Quaternion()))})})}
function findBone(r,names){if(!r.bones)return null;for(const c of names)if(r.bones.has(c))return r.bones.get(c);for(const c of names)for(const[k,v]of r.bones)if(c.length>4&&k.endsWith(c))return v;return null}
function center(r){if(r.ctr)return r.ctr;const g=r.g,p=g.position.clone(),q=g.quaternion.clone(),s=g.scale.clone();g.position.set(0,0,0);g.quaternion.identity();g.scale.set(1,1,1);g.updateMatrixWorld(true);
 const b=new THREE.Box3().setFromObject(g);r.ctr=b.isEmpty()?new THREE.Vector3():b.getCenter(new THREE.Vector3());g.position.copy(p);g.quaternion.copy(q);g.scale.copy(s);return r.ctr}
function stick(it,h,c){const def=P.find(p=>p[0]===it.part)||P[0],D=Math.PI/180;h.g.updateMatrixWorld(true);
 const gq=h.g.getWorldQuaternion(new THREE.Quaternion()),hs=h.g.scale.y/(h.fit||1),b=findBone(h,def[2]),pos=new THREE.Vector3(),q=gq.clone();
 if(b){b.n.getWorldPosition(pos);q.multiply(gq.clone().invert().multiply(b.n.getWorldQuaternion(new THREE.Quaternion())).multiply(b.rest.clone().invert()))}
 else h.g.getWorldPosition(pos).y+=hs;
 pos.add(new THREE.Vector3(+it.ox||0,+it.oy||0,(+it.oz||0)+(def[3]||0)*hs).applyQuaternion(q));
 c.g.scale.multiplyScalar(Math.max(.01,+it.k||1));
 c.g.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((+it.arx||0)*D,(+it.ary||0)*D,(+it.arz||0)*D,'YXZ')));
 if(it.anchor!=='pivot')pos.sub(center(c).clone().multiply(c.g.scale).applyQuaternion(c.g.quaternion));
 c.g.position.copy(pos);c.g.updateMatrixWorld(true);c.att=true}
/* đặt lại mọi vật đang dính theo thời điểm tt. Gọi nhiều lần vẫn ra cùng kết quả. */
export function run(s,tt,R,place){const on=new Map();
 for(const tr of s.tracks)for(const it of tr.items)if(it.type==='att'&&tt>=it.start&&tt<it.start+it.dur&&it.ch!==it.target&&R[it.ch]&&R[it.target])on.set(it.target,it);
 const objs=[...s.chars,...(s.props||[])];
 for(const o of objs){const r=R[o.id];if(r&&r.att){r.att=false;place(o)}}
 const done=new Set(),go=id=>{const it=on.get(id);if(!it||done.has(id))return;done.add(id);go(it.ch);const o=objs.find(x=>x.id===id);if(!o)return;place(o);stick(it,R[it.ch],R[id])};
 for(const id of on.keys())go(id)}
