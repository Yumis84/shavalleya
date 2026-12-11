'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import type { Category, Location, PlacedOrder, Product } from '@/lib/types'
import { customerRejectionText, isRejectionCode, type RejectionCode } from '@/lib/rejection-reason'
type CartItem={product:Product;quantity:number}
const ACTIVE_ORDER_KEY='shavalleya:active-order:v1'
const STATUS_LABELS:Record<string,string>={pending:'Ожидает подтверждения',accepted:'Заказ принят',preparing:'Готовится',ready:'Можно забирать',completed:'Выдан',rejected:'Заказ отклонён',cancelled:'Отменён'}
const PUSH_PUBLIC_KEY='BOQzdlkJFHkETbCj68sU508-8nC4hZt_klmeitKnmnFp_G0qQ0r1ZnvOFBUyLbDlwjy9Qyav_VZRuDBe72WoF_o'
const toUint8=(s:string)=>{const p='='.repeat((4-s.length%4)%4),b=(s+p).replace(/-/g,'+').replace(/_/g,'/'),r=atob(b),a=new Uint8Array(r.length);for(let i=0;i<r.length;i++)a[i]=r.charCodeAt(i);return a}
const rub=(n:number)=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB',maximumFractionDigits:0}).format(n)
export default function MenuClient({initialLocation,initialCategories,initialProducts}:{initialLocation:Location;initialCategories:Category[];initialProducts:Product[]}){
 const previousStatus=useRef<string|null>(null)
 const [rejection,setRejection]=useState<{token:string;code:RejectionCode}|null>(null)
 const [notificationsEnabled,setNotificationsEnabled]=useState(false),[location]=useState<Location>(initialLocation),[categories]=useState<Category[]>(initialCategories),[products]=useState<Product[]>(initialProducts),[hasActiveOrder,setHasActiveOrder]=useState(false),[cart,setCart]=useState<CartItem[]>([]),[cartOpen,setCartOpen]=useState(false),[notes,setNotes]=useState(''),[name,setName]=useState(''),[phone,setPhone]=useState(''),[placing,setPlacing]=useState(false),[placed,setPlaced]=useState<PlacedOrder|null>(null),[status,setStatus]=useState<string|null>(null),[error,setError]=useState<string|null>(null)
 useEffect(()=>{try{const saved=localStorage.getItem(ACTIVE_ORDER_KEY);if(saved){const order=JSON.parse(saved) as PlacedOrder;if(order?.public_token&&order?.order_number){setPlaced(order);setStatus(order.status);setHasActiveOrder(true)}}}catch{localStorage.removeItem(ACTIVE_ORDER_KEY);setHasActiveOrder(false)}},[])
 async function notifyStatus(next:string,order:PlacedOrder){if(!('serviceWorker' in navigator)||!('Notification' in window)||Notification.permission!=='granted')return;try{const reg=await navigator.serviceWorker.ready;await reg.showNotification('Шаваллея · заказ №'+order.order_number,{body:STATUS_LABELS[next]||next,tag:'shavalleya-order-'+order.order_number,data:{url:location?'/menu/'+location.slug+'/':'/'}})}catch{}}
 async function enableNotifications(){if(!placed||!('serviceWorker' in navigator)||!('Notification' in window))return;try{const permission=await Notification.requestPermission();if(permission!=='granted'){setNotificationsEnabled(false);return}const reg=await navigator.serviceWorker.register('/sw.js');if(!PUSH_PUBLIC_KEY)throw new Error('PUSH_KEY_MISSING');let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:toUint8(PUSH_PUBLIC_KEY)});const response=await fetch('https://bspktoshbiyhfpmulfek.supabase.co/functions/v1/order-push-subscribe',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({public_token:placed.public_token,subscription:sub.toJSON()})});if(!response.ok)throw new Error('PUSH_SUBSCRIBE_FAILED');setNotificationsEnabled(true)}catch{setNotificationsEnabled(false);setError('Не удалось включить уведомления. Попробуйте ещё раз.')}}
 useEffect(()=>{
  if(!placed)return;
  let active=true,inFlight=false;
  try{localStorage.setItem(ACTIVE_ORDER_KEY,JSON.stringify(placed))}catch{}
  previousStatus.current=status||placed.status;
  const tick=async()=>{
   if(!active||inFlight)return;
   inFlight=true;
   try{
    const {data,error:rpcError}=await supabase.rpc('get_order_status',{p_token:placed.public_token});
    if(!active||rpcError||typeof data?.status!=='string')return;
    const next=data.status;
    setRejection(next==='rejected'?{token:placed.public_token,code:isRejectionCode(data.rejection_reason)?data.rejection_reason:'other'}:null);
    if(previousStatus.current&&next!==previousStatus.current)void notifyStatus(next,placed);
    previousStatus.current=next;
    if(next==='completed'){
     try{localStorage.removeItem(ACTIVE_ORDER_KEY)}catch{}
     setStatus('completed');setPlaced(null);setHasActiveOrder(false);return
    }
    setStatus(next)
   }catch{/* Preserve the last confirmed state on a transient polling failure. */}
   finally{inFlight=false}
  };
  void tick();
  const id=setInterval(()=>void tick(),5000);
  return()=>{active=false;clearInterval(id)}
 },[placed])
 const count=cart.reduce((s,x)=>s+x.quantity,0),total=cart.reduce((s,x)=>s+x.product.price*x.quantity,0)
 const grouped=useMemo(()=>categories.map(c=>({c,items:products.filter(p=>p.category_id===c.id)})).filter(x=>x.items.length),[categories,products])
 function add(p:Product){setCart(v=>{const i=v.findIndex(x=>x.product.id===p.id);return i<0?[...v,{product:p,quantity:1}]:v.map((x,n)=>n===i?{...x,quantity:x.quantity+1}:x)})}
 function dec(i:number){setCart(v=>v.map((x,n)=>n===i?{...x,quantity:x.quantity-1}:x).filter(x=>x.quantity>0))}
 async function place(){if(!location||!cart.length)return;const normalizedPhone=phone.replace(/\D/g,'');if(normalizedPhone.length<10){setError('Укажите номер телефона.');return}setPlacing(true);setError(null);const p_items=cart.map(x=>({product_id:x.product.id,quantity:x.quantity,modifier_ids:[]}));let data:any=null,e:any=null;try{const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),15000);const response=await fetch('https://bspktoshbiyhfpmulfek.supabase.co/functions/v1/place-order',{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({location_id:location.id,items:p_items,customer_name:name||null,customer_phone:phone,notes:notes||null}),signal:controller.signal});clearTimeout(timeout);data=await response.json().catch(()=>null);if(!response.ok)e=new Error(data?.error||`HTTP ${response.status}`)}catch(err){e=err}setPlacing(false);if(e||data?.error){setError('Не удалось оформить заказ. Попробуйте ещё раз.');return}if(!data?.order_id||!data?.public_token){setError('Заказ создан некорректно. Обратитесь к сотруднику.');return}setRejection(null);setPlaced(data as PlacedOrder);setHasActiveOrder(true);try{localStorage.setItem(ACTIVE_ORDER_KEY,JSON.stringify(data))}catch{};setStatus(data.status);setCart([]);setCartOpen(false)}
 if(placed){const currentStatus=status||placed.status;const reason=customerRejectionText(currentStatus,rejection?.token===placed.public_token?rejection.code:null);return <main className="min-h-screen bg-neutral-50 p-6 grid place-items-center"><section className="w-full max-w-md bg-white rounded-3xl p-7 shadow-sm text-center"><div className="text-sm text-neutral-500">Шаваллея</div><h1 className="text-4xl font-black mt-2">№ {placed.order_number}</h1><p className="mt-6 text-xl font-bold">{STATUS_LABELS[currentStatus]||currentStatus}</p>{currentStatus==='rejected'?<p className="text-neutral-600 mt-2" role="status">{reason}</p>:currentStatus!=='cancelled'?<p className="text-neutral-500 mt-2">Покажите номер при получении заказа.</p>:null}<p className="font-bold mt-5">{rub(placed.total)}</p>{error&&<p className="text-red-600 text-sm mt-4">{error}</p>}{!notificationsEnabled&&<button className="mt-6 w-full rounded-2xl bg-black text-white py-3 font-semibold" onClick={enableNotifications}>🔔 Получать уведомления</button>}{notificationsEnabled&&<p className="mt-5 text-sm text-green-700">🔔 Уведомления включены</p>}<button className="mt-4 w-full rounded-2xl border py-3 font-semibold" onClick={()=>setPlaced(null)}>Вернуться в меню</button></section></main>}
 return <main className="min-h-screen bg-neutral-50 pb-28"><header className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b"><div className="max-w-xl mx-auto p-4"><h1 className="text-2xl font-black">Шаваллея</h1><p className="text-sm text-neutral-500">{location.address}</p></div></header>
 {!placed&&hasActiveOrder&&<div className="max-w-xl mx-auto px-4 pt-4"><button onClick={()=>{try{const saved=localStorage.getItem(ACTIVE_ORDER_KEY);if(saved){const order=JSON.parse(saved) as PlacedOrder;setPlaced(order);setStatus(order.status)}}catch{}}} className="w-full rounded-2xl border bg-white px-4 py-3 font-semibold">Текущий заказ</button></div>}<div className="max-w-xl mx-auto p-4">
 {grouped.length===0&&<div className="bg-white rounded-3xl p-8 text-center"><h2 className="font-bold text-lg">Меню готовится</h2><p className="text-neutral-500 mt-2">Скоро здесь появятся позиции.</p></div>}
 {grouped.map(({c,items})=><section key={c.id} className="mb-8"><h2 className="text-xl font-black mb-3">{c.name}</h2><div className="space-y-3">{items.map(p=><button key={p.id} onClick={()=>add(p)} className="w-full text-left bg-white rounded-2xl p-4 shadow-sm flex gap-4 items-center"><div className="w-20 h-20 rounded-xl bg-neutral-100 overflow-hidden shrink-0">{p.image_url?<img src={p.image_url} alt="" className="w-full h-full object-cover"/>:<div className="w-full h-full grid place-items-center text-2xl">🌯</div>}</div><div className="flex-1"><div className="font-bold">{p.name}</div>{p.description&&<div className="text-sm text-neutral-500 mt-1">{p.description}</div>}<div className="font-black mt-2">{rub(p.price)}</div></div><span className="text-2xl">＋</span></button>)}</div></section>)}</div>
  {count>0&&<div className="fixed bottom-4 left-4 right-4 z-30"><button onClick={()=>setCartOpen(true)} className="max-w-xl mx-auto w-full bg-black text-white rounded-2xl px-5 py-4 font-bold flex justify-between shadow-xl"><span>Корзина · {count}</span><span>{rub(total)}</span></button></div>}
 {cartOpen&&<div className="fixed inset-0 z-50 bg-black/40 flex items-end"><div className="bg-white w-full rounded-t-3xl p-6 max-h-[90vh] overflow-auto"><div className="flex justify-between"><h2 className="text-2xl font-black">Ваш заказ</h2><button onClick={()=>setCartOpen(false)}>✕</button></div><div className="mt-5 space-y-4">{cart.map((x,i)=><div key={x.product.id} className="flex justify-between gap-3"><div><div className="font-bold">{x.product.name}</div><div>{rub(x.product.price)}</div></div><div className="flex items-center gap-3"><button onClick={()=>dec(i)} className="border rounded-full w-8 h-8">−</button><b>{x.quantity}</b><button onClick={()=>add(x.product)} className="border rounded-full w-8 h-8">+</button></div></div>)}</div><div className="grid grid-cols-2 gap-3 mt-6"><input value={name} onChange={e=>setName(e.target.value)} placeholder="Имя (необязательно)" className="border rounded-xl p-3"/><input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Телефон *" type="tel" required aria-required="true" className="border rounded-xl p-3"/></div><textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Комментарий к заказу" className="w-full border rounded-xl p-3 mt-3"/>{error&&<p className="text-red-600 text-sm mt-3">{error}</p>}<div className="flex justify-between text-xl font-black mt-5"><span>Итого</span><span>{rub(total)}</span></div><button disabled={placing||!cart.length} onClick={place} className="w-full bg-black text-white rounded-2xl py-4 font-bold mt-5 disabled:opacity-50">{placing?'Оформляем…':'Заказать · оплата при получении'}</button></div></div>}
 </main>
}