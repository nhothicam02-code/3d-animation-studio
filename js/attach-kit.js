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

/* ===== ✨ Hiệu ứng khi dính — hàm thuần theo thời gian (T giây kể từ đầu khối), nên kéo timeline / xuất video đều ra đúng khung hình ===== */
export const EFFECTS=[['none','— Không —'],['shake','Rung lắc mạnh'],['tremble','Run nhẹ'],['twitch','Giật giật'],['wobble','Lắc lư'],['swing','Đung đưa (con lắc)'],['nod','Gật gù'],['turn','Quay trái – phải'],['spin','Xoay tròn (trục đứng)'],['spinx','Lăn tròn (trục ngang)'],['spinz','Quay như đĩa'],['pulse','Phập phồng to – nhỏ'],['heart','Đập như tim'],['jelly','Dẻo (bóp – giãn)'],['pop','Nảy to ra rồi lắng'],['grow','Phình to dần'],['shrink','Nhỏ dần'],['bounce','Nảy lên xuống'],['float','Bồng bềnh'],['drift','Trôi vòng số 8'],['orbit','Quay quanh chỗ dính'],['squash','🌱 Nhún nhảy (nén – giãn từ gốc)'],['sway','🌿 Đung đưa theo gió'],['leaf','🍃 Lá bay (rơi, xoay)']];
const TAU=Math.PI*2,S=Math.sin,E=Math.exp;
const nz=(t,s)=>(S(t*12.9+s*78.2)+S(t*7.3+s*31.7)*.7+S(t*19.1+s*5.3)*.5)/2.2;       // nhiễu mượt, xác định
const hs1=x=>{const v=S(x*127.1+311.7)*43758.5453;return v-Math.floor(v)};              // hash 0..1
const sm=u=>{u=Math.min(1,Math.max(0,u));return u*u*(3-2*u)};
const back=u=>{u=Math.min(1,Math.max(0,u));const c=1.70158,w=u-1;return 1+(c+1)*w*w*w+c*w*w};
function layer(name,t,A,dur,o){const p=o.p,r=o.r,s=o.s;
 switch(name){
 case'shake':p[0]+=.014*A*nz(t*4,1);p[1]+=.014*A*nz(t*4,2);p[2]+=.014*A*nz(t*4,3);r[2]+=.08*A*nz(t*4,4);break;
 case'tremble':p[0]+=.004*A*nz(t*7,5);p[1]+=.004*A*nz(t*7,6);p[2]+=.004*A*nz(t*7,7);r[2]+=.02*A*nz(t*7,8);break;
 case'twitch':{const i=Math.floor(t*7);if(hs1(i)>.45){r[0]+=(hs1(i+.1)-.5)*.7*A;r[2]+=(hs1(i+.2)-.5)*.7*A;p[1]+=(hs1(i+.3)-.5)*.04*A}break}
 case'wobble':r[2]+=.28*A*S(t*TAU*1.2);r[0]+=.14*A*S(t*TAU*.9+1);break;
 case'swing':r[0]+=.65*A*S(t*TAU*.8);break;
 case'nod':r[0]+=.35*A*S(t*TAU*1.5);break;
 case'turn':r[1]+=.6*A*S(t*TAU*.8);break;
 case'spin':r[1]+=t*TAU*.5*A;break;
 case'spinx':r[0]+=t*TAU*.5*A;break;
 case'spinz':r[2]+=t*TAU*.5*A;break;
 case'pulse':{const k=1+.15*A*S(t*TAU*1.2);s[0]*=k;s[1]*=k;s[2]*=k;break}
 case'heart':{const f=(t*1.2)%1,k=1+.25*A*(E(-(((f-.1)/.05)**2))+.7*E(-(((f-.3)/.06)**2)));s[0]*=k;s[1]*=k;s[2]*=k;break}
 case'jelly':{const a=.16*A*S(t*TAU*2.5);s[0]*=1-a*.5;s[1]*=1+a;s[2]*=1-a*.5;break}
 case'pop':{const k=1+.45*A*E(-t*5)*Math.cos(t*18);s[0]*=k;s[1]*=k;s[2]*=k;break}
 case'grow':{const k=1+A*sm(t/Math.max(.1,dur));s[0]*=k;s[1]*=k;s[2]*=k;break}
 case'shrink':{const k=Math.max(.05,1-.7*A*sm(t/Math.max(.1,dur)));s[0]*=k;s[1]*=k;s[2]*=k;break}
 case'bounce':{const b=Math.abs(S(t*TAU*.9));p[1]+=.09*A*b;s[1]*=1-.08*A*(1-b)*(1-b)*(1-b);break}
 case'float':p[1]+=.04*A*S(t*TAU*.5);r[2]+=.06*A*S(t*TAU*.37+1);r[0]+=.05*A*S(t*TAU*.43);break;
 case'drift':p[0]+=.06*A*S(t*TAU*.4);p[1]+=.04*A*S(t*TAU*.8);p[2]+=.03*A*S(t*TAU*.3+1);break;
 case'squash':{const k=S(t*TAU*1.4);s[0]*=1-.09*A*k;s[1]*=1+.18*A*k;s[2]*=1-.09*A*k;break}
 case'sway':{const w=S(t*TAU*.45)+.35*S(t*TAU*1.1+1);r[2]+=.09*A*w;r[0]+=.045*A*S(t*TAU*.33+2);break}
 case'leaf':{const u=(t*.25)%1;p[0]+=.35*A*S(u*TAU*2);p[1]+=1.5*A*(1-u);p[2]+=.2*A*S(u*TAU*1.3+1);r[0]+=.9*S(u*TAU*3);r[1]+=u*TAU;r[2]+=.9*S(u*TAU*2+1);break}
 case'orbit':p[0]+=.16*A*Math.cos(t*TAU*.5);p[2]+=.16*A*S(t*TAU*.5);p[1]+=.03*A*S(t*TAU);break}}
