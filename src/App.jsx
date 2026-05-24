import { useState, useEffect, useRef, useCallback } from 'react'
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'

const DEFAULT_BUDGET = 2000
const CATEGORIES = ['Food', 'Transport', 'Entertainment', 'Shopping', 'Bills', 'Health', 'Other']
const CAT_COLORS  = ['#f97316','#3b82f6','#a855f7','#ec4899','#22c55e','#ef4444','#eab308']
const CAT_ICONS   = ['🍔','🚇','🎬','🛍️','💡','💊','📦']
const BUDGET_KEY  = 'fl_budget_v2'
const TXN_KEY     = 'fl_txns_v2'

const fmt      = n => `£${Number(n).toFixed(2)}`
const monthKey = d => `${d.getFullYear()}-${d.getMonth()}`
const load     = (k, fb) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb } catch { return fb } }
const persist  = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} }

function parseMarkdown(text) {
  return text
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/^[\-\*] (.+)$/gm, '<li>$1</li>')
    .replace(/(<li>[\s\S]*?<\/li>)/g, '<ul>$1</ul>')
    .replace(/<\/ul>\s*<ul>/g, '')
    .replace(/\n\n+/g, '</p><p>')
    .replace(/^(?!<[hul])(.+)/gm, m => m.trim() ? `<p>${m}</p>` : '')
    .replace(/<p><\/p>/g, '')
}

function Toast({ toast }) {
  if (!toast) return null
  const bg = toast.type === 'error' ? '#ef4444' : toast.type === 'warn' ? '#eab308' : '#22c55e'
  return (
    <div style={{
      position:'fixed', top:20, left:'50%', transform:'translateX(-50%)',
      background:bg, color:'#fff', padding:'10px 22px', borderRadius:24,
      fontSize:13, zIndex:9999, whiteSpace:'nowrap',
      boxShadow:'0 8px 32px rgba(0,0,0,0.4)', animation:'toastIn 0.3s ease'
    }}>{toast.msg}</div>
  )
}

function BudgetRing({ pct, overBudget }) {
  const r = 42, circ = 2 * Math.PI * r
  const color = overBudget ? '#ef4444' : pct > 80 ? '#eab308' : '#f97316'
  return (
    <svg width={100} height={100} viewBox="0 0 100 100">
      <circle cx={50} cy={50} r={r} fill="none" stroke="#1e1e2e" strokeWidth={8}/>
      <circle cx={50} cy={50} r={r} fill="none" stroke={color} strokeWidth={8}
        strokeLinecap="round" strokeDasharray={circ}
        strokeDashoffset={circ * (1 - Math.min(pct,100)/100)}
        transform="rotate(-90 50 50)"
        style={{transition:'stroke-dashoffset 1.2s cubic-bezier(.4,0,.2,1), stroke 0.5s'}}
      />
      <text x={50} y={46} textAnchor="middle" fill="#f0ede8" fontSize={15} fontFamily="Syne,sans-serif" fontWeight={800}>{pct.toFixed(0)}%</text>
      <text x={50} y={60} textAnchor="middle" fill="#555" fontSize={9} fontFamily="DM Mono,monospace">USED</text>
    </svg>
  )
}

