# Physical-device acceptance checklist

Run on two development builds, with a third independent session for unauthorized access. These steps are not marked passed until executed on actual devices.

1. Reset local Supabase. Sign in as Maya on device A and Noah on device B. Check restored sessions after restarting each app. Separately sign up a new account, open Mailpit, verify email, set a username and reset its password.
2. Maya searches `noah`, requests to follow. Noah opens Notifications → follow requests and accepts. Verify Maya sees Noah in the following list.
3. Noah publishes a photo, then a carousel and a Reel. Maya pulls Home to refresh; confirm his posts appear. Like/comment/reply/save; check notifications and saved collection. Change captions and delete a post; shared/deep-linked copies must become unavailable.
4. Maya messages Noah from his profile. Noah accepts the request if needed. Reply from B. Open the same profile again and verify the existing conversation is reused.
5. Send an image, a short video and a voice note. Verify pending → sent → delivered while B is online, then read when B opens the conversation. Confirm unread badges disappear on a second session for B too.
6. Disable networking on A, send two messages and restart A. Re-enable networking; verify both send once. Interrupt an attachment upload, then retry. Long-press a message to reply/react/delete. Confirm that deleting somebody else's message is unavailable and rejected on the server.
7. As Avery, attempt the conversation route and media signer HTTP request using Avery's token. Expect no history and no media URL. Try publishing an unverified or overlong upload; expect rejection.
8. Share Noah's private post in a Maya/Avery chat. Avery must see “Post unavailable”. Accept Avery as a follower, refetch, and confirm visibility; unfollow/block and confirm it becomes unavailable again. A previously minted URL may work for its remaining maximum 60-second lifetime.
9. Publish a Story. Check viewer list on the author account and reply to chat on the recipient account. In a disposable backend set expiry into the past: verify it vanishes and the media signer denies access. View consecutive Stories and check progress, hold-to-pause and background behavior.
10. Swipe several Reels; only one may play. Navigate to another tab, background the app, and open a share sheet; playback must stop. Test mute and resume.
11. Create a group, accept invitations, rename it, add/remove members, mute it, and leave as the last current admin. Check the next eligible member becomes admin. Verify non-admin changes are rejected and departed members lose access. Inspect group receipt counts.
12. Set message requests to following-only and nobody-new. Try new direct/group requests from another account. Decline a stranger request; repeated messages must fail. Block/unblock/mute/unmute an account and verify feed, search, profile, chat and media behavior.
13. Enable device push, send a message while the recipient app is closed, tap the push and confirm the correct conversation opens. Repeat signed out and sign in to check the deferred destination. Repeat with conversation/user mute and each notification setting disabled: no push should arrive. Test an invalid token's removal via Expo receipts.
14. Check camera/photo/microphone/notification permission denial, 10 MB photo and 50 MB video limits, invalid credentials, network interruption, large text, dark mode, screen reader labels, keyboard avoidance and Android back gestures.
15. Delete a temporary account using the explicit DELETE confirmation. Check its Auth user, profile, posts, messages and owned Storage objects are gone. Test server failure during deletion and retry.

Keep test evidence free of auth tokens and real private messages. Attach build IDs, OS/device versions and outcomes to your release checklist.
