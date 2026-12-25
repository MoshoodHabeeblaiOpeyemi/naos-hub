import { useEffect, useState, useMemo } from 'react';
import { db } from '../firebase';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { Link } from 'react-router-dom';

function formatRoleBadge(role) {
  if (!role || role.toLowerCase() === 'member') return null;
  const lower = role.toLowerCase();
  if (lower === 'pro1') return 'PRO I';
  if (lower === 'pro2') return 'PRO II';
  if (lower === 'president') return 'PRESIDENT';
  if (lower === 'vp') return 'VICE PRESIDENT';
  if (lower === 'gen_sec') return 'GEN. SEC.';
  if (lower === 'fin_sec') return 'FIN. SEC.';
  if (lower === 'treasurer') return 'TREASURER';
  if (lower === 'welfare') return 'WELFARE SEC.';
  if (lower === 'social_sec') return 'SOCIAL SEC.';
  return role.toUpperCase();
}

export default function Directory() {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(Boolean(db));
  const [search, setSearch] = useState('');
  const [lgaFilter, setLgaFilter] = useState('');

  useEffect(() => {
    if (!db) return;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDocs(
          query(collection(db, 'users'), where('isVerified', '==', true))
        );
        if (!cancelled) {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
          setMembers(list);
        }
      } catch (err) {
        console.error('[Directory] Failed to load members:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (lgaFilter && m.lga !== lgaFilter) return false;
      if (!q) return true;
      return (
        (m.name && m.name.toLowerCase().includes(q)) ||
        (m.username && m.username.toLowerCase().includes(q)) ||
        (m.dept && m.dept.toLowerCase().includes(q)) ||
        (m.level && m.level.toLowerCase().includes(q)) ||
        (m.lga && m.lga.toLowerCase().includes(q))
      );
    });
  }, [members, search, lgaFilter]);

  return (
    <section className="py-10 bg-naos-gray/30 min-h-[calc(100vh-16rem)]">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-naos-gray/40 pb-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-naos-dark">Member Directory</h1>
            <p className="text-xs sm:text-sm text-naos-text mt-1">
              Connect with verified Oyo State students across faculties at Unilorin.
            </p>
          </div>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 rounded-md border border-naos-gray bg-white px-4 py-2 text-xs font-semibold text-naos-dark hover:bg-naos-gray/20 transition self-start"
          >
            ← Back to Dashboard
          </Link>
        </div>

        {/* Search & Filter */}
        <div className="mb-6 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, @username, department, or level..."
              className="w-full rounded-lg border border-naos-gray bg-white pl-10 pr-4 py-2.5 text-sm text-naos-dark focus:outline-none focus:ring-2 focus:ring-naos-green transition"
            />
            <svg
              className="h-4 w-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <select
            value={lgaFilter}
            onChange={(e) => setLgaFilter(e.target.value)}
            className="rounded-lg border border-naos-gray bg-white px-4 py-2.5 text-sm text-naos-dark focus:outline-none focus:ring-2 focus:ring-naos-green"
          >
            <option value="">All LGAs</option>
            <option value="Oyo East">Oyo East</option>
            <option value="Oyo West">Oyo West</option>
            <option value="Afijio">Afijio</option>
            <option value="Atiba">Atiba</option>
          </select>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-naos-green border-t-transparent" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl bg-white border border-naos-gray/40 p-10 text-center">
            <p className="text-sm text-naos-text/70">No verified members matched your search.</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filtered.map((m) => {
              const roleBadge = formatRoleBadge(m.role);
              const cardContent = (
                <div className="rounded-xl bg-white border border-naos-gray/40 p-5 shadow-xs hover:border-naos-green hover:shadow-md transition flex items-start gap-4 h-full">
                  {m.photoURL ? (
                    <img
                      src={m.photoURL}
                      alt={m.name || m.username}
                      className="h-14 w-14 rounded-full object-cover shrink-0 border border-naos-gray/40"
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                  ) : (
                    <div className="h-14 w-14 rounded-full bg-naos-green/10 text-naos-green flex items-center justify-center font-bold text-lg shrink-0">
                      {(m.name || m.username || 'M').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h2 className="font-bold text-sm text-naos-dark truncate">
                        {m.name || 'NAOS Member'}
                      </h2>
                      {roleBadge && (
                        <span className="rounded-full bg-naos-gold px-2 py-0.5 text-[10px] font-bold text-naos-dark">
                          {roleBadge}
                        </span>
                      )}
                    </div>
                    {m.username && (
                      <p className="text-xs font-semibold text-naos-green">@{m.username}</p>
                    )}
                    <p className="mt-1.5 text-xs text-naos-text/75 truncate">
                      {[m.dept, m.level].filter(Boolean).join(' · ') || 'Member'}
                    </p>
                    {m.lga && (
                      <span className="mt-1 inline-block text-[11px] text-naos-text/60">
                        {m.lga} LGA
                      </span>
                    )}
                  </div>
                </div>
              );

              return m.username ? (
                <Link key={m.id} to={`/profile/${m.username}`} className="block">
                  {cardContent}
                </Link>
              ) : (
                <div key={m.id}>{cardContent}</div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
