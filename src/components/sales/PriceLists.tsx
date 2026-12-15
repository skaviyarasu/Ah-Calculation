import React, { useEffect, useMemo, useState } from 'react';
import type { Pack, Rate } from '../../lib/priceCalculator/index.ts';
import type { Lead, SentPriceList } from '../../lib/salesLeads/index.ts';
import { matchesLead } from '../../lib/salesLeads/index.ts';
import type { PriceListsApi } from './priceListParts.tsx';
import { BatteryPicker, PriceListHistory, PriceListMaker } from './priceListParts.tsx';
import { ErrorBox, Field, KindNotice, LinkButton, errorText, field } from '../vehicleService/ui.tsx';

export interface PriceListsScreenApi extends PriceListsApi {
  listPacks(): Promise<Pack[]>;
  listRates(): Promise<Rate[]>;
  listLeads(): Promise<Lead[]>;
  /** Admin: owner id → name. */
  listOwnerNames(): Promise<Record<string, string>>;
}

/**
 * KAN-143: Sales → Price lists. 1. choose the lead (the customer), 2. tick the batteries they want,
 * 3. share or download the price list (Genie logo, valid for 7 days). Every price list sent is kept
 * against its lead and listed here; an old one can be sent again as it was.
 */
export default function PriceLists({
  api,
  me,
  isAdmin,
  onOpenLead,
  initial,
}: {
  api: PriceListsScreenApi;
  me: { id: string; name: string };
  isAdmin: boolean;
  /** Open the lead on the Leads screen (to add a new lead or change details). */
  onOpenLead?: (leadId: string | null) => void;
  /** UI audit: start with this lead chosen. */
  initial?: { leadId?: string };
}) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [rates, setRates] = useState<Rate[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [owners, setOwners] = useState<Record<string, string>>({});
  const [sent, setSent] = useState<SentPriceList[]>([]);
  const [leadId, setLeadId] = useState<string | null>(initial?.leadId ?? null);
  const [query, setQuery] = useState('');
  const [historyQuery, setHistoryQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [p, r, l, s, o] = await Promise.all([api.listPacks(), api.listRates(), api.listLeads(), api.listPriceLists(), isAdmin ? api.listOwnerNames() : Promise.resolve({})]);
        if (cancelled) return;
        setPacks(p);
        setRates(r);
        setLeads(l);
        setSent(s);
        setOwners(o);
      } catch (e) {
        if (!cancelled) setError(errorText(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, isAdmin]);

  const lead = leads.find((l) => l.id === leadId) ?? null;
  const matches = useMemo(() => (query.trim() ? leads.filter((l) => matchesLead(l, query)).slice(0, 8) : leads.slice(0, 8)), [leads, query]);
  const shownHistory = sent.filter((p) => !historyQuery.trim() || matchesLead({ name: p.lead_name, company: p.lead_company, phone: p.lead_phone, location: p.lead_location ?? '' }, historyQuery));
  const preparedBy = lead && isAdmin && lead.owner_id !== me.id ? owners[lead.owner_id] ?? me.name : me.name;
  const onSent = (row: SentPriceList) => setSent((old) => [row, ...old]);
  const replaceLead = (l: Lead) => setLeads((old) => old.map((x) => (x.id === l.id ? l : x)));

  if (loading) return <p className="text-sm text-genie-text-secondary">Loading price lists…</p>;

  return (
    <div className="flex flex-col gap-4">
      <ErrorBox message={error} />
      <section className="genie-card">
        <div>
          <h3 className="genie-card-title">1. Choose the lead</h3>
          <p className="text-xs text-genie-text-secondary">The customer the price list is for. {isAdmin ? 'You see every salesperson’s leads.' : 'Only your own leads are shown.'}</p>
        </div>
        {lead ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-genie-md border border-genie-border p-3">
            <div className="min-w-0 text-sm">
              <span className="block font-medium">
                {lead.name}
                {lead.company ? <span className="font-normal text-genie-text-secondary"> · {lead.company}</span> : null}
              </span>
              <span className="block text-genie-text-secondary">
                {lead.phone} · {lead.location}
                {isAdmin && lead.owner_id !== me.id ? ` · ${owners[lead.owner_id] ?? 'another salesperson'}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {onOpenLead && <LinkButton onClick={() => onOpenLead(lead.id)}>Open lead</LinkButton>}
              <LinkButton onClick={() => setLeadId(null)}>Choose another lead</LinkButton>
            </div>
          </div>
        ) : leads.length === 0 ? (
          <KindNotice title="No leads yet" next="Next: add the customer as a lead in Leads, then come back." actions={onOpenLead ? <LinkButton onClick={() => onOpenLead(null)}>Go to Leads</LinkButton> : undefined} />
        ) : (
          <>
            <Field label="Search name, company, phone or place" className="w-full">
              <input className={field} value={query} type="search" onChange={(e) => setQuery(e.target.value)} />
            </Field>
            {matches.length === 0 ? (
              <p className="text-sm text-genie-text-secondary">No lead matches “{query}”.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-genie-border">
                {matches.map((l) => (
                  <li key={l.id}>
                    <button
                      type="button"
                      className="flex min-h-12 w-full flex-wrap items-center justify-between gap-x-4 py-2 text-left hover:bg-genie-muted"
                      onClick={() => {
                        setError(null);
                        setLeadId(l.id);
                      }}
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-genie-text">
                          {l.name}
                          {l.company ? <span className="font-normal text-genie-text-secondary"> · {l.company}</span> : null}
                        </span>
                        <span className="block text-sm text-genie-text-secondary">
                          {l.phone} · {l.location}
                        </span>
                      </span>
                      <span className="text-sm text-genie-text-secondary">Choose ›</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!query.trim() && leads.length > matches.length && <p className="text-xs text-genie-text-secondary">Showing the 8 most recent of {leads.length} leads: search to find others.</p>}
          </>
        )}
      </section>

      {lead && (
        <>
          <BatteryPicker api={api} lead={lead} packs={packs} rates={rates} onChanged={replaceLead} onError={setError} />
          <PriceListMaker api={api} lead={lead} packs={packs} rates={rates} preparedBy={preparedBy} onSent={onSent} onError={setError} />
        </>
      )}

      <div className="flex flex-col gap-2">
        {sent.length > 0 && (
          <Field label="Search price lists sent (lead, company, phone or place)" className="w-full">
            <input className={field} value={historyQuery} type="search" onChange={(e) => setHistoryQuery(e.target.value)} />
          </Field>
        )}
        <PriceListHistory
          api={api}
          lists={shownHistory}
          preparedBy={me.name}
          title="Price lists sent"
          showLead
          onOpenLead={(id) => {
            setLeadId(id);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSent={onSent}
          onError={setError}
        />
      </div>
    </div>
  );
}
