import { createRoot } from 'react-dom/client';
import { useCallback, useEffect, useState } from 'react';
import Download from './report.jsx';
import './style.css';

const today = () => new Date().toLocaleDateString('en-CA');
const money = n => Number(n || 0).toLocaleString('en-LK');
const sum = a => a.reduce((t, x) => t + Number(x.amount || 0), 0);
async function api(path, method = 'GET', body) {
  const r = await fetch('/api/' + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('token') }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({ error: 'Cannot reach the server.' }));
  if (r.status === 401 && path !== 'login') { localStorage.clear(); location.reload(); }
  if (!r.ok || d.error) throw new Error(d.error);
  return d;
}
// [key, label, type, options or default]
const SECTIONS = {
  Bookings: { api: 'bookings', date: 'checkIn', fields: [['guest', 'Guest name', 'name'], ['phone', 'Phone', 'tel'], ['nic', 'NIC / passport'],
    ['checkIn', 'Check-in', 'date', today], ['checkOut', 'Check-out', 'date', today], ['count', 'Room count', 'number', 1], ['rooms', 'Rooms', 'cubes', []],
    ['amount', 'Amount (LKR)', 'number'], ['method', 'Payment method', 'radio', ['Cash', 'Bank']], ['paid', 'Payment', 'radio', ['Not paid', 'Paid']],
    ['status', 'Status', 'radio', ['Booked', 'Checked in', 'Checked out', 'Cancelled']]] },
  Laundry: { api: 'laundry', date: 'billDate', add: 'bill', fields: [['billNo', 'Bill no'], ['billDate', 'Bill date', 'date', today], ['pickupDate', 'Pickup date', 'date'],
    ['amount', 'Amount (LKR)', 'number'], ['paid', 'Payment', 'radio', ['Not paid', 'Paid']]] },
  Expenses: { api: 'expenses', date: 'date', add: 'expense', fields: [['date', 'Date', 'date', today], ['category', 'Category', 'radio', ['Food', 'Utilities', 'Salary', 'Repairs', 'Supplies', 'Other']],
    ['details', 'Details'], ['amount', 'Amount (LKR)', 'number'], ['method', 'Paid by', 'radio', ['Cash', 'Bank']]] },
  Inventory: { api: 'inventory', add: 'item', fields: [['item', 'Item'], ['qty', 'Quantity', 'number'], ['unit', 'Unit', 'text', 'pcs'], ['reorder', 'Reorder at', 'number'], ['notes', 'Notes']] },
  Customers: { api: 'customers', add: 'customer', fields: [['name', 'Name'], ['phone', 'Phone', 'tel'], ['nic', 'NIC / passport']] },
  Rooms: { api: 'rooms', add: 'room', fields: [['number', 'Room number'], ['name', 'Room name'], ['colour', 'Colour', 'radio', ['blue', 'gold', 'pink']], ['picture', 'Picture', 'image']] },
};
const REQUIRED = ['billNo', 'amount', 'item', 'name', 'number', 'date', 'billDate'];
const shrink = f => new Promise((ok, no) => { const i = new Image(); i.onload = () => { const s = Math.min(1, 500 / i.width), c = document.createElement('canvas'); c.width = i.width * s; c.height = i.height * s; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', .7)); }; i.onerror = no; i.src = URL.createObjectURL(f); });

function Field({ f: [k, label, type = 'text', opts], v, set, data }) {
  const [open, setOpen] = useState(false);
  const value = v[k] ?? '';
  if (type === 'radio') return <div className="field">{label}<div className="row">{opts.map(o => <label className="chip" key={o}><input type="radio" checked={value === o} onChange={() => set({ [k]: o })} />{o}</label>)}</div></div>;
  if (type === 'cubes') {
    const busy = data.bookings.filter(b => b._id !== v._id && !['Cancelled', 'Checked out'].includes(b.status) &&
      (v.checkIn === b.checkIn || (v.checkIn < b.checkOut && b.checkIn < v.checkOut))).flatMap(b => b.rooms || []);
    const sel = v.rooms || [], n = Number(v.count) || 1;
    return <div className="field" style={{ gridColumn: '1/-1' }}>Tap the rooms ({sel.length} of {n})<div className="row" style={{ marginTop: 8 }}>
      {data.rooms.map(r => { const on = sel.includes(r.number); return <button type="button" key={r._id} aria-pressed={on} disabled={busy.includes(r.number) && !on}
        className={`cube ${r.colour} ${on ? 'sel' : ''}`} onClick={() => set({ rooms: on ? sel.filter(x => x !== r.number) : [...sel, r.number].slice(-n) })}><b>{r.number}</b>{r.name}</button>; })}</div></div>;
  }
  if (type === 'name') {
    const hits = value ? data.customers.filter(c => c.name?.toLowerCase().startsWith(value.toLowerCase())).slice(0, 8) : [];
    return <div className="field"><label>{label}<input required autoComplete="off" value={value} onBlur={() => setOpen(false)} onChange={e => { set({ [k]: e.target.value }); setOpen(true); }} /></label>
      {open && hits.length > 0 && <div className="sug">{hits.map(c => <button type="button" key={c._id} onMouseDown={e => e.preventDefault()} onClick={() => { set({ guest: c.name, phone: c.phone || '', nic: c.nic || '' }); setOpen(false); }}>{c.name}</button>)}</div>}</div>;
  }
  if (type === 'image') return <label>{label}<input type="file" accept="image/*" onChange={async e => e.target.files[0] && set({ [k]: await shrink(e.target.files[0]) })} />{value && <img src={value} alt="" width="120" />}</label>;
  return <label>{label}<input type={type} min={k === 'count' ? 1 : type === 'number' ? 0 : undefined} max={k === 'count' ? 9 : undefined} required={REQUIRED.includes(k)} value={value} onChange={e => set({ [k]: e.target.value })} /></label>;
}

function Section({ title, data, reload, admin }) {
  const s = SECTIONS[title];
  const blank = () => Object.fromEntries(s.fields.map(([k, , t, d]) => [k, t === 'radio' ? d[0] : typeof d === 'function' ? d() : d ?? '']));
  const [form, setForm] = useState(null), [q, setQ] = useState(''), [from, setFrom] = useState(''), [to, setTo] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = p => setForm(x => ({ ...x, ...p, ...(p.count && { rooms: (x.rooms || []).slice(0, Number(p.count)) }) }));
  const canEdit = title !== 'Rooms' || admin;
  const cols = s.fields.filter(f => f[2] !== 'image');
  const laundryRows = title === 'Expenses' ? data.laundry.map(l => ({ _id: l._id, date: l.billDate, category: 'Laundry', details: `Bill ${l.billNo} (${l.paid})`, amount: l.amount, locked: true })) : [];
  const list = [...data[s.api], ...laundryRows].filter(r => (!q || cols.some(([k]) => String(r[k] ?? '').toLowerCase().includes(q.toLowerCase())))
    && (!from || r[s.date] >= from) && (!to || r[s.date] <= to));
  if (s.date) list.sort((a, b) => String(b[s.date]).localeCompare(String(a[s.date])));
  const open = r => { setForm(r); setErr(''); scrollTo(0, 0); };
  const submit = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    const d = { ...form };
    if (title === 'Bookings') d.paidDate = d.paid === 'Paid' ? d.paidDate || today() : '';
    try { await api(s.api + (d._id ? '/' + d._id : ''), d._id ? 'PUT' : 'POST', d); setForm(null); await reload(); } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const remove = async r => { if (confirm('Delete this record? This cannot be undone.')) { try { await api(`${s.api}/${r._id}`, 'DELETE'); await reload(); } catch (x) { setErr(x.message); } } };
  const actions = r => r.locked ? <small>Edit in Laundry</small> : canEdit && <span className="row"><button onClick={() => open({ ...r })}>Edit</button><button className="del" onClick={() => remove(r)}>Delete</button></span>;
  const cube = n => <span key={n} className={'mini ' + (data.rooms.find(r => r.number === n)?.colour || 'blue')}>{n}</span>;
  return <>
    <div className="row between"><h2>{title}</h2>{canEdit && !form && <button className="main" onClick={() => open(blank())}>Add {s.add || 'booking'}</button>}</div>
    {err && <p className="err" role="alert">{err}</p>}
    {form && <form className="box" onSubmit={submit}><div className="grid">{s.fields.map(f => <Field key={f[0]} f={f} v={form} set={set} data={data} />)}</div>
      <p className="row"><button className="main" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" onClick={() => setForm(null)}>Cancel</button></p></form>}
    <div className="box row"><input style={{ maxWidth: 220 }} placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />
      {s.date && <><label>From<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label><label>To<input type="date" value={to} onChange={e => setTo(e.target.value)} /></label></>}
      <Download title={title} head={cols.map(f => f[1])} rows={list.map(r => cols.map(([k]) => Array.isArray(r[k]) ? r[k].join(', ') : r[k] ?? ''))} /></div>
    {title === 'Laundry' && <p><b>Paid: LKR {money(sum(list.filter(x => x.paid === 'Paid')))}</b> &nbsp; <b className="err">Unpaid: LKR {money(sum(list.filter(x => x.paid !== 'Paid')))}</b></p>}
    {title === 'Expenses' && <p><b>Total: LKR {money(sum(list))}</b></p>}
    {!list.length ? <p>No records to show.</p> : title === 'Rooms' ? <div className="grid">{list.map(r => <div className="box room" key={r._id}>{r.picture && <img src={r.picture} alt={r.name} />}<p>{cube(r.number)} <b>{r.name}</b></p>{actions(r)}</div>)}</div>
      : <div className="box scroll"><table><thead><tr>{cols.map(f => <th key={f[0]}>{f[1]}</th>)}<th /></tr></thead>
        <tbody>{list.map(r => <tr key={r._id} className={title === 'Inventory' && Number(r.qty) <= Number(r.reorder) ? 'low' : ''}>{cols.map(([k]) => <td key={k}>{k === 'rooms' ? r.rooms?.map(cube) : r[k]}</td>)}<td>{actions(r)}</td></tr>)}</tbody></table></div>}
  </>;
}

function Summary({ data }) {
  const [mode, setMode] = useState('Daily'), [day, setDay] = useState(today()), [a, setA] = useState(today()), [b, setB] = useState(today());
  const iso = d => d.toISOString().slice(0, 10);
  let from = day, to = day;
  const d = new Date(day + 'T00:00:00Z');
  if (mode === 'Weekly') { d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); from = iso(d); d.setUTCDate(d.getUTCDate() + 6); to = iso(d); }
  if (mode === 'Monthly') { from = day.slice(0, 7) + '-01'; to = iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))); }
  if (mode === 'Yearly') { from = day.slice(0, 4) + '-01-01'; to = day.slice(0, 4) + '-12-31'; }
  if (mode === 'Range') { from = a; to = b; }
  const inR = x => x >= from && x <= to;
  const inc = data.bookings.filter(x => x.paid === 'Paid' && inR(x.paidDate));
  const lau = data.laundry.filter(x => inR(x.billDate)), exp = data.expenses.filter(x => inR(x.date));
  const rows = [['Bookings (by check-in)', data.bookings.filter(x => x.status !== 'Cancelled' && inR(x.checkIn)).length],
    ['Cash income', sum(inc.filter(x => x.method === 'Cash'))], ['Bank income', sum(inc.filter(x => x.method === 'Bank'))], ['Total income', sum(inc)],
    ['Laundry expenses', sum(lau)], ['Other expenses', sum(exp)], ['Total expenses', sum(lau) + sum(exp)],
    ['Profit', sum(inc) - sum(lau) - sum(exp)], ['Unpaid laundry', sum(lau.filter(x => x.paid !== 'Paid'))]];
  const groups = {};
  const add = (date, i, v) => { const key = mode === 'Yearly' ? date.slice(0, 7) : date; (groups[key] ||= [0, 0])[i] += Number(v || 0); };
  inc.forEach(x => add(x.paidDate, 0, x.amount)); lau.forEach(x => add(x.billDate, 1, x.amount)); exp.forEach(x => add(x.date, 1, x.amount));
  const periods = Object.keys(groups).sort(), max = Math.max(1, ...periods.map(k => groups[k][0]));
  return <>
    <h2>Summary</h2>
    <div className="box row">{['Daily', 'Weekly', 'Monthly', 'Yearly', 'Range'].map(m => <label className="chip" key={m}><input type="radio" checked={mode === m} onChange={() => setMode(m)} />{m}</label>)}
      {mode === 'Range' ? <><input type="date" aria-label="From" value={a} onChange={e => setA(e.target.value)} style={{ width: 160 }} /><input type="date" aria-label="To" value={b} onChange={e => setB(e.target.value)} style={{ width: 160 }} /></>
        : <input type="date" aria-label="Date" value={day} onChange={e => setDay(e.target.value || today())} style={{ width: 160 }} />}</div>
    <p>{from} to {to}</p>
    <div className="grid">{rows.map(([k, v]) => <div className="box stat" key={k}>{k}<b>{money(v)}</b></div>)}</div>
    {periods.length > 0 && <div className="box scroll"><table><thead><tr><th>Period</th><th>Income</th><th>Expenses</th><th style={{ width: '50%' }}>Income chart</th></tr></thead>
      <tbody>{periods.map(k => <tr key={k}><td>{k}</td><td>{money(groups[k][0])}</td><td>{money(groups[k][1])}</td><td><div className="bar" style={{ width: groups[k][0] / max * 100 + '%' }} /></td></tr>)}</tbody></table></div>}
    <Download title={`Summary ${from} to ${to}`} head={['Measure', 'Value (LKR)']} rows={[...rows, ...periods.map(k => [k, `Income ${groups[k][0]}, expenses ${groups[k][1]}`])]} />
  </>;
}

