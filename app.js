const { useState, useEffect, useMemo, useRef } = React;
const { PieChart, Pie, Cell, ResponsiveContainer } = Recharts;

// ============ CONFIG ============
const STORAGE_KEY_CONFIG = 'budget_nc_config';
const BUDGET_FILE = 'budget.json';

// ============ CONSTANTES BUDGET ============
const PURPOSES = [
  { id: 'essentiel', label: 'Essentiel', emoji: '🏛️', color: '#44403c' },
  { id: 'plaisir', label: 'Plaisir', emoji: '✨', color: '#d4a574' },
  { id: 'investissement', label: 'Investissement', emoji: '📈', color: '#2d5016' },
  { id: 'autre', label: 'Autre', emoji: '⚪', color: '#a8a29e' },
];

const EXPENSE_CATEGORIES = [
  { id: 'logement', label: 'Logement', emoji: '🏠', defaultPurpose: 'essentiel' },
  { id: 'courses', label: 'Courses', emoji: '🛒', defaultPurpose: 'essentiel' },
  { id: 'restaurant', label: 'Restaurant', emoji: '🍴', defaultPurpose: 'plaisir' },
  { id: 'transport', label: 'Transport', emoji: '🚗', defaultPurpose: 'essentiel' },
  { id: 'factures', label: 'Factures', emoji: '💡', defaultPurpose: 'essentiel' },
  { id: 'loisirs', label: 'Loisirs', emoji: '🎬', defaultPurpose: 'plaisir' },
  { id: 'vetements', label: 'Vêtements', emoji: '👕', defaultPurpose: 'plaisir' },
  { id: 'sante', label: 'Santé', emoji: '💊', defaultPurpose: 'essentiel' },
  { id: 'cadeaux', label: 'Cadeaux', emoji: '🎁', defaultPurpose: 'plaisir' },
  { id: 'epargne', label: 'Épargne', emoji: '🐖', defaultPurpose: 'investissement' },
  { id: 'autre_dep', label: 'Autre', emoji: '📦', defaultPurpose: 'autre' },
];

const INCOME_CATEGORIES = [
  { id: 'salaire', label: 'Salaire', emoji: '💼' },
  { id: 'revenus', label: 'Revenus', emoji: '💰' },
  { id: 'cadeau', label: 'Cadeau reçu', emoji: '🎀' },
  { id: 'autre_rev', label: 'Autre', emoji: '📦' },
];

const RECURRING_EXPENSES = [
  { key: 'rec_lep', description: 'Virement LEP', amount: 400, category: 'epargne', emoji: '🐖', purpose: 'investissement' },
  { key: 'rec_pea', description: 'Virement PEA', amount: 200, category: 'epargne', emoji: '🐖', purpose: 'investissement' },
  { key: 'rec_ldds', description: 'Virement LDDS (vacances)', amount: 100, category: 'epargne', emoji: '🐖', purpose: 'investissement' },
];

const formatMoney = (n) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(n);
const monthLabel = (key) => {
  const [y, m] = key.split('-');
  const months = ['Janvier','Février','Mars','Avril','Mai','Juin','Juillet','Août','Septembre','Octobre','Novembre','Décembre'];
  return `${months[parseInt(m)-1]} ${y}`;
};
const todayInMonth = (monthKey) => {
  const today = new Date().toISOString().split('T')[0];
  if (today.startsWith(monthKey)) return today;
  return `${monthKey}-01`;
};

// ============ CLIENT WEBDAV NEXTCLOUD ============
class NextcloudClient {
  constructor(config) {
    this.url = config.url.replace(/\/$/, '');
    this.username = config.username;
    this.password = config.password;
    this.folder = (config.folder || 'Budget').replace(/^\/|\/$/g, '');
  }

  authHeader() {
    return 'Basic ' + btoa(`${this.username}:${this.password}`);
  }

  webdavBase() {
    return `${this.url}/remote.php/dav/files/${encodeURIComponent(this.username)}`;
  }

  async ensureFolder() {
    const url = `${this.webdavBase()}/${encodeURIComponent(this.folder)}`;
    const res = await fetch(url, {
      method: 'PROPFIND',
      headers: { 'Authorization': this.authHeader(), 'Depth': '0' },
    });
    if (res.status === 404) {
      const mk = await fetch(url, {
        method: 'MKCOL',
        headers: { 'Authorization': this.authHeader() },
      });
      if (!mk.ok && mk.status !== 405) throw new Error(`MKCOL ${mk.status}`);
    } else if (!res.ok && res.status !== 207) {
      throw new Error(`PROPFIND ${res.status}`);
    }
  }

