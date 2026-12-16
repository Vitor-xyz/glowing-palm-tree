import { useEffect, useRef, useState, type FormEvent } from "react";
import { Heart, MessageCircle, ShieldAlert, ShieldCheck, Trash2, UserRoundX, Users, X } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { safeUserError } from "../lib/safeUserError";

type Post = {
  id: string;
  user_id: string;
  username: string;
  post_type: "general" | "training" | "nutrition";
  body: string;
  created_at: string;
  reactionCount: number;
  commentCount: number;
  reacted: boolean;
};
type Comment = { id: string; user_id: string; username: string; body: string; created_at: string };
type Report = {
  id: string;
  post_id: string | null;
  comment_id: string | null;
  reporter_id: string;
  reason: string;
  created_at: string;
  community_posts: { user_id: string; username: string; body: string; status: string } | null;
  community_comments: { id: string; post_id: string; user_id: string; username: string; body: string; created_at: string } | null;
};
type Suspension = { user_id: string; reason: string; expires_at: string | null };
type CommunityBan = { user_id: string; username: string; moderator_id: string; reason: string; created_at: string };
const bannedMessage = "(message deleted due to ban)";
type BanTarget = { userId: string; username: string };

function postTypeLabel(type: Post["post_type"]) {
  return type === "training" ? "Training progress" : type === "nutrition" ? "Nutrition progress" : "General";
}
function relativeDate(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function Community({ user, username, onSignIn, translate }: { user: User | null; username: string; onSignIn: () => void; translate: (phrase: string) => string }) {
  const t = translate;
  const [posts, setPosts] = useState<Post[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [suspensions, setSuspensions] = useState<Suspension[]>([]);
  const [bannedMembers, setBannedMembers] = useState<CommunityBan[]>([]);
  const [isBanned, setIsBanned] = useState(false);
  const [banReason, setBanReason] = useState("");
  const [banTarget, setBanTarget] = useState<BanTarget | null>(null);
  const [banReasonDraft, setBanReasonDraft] = useState("");
  const [communityAccessReady, setCommunityAccessReady] = useState(false);
  const [banControlsReady, setBanControlsReady] = useState(false);
  const [comments, setComments] = useState<Record<string, Comment[]>>({});
  const [avatarUrls, setAvatarUrls] = useState<Record<string, string>>({});
  const avatarRequests = useRef(new Set<string>());
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [reportDraft, setReportDraft] = useState("");
  const [reportingPost, setReportingPost] = useState<string | null>(null);
  const [reportingComment, setReportingComment] = useState<string | null>(null);
  const [openComments, setOpenComments] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [postType, setPostType] = useState<Post["post_type"]>("general");
  const [isModerator, setIsModerator] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function loadMemberAvatars(userIds: string[]) {
    if (!supabase) return;
    const ids = [...new Set(userIds)].filter((id) => !avatarRequests.current.has(id));
    ids.forEach((id) => avatarRequests.current.add(id));
    const pairs = await Promise.all(ids.map(async (id) => {
      const { data, error } = await supabase!.storage.from("avatars").createSignedUrl(id + "/avatar", 3600);
      return [id, error ? "" : data.signedUrl] as const;
    }));
    if (pairs.length) setAvatarUrls((current) => ({ ...current, ...Object.fromEntries(pairs) }));
  }

  useEffect(() => {
    if (!user || !supabase) { setPosts([]); setAvatarUrls({}); avatarRequests.current.clear(); setIsModerator(false); setIsBanned(false); setBanReason(""); setCommunityAccessReady(true); setBanControlsReady(false); setBannedMembers([]); return; }
    setCommunityAccessReady(false);
    let active = true;
    const client = supabase;
    const signedInUser = user;
    async function load() {
      const [postResult, moderatorResult, ownBanResult] = await Promise.all([
        client.from("community_posts")
          .select("id,user_id,username,post_type,body,created_at,community_reactions(user_id),community_comments(id)")
          .eq("status", "published").order("created_at", { ascending: false }).limit(50),
        client.from("community_moderators").select("user_id").eq("user_id", signedInUser.id).maybeSingle(),
        client.from("community_bans").select("user_id,reason,created_at").eq("user_id", signedInUser.id).maybeSingle(),
      ]);
      if (!active) return;
      if (postResult.error) { setMessage(safeUserError(postResult.error, "Community could not load. Please try again.")); setCommunityAccessReady(true); return; }
      if (ownBanResult.error) { setBanControlsReady(false); setIsBanned(false); setBanReason(""); }
      else { setBanControlsReady(true); setIsBanned(Boolean(ownBanResult.data)); setBanReason(ownBanResult.data?.reason ?? ""); }
      setCommunityAccessReady(true);
      const moderator = Boolean(moderatorResult.data);
      setIsModerator(moderator);
      const rows = (postResult.data ?? []) as unknown as Array<Record<string, unknown>>;
      setPosts(rows.map((row) => {
        const reactions = Array.isArray(row.community_reactions) ? row.community_reactions as Array<{ user_id: string }> : [];
        const replies = Array.isArray(row.community_comments) ? row.community_comments as Array<{ id: string }> : [];
        return {
          id: String(row.id), user_id: String(row.user_id), username: String(row.username),
          post_type: row.post_type as Post["post_type"], body: String(row.body), created_at: String(row.created_at),
          reactionCount: reactions.length, commentCount: replies.length,
          reacted: reactions.some((reaction) => reaction.user_id === signedInUser.id),
        };
      }));
      void loadMemberAvatars(rows.map((row) => String(row.user_id)));
      if (moderator) {
        const [reportResult, suspensionResult, banResult] = await Promise.all([
          client.from("community_reports").select("id,post_id,comment_id,reporter_id,reason,created_at,community_posts(user_id,username,body,status),community_comments(id,post_id,user_id,username,body,created_at)").eq("status", "open").order("created_at", { ascending: false }),
          client.from("community_suspensions").select("user_id,reason,expires_at").order("created_at", { ascending: false }),
          client.from("community_bans").select("user_id,username,moderator_id,reason,created_at").order("created_at", { ascending: false }),
        ]);
        if (!active) return;
        setReports((reportResult.data ?? []) as unknown as Report[]);
        setSuspensions((suspensionResult.data ?? []) as Suspension[]);
        if (banResult.error) setBanControlsReady(false);
        else { setBanControlsReady(true); setBannedMembers((banResult.data ?? []) as CommunityBan[]); }
      } else {
        setReports([]);
        setSuspensions([]); setBannedMembers([]);
      }
    }
    void load().catch((error) => { if (active) setMessage(safeUserError(error, "Could not load the community feed.")); });
    return () => { active = false; };
  }, [user?.id]);

  async function refresh() {
    if (!user || !supabase) return;
    const client = supabase;
    const { data, error } = await client.from("community_posts")
      .select("id,user_id,username,post_type,body,created_at,community_reactions(user_id),community_comments(id)")
      .eq("status", "published").order("created_at", { ascending: false }).limit(50);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as unknown as Array<Record<string, unknown>>;
    setPosts(rows.map((row) => {
      const reactions = Array.isArray(row.community_reactions) ? row.community_reactions as Array<{ user_id: string }> : [];
      const replies = Array.isArray(row.community_comments) ? row.community_comments as Array<{ id: string }> : [];
      return {
        id: String(row.id), user_id: String(row.user_id), username: String(row.username),
        post_type: row.post_type as Post["post_type"], body: String(row.body), created_at: String(row.created_at),
        reactionCount: reactions.length, commentCount: replies.length,
        reacted: reactions.some((reaction) => reaction.user_id === user.id),
      };
    }));
    void loadMemberAvatars(rows.map((row) => String(row.user_id)));
  }

  async function createPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !supabase || !body.trim()) return;
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.from("community_posts").insert({
        user_id: user.id, username, post_type: postType, body: body.trim(),
      });
      if (error) throw new Error(error.message);
      setBody(""); setMessage(t("Your post is live for signed-in members.")); await refresh();
    } catch (error) { setMessage(safeUserError(error, "Could not publish your post.")); }
    finally { setBusy(false); }
  }

  async function toggleReaction(post: Post) {
    if (!user || !supabase) return;
    setBusy(true); setMessage("");
    try {
      const result = post.reacted
        ? await supabase.from("community_reactions").delete().eq("post_id", post.id).eq("user_id", user.id)
        : await supabase.from("community_reactions").insert({ post_id: post.id, user_id: user.id });
      if (result.error) throw new Error(result.error.message);
      await refresh();
    } catch (error) { setMessage(safeUserError(error, "Could not update reaction.")); }
    finally { setBusy(false); }
  }

  async function loadComments(postId: string) {
    if (!supabase) return;
    const { data, error } = await supabase.from("community_comments").select("id,user_id,username,body,created_at").eq("post_id", postId).order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    setComments((current) => ({ ...current, [postId]: (data ?? []) as Comment[] }));
    await loadMemberAvatars((data ?? []).map((comment) => String((comment as Comment).user_id)));
  }

  async function toggleComments(postId: string) {
    if (openComments === postId) { setOpenComments(null); return; }
    setOpenComments(postId);
    try { await loadComments(postId); }
    catch (error) { setMessage(safeUserError(error, "Could not load comments.")); }
  }

  async function addComment(event: FormEvent<HTMLFormElement>, postId: string) {
    event.preventDefault();
    if (!user || !supabase) return;
    const comment = (commentDrafts[postId] ?? "").trim();
    if (!comment) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("community_comments").insert({ post_id: postId, user_id: user.id, username, body: comment });
      if (error) throw new Error(error.message);
      setCommentDrafts((drafts) => ({ ...drafts, [postId]: "" }));
      await loadComments(postId); await refresh();
    } catch (error) { setMessage(safeUserError(error, "Could not post your comment.")); }
    finally { setBusy(false); }
  }

  async function deleteComment(comment: Comment, postId: string) {
    if (!supabase || !window.confirm(t("Remove this comment?"))) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("community_comments").delete().eq("id", comment.id);
      if (error) throw new Error(error.message);
      setComments((current) => ({ ...current, [postId]: (current[postId] ?? []).filter((item) => item.id !== comment.id) }));
      setMessage(t("Comment removed"));
      await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : t("Could not remove the comment.")); }
    finally { setBusy(false); }
  }

  async function reportPost(event: FormEvent<HTMLFormElement>, postId: string) {
    event.preventDefault();
    if (!user || !supabase || reportDraft.trim().length < 3) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("community_reports").insert({ post_id: postId, comment_id: null, reporter_id: user.id, reason: reportDraft.trim() });
      if (error) throw new Error(error.message);
      setReportingPost(null); setReportDraft(""); setMessage(t("Report sent to the moderators."));
    } catch (error) { setMessage(safeUserError(error, "Could not submit report.")); }
    finally { setBusy(false); }
  }

  async function reportComment(event: FormEvent<HTMLFormElement>, comment: Comment) {
    event.preventDefault();
    if (!user || !supabase || reportDraft.trim().length < 3) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("community_reports").insert({ post_id: null, comment_id: comment.id, reporter_id: user.id, reason: reportDraft.trim() });
      if (error) throw new Error(error.message);
      setReportingComment(null); setReportDraft(""); setMessage(t("Reply reported to the moderators."));
    } catch (error) { setMessage(error instanceof Error ? error.message : t("Could not report this reply.")); }
    finally { setBusy(false); }
  }

  async function blockMember(blockedId: string, blockedName: string) {
    if (!user || !supabase || !window.confirm(t("Block this member? Their posts will be hidden from your feed."))) return;
    const { error } = await supabase.from("community_blocks").insert({ blocker_id: user.id, blocked_id: blockedId, username: blockedName });
    if (error?.code === "23505") { setMessage(t("This member is already blocked. Manage blocked members in Account & sync settings.")); return; }
    if (error) { setMessage("This community action could not be completed. Please try again."); return; }
    setMessage(t("Member blocked. You can manage blocked members in Account & sync settings.")); await refresh();
  }

  async function hidePost(postId: string) {
    if (!supabase) return;
    const { error } = await supabase.from("community_posts").update({ status: "hidden" }).eq("id", postId);
    if (error) { setMessage("This community action could not be completed. Please try again."); return; }
    setMessage("Post hidden from the member feed."); await refresh();
  }

  async function deletePost(postId: string) {
    if (!supabase || !window.confirm(t("Permanently remove this post and its comments?"))) return;
    const { error } = await supabase.from("community_posts").delete().eq("id", postId);
    if (error) { setMessage("This community action could not be completed. Please try again."); return; }
    setMessage("Post removed."); await refresh();
  }

  function isMemberBanned(memberId: string) {
    return bannedMembers.some((item) => item.user_id === memberId);
  }

  function banMember(memberId: string, memberName: string) {
    if (!user || !supabase || memberId === user.id) return;
    setBanTarget({ userId: memberId, username: memberName });
    setBanReasonDraft("");
    setMessage("");
  }

  async function confirmBanMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !supabase || !banTarget) return;
    const reason = banReasonDraft.trim();
    if (reason.length < 3) return;
    setBusy(true);
    try {
      const ban: CommunityBan = { user_id: banTarget.userId, username: banTarget.username, moderator_id: user.id, reason, created_at: new Date().toISOString() };
      const { error } = await supabase.from("community_bans").insert(ban);
      if (error?.code === "23505") { setMessage(t("This member is already banned.")); return; }
      if (error) throw new Error(error.message);
      setBannedMembers((current) => [...current.filter((item) => item.user_id !== ban.user_id), ban]);
      setPosts((current) => current.map((post) => post.user_id === ban.user_id ? { ...post, body: bannedMessage } : post));
      setComments((current) => Object.fromEntries(Object.entries(current).map(([postId, items]) => [postId, items.map((item) => item.user_id === ban.user_id ? { ...item, body: bannedMessage } : item)])));
      setBanTarget(null);
      setBanReasonDraft("");
      setMessage(t("Member banned from the community."));
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("Could not ban this member."));
    } finally {
      setBusy(false);
    }
  }

  async function unbanMember(memberId: string) {
    if (!supabase) return;
    const { error } = await supabase.from("community_bans").delete().eq("user_id", memberId);
    if (error) { setMessage("This community action could not be completed. Please try again."); return; }
    setBannedMembers((current) => current.filter((item) => item.user_id !== memberId));
    setMessage(t("Member unbanned."));
    await refresh();
  }

  async function removeReportedReply(report: Report) {
    const reply = report.community_comments;
    if (!supabase || !reply || !window.confirm(t("Remove this reported reply?"))) return;
    const { error } = await supabase.from("community_comments").delete().eq("id", reply.id);
    if (error) { setMessage("This community action could not be completed. Please try again."); return; }
    setReports((current) => current.filter((item) => item.id !== report.id));
    setComments((current) => ({ ...current, [reply.post_id]: (current[reply.post_id] ?? []).filter((item) => item.id !== reply.id) }));
    setMessage(t("Reported reply removed."));
    await refresh();
  }

  async function reviewReport(reportId: string) {
    if (!supabase) return;
    const { error } = await supabase.from("community_reports").update({ status: "reviewed" }).eq("id", reportId);
    if (error) { setMessage("This community action could not be completed. Please try again."); return; }
    setReports((current) => current.filter((report) => report.id !== reportId));
  }

  async function suspendMember(memberId: string) {
    if (!user || !supabase) return;
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { error } = await supabase.from("community_suspensions").upsert({
      user_id: memberId, moderator_id: user.id, reason: "Posting paused by a moderator for 7 days.", expires_at: expiresAt,
    });
    if (error) { setMessage("This community action could not be completed. Please try again."); return; }
    setMessage("Member posting suspended for 7 days.");
    setSuspensions((current) => [...current.filter((item) => item.user_id !== memberId), { user_id: memberId, reason: "Posting paused by a moderator for 7 days.", expires_at: expiresAt }]);
  }

  async function restoreMember(memberId: string) {
    if (!supabase) return;
    const { error } = await supabase.from("community_suspensions").delete().eq("user_id", memberId);
    if (error) { setMessage("This community action could not be completed. Please try again."); return; }
    setSuspensions((current) => current.filter((item) => item.user_id !== memberId));
  }

  if (!user) return <section className="panel community-join"><Users size={28}/><h2>Community</h2><p>Sign in to share training and nutrition progress with other members.</p><button className="primary-button" onClick={onSignIn}>{t("Sign in to continue")}</button></section>;

  if (!communityAccessReady) return <section className="panel community-join"><Users size={28}/><h2>{t("Community")}</h2><p>{t("Checking community access…")}</p></section>;
  if (isBanned && !isModerator) return <section className="community-page">
    <div className="community-heading"><div><p className="eyebrow">{t("MEMBERS ONLY")}</p><h2>{t("Community")}</h2></div></div>
    <section className="panel community-ban-notice"><ShieldAlert size={24}/><h3>{t("Community access is blocked")}</h3><p>{t("Your account is banned from viewing and posting in the community.")}</p>{banReason && <p><strong>{t("Reason")}:</strong> {banReason}</p>}</section>
  </section>;

  return <section className="community-page">
    <div className="community-heading"><div><p className="eyebrow">{t("MEMBERS ONLY")}</p><h2>{t("Community")}</h2><p className="subheading">{t("Share progress, ask questions, and encourage other members.")}</p></div></div>
    {!supabase && <div className="setup-notice"><strong>{t("Connect an account to join.")}</strong><p>{t("The community is available to signed-in members when Supabase sync is configured.")}</p></div>}
    {supabase && <form className="panel community-composer" onSubmit={(event) => void createPost(event)}>
      <label>{t("Post progress")}<select value={postType} onChange={(event) => setPostType(event.target.value as Post["post_type"])}><option value="general">{t("General")}</option><option value="training">{t("Training progress")}</option><option value="nutrition">{t("Nutrition progress")}</option></select></label>
      <textarea maxLength={1200} rows={4} value={body} onChange={(event) => setBody(event.target.value)} placeholder={t("Share a win, a question, or something you learned…")} aria-label="Write a community post" />
      <div className="community-composer-footer"><small>{body.length}/1200</small><button className="primary-button" disabled={busy || !body.trim()} type="submit">{busy ? t("Posting…") : t("Share post")}</button></div>
    </form>}
    {message && <p className="inline-message" role="status">{message}</p>}
    {isModerator && <section className="panel community-admin">
      <div className="panel-heading"><div><p className="eyebrow">MODERATION</p><h2>{t("Admin panel")}</h2></div><ShieldCheck size={20}/></div>
      <h3>{t("Open reports")} ({reports.length})</h3>
      {!reports.length && <p className="community-muted">{t("No open reports.")}</p>}
      {reports.map((report) => { const reply = report.comment_id ? report.community_comments : null; const post = report.post_id ? report.community_posts : null; return <article className="community-report" key={report.id}><div><strong>{reply ? t("Reply by") + " " + reply.username : (post?.username ?? t("Removed member")) + "’s post"}</strong><p>{report.reason}</p><small>{reply?.body ?? post?.body}</small></div><div className="community-actions">{reply ? <button className="secondary-button" onClick={() => void removeReportedReply(report)}>{t("Remove reported reply")}</button> : <>{report.post_id && <button className="secondary-button" onClick={() => void hidePost(report.post_id!)}>{t("Hide post")}</button>}{post?.user_id && post.user_id !== user.id && <button className="secondary-button" onClick={() => void suspendMember(post.user_id)}>{t("Suspend 7 days")}</button>}{report.post_id && <button className="secondary-button" onClick={() => void deletePost(report.post_id!)}>{t("Delete")}</button>}</>}<button className="secondary-button" onClick={() => void reviewReport(report.id)}>{t("Resolve")}</button></div></article>; })}
      {!banControlsReady && <p className="community-muted">{t("Apply the community bans migration to enable ban controls.")}</p>}
      <h3>{t("Banned members")} ({bannedMembers.length})</h3>
      {!bannedMembers.length && <p className="community-muted">{t("No community bans.")}</p>}
      {bannedMembers.map((ban) => <div className="community-suspension" key={ban.user_id}><span><strong>{ban.username || t("Member")}</strong> · {ban.user_id} · {t("Banned on")} {relativeDate(ban.created_at)}</span><button className="text-button" onClick={() => void unbanMember(ban.user_id)}>{t("Unban")}</button></div>)}
      <h3>{t("Suspended posting")} ({suspensions.length})</h3>
      {suspensions.map((item) => <div className="community-suspension" key={item.user_id}><span>{item.user_id.slice(0, 8)} · {item.reason}</span><button className="text-button" onClick={() => void restoreMember(item.user_id)}>{t("Restore")}</button></div>)}
    </section>}
    <div className="community-feed">
      {posts.map((post) => <article className="panel community-post" key={post.id}>
        <div className="community-post-top"><div className="community-avatar">{avatarUrls[post.user_id] ? <img src={avatarUrls[post.user_id]} alt="" /> : post.username.slice(0, 1).toUpperCase()}</div><div className="community-post-author"><strong>{post.username}</strong><small>{relativeDate(post.created_at)} · {t(postTypeLabel(post.post_type))}</small></div>{post.user_id !== user.id && <button className="community-icon-action" title={t("Block member")} aria-label={t("Block member") + " " + post.username} onClick={() => void blockMember(post.user_id, post.username)}><UserRoundX size={16}/></button>}</div>
        <p className="community-post-body">{post.body === bannedMessage ? t(bannedMessage) : post.body}</p>
        <div className="community-post-actions"><button className={post.reacted ? "community-action selected" : "community-action"} onClick={() => void toggleReaction(post)} disabled={busy}><Heart size={16}/>{post.reactionCount || t("Like")}</button><button className="community-action" onClick={() => void toggleComments(post.id)}><MessageCircle size={16}/>{post.commentCount || t("Comment")}</button>{post.user_id !== user.id && <button className="community-action report-button" onClick={() => setReportingPost(reportingPost === post.id ? null : post.id)}><ShieldAlert size={15}/>{t("Report")}</button>}{isModerator && post.user_id !== user.id && banControlsReady && <button className="community-action report-button" onClick={() => void (isMemberBanned(post.user_id) ? unbanMember(post.user_id) : banMember(post.user_id, post.username))}><UserRoundX size={15}/>{isMemberBanned(post.user_id) ? t("Unban") : t("Ban from community")}</button>}{(isModerator || post.user_id === user.id) && <button className="community-action report-button" onClick={() => void deletePost(post.id)}><Trash2 size={15}/>{t("Remove")}</button>}</div>
        {reportingPost === post.id && <form className="community-inline-form" onSubmit={(event) => void reportPost(event, post.id)}><label>{t("Why are you reporting this post?")}<textarea maxLength={500} required minLength={3} value={reportDraft} onChange={(event) => setReportDraft(event.target.value)}/></label><button className="secondary-button" disabled={busy}>{t("Send report")}</button></form>}
        {openComments === post.id && <div className="community-comments">{(comments[post.id] ?? []).map((comment) => <div className="community-comment" key={comment.id}><div className="community-comment-heading"><div className="community-avatar community-avatar-small">{avatarUrls[comment.user_id] ? <img src={avatarUrls[comment.user_id]} alt="" /> : comment.username.slice(0, 1).toUpperCase()}</div><strong>{comment.username}</strong>{(isModerator || comment.user_id === user.id) && <button className="community-icon-action" title={t("Remove comment")} aria-label={t("Remove comment") + " " + comment.username} onClick={() => void deleteComment(comment, post.id)}><Trash2 size={14}/></button>}{isModerator && comment.user_id !== user.id && banControlsReady && <button className="community-action report-button community-comment-ban" title={t("Ban from community")} onClick={() => void (isMemberBanned(comment.user_id) ? unbanMember(comment.user_id) : banMember(comment.user_id, comment.username))}><UserRoundX size={14}/>{isMemberBanned(comment.user_id) ? t("Unban") : t("Ban from community")}</button>}{comment.user_id !== user.id && <button className="community-icon-action" title={t("Report reply")} aria-label={t("Report reply") + " " + comment.username} onClick={() => { setReportingComment(reportingComment === comment.id ? null : comment.id); setReportDraft(""); setReportingPost(null); }}><ShieldAlert size={14}/></button>}</div><p>{comment.body === bannedMessage ? t(bannedMessage) : comment.body}</p>{reportingComment === comment.id && <form className="community-inline-form" onSubmit={(event) => void reportComment(event, comment)}><label>{t("Why are you reporting this reply?")}<textarea maxLength={500} required minLength={3} value={reportDraft} onChange={(event) => setReportDraft(event.target.value)} /></label><button className="secondary-button" disabled={busy}>{t("Send report")}</button></form>}</div>)}<form onSubmit={(event) => void addComment(event, post.id)}><input maxLength={600} value={commentDrafts[post.id] ?? ""} onChange={(event) => setCommentDrafts((drafts) => ({ ...drafts, [post.id]: event.target.value }))} placeholder={t("Write a comment…")} aria-label="Write a comment"/><button className="secondary-button" disabled={busy || !(commentDrafts[post.id] ?? "").trim()}>{t("Reply")}</button></form></div>}
      </article>)}
      {!posts.length && <div className="panel community-empty"><Users size={24}/><h3>{t("No member posts yet")}</h3><p>{t("Share the first training or nutrition update.")}</p></div>}
    </div>
    {banTarget && <div className="modal-backdrop community-ban-backdrop" onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) { setBanTarget(null); setBanReasonDraft(""); } }}><section className="entry-modal community-ban-dialog" role="dialog" aria-modal="true" aria-labelledby="community-ban-title"><div className="modal-head"><div><p className="eyebrow">{t("MODERATION")}</p><h2 id="community-ban-title">{t("Ban from community")}</h2></div><button type="button" className="icon-button" disabled={busy} onClick={() => { setBanTarget(null); setBanReasonDraft(""); }} aria-label={t("Cancel")}><X size={18}/></button></div><div className="community-ban-target"><div className="community-avatar">{banTarget.username.slice(0, 1).toUpperCase()}</div><div><strong>{banTarget.username}</strong><small>{banTarget.userId}</small></div></div><p className="community-ban-description">{t("This member will lose access to the community. Their posts and replies will be replaced with a notice.")}</p><form className="community-ban-form" onSubmit={(event) => void confirmBanMember(event)}><label>{t("Reason for ban")}<textarea value={banReasonDraft} onChange={(event) => setBanReasonDraft(event.target.value)} placeholder={t("e.g. Repeated harassment or spam")} minLength={3} maxLength={500} required rows={4} /></label><small className="community-ban-hint">{t("The reason is saved with the ban and shown to the member.")}</small>{message && <p className="form-error" role="alert">{message}</p>}<div className="modal-actions"><button type="button" className="secondary-button" disabled={busy} onClick={() => { setBanTarget(null); setBanReasonDraft(""); }}>{t("Cancel")}</button><button type="submit" className="primary-button" disabled={busy || banReasonDraft.trim().length < 3}><ShieldAlert size={15}/>{busy ? t("Saving…") : t("Ban member")}</button></div></form></section></div>}
  </section>;
}
