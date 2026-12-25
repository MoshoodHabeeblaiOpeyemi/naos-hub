import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { db } from '../firebase';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  limit,
  onSnapshot,
} from 'firebase/firestore';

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
  return role.replace(/_/g, ' ').toUpperCase();
}

function getSafeExternalUrl(url) {
  if (!url || typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function getHandleDisplay(url, fallbackLabel) {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length > 0) {
      const last = segments[segments.length - 1];
      return parsed.hostname.includes('wa.me') ? `+${last}` : `@${last}`;
    }
    return fallbackLabel;
  } catch {
    return fallbackLabel;
  }
}

const SOCIAL_META = [
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    pillBg: 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800',
    iconColor: 'text-emerald-600',
    icon: (
      <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
        <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
      </svg>
    ),
  },
  {
    key: 'instagram',
    label: 'Instagram',
    pillBg: 'bg-pink-50 hover:bg-pink-100 border-pink-200 text-pink-900',
    iconColor: 'text-pink-600',
    icon: (
      <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
        <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" />
      </svg>
    ),
  },
  {
    key: 'x',
    label: 'X (Twitter)',
    pillBg: 'bg-neutral-100 hover:bg-neutral-200 border-neutral-300 text-neutral-900',
    iconColor: 'text-neutral-800',
    icon: (
      <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
  {
    key: 'linkedin',
    label: 'LinkedIn',
    pillBg: 'bg-sky-50 hover:bg-sky-100 border-sky-200 text-sky-900',
    iconColor: 'text-sky-700',
    icon: (
      <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    ),
  },
];

export default function PublicProfile({ userProfile }) {
  const { username } = useParams();
  const navigate = useNavigate();
  const cleanUsername = (username || '').toLowerCase().replace(/^@+/, '');

  const [profile, setProfile]               = useState(null);
  const [privatePhone, setPrivatePhone]     = useState('');
  const [loading, setLoading]               = useState(Boolean(db && cleanUsername));
  const [notFound, setNotFound]             = useState(!db || !cleanUsername);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState(null);
  const [recentPosts, setRecentPosts]       = useState([]);
  const [postsAccessible, setPostsAccessible] = useState(false);

  const viewerRole = (userProfile?.role || '').toLowerCase();
  const viewerVerified =
    userProfile?.isVerified === true ||
    viewerRole === 'pro1' ||
    viewerRole === 'pro2' ||
    viewerRole === 'president';

  useEffect(() => {
    if (!db || !cleanUsername) return;

    let profileUnsub = null;
    let cancelled = false;

    // Step 1: lookup user document by username
    getDocs(query(collection(db, 'users'), where('username', '==', cleanUsername), limit(1)))
      .then((snap) => {
        if (cancelled) return;
        if (snap.empty) {
          setNotFound(true);
          setLoading(false);
          return;
        }

        const docSnap = snap.docs[0];

        // Step 2: live listener on that user document
        profileUnsub = onSnapshot(
          docSnap.ref,
          async (liveSnap) => {
            if (cancelled) return;
            if (!liveSnap.exists()) {
              setNotFound(true);
              setLoading(false);
              return;
            }

            const data = { id: liveSnap.id, ...liveSnap.data() };
            setProfile(data);
            setNotFound(false);
            setLoading(false);

            // Step 3: only verified authenticated viewers fetch private contact & posts
            if (viewerVerified) {
              try {
                const privSnap = await getDoc(doc(db, 'users_private', liveSnap.id));
                if (!cancelled) {
                  const privPhone = privSnap.exists() ? privSnap.data()?.phone : '';
                  setPrivatePhone(privPhone || data.phone || '');
                }
              } catch {
                // Permission error or missing doc — degrade gracefully
                if (!cancelled) setPrivatePhone(data.phone || '');
              }

              try {
                const postsSnap = await getDocs(
                  query(collection(db, 'posts'), where('authorUid', '==', liveSnap.id))
                );
                if (!cancelled) {
                  setRecentPosts(
                    postsSnap.docs
                      .map((d) => ({ id: d.id, ...d.data() }))
                      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
                      .slice(0, 5)
                  );
                  setPostsAccessible(true);
                }
              } catch (err) {
                console.warn('[PublicProfile] Could not load posts:', err.message);
              }
            }
          },
          (err) => {
            console.error('[PublicProfile] Snapshot error:', err);
            if (!cancelled) {
              setNotFound(true);
              setLoading(false);
            }
          }
        );
      })
      .catch((err) => {
        console.error('[PublicProfile] Error:', err);
        if (!cancelled) {
          setNotFound(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      if (profileUnsub) profileUnsub();
    };
  }, [cleanUsername, viewerVerified]);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(viewerVerified ? '/dashboard' : '/');
    }
  };

  if (loading) {
    return (
      <section className="py-16 bg-naos-gray/30 min-h-[calc(100vh-16rem)] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-naos-green border-t-transparent" />
          <p className="text-xs text-naos-text">Loading profile…</p>
        </div>
      </section>
    );
  }

  if (notFound || !profile) {
    return (
      <section className="py-16 bg-naos-gray/30 min-h-[calc(100vh-16rem)] flex items-center justify-center px-4">
        <div className="max-w-md w-full rounded-2xl bg-white p-8 text-center shadow-sm border border-naos-gray/40">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-naos-green/10 text-naos-green">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
          </div>
          <h1 className="text-xl font-bold text-naos-dark mb-2">Profile Not Found</h1>
          <p className="text-sm text-naos-text/75 mb-6">
            No NAOS member found with username <strong>@{cleanUsername}</strong>.
          </p>
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-2 rounded-md border border-naos-gray bg-white px-5 py-2.5 text-xs font-semibold text-naos-dark hover:bg-naos-gray/20 transition cursor-pointer"
          >
            ← Go Back
          </button>
        </div>
      </section>
    );
  }

  const roleLabel = formatRoleBadge(profile.role);
  const socialsMap = profile.socials || {};
  const visibleSocials = SOCIAL_META.map((meta) => {
    const safeUrl = getSafeExternalUrl(socialsMap[meta.key]);
    return safeUrl ? { ...meta, url: safeUrl } : null;
  }).filter(Boolean);

  const visiblePhone = viewerVerified && privatePhone ? String(privatePhone).trim() : '';
  const whatsappUrl = getSafeExternalUrl(socialsMap.whatsapp);

  return (
    <section className="py-8 sm:py-12 bg-naos-gray/40 min-h-[calc(100vh-16rem)]">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 space-y-6">

        {/* Top navigation row */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-2 rounded-md border border-naos-gray bg-white px-4 py-2 text-xs font-semibold text-naos-dark hover:bg-naos-gray/20 transition shadow-2xs cursor-pointer"
          >
            ← Back
          </button>
          <Link
            to={viewerVerified ? '/feed' : '/'}
            className="inline-flex items-center gap-1.5 rounded-md border border-naos-green/30 bg-white px-4 py-2 text-xs font-semibold text-naos-green hover:bg-naos-green hover:text-white transition shadow-2xs"
          >
            {viewerVerified ? 'Community Feed →' : 'NAOS Home →'}
          </Link>
        </div>

        {/* ── Header & Identity Card ─────────────────────────────────────── */}
        <div className="rounded-2xl bg-white border border-naos-gray/50 shadow-sm overflow-hidden">
          {/* Decorative Banner */}
          <div className="relative h-32 sm:h-40 bg-gradient-to-br from-naos-green via-naos-green to-naos-dark overflow-hidden">
            <div
              aria-hidden="true"
              className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-naos-gold/15 blur-xl"
            />
            <div
              aria-hidden="true"
              className="absolute left-8 -bottom-16 h-40 w-40 rounded-full bg-white/10 blur-xl"
            />
            <div className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-naos-gold/60 via-naos-gold to-naos-gold/60" />
          </div>

          <div className="px-5 sm:px-8 pb-7">
            {/* Avatar + Name + Badges */}
            <div className="-mt-14 sm:-mt-16 mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-4">
                {profile.photoURL && failedPhotoUrl !== profile.photoURL ? (
                  <img
                    src={profile.photoURL}
                    alt={profile.name || profile.username}
                    className="h-24 w-24 sm:h-28 sm:w-28 rounded-full object-cover border-4 border-white bg-white shadow-lg ring-2 ring-naos-gold/40 shrink-0"
                    onError={() => setFailedPhotoUrl(profile.photoURL)}
                  />
                ) : (
                  <div className="h-24 w-24 sm:h-28 sm:w-28 rounded-full bg-naos-green text-naos-gold border-4 border-white shadow-lg ring-2 ring-naos-gold/40 flex items-center justify-center text-3xl sm:text-4xl font-extrabold shrink-0">
                    {(profile.name || profile.username || 'M').charAt(0).toUpperCase()}
                  </div>
                )}

                <div className="sm:pb-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-2xl sm:text-3xl font-extrabold text-naos-dark tracking-tight">
                      {profile.name || 'NAOS Member'}
                    </h1>
                    {roleLabel && (
                      <span className="inline-flex items-center rounded-full bg-naos-gold px-3 py-0.5 text-[11px] font-bold text-naos-dark shadow-xs border border-yellow-600/20">
                        {roleLabel}
                      </span>
                    )}
                    {profile.isVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200">
                        <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                        Verified Member
                      </span>
                    )}
                  </div>
                  {profile.username && (
                    <p className="mt-0.5 text-sm font-semibold text-naos-green">
                      @{profile.username}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Bio */}
            <div className="mb-6 rounded-xl bg-naos-gray/40 border border-naos-gray/50 px-4 py-3.5">
              {profile.bio ? (
                <p className="text-sm text-naos-text leading-relaxed whitespace-pre-line">
                  {profile.bio}
                </p>
              ) : (
                <p className="text-sm text-naos-text/50 italic">No bio yet</p>
              )}
            </div>

            {/* Academic Summary Pills */}
            <div className="grid grid-cols-1 xs:grid-cols-3 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-naos-gray/50 bg-white px-4 py-3 shadow-2xs">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-naos-text/55">
                  Academic Level
                </span>
                <span className="mt-0.5 block font-bold text-sm text-naos-green">
                  {profile.level || 'N/A'}
                </span>
              </div>
              <div className="rounded-xl border border-naos-gray/50 bg-white px-4 py-3 shadow-2xs">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-naos-text/55">
                  Department
                </span>
                <span className="mt-0.5 block font-bold text-sm text-naos-dark truncate" title={profile.dept}>
                  {profile.dept || 'N/A'}
                </span>
              </div>
              <div className="rounded-xl border border-naos-gray/50 bg-white px-4 py-3 shadow-2xs">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-naos-text/55">
                  Local Government
                </span>
                <span className="mt-0.5 block font-bold text-sm text-naos-dark">
                  {profile.lga || 'N/A'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ── Contact & Socials Card ─────────────────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-1 rounded-2xl bg-white border border-naos-gray/50 shadow-sm p-6 h-fit">
            <h2 className="text-base font-bold text-naos-dark mb-4 flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-naos-gold" />
              Connect &amp; Socials
            </h2>

            {/* Verified-members-only Phone block — hidden completely for unverified/unauthenticated or if empty */}
            {visiblePhone && (
              <div className="mb-4 rounded-xl border border-naos-green/20 bg-naos-green/5 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-naos-green">
                    Phone Number
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-bold text-emerald-700">
                    Verified Only
                  </span>
                </div>
                <a
                  href={`tel:${visiblePhone}`}
                  className="flex items-center gap-2.5 text-sm font-bold text-naos-dark hover:text-naos-green transition"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-naos-green text-white shrink-0">
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                  </span>
                  <span>{visiblePhone}</span>
                </a>
                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 transition"
                  >
                    Message on WhatsApp →
                  </a>
                )}
              </div>
            )}

            {/* Public Social Links */}
            {visibleSocials.length > 0 ? (
              <div className="space-y-2.5">
                {visibleSocials.map((item) => (
                  <a
                    key={item.key}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${item.pillBg}`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className={`shrink-0 ${item.iconColor}`}>{item.icon}</span>
                      <span className="truncate">
                        <span className="block font-bold">{item.label}</span>
                        <span className="block text-[10px] opacity-75 truncate">
                          {getHandleDisplay(item.url, item.label)}
                        </span>
                      </span>
                    </span>
                    <svg className="h-3.5 w-3.5 shrink-0 opacity-60" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                  </a>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-naos-gray bg-naos-gray/30 py-6 px-4 text-center text-xs text-naos-text/55 italic">
                No social links added
              </p>
            )}
          </div>

          {/* ── Recent Posts Card ────────────────────────────────────────── */}
          <div className="lg:col-span-2 rounded-2xl bg-white border border-naos-gray/50 shadow-sm p-6">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-naos-gray/30">
              <h2 className="text-base font-bold text-naos-dark flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-naos-green" />
                Recent Posts
              </h2>
              <Link to="/feed" className="text-xs font-semibold text-naos-green hover:underline">
                Open Feed →
              </Link>
            </div>

            {!viewerVerified ? (
              <div className="py-10 px-4 text-center rounded-xl bg-naos-gray/30 border border-dashed border-naos-gray">
                <p className="text-sm font-medium text-naos-dark mb-1">
                  Members-Only Community Posts
                </p>
                <p className="text-xs text-naos-text/70 mb-4 max-w-sm mx-auto">
                  Sign in as a verified NAOS Unilorin member to view @{profile.username}&apos;s recent posts and discussions.
                </p>
                <Link
                  to="/feed"
                  className="inline-flex items-center rounded-md bg-naos-green px-4 py-2 text-xs font-bold text-white hover:bg-naos-dark transition"
                >
                  Go to Community Feed
                </Link>
              </div>
            ) : postsAccessible && recentPosts.length > 0 ? (
              <div className="space-y-3.5">
                {recentPosts.map((post) => (
                  <Link
                    key={post.id}
                    to="/feed"
                    className="block rounded-xl border border-naos-gray/50 p-4 hover:border-naos-green hover:shadow-xs transition bg-naos-gray/15"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <h3 className="font-bold text-sm text-naos-dark line-clamp-1">
                        {post.title || 'Community Post'}
                      </h3>
                      <span className="text-[11px] text-naos-text/60 shrink-0">
                        {post.createdAt ? new Date(post.createdAt).toLocaleDateString('en-NG') : ''}
                      </span>
                    </div>
                    {post.body && (
                      <p className="text-xs text-naos-text/85 line-clamp-2 leading-relaxed">
                        {post.body}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center gap-4 text-[11px] font-medium text-naos-text/70">
                      <span>♥ {Array.isArray(post.likes) ? post.likes.length : 0}</span>
                      <span>💬 {post.commentCount ?? 0}</span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : (
              <p className="py-10 text-center text-xs text-naos-text/60 italic">
                @{profile.username} hasn&apos;t published any posts yet.
              </p>
            )}
          </div>
        </div>

      </div>
    </section>
  );
}
