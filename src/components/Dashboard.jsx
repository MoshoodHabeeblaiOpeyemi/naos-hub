import { useState, useEffect, useRef } from 'react';
import { auth, db } from '../firebase';
import { signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { useNavigate, Link } from 'react-router-dom';
import ConfirmModal from './ConfirmModal.jsx';
import MemberBadge from './MemberBadge.jsx';
import Settings from './Settings.jsx';

export default function Dashboard({ setIsLoggedIn, userProfile, setUserProfile }) {
  const navigate = useNavigate();
  const [localProfile, setLocalProfile] = useState(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [downloadingBadge, setDownloadingBadge] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showBadge, setShowBadge] = useState(false);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState(null);
  const badgeRef = useRef(null);

  // Fetch profile locally only when App didn't pass one down
  useEffect(() => {
    if (userProfile) return;
    async function fetchProfile() {
      if (auth?.currentUser && db) {
        try {
          const snap = await getDoc(doc(db, 'users', auth.currentUser.uid));
          if (snap.exists()) setLocalProfile(snap.data());
        } catch (err) {
          console.error('Failed to fetch profile in Dashboard:', err);
        }
      }
    }
    fetchProfile();
  }, [userProfile]);

  const profile     = userProfile || localProfile;
  const isVerified  = profile?.isVerified === true;
  const uid         = auth?.currentUser?.uid;
  const role        = (profile?.role || 'member').toLowerCase();
  const isAdmin     = role === 'pro1' || role === 'pro2' || role === 'president';
  const displayName = profile?.name || auth?.currentUser?.email?.split('@')[0] || 'Member';

  const showAvatar = Boolean(profile?.photoURL && failedPhotoUrl !== profile.photoURL);

  // Red completion badge on Profile & Settings card when phone or all 4 social links are missing
  const socialsMap = profile?.socials || {};
  const hasAnySocial = Boolean(
    socialsMap.instagram || socialsMap.x || socialsMap.linkedin || socialsMap.whatsapp
  );
  const hasPhone = Boolean(profile?.phone && String(profile.phone).trim());
  const needsProfileCompletion = Boolean(profile) && (!hasPhone || !hasAnySocial);

  const formatRoleBadge = (r) => {
    if (!r || r === 'member') return null;
    if (r === 'pro1') return 'PRO I';
    if (r === 'pro2') return 'PRO II';
    if (r === 'president') return 'PRESIDENT';
    return r.replace(/_/g, ' ').toUpperCase();
  };
  const roleBadge = formatRoleBadge(role);

  const handleConfirmLogout = async () => {
    setShowLogoutConfirm(false);
    if (auth) {
      try { await signOut(auth); } catch (err) { console.error('Sign out error:', err); }
    }
    setIsLoggedIn(false);
    navigate('/');
  };

  const handleDownloadBadge = async () => {
    if (!badgeRef.current || downloadingBadge) return;
    setDownloadingBadge(true);
    try {
      const { default: html2canvas } = await import('html2canvas');
      const canvas = await html2canvas(badgeRef.current, {
        scale: 3, useCORS: true, backgroundColor: null, logging: false,
      });
      const link = document.createElement('a');
      link.download = `NAOS-Badge-${profile?.name?.replace(/\s+/g, '-') || 'Member'}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (err) {
      console.error('Badge download failed:', err);
      alert('Could not generate badge. Please try again.');
    } finally {
      setDownloadingBadge(false);
    }
  };

  // ── Dashboard card definitions ────────────────────────────────────────────
  // Each card can have: `to` (Link), `onClick` (button), or `external` (href)
  const dashboardCards = [
    {
      title: 'Profile & Settings',
      description: 'Upload a profile picture, set your @username, and update your contact details.',
      tag: 'Account',
      showDot: needsProfileCompletion,
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
        </svg>
      ),
      onClick: () => setShowSettings(true),
    },
    {
      title: 'Dues & ID Badge',
      description: 'Your membership is verified. Preview and download your digital NAOS ID pass.',
      tag: 'Finance',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
        </svg>
      ),
      onClick: () => setShowBadge(true),
    },
    {
      title: 'My Attendance',
      description: 'RSVP to upcoming NAOS events and view your congress attendance history.',
      tag: 'Events',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
      to: '/attendance',
    },
    {
      title: 'My Posts',
      description: 'Read and interact with the NAOS community feed, and view your own posts.',
      tag: 'Community',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
        </svg>
      ),
      to: profile?.username ? `/profile/${profile.username}` : '/feed',
    },
    {
      title: 'Member Directory',
      description: 'Search and connect with fellow Oyo State students across all faculties.',
      tag: 'Community',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
      to: '/directory',
    },
    {
      title: 'Community Rules',
      description: 'Read the NAOS community guidelines before posting on the Feed.',
      tag: 'Archive',
      icon: (
        <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
      ),
      to: '/rules',
    },
  ];

  return (
    <>
      <section id="dashboard" className="py-12 bg-naos-gray/30 min-h-[calc(100vh-16rem)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">

          {/* ── Header ───────────────────────────────────────────────────── */}
          <div className="mb-8 flex flex-col justify-between gap-4 border-b border-naos-gray/40 pb-6 sm:flex-row sm:items-center">
            <div className="flex items-start gap-4">
              {/* Avatar */}
              {showAvatar ? (
                <img
                  src={profile.photoURL}
                  alt={displayName}
                  className="h-14 w-14 rounded-full object-cover border-2 border-naos-green shadow-xs shrink-0"
                  onError={() => setFailedPhotoUrl(profile.photoURL)}
                />
              ) : (
                <div className="h-14 w-14 rounded-full bg-naos-green text-naos-gold flex items-center justify-center font-bold text-xl shrink-0 shadow-xs">
                  {displayName.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-2xl sm:text-3xl font-bold text-naos-dark">Member Dashboard</h1>
                  {roleBadge && (
                    <span className="inline-flex items-center rounded-full bg-naos-gold px-3 py-0.5 text-xs font-bold text-naos-dark shadow-xs border border-yellow-600/20">
                      {roleBadge}
                    </span>
                  )}
                  {isVerified && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-200">
                      <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      Verified Member
                    </span>
                  )}
                </div>
                <div className="mt-0.5 flex items-center gap-2 flex-wrap text-sm text-naos-text">
                  <span>Welcome back, <span className="font-semibold text-naos-dark">{displayName}</span></span>
                  {profile?.username && (
                    <Link to={`/profile/${profile.username}`} className="font-bold text-naos-green bg-naos-green/10 px-2 py-0.5 rounded-full text-xs hover:bg-naos-green/20 transition">
                      @{profile.username}
                    </Link>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {isAdmin && (
                <Link
                  to="/admin"
                  className="inline-flex items-center gap-2 rounded-md bg-naos-green px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-naos-dark"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  Admin Panel
                </Link>
              )}
              <button
                type="button"
                onClick={() => setShowLogoutConfirm(true)}
                className="inline-flex items-center gap-2 rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-red-700 cursor-pointer"
              >
                Logout
              </button>
            </div>
          </div>

          {/* ── Academic Summary Strip ───────────────────────────────────── */}
          {profile && (
            <div className="mb-8 grid grid-cols-2 sm:grid-cols-4 gap-4 bg-white p-4 rounded-lg border border-naos-gray/40 shadow-xs">
              <div>
                <span className="block text-[11px] font-semibold uppercase text-naos-text/70">Matric No.</span>
                <span className="font-bold text-naos-dark text-sm">{profile.matric || 'N/A'}</span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-naos-text/70">Level</span>
                <span className="font-bold text-naos-green text-sm">{profile.level || 'N/A'}</span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-naos-text/70">Department</span>
                <span className="font-bold text-naos-dark text-sm truncate block" title={profile.dept}>{profile.dept || 'N/A'}</span>
              </div>
              <div>
                <span className="block text-[11px] font-semibold uppercase text-naos-text/70">LGA</span>
                <span className="font-bold text-naos-dark text-sm">{profile.lga || 'N/A'}</span>
              </div>
            </div>
          )}

          {/* ── Admin PRO Callout ────────────────────────────────────────── */}
          {isAdmin && (
            <div className="mb-8 bg-gradient-to-r from-naos-green to-naos-dark text-white p-6 rounded-xl shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="bg-naos-gold text-naos-dark font-bold text-xs px-2.5 py-0.5 rounded-full">{roleBadge}</span>
                  <h3 className="font-bold text-lg text-white">Public Relations Officer Portal</h3>
                </div>
                <p className="text-white/80 text-sm">You have admin access to publish broadcasts, manage executives, and edit site content.</p>
              </div>
              <Link to="/admin" className="inline-flex items-center gap-2 rounded-md bg-naos-gold px-5 py-2.5 text-sm font-bold text-naos-dark transition hover:bg-yellow-400 shrink-0">
                Open Admin Panel →
              </Link>
            </div>
          )}

          {/* ── Inline Badge section (triggered by card click) ───────────── */}
          {isVerified && profile && showBadge && (
            <div className="mb-8 rounded-xl border border-naos-gray/40 bg-white p-6 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-5">
                <div>
                  <h2 className="text-base font-bold text-naos-dark flex items-center gap-2">
                    <svg className="h-5 w-5 text-naos-gold" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
                    </svg>
                    Your Member ID Badge
                  </h2>
                  <p className="text-xs text-naos-text mt-0.5">Download a high-resolution PNG of your verified NAOS pass.</p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleDownloadBadge}
                    disabled={downloadingBadge}
                    className="inline-flex items-center gap-2 rounded-md bg-naos-green px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-naos-dark disabled:opacity-50 cursor-pointer"
                  >
                    {downloadingBadge ? (
                      <><div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />Generating…</>
                    ) : (
                      <><svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>Download My ID Badge</>
                    )}
                  </button>
                  <button type="button" onClick={() => setShowBadge(false)} className="text-xs text-naos-text hover:text-naos-dark transition cursor-pointer">Close</button>
                </div>
              </div>
              <div className="flex justify-center">
                <MemberBadge ref={badgeRef} profile={profile} uid={uid} />
              </div>
            </div>
          )}

          {/* ── Dashboard Cards Grid ─────────────────────────────────────── */}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {dashboardCards.map((card) => {
              const content = (
                <>
                  <div className="flex items-start justify-between mb-3">
                    <span className="inline-flex items-center rounded bg-naos-green/10 px-2 py-0.5 text-xs font-semibold uppercase tracking-wider text-naos-green">
                      {card.tag}
                    </span>
                    <span className="relative text-naos-green/60 group-hover:text-naos-green transition">
                      {card.icon}
                      {card.showDot && (
                        <span
                          className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white"
                          title="Add your phone number and at least one social link"
                          aria-label="Profile incomplete"
                        />
                      )}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-naos-dark group-hover:text-naos-green transition-colors mb-1.5 flex items-center gap-2">
                    <span>{card.title}</span>
                  </h2>
                  <p className="text-sm text-naos-text leading-relaxed">{card.description}</p>
                  <div className="mt-4 flex items-center text-xs font-semibold text-naos-green group-hover:gap-1.5 gap-1 transition-all">
                    <span>Open</span>
                    <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </>
              );

              const cls = 'group rounded-xl border border-naos-gray/50 bg-naos-white p-6 shadow-sm transition hover:border-naos-green hover:shadow-md text-left w-full';

              if (card.to) {
                return <Link key={card.title} to={card.to} className={cls}>{content}</Link>;
              }
              return (
                <button key={card.title} type="button" onClick={card.onClick} className={`${cls} cursor-pointer`}>
                  {content}
                </button>
              );
            })}
          </div>

        </div>
      </section>

      {/* Settings Modal */}
      <Settings
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        userProfile={profile}
        onProfileUpdated={(updates) => {
          if (setUserProfile) setUserProfile((prev) => ({ ...prev, ...updates }));
        }}
      />

      {/* Logout Confirmation Modal */}
      <ConfirmModal
        isOpen={showLogoutConfirm}
        title="Confirm Logout"
        message="Are you sure you want to log out of your NAOS Hub account?"
        confirmText="Yes, Logout"
        cancelText="Cancel"
        isDestructive={true}
        onConfirm={handleConfirmLogout}
        onCancel={() => setShowLogoutConfirm(false)}
      />
    </>
  );
}
