import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { db } from '../firebase';
import { collection, getDocs, query, where, limit, onSnapshot } from 'firebase/firestore';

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

export default function PublicProfile({ userProfile }) {
  const { username } = useParams();
  const navigate = useNavigate();
  const cleanUsername = (username || '').toLowerCase().replace(/^@+/, '');

  const [profile, setProfile]           = useState(null);
  const [loading, setLoading]           = useState(true);
  const [notFound, setNotFound]         = useState(false);
  const [recentPosts, setRecentPosts]   = useState([]);
  const [postsAccessible, setPostsAccessible] = useState(false);

  const viewerRole     = (userProfile?.role || '').toLowerCase();
  const viewerVerified =
    userProfile?.isVerified === true ||
    viewerRole === 'pro1' || viewerRole === 'pro2' || viewerRole === 'president';

  useEffect(() => {
    if (!db || !cleanUsername) { setLoading(false); setNotFound(true); return; }

    let profileUnsub = null;
    let cancelled = false;

    // Step 1: one-time lookup by username to find the uid
    getDocs(query(collection(db, 'users'), where('username', '==', cleanUsername), limit(1)))
      .then((snap) => {
        if (cancelled) return;
        if (snap.empty) { setNotFound(true); setLoading(false); return; }

        const docSnap = snap.docs[0];

        // Step 2: live listener on that specific user document
        profileUnsub = onSnapshot(
          docSnap.ref,
          async (liveSnap) => {
            if (cancelled) return;
            if (!liveSnap.exists()) { setNotFound(true); setLoading(false); return; }

            const data = { id: liveSnap.id, ...liveSnap.data() };
            setProfile(data);
            setLoading(false);

            if (viewerVerified && !postsAccessible) {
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
            if (!cancelled) { setNotFound(true); setLoading(false); }
          }
        );
      })
      .catch((err) => {
        console.error('[PublicProfile] Error:', err);
        if (!cancelled) { setNotFound(true); setLoading(false); }
      });

    return () => {
      cancelled = true;
      if (profileUnsub) profileUnsub();
    };
  }, [cleanUsername, viewerVerified]);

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
        <div className="max-w-md w-full rounded-xl bg-white p-8 text-center shadow-sm border border-naos-gray/40">
          <h1 className="text-xl font-bold text-naos-dark mb-2">Profile Not Found</h1>
          <p className="text-sm text-naos-text/75 mb-6">
            No NAOS member found with username <strong>@{cleanUsername}</strong>.
          </p>
          <button type="button" onClick={() => navigate(-1)}
            className="inline-flex items-center justify-center rounded-md bg-naos-green px-5 py-2.5 text-sm font-semibold text-white hover:bg-naos-dark transition cursor-pointer">
            ← Go Back
          </button>
        </div>
      </section>
    );
  }

  const roleLabel = formatRoleBadge(profile.role);

  return (
    <section className="py-12 bg-naos-gray/30 min-h-[calc(100vh-16rem)]">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">

        {/* Back button */}
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-naos-green hover:text-naos-dark transition cursor-pointer"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Back
        </button>

        {/* Profile Card */}
        <div className="rounded-2xl bg-white border border-naos-gray/40 shadow-sm overflow-hidden mb-6">
          <div className="h-28 bg-gradient-to-r from-naos-green to-naos-dark" />

          <div className="px-6 pb-6">
            {/* Avatar + name row */}
            <div className="-mt-12 mb-4 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
              <div className="flex items-end gap-4">
                {profile.photoURL ? (
                  <img src={profile.photoURL} alt={profile.name || profile.username}
                    className="h-24 w-24 rounded-full object-cover border-4 border-white bg-white shadow-md"
                    onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                ) : (
                  <div className="h-24 w-24 rounded-full bg-naos-green text-naos-gold border-4 border-white shadow-md flex items-center justify-center text-3xl font-bold">
                    {(profile.name || profile.username || 'M').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="pb-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-xl sm:text-2xl font-bold text-naos-dark">{profile.name || 'NAOS Member'}</h1>
                    {roleLabel && (
                      <span className="inline-flex items-center rounded-full bg-naos-gold px-2.5 py-0.5 text-[11px] font-bold text-naos-dark shadow-xs">{roleLabel}</span>
                    )}
                    {profile.isVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                        <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                        Verified
                      </span>
                    )}
                  </div>
                  {profile.username && <p className="text-sm font-semibold text-naos-green">@{profile.username}</p>}
                </div>
              </div>

              <Link to="/feed"
                className="inline-flex items-center justify-center rounded-md border border-naos-green/30 px-4 py-2 text-xs font-semibold text-naos-green hover:bg-naos-green hover:text-white transition self-start sm:self-auto">
                Community Feed →
              </Link>
            </div>

            {/* Bio */}
            {profile.bio && (
              <p className="text-sm text-naos-text leading-relaxed mb-4">{profile.bio}</p>
            )}

            {/* Academic + contact grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4 border-t border-naos-gray/30">
              <div>
                <span className="block text-[11px] font-semibold uppercase text-naos-text/60">Level</span>
                <span className="font-bold text-sm text-naos-green">{profile.level || 'N/A'}</span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-naos-text/60">Department</span>
                <span className="font-bold text-sm text-naos-dark">{profile.dept || 'N/A'}</span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-naos-text/60">Local Govt</span>
                <span className="font-bold text-sm text-naos-dark">{profile.lga || 'N/A'}</span>
              </div>
              {/* Phone — only shown to verified viewers */}
              {viewerVerified && profile.phone && (
                <div>
                  <span className="block text-[11px] font-semibold uppercase text-naos-text/60">Phone</span>
                  <a href={`tel:${profile.phone}`} className="font-bold text-sm text-naos-green hover:underline">{profile.phone}</a>
                </div>
              )}
              {/* Email — only shown to verified viewers */}
              {viewerVerified && profile.email && (
                <div className="col-span-2 sm:col-span-1">
                  <span className="block text-[11px] font-semibold uppercase text-naos-text/60">Email</span>
                  <a href={`mailto:${profile.email}`} className="font-bold text-sm text-naos-green hover:underline truncate block">{profile.email}</a>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Recent Posts */}
        <div className="rounded-xl bg-white border border-naos-gray/40 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-naos-gray/30">
            <h2 className="text-lg font-bold text-naos-dark">Recent Posts</h2>
            <Link to="/feed" className="text-xs font-semibold text-naos-green hover:underline">Open Feed →</Link>
          </div>

          {!viewerVerified ? (
            <div className="py-6 text-center">
              <p className="text-sm text-naos-text/75 mb-3">
                Sign in as a verified NAOS member to view @{profile.username}&apos;s posts.
              </p>
              <Link to="/feed" className="inline-flex items-center rounded-md bg-naos-green px-4 py-2 text-xs font-bold text-white hover:bg-naos-dark transition">
                Go to Community Feed
              </Link>
            </div>
          ) : postsAccessible && recentPosts.length > 0 ? (
            <div className="space-y-4">
              {recentPosts.map((post) => (
                <Link key={post.id} to="/feed"
                  className="block rounded-lg border border-naos-gray/40 p-4 hover:border-naos-green transition bg-naos-gray/10">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <h3 className="font-bold text-sm text-naos-dark">{post.title || 'Community Post'}</h3>
                    <span className="text-[11px] text-naos-text/60">
                      {post.createdAt ? new Date(post.createdAt).toLocaleDateString('en-NG') : ''}
                    </span>
                  </div>
                  {post.body && <p className="text-xs text-naos-text line-clamp-2">{post.body}</p>}
                  <div className="mt-2 flex items-center gap-4 text-[11px] text-naos-text/70">
                    <span>♥ {Array.isArray(post.likes) ? post.likes.length : 0}</span>
                    <span>💬 {post.commentCount ?? 0}</span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="py-6 text-center text-xs text-naos-text/60">
              @{profile.username} hasn&apos;t published any posts yet.
            </p>
          )}
        </div>

      </div>
    </section>
  );
}
