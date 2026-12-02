import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BadgeCheck, Boxes, ClipboardCheck, Download, FilePlus2, LayoutDashboard, LogIn, LogOut, Plus, RefreshCw, Search, Settings2, ShieldCheck, Wrench } from 'lucide-react';
import './styles.css';
import formisLogoBlue from './assets/formis-logo-blue.png';
import instrumentKitBlue from './assets/instrument-kit-blue.png';

const API = import.meta.env.DEV
  ? (import.meta.env.VITE_API_URL || 'http://localhost:3333/api')
  : '/api';

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    method: options.method || 'GET',
    headers: { ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}), ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Nao foi possivel concluir esta operacao.');
  return data;
}

const formatDate = (value) => value ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(value)) : '-';

function Brand({ compact = false }) {
  return <div className={`brand ${compact ? 'brand-compact' : ''}`}><img className="brand-logo" src={formisLogoBlue} alt="Formis Instrumentos de Medicao" /></div>;
}

function Field({ label, children, ...props }) {
  return <label className="field"><span>{label}</span>{children || <input {...props} />}</label>;
}

function Access({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key, value) => setForm({ ...form, [key]: value });
  const submit = async (event) => {
    event.preventDefault(); setBusy(true); setError('');
    try { onLogin(await api(mode === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body: form })); }
    catch (reason) { setError(reason.message); } finally { setBusy(false); }
  };
  return <main className="access-page"><section className="access-visual"><div className="visual-copy"><span className="eyebrow">LABORATORIO DIGITAL</span><h1>Controle tecnico que acompanha cada instrumento.</h1><p>Certificados rastreaveis ligados a ordem de servico e acessiveis sempre que forem necessarios.</p></div><img src={instrumentKitBlue} alt="Kit de instrumentos Formis" /><span className="visual-foot">FORMIS CERTIFICA</span></section><section className="access-form-wrap"><form className="access-form" onSubmit={submit}><div className="login-brand"><Brand compact /></div><div className="access-heading"><span className="eyebrow">PORTAL DE CERTIFICADOS</span><h2>{mode === 'login' ? 'Acesse sua area' : 'Crie sua conta'}</h2><p>{mode === 'login' ? 'Use seus dados de acesso para continuar.' : 'Use o mesmo e-mail cadastrado no Bling.'}</p></div>{mode === 'register' && <Field label="Nome completo" value={form.name} onChange={(e) => set('name', e.target.value)} required />}<Field label="E-mail" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} required /><Field label="Senha" type="password" minLength="8" value={form.password} onChange={(e) => set('password', e.target.value)} required />{error && <p className="form-error">{error}</p>}<button className="button primary full" disabled={busy}>{busy ? 'Aguarde...' : mode === 'login' ? 'Entrar no portal' : 'Criar conta'} <LogIn size={17} /></button><button className="text-button" type="button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>{mode === 'login' ? 'Primeiro acesso? Criar conta' : 'Ja tenho uma conta'}</button></form></section></main>;
}