  async loadBudget() {
    const url = `${this.webdavBase()}/${encodeURIComponent(this.folder)}/${BUDGET_FILE}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'Authorization': this.authHeader() },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`GET ${res.status}`);
    return await res.json();
  }

  async saveBudget(data) {
    await this.ensureFolder();
    const url = `${this.webdavBase()}/${encodeURIComponent(this.folder)}/${BUDGET_FILE}`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        'Authorization': this.authHeader(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data, null, 2),
    });
    if (!res.ok) throw new Error(`PUT ${res.status}`);
  }

  async testConnection() {
    const res = await fetch(`${this.url}/remote.php/dav/`, {
      method: 'PROPFIND',
      headers: { 'Authorization': this.authHeader(), 'Depth': '0' },
    });
    return res.ok || res.status === 207;
  }
}

// ============ ICÔNES SVG INLINE ============
const Icon = ({ name, size = 16, className = '', strokeWidth = 2 }) => {
  const paths = {
    plus: <><path d="M12 5v14"/><path d="M5 12h14"/></>,
    check: <path d="M20 6 9 17l-5-5"/>,
    x: <><path d="M18 6 6 18"/><path d="m6 6 12 12"/></>,
    trash: <><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></>,
    chevronLeft: <path d="m15 18-6-6 6-6"/>,
    chevronRight: <path d="m9 18 6-6-6-6"/>,
    repeat: <><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></>,
    pencil: <><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></>,
    trendUp: <><path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/></>,
    trendDown: <><path d="M22 17 13.5 8.5 8.5 13.5 2 7"/><path d="M16 17h6v-6"/></>,
    cloud: <><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></>,
    cloudOff: <><path d="m2 2 20 20"/><path d="M5.782 5.782A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.307-.193"/><path d="M21.532 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7.008 7.008 0 0 0 10 5.07"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/></>,
  };
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round"
      strokeLinejoin="round" className={className}>
      {paths[name]}
    </svg>
  );
};

// ============ ÉCRAN DE CONFIGURATION ============
function ConfigScreen({ onSave, initial }) {
  const [url, setUrl] = useState(initial?.url || '');
  const [username, setUsername] = useState(initial?.username || '');
  const [password, setPassword] = useState(initial?.password || '');
  const [folder, setFolder] = useState(initial?.folder || 'Budget');
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState(null);

  const handleSave = async () => {
    setError(null);
    if (!url || !username || !password) {
      setError('Tous les champs sauf le dossier sont requis');
      return;
    }
    setTesting(true);
    try {
      const client = new NextcloudClient({ url, username, password, folder });
      const ok = await client.testConnection();
      if (!ok) throw new Error('Connexion refusée');
      onSave({ url: url.replace(/\/$/, ''), username, password, folder: folder || 'Budget' });
    } catch (e) {
      setError(`Échec de connexion : ${e.message}. Vérifie l'URL, le nom d'utilisateur et le mot de passe d'application.`);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="bg-white/70 border border-stone-200 rounded-3xl p-6 max-w-md w-full">
        <h1 className="serif text-3xl font-medium mb-1">Connexion Nextcloud</h1>
        <p className="text-sm text-stone-600 mb-5 italic serif">Tes données resteront chez toi.</p>

        <div className="space-y-3">
          <div>
            <label className="block text-xs uppercase tracking-wider text-stone-500 mb-1">URL Nextcloud</label>
            <input type="url" value={url} onChange={e => setUrl(e.target.value)}
              placeholder="https://cloud.exemple.fr"
              className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 focus:outline-none focus:border-stone-900" />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-stone-500 mb-1">Utilisateur</label>
            <input type="text" value={username} onChange={e => setUsername(e.target.value)}
              autoCapitalize="none"
              className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 focus:outline-none focus:border-stone-900" />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-stone-500 mb-1">Mot de passe d'application</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)}
              placeholder="xxxxx-xxxxx-xxxxx-xxxxx-xxxxx"
              className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 focus:outline-none focus:border-stone-900" />
            <p className="text-xs text-stone-500 mt-1">Crée-le dans Nextcloud → Paramètres → Sécurité.</p>
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-stone-500 mb-1">Dossier (optionnel)</label>
            <input type="text" value={folder} onChange={e => setFolder(e.target.value)}
              placeholder="Budget"
              className="w-full bg-white border border-stone-300 rounded-xl px-3 py-2 focus:outline-none focus:border-stone-900" />
          </div>

          {error && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">
              {error}
            </div>
          )}

