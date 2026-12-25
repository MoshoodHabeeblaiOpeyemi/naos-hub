import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';
import Layout from './components/Layout.jsx';
import HomePage from './components/HomePage.jsx';
import Dashboard from './components/Dashboard.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';
import Feed from './components/Feed.jsx';
import PastExecutives from './components/PastExecutives.jsx';
import Login from './components/Login.jsx';
import Register from './components/Register.jsx';
import PaywallScreen from './components/PaywallScreen.jsx';
import RulesPage from './components/RulesPage.jsx';
import Gallery from './components/Gallery.jsx';
import Directory from './components/Directory.jsx';
import Attendance from './components/Attendance.jsx';
import PublicProfile from './components/PublicProfile.jsx';
import { auth, db } from './firebase';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { initFCMAndPrompt } from './utils/fcm';

/**
 * VerifiedRoute — requires login AND isVerified === true.
 * Unverified users see PaywallScreen inline (no redirect).
 */
function VerifiedRoute({ isLoggedIn, userProfile, setUserProfile, setShowAuth, children }) {
  if (!isLoggedIn) {
    if (setShowAuth) setShowAuth(true);
    return <Navigate to="/" replace />;
  }
  if (userProfile === null) {
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-naos-green border-t-transparent" />
      </div>
    );
  }
  if (!userProfile.isVerified) {
    return (
      <PaywallScreen
        userProfile={userProfile}
        onVerified={(updates) => setUserProfile((prev) => ({ ...prev, ...updates }))}
      />
    );
  }
  return children;
}