function effects(it,T,off=0){const A=it.fxa==null||it.fxa===''?1:Math.max(0,+it.fxa),F=it.fxspd==null||it.fxspd===''?1:Math.max(0,+it.fxspd),o={p:[0,0,0],r:[0,0,0],s:[1,1,1]},t=T*F,d=+it.dur||1;
 for(const n of[it.fx,it.fx2])if(n&&n!=='none')layer(n,['grow','shrink','pop'].includes(n)?t:t+off,A,d,o);
 const fi=+it.fxin||0,fo=+it.fxout||0;let g=1;                                          // hiện dần / biến mất dần (to từ 0 → 1 có nảy nhẹ)
 if(fi>0&&T<fi)g*=Math.max(.001,back(T/fi));
 if(fo>0&&T>d-fo)g*=Math.max(.001,1-sm((T-(d-fo))/fo));
 o.s=o.s.map(v=>v*g);return o}
function stick(it,h,c,tt){const def=P.find(p=>p[0]===it.part)||P[0],D=Math.PI/180;h.g.updateMatrixWorld(true);
 const gq=h.g.getWorldQuaternion(new THREE.Quaternion()),hs=h.g.scale.y/(h.fit||1),b=findBone(h,def[2]),pos=new THREE.Vector3(),q=gq.clone();
 if(b){b.n.getWorldPosition(pos);q.multiply(gq.clone().invert().multiply(b.n.getWorldQuaternion(new THREE.Quaternion())).multiply(b.rest.clone().invert()))}
 else h.g.getWorldPosition(pos).y+=hs;
 const fx=effects(it,Math.max(0,tt-it.start));
 pos.add(new THREE.Vector3((+it.ox||0)+fx.p[0]*hs,(+it.oy||0)+fx.p[1]*hs,(+it.oz||0)+fx.p[2]*hs+(def[3]||0)*hs).applyQuaternion(q));
 c.g.scale.multiplyScalar(Math.max(.01,+it.k||1)).multiply(new THREE.Vector3(...fx.s));
 c.g.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((+it.arx||0)*D,(+it.ary||0)*D,(+it.arz||0)*D,'YXZ'))).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(fx.r[0],fx.r[1],fx.r[2],'YXZ')));
 if(it.anchor!=='pivot')pos.sub(center(c).clone().multiply(c.g.scale).applyQuaternion(c.g.quaternion));
 c.g.position.copy(pos);c.g.updateMatrixWorld(true);c.att=true}
/* ✨ Chuyển động riêng của nhân vật / đồ vật (không cần dính, không cần xương). Cộng lên trên vị trí mà place() vừa đặt. */
const on_=n=>n&&n!=='none';
function motion(o,r,tt,sceneDur){const st=+o.mfxst||0,len=+o.mfxdur||0;if(tt<st||(len>0&&tt>=st+len))return;
 let h=0;for(const c of String(o.id))h=(h*31+c.charCodeAt(0))%997;          // mỗi vật lệch nhịp một chút
 const fx=effects({fx:o.mfx,fx2:o.mfx2,fxa:o.mfxa,fxspd:o.mfxspd,fxin:o.mfxin,fxout:o.mfxout,dur:len||Math.max(.1,sceneDur-st)},tt-st,h/997*3);
 r.g.position.x+=fx.p[0];r.g.position.y+=fx.p[1];r.g.position.z+=fx.p[2];
 r.g.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(fx.r[0],fx.r[1],fx.r[2],'YXZ')));
 r.g.scale.multiply(new THREE.Vector3(...fx.s));r.g.updateMatrixWorld(true);r.mot=true}
/* đặt lại mọi vật đang dính theo thời điểm tt. Gọi nhiều lần vẫn ra cùng kết quả. */
export function run(s,tt,R,place){const on=new Map();
 for(const tr of s.tracks)for(const it of tr.items)if(it.type==='att'&&tt>=it.start&&tt<it.start+it.dur&&it.ch!==it.target&&R[it.ch]&&R[it.target])on.set(it.target,it);
 const objs=[...s.chars,...(s.props||[])];
 for(const o of objs){const r=R[o.id];if(r&&(r.att||r.mot||on_(o.mfx)||on_(o.mfx2))){r.att=r.mot=false;place(o);if(on_(o.mfx)||on_(o.mfx2))motion(o,r,tt,+s.duration||1)}}
 const done=new Set(),go=id=>{const it=on.get(id);if(!it||done.has(id))return;done.add(id);go(it.ch);const o=objs.find(x=>x.id===id);if(!o)return;place(o);stick(it,R[it.ch],R[id],tt)};
 for(const id of on.keys())go(id)}
