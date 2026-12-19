import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, Copy, ExternalLink, Eye, EyeOff, KeyRound, Pencil, Plus, Share2, Trash2, X } from 'lucide-react';
import { useI18n } from '../i18n';
import type { Translations } from '../i18n/locales/zh-CN';
import * as App from '../../wailsjs/go/main/App';
import { BrowserOpenURL } from '../../wailsjs/runtime/runtime';
import { credentials } from '../../wailsjs/go/models';

type CredentialType = 'api' | 'app' | 'web' | 'legacy';
type ApiRole = 'primary' | 'sub';

type CredentialForm = {
  type: CredentialType;
  name: string;
  account: string;
  password: string;
  notes: string;
  modelName: string;
  role: ApiRole;
  parentId: string;
  parentLabel: string;
  phone: string;
  docUrl: string;
  curlExample: string;
  link: string;
  mainAccountId: string;
};

const emptyForm = (type: CredentialType = 'api'): CredentialForm => ({
  type,
  name: '',
  account: '',
  password: '',
  notes: '',
  modelName: '',
  role: 'primary',
  parentId: '',
  parentLabel: '',
  phone: '',
  docUrl: '',
  curlExample: '',
  link: '',
  mainAccountId: '',
});

function normalizeUrl(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  return `https://${value}`;
}

function openExternal(raw: string) {
  const url = normalizeUrl(raw);
  if (!url) return;
  BrowserOpenURL(url);
}

function typeLabel(t: Translations, type: string) {
  switch (type) {
    case 'api':
      return t.credentials.typeApi;
    case 'app':
      return t.credentials.typeApp;
    case 'web':
      return t.credentials.typeWeb;
    default:
      return t.credentials.typeLegacy;
  }
}

function typeBadgeClass(type: string) {
  switch (type) {
    case 'api':
      return 'bg-sky-50 text-sky-700';
    case 'app':
      return 'bg-violet-50 text-violet-700';
    case 'web':
      return 'bg-amber-50 text-amber-800';
    default:
      return 'bg-gray-100 text-gray-600';
  }
}