function AppContent() {
  const [showAuth, setShowAuth]       = useState(false);
  const [authMode, setAuthMode]       = useState('login');
  const [isLoggedIn, setIsLoggedIn]   = useState(false);
  const [userProfile, setUserProfile] = useState(null);
  const [authLoading, setAuthLoading] = useState(Boolean(auth));

  // Holds the cleanup fn for the per-user Firestore listeners so we can
  // tear them down cleanly when the user logs out or changes.
  const profileUnsubRef = useRef(null);
  const privateUnsubRef = useRef(null);
  const [privateContact, setPrivateContact] = useState(null);

  useEffect(() => {
    if (!auth) return;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      // Always tear down previous listeners first
      if (profileUnsubRef.current) {
        profileUnsubRef.current();
        profileUnsubRef.current = null;
      }
      if (privateUnsubRef.current) {
        privateUnsubRef.current();
        privateUnsubRef.current = null;
      }

      if (user) {
        setIsLoggedIn(true);
        initFCMAndPrompt(user.uid);

        if (db) {
          // Live listener on public profile doc
          const unsubProfile = onSnapshot(
            doc(db, 'users', user.uid),
            (snap) => {
              setUserProfile(snap.exists() ? snap.data() : {});
              setAuthLoading(false);
            },
            (err) => {
              console.error('Failed to load user profile:', err);
              setUserProfile({});
              setAuthLoading(false);
            }
          );
          profileUnsubRef.current = unsubProfile;

          // Live listener on private contact doc (phone)
          const unsubPrivate = onSnapshot(
            doc(db, 'users_private', user.uid),
            (snap) => {
              setPrivateContact(snap.exists() ? snap.data() : {});
            },
            (err) => {
              console.warn('Private contact listener note:', err.message);
              setPrivateContact({});
            }
          );
          privateUnsubRef.current = unsubPrivate;
        } else {
          setUserProfile({});
          setPrivateContact({});
          setAuthLoading(false);
        }
      } else {
        setIsLoggedIn(false);
        setUserProfile(null);
        setPrivateContact(null);
        setAuthLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (profileUnsubRef.current) {
        profileUnsubRef.current();
        profileUnsubRef.current = null;
      }
      if (privateUnsubRef.current) {
        privateUnsubRef.current();
        privateUnsubRef.current = null;
      }
    };
  }, []);

  // Merge private phone into effectiveProfile for authenticated UI components
  const effectiveProfile = userProfile
    ? {
        ...userProfile,
        phone: privateContact?.phone ?? userProfile.phone ?? '',
      }
    : null;

  const role    = (effectiveProfile?.role || 'member').toLowerCase();
  // Only pro1, pro2, and president have admin access
  const isAdmin = role === 'pro1' || role === 'pro2' || role === 'president';

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-naos-white">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-naos-green border-t-transparent" />
          <p className="text-sm font-medium text-naos-text">Loading NAOS Hub...</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <Layout
        setShowAuth={setShowAuth}
        isLoggedIn={isLoggedIn}
        setIsLoggedIn={setIsLoggedIn}
        userProfile={effectiveProfile}
      >
        <Routes>
          {/* ── Public ── */}
          <Route path="/" element={<HomePage setShowAuth={setShowAuth} isLoggedIn={isLoggedIn} />} />

          {/* ── Community Feed (login + verified) ── */}
          <Route
            path="/feed"
            element={
              <VerifiedRoute isLoggedIn={isLoggedIn} userProfile={effectiveProfile}
                setUserProfile={setUserProfile} setShowAuth={setShowAuth}>
                <Feed userProfile={effectiveProfile} />
              </VerifiedRoute>
            }
          />

          {/* ── Member Dashboard (login + verified) ── */}
          <Route
            path="/dashboard"
            element={
              <VerifiedRoute isLoggedIn={isLoggedIn} userProfile={effectiveProfile}
                setUserProfile={setUserProfile} setShowAuth={setShowAuth}>
                <Dashboard setIsLoggedIn={setIsLoggedIn} userProfile={effectiveProfile}
                  setUserProfile={setUserProfile} />
              </VerifiedRoute>
            }
          />

          {/* ── Past Executives (login + verified) ── */}
          <Route
            path="/past-executives"
            element={
              <VerifiedRoute isLoggedIn={isLoggedIn} userProfile={effectiveProfile}
                setUserProfile={setUserProfile} setShowAuth={setShowAuth}>
                <PastExecutives />
              </VerifiedRoute>
            }
          />

          {/* ── Gallery (login + verified, PROs can upload) ── */}
          <Route
            path="/gallery"
            element={
              <VerifiedRoute isLoggedIn={isLoggedIn} userProfile={effectiveProfile}
                setUserProfile={setUserProfile} setShowAuth={setShowAuth}>
                <Gallery userProfile={effectiveProfile} />
              </VerifiedRoute>
            }
          />

{/* ── Rules (login + verified) ── */}
          <Route
            path="/rules"
            element={
              <VerifiedRoute isLoggedIn={isLoggedIn} userProfile={effectiveProfile}
                setUserProfile={setUserProfile} setShowAuth={setShowAuth}>
                <RulesPage />
              </VerifiedRoute>
            }
          />

          {/* ── Attendance (login + verified) ── */}
          <Route
            path="/attendance"
            element={
              <VerifiedRoute isLoggedIn={isLoggedIn} userProfile={effectiveProfile}
                setUserProfile={setUserProfile} setShowAuth={setShowAuth}>
                <Attendance userProfile={effectiveProfile} />
              </VerifiedRoute>
            }
          />

          {/* ── Member Directory (login + verified) ── */}
          <Route
            path="/directory"
            element={
              <VerifiedRoute isLoggedIn={isLoggedIn} userProfile={effectiveProfile}
                setUserProfile={setUserProfile} setShowAuth={setShowAuth}>
                <Directory />
              </VerifiedRoute>
            }
          />

          {/* ── Public Profile (accessible to everyone; posts & phone visible to verified) ── */}
          <Route path="/profile/:username" element={<PublicProfile userProfile={effectiveProfile} />} />

          {/* ── Admin (login + verified + PRO 1/2 only) ── */}
          <Route
            path="/admin"
            element={
              !isLoggedIn ? <Navigate to="/" replace />
              : !isAdmin  ? <Navigate to="/dashboard" replace />
              : <AdminDashboard userProfile={effectiveProfile} />
            }
          />

          {/* ── Fallback ── */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>

      {!isLoggedIn && showAuth && (
        authMode === 'login' ? (
          <Login setShowAuth={setShowAuth} setIsLoggedIn={setIsLoggedIn} setAuthMode={setAuthMode} />
        ) : (
          <Register setShowAuth={setShowAuth} setIsLoggedIn={setIsLoggedIn}
            setAuthMode={setAuthMode} setUserProfile={setUserProfile} />
        )
      )}
    </>
  );
}

export default function App() {
  return <Router><AppContent /></Router>;
}