function CertificateTable({ certificates, token, error }) {
  const download = async (certificate) => {
    try {
      const response = await fetch(`${API}/certificates/${certificate._id}/pdf`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('Nao foi possivel gerar o PDF.');
      const link = document.createElement('a'); link.href = URL.createObjectURL(await response.blob()); link.download = `${certificate.certificateNumber}.pdf`; link.click(); URL.revokeObjectURL(link.href);
    } catch (reason) { error(reason.message); }
  };
  if (!certificates.length) return <div className="empty"><BadgeCheck size={27} /><p>Nenhum certificado disponivel ainda.</p></div>;
  return <div className="table-wrap"><table><thead><tr><th>Certificado</th><th>Equipamento</th><th>OS</th><th>Emissao</th><th></th></tr></thead><tbody>{certificates.map((certificate) => <tr key={certificate._id}><td><strong>{certificate.certificateNumber}</strong><small>{certificate.customer?.legalName}</small></td><td>{certificate.equipment?.modelCode}<small>{certificate.equipment?.serialNumber || 'Sem serie'}</small></td><td>{certificate.serviceOrder?.number}</td><td>{formatDate(certificate.issuedAt)}</td><td><button title="Baixar certificado PDF" className="icon-button" onClick={() => download(certificate)}><Download size={18} /></button></td></tr>)}</tbody></table></div>;
}

function Dashboard({ data, user, token, error }) {
  const Stat = ({ label, value, icon: Icon, color }) => <article className="stat"><div className={`stat-icon ${color}`}><Icon size={20} /></div><div><span>{label}</span><strong>{value}</strong></div></article>;
  return <><div className="page-title"><div><span className="eyebrow">{user.role === 'ADMIN' ? 'LABORATORIO' : 'AREA DO CLIENTE'}</span><h1>Ola, {user.name.split(' ')[0]}.</h1></div><span className="status"><i></i>Portal online</span></div><section className="stats-grid"><Stat label="Certificados emitidos" value={data.certificates ?? '-'} icon={BadgeCheck} color="cyan" />{user.role === 'ADMIN' ? <><Stat label="Modelos ativos" value={data.templates ?? '-'} icon={Boxes} color="red" /><Stat label="OS em base" value={data.orders ?? '-'} icon={ClipboardCheck} color="gold" /></> : <Stat label="Documentos prontos" value={data.certificates ?? '-'} icon={ShieldCheck} color="cyan" />}</section><section className="content-section"><div className="section-title"><div><h2>Certificados recentes</h2><p>Documentos emitidos e disponiveis no portal.</p></div></div><CertificateTable certificates={data.recent || []} token={token} error={error} /></section></>;
}

function BarometerMeasurements({ value, config, onChange }) {
  const rows = value.points || config.points.map((point) => ({ point }));
  const update = (index, key, nextValue) => onChange({ ...value, points: rows.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: nextValue } : row) });
  const columns = [{ key: 'referenceLoading', label: 'VC carga' }, { key: 'readingLoading', label: 'VM carga' }, { key: 'errorLoading', label: 'Erro carga' }, { key: 'uncertaintyLoading', label: 'Incerteza carga' }, { key: 'referenceUnloading', label: 'VC descarga' }, { key: 'readingUnloading', label: 'VM descarga' }, { key: 'errorUnloading', label: 'Erro descarga' }, { key: 'uncertaintyUnloading', label: 'Incerteza descarga' }];
  return <div className="barometer-table-wrap"><div className="barometer-heading"><strong>Resultados da calibracao</strong><span>{config.indicationRange} | Faixa calibrada: {config.calibratedRange}</span></div><table className="barometer-table"><thead><tr><th>Ponto (hPa)</th>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={row.point}><th>{row.point}</th>{columns.map((column) => <td key={column.key}><input value={row[column.key] || ''} onChange={(event) => update(index, column.key, event.target.value)} required={column.key.includes('reading')} /></td>)}</tr>)}</tbody></table></div>;
}

function GasDetectorMeasurements({ fields, value, onChange }) {
  const gases = [{ key: 'co', label: 'CO', unit: 'ppm' }, { key: 'o2', label: 'O2', unit: '%vol' }, { key: 'lel', label: 'LEL', unit: '%LEL' }, { key: 'h2s', label: 'H2S', unit: 'ppm' }].filter((gas) => fields.some((field) => field.key.startsWith(gas.key)));
  const gasKeys = new Set(gases.flatMap(({ key }) => [`${key}ConventionalValue`, `${key}IndicatedValue`, `${key}Error`, `${key}Uncertainty`]));
  const commonFields = fields.filter((field) => !gasKeys.has(field.key));
  const fieldFor = (key) => fields.find((field) => field.key === key) || { label: key };
  const update = (key, event) => onChange({ ...value, [key]: event.target.value });
  return <><div className="measurement-grid">{commonFields.map((field) => <Field key={field.key} label={`${field.label}${field.unit ? ` (${field.unit})` : ''}`} value={value[field.key] || ''} onChange={(event) => update(field.key, event)} required={field.required} />)}</div><div className="gas-table-wrap"><div className="barometer-heading"><strong>Resultados por gas</strong><span>Preencha conforme a planilha de calibração</span></div><table className="gas-table"><thead><tr><th>Gás</th><th>Valor convencional</th><th>Valor indicado</th><th>Erro</th><th>Incerteza</th></tr></thead><tbody>{gases.map((gas) => <tr key={gas.key}><th>{gas.label} <small>{gas.unit}</small></th>{['ConventionalValue', 'IndicatedValue', 'Error', 'Uncertainty'].map((suffix) => { const key = `${gas.key}${suffix}`; const field = fieldFor(key); return <td key={key}><input aria-label={`${gas.label} ${field.label}`} value={value[key] || ''} onChange={(event) => update(key, event)} required={field.required} /></td>; })}</tr>)}</tbody></table></div></>;
}