export function CredentialsView() {
  const { t, language } = useI18n();
  const [items, setItems] = useState<credentials.Credential[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [choosingType, setChoosingType] = useState(false);
  const [returnToTypeChoice, setReturnToTypeChoice] = useState(false);
  const [form, setForm] = useState<CredentialForm>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [copyHint, setCopyHint] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [collapsedParents, setCollapsedParents] = useState<Record<string, boolean>>({});

  const loadCredentials = async (preferredId?: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const list = (await App.ListCredentials()) || [];
      setItems(list);
      const nextId = preferredId ?? selectedId;
      if (nextId && list.some((item) => item.id === nextId)) {
        setSelectedId(nextId);
      } else if (list.length > 0) {
        setSelectedId(list[0].id);
      } else {
        setSelectedId(null);
      }
    } catch (loadError) {
      setError(String(loadError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCredentials();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setShowPassword(false);
    setEditing(false);
    setCreating(false);
    setChoosingType(false);
    setSharing(false);
  }, [selectedId]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => {
      const haystack = `${item.name} ${item.account} ${item.notes} ${item.modelName} ${item.phone} ${item.link} ${item.docUrl} ${item.parentLabel || ''}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [items, search]);

  const listNodes = useMemo(() => {
    const byParent = new Map<string, credentials.Credential[]>();
    for (const item of filtered) {
      if (item.parentId) {
        const list = byParent.get(item.parentId) || [];
        list.push(item);
        byParent.set(item.parentId, list);
      }
    }
    const topLevel = filtered.filter((item) => {
      if (!item.parentId) return true;
      return !filtered.some((candidate) => candidate.id === item.parentId);
    });
    return topLevel.map((item) => ({
      item,
      children: item.type === 'api' && item.role === 'primary' ? byParent.get(item.id) || [] : [],
    }));
  }, [filtered]);

  const selected = useMemo(
    () => items.find((item) => item.id === selectedId) || null,
    [items, selectedId],
  );

  const selectedChildren = useMemo(
    () => (selected ? items.filter((item) => item.parentId === selected.id) : []),
    [items, selected],
  );

  const startCreate = () => {
    setChoosingType(true);
    setCreating(false);
    setEditing(false);
    setReturnToTypeChoice(true);
    setForm(emptyForm());
    setShowPassword(true);
  };

  const startCreateWithType = (type: CredentialType, options?: { parentId?: string; role?: ApiRole }) => {
    setChoosingType(false);
    setCreating(true);
    setEditing(false);
    setReturnToTypeChoice(!options?.parentId);
    setForm({
      ...emptyForm(type),
      role: options?.role || (type === 'api' ? 'primary' : 'primary'),
      parentId: options?.parentId || '',
    });
    setShowPassword(true);
  };

  const startEdit = () => {
    if (!selected) return;
    setEditing(true);
    setCreating(false);
    setChoosingType(false);
    setReturnToTypeChoice(false);
    setForm({
      type: (selected.type as CredentialType) || 'legacy',
      name: selected.name || '',
      account: selected.account || '',
      password: selected.password || '',
      notes: selected.notes || '',
      modelName: selected.modelName || '',
      role: ((selected.role as ApiRole) || 'primary'),
      parentId: selected.parentId || '',
      parentLabel: selected.parentLabel || '',
      phone: selected.phone || '',
      docUrl: selected.docUrl || '',
      curlExample: selected.curlExample || '',
      link: selected.link || '',
      mainAccountId: selected.mainAccountId || '',
    });
    setShowPassword(false);
  };

  const cancelForm = () => {
    if (creating && returnToTypeChoice) {
      setCreating(false);
      setEditing(false);
      setChoosingType(true);
      setForm(emptyForm());
      return;
    }
    setCreating(false);
    setEditing(false);
    setChoosingType(false);
    setReturnToTypeChoice(false);
    setForm(emptyForm());
  };

  const copyText = async (value: string, label: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopyHint(label);
      window.setTimeout(() => setCopyHint(null), 1500);
    } catch (copyError) {
      setError(String(copyError));
    }
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setError(t.credentials.nameRequired);
      return;
    }
    const parentForForm = form.parentId ? items.find((item) => item.id === form.parentId) : null;
    const jingdong = form.name.includes('京东') || Boolean(parentForForm?.name.includes('京东'));
    if (jingdong && !form.mainAccountId.trim()) {
      setError(t.credentials.mainAccountIdRequired);
      return;
    }
    if (requiresSubAffiliation) {
      if (apiPrimaries.length > 0 && !form.parentId) {
        setError(t.credentials.parentAccountRequired);
        return;
      }
      if (apiPrimaries.length === 0 && !form.parentLabel.trim()) {
        setError(t.credentials.parentLabelRequired);
        return;
      }
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        type: form.type,
        name: form.name,
        account: form.account,
        password: form.password,
        notes: form.notes,
        modelName: form.modelName,
        role: form.type === 'api' ? form.role : '',
        parentId: form.type === 'api' ? form.parentId : '',
        parentLabel: form.type === 'api' ? form.parentLabel : '',
        phone: form.phone,
        docUrl: form.docUrl,
        curlExample: form.curlExample,
        link: form.link,
        mainAccountId: form.mainAccountId,
      };
      if (creating) {
        const created = await App.CreateCredential(payload);
        await loadCredentials(created.id);
        setCreating(false);
      } else if (editing && selected) {
        const updated = await App.UpdateCredential({
          id: selected.id,
          ...payload,
        });
        await loadCredentials(updated.id);
        setEditing(false);
      }
    } catch (saveError) {
      setError(String(saveError));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selected) return;
    const isPrimaryWithChildren =
      selected.type === 'api' && selected.role === 'primary' && selectedChildren.length > 0;
    const message = isPrimaryWithChildren
      ? t.credentials.deletePrimaryConfirm
      : t.credentials.deleteConfirm;
    if (!window.confirm(message)) return;
    setSaving(true);
    setError(null);
    try {
      await App.DeleteCredential(selected.id);
      await loadCredentials(null);
    } catch (deleteError) {
      setError(String(deleteError));
    } finally {
      setSaving(false);
    }
  };

  const isApiForm = form.type === 'api';
  const isAppForm = form.type === 'app';
  const isWebForm = form.type === 'web';
  const isLegacyForm = form.type === 'legacy' || (!isApiForm && !isAppForm && !isWebForm);
  const lockApiRole = Boolean(form.parentId) || editing;

  const formatCredentialTime = (value?: string) => {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleString(language, { hour12: false });
  };

  const shareText = (item: credentials.Credential) => {
    const parent = item.parentId ? items.find((entry) => entry.id === item.parentId) : undefined;
    const jingdong =
      item.name.includes('京东') ||
      Boolean(item.mainAccountId) ||
      Boolean(parent?.name.includes('京东'));
    const lines: string[] = [];
    const add = (label: string, value?: string) => {
      lines.push(`${label}：${value || ''}`);
    };
    add(t.credentials.accountType, typeLabel(t, item.type || 'legacy'));
    if (item.type === 'api') {
      add(t.credentials.accountInfo, item.name);
      add(t.credentials.modelName, item.modelName);
      add(t.credentials.loginLink, item.link);
      add(t.credentials.loginAccount, item.account);
      add(t.credentials.accountPassword, item.password);
      add(t.credentials.phone, item.phone);
      if (item.role === 'primary' || item.role === 'sub') add(t.credentials.accountRole, item.role === 'sub' ? t.credentials.roleSub : t.credentials.rolePrimary);
      if (item.role === 'sub' && parent) add(t.credentials.parentAccount, parent.name);
      if (item.role === 'sub' && !item.parentId && item.parentLabel) add(t.credentials.parentLabel, item.parentLabel);
      if (jingdong) add(t.credentials.mainAccountId, item.mainAccountId);
      add(t.credentials.docUrl, item.docUrl);
      add(t.credentials.curlExample, item.curlExample);
      add(t.credentials.notes, item.notes);
    } else if (item.type === 'app') {
      add(t.credentials.appName, item.name);
      add(t.credentials.account, item.account);
      add(t.credentials.password, item.password);
      if (jingdong) add(t.credentials.mainAccountId, item.mainAccountId);
    } else if (item.type === 'web') {
      add(t.credentials.websiteName, item.name);
      add(t.credentials.account, item.account);
      add(t.credentials.password, item.password);
      add(t.credentials.link, item.link);
      if (jingdong) add(t.credentials.mainAccountId, item.mainAccountId);
    } else {
      add(t.credentials.name, item.name);
      add(t.credentials.account, item.account);
      add(t.credentials.password, item.password);
      if (jingdong) add(t.credentials.mainAccountId, item.mainAccountId);
      add(t.credentials.notes, item.notes);
    }
    add(t.credentials.createdAt, formatCredentialTime(item.createdAt));
    add(t.credentials.updatedAt, formatCredentialTime(item.updatedAt));
    return lines.join('\n');
  };

  const apiPrimaries = items.filter((item) => item.type === 'api' && item.role === 'primary');
  // Directly created API sub account (not added from a primary account page): affiliation is required.
  const requiresSubAffiliation =
    creating && returnToTypeChoice && form.type === 'api' && form.role === 'sub';
  const editingStandaloneSub =
    editing && form.type === 'api' && form.role === 'sub' && !form.parentId;

  const renderBadge = (item: credentials.Credential) => {
    const type = item.type || 'legacy';
    const badges: { label: string; className: string }[] = [
      { label: typeLabel(t, type), className: typeBadgeClass(type) },
    ];
    if (item.type === 'api' && item.role === 'primary') {
      badges.push({ label: t.credentials.rolePrimary, className: 'bg-emerald-50 text-emerald-700' });
    }
    if (item.type === 'api' && item.role === 'sub') {
      badges.push({ label: t.credentials.roleSub, className: 'bg-orange-50 text-orange-700' });
    }
    if (item.type === 'api' && item.role === 'sub' && !item.parentId && item.parentLabel) {
      badges.push({
        label: `${t.credentials.parentLabel}: ${item.parentLabel}`,
        className: 'bg-gray-100 text-gray-600',
      });
    }
    return (
      <div className="flex flex-wrap gap-1 mt-1">
        {badges.map((badge) => (
          <span
            key={badge.label}
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] ${badge.className}`}
          >
            {badge.label}
          </span>
        ))}
      </div>
    );
  };

  const renderFieldCard = (
    label: string,
    value: string,
    options?: { mono?: boolean; copyLabel?: string; link?: boolean; multiline?: boolean },
  ) => (
    <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className="flex items-start justify-between gap-3">
        <div
          className={`text-gray-800 text-sm break-all ${options?.mono ? 'font-mono' : 'font-medium'} ${
            options?.multiline ? 'whitespace-pre-wrap' : ''
          }`}
        >
          {value || <span aria-hidden="true">&nbsp;</span>}
        </div>
        <div className="flex gap-2 shrink-0">
          {options?.link && value && (
            <button
              onClick={() => openExternal(value)}
              className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {t.credentials.openLink}
            </button>
          )}
          {options?.copyLabel && value && (
            <button
              onClick={() => copyText(value, options.copyLabel!)}
              className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
            >
              <Copy className="w-3.5 h-3.5" />
              {t.credentials.copy}
            </button>
          )}
        </div>
      </div>
    </div>
  );


  const editInputClass =
    'w-full bg-transparent text-sm font-medium text-gray-800 outline-none placeholder:font-normal placeholder:text-gray-300';

  const renderEditCard = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    options?: { multiline?: boolean; mono?: boolean; placeholder?: string },
  ) => (
    <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      {options?.multiline ? (
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`${editInputClass} min-h-[72px] resize-y ${options.mono ? 'font-mono' : ''}`}
        />
      ) : (
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={`${editInputClass} ${options?.mono ? 'font-mono' : ''}`}
        />
      )}
    </div>
  );

  const renderPasswordEditCard = (label: string) => (
    <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className="flex items-center justify-between gap-3">
        <input
          type={showPassword ? 'text' : 'password'}
          value={form.password}
          onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
          className={`${editInputClass} font-mono`}
          placeholder={t.credentials.passwordPlaceholder}
        />
        <button
          type="button"
          onClick={() => setShowPassword((value) => !value)}
          className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50 shrink-0"
        >
          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          {showPassword ? t.credentials.hidePassword : t.credentials.showPassword}
        </button>
      </div>
    </div>
  );


  const createInputClass =
    'w-full bg-transparent text-sm text-gray-800 outline-none placeholder:text-gray-300';

  const renderCreateCard = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    options?: { multiline?: boolean; mono?: boolean; placeholder?: string; extra?: React.ReactNode },
  ) => (
    <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className="flex items-start gap-2">
        {options?.multiline ? (
          <textarea
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={options.placeholder}
            className={`${createInputClass} min-h-[88px] resize-y ${options.mono ? 'font-mono' : ''}`}
          />
        ) : (
          <input
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={options?.placeholder}
            className={`${createInputClass} ${options?.mono ? 'font-mono' : ''}`}
          />
        )}
        {options?.extra}
      </div>
    </div>
  );

  const renderCreatePasswordCard = (label: string) => (
    <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
      <div className="text-xs text-gray-500 mb-1">{label}</div>
      <div className="flex items-center gap-2">
        <input
          type={showPassword ? 'text' : 'password'}
          value={form.password}
          onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
          className={`${createInputClass} font-mono`}
        />
        <button
          type="button"
          onClick={() => setShowPassword((value) => !value)}
          className="rounded-lg border border-primary-100 px-2 py-1 text-gray-600 hover:bg-gray-50 shrink-0"
          title={showPassword ? t.credentials.hidePassword : t.credentials.showPassword}
        >
          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-full w-full overflow-hidden bg-background">
      <section className="w-80 shrink-0 border-r border-primary-100 bg-white flex flex-col">
        <div className="p-4 border-b border-primary-100 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-gray-800">{t.credentials.title}</h2>
              <p className="text-xs text-gray-500 mt-0.5">{t.credentials.subtitle}</p>
            </div>
            <button
              onClick={startCreate}
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-2 text-sm text-white hover:opacity-90"
              title={t.credentials.newCredential}
            >
              <Plus className="w-4 h-4" />
              {t.credentials.new}
            </button>
          </div>
          <div className="relative">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t.credentials.searchPlaceholder}
              className="w-full rounded-lg border border-primary-100 px-3 py-2 pr-9 text-sm outline-none focus:border-accent"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={t.credentials.clearSearch}
                title={t.credentials.clearSearch}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
              >
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-gray-400 text-white">
                  <X className="w-2.5 h-2.5" strokeWidth={3} />
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-4 text-sm text-gray-500">{t.common.loading}</div>
          ) : listNodes.length === 0 ? (
            <div className="p-6 text-center text-sm text-gray-500">{t.credentials.empty}</div>
          ) : (
            <ul className="divide-y divide-primary-50">
              {listNodes.map(({ item, children }) => {
                const hasChildren = children.length > 0;
                const collapsed = hasChildren && !search.trim() && Boolean(collapsedParents[item.id]);
                return (
                <li key={item.id}>
                  <div className={`flex items-stretch transition-colors ${selectedId === item.id ? 'bg-primary-50' : 'hover:bg-gray-50'}`}>
                    {hasChildren ? (
                      <button
                        type="button"
                        aria-expanded={!collapsed}
                        aria-label={collapsed ? t.credentials.expandSubAccounts : t.credentials.collapseSubAccounts}
                        title={collapsed ? t.credentials.expandSubAccounts : t.credentials.collapseSubAccounts}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          setCollapsedParents((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
                        }}
                        className="shrink-0 bg-transparent px-2 text-gray-400 hover:text-gray-700"
                      >
                        {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    ) : (
                      <span className="w-8 shrink-0" aria-hidden="true" />
                    )}
                    <button
                      onClick={() => setSelectedId(item.id)}
                      className="min-w-0 flex-1 bg-transparent text-left pr-4 py-3"
                    >
                      <div className="font-medium text-gray-800 truncate">{item.name || t.credentials.untitled}</div>
                      <div className="text-xs text-gray-500 truncate mt-1">
                        {item.account || item.modelName || <span aria-hidden="true">&nbsp;</span>}
                      </div>
                      {renderBadge(item)}
                    </button>
                  </div>
                  {hasChildren && !collapsed && (
                    <ul className="border-t border-primary-50 bg-gray-50/70">
                      {children.map((child) => (
                        <li key={child.id}>
                          <button
                            onClick={() => setSelectedId(child.id)}
                            className={`w-full text-left pl-10 pr-4 py-2.5 transition-colors ${
                              selectedId === child.id ? 'bg-primary-50' : 'hover:bg-gray-50'
                            }`}
                          >
                            <div className="font-medium text-gray-800 truncate text-sm">
                              {child.name || t.credentials.untitled}
                            </div>
                            <div className="text-xs text-gray-500 truncate mt-0.5">
                              {child.account || <span aria-hidden="true">&nbsp;</span>}
                            </div>
                            {renderBadge(child)}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <section className="min-w-0 flex-1 flex flex-col overflow-hidden">
        {error && (
          <div className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>
        )}
        {copyHint && (
          <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
            {copyHint}
          </div>
        )}

        {choosingType ? (
          <div className="flex-1 overflow-y-auto p-6">
            <h3 className="text-xl font-semibold text-gray-800 mb-2">{t.credentials.newCredential}</h3>
            <p className="text-sm text-gray-500 mb-6">{t.credentials.chooseType}</p>
            <div className="max-w-xl grid gap-3">
              {([
                ['api', t.credentials.typeApi],
                ['app', t.credentials.typeApp],
                ['web', t.credentials.typeWeb],
              ] as const).map(([type, label]) => (
                <button
                  key={type}
                  onClick={() => startCreateWithType(type)}
                  className="rounded-xl border border-primary-100 bg-white px-4 py-4 text-left hover:border-accent hover:bg-primary-50 transition-colors"
                >
                  <div className="font-medium text-gray-800">{label}</div>
                </button>
              ))}
              <button
                onClick={cancelForm}
                className="rounded-lg border border-primary-100 px-4 py-2 text-gray-600 hover:bg-gray-50 w-fit"
              >
                {t.common.cancel}
              </button>
            </div>
          </div>
        ) : creating ? (
          <div className="flex-1 overflow-y-auto p-6">
            <h3 className="text-xl font-semibold text-gray-800 mb-1">
              {creating ? t.credentials.newCredential : t.credentials.editCredential}
            </h3>
            <div className="text-sm text-gray-500 mb-4">{typeLabel(t, form.type)}</div>
            <div className="max-w-4xl space-y-4">
              {(() => {
                const createParent = form.parentId ? items.find((item) => item.id === form.parentId) : undefined;
                const showMainAccountId =
                  form.name.includes('京东') ||
                  Boolean(createParent?.name.includes('京东')) ||
                  Boolean(form.mainAccountId);
                const mainAccountCard = showMainAccountId
                  ? renderCreateCard(
                      t.credentials.mainAccountId,
                      form.mainAccountId,
                      (value) => setForm((prev) => ({ ...prev, mainAccountId: value })),
                    )
                  : null;
                return (
                  <>
              {isApiForm && (
                <>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {renderCreateCard(t.credentials.name, form.name, (value) => setForm((prev) => ({ ...prev, name: value })), { placeholder: t.credentials.namePlaceholder })}
                    {renderCreateCard(
                      t.credentials.loginAccount,
                      form.account,
                      (value) => setForm((prev) => ({ ...prev, account: value })),
                      {
                        placeholder: t.credentials.accountPlaceholder,
                        extra: (
                          <>
                            {!lockApiRole && (
                              <div className="flex gap-2 shrink-0">
                                {(['primary', 'sub'] as const).map((role) => (
                                  <button
                                    key={role}
                                    type="button"
                                    onClick={() => setForm((prev) => ({ ...prev, role, parentId: '', parentLabel: '' }))}
                                    className={`rounded-full px-3 py-1.5 text-xs border transition-colors ${
                                      form.role === role
                                        ? 'bg-accent text-white border-accent'
                                        : 'border-primary-100 text-gray-600 hover:bg-gray-50'
                                    }`}
                                  >
                                    {role === 'primary' ? t.credentials.rolePrimary : t.credentials.roleSub}
                                  </button>
                                ))}
                              </div>
                            )}
                            {lockApiRole && (
                              <span
                                className={`inline-flex items-center rounded-full px-3 py-1.5 text-xs shrink-0 ${
                                  form.role === 'sub' || form.parentId
                                    ? 'bg-orange-50 text-orange-700'
                                    : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                {form.role === 'sub' || form.parentId ? t.credentials.roleSub : t.credentials.rolePrimary}
                              </span>
                            )}
                          </>
                        ),
                      },
                    )}
                    {renderCreateCard(t.credentials.modelName, form.modelName, (value) => setForm((prev) => ({ ...prev, modelName: value })), { placeholder: t.credentials.modelNamePlaceholder })}
                    {renderCreatePasswordCard(t.credentials.accountPassword)}
                    {renderCreateCard(t.credentials.loginLink, form.link, (value) => setForm((prev) => ({ ...prev, link: value })), { placeholder: t.credentials.linkPlaceholder })}
                    {renderCreateCard(t.credentials.phone, form.phone, (value) => setForm((prev) => ({ ...prev, phone: value })), { placeholder: t.credentials.phonePlaceholder })}
                  </div>
                  {(requiresSubAffiliation || editingStandaloneSub) && (
                    requiresSubAffiliation && apiPrimaries.length > 0 ? (
                      <div className="rounded-xl border border-primary-100 bg-white p-4">
                        <div className="text-xs text-gray-500 mb-1">{t.credentials.parentAccount} *</div>
                        <select
                          value={form.parentId}
                          onChange={(event) =>
                            setForm((prev) => ({ ...prev, parentId: event.target.value, parentLabel: '' }))
                          }
                          className="w-full bg-transparent text-sm text-gray-800 outline-none"
                        >
                          <option value="">{t.credentials.parentAccountPlaceholder}</option>
                          {apiPrimaries.map((primary) => (
                            <option key={primary.id} value={primary.id}>
                              {primary.name || t.credentials.untitled}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      renderCreateCard(
                        `${t.credentials.parentLabel}${requiresSubAffiliation ? ' *' : ''}`,
                        form.parentLabel,
                        (value) => setForm((prev) => ({ ...prev, parentLabel: value })),
                        { placeholder: t.credentials.parentLabelPlaceholder },
                      )
                    )
                  )}
                  {mainAccountCard}
                  {renderCreateCard(t.credentials.docUrl, form.docUrl, (value) => setForm((prev) => ({ ...prev, docUrl: value })), { placeholder: t.credentials.docUrlPlaceholder })}
                  {renderCreateCard(t.credentials.curlExample, form.curlExample, (value) => setForm((prev) => ({ ...prev, curlExample: value })), { multiline: true, mono: true, placeholder: t.credentials.curlExamplePlaceholder })}
                  {renderCreateCard(t.credentials.notes, form.notes, (value) => setForm((prev) => ({ ...prev, notes: value })), { multiline: true, placeholder: t.credentials.notesPlaceholder })}
                </>
              )}

              {isAppForm && (
                <>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {renderCreateCard(t.credentials.appName, form.name, (value) => setForm((prev) => ({ ...prev, name: value })), { placeholder: t.credentials.appNamePlaceholder })}
                    {renderCreateCard(t.credentials.account, form.account, (value) => setForm((prev) => ({ ...prev, account: value })), { placeholder: t.credentials.accountPlaceholder })}
                    <div className={showMainAccountId ? undefined : 'md:col-span-2'}>
                      {renderCreatePasswordCard(t.credentials.password)}
                    </div>
                    {mainAccountCard}
                  </div>
                </>
              )}

              {isWebForm && (
                <>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {renderCreateCard(t.credentials.websiteName, form.name, (value) => setForm((prev) => ({ ...prev, name: value })), { placeholder: t.credentials.websiteNamePlaceholder })}
                    {renderCreateCard(t.credentials.account, form.account, (value) => setForm((prev) => ({ ...prev, account: value })), { placeholder: t.credentials.accountPlaceholder })}
                    {renderCreatePasswordCard(t.credentials.password)}
                    {renderCreateCard(t.credentials.link, form.link, (value) => setForm((prev) => ({ ...prev, link: value })), { placeholder: t.credentials.linkPlaceholder })}
                  </div>
                  {mainAccountCard}
                </>
              )}

              {isLegacyForm && (
                <>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {renderCreateCard(t.credentials.name, form.name, (value) => setForm((prev) => ({ ...prev, name: value })), { placeholder: t.credentials.namePlaceholder })}
                    {renderCreateCard(t.credentials.account, form.account, (value) => setForm((prev) => ({ ...prev, account: value })), { placeholder: t.credentials.accountPlaceholder })}
                    <div className={showMainAccountId ? undefined : 'md:col-span-2'}>
                      {renderCreatePasswordCard(t.credentials.password)}
                    </div>
                    {mainAccountCard}
                  </div>
                  {renderCreateCard(t.credentials.notes, form.notes, (value) => setForm((prev) => ({ ...prev, notes: value })), { multiline: true, placeholder: t.credentials.notesPlaceholder })}
                </>
              )}
                  </>
                );
              })()}
              <div className="flex gap-3 pt-2">
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="rounded-lg bg-accent px-4 py-2 text-white hover:opacity-90 disabled:opacity-60"
                >
                  {t.common.save}
                </button>
                <button
                  onClick={cancelForm}
                  disabled={saving}
                  className="rounded-lg border border-primary-100 px-4 py-2 text-gray-600 hover:bg-gray-50"
                >
                  {t.common.cancel}
                </button>
              </div>
            </div>
          </div>
        ) : selected ? (
          <div className="flex-1 overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                {selected.parentId && items.some((item) => item.id === selected.parentId) && (
                  <button
                    type="button"
                    onClick={() => setSelectedId(selected.parentId)}
                    className="mb-2 inline-flex items-center gap-1 text-sm text-gray-600 hover:text-accent"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    {t.credentials.backToParent}
                  </button>
                )}
                <div className="flex items-center gap-2 text-accent mb-2">
                  <KeyRound className="w-5 h-5" />
                  <span className="text-sm">{t.credentials.detail}</span>
                </div>
                {editing && selected.type !== 'api' ? (
                  <input
                    value={form.name}
                    onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                    className="w-full bg-transparent text-2xl font-semibold text-gray-800 outline-none"
                    placeholder={selected.type === 'app' ? t.credentials.appNamePlaceholder : selected.type === 'web' ? t.credentials.websiteNamePlaceholder : t.credentials.namePlaceholder}
                  />
                ) : (
                  <h3 className="text-2xl font-semibold text-gray-800">
                    {(editing ? form.name : selected.name) || t.credentials.untitled}
                  </h3>
                )}
                {renderBadge(selected)}
              </div>
              <div className="flex flex-wrap gap-2 justify-end">
                {editing ? (
                  <>
                    <button
                      onClick={handleSave}
                      disabled={saving}
                      className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-2 text-sm text-white hover:opacity-90 disabled:opacity-60"
                    >
                      {t.common.save}
                    </button>
                    <button
                      onClick={cancelForm}
                      disabled={saving}
                      className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                    >
                      {t.common.cancel}
                    </button>
                  </>
                ) : (
                  <>
                {selected.type === 'api' && selected.role === 'primary' && (
                  <button
                    onClick={() =>
                      startCreateWithType('api', { parentId: selected.id, role: 'sub' })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                  >
                    <Plus className="w-4 h-4" />
                    {t.credentials.addSubAccount}
                  </button>
                )}
                <button
                  onClick={() => setSharing(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  <Share2 className="w-4 h-4" />
                  {t.credentials.share}
                </button>
                <button
                  onClick={startEdit}
                  className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  <Pencil className="w-4 h-4" />
                  {t.common.edit}
                </button>
                <button
                  onClick={handleDelete}
                  disabled={saving}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="w-4 h-4" />
                  {t.common.delete}
                </button>
                  </>
                )}
              </div>
            </div>

            <div className="max-w-4xl space-y-4">
              {selected.type === 'api' && (
                <>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {editing
                        ? renderEditCard(t.credentials.accountInfo, form.name, (value) => setForm((prev) => ({ ...prev, name: value })), { placeholder: t.credentials.namePlaceholder })
                        : renderFieldCard(t.credentials.accountInfo, selected.name)}
                      {editing
                        ? renderEditCard(t.credentials.loginAccount, form.account, (value) => setForm((prev) => ({ ...prev, account: value })), { placeholder: t.credentials.accountPlaceholder })
                        : renderFieldCard(t.credentials.loginAccount, selected.account, {
                        copyLabel: t.credentials.copiedAccount,
                      })}
                      {editing
                        ? renderEditCard(t.credentials.modelName, form.modelName, (value) => setForm((prev) => ({ ...prev, modelName: value })), { placeholder: t.credentials.modelNamePlaceholder })
                        : renderFieldCard(t.credentials.modelName, selected.modelName)}
                      {editing ? renderPasswordEditCard(t.credentials.accountPassword) : (
                      <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
                        <div className="text-xs text-gray-500 mb-1">{t.credentials.accountPassword}</div>
                        <div className="flex items-center justify-between gap-3">
                          <div className="font-mono text-gray-800 break-all">
                            {selected.password ? (showPassword ? selected.password : '••••••••') : <span aria-hidden="true">&nbsp;</span>}
                          </div>
                          <div className="flex gap-2">
                            {selected.password && (
                            <button
                              onClick={() => setShowPassword((value) => !value)}
                              className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
                            >
                              {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              {showPassword ? t.credentials.hidePassword : t.credentials.showPassword}
                            </button>
                            )}
                            {selected.password && (
                              <button
                                onClick={() => copyText(selected.password, t.credentials.copiedPassword)}
                                className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                {t.credentials.copy}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      )}
                      {editing
                        ? renderEditCard(t.credentials.loginLink, form.link, (value) => setForm((prev) => ({ ...prev, link: value })), { placeholder: t.credentials.linkPlaceholder })
                        : renderFieldCard(t.credentials.loginLink, selected.link, { link: true })}
                      {editing
                        ? renderEditCard(t.credentials.phone, form.phone, (value) => setForm((prev) => ({ ...prev, phone: value })), { placeholder: t.credentials.phonePlaceholder })
                        : renderFieldCard(t.credentials.phone, selected.phone, {
                        copyLabel: t.credentials.copiedPhone,
                      })}
                  </div>
                  {(selected.name.includes('京东') || Boolean(selected.mainAccountId) || (editing && form.name.includes('京东')) || Boolean(items.find((item) => item.id === selected.parentId)?.name.includes('京东'))) && (
                    editing
                      ? renderEditCard(t.credentials.mainAccountId, form.mainAccountId, (value) => setForm((prev) => ({ ...prev, mainAccountId: value })))
                      : renderFieldCard(t.credentials.mainAccountId, selected.mainAccountId, { copyLabel: t.credentials.copy })
                  )}
                  {selected.role === 'sub' && !selected.parentId && (selected.parentLabel || editing) && (
                    editing
                      ? renderEditCard(t.credentials.parentLabel, form.parentLabel, (value) => setForm((prev) => ({ ...prev, parentLabel: value })), { placeholder: t.credentials.parentLabelPlaceholder })
                      : renderFieldCard(t.credentials.parentLabel, selected.parentLabel)
                  )}
                  {editing
                    ? renderEditCard(t.credentials.docUrl, form.docUrl, (value) => setForm((prev) => ({ ...prev, docUrl: value })), { placeholder: t.credentials.docUrlPlaceholder })
                    : renderFieldCard(t.credentials.docUrl, selected.docUrl, { link: true })}
                  {editing
                    ? renderEditCard(t.credentials.curlExample, form.curlExample, (value) => setForm((prev) => ({ ...prev, curlExample: value })), { multiline: true, mono: true, placeholder: t.credentials.curlExamplePlaceholder })
                    : renderFieldCard(t.credentials.curlExample, selected.curlExample, {
                    mono: true,
                    multiline: true,
                    copyLabel: t.credentials.copiedCurl,
                  })}
                  {editing
                    ? renderEditCard(t.credentials.notes, form.notes, (value) => setForm((prev) => ({ ...prev, notes: value })), { multiline: true, placeholder: t.credentials.notesPlaceholder })
                    : renderFieldCard(t.credentials.notes, selected.notes, { multiline: true })}
                  {selectedChildren.length > 0 && (
                    <div className="rounded-xl border border-primary-100 bg-white p-4">
                      <div className="text-xs text-gray-500 mb-2">{t.credentials.roleSub}</div>
                      <div className="space-y-2">
                        {selectedChildren.map((child) => (
                          <button
                            key={child.id}
                            onClick={() => setSelectedId(child.id)}
                            className="w-full text-left rounded-lg border border-primary-50 px-3 py-2 hover:bg-gray-50"
                          >
                            <div className="font-medium text-gray-800 text-sm">{child.name}</div>
                            {child.account && <div className="text-xs text-gray-500">{child.account}</div>}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              {selected.type === 'app' && (
                <>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {editing
                    ? renderEditCard(t.credentials.appName, form.name, (value) => setForm((prev) => ({ ...prev, name: value })), { placeholder: t.credentials.appNamePlaceholder })
                    : renderFieldCard(t.credentials.appName, selected.name)}
                  {editing
                    ? renderEditCard(t.credentials.account, form.account, (value) => setForm((prev) => ({ ...prev, account: value })), { placeholder: t.credentials.accountPlaceholder })
                    : renderFieldCard(t.credentials.account, selected.account, {
                    copyLabel: t.credentials.copiedAccount,
                  })}
                  <div className={!(selected.name.includes('京东') || Boolean(selected.mainAccountId) || (editing && form.name.includes('京东')) || Boolean(items.find((item) => item.id === selected.parentId)?.name.includes('京东'))) ? 'md:col-span-2' : undefined}>
                  {editing ? renderPasswordEditCard(t.credentials.password) : (
                  <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
                    <div className="text-xs text-gray-500 mb-1">{t.credentials.password}</div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="font-mono text-gray-800 break-all">
                        {selected.password ? (showPassword ? selected.password : '••••••••') : <span aria-hidden="true">&nbsp;</span>}
                      </div>
                      <div className="flex gap-2">
                        {selected.password && (
                        <button
                          onClick={() => setShowPassword((value) => !value)}
                          className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
                        >
                          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {showPassword ? t.credentials.hidePassword : t.credentials.showPassword}
                        </button>
                        )}
                        {selected.password && (
                          <button
                            onClick={() => copyText(selected.password, t.credentials.copiedPassword)}
                            className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            {t.credentials.copy}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  )}
                  </div>
                                  {(selected.name.includes('京东') || Boolean(selected.mainAccountId) || (editing && form.name.includes('京东')) || Boolean(items.find((item) => item.id === selected.parentId)?.name.includes('京东'))) && (
                    editing
                      ? renderEditCard(t.credentials.mainAccountId, form.mainAccountId, (value) => setForm((prev) => ({ ...prev, mainAccountId: value })))
                      : renderFieldCard(t.credentials.mainAccountId, selected.mainAccountId, { copyLabel: t.credentials.copy })
                  )}
                  </div>
</>
              )}

              {selected.type === 'web' && (
                <>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {editing
                    ? renderEditCard(t.credentials.websiteName, form.name, (value) => setForm((prev) => ({ ...prev, name: value })), { placeholder: t.credentials.websiteNamePlaceholder })
                    : renderFieldCard(t.credentials.websiteName, selected.name)}
                  {editing
                    ? renderEditCard(t.credentials.account, form.account, (value) => setForm((prev) => ({ ...prev, account: value })), { placeholder: t.credentials.accountPlaceholder })
                    : renderFieldCard(t.credentials.account, selected.account, {
                    copyLabel: t.credentials.copiedAccount,
                  })}
                  {editing ? renderPasswordEditCard(t.credentials.password) : (
                  <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
                    <div className="text-xs text-gray-500 mb-1">{t.credentials.password}</div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="font-mono text-gray-800 break-all">
                        {selected.password ? (showPassword ? selected.password : '••••••••') : <span aria-hidden="true">&nbsp;</span>}
                      </div>
                      <div className="flex gap-2">
                        {selected.password && (
                        <button
                          onClick={() => setShowPassword((value) => !value)}
                          className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
                        >
                          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {showPassword ? t.credentials.hidePassword : t.credentials.showPassword}
                        </button>
                        )}
                        {selected.password && (
                          <button
                            onClick={() => copyText(selected.password, t.credentials.copiedPassword)}
                            className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            {t.credentials.copy}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  )}
                  {editing
                    ? renderEditCard(t.credentials.link, form.link, (value) => setForm((prev) => ({ ...prev, link: value })), { placeholder: t.credentials.linkPlaceholder })
                    : renderFieldCard(t.credentials.link, selected.link, { link: true })}
                                  </div>
                  {(selected.name.includes('京东') || Boolean(selected.mainAccountId) || (editing && form.name.includes('京东')) || Boolean(items.find((item) => item.id === selected.parentId)?.name.includes('京东'))) && (
                    editing
                      ? renderEditCard(t.credentials.mainAccountId, form.mainAccountId, (value) => setForm((prev) => ({ ...prev, mainAccountId: value })))
                      : renderFieldCard(t.credentials.mainAccountId, selected.mainAccountId, { copyLabel: t.credentials.copy })
                  )}
</>
              )}

              {(selected.type === 'legacy' || !selected.type) && (
                <>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {editing
                    ? renderEditCard(t.credentials.name, form.name, (value) => setForm((prev) => ({ ...prev, name: value })), { placeholder: t.credentials.namePlaceholder })
                    : renderFieldCard(t.credentials.name, selected.name)}
                  {editing
                    ? renderEditCard(t.credentials.account, form.account, (value) => setForm((prev) => ({ ...prev, account: value })), { placeholder: t.credentials.accountPlaceholder })
                    : renderFieldCard(t.credentials.account, selected.account, {
                    copyLabel: t.credentials.copiedAccount,
                  })}
                  <div className={'md:col-span-2'}>
                  {editing ? renderPasswordEditCard(t.credentials.password) : (
                  <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
                    <div className="text-xs text-gray-500 mb-1">{t.credentials.password}</div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="font-mono text-gray-800 break-all">
                        {selected.password ? (showPassword ? selected.password : '••••••••') : <span aria-hidden="true">&nbsp;</span>}
                      </div>
                      <div className="flex gap-2">
                        {selected.password && (
                        <button
                          onClick={() => setShowPassword((value) => !value)}
                          className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
                        >
                          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {showPassword ? t.credentials.hidePassword : t.credentials.showPassword}
                        </button>
                        )}
                        {selected.password && (
                          <button
                            onClick={() => copyText(selected.password, t.credentials.copiedPassword)}
                            className="inline-flex items-center gap-1 rounded-lg border border-primary-100 px-2.5 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            {t.credentials.copy}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  )}
                  </div>
                                    </div>
                  {(selected.name.includes('京东') || Boolean(selected.mainAccountId) || (editing && form.name.includes('京东')) || Boolean(items.find((item) => item.id === selected.parentId)?.name.includes('京东'))) && (
                    editing
                      ? renderEditCard(t.credentials.mainAccountId, form.mainAccountId, (value) => setForm((prev) => ({ ...prev, mainAccountId: value })))
                      : renderFieldCard(t.credentials.mainAccountId, selected.mainAccountId, { copyLabel: t.credentials.copy })
                  )}
                  {editing
                    ? renderEditCard(t.credentials.notes, form.notes, (value) => setForm((prev) => ({ ...prev, notes: value })), { multiline: true, placeholder: t.credentials.notesPlaceholder })
                    : renderFieldCard(t.credentials.notes, selected.notes, { multiline: true })}
                </>
              )}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
                  <div className="text-xs text-gray-500 mb-1">{t.credentials.createdAt}</div>
                  <div className="text-sm text-gray-800">
                    {selected.createdAt ? new Date(selected.createdAt).toLocaleString(language, { hour12: false }) : <span aria-hidden="true">&nbsp;</span>}
                  </div>
                </div>
                <div className="h-full rounded-xl border border-primary-100 bg-white p-4">
                  <div className="text-xs text-gray-500 mb-1">{t.credentials.updatedAt}</div>
                  <div className="text-sm text-gray-800">
                    {selected.updatedAt ? new Date(selected.updatedAt).toLocaleString(language, { hour12: false }) : <span aria-hidden="true">&nbsp;</span>}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-500 gap-3 p-6">
            <KeyRound className="w-10 h-10 text-primary-200" />
            <div>{t.credentials.selectOrCreate}</div>
            <button
              onClick={startCreate}
              className="inline-flex items-center gap-1 rounded-lg bg-accent px-4 py-2 text-white hover:opacity-90"
            >
              <Plus className="w-4 h-4" />
              {t.credentials.newCredential}
            </button>
          </div>
        )}
      </section>
      {sharing && selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-6"
          onClick={() => setSharing(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h3 className="text-lg font-semibold text-gray-800">{t.credentials.shareTitle}</h3>
              <button
                type="button"
                onClick={() => setSharing(false)}
                className="rounded-lg p-1 text-gray-500 hover:bg-gray-50"
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-primary-100 bg-gray-50 p-4 text-sm text-gray-800">
              {shareText(selected)}
            </pre>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSharing(false)}
                className="rounded-lg border border-primary-100 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
              >
                {t.common.close}
              </button>
              <button
                type="button"
                onClick={() => copyText(shareText(selected), t.credentials.copiedAll)}
                className="inline-flex items-center gap-1 rounded-lg bg-accent px-4 py-2 text-sm text-white hover:opacity-90"
              >
                <Copy className="w-4 h-4" />
                {copyHint === t.credentials.copiedAll ? t.credentials.copiedAll : t.credentials.copyAll}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
