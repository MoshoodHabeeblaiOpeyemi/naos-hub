import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { auth, db } from "../firebase";
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  doc,
  updateDoc,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  addDoc,
  increment,
} from "firebase/firestore";
import ImageUploader from "./ImageUploader.jsx";
import MentionTextarea from "./MentionTextarea.jsx";
import MentionInput from "./MentionInput.jsx";
import {
  createNotification,
  notifyTaggedUsers,
  notifyCommentReply,
  notifyAllVerifiedMembers,
} from "../utils/notifications.js";

// ─── Constants ────────────────────────────────────────────────────────────────

const MODERATOR_ROLES = ["pro1", "pro2", "president"];
const EXEC_ROLES      = ["pro1", "pro2", "president", "vp", "gen_sec", "fin_sec", "treasurer", "welfare", "social_sec"];
const PRO_ROLES       = ["pro1", "pro2"];
const MAX_POLL_OPTIONS = 4;
const MIN_POLL_OPTIONS = 2;

// ─── Role border colours ──────────────────────────────────────────────────────
// PROs → gold  |  Other execs → green  |  Own post → blue  |  Members → gray

function getPostBorderClass(post, currentUserId) {
  const r = (post.authorRole || "member").toLowerCase();
  if (post.authorUid === currentUserId)   return "border-blue-400 border-2";
  if (PRO_ROLES.includes(r))             return "border-naos-gold border-2";
  if (EXEC_ROLES.includes(r))            return "border-naos-green border-2";
  return "border-naos-gray/50";
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const formatRoleBadge = (role) => {
  if (!role || role.toLowerCase() === "member") return null;
  const lower = role.toLowerCase();
  if (lower === "pro1") return "PRO I";
  if (lower === "pro2") return "PRO II";
  if (lower === "president") return "PRESIDENT";
  if (lower === "vp") return "VICE PRESIDENT";
  if (lower === "gen_sec") return "GEN. SEC.";
  if (lower === "fin_sec") return "FIN. SEC.";
  if (lower === "treasurer") return "TREASURER";
  if (lower === "welfare") return "WELFARE SEC.";
  if (lower === "social_sec") return "SOCIAL SEC.";
  return role.toUpperCase();
};

function RoleBadge({ role }) {
  const label = formatRoleBadge(role);
  if (!label) return null;
  return (
    <span className="inline-flex items-center rounded-full bg-naos-gold px-2 py-0.5 text-[10px] font-bold text-naos-dark shadow-xs border border-yellow-600/20">
      {label}
    </span>
  );
}

function formatMentions(text = "") {
  if (!text) return "";
  return text.split(/(@[a-zA-Z0-9_]+)/g).map((part, idx) =>
    part.startsWith("@") ? (
      <Link key={idx} to={`/profile/${part.slice(1)}`} className="font-semibold text-naos-green hover:underline">
        {part}
      </Link>
    ) : part
  );
}

const TAB_BASE     = "flex-1 px-4 py-2 text-sm font-medium transition-colors cursor-pointer border-b-2 ";
const TAB_ACTIVE   = "border-naos-green text-naos-green font-semibold";
const TAB_INACTIVE = "border-transparent text-naos-text hover:text-naos-green";
const tabClass = (active) => TAB_BASE + (active ? TAB_ACTIVE : TAB_INACTIVE);

// ─── Create Post Card ─────────────────────────────────────────────────────────

function CreatePostCard({ userProfile }) {
  const [expanded, setExpanded]       = useState(false);
  const [title, setTitle]             = useState("");
  const [body, setBody]               = useState("");
  const [imageUrl, setImageUrl]       = useState("");
  const [taggedUids, setTaggedUids]   = useState([]);
  const [submitting, setSubmitting]   = useState(false);
  const [errorMsg, setErrorMsg]       = useState("");
  const [successMsg, setSuccessMsg]   = useState("");
  const [activeTab, setActiveTab]     = useState("text");
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);

  const currentUserId = auth?.currentUser?.uid;

  const cleanPollOptions = pollOptions.map((o) => o.trim()).filter(Boolean);

  const canSubmit =
    !submitting &&
    (activeTab === "text"
      ? body.trim().length > 0
      : activeTab === "image"
        ? imageUrl.trim().length > 0
        : pollQuestion.trim().length > 0 && cleanPollOptions.length >= MIN_POLL_OPTIONS);

  const updatePollOption = (idx, val) =>
    setPollOptions((prev) => prev.map((o, i) => (i === idx ? val : o)));
  const addPollOption = () =>
    setPollOptions((prev) => prev.length < MAX_POLL_OPTIONS ? [...prev, ""] : prev);
  const removePollOption = (idx) =>
    setPollOptions((prev) => prev.length > MIN_POLL_OPTIONS ? prev.filter((_, i) => i !== idx) : prev);

  const resetForm = () => {
    setTitle(""); setBody(""); setImageUrl(""); setTaggedUids([]);
    setPollQuestion(""); setPollOptions(["", ""]);
  };

  const handlePostSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg(""); setSuccessMsg("");

    if (!db || !currentUserId) { setErrorMsg("Please sign in to publish a post."); return; }
    if (activeTab === "text" && !body.trim()) { setErrorMsg("Please enter post content."); return; }
    if (activeTab === "image" && !imageUrl.trim()) { setErrorMsg("Please add an image."); return; }
    if (activeTab === "poll") {
      if (!pollQuestion.trim()) { setErrorMsg("Please enter a poll question."); return; }
      if (cleanPollOptions.length < MIN_POLL_OPTIONS) { setErrorMsg("Please provide at least 2 poll options."); return; }
    }
    if (body.trim().length > 500) { setErrorMsg("Posts cannot exceed 500 characters."); return; }

    setSubmitting(true);
    try {
      const postTitle = title.trim() || (activeTab === "poll" ? pollQuestion.trim() : "Community Post");
      const postData = {
        title: postTitle,
        body: body.trim(),
        imageUrl: activeTab === "image" ? imageUrl.trim() : null,
        authorUid: currentUserId,
        authorName: userProfile?.name || auth.currentUser.email?.split("@")[0] || "Member",
        authorUsername: userProfile?.username || "",
        authorRole: userProfile?.role || "member",
        likes: [],
        commentCount: 0,
        taggedUserIds: taggedUids || [],
        createdAt: new Date().toISOString(),
      };

      if (activeTab === "poll") {
        postData.pollQuestion = pollQuestion.trim();
        postData.pollOptions  = cleanPollOptions;
        postData.pollVotes    = {};
      }

      const docRef = await addDoc(collection(db, "posts"), postData);

      if (taggedUids?.length > 0) {
        await notifyTaggedUsers({
          taggedUids, senderUid: currentUserId,
          senderName: userProfile?.name || "A member",
          senderUsername: userProfile?.username || "",
          postId: docRef.id, postTitle, snippet: body.trim(), isComment: false,
        });
      }

      // PRO/Exec posts → notify all verified members
      const senderRole = (userProfile?.role || "member").toLowerCase();
      if (EXEC_ROLES.includes(senderRole)) {
        notifyAllVerifiedMembers({
          senderUid: currentUserId,
          senderName: userProfile?.name || "An executive",
          senderUsername: userProfile?.username || "",
          postId: docRef.id,
          postTitle,
        }); // fire-and-forget — don't await (can be slow for large member lists)
      }

      resetForm();
      setExpanded(false);
      setSuccessMsg("Post shared with the community!");
      setTimeout(() => setSuccessMsg(""), 4000);
    } catch (err) {
      console.error("Failed to create post:", err);
      setErrorMsg(err.message || "Failed to publish post.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mb-6 rounded-xl bg-naos-green shadow-sm overflow-hidden">
      {/* Collapsed prompt */}
      {!expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="w-full flex items-center gap-3 px-5 py-4 cursor-pointer group"
        >
          <div className="h-9 w-9 rounded-full bg-white/20 text-white flex items-center justify-center font-bold text-sm shrink-0">
            {(userProfile?.name || "M").charAt(0).toUpperCase()}
          </div>
          <span className="flex-1 text-left text-white/70 text-sm group-hover:text-white transition">
            What&apos;s on your mind, {userProfile?.name?.split(" ")[0] || "member"}?
          </span>
          <svg className="h-5 w-5 text-naos-gold" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
        </button>
      ) : (
        <div className="p-5 sm:p-6">
          {/* Header */}
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="h-9 w-9 rounded-full bg-white/20 text-white flex items-center justify-center font-bold text-sm shrink-0">
                {(userProfile?.name || "M").charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-sm text-white">{userProfile?.name || "You"}</span>
                  {userProfile?.username && <span className="text-xs text-naos-gold">@{userProfile.username}</span>}
                  <RoleBadge role={userProfile?.role} />
                </div>
                <span className="text-[11px] text-white/50">Share an update with verified members</span>
              </div>
            </div>
            <button type="button" onClick={() => { setExpanded(false); resetForm(); setErrorMsg(""); }}
              className="text-white/50 hover:text-white transition cursor-pointer p-1" aria-label="Collapse">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Type tabs */}
          <div className="flex border-b border-white/20 mb-4">
            {[["text","Text"],["image","Photo"],["poll","Poll"]].map(([id, label]) => (
              <button key={id} type="button"
                className={`flex-1 py-2 text-sm font-medium transition cursor-pointer border-b-2 ${
                  activeTab === id ? "border-naos-gold text-naos-gold" : "border-transparent text-white/60 hover:text-white"
                }`}
                onClick={() => setActiveTab(id)}
              >{label}</button>
            ))}
          </div>

          {errorMsg && <div className="mb-3 rounded-md bg-red-900/60 border border-red-500/40 p-2.5 text-xs text-red-200">{errorMsg}</div>}

          <form onSubmit={handlePostSubmit} className="space-y-3">
            {/* Optional title */}
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder="Post Title (optional)"
              className="w-full bg-white/10 border border-white/20 rounded-md px-3 py-2 text-xs text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-naos-gold focus:border-transparent transition" />

            {/* Poll question */}
            {activeTab === "poll" && (
              <input type="text" value={pollQuestion} onChange={(e) => setPollQuestion(e.target.value)}
                placeholder="Ask a question..." maxLength={150}
                className="w-full bg-white/10 border border-white/20 rounded-md px-3 py-2 text-sm font-medium text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-naos-gold focus:border-transparent transition" />
            )}

            {/* Body */}
            <MentionTextarea
              id="feed-post-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onTaggedUsersChange={setTaggedUids}
              maxLength={500}
              rows={3}
              placeholder={
                activeTab === "poll"
                  ? "Add context (optional)... @ to tag someone"
                  : "Share news, ask questions, update members... @ to tag"
              }
              className="w-full bg-white/10 border border-white/20 rounded-md px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-naos-gold focus:border-transparent transition resize-y"
            />

            {/* Image tab — ImageUploader instead of URL input */}
            {activeTab === "image" && (
              <ImageUploader
                value={imageUrl}
                onImageUploaded={(url) => setImageUrl(url || "")}
                label="Choose Photo from Gallery"
                dark
                crop="free"
                maxSizeMB={5}
              />
            )}

            {/* Poll options */}
            {activeTab === "poll" && (
              <div className="space-y-2 pt-1">
                {pollOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input type="text" value={opt} onChange={(e) => updatePollOption(idx, e.target.value)}
                      placeholder={`Option ${idx + 1}`} maxLength={80}
                      className="flex-1 bg-white/10 border border-white/20 rounded-md px-3 py-1.5 text-xs text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-naos-gold focus:border-transparent transition" />
                    {pollOptions.length > MIN_POLL_OPTIONS && (
                      <button type="button" onClick={() => removePollOption(idx)} className="text-white/50 hover:text-red-300 transition cursor-pointer px-2 py-1 text-xs">✕</button>
                    )}
                  </div>
                ))}
                {pollOptions.length < MAX_POLL_OPTIONS && (
                  <button type="button" onClick={addPollOption} className="text-xs font-medium text-naos-gold hover:underline cursor-pointer">+ Add option</button>
                )}
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-white/15 gap-3">
              <button type="submit" disabled={!canSubmit}
                className="inline-flex items-center gap-2 rounded-md bg-naos-gold px-5 py-2 text-xs font-bold text-naos-dark shadow-xs transition hover:bg-yellow-400 disabled:opacity-50 cursor-pointer">
                {submitting ? (
                  <><div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-naos-dark border-t-transparent" />Posting…</>
                ) : "Post Update"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Success message below the card */}
      {successMsg && (
        <div className="bg-naos-dark/80 px-5 py-2.5 text-xs text-emerald-300 font-medium border-t border-white/10">
          ✓ {successMsg}
        </div>
      )}
    </div>
  );
}

// ─── Single Comment ───────────────────────────────────────────────────────────

function CommentItem({ comment, postId, userProfile, allComments, onReply }) {
  // Replies are comments whose replyToId === comment.id
  const replies = allComments.filter((c) => c.replyToId === comment.id);

  return (
    <div className="rounded-md bg-white p-3 border border-naos-gray/30 text-xs shadow-2xs">
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          {comment.authorUsername ? (
            <Link to={`/profile/${comment.authorUsername}`} className="font-bold text-naos-dark hover:text-naos-green transition">
              {comment.authorName || "Member"}
            </Link>
          ) : (
            <span className="font-bold text-naos-dark">{comment.authorName || "Member"}</span>
          )}
          {comment.authorUsername && (
            <span className="text-[11px] text-naos-green font-medium">@{comment.authorUsername}</span>
          )}
          <RoleBadge role={comment.authorRole} />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-naos-text/60">
            {comment.createdAt ? new Date(comment.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
          </span>
          <button type="button" onClick={() => onReply(comment)}
            className="text-[10px] font-semibold text-naos-green hover:underline cursor-pointer">
            Reply
          </button>
        </div>
      </div>
      <p className="text-naos-text leading-relaxed whitespace-pre-line">{formatMentions(comment.text)}</p>

      {/* Nested replies */}
      {replies.length > 0 && (
        <div className="mt-2.5 ml-4 pl-3 border-l-2 border-naos-green/20 space-y-2">
          {replies.map((reply) => (
            <div key={reply.id} className="text-xs">
              <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                {reply.authorUsername ? (
                  <Link to={`/profile/${reply.authorUsername}`} className="font-bold text-naos-dark hover:text-naos-green transition text-[11px]">
                    {reply.authorName}
                  </Link>
                ) : (
                  <span className="font-bold text-naos-dark text-[11px]">{reply.authorName}</span>
                )}
                {reply.authorUsername && <span className="text-[10px] text-naos-green">@{reply.authorUsername}</span>}
                <RoleBadge role={reply.authorRole} />
                <span className="text-[10px] text-naos-text/50 ml-auto">
                  {reply.createdAt ? new Date(reply.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
                </span>
              </div>
              <p className="text-naos-text leading-relaxed whitespace-pre-line text-[11px]">{formatMentions(reply.text)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Post Card ────────────────────────────────────────────────────────────────

function PostCard({ post, userProfile, avatarMap = {} }) {
  const [showComments, setShowComments]     = useState(false);
  const [comments, setComments]             = useState([]);
  const [newComment, setNewComment]         = useState("");
  const [commentTaggedUids, setCommentTaggedUids] = useState([]);
  const [replyTo, setReplyTo]               = useState(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [isLiking, setIsLiking]             = useState(false);
  const [isVoting, setIsVoting]             = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting]         = useState(false);
  // Track per-post avatar load failure so we can swap to initials
  const [avatarError, setAvatarError]       = useState(false);

  const currentUserId = auth?.currentUser?.uid;
  const userRole      = (userProfile?.role || "member").toLowerCase();
  const likes         = Array.isArray(post.likes) ? post.likes : [];
  const hasLiked      = currentUserId ? likes.includes(currentUserId) : false;
  const commentCount  = post.commentCount ?? 0;

  // Resolve the best avatar URL:
  //   1. Live Cloudinary URL from the users map (updated whenever user saves Settings)
  //   2. Only fall back to cached post.authorPhotoURL if it's a Cloudinary URL
  //      (never attempt dead i.ibb.co URLs — onError would just hide the img,
  //       leaving no visible fallback)
  const livePhotoURL = avatarMap[post.authorUid] ?? null;
  const cachedIsCloudinary = typeof post.authorPhotoURL === "string" &&
    post.authorPhotoURL.startsWith("https://res.cloudinary.com/");
  const resolvedAvatar = livePhotoURL || (cachedIsCloudinary ? post.authorPhotoURL : null);

  // Reset error flag whenever the resolved URL changes (new upload → fresh attempt)
  const prevResolvedRef = useRef(resolvedAvatar);
  if (prevResolvedRef.current !== resolvedAvatar) {
    prevResolvedRef.current = resolvedAvatar;
    // Can't call setState during render; handled via key below
  }

  const profilePath = post.authorUsername ? `/profile/${post.authorUsername}` : null;

  const canDelete =
    Boolean(currentUserId) &&
    (post.authorUid === currentUserId || MODERATOR_ROLES.includes(userRole));

  const pollOptions = Array.isArray(post.pollOptions) ? post.pollOptions : [];
  const pollVotes   = post.pollVotes && typeof post.pollVotes === "object" ? post.pollVotes : {};
  const hasPoll     = pollOptions.length > 0;
  const myVote      = currentUserId ? pollVotes[currentUserId] : undefined;
  const hasVoted    = myVote !== undefined;
  const totalVotes  = Object.keys(pollVotes).length;

  // ── Top-level comments only (replyToId is null/undefined)
  const topLevelComments = comments.filter((c) => !c.replyToId);

  // Listen to comments when expanded
  useEffect(() => {
    if (!db || !post.id || !showComments) return;
    const q = query(collection(db, "posts", post.id, "comments"), orderBy("createdAt", "asc"));
    const unsub = onSnapshot(q,
      (snap) => setComments(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (err) => console.warn("Failed to load comments:", err)
    );
    return () => unsub();
  }, [post.id, showComments]);

  const handleToggleLike = async () => {
    if (!currentUserId || !db || isLiking) return;
    setIsLiking(true);
    try {
      const ref = doc(db, "posts", post.id);
      if (hasLiked) {
        await updateDoc(ref, { likes: arrayRemove(currentUserId) });
      } else {
        await updateDoc(ref, { likes: arrayUnion(currentUserId) });
        if (post.authorUid && post.authorUid !== currentUserId) {
          await createNotification({
            recipientUid: post.authorUid, senderUid: currentUserId,
            senderName: userProfile?.name || "A member",
            senderUsername: userProfile?.username || "",
            type: "like", postId: post.id, postTitle: post.title || "post",
            message: `${userProfile?.name || "A member"} liked your post "${post.title || "post"}".`,
          });
        }
      }
    } catch (err) { console.error("Failed to toggle like:", err); }
    finally { setIsLiking(false); }
  };

  const handleVote = async (optionIdx) => {
    if (!currentUserId || !db || isVoting || hasVoted) return;
    setIsVoting(true);
    try { await updateDoc(doc(db, "posts", post.id), { [`pollVotes.${currentUserId}`]: optionIdx }); }
    catch (err) { console.error("Failed to vote:", err); }
    finally { setIsVoting(false); }
  };

  const handleDelete = async () => {
    if (!db || !canDelete || isDeleting) return;
    setIsDeleting(true);
    try { await deleteDoc(doc(db, "posts", post.id)); }
    catch (err) { console.error("Failed to delete post:", err); setIsDeleting(false); setShowDeleteConfirm(false); }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    const text = newComment.trim();
    if (!text || !currentUserId || !db || submittingComment) return;

    setSubmittingComment(true);
    try {
      const commentData = {
        text,
        authorUid: currentUserId,
        authorName: userProfile?.name || auth.currentUser.email?.split("@")[0] || "Member",
        authorUsername: userProfile?.username || "",
        authorRole: userProfile?.role || "member",
        taggedUserIds: commentTaggedUids || [],
        replyToId: replyTo?.id ?? null,
        createdAt: new Date().toISOString(),
      };

      await addDoc(collection(db, "posts", post.id, "comments"), commentData);
      // Increment the cached count on the post document
      await updateDoc(doc(db, "posts", post.id), { commentCount: increment(1) });

      // Notify post author
      if (post.authorUid && post.authorUid !== currentUserId) {
        const preview = text.length > 45 ? text.slice(0, 45) + "…" : text;
        await createNotification({
          recipientUid: post.authorUid, senderUid: currentUserId,
          senderName: userProfile?.name || "A member",
          senderUsername: userProfile?.username || "",
          type: "comment", postId: post.id, postTitle: post.title || "post",
          message: `${userProfile?.name || "A member"} commented: "${preview}"`,
        });
      }

      // Notify tagged users
      if (commentTaggedUids?.length > 0) {
        await notifyTaggedUsers({
          taggedUids: commentTaggedUids, senderUid: currentUserId,
          senderName: userProfile?.name || "A member",
          senderUsername: userProfile?.username || "",
          postId: post.id, postTitle: post.title || "", snippet: text, isComment: true,
        });
      }

      setNewComment("");
      setCommentTaggedUids([]);
      setReplyTo(null);

      // Notify the original commenter when someone replies to their comment
      if (replyTo?.authorUid && replyTo.authorUid !== currentUserId) {
        await notifyCommentReply({
          originalCommentAuthorUid: replyTo.authorUid,
          originalCommentText: replyTo.text || '',
          senderUid: currentUserId,
          senderName: userProfile?.name || "A member",
          senderUsername: userProfile?.username || "",
          postId: post.id,
          postTitle: post.title || "",
        });
      }
    } catch (err) { console.error("Failed to add comment:", err); }
    finally { setSubmittingComment(false); }
  };

  const formattedDate = post.createdAt
    ? new Date(post.createdAt).toLocaleDateString("en-NG", { month: "short", day: "numeric", year: "numeric" })
    : "";

  return (
    <article className={`rounded-xl bg-white p-5 sm:p-6 shadow-sm transition hover:shadow-md border ${getPostBorderClass(post, currentUserId)}`}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-naos-gray/30 pb-3 mb-4">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Avatar — wrapped in a link when username exists */}
          {resolvedAvatar && !avatarError ? (
            profilePath ? (
              <Link to={profilePath} onClick={(e) => e.stopPropagation()}>
                <img
                  key={resolvedAvatar}
                  src={resolvedAvatar}
                  alt={post.authorName}
                  className="h-9 w-9 rounded-full object-cover shrink-0 hover:ring-2 hover:ring-naos-green transition"
                  onError={() => setAvatarError(true)}
                />
              </Link>
            ) : (
              <img
                key={resolvedAvatar}
                src={resolvedAvatar}
                alt={post.authorName}
                className="h-9 w-9 rounded-full object-cover shrink-0"
                onError={() => setAvatarError(true)}
              />
            )
          ) : (
            /* Initials fallback — also a link when username exists */
            profilePath ? (
              <Link
                to={profilePath}
                onClick={(e) => e.stopPropagation()}
                className="h-9 w-9 rounded-full bg-naos-green/10 text-naos-green flex items-center justify-center font-bold text-sm shrink-0 hover:ring-2 hover:ring-naos-green transition"
              >
                {(post.authorName || "M").charAt(0).toUpperCase()}
              </Link>
            ) : (
              <div className="h-9 w-9 rounded-full bg-naos-green/10 text-naos-green flex items-center justify-center font-bold text-sm shrink-0">
                {(post.authorName || "M").charAt(0).toUpperCase()}
              </div>
            )
          )}
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Full name — link to profile */}
              {profilePath ? (
                <Link to={profilePath} className="font-bold text-sm text-naos-dark hover:text-naos-green transition">
                  {post.authorName || "NAOS Member"}
                </Link>
              ) : (
                <span className="font-bold text-sm text-naos-dark">{post.authorName || "NAOS Member"}</span>
              )}
              {/* @username — link to profile */}
              {post.authorUsername && (
                <Link to={`/profile/${post.authorUsername}`} className="text-xs text-naos-green font-medium hover:underline">
                  @{post.authorUsername}
                </Link>
              )}
              <RoleBadge role={post.authorRole} />
            </div>
            <span className="text-[11px] text-naos-text/60">{formattedDate}</span>
          </div>
        </div>
      </div>

      {/* Title */}
      {post.title && <h3 className="text-lg font-bold text-naos-dark mb-2">{post.title}</h3>}

      {/* Body */}
      {post.body && (
        <p className="text-sm text-naos-text leading-relaxed whitespace-pre-line mb-4">
          {formatMentions(post.body)}
        </p>
      )}

      {/* Image */}
      {post.imageUrl && (
        <div className="mb-4 rounded-lg overflow-hidden border border-naos-gray/40 bg-gray-100" style={{ maxHeight: 500 }}>
          <img src={post.imageUrl} alt={post.title || "Post image"}
            className="w-full object-contain max-h-[500px]"
            onError={(e) => { e.currentTarget.parentElement.style.display = 'none'; }} />
        </div>
      )}

      {/* Poll */}
      {hasPoll && (
        <div className="mb-4 rounded-lg border border-naos-gray/40 bg-naos-gray/10 p-4">
          {post.pollQuestion && <p className="text-sm font-semibold text-naos-dark mb-3">{post.pollQuestion}</p>}
          <div className="space-y-2">
            {pollOptions.map((option, idx) => {
              const count = Object.values(pollVotes).filter((v) => v === idx).length;
              const pct   = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
              const isMine = myVote === idx;
              if (!hasVoted) {
                return (
                  <button key={idx} type="button" onClick={() => handleVote(idx)} disabled={isVoting || !currentUserId}
                    className="w-full text-left rounded-md border border-naos-gray bg-white px-3 py-2 text-xs font-medium text-naos-dark hover:border-naos-green hover:text-naos-green transition cursor-pointer disabled:opacity-50">
                    {option}
                  </button>
                );
              }
              return (
                <div key={idx} className={`relative overflow-hidden rounded-md border bg-white px-3 py-2 text-xs ${isMine ? "border-naos-green" : "border-naos-gray/40"}`}>
                  <div className="absolute inset-y-0 left-0 bg-naos-green/15" style={{ width: `${pct}%` }} />
                  <div className="relative flex items-center justify-between gap-2">
                    <span className={isMine ? "font-bold text-naos-green" : "font-medium text-naos-dark"}>
                      {option}{isMine ? " ✓" : ""}
                    </span>
                    <span className="text-naos-text/70">{pct}% ({count})</span>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-naos-text/60">
            {totalVotes} {totalVotes === 1 ? "vote" : "votes"}
            {!hasVoted && currentUserId ? " · Vote to see results" : ""}
          </p>
        </div>
      )}

      {/* Action bar */}
      <div className="flex items-center justify-between pt-3 border-t border-naos-gray/30 text-sm">
        <div className="flex items-center gap-3">
          {/* Like */}
          <button type="button" onClick={handleToggleLike} disabled={isLiking || !currentUserId}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium text-xs transition cursor-pointer ${
              hasLiked ? "bg-red-50 text-red-600 hover:bg-red-100" : "text-naos-text hover:bg-naos-gray/20 hover:text-naos-dark"
            }`} aria-label={hasLiked ? "Unlike" : "Like"}>
            <svg className={`h-4 w-4 ${hasLiked ? "fill-red-600 text-red-600" : "fill-none"}`} viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
            </svg>
            <span>{likes.length}</span>
            <span className="hidden sm:inline">{likes.length === 1 ? "Like" : "Likes"}</span>
          </button>

          {/* Comments */}
          <button type="button" onClick={() => setShowComments((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-naos-text hover:bg-naos-gray/20 hover:text-naos-dark transition cursor-pointer">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <span>{showComments ? "Hide" : "Comments"}</span>
            {/* Always show cached count — updates live when open */}
            <span className="text-[11px] opacity-75">({showComments ? comments.length : commentCount})</span>
          </button>
        </div>

        {/* Delete */}
        {canDelete && !showDeleteConfirm && (
          <button type="button" onClick={() => setShowDeleteConfirm(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium text-red-600 hover:bg-red-50 transition cursor-pointer">
            Delete
          </button>
        )}
      </div>

      {/* Delete confirm */}
      {canDelete && showDeleteConfirm && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2">
          <span className="text-xs font-medium text-red-800">Delete this post permanently?</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowDeleteConfirm(false)} disabled={isDeleting}
              className="rounded-md px-3 py-1 text-xs font-medium text-naos-text hover:bg-white transition cursor-pointer disabled:opacity-50">Cancel</button>
            <button type="button" onClick={handleDelete} disabled={isDeleting}
              className="rounded-md bg-red-600 px-3 py-1 text-xs font-bold text-white hover:bg-red-700 transition cursor-pointer disabled:opacity-50">
              {isDeleting ? "Deleting…" : "Yes, delete"}
            </button>
          </div>
        </div>
      )}

      {/* Comments drawer */}
      {showComments && (
        <div className="mt-4 pt-4 border-t border-naos-gray/30 bg-naos-gray/10 rounded-lg p-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-naos-dark mb-3">
            Comments ({comments.length})
          </h4>

          {comments.length > 0 ? (
            <div className="space-y-3 mb-4 max-h-80 overflow-y-auto pr-1">
              {topLevelComments.map((comment) => (
                <CommentItem
                  key={comment.id}
                  comment={comment}
                  postId={post.id}
                  userProfile={userProfile}
                  allComments={comments}
                  onReply={(c) => {
                    setReplyTo(c);
                    setNewComment(`@${c.authorUsername || c.authorName} `);
                  }}
                />
              ))}
            </div>
          ) : (
            <p className="text-xs text-naos-text/70 mb-4 italic">No comments yet. Be the first!</p>
          )}

          {/* Reply banner */}
          {replyTo && (
            <div className="mb-2 flex items-center justify-between gap-2 rounded-md bg-naos-green/10 border border-naos-green/20 px-3 py-1.5">
              <span className="text-xs text-naos-green font-medium">
                Replying to <strong>{replyTo.authorName}</strong>
              </span>
              <button type="button" onClick={() => { setReplyTo(null); setNewComment(""); }}
                className="text-naos-text/60 hover:text-naos-dark text-xs cursor-pointer">✕ Cancel</button>
            </div>
          )}

          {/* Comment input */}
          <form onSubmit={handleAddComment} className="flex gap-2 items-start">
            <MentionInput
              value={newComment}
              onChange={(e) => setNewComment(e.target.value)}
              onTaggedUsersChange={setCommentTaggedUids}
              placeholder={replyTo ? `Reply to ${replyTo.authorName}… (@ to tag)` : "Write a comment… (@ to tag members)"}
              maxLength={280}
              className="w-full rounded-md border border-naos-gray bg-white px-3 py-2 text-xs text-naos-dark focus:outline-none focus:ring-2 focus:ring-naos-green focus:border-transparent transition"
            />
            <button type="submit" disabled={submittingComment || !newComment.trim()}
              className="rounded-md bg-naos-green px-4 py-2 text-xs font-bold text-white transition hover:bg-naos-dark disabled:opacity-50 cursor-pointer shadow-xs shrink-0">
              {submittingComment ? "…" : replyTo ? "Reply" : "Post"}
            </button>
          </form>
        </div>
      )}
    </article>
  );
}

// ─── Feed filter tabs ─────────────────────────────────────────────────────────

const FEED_FILTERS = [
  { id: "all",           label: "All Posts" },
  { id: "announcements", label: "Announcements" },
  { id: "important",     label: "Important" },
];

function matchesFilter(post, filter) {
  if (filter === "all") return true;
  const r = (post.authorRole || "member").toLowerCase();
  if (filter === "announcements") return EXEC_ROLES.includes(r);
  if (filter === "important")     return PRO_ROLES.includes(r);
  return true;
}

// ─── Feed (page) ──────────────────────────────────────────────────────────────

export default function Feed({ userProfile }) {
  const [posts, setPosts]       = useState([]);
  const [loading, setLoading]   = useState(Boolean(db));
  const [filter, setFilter]     = useState("all");
  // Live map of { [uid]: photoURL } for all authors visible in the feed.
  // Built from onSnapshot listeners on each unique authorUid in the post list.
  const [avatarMap, setAvatarMap] = useState({});
  const avatarUnsubsRef = useRef({});

  // Posts listener
  useEffect(() => {
    if (!db) return;
    const q = query(collection(db, "posts"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(q,
      (snap) => { setPosts(snap.docs.map((d) => ({ id: d.id, ...d.data() }))); setLoading(false); },
      (err)  => { console.error("Error fetching feed posts:", err); setLoading(false); }
    );
    return () => unsub();
  }, []);

  // Avatar map: whenever posts change, subscribe to any new authorUid
  // and unsubscribe from UIDs that are no longer in the feed.
  useEffect(() => {
    if (!db) return;

    const activeUids = new Set(posts.map((p) => p.authorUid).filter(Boolean));

    // Subscribe to new UIDs
    activeUids.forEach((uid) => {
      if (avatarUnsubsRef.current[uid]) return; // already listening
      const unsub = onSnapshot(
        doc(db, "users", uid),
        (snap) => {
          if (snap.exists()) {
            // Store the photoURL string (or null) — this is what PostCard resolves
            const url = snap.data().photoURL || null;
            setAvatarMap((prev) => ({ ...prev, [uid]: url }));
          } else {
            // Document deleted or doesn't exist — clear the entry
            setAvatarMap((prev) => { const next = { ...prev }; next[uid] = null; return next; });
          }
        },
        (err) => console.warn("[Feed] Avatar listener error for", uid, ":", err.message)
      );
      avatarUnsubsRef.current[uid] = unsub;
    });

    // Unsubscribe from UIDs no longer in the feed
    Object.keys(avatarUnsubsRef.current).forEach((uid) => {
      if (!activeUids.has(uid)) {
        avatarUnsubsRef.current[uid]();
        delete avatarUnsubsRef.current[uid];
        setAvatarMap((prev) => { const next = { ...prev }; delete next[uid]; return next; });
      }
    });
  }, [posts]);

  // Cleanup all avatar listeners on unmount
  useEffect(() => {
    return () => {
      Object.values(avatarUnsubsRef.current).forEach((u) => u());
      avatarUnsubsRef.current = {};
    };
  }, []);

  const visiblePosts = posts.filter((p) => matchesFilter(p, filter));

  return (
    <section className="py-10 bg-naos-gray/30 min-h-[calc(100vh-16rem)]">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">

        {/* Feed Header */}
        <div className="mb-5 border-b border-naos-gray/40 pb-4">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2.5 h-2.5 rounded-full bg-naos-gold" />
            <h1 className="text-2xl sm:text-3xl font-bold text-naos-dark">Community Feed</h1>
          </div>
          <p className="text-xs sm:text-sm text-naos-text">
            Official announcements and discussions for NAOS Unilorin verified members.
          </p>
        </div>

        {/* Filter tabs */}
        <div className="flex border-b border-naos-gray/40 mb-6">
          {FEED_FILTERS.map(({ id, label }) => (
            <button key={id} type="button" onClick={() => setFilter(id)}
              className={tabClass(filter === id)}>
              {label}
            </button>
          ))}
        </div>

        {/* Create Post */}
        <CreatePostCard userProfile={userProfile} />

        {/* Posts */}
        {loading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-naos-green border-t-transparent" />
            <p className="text-xs text-naos-text">Loading community posts…</p>
          </div>
        ) : visiblePosts.length > 0 ? (
          <div className="space-y-6">
            {visiblePosts.map((post) => (
              <PostCard key={post.id} post={post} userProfile={userProfile} avatarMap={avatarMap} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-naos-gray/40 bg-white p-12 text-center shadow-xs">
            <div className="mx-auto mb-4 h-12 w-12 rounded-full bg-naos-green/10 text-naos-green flex items-center justify-center text-xl">
              {filter === "all" ? "📢" : filter === "announcements" ? "📣" : "⭐"}
            </div>
            <h2 className="text-base font-bold text-naos-dark">
              {filter === "all" ? "No Community Posts Yet" : `No ${filter === "announcements" ? "Executive Announcements" : "PRO Posts"} Yet`}
            </h2>
            <p className="mt-1 text-xs text-naos-text max-w-sm mx-auto">
              {filter === "all" ? "Be the first to share an update!" : "Check back soon or view all posts."}
            </p>
            {filter !== "all" && (
              <button type="button" onClick={() => setFilter("all")} className="mt-4 text-xs font-semibold text-naos-green hover:underline cursor-pointer">
                View all posts →
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
