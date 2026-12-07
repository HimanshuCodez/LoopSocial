import { adminClient, authenticate, body, endpoint, json } from '../_shared/http.ts';
import { firebaseAccount, deleteFirebaseAccount } from '../_shared/firebase.ts';

export const handler = endpoint(async (request) => {
  const { user } = await authenticate(request);
  const input = await body(request);
  if (input.confirmation !== 'DELETE') throw new Error('Explicit confirmation required');
  const admin = adminClient();
  if (user.app_metadata.firebase_uid && !user.app_metadata.firebase_deleted) {
    const identity = await firebaseAccount(input.firebaseIdToken, true);
    if (identity.uid !== user.app_metadata.firebase_uid) throw new Error('Unauthorized');
  }
  const { error: freezeError } = await admin
    .from('profiles')
    .update({ deleting: true })
    .eq('id', user.id);
  if (freezeError) throw freezeError;
  // Delete storage first. On failure leave Auth intact so the same request can be retried.
  for (;;) {
    const { data: objects, error } = await admin.storage
      .from('media')
      .list(user.id, { limit: 100 });
    if (error) throw error;
    if (!objects.length) break;
    const { error: removeError } = await admin.storage
      .from('media')
      .remove(objects.map((object) => `${user.id}/${object.name}`));
    if (removeError) throw removeError;
  }
  if (user.app_metadata.firebase_uid && !user.app_metadata.firebase_deleted) {
    await deleteFirebaseAccount(input.firebaseIdToken as string);
    const marked = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { ...user.app_metadata, firebase_deleted: true },
    });
    if (marked.error) throw marked.error;
  }
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) throw error;
  return json({ deleted: true });
});