function CertificateCreator({ token, refresh, error, notice }) {
  const [number, setNumber] = useState(''); const [data, setData] = useState(null); const [measurements, setMeasurements] = useState({}); const [notes, setNotes] = useState(''); const [orderEdits, setOrderEdits] = useState({}); const [busy, setBusy] = useState(false);
  const locate = async (event) => { event.preventDefault(); setBusy(true); setData(null); try { const next = await api(`/service-orders/${encodeURIComponent(number)}`, { token }); setData(next); setOrderEdits({ serialNumber: next.order.equipment.serialNumber || '', modelCode: next.order.equipment.modelCode || '', description: next.order.equipment.description || '', manufacturer: next.order.equipment.manufacturer || '' }); setMeasurements({}); } catch (reason) { error(reason.message); } finally { setBusy(false); } };
  const issue = async (event) => { event.preventDefault(); setBusy(true); try { const certificate = await api('/certificates', { token, method: 'POST', body: { orderNumber: number, orderEdits, measurements, notes } }); notice(`Certificado ${certificate.certificateNumber} emitido com sucesso.`); setData(null); setNumber(''); setNotes(''); setOrderEdits({}); refresh(); } catch (reason) { error(reason.message); } finally { setBusy(false); } };
return <><div className="page-title"><div><span className="eyebrow">EMISSAO</span><h1>Gerar certificado</h1></div></div><section className="certificate-flow"><form className="lookup-bar" onSubmit={locate}><div><label>Numero da ordem de servico</label><input placeholder="Ex.: OS-2026-0001" value={number} onChange={(e) => setNumber(e.target.value)} required /></div><button className="button primary" disabled={busy}><Search size={17} />Localizar OS</button></form>{!data && <div className="workflow-empty"><ClipboardCheck size={30} /><h2>Comece pela ordem de servico</h2><p>O modelo do equipamento define automaticamente o certificado correto.</p></div>}{data && <form className="certificate-workspace" onSubmit={issue}><div className="order-summary"><div><span>ORDEM DE SERVICO</span><strong>{data.order.number}</strong></div><div><span>CLIENTE</span><strong>{data.order.customer.legalName}</strong></div><div><span>EQUIPAMENTO</span><strong>{data.order.equipment.modelCode}</strong><small>{data.order.equipment.serialNumber || 'Serie nao informada'}</small></div><div><span>MODELO APLICADO</span><strong>{data.template.title}</strong><small>{data.template.revision}</small></div></div><div className="form-panel"><div className="section-title"><div><h2>Conferencia da ordem</h2><p>Os dados vieram do Bling. Ajuste os campos tecnicos antes de emitir.</p></div></div><div className="measurement-grid"><Field label="Numero de serie" value={orderEdits.serialNumber} onChange={(e) => setOrderEdits({ ...orderEdits, serialNumber: e.target.value })} required /><Field label="Codigo/modelo" value={orderEdits.modelCode} onChange={(e) => setOrderEdits({ ...orderEdits, modelCode: e.target.value })} required /><Field label="Fabricante" value={orderEdits.manufacturer} onChange={(e) => setOrderEdits({ ...orderEdits, manufacturer: e.target.value })} /><Field label="Descricao do equipamento" value={orderEdits.description} onChange={(e) => setOrderEdits({ ...orderEdits, description: e.target.value })} /></div><div className="section-title"><div><h2>Resultados da avaliacao</h2><p>Registro tecnico para o modelo {data.order.equipment.modelCode}.</p></div></div>{data.template.templateKey === 'standard-detector-gases' ? <GasDetectorMeasurements fields={data.template.measurementFields} value={measurements} onChange={setMeasurements} /> : <div className="measurement-grid">{data.template.measurementFields.map((field) => <Field key={field.key} label={`${field.label}${field.unit ? ` (${field.unit})` : ''}`} value={measurements[field.key] || ''} onChange={(e) => setMeasurements({ ...measurements, [field.key]: e.target.value })} required={field.required} />)}</div>}{data.template.templateKey === 'barometer-altimeter' && <BarometerMeasurements value={measurements} config={data.template.measurementConfig} onChange={setMeasurements} />}<Field label="Observacoes"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows="4" /></Field><div className="action-row"><button type="button" className="button secondary" onClick={() => setData(null)}>Cancelar</button><button className="button primary" disabled={busy}><FilePlus2 size={17} />Emitir certificado</button></div></div></form>}</section></>;
}

