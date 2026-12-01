import { useEffect, useState } from 'react';
import { auth, db } from '../firebase';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  deleteDoc,
} from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { formatEventDate, formatEventTime, eventKindLabels } from '../data/events.js';

export default function Attendance({ userProfile }) {
  const [events, setEvents] = useState([]);
  const [rsvpMap, setRsvpMap] = useState({});
  const [loading, setLoading] = useState(Boolean(db));
  const [updatingId, setUpdatingId] = useState(null);

  const uid = auth?.currentUser?.uid;

  useEffect(() => {
    if (!db) return;

    const q = query(collection(db, 'events'), orderBy('date', 'desc'));
    const unsub = onSnapshot(
      q,
      async (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        setEvents(list);
        setLoading(false);

        if (uid) {
          const checks = await Promise.all(
            list.map(async (ev) => {
              try {
                const attSnap = await getDoc(doc(db, 'events', ev.id, 'attendees', uid));
                return [ev.id, attSnap.exists()];
              } catch {
                return [ev.id, false];
              }
            })
          );
          setRsvpMap(Object.fromEntries(checks));
        }
      },
      (err) => {
        console.warn('[Attendance] Error loading events:', err.message);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [uid]);

  const handleToggleAttendance = async (eventId) => {
    if (!db || !uid || updatingId) return;
    setUpdatingId(eventId);
    const attRef = doc(db, 'events', eventId, 'attendees', uid);
    const currentlyAttending = Boolean(rsvpMap[eventId]);

    try {
      if (currentlyAttending) {
        await deleteDoc(attRef);
        setRsvpMap((prev) => ({ ...prev, [eventId]: false }));
      } else {
        await setDoc(attRef, {
          uid,
          name: userProfile?.name || 'Member',
          username: userProfile?.username || '',
          matric: userProfile?.matric || '',
          checkedInAt: new Date().toISOString(),
        });
        setRsvpMap((prev) => ({ ...prev, [eventId]: true }));
      }
    } catch (err) {
      console.error('[Attendance] Failed to update attendance:', err);
    } finally {
      setUpdatingId(null);
    }
  };

  const attendedCount = Object.values(rsvpMap).filter(Boolean).length;

  return (
    <section className="py-10 bg-naos-gray/30 min-h-[calc(100vh-16rem)]">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-naos-gray/40 pb-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-naos-dark">Event Attendance</h1>
            <p className="text-xs sm:text-sm text-naos-text mt-1">
              RSVP to upcoming NAOS programmes and track your congress attendance.
            </p>
          </div>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-2 rounded-md border border-naos-gray bg-white px-4 py-2 text-xs font-semibold text-naos-dark hover:bg-naos-gray/20 transition self-start"
          >
            ← Back to Dashboard
          </Link>
        </div>

        {/* Summary Strip */}
        <div className="mb-8 grid grid-cols-2 gap-4">
          <div className="rounded-xl bg-white border border-naos-gray/40 p-5 shadow-xs">
            <span className="block text-[11px] font-semibold uppercase text-naos-text/60">
              Events Attended / RSVP&apos;d
            </span>
            <span className="mt-1 block text-3xl font-bold text-naos-green">{attendedCount}</span>
          </div>
          <div className="rounded-xl bg-white border border-naos-gray/40 p-5 shadow-xs">
            <span className="block text-[11px] font-semibold uppercase text-naos-text/60">
              Total Association Events
            </span>
            <span className="mt-1 block text-3xl font-bold text-naos-dark">{events.length}</span>
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-naos-green border-t-transparent" />
          </div>
        ) : events.length === 0 ? (
          <div className="rounded-xl bg-white border border-naos-gray/40 p-10 text-center">
            <p className="text-sm text-naos-text/70">No events have been scheduled yet.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {events.map((ev) => {
              const attending = Boolean(rsvpMap[ev.id]);
              const kindLabel = eventKindLabels[ev.kind] || ev.kind || 'General';
              const time = formatEventTime(ev.time);
              return (
                <div
                  key={ev.id}
                  className="rounded-xl bg-white border border-naos-gray/40 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="rounded-full bg-naos-green/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-naos-green">
                        {kindLabel}
                      </span>
                      {attending && (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                          ✓ Marked Attending
                        </span>
                      )}
                    </div>
                    <h2 className="text-base font-bold text-naos-dark">{ev.title}</h2>
                    <p className="text-xs text-naos-text/75 mt-1">
                      {formatEventDate(ev.date)}
                      {time ? ` · ${time}` : ''}
                      {ev.location ? ` · ${ev.location}` : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={updatingId === ev.id}
                    onClick={() => handleToggleAttendance(ev.id)}
                    className={`shrink-0 rounded-md px-4 py-2 text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                      attending
                        ? 'border border-red-200 bg-red-50 text-red-600 hover:bg-red-100'
                        : 'bg-naos-green text-white hover:bg-naos-dark'
                    }`}
                  >
                    {updatingId === ev.id
                      ? 'Updating...'
                      : attending
                        ? 'Cancel Attendance'
                        : 'Mark Attendance / RSVP'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
