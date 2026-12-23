import { useEffect, useState } from 'react';
import { Check, ExternalLink, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { DEFAULT_CREDITS, DEFAULT_FACEBOOK_CONTACTS } from '../lib/default-settings';
import type {
  CreditEntryDTO,
  FacebookContactDTO,
  WeddingSettingsDTO,
} from '../types/wedding';

interface CreditsEditorProps {
  token: string;
  settings: WeddingSettingsDTO;
  onSettingsChange: (next: WeddingSettingsDTO) => void;
}

export function CreditsEditor({ token, settings, onSettingsChange }: CreditsEditorProps) {
  const [credits, setCredits] = useState<CreditEntryDTO[]>(settings.credits);
  const [facebookContacts, setFacebookContacts] = useState<FacebookContactDTO[]>(
    settings.facebookContacts
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCredits(settings.credits);
    setFacebookContacts(settings.facebookContacts);
  }, [settings.credits, settings.facebookContacts]);

  const updateCredit = (index: number, field: 'role' | 'names', value: string) => {
    setCredits((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
    if (savedNotice) setSavedNotice(null);
  };

  const addCreditRow = () => {
    setCredits((prev) => [
      ...prev,
      {
        id: `credit-${Date.now()}`,
        role: 'Others',
        names: '',
      },
    ]);
    if (savedNotice) setSavedNotice(null);
  };

  const removeCreditRow = (index: number) => {
    setCredits((prev) => prev.filter((_, idx) => idx !== index));
    if (savedNotice) setSavedNotice(null);
  };

  const updateFacebook = (
    index: number,
    field: 'name' | 'roleNote' | 'url',
    value: string
  ) => {
    setFacebookContacts((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
    if (savedNotice) setSavedNotice(null);
  };

  const addFacebookRow = () => {
    setFacebookContacts((prev) => [
      ...prev,
      {
        id: `fb-${Date.now()}`,
        name: '',
        roleNote: '',
        url: 'https://web.facebook.com/',
      },
    ]);
    if (savedNotice) setSavedNotice(null);
  };

  const removeFacebookRow = (index: number) => {
    setFacebookContacts((prev) => prev.filter((_, idx) => idx !== index));
    if (savedNotice) setSavedNotice(null);
  };

  const handleSave = async () => {
    const cleanedCredits = credits
      .map((c) => ({
        ...c,
        role: c.role.trim(),
        names: c.names.trim(),
      }))
      .filter((c) => c.role.length > 0 || c.names.length > 0);

    const cleanedFacebook = facebookContacts
      .map((f) => ({
        ...f,
        name: f.name.trim(),
        roleNote: f.roleNote?.trim() || undefined,
        url: f.url.trim(),
      }))
      .filter((f) => f.name.length > 0 && f.url.length > 0);

    if (cleanedCredits.length === 0) {
      setError('Please keep at least one credit entry.');
      return;
    }

    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          credits: cleanedCredits,
          facebookContacts: cleanedFacebook,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Could not save credits updates.');
        return;
      }
      onSettingsChange(data.settings);
      setSavedNotice('Credits, Others, and Facebook links published live to /credits.');
    } catch {
      setError('Connection error while saving credits.');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefaults = () => {
    setCredits(DEFAULT_CREDITS);
    setFacebookContacts(DEFAULT_FACEBOOK_CONTACTS);
    setSavedNotice(null);
    setError(null);
  };

  return (
    <section className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E5C28E]/55 bg-white p-5 sm:flex-row sm:items-center dark:border-[#3B1E23] dark:bg-[#1C0D11]">
        <div>
          <h2 className="font-serif text-2xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
            Credits, Others &amp; Facebook Contacts
          </h2>
          <p className="mt-0.5 text-xs text-[#6D3840] dark:text-[#CBB0B4]">
            Customize every line shown on the /credits page—including the Others section and direct
            Facebook Messenger links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={saving}
            onClick={handleRestoreDefaults}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5] px-3.5 text-xs font-medium text-[#6B0F1A] transition-colors hover:bg-[#FCE7E5] disabled:opacity-60 dark:border-[#47242A] dark:bg-[#261116] dark:text-[#F3B6BE] dark:hover:bg-[#35181F] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Credits
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#6B0F1A] px-5 text-xs font-medium text-white transition-colors hover:bg-[#520B13] disabled:opacity-60 dark:bg-[#D47A84] dark:text-[#110709] dark:hover:bg-[#E598A0] whitespace-nowrap shrink-0"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Publishing...' : 'Save & Publish Credits'}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#dc2626]/25 bg-[#dc2626]/5 px-4 py-3 text-sm text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
          {error}
        </div>
      )}

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-xl border border-[#2f6f4e]/25 bg-[#eef6f1] px-4 py-3 text-sm text-[#1f5137] dark:border-[#4ade80]/25 dark:bg-[#143322]/40 dark:text-[#bbf7d0]">
          <Check className="h-4 w-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Production Credits & Others Editor */}
        <div className="rounded-xl border border-[#E5C28E]/55 bg-white p-6 lg:col-span-7 dark:border-[#3B1E23] dark:bg-[#1C0D11]">
          <div className="flex items-center justify-between gap-4 border-b border-[#F2DCDC] pb-4 dark:border-[#3B1E23]">
            <div>
              <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                Credit Entries &amp; Others
              </h3>
              <p className="text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                Edit roles, contributors, or add custom Others rows.
              </p>
            </div>
            <button
              type="button"
              onClick={addCreditRow}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5] px-3 text-xs font-medium text-[#6B0F1A] transition-colors hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#261116] dark:text-[#F3B6BE] dark:hover:bg-[#35181F] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Credit Row
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {credits.map((entry, idx) => (
              <div
                key={entry.id}
                className="grid grid-cols-1 items-center gap-2.5 rounded-lg border border-[#E5C28E]/50 bg-[#FFF5F5]/55 p-3 sm:grid-cols-12 dark:border-[#3B1E23] dark:bg-[#110709]"
              >
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-[11px] font-medium text-[#6D3840] dark:text-[#CBB0B4]">
                    Category / Role
                  </label>
                  <input
                    type="text"
                    value={entry.role}
                    onChange={(e) => updateCredit(idx, 'role', e.target.value)}
                    placeholder="Role or Others"
                    className="h-9 w-full rounded-md border border-[#E5C28E]/70 bg-white px-3 text-xs font-medium text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2]"
                  />
                </div>
                <div className="sm:col-span-7">
                  <label className="mb-1 block text-[11px] font-medium text-[#6D3840] dark:text-[#CBB0B4]">
                    People / Details
                  </label>
                  <input
                    type="text"
                    value={entry.names}
                    onChange={(e) => updateCredit(idx, 'names', e.target.value)}
                    placeholder="Names or notes"
                    className="h-9 w-full rounded-md border border-[#E5C28E]/70 bg-white px-3 text-xs text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2]"
                  />
                </div>
                <div className="flex justify-end sm:col-span-1 sm:pt-4">
                  <button
                    type="button"
                    onClick={() => removeCreditRow(idx)}
                    aria-label={`Remove ${entry.role || 'credit row'}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#6D3840] transition-colors hover:bg-[#fef2f2] hover:text-[#dc2626] dark:text-[#CBB0B4] dark:hover:bg-[#7f1d1d]/30 dark:hover:text-[#fca5a5]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Facebook Direct Message Links Editor */}
        <div className="rounded-xl border border-[#E5C28E]/55 bg-white p-6 lg:col-span-5 dark:border-[#3B1E23] dark:bg-[#1C0D11]">
          <div className="flex items-center justify-between gap-4 border-b border-[#F2DCDC] pb-4 dark:border-[#3B1E23]">
            <div>
              <h3 className="font-serif text-xl font-medium text-[#2A080C] dark:text-[#FAF2F2]">
                Facebook Direct Links
              </h3>
              <p className="text-xs text-[#6D3840] dark:text-[#CBB0B4]">
                Shown on /credits &amp; Guest Portal for offline RSVPs.
              </p>
            </div>
            <button
              type="button"
              onClick={addFacebookRow}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5] px-3 text-xs font-medium text-[#6B0F1A] transition-colors hover:bg-[#FCE7E5] dark:border-[#47242A] dark:bg-[#261116] dark:text-[#F3B6BE] dark:hover:bg-[#35181F] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Link
            </button>
          </div>

          <div className="mt-4 space-y-3">
            {facebookContacts.map((contact, idx) => (
              <div
                key={contact.id}
                className="space-y-2.5 rounded-lg border border-[#E5C28E]/50 bg-[#FFF5F5]/55 p-3.5 dark:border-[#3B1E23] dark:bg-[#110709]"
              >
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                  <div className="sm:col-span-6">
                    <label className="mb-1 block text-[11px] font-medium text-[#6D3840] dark:text-[#CBB0B4]">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={contact.name}
                      onChange={(e) => updateFacebook(idx, 'name', e.target.value)}
                      placeholder="Full name"
                      className="h-9 w-full rounded-md border border-[#E5C28E]/70 bg-white px-3 text-xs font-medium text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2]"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-[11px] font-medium text-[#6D3840] dark:text-[#CBB0B4]">
                      Role (Optional)
                    </label>
                    <input
                      type="text"
                      value={contact.roleNote ?? ''}
                      onChange={(e) => updateFacebook(idx, 'roleNote', e.target.value)}
                      placeholder="Developer / Host"
                      className="h-9 w-full rounded-md border border-[#E5C28E]/70 bg-white px-3 text-xs text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2]"
                    />
                  </div>
                  <div className="flex items-end justify-end sm:col-span-1">
                    <button
                      type="button"
                      onClick={() => removeFacebookRow(idx)}
                      aria-label={`Remove ${contact.name || 'Facebook contact'}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[#6D3840] transition-colors hover:bg-[#fef2f2] hover:text-[#dc2626] dark:text-[#CBB0B4] dark:hover:bg-[#7f1d1d]/30 dark:hover:text-[#fca5a5]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 flex items-center justify-between text-[11px] font-medium text-[#6D3840] dark:text-[#CBB0B4]">
                    <span>Facebook Profile URL</span>
                    {contact.url && (
                      <a
                        href={contact.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#6B0F1A] hover:underline dark:text-[#D47A84]"
                      >
                        Test link
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </label>
                  <input
                    type="url"
                    value={contact.url}
                    onChange={(e) => updateFacebook(idx, 'url', e.target.value)}
                    placeholder="https://web.facebook.com/..."
                    className="h-9 w-full rounded-md border border-[#E5C28E]/70 bg-white px-3 font-mono text-xs text-[#2A080C] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#1C0D11] dark:text-[#FAF2F2]"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