function Templates({ token, error, notice }) {
  const [models, setModels] = useState([]); const [templates, setTemplates] = useState([]); const [model, setModel] = useState({ code: '', name: '', manufacturer: 'Formis' }); const [template, setTemplate] = useState({ equipmentModel: '', title: '', revision: 'REV. 01', introText: '', measurementFields: [{ key: 'result', label: 'Resultado', unit: '', required: true }] });
  const load = async () => { try { const [allModels, allTemplates] = await Promise.all([api('/equipment-models', { token }), api('/templates', { token })]); setModels(allModels); setTemplates(allTemplates); } catch (reason) { error(reason.message); } };
  useEffect(() => { load(); }, []);
  const saveModel = async (event) => { event.preventDefault(); try { await api('/equipment-models', { token, method: 'POST', body: model }); setModel({ code: '', name: '', manufacturer: 'Formis' }); notice('Modelo de equipamento cadastrado.'); load(); } catch (reason) { error(reason.message); } };
  const saveTemplate = async (event) => { event.preventDefault(); try { await api('/templates', { token, method: 'POST', body: template }); notice('Modelo de certificado salvo.'); setTemplate({ equipmentModel: '', title: '', revision: 'REV. 01', introText: '', measurementFields: [{ key: 'result', label: 'Resultado', unit: '', required: true }] }); load(); } catch (reason) { error(reason.message); } };
  const editField = (index, key, value) => setTemplate({ ...template, measurementFields: template.measurementFields.map((field, current) => current === index ? { ...field, [key]: value } : field) });
  return <><div className="page-title"><div><span className="eyebrow">CONFIGURACAO TECNICA</span><h1>Modelos de certificado</h1></div></div><section className="two-columns"><form className="form-panel" onSubmit={saveModel}><div className="section-title"><div><h2>Novo equipamento</h2><p>Cadastre o codigo que chega na OS.</p></div></div><Field label="Codigo do modelo" placeholder="Ex.: FOR-550" value={model.code} onChange={(e) => setModel({ ...model, code: e.target.value })} required /><Field label="Nome do equipamento" value={model.name} onChange={(e) => setModel({ ...model, name: e.target.value })} required /><Field label="Fabricante" value={model.manufacturer} onChange={(e) => setModel({ ...model, manufacturer: e.target.value })} /><button className="button primary"><Plus size={17} />Cadastrar modelo</button></form><form className="form-panel" onSubmit={saveTemplate}><div className="section-title"><div><h2>Modelo de certificado</h2><p>Um modelo ativo por equipamento.</p></div></div><Field label="Equipamento"><select value={template.equipmentModel} onChange={(e) => setTemplate({ ...template, equipmentModel: e.target.value })} required><option value="">Selecione um modelo</option>{models.map((item) => <option value={item._id} key={item._id}>{item.code} - {item.name}</option>)}</select></Field><Field label="Titulo do certificado" value={template.title} onChange={(e) => setTemplate({ ...template, title: e.target.value })} required /><Field label="Revisao" value={template.revision} onChange={(e) => setTemplate({ ...template, revision: e.target.value })} required /><Field label="Texto tecnico"><textarea rows="3" value={template.introText} onChange={(e) => setTemplate({ ...template, introText: e.target.value })} /></Field><div className="field-set"><div className="set-head"><span>Campos de medicao</span><button type="button" title="Adicionar campo" className="icon-button" onClick={() => setTemplate({ ...template, measurementFields: [...template.measurementFields, { key: '', label: '', unit: '', required: false }] })}><Plus size={17} /></button></div>{template.measurementFields.map((field, index) => <div className="measurement-row" key={index}><input placeholder="Chave" value={field.key} onChange={(e) => editField(index, 'key', e.target.value)} required /><input placeholder="Descricao" value={field.label} onChange={(e) => editField(index, 'label', e.target.value)} required /><input placeholder="Unidade" value={field.unit} onChange={(e) => editField(index, 'unit', e.target.value)} /><label className="check"><input type="checkbox" checked={field.required} onChange={(e) => editField(index, 'required', e.target.checked)} />Obrigatorio</label></div>)}</div><button className="button primary"><Settings2 size={17} />Salvar certificado</button></form></section><section className="content-section"><div className="section-title"><div><h2>Certificados cadastrados</h2><p>{templates.length} modelos configurados no laboratorio.</p></div></div><div className="template-list">{templates.map((item) => <article className="template-item" key={item._id}><div className="model-chip">{item.equipmentModel?.code}</div><div><strong>{item.title}</strong><span>{item.equipmentModel?.name}</span></div><small>{item.revision}</small></article>)}</div></section></>;
}