function App() {
  const [role, setRole] = useState(localStorage.getItem('token') && localStorage.getItem('role'));
  const [tab, setTab] = useState('Bookings'), [data, setData] = useState(null), [err, setErr] = useState('');
  const reload = useCallback(async () => {
    try { const names = Object.values(SECTIONS).map(s => s.api); const all = await Promise.all(names.map(n => api(n))); setData(Object.fromEntries(names.map((n, i) => [n, all[i]]))); setErr(''); }
    catch (e) { setErr(e.message); }
  }, []);
  useEffect(() => { if (role) reload(); }, [role, tab, reload]);
  const login = async e => {
    e.preventDefault(); const { user, pass } = e.target;
    try { const r = await api('login', 'POST', { user: user.value.trim(), pass: pass.value }); localStorage.setItem('token', r.token); localStorage.setItem('role', r.role); setRole(r.role); setErr(''); }
    catch (x) { setErr(x.message); }
  };
  if (!role) return <form className="box" style={{ maxWidth: 340, margin: '12vh auto' }} onSubmit={login}><h1>Bell-Ru 2027</h1><p>Guest house management</p>
    <label>Username<input name="user" autoCapitalize="none" required /></label><label>Password<input name="pass" type="password" required /></label>
    {err && <p className="err">{err}</p>}<p><button className="main">Sign in</button></p></form>;
  return <>
    <header><div className="top"><span className="brand">Bell-Ru 2027</span><button onClick={() => { localStorage.clear(); setRole(null); setData(null); }}>Sign out</button></div>
      <nav>{[...Object.keys(SECTIONS), 'Summary'].map(t => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</nav></header>
    <main>{err && <p className="err">{err} <button onClick={reload}>Try again</button></p>}
      {!data ? !err && <p>Loading…</p> : tab === 'Summary' ? <Summary data={data} /> : <Section key={tab} title={tab} data={data} reload={reload} admin={role === 'admin'} />}</main>
  </>;
}
createRoot(document.getElementById('root')).render(<App />);
