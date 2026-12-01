import { collection, addDoc, getDocs, query, where } from 'firebase/firestore';
import { db } from '../firebase';

/**
 * Creates a single in-app notification document.
 * No-ops if Firestore is unavailable or recipient === sender.
 */
export async function createNotification({
  recipientUid,
  senderUid,
  senderName,
  senderUsername = '',
  type,                   // 'tag' | 'like' | 'comment' | 'reply' | 'announcement'
  postId       = null,
  postTitle    = '',
  message      = '',
}) {
  if (!db || !recipientUid || recipientUid === senderUid) return;

  try {
    await addDoc(collection(db, 'notifications'), {
      recipientUid,
      senderUid:     senderUid     || null,
      senderName:    senderName    || 'A member',
      senderUsername: senderUsername || '',
      type,
      postId,
      postTitle: postTitle || '',
      message:   message   || `${senderName} interacted with your post`,
      read:  false,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('[Notifications] Failed to create notification:', err.message);
  }
}

/**
 * Notifies an array of tagged user UIDs.
 */
export async function notifyTaggedUsers({
  taggedUids = [],
  senderUid,
  senderName,
  senderUsername = '',
  postId    = null,
  postTitle = '',
  snippet   = '',
  isComment = false,
}) {
  if (!Array.isArray(taggedUids) || taggedUids.length === 0) return;

  const unique     = [...new Set(taggedUids)].filter((u) => u && u !== senderUid);
  const actionText = isComment ? 'mentioned you in a comment' : 'mentioned you in a post';
  const preview    = (postTitle || snippet || '').trim().slice(0, 60);
  const msg        = preview
    ? `${senderName} ${actionText}: "${preview}${preview.length >= 60 ? '…' : ''}"`
    : `${senderName} ${actionText}`;

  for (const uid of unique) {
    await createNotification({
      recipientUid: uid, senderUid, senderName, senderUsername,
      type: 'tag', postId, postTitle, message: msg,
    });
  }
}

/**
 * Notifies the original commenter when someone replies to their comment.
 */
export async function notifyCommentReply({
  originalCommentAuthorUid,
  originalCommentText = '',
  senderUid,
  senderName,
  senderUsername = '',
  postId    = null,
  postTitle = '',
}) {
  if (!originalCommentAuthorUid || originalCommentAuthorUid === senderUid) return;

  const preview = originalCommentText.trim().slice(0, 50);
  const msg = preview
    ? `${senderName} replied to your comment: "${preview}${preview.length >= 50 ? '…' : ''}"`
    : `${senderName} replied to your comment.`;

  await createNotification({
    recipientUid: originalCommentAuthorUid,
    senderUid, senderName, senderUsername,
    type: 'reply', postId, postTitle, message: msg,
  });
}

/**
 * When a PRO/Exec publishes a post, notify all verified members.
 * Fetches verified UIDs from Firestore and fans out notifications.
 * Caps at 200 to stay within write-rate limits.
 */
export async function notifyAllVerifiedMembers({
  senderUid,
  senderName,
  senderUsername = '',
  postId,
  postTitle,
}) {
  if (!db) return;

  try {
    const snap = await getDocs(
      query(collection(db, 'users'), where('isVerified', '==', true))
    );

    const recipients = snap.docs
      .map((d) => d.id)
      .filter((uid) => uid !== senderUid)
      .slice(0, 200); // safety cap

    const preview = postTitle ? `"${postTitle.slice(0, 60)}${postTitle.length > 60 ? '…' : ''}"` : 'a new post';
    const msg = `${senderName} published ${preview} in the community feed.`;

    // Fan out in parallel (Firestore handles concurrency fine at this scale)
    await Promise.allSettled(
      recipients.map((uid) =>
        createNotification({
          recipientUid: uid, senderUid, senderName, senderUsername,
          type: 'announcement', postId, postTitle, message: msg,
        })
      )
    );
  } catch (err) {
    console.warn('[Notifications] broadcast failed:', err.message);
  }
}