          <button onClick={handleSave} disabled={testing}
            className="w-full bg-stone-900 text-stone-50 rounded-xl py-3 font-medium disabled:opacity-50">
            {testing ? 'Connexion…' : 'Se connecter'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ============ APP PRINCIPALE ============
function App() {
  const [config, setConfig] = useState(null);
  const [client, setClient] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [salaryAmount, setSalaryAmount] = useState(0);
  const [editingSalary, setEditingSalary] = useState(false);
  const [salaryDraft, setSalaryDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [syncStatus, setSyncStatus] = useState('idle'); // idle | syncing | error
  const [syncError, setSyncError] = useState(null);
  const saveTimer = useRef(null);

  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });

  const [formType, setFormType] = useState('expense');
  const [formAmount, setFormAmount] = useState('');
  const [formCategory, setFormCategory] = useState('courses');
  const [formPurpose, setFormPurpose] = useState('essentiel');
  const [formDescription, setFormDescription] = useState('');
  const [formDate, setFormDate] = useState(() => new Date().toISOString().split('T')[0]);

  // Charger config au démarrage
  useEffect(() => {
    const raw = localStorage.getItem(STORAGE_KEY_CONFIG);
    if (raw) {
      try { setConfig(JSON.parse(raw)); } catch (e) {}
    }
    setLoading(false);
  }, []);

  // Quand la config change → instancier client + charger données
  useEffect(() => {
    if (!config) return;
    const c = new NextcloudClient(config);
    setClient(c);
    setLoading(true);
    setSyncStatus('syncing');
    (async () => {
      try {
        const data = await c.loadBudget();
        if (data) {
          setTransactions(data.transactions || []);
          setSalaryAmount(data.salaryAmount || 0);
        }
        setSyncStatus('idle');
      } catch (e) {
        setSyncError(e.message);
        setSyncStatus('error');
      } finally {
        setLoading(false);
      }
    })();
  }, [config]);

  // Sauvegarde différée vers Nextcloud
  const scheduleSave = (newTransactions, newSalary) => {
    if (!client) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      setSyncStatus('syncing');
      try {
        await client.saveBudget({
          transactions: newTransactions,
          salaryAmount: newSalary,
          updatedAt: new Date().toISOString(),
        });
        setSyncStatus('idle');
        setSyncError(null);
      } catch (e) {
        setSyncError(e.message);
        setSyncStatus('error');
      }
    }, 800);
  };

  const persist = (next) => {
    setTransactions(next);
    scheduleSave(next, salaryAmount);
  };
  const persistSalary = (amount) => {
    setSalaryAmount(amount);
    scheduleSave(transactions, amount);
  };

  const saveConfig = (cfg) => {
    localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(cfg));
    setConfig(cfg);
    setShowSettings(false);
  };

  const logout = () => {
    if (!confirm('Se déconnecter ? Les identifiants seront effacés de ce navigateur (les données restent sur Nextcloud).')) return;
    localStorage.removeItem(STORAGE_KEY_CONFIG);
    setConfig(null);
    setClient(null);
    setTransactions([]);
    setSalaryAmount(0);
  };

  const monthTransactions = useMemo(() => {
    return transactions
      .filter(t => t.date.startsWith(selectedMonth))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [transactions, selectedMonth]);

  const stats = useMemo(() => {
    const income = monthTransactions.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = monthTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const checked = monthTransactions.filter(t => t.checked).length;
    return { income, expense, balance: income - expense, checked, total: monthTransactions.length };
  }, [monthTransactions]);

  const purposeBreakdown = useMemo(() => {
    const buckets = {};
    PURPOSES.forEach(p => buckets[p.id] = 0);
    monthTransactions.filter(t => t.type === 'expense').forEach(t => {
      const p = t.purpose || 'autre';
      buckets[p] = (buckets[p] || 0) + t.amount;
    });
    return PURPOSES.map(p => ({
      name: p.label, emoji: p.emoji, value: buckets[p.id], color: p.color,
      percent: stats.expense > 0 ? (buckets[p.id] / stats.expense) * 100 : 0,
    })).filter(b => b.value > 0);
  }, [monthTransactions, stats.expense]);

  const salaryExists = monthTransactions.some(t => t.description === 'Salaire' && t.type === 'income');
  const recurringStatus = useMemo(() => {
    return RECURRING_EXPENSES.map(r => ({
      ...r,
      exists: monthTransactions.some(t => t.description === r.description && t.type === 'expense'),
    }));
  }, [monthTransactions]);

  const allRecurringAdded = recurringStatus.every(r => r.exists) && (salaryAmount === 0 || salaryExists);

  const addRecurring = () => {
    const date = todayInMonth(selectedMonth);
    const newOnes = [];
    if (salaryAmount > 0 && !salaryExists) {
      newOnes.push({
        id: Date.now() + '-sal-' + Math.random().toString(36).substring(2, 7),
        type: 'income', amount: salaryAmount, category: 'salaire',
        categoryLabel: 'Salaire', categoryEmoji: '💼', description: 'Salaire',
        date, checked: false, createdAt: Date.now(),
      });
    }
    RECURRING_EXPENSES.forEach(r => {
      if (!monthTransactions.some(t => t.description === r.description && t.type === 'expense')) {
        newOnes.push({
          id: Date.now() + '-' + r.key + '-' + Math.random().toString(36).substring(2, 7),
          type: 'expense', amount: r.amount, category: r.category,
          categoryLabel: 'Épargne', categoryEmoji: r.emoji, description: r.description,
          purpose: r.purpose, date, checked: false, createdAt: Date.now() + 1,
        });
      }
    });
    if (newOnes.length === 0) return;
    persist([...newOnes, ...transactions]);
  };

  const handleSaveSalary = () => {
    const v = parseFloat(salaryDraft);
    if (!isNaN(v) && v >= 0) persistSalary(v);
    setEditingSalary(false);
  };

  const handleAdd = () => {
    if (!formAmount || parseFloat(formAmount) <= 0) return;
    const cats = formType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
    const cat = cats.find(c => c.id === formCategory) || cats[0];
    const newT = {
      id: Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      type: formType, amount: parseFloat(formAmount),
      category: cat.id, categoryLabel: cat.label, categoryEmoji: cat.emoji,
      description: formDescription.trim() || cat.label,
      date: formDate, checked: false, createdAt: Date.now(),
      ...(formType === 'expense' ? { purpose: formPurpose } : {}),
    };
    persist([newT, ...transactions]);
    setFormAmount('');
    setFormDescription('');
    setShowForm(false);
  };

  const handleCategoryChange = (catId) => {
    setFormCategory(catId);
    if (formType === 'expense') {
      const cat = EXPENSE_CATEGORIES.find(c => c.id === catId);
      if (cat?.defaultPurpose) setFormPurpose(cat.defaultPurpose);
    }
  };

  const toggleCheck = (id) => persist(transactions.map(t => t.id === id ? { ...t, checked: !t.checked } : t));
  const handleDelete = (id) => persist(transactions.filter(t => t.id !== id));

  const switchMonth = (dir) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const target = new Date(y, m - 1 + (dir === 'next' ? 1 : -1), 1);
    setSelectedMonth(`${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`);
  };

  const groupedByDate = useMemo(() => {
    const groups = {};
    monthTransactions.forEach(t => {
      if (!groups[t.date]) groups[t.date] = [];
      groups[t.date].push(t);
    });
    return Object.entries(groups);
  }, [monthTransactions]);

  const activeCategories = formType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  // Pas encore de config → écran de connexion
  if (!loading && !config) return <ConfigScreen onSave={saveConfig} />;
  if (showSettings) return <ConfigScreen onSave={saveConfig} initial={config} />;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="serif text-stone-600 italic">Chargement…</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-stone-900">
      <div className="max-w-2xl mx-auto px-4 py-6 sm:px-6 sm:py-10 pb-32">

        <header className="mb-6">
          <div className="flex items-baseline justify-between mb-1">
            <h1 className="serif text-3xl sm:text-4xl tracking-tight font-medium">Mon Budget</h1>
            <div className="flex items-center gap-2">
              <SyncIndicator status={syncStatus} error={syncError} />
              <button onClick={() => setShowSettings(true)} className="p-1.5 hover:bg-stone-200/50 rounded-full" title="Paramètres">
                <Icon name="settings" size={16} />
              </button>
            </div>
          </div>
          <div className="h-px bg-stone-300 mb-4"></div>

          <div className="flex items-center justify-between">
            <button onClick={() => switchMonth('prev')} className="p-2 hover:bg-stone-200/50 rounded-full">
              <Icon name="chevronLeft" size={18} />
            </button>
            <div className="serif text-lg sm:text-xl font-medium capitalize">
              {monthLabel(selectedMonth)}
            </div>
            <button onClick={() => switchMonth('next')} className="p-2 hover:bg-stone-200/50 rounded-full">
              <Icon name="chevronRight" size={18} />
            </button>
          </div>
        </header>

        <section className="grid grid-cols-3 gap-3 mb-6">
          <div className="bg-white/60 border border-stone-200 rounded-2xl p-3 sm:p-4">
            <div className="flex items-center gap-1.5 text-xs text-stone-500 mb-1">
              <Icon name="trendUp" size={12} /><span>Revenus</span>
            </div>
            <div className="serif text-base sm:text-xl font-medium tabular-nums" style={{color: '#2d5016'}}>
              {formatMoney(stats.income)}
            </div>
          </div>
          <div className="bg-white/60 border border-stone-200 rounded-2xl p-3 sm:p-4">
            <div className="flex items-center gap-1.5 text-xs text-stone-500 mb-1">
              <Icon name="trendDown" size={12} /><span>Dépenses</span>
            </div>
            <div className="serif text-base sm:text-xl font-medium tabular-nums" style={{color: '#8b3a1f'}}>
              {formatMoney(stats.expense)}
            </div>
          </div>
          <div className="bg-stone-900 text-stone-50 rounded-2xl p-3 sm:p-4">
            <div className="text-xs text-stone-400 mb-1">Solde</div>
            <div className="serif text-base sm:text-xl font-medium tabular-nums">
              {formatMoney(stats.balance)}
            </div>
          </div>
        </section>

        {purposeBreakdown.length > 0 && (
          <section className="mb-6 bg-white/60 border border-stone-200 rounded-2xl p-4 sm:p-5">
            <h2 className="serif text-lg font-medium mb-3">Répartition de mes dépenses</h2>
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <div className="w-full sm:w-44 h-44 relative flex-shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={purposeBreakdown} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={2} dataKey="value" stroke="none">
                      {purposeBreakdown.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <div className="text-xs text-stone-500">Total</div>
                  <div className="serif text-base font-medium tabular-nums">{formatMoney(stats.expense)}</div>
                </div>
              </div>
              <div className="flex-1 w-full space-y-2">
                {purposeBreakdown.map(b => (
                  <div key={b.name} className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: b.color }} />
                    <span className="text-sm">{b.emoji} {b.name}</span>
                    <span className="text-xs text-stone-500 ml-auto tabular-nums">
                      {b.percent.toFixed(0)}% · {formatMoney(b.value)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="mb-6 bg-white/40 border border-stone-200 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Icon name="repeat" size={14} className="text-stone-500" />
              <h2 className="serif text-base font-medium">Mes opérations récurrentes</h2>
            </div>
            <button onClick={addRecurring} disabled={allRecurringAdded}
              className="text-xs px-3 py-1.5 rounded-full bg-stone-900 text-stone-50 disabled:bg-stone-300 disabled:text-stone-500">
              {allRecurringAdded ? '✓ Ajoutés' : 'Ajouter'}
            </button>
          </div>

          <div className="flex items-center justify-between text-sm py-1.5 border-b border-stone-200/60 mb-1.5">
            <span className={`flex items-center gap-1.5 ${salaryExists ? 'line-through text-stone-400' : 'text-stone-700'}`}>
              💼 Salaire
            </span>
            {editingSalary ? (
              <div className="flex items-center gap-1.5">
                <input type="number" inputMode="decimal" value={salaryDraft}
                  onChange={(e) => setSalaryDraft(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSaveSalary()}
                  placeholder="0" autoFocus
                  className="w-20 text-right bg-white border border-stone-300 rounded px-2 py-0.5 text-sm tabular-nums" />
                <button onClick={handleSaveSalary} className="text-xs px-2 py-0.5 bg-stone-900 text-stone-50 rounded">OK</button>
              </div>
            ) : (
              <button onClick={() => { setSalaryDraft(salaryAmount > 0 ? String(salaryAmount) : ''); setEditingSalary(true); }}
                className="flex items-center gap-1.5 text-stone-600 hover:text-stone-900">
                <span className="tabular-nums">{salaryAmount > 0 ? formatMoney(salaryAmount) : '— à définir'}</span>
                <Icon name="pencil" size={12} className="text-stone-400" />
              </button>
            )}
          </div>

          <div className="space-y-1 text-sm">
            {recurringStatus.map(r => (
              <div key={r.key} className="flex items-center justify-between text-stone-600">
                <span className={r.exists ? 'line-through text-stone-400' : ''}>
                  {r.emoji} {r.description}
                </span>
                <span className="tabular-nums">{formatMoney(r.amount)}</span>
              </div>
            ))}
          </div>
        </section>

        {stats.total > 0 && (
          <section className="mb-6 bg-white/40 border border-stone-200 rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm"><span className="serif italic">Pointage</span></div>
              <div className="text-sm tabular-nums text-stone-600">{stats.checked} / {stats.total}</div>
            </div>
            <div className="h-1.5 bg-stone-200 rounded-full overflow-hidden">
              <div className="h-full transition-all duration-300"
                style={{ width: `${stats.total ? (stats.checked / stats.total) * 100 : 0}%`, background: '#d4a574' }} />
            </div>
          </section>
        )}

        <section>
          {groupedByDate.length === 0 ? (
            <div className="text-center py-12 text-stone-500">
              <div className="serif italic text-lg mb-1">Page vierge</div>
              <div className="text-sm">Aucune écriture pour ce mois.</div>
            </div>
          ) : (
            groupedByDate.map(([date, items]) => {
              const d = new Date(date);
              const dayLabel = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
              return (
                <div key={date} className="mb-5">
                  <div className="serif text-xs italic text-stone-500 mb-2 capitalize tracking-wide">{dayLabel}</div>
                  <div className="space-y-1.5">
                    {items.map(t => {
                      const purpose = PURPOSES.find(p => p.id === t.purpose);
                      return (
                        <div key={t.id}
                          className={`flex items-center gap-3 bg-white/70 border rounded-xl p-3 transition-all ${
                            t.checked ? 'border-stone-300 opacity-60' : 'border-stone-200'
                          }`}>
                          <button onClick={() => toggleCheck(t.id)}
                            className={`flex-shrink-0 w-7 h-7 rounded-full border-2 flex items-center justify-center transition-all ${
                              t.checked ? 'bg-stone-900 border-stone-900 text-white' : 'border-stone-300 hover:border-stone-500'
                            }`}>
                            {t.checked && <Icon name="check" size={14} strokeWidth={3} />}
                          </button>
                          <div className="text-xl flex-shrink-0">{t.categoryEmoji}</div>
                          <div className="flex-1 min-w-0">
                            <div className={`text-sm font-medium truncate ${t.checked ? 'line-through' : ''}`}>{t.description}</div>
                            <div className="text-xs text-stone-500 flex items-center gap-1.5">
                              <span>{t.categoryLabel}</span>
                              {purpose && t.type === 'expense' && (
                                <><span>·</span><span style={{ color: purpose.color }}>{purpose.emoji} {purpose.label}</span></>
                              )}
                            </div>
                          </div>
                          <div className="serif text-base font-medium tabular-nums flex-shrink-0"
                            style={{color: t.type === 'income' ? '#2d5016' : '#8b3a1f'}}>
                            {t.type === 'income' ? '+' : '−'}{formatMoney(t.amount).replace('-', '')}
                          </div>
                          <button onClick={() => handleDelete(t.id)}
                            className="flex-shrink-0 p-1.5 text-stone-400 hover:text-red-700 hover:bg-red-50 rounded-full">
                            <Icon name="trash" size={14} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </section>

        <div className="mt-8 text-center">
          <button onClick={logout} className="text-xs text-stone-400 hover:text-stone-600 underline">
            Se déconnecter
          </button>
        </div>
      </div>

      {!showForm && (
        <button onClick={() => setShowForm(true)}
          className="fixed bottom-6 right-6 w-14 h-14 bg-stone-900 text-stone-50 rounded-full shadow-2xl flex items-center justify-center hover:scale-105 transition-transform">
          <Icon name="plus" size={24} />
        </button>
      )}

      {showForm && (
        <div className="fixed inset-0 bg-stone-900/40 z-50 flex items-end sm:items-center justify-center" onClick={() => setShowForm(false)}>
          <div className="w-full sm:max-w-md sm:rounded-3xl rounded-t-3xl p-6 max-h-[90vh] overflow-y-auto border-t-4 border-stone-900"
            onClick={(e) => e.stopPropagation()}
            style={{ background: '#faf6ee' }}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="serif text-2xl font-medium">Nouvelle écriture</h2>
              <button onClick={() => setShowForm(false)} className="p-1 hover:bg-stone-200 rounded-full">
                <Icon name="x" size={20} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 mb-5 bg-stone-200/50 rounded-2xl p-1">
              <button onClick={() => { setFormType('expense'); handleCategoryChange('courses'); }}
                className={`py-2.5 rounded-xl text-sm font-medium transition-all ${formType === 'expense' ? 'bg-white shadow-sm text-stone-900' : 'text-stone-500'}`}>
                Dépense
              </button>
              <button onClick={() => { setFormType('income'); setFormCategory('salaire'); }}
                className={`py-2.5 rounded-xl text-sm font-medium transition-all ${formType === 'income' ? 'bg-white shadow-sm text-stone-900' : 'text-stone-500'}`}>
                Revenu
              </button>
            </div>

            <div className="mb-4">
              <label className="block text-xs uppercase tracking-wider text-stone-500 mb-1.5">Montant</label>
              <div className="relative">
                <input type="number" inputMode="decimal" step="0.01"
                  value={formAmount} onChange={(e) => setFormAmount(e.target.value)}
                  placeholder="0,00" autoFocus
                  className="serif w-full text-3xl bg-white border border-stone-300 rounded-xl px-4 py-3 pr-10 focus:outline-none focus:border-stone-900" />
                <span className="serif absolute right-4 top-1/2 -translate-y-1/2 text-2xl text-stone-400">€</span>
              </div>
            </div>

            <div className="mb-4">
              <label className="block text-xs uppercase tracking-wider text-stone-500 mb-1.5">Catégorie</label>
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                {activeCategories.map(c => (
                  <button key={c.id} onClick={() => handleCategoryChange(c.id)}
                    className={`flex flex-col items-center gap-1 p-2 rounded-xl border text-xs transition-all ${
                      formCategory === c.id ? 'bg-stone-900 text-stone-50 border-stone-900' : 'bg-white border-stone-200'
                    }`}>
                    <span className="text-lg">{c.emoji}</span>
                    <span className="leading-tight text-center">{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {formType === 'expense' && (
              <div className="mb-4">
                <label className="block text-xs uppercase tracking-wider text-stone-500 mb-1.5">Intention</label>
                <div className="grid grid-cols-2 gap-1.5">
                  {PURPOSES.map(p => (
                    <button key={p.id} onClick={() => setFormPurpose(p.id)}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-sm transition-all ${
                        formPurpose === p.id ? 'border-stone-900 bg-white' : 'bg-white/50 border-stone-200'
                      }`}>
                      <span style={{ color: p.color }}>{p.emoji}</span>
                      <span>{p.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mb-4">
              <label className="block text-xs uppercase tracking-wider text-stone-500 mb-1.5">Description (optionnel)</label>
              <input type="text" value={formDescription} onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Ex. Carrefour, Cinéma…"
                className="w-full bg-white border border-stone-300 rounded-xl px-4 py-2.5 focus:outline-none focus:border-stone-900" />
            </div>

            <div className="mb-6">
              <label className="block text-xs uppercase tracking-wider text-stone-500 mb-1.5">Date</label>
              <input type="date" value={formDate} onChange={(e) => setFormDate(e.target.value)}
                className="w-full bg-white border border-stone-300 rounded-xl px-4 py-2.5 focus:outline-none focus:border-stone-900" />
            </div>

            <button onClick={handleAdd} disabled={!formAmount || parseFloat(formAmount) <= 0}
              className="w-full bg-stone-900 text-stone-50 rounded-xl py-3.5 font-medium hover:bg-stone-800 transition-colors disabled:opacity-40">
              Enregistrer
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SyncIndicator({ status, error }) {
  const label = {
    idle: 'Synchronisé',
    syncing: 'Synchronisation…',
    error: error || 'Erreur de sync',
  }[status];
  const color = { idle: 'text-stone-500', syncing: 'text-amber-600', error: 'text-red-700' }[status];
  return (
    <div className={`flex items-center gap-1 text-xs ${color}`} title={label}>
      <Icon name={status === 'error' ? 'cloudOff' : 'cloud'} size={14} />
      {status === 'syncing' && <span className="hidden sm:inline">…</span>}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);