function Certificates({ token, error }) {
  const [certificates, setCertificates] = useState([]); const [loading, setLoading] = useState(true);
  useEffect(() => { api('/certificates', { token }).then(setCertificates).catch((reason) => error(reason.message)).finally(() => setLoading(false)); }, []);
  return <><div className="page-title"><div><span className="eyebrow">ARQUIVO</span><h1>Meus certificados</h1></div></div><section className="content-section"><div className="section-title"><div><h2>Documentos emitidos</h2><p>Baixe a via digital sempre que precisar.</p></div></div>{loading ? <div className="empty"><RefreshCw className="spin" size={25} /></div> : <CertificateTable certificates={certificates} token={token} error={error} />}</section></>;
}

function App() {
  const [session, setSession] = useState(() => { try { return JSON.parse(localStorage.getItem('formis-session') || 'null'); } catch { return null; } }); const [view, setView] = useState('dashboard'); const [dashboard, setDashboard] = useState({ recent: [] }); const [toast, setToast] = useState(null);
  const message = (text, type = 'error') => setToast({ text, type }); const loadDashboard = () => session && api('/dashboard', { token: session.token }).then(setDashboard).catch((reason) => message(reason.message));
  useEffect(() => { if (session) loadDashboard(); }, [session]); useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(null), 4500); return () => clearTimeout(timer); }, [toast]);
  if (!session) return <Access onLogin={(next) => { localStorage.setItem('formis-session', JSON.stringify(next)); setSession(next); }} />;
  const admin = session.user.role === 'ADMIN'; const items = admin ? [{ id: 'dashboard', label: 'Painel', icon: LayoutDashboard }, { id: 'create', label: 'Emitir certificado', icon: FilePlus2 }, { id: 'certificates', label: 'Certificados', icon: BadgeCheck }, { id: 'templates', label: 'Modelos tecnicos', icon: Wrench }] : [{ id: 'dashboard', label: 'Painel', icon: LayoutDashboard }, { id: 'certificates', label: 'Meus certificados', icon: BadgeCheck }];
  const logout = () => { localStorage.removeItem('formis-session'); setSession(null); };
  return <div className="app-shell"><aside className="sidebar"><Brand /><nav>{items.map((item) => { const Icon = item.icon; return <button key={item.id} className={view === item.id ? 'nav-active' : ''} onClick={() => setView(item.id)}><Icon size={18} />{item.label}</button>; })}</nav><div className="sidebar-bottom"><div className="account"><span>{session.user.name.slice(0, 1)}</span><div><strong>{session.user.name}</strong><small>{admin ? 'Laboratorio' : 'Cliente Formis'}</small></div></div><button className="logout" onClick={logout}><LogOut size={17} />Sair</button></div></aside><main className="workspace"><header className="mobile-head"><Brand compact /><button title="Sair" className="icon-button" onClick={logout}><LogOut size={18} /></button></header><div className="workspace-inner">{view === 'dashboard' && <Dashboard data={dashboard} user={session.user} token={session.token} error={message} />}{view === 'create' && <CertificateCreator token={session.token} refresh={loadDashboard} error={message} notice={(text) => message(text, 'success')} />}{view === 'templates' && <Templates token={session.token} error={message} notice={(text) => message(text, 'success')} />}{view === 'certificates' && <Certificates token={session.token} error={message} />}</div></main>{toast && <div className={`toast ${toast.type}`}>{toast.text}</div>}</div>;
}

createRoot(document.getElementById('root')).render(<App />);