export default function App() {
  const [view, setView]               = useState('dashboard')
  const [budget, setBudget]           = useState(() => load(BUDGET_KEY, DEFAULT_BUDGET))
  const [transactions, setTxns]       = useState(() => load(TXN_KEY, []))
  const [form, setForm]               = useState({ amount:'', category:'Food', note:'', date: new Date().toISOString().split('T')[0] })
  const [budgetInput, setBudgetInput] = useState('')
  const [editBudget, setEditBudget]   = useState(false)
  const [aiAdvice, setAiAdvice]       = useState('')
  const [aiLoading, setAiLoading]     = useState(false)
  const [toast, setToast]             = useState(null)
  const [filterCat, setFilterCat]     = useState('All')
  const aiRef    = useRef(null)
  const toastTimer = useRef(null)

  const thisMonth  = monthKey(new Date())
  const monthTxns  = transactions.filter(t => t.month === thisMonth)
  const totalSpent = monthTxns.reduce((s,t) => s + t.amount, 0)
  const remaining  = budget - totalSpent
  const pct        = (totalSpent / budget) * 100
  const overBudget = totalSpent > budget
  const dailyAvg   = monthTxns.length ? (totalSpent / new Date().getDate()).toFixed(2) : '0.00'

  const byCategory = CATEGORIES.map((c,i) => ({
    name:c, color:CAT_COLORS[i], icon:CAT_ICONS[i],
    value: monthTxns.filter(t=>t.category===c).reduce((s,t)=>s+t.amount,0)
  })).filter(c => c.value > 0)

  const last6 = (() => {
    const months = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(); d.setMonth(d.getMonth() - i)
      months.push({ label: d.toLocaleString('default',{month:'short'}), spent: transactions.filter(t=>t.month===monthKey(d)).reduce((s,t)=>s+t.amount,0) })
    }
    return months
  })()

  useEffect(() => persist(TXN_KEY, transactions), [transactions])
  useEffect(() => persist(BUDGET_KEY, budget), [budget])

  const showToast = useCallback((msg, type='success') => {
    clearTimeout(toastTimer.current)
    setToast({ msg, type })
    toastTimer.current = setTimeout(() => setToast(null), 3000)
  }, [])

  function addTransaction() {
    const amt = parseFloat(form.amount)
    if (!amt || amt <= 0) return showToast('Enter a valid amount', 'error')
    const txn = { id:Date.now(), amount:amt, category:form.category, note:form.note.trim()||form.category, date:form.date, month:monthKey(new Date(form.date+'T12:00:00')) }
    setTxns(prev => [txn, ...prev])
    setForm(p => ({ ...p, amount:'', note:'' }))
    showToast('Transaction added ✓')
    if (totalSpent + amt > budget) setTimeout(() => showToast(`⚠️ Over budget by ${fmt(totalSpent+amt-budget)}`, 'warn'), 500)
    setView('dashboard')
  }

  function deleteTransaction(id) { setTxns(prev => prev.filter(t => t.id !== id)); showToast('Deleted') }

  function saveBudget() {
    const v = parseFloat(budgetInput)
    if (v > 0) { setBudget(v); setEditBudget(false); setBudgetInput(''); showToast('Budget updated ✓') }
    else showToast('Enter a valid amount', 'error')
  }

  async function getAIAdvice() {
    setAiLoading(true); setAiAdvice('')
    setTimeout(() => aiRef.current?.scrollIntoView({ behavior:'smooth' }), 200)
    const topCats = byCategory.sort((a,b)=>b.value-a.value).slice(0,3).map(c=>`${c.name}: ${fmt(c.value)}`)
    const avgMonthly = (last6.reduce((s,m)=>s+m.spent,0)/6).toFixed(2)
    const prompt = `My financial snapshot:\n- Monthly budget: £${budget}\n- Spent this month: ${fmt(totalSpent)}\n- Remaining: ${fmt(remaining)}\n- Daily average: £${dailyAvg}\n- Top categories: ${topCats.join(', ')||'none'}\n- 6-month avg spend: £${avgMonthly}\n- 21-year-old student in London, entrepreneurial\n\nGive me:\n## Spending Analysis\nBrief, direct assessment.\n\n## Investment Recommendations\n3-4 specific actions with real platform names (InvestEngine, Freetrade, Trading 212, Premium Bonds etc) and exact £ amounts.\n\n## One Cut\nHighest-impact category to reduce and by how much.`
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method:'POST', headers:{'Content-Type':'application/json','anthropic-dangerous-allow-browser':'true'},
        body: JSON.stringify({ model:'claude-sonnet-4-20250514', max_tokens:1000, system:`No-BS financial coach for a young entrepreneur in London. Direct, specific, practical. Use £. Real platform names only.`, messages:[{role:'user',content:prompt}] })
      })
      const data = await res.json()
      setAiAdvice(data.content?.find(b=>b.type==='text')?.text || 'No advice returned.')
    } catch { setAiAdvice('## Error\nCould not load advice. Check connection.') }
    setAiLoading(false)
  }

  const filteredTxns = filterCat === 'All' ? transactions : transactions.filter(t => t.category === filterCat)
  const navItems = [
    { id:'dashboard', icon:'◈', label:'Home' },
    { id:'add',       icon:'＋', label:'Add'  },
    { id:'history',   icon:'≡',  label:'History' },
    { id:'invest',    icon:'▲',  label:'Invest'  },
  ]

  return (
    <div style={{ height:'100%', width:'100%', background:'#0a0a0f', color:'#f0ede8', fontFamily:"'DM Mono','Courier New',monospace", display:'flex', flexDirection:'column', overflow:'hidden', maxWidth:430, margin:'0 auto', position:'relative' }}>
      <style>{`
        @keyframes toastIn { from{opacity:0;transform:translateX(-50%) translateY(-10px)} to{opacity:1;transform:translateX(-50%) translateY(0)} }
        @keyframes fadeUp  { from{opacity:0;transform:translateY(18px)} to{opacity:1;transform:translateY(0)} }
        @keyframes spin    { to{transform:rotate(360deg)} }
        .fade-up { animation:fadeUp 0.35s ease both; }
        .card { background:#13131a; border:1px solid #1e1e2e; border-radius:16px; }
        .btn-primary { background:#f97316; color:#fff; border:none; border-radius:12px; font-family:inherit; cursor:pointer; font-size:14px; font-weight:500; letter-spacing:0.5px; transition:opacity 0.2s,transform 0.1s; }
        .btn-primary:active { opacity:0.8; transform:scale(0.98); }
        .btn-ghost { background:none; border:1px solid #1e1e2e; color:#888; border-radius:10px; font-family:inherit; cursor:pointer; font-size:12px; }
        .nav-btn { background:none; border:none; cursor:pointer; display:flex; flex-direction:column; align-items:center; gap:3px; padding:6px 12px; transition:color 0.2s; font-family:inherit; }
        .input-row { border-bottom:1px solid #1e1e2e; padding-bottom:14px; margin-bottom:14px; }
        .input-row label { display:block; font-size:10px; color:#555; letter-spacing:1px; margin-bottom:6px; }
        .input-row input, .input-row select { width:100%; background:transparent; border:none; color:#f0ede8; font-size:14px; padding:4px 0; }
        .input-row input::placeholder { color:#333; }
        .md-advice h2 { font-family:'Syne',sans-serif; font-size:13px; color:#f97316; margin:18px 0 8px; letter-spacing:1px; text-transform:uppercase; }
        .md-advice p  { font-size:13px; line-height:1.75; color:#c4c0b8; margin-bottom:8px; }
        .md-advice ul { padding-left:16px; margin-bottom:10px; }
        .md-advice li { font-size:13px; line-height:1.8; color:#c4c0b8; }
        .md-advice strong { color:#f0ede8; }
        .scroll-x { display:flex; gap:8px; overflow-x:auto; padding-bottom:4px; }
        .scroll-x::-webkit-scrollbar { display:none; }
        .quick-chip { background:#13131a; border:1px solid #1e1e2e; border-radius:20px; padding:7px 14px; font-size:12px; color:#888; font-family:inherit; cursor:pointer; white-space:nowrap; }
      `}</style>

      <div style={{ padding:'max(env(safe-area-inset-top),16px) 20px 12px', display:'flex', justifyContent:'space-between', alignItems:'center', borderBottom:'1px solid #111', flexShrink:0 }}>
        <div>
          <div style={{ fontFamily:"'Syne',sans-serif", fontSize:22, fontWeight:900, letterSpacing:-0.5 }}>FLOW<span style={{color:'#f97316'}}>.</span></div>
          <div style={{ fontSize:10, color:'#444', marginTop:1, letterSpacing:1 }}>{new Date().toLocaleString('default',{month:'long',year:'numeric'}).toUpperCase()}</div>
        </div>
        <div style={{ textAlign:'right' }}>
          <div style={{ fontSize:10, color:'#444', letterSpacing:1 }}>BUDGET</div>
          <div style={{ fontSize:20, fontWeight:500, color: overBudget?'#ef4444':remaining<budget*0.2?'#eab308':'#22c55e' }}>{fmt(budget)}</div>
        </div>
      </div>

      <div style={{ flex:1, overflowY:'auto', overflowX:'hidden', padding:'16px 20px 12px' }}>
        {view==='dashboard' && (
          <div className="fade-up">
            <div className="card" style={{ padding:20, marginBottom:12, background:'linear-gradient(135deg,#13131a,#161620)', boxShadow:overBudget?'0 0 24px rgba(239,68,68,0.1)':'0 0 24px rgba(249,115,22,0.08)' }}>
              <div style={{ display:'flex', alignItems:'center', gap:16 }}>
                <BudgetRing pct={pct} overBudget={overBudget}/>
                <div style={{ flex:1 }}>
                  <div style={{ fontSize:10, color:'#555', letterSpacing:1 }}>SPENT THIS MONTH</div>
                  <div style={{ fontFamily:"'Syne',sans-serif", fontSize:30, fontWeight:900, lineHeight:1.1, color:overBudget?'#ef4444':'#f0ede8', marginTop:2 }}>{fmt(totalSpent)}</div>
                  <div style={{ display:'flex', gap:16, marginTop:10 }}>
                    <div><div style={{ fontSize:9, color:'#555', letterSpacing:1 }}>LEFT</div><div style={{ fontSize:15, color:remaining<0?'#ef4444':'#22c55e', fontWeight:500 }}>{remaining<0?`-${fmt(Math.abs(remaining))}`:fmt(remaining)}</div></div>
                    <div><div style={{ fontSize:9, color:'#555', letterSpacing:1 }}>DAILY AVG</div><div style={{ fontSize:15, fontWeight:500 }}>£{dailyAvg}</div></div>
                    <div><div style={{ fontSize:9, color:'#555', letterSpacing:1 }}>TXNS</div><div style={{ fontSize:15, fontWeight:500 }}>{monthTxns.length}</div></div>
                  </div>
                </div>
              </div>
              <div style={{ marginTop:16 }}>
                <div style={{ height:4, background:'#1e1e2e', borderRadius:4, overflow:'hidden' }}>
                  <div style={{ height:'100%', borderRadius:4, width:`${Math.min(pct,100)}%`, background:overBudget?'#ef4444':pct>80?'#eab308':'linear-gradient(90deg,#f97316,#fb923c)', transition:'width 1s cubic-bezier(.4,0,.2,1)' }}/>
                </div>
                <div style={{ display:'flex', justifyContent:'space-between', marginTop:5 }}>
                  <span style={{ fontSize:10, color:'#555' }}>£0</span>
                  <span style={{ fontSize:10, color:overBudget?'#ef4444':'#555' }}>{overBudget?`£${(totalSpent-budget).toFixed(2)} over`:`£${remaining.toFixed(2)} left`}</span>
                  <span style={{ fontSize:10, color:'#555' }}>{fmt(budget)}</span>
                </div>
              </div>
              {overBudget && <div style={{ marginTop:12, padding:'10px 14px', background:'rgba(239,68,68,0.08)', border:'1px solid rgba(239,68,68,0.2)', borderRadius:10, fontSize:12, color:'#ef4444' }}>⚠️ You're <strong>{fmt(totalSpent-budget)}</strong> over budget.</div>}
            </div>
            <div className="card" style={{ padding:14, marginBottom:12 }}>
              {editBudget ? (
                <div style={{ display:'flex', gap:8 }}>
                  <input type="number" value={budgetInput} onChange={e=>setBudgetInput(e.target.value)} placeholder="New budget (£)" autoFocus onKeyDown={e=>e.key==='Enter'&&saveBudget()} style={{ flex:1, padding:'9px 12px', background:'#0a0a0f', border:'1px solid #2e2e40', borderRadius:8, fontSize:14, color:'#f0ede8', fontFamily:'inherit' }}/>
                  <button className="btn-primary" onClick={saveBudget} style={{ padding:'9px 18px' }}>Save</button>
                  <button className="btn-ghost" onClick={()=>setEditBudget(false)} style={{ padding:'9px 12px' }}>✕</button>
                </div>
              ) : (
                <button onClick={()=>setEditBudget(true)} style={{ width:'100%', padding:10, background:'none', border:'1px dashed #222', borderRadius:10, fontSize:12, color:'#444', cursor:'pointer', fontFamily:'inherit' }}>
                  ✎ &nbsp;Change Monthly Budget (currently {fmt(budget)})
                </button>
              )}
            </div>
            {byCategory.length > 0 && (
              <div className="card" style={{ padding:20, marginBottom:12 }}>
                <div style={{ fontSize:10, color:'#555', letterSpacing:1, marginBottom:14 }}>BREAKDOWN</div>
                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                  <ResponsiveContainer width={120} height={120}>
                    <PieChart><Pie data={byCategory} cx="50%" cy="50%" innerRadius={36} outerRadius={56} paddingAngle={3} dataKey="value">{byCategory.map((c,i)=><Cell key={i} fill={c.color}/>)}</Pie><Tooltip formatter={v=>fmt(v)} contentStyle={{ background:'#13131a', border:'1px solid #1e1e2e', borderRadius:8, fontSize:11 }}/></PieChart>
                  </ResponsiveContainer>
                  <div style={{ flex:1 }}>
                    {byCategory.sort((a,b)=>b.value-a.value).map((c,i)=>(
                      <div key={i} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:7 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:7 }}><div style={{ width:8,height:8,borderRadius:2,background:c.color }}/><span style={{ fontSize:12, color:'#888' }}>{c.name}</span></div>
                        <span style={{ fontSize:12 }}>{fmt(c.value)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
            <div className="card" style={{ padding:20, marginBottom:12 }}>
              <div style={{ fontSize:10, color:'#555', letterSpacing:1, marginBottom:14 }}>6-MONTH SPEND</div>
              <ResponsiveContainer width="100%" height={110}>
                <BarChart data={last6} barSize={30}><XAxis dataKey="label" tick={{ fontSize:10, fill:'#444' }} axisLine={false} tickLine={false}/><YAxis hide/><Tooltip formatter={v=>fmt(v)} contentStyle={{ background:'#13131a', border:'1px solid #1e1e2e', borderRadius:8, fontSize:11 }}/><Bar dataKey="spent" fill="#f97316" radius={[5,5,0,0]}/></BarChart>
              </ResponsiveContainer>
            </div>
            {monthTxns.length > 0 ? (
              <div className="card" style={{ padding:20 }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
                  <div style={{ fontSize:10, color:'#555', letterSpacing:1 }}>RECENT</div>
                  <button onClick={()=>setView('history')} style={{ background:'none', border:'none', fontSize:11, color:'#f97316', cursor:'pointer', fontFamily:'inherit' }}>View all →</button>
                </div>
                {monthTxns.slice(0,5).map((t,i)=>(
                  <div key={t.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'10px 0', borderBottom:i<4?'1px solid #111':'none' }}>
                    <div style={{ display:'flex', gap:10, alignItems:'center' }}>
                      <div style={{ width:34,height:34,borderRadius:10,background:CAT_COLORS[CATEGORIES.indexOf(t.category)]+'18',display:'flex',alignItems:'center',justifyContent:'center',fontSize:16 }}>{CAT_ICONS[CATEGORIES.indexOf(t.category)]}</div>
                      <div><div style={{ fontSize:13 }}>{t.note}</div><div style={{ fontSize:10, color:'#555', marginTop:1 }}>{t.category} · {t.date}</div></div>
                    </div>
                    <div style={{ color:'#ef4444', fontSize:14, fontWeight:500 }}>-{fmt(t.amount)}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ textAlign:'center', padding:'40px 0', color:'#333' }}>
                <div style={{ fontSize:28, marginBottom:10 }}>◈</div>
                <div style={{ fontSize:13 }}>No transactions this month yet.</div>
                <button className="btn-primary" onClick={()=>setView('add')} style={{ marginTop:16, padding:'10px 24px' }}>Add your first →</button>
              </div>
            )}
          </div>
        )}
        {view==='add' && (
          <div className="fade-up">
            <div style={{ fontFamily:"'Syne',sans-serif", fontSize:20, fontWeight:900, marginBottom:20 }}>ADD EXPENSE</div>
            <div className="card" style={{ padding:20, marginBottom:14 }}>
              <div className="input-row"><label>AMOUNT (£)</label><input type="number" inputMode="decimal" placeholder="0.00" value={form.amount} onChange={e=>setForm(p=>({...p,amount:e.target.value}))} style={{ fontSize:32, fontFamily:"'Syne',sans-serif", fontWeight:800 }} autoFocus/></div>
              <div className="input-row"><label>CATEGORY</label><select value={form.category} onChange={e=>setForm(p=>({...p,category:e.target.value}))}>{CATEGORIES.map(c=><option key={c} value={c}>{CAT_ICONS[CATEGORIES.indexOf(c)]} {c}</option>)}</select></div>
              <div className="input-row"><label>NOTE <span style={{color:'#333'}}>(optional)</span></label><input type="text" placeholder="What was this for?" value={form.note} onChange={e=>setForm(p=>({...p,note:e.target.value}))} onKeyDown={e=>e.key==='Enter'&&addTransaction()}/></div>
              <div className="input-row" style={{ borderBottom:'none', marginBottom:0, paddingBottom:0 }}><label>DATE</label><input type="date" value={form.date} onChange={e=>setForm(p=>({...p,date:e.target.value}))}/></div>
            </div>
            <button className="btn-primary" onClick={addTransaction} style={{ width:'100%', padding:15, fontSize:15, marginBottom:20 }}>ADD TRANSACTION →</button>
            <div style={{ fontSize:10, color:'#555', letterSpacing:1, marginBottom:10 }}>QUICK ADD</div>
            <div className="scroll-x">
              {[['☕ Coffee','4.50','Food'],['🚇 Tube','3.20','Transport'],['🍕 Lunch','12.00','Food'],['🎬 Cinema','14.99','Entertainment'],['🛒 Groceries','45.00','Shopping'],['💊 Pharmacy','8.00','Health'],['📱 Netflix','15.99','Entertainment']].map(([label,amt,cat])=>(
                <button key={label} className="quick-chip" onClick={()=>setForm(p=>({...p,amount:amt,category:cat,note:label.replace(/^[^\s]+ /,'')}))}>
                  {label} · £{amt}
                </button>
              ))}
            </div>
          </div>
        )}
        {view==='history' && (
          <div className="fade-up">
            <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:14 }}>
              <div style={{ fontFamily:"'Syne',sans-serif", fontSize:20, fontWeight:900 }}>HISTORY</div>
              <div style={{ fontSize:11, color:'#555' }}>{transactions.length} total</div>
            </div>
            <div className="scroll-x" style={{ marginBottom:14 }}>
              {['All',...CATEGORIES].map(c=>(
                <button key={c} onClick={()=>setFilterCat(c)} style={{ padding:'6px 14px', borderRadius:20, border:'none', cursor:'pointer', fontSize:12, fontFamily:'inherit', whiteSpace:'nowrap', background:filterCat===c?'#f97316':'#13131a', color:filterCat===c?'#fff':'#888', transition:'background 0.2s' }}>
                  {c==='All'?'All':`${CAT_ICONS[CATEGORIES.indexOf(c)]} ${c}`}
                </button>
              ))}
            </div>
            {filteredTxns.length === 0 ? (
              <div style={{ textAlign:'center', padding:'50px 0', color:'#333', fontSize:13 }}>No transactions found</div>
            ) : (
              <div className="card" style={{ overflow:'hidden' }}>
                {filteredTxns.map((t,i)=>(
                  <div key={t.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'12px 16px', borderBottom:i<filteredTxns.length-1?'1px solid #111':'none' }}>
                    <div style={{ display:'flex', gap:10, alignItems:'center', flex:1, minWidth:0 }}>
                      <div style={{ width:36,height:36,borderRadius:10,background:CAT_COLORS[CATEGORIES.indexOf(t.category)]+'18',display:'flex',alignItems:'center',justifyContent:'center',fontSize:16,flexShrink:0 }}>{CAT_ICONS[CATEGORIES.indexOf(t.category)]}</div>
                      <div style={{ flex:1, minWidth:0 }}><div style={{ fontSize:13, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{t.note}</div><div style={{ fontSize:10, color:'#555', marginTop:1 }}>{t.category} · {t.date}</div></div>
                    </div>
                    <div style={{ display:'flex', gap:10, alignItems:'center', flexShrink:0, marginLeft:8 }}>
                      <div style={{ color:'#ef4444', fontSize:14, fontWeight:500 }}>-{fmt(t.amount)}</div>
                      <button onClick={()=>deleteTransaction(t.id)} style={{ background:'none', border:'none', color:'#2e2e40', fontSize:16, cursor:'pointer', padding:'2px 4px' }}>✕</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {view==='invest' && (
          <div className="fade-up">
            <div style={{ fontFamily:"'Syne',sans-serif", fontSize:20, fontWeight:900, marginBottom:4 }}>INVEST</div>
            <div style={{ fontSize:11, color:'#555', marginBottom:18 }}>AI advice based on your real numbers</div>
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10, marginBottom:14 }}>
              {[{label:'MONTHLY BUDGET',val:fmt(budget)},{label:'SPENT',val:fmt(totalSpent),col:overBudget?'#ef4444':'#f0ede8'},{label:'AVAILABLE TO INVEST',val:fmt(Math.max(remaining,0)),col:'#22c55e'},{label:'DAILY AVERAGE',val:`£${dailyAvg}`}].map(({label,val,col})=>(
                <div key={label} className="card" style={{ padding:16 }}>
                  <div style={{ fontSize:9, color:'#555', letterSpacing:1, marginBottom:6 }}>{label}</div>
                  <div style={{ fontSize:17, fontWeight:500, color:col||'#f0ede8' }}>{val}</div>
                </div>
              ))}
            </div>
            <button className="btn-primary" onClick={getAIAdvice} disabled={aiLoading} style={{ width:'100%', padding:15, background:aiLoading?'#1e1e2e':'linear-gradient(135deg,#f97316,#ea580c)', color:aiLoading?'#555':'#fff', marginBottom:20, fontSize:15 }}>
              {aiLoading?'▲ ANALYSING YOUR FINANCES...':'▲ GET INVESTMENT ADVICE'}
            </button>
            {aiLoading && <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:16, padding:'24px 0' }}><div style={{ width:32,height:32,border:'2px solid #1e1e2e',borderTopColor:'#f97316',borderRadius:'50%',animation:'spin 0.8s linear infinite' }}/><div style={{ fontSize:12, color:'#555' }}>Crunching your numbers...</div></div>}
            {aiAdvice && !aiLoading && (
              <div ref={aiRef} className="card" style={{ padding:20 }}>
                <div style={{ fontSize:10, color:'#f97316', letterSpacing:1, marginBottom:14 }}>◈ AI FINANCIAL COACH</div>
                <div className="md-advice" dangerouslySetInnerHTML={{ __html:parseMarkdown(aiAdvice) }}/>
                <button className="btn-ghost" onClick={getAIAdvice} style={{ width:'100%', marginTop:16, padding:10, fontSize:12 }}>↺ Refresh advice</button>
              </div>
            )}
          </div>
        )}
      </div>

      <div style={{ background:'rgba(10,10,15,0.97)', backdropFilter:'blur(20px)', borderTop:'1px solid #111', display:'flex', justifyContent:'space-around', paddingBottom:'env(safe-area-inset-bottom,8px)', paddingTop:4, flexShrink:0 }}>
        {navItems.map(({id,icon,label})=>(
          <button key={id} className="nav-btn" onClick={()=>setView(id)} style={{ color:view===id?'#f97316':'#333' }}>
            <div style={{ fontSize:20, lineHeight:1, transition:'transform 0.2s', transform:view===id?'scale(1.2)':'scale(1)' }}>{icon}</div>
            <div style={{ fontSize:9, letterSpacing:1, fontWeight:500 }}>{label.toUpperCase()}</div>
          </button>
        ))}
      </div>

      <Toast toast={toast}/>
    </div>
  )
}
